/*!
 * qas_sim — headless CLI simulation harness.
 *
 * Usage:
 *   cargo run --features cli --bin qas_sim -- scenes/water_cluster.json 600
 *   cargo run --features cli --bin qas_sim -- scenes/knallgas.json 3000 --spark --reaction
 *   cargo run --features cli --bin qas_sim -- scenes/knallgas.json 3000 --sweep-spark
 *   cargo run --features cli --bin qas_sim -- scenes/knallgas.json 3000 --sweep-morse
 *   cargo run --features cli --bin qas_sim -- scenes/knallgas.json 3000 --sweep-photon
 *   cargo run --features cli --bin qas_sim -- scenes/water_cluster.json 600 --sweep
 *
 * All sweeps run in parallel via Rayon (always enabled for cli builds).
 *
 * Output columns (single run):
 *   frame  ke_kj  ke_target  ke_ratio  bonds  z_mean_pm  z_max_pm  spike  events  bond_log
 *
 * Output columns (spark/morse/photon sweep):
 *   <axis1>  spark_f  oh  oo  hh  total  rxn
 *
 * Output columns (gamma sweep):
 *   gamma  tau_fs  first_spike  spike_ke_ratio  bonds_at_spike  bonds_lost  recovered  final_bonds  final_ke_ratio  verdict
 */

use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id, load_scene_def, find_scene, SCENES};
use serde::Deserialize;
use std::{env, fs, process};
use rayon::prelude::*;

// ── Spike detection parameters ────────────────────────────────────────────────
const SPIKE_RATIO:        f64 = 3.0;   // KE > 3× rolling mean = spike
const SPIKE_WINDOW:       usize = 20;  // rolling mean window (frames)
const RECOVERY_FRAMES:    u64  = 50;   // frames after spike to check recovery
const RECOVERY_THRESHOLD: f64  = 2.5;  // ke_ratio below this = recovered

// ── Gamma sweep range ─────────────────────────────────────────────────────────
// Log-spaced from 0.005 to 0.60 fs⁻¹ — covers the full table in physics-engine.md
const GAMMA_VALUES: &[f64] = &[
    0.005, 0.010, 0.015, 0.020, 0.030, 0.050, 0.075,
    0.100, 0.150, 0.200, 0.300, 0.400, 0.500, 0.601,
];

// ── Spark-timing sweep ────────────────────────────────────────────────────────
// Frames before spark fires. Early = hot O=O, late = relaxed geometry.
const SPARK_FRAMES: &[u64] = &[3, 5, 10, 20, 40, 80, 160];

// ── Morse scale sweep ─────────────────────────────────────────────────────────
const MORSE_VALUES: &[f64] = &[0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0];

// ── Photon energy sweep ───────────────────────────────────────────────────────
// kJ/mol deposited per target bond. Covers sub-threshold to well above De.
const PHOTON_ENERGY_VALUES: &[f64] = &[
    50.0, 100.0, 150.0, 200.0, 250.0, 300.0, 400.0, 500.0, 600.0, 800.0,
];

/// Run `f` over `items` in parallel (Rayon), return results.
fn par_sweep<T, R, F>(items: Vec<T>, f: F) -> Vec<R>
where
    T: Send + Sync + Copy,
    R: Send,
    F: Fn(T) -> R + Send + Sync,
{
    items.par_iter().map(|&x| f(x)).collect()
}

// ── Scene / atom definitions ──────────────────────────────────────────────────

fn default_pad()   -> f64 { 75.0 }
fn default_gamma() -> f64 { 0.30 }
fn default_depth() -> f64 { 600.0 }

fn default_ignition_type() -> String { "none".into() }

#[derive(Deserialize)]
struct IgnitionDef {
    #[serde(rename = "type", default = "default_ignition_type")]
    kind:       String,
    #[serde(default)]
    frame:      Option<u64>,
    #[serde(default)]
    temp_k:     Option<f64>,
    /// Energy injection mode: "discharge" | "photon" | "collision"
    #[serde(default)]
    mode:       Option<String>,
    /// Element symbols for photon targeting (e.g. "F", "O")
    #[serde(default)]
    el_a:       Option<String>,
    #[serde(default)]
    el_b:       Option<String>,
    /// Energy per bond/atom in kJ/mol
    #[serde(default)]
    energy_kj:  Option<f64>,
}

impl Default for IgnitionDef {
    fn default() -> Self { IgnitionDef { kind: "none".into(), frame: None, temp_k: None, mode: None, el_a: None, el_b: None, energy_kj: None } }
}

#[derive(Deserialize)]
struct LegacyScene {
    bath_temp:   f64,
    morse_scale: f64,
    width_pm:    f64,
    height_pm:   f64,
    #[serde(default = "default_pad")]
    pad_pm:      f64,
    #[serde(default = "default_gamma")]
    gamma:       f64,
    #[serde(default)]
    k_iso:       f64,
    #[serde(default = "default_depth")]
    depth_pm:    f64,
    /// Legacy flat field — superseded by ignition.frame
    #[serde(default)]
    ignition_frame: Option<u64>,
    #[serde(default)]
    ignition:    IgnitionDef,
    pair_table:  Vec<f64>,
    el_table:    Vec<f64>,
    atoms:       Vec<AtomDef>,
    #[serde(default)]
    bonds:       Vec<BondDef>,
    #[serde(default)]
    angles:      Vec<AngleDef>,
}

impl LegacyScene {
    /// Resolve ignition frame from either ignition.frame or legacy ignition_frame.
    fn spark_frame(&self) -> Option<u64> {
        self.ignition.frame.or(self.ignition_frame)
    }

    /// Fire the ignition event on a loaded State.
    fn fire_ignition(&self, st: &mut State) {
        const EL_SYMS: &[&str] = &["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];
        let mode_str = self.ignition.mode.as_deref().unwrap_or("discharge");
        let mode: u8 = match mode_str {
            "photon"    => 0,
            "discharge" => 1,
            "collision" => 2,
            _           => 1,
        };
        let el_a = self.ignition.el_a.as_deref()
            .and_then(|s| EL_SYMS.iter().position(|&e| e == s))
            .unwrap_or(255);
        let el_b = self.ignition.el_b.as_deref()
            .and_then(|s| EL_SYMS.iter().position(|&e| e == s))
            .unwrap_or(255);
        let energy_kj = self.ignition.energy_kj.unwrap_or(0.0);
        inject_energy(st, mode, el_a, el_b, energy_kj);
    }
}

#[derive(Deserialize)]
struct AtomDef {
    x: f64, y: f64,
    #[serde(default)] z: f64,
    #[serde(default)] vx: f64,
    #[serde(default)] vy: f64,
    #[serde(default)] vz: f64,
    mass: f64,
    #[serde(default)] charge: f64,
    el_idx: usize,
    #[serde(default)] symbol: String,
}

#[derive(Deserialize)]
struct BondDef {
    i: usize, j: usize,
    de: f64, r0: f64, alpha: f64,
}

#[derive(Deserialize)]
struct AngleDef {
    center: usize, j: usize, k: usize,
    cos0: f64, sin2: f64, ktheta: f64,
    #[serde(default)] r0_ba: f64,  // pm — equilibrium B-A bond length (for BO gate)
    #[serde(default)] r0_bc: f64,  // pm — equilibrium B-C bond length (for BO gate)
}

// ── Scene loader ──────────────────────────────────────────────────────────────

fn load_legacy_scene(st: &mut State, scene: &LegacyScene) {
    st.bath_temp   = scene.bath_temp;
    st.morse_scale = scene.morse_scale;
    st.width_pm    = scene.width_pm;
    st.height_pm   = scene.height_pm;
    st.pad_pm      = scene.pad_pm;
    st.depth_pm    = scene.depth_pm;
    set_k_iso(st, scene.k_iso);
    set_gamma(&mut *st, scene.gamma);

    let el_len = scene.el_table.len().min(st.el_table.len());
    st.el_table[..el_len].copy_from_slice(&scene.el_table[..el_len]);

    let pt_len = scene.pair_table.len().min(st.pair_table.len());
    st.pair_table[..pt_len].copy_from_slice(&scene.pair_table[..pt_len]);

    for a in &scene.atoms {
        let slot = (0..MAX_ATOMS).find(|&k| !st.active[k]).unwrap_or(0);
        let b = slot * ATOM_STRIDE;
        let el_base = a.el_idx * EL_STRIDE;
        st.atoms[b  ] = a.x;  st.atoms[b+1] = a.y;  st.atoms[b+2] = a.z;
        st.atoms[b+3] = a.vx; st.atoms[b+4] = a.vy; st.atoms[b+5] = a.vz;
        st.atoms[b+6] = 0.0;  st.atoms[b+7] = 0.0;  st.atoms[b+8] = 0.0;
        st.atoms[b+9]  = a.mass;
        st.atoms[b+10] = a.charge;
        st.atoms[b+11] = st.el_table[el_base  ];
        st.atoms[b+12] = st.el_table[el_base+1];
        st.atoms[b+13] = scene.bath_temp;
        st.reax[slot*REAX_STRIDE  ] = st.el_table[el_base+2];
        st.reax[slot*REAX_STRIDE+1] = st.el_table[el_base+3];
        st.reax[slot*REAX_STRIDE+2] = st.el_table[el_base+4];
        st.el_idx[slot] = a.el_idx;
        st.active[slot] = true;
        st.cooldowns[slot] = 0;
    }
    st.rebuild_slots();

    for bond in &scene.bonds {
        let b = (0..MAX_BONDS).find(|&k| k >= st.n_bonds || st.bonds[k*BOND_STRIDE+6] < 0.5).unwrap_or(0);
        st.bonds[b*BOND_STRIDE  ] = bond.i as f64;
        st.bonds[b*BOND_STRIDE+1] = bond.j as f64;
        st.bonds[b*BOND_STRIDE+2] = bond.de;
        st.bonds[b*BOND_STRIDE+3] = bond.r0;
        st.bonds[b*BOND_STRIDE+4] = bond.alpha;
        st.bonds[b*BOND_STRIDE+5] = 1.0;
        st.bonds[b*BOND_STRIDE+6] = 1.0;
        if b >= st.n_bonds { st.n_bonds = b + 1; }
        // Write Morse override if params differ from pair_table defaults
        let ei = st.el_idx[bond.i]; let ej = st.el_idx[bond.j];
        let (de_pt, r0_pt, al_pt, _, _, _, _) = pair_params(&st, ei, ej);
        if (bond.de - de_pt).abs() > 0.5 || (bond.r0 - r0_pt).abs() > 0.5 || (bond.alpha - al_pt).abs() > 0.001 {
            let k = st.n_morse_seed;
            if k < MAX_BONDS {
                let (a, bb) = if bond.i < bond.j { (bond.i, bond.j) } else { (bond.j, bond.i) };
                st.morse_seed[k*MORSE_SEED_STRIDE  ] = a as f64;
                st.morse_seed[k*MORSE_SEED_STRIDE+1] = bb as f64;
                st.morse_seed[k*MORSE_SEED_STRIDE+2] = bond.de;
                st.morse_seed[k*MORSE_SEED_STRIDE+3] = bond.r0;
                st.morse_seed[k*MORSE_SEED_STRIDE+4] = bond.alpha;
                st.n_morse_seed += 1;
            }
        }
    }

    if !scene.angles.is_empty() {
        for (k, ang) in scene.angles.iter().enumerate() {
            if k >= MAX_ANGLES { break; }
            st.angles[k*ANGLE_STRIDE  ] = ang.center as f64;
            st.angles[k*ANGLE_STRIDE+1] = ang.j as f64;
            st.angles[k*ANGLE_STRIDE+2] = ang.k as f64;
            st.angles[k*ANGLE_STRIDE+3] = ang.cos0;
            st.angles[k*ANGLE_STRIDE+4] = ang.sin2;
            st.angles[k*ANGLE_STRIDE+5] = ang.ktheta;
            st.angles[k*ANGLE_STRIDE+6] = ang.r0_ba;
            st.angles[k*ANGLE_STRIDE+7] = ang.r0_bc;
        }
        st.n_angles = scene.angles.len().min(MAX_ANGLES);
    }
}

// ── Spike detector ────────────────────────────────────────────────────────────

struct SpikeDetector {
    window:    Vec<f64>,   // rolling KE window
    ke_target: f64,
    initial_bonds: usize,
    // spike state
    spike_frame:     Option<u64>,
    spike_ke_ratio:  f64,
    spike_bonds:     usize,
    post_spike_min:  f64,  // lowest ke_ratio seen after spike (for recovery check)
}

impl SpikeDetector {
    fn new(ke_target: f64, initial_bonds: usize) -> Self {
        SpikeDetector {
            window: Vec::with_capacity(SPIKE_WINDOW),
            ke_target,
            initial_bonds,
            spike_frame: None,
            spike_ke_ratio: 0.0,
            spike_bonds: 0,
            post_spike_min: f64::MAX,
        }
    }

    /// Feed one frame. Returns true if this frame is a spike.
    fn feed(&mut self, frame: u64, ke: f64, bonds: usize) -> bool {
        let ratio = if self.ke_target > 0.0 { ke / self.ke_target } else { 0.0 };

        // Update rolling mean
        if self.window.len() >= SPIKE_WINDOW { self.window.remove(0); }
        self.window.push(ke);
        let mean = self.window.iter().sum::<f64>() / self.window.len() as f64;

        // Track post-spike recovery
        if self.spike_frame.is_some() {
            self.post_spike_min = self.post_spike_min.min(ratio);
        }

        // Spike detection — only after window is warm and no spike yet recorded
        if self.spike_frame.is_none() && self.window.len() == SPIKE_WINDOW && ke > SPIKE_RATIO * mean {
            self.spike_frame    = Some(frame);
            self.spike_ke_ratio = ratio;
            self.spike_bonds    = bonds;
            return true;
        }
        false
    }

    fn recovered(&self) -> bool {
        self.spike_frame.is_some() && self.post_spike_min < RECOVERY_THRESHOLD
    }

    fn verdict(&self, final_bonds: usize, final_ke_ratio: f64) -> &'static str {
        match self.spike_frame {
            None => "STABLE",
            Some(_) => {
                let bonds_lost = self.initial_bonds.saturating_sub(final_bonds);
                if bonds_lost == 0 && self.recovered() { "SPIKE_RECOVERED" }
                else if bonds_lost <= 2 && self.recovered() { "SPIKE_MINOR" }
                else if self.recovered() { "SPIKE_PARTIAL" }
                else { "RUNAWAY" }
            }
        }
    }
}

// ── Reaction verdict ─────────────────────────────────────────────────────────
// Reaction-aware verdict string from bond-type counts.
// Knallgas target: 4×H₂ + 2×O₂ → 4×H₂O = 8 O-H bonds, 0 O-O, 0 H-H.
fn rxn_verdict(oh: usize, oo: usize, hh: usize) -> String {
    if oh == 8 && oo == 0 && hh == 0 { return "COMPLETE".into(); }
    if oh >= 4 && oo == 0            { return format!("PARTIAL({}OH)", oh); }
    if oh > 0                        { return format!("TRACE({}OH,{}OO,{}HH)", oh, oo, hh); }
    format!("NONE({}OO,{}HH)", oo, hh)
}

// ── Bond-type counter ────────────────────────────────────────────────────────
// Returns (oh, oo, hh) latched bond counts. el_idx: H=0, O=3.
fn bond_counts_by_type(st: &State) -> (usize, usize, usize) {
    let (mut oh, mut oo, mut hh) = (0, 0, 0);
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 || st.bonds[b*BOND_STRIDE+5] < 0.5 { continue; }
        let ei = st.el_idx[st.bonds[b*BOND_STRIDE  ] as usize];
        let ej = st.el_idx[st.bonds[b*BOND_STRIDE+1] as usize];
        let (a, b_) = (ei.min(ej), ei.max(ej));
        // H=0, O=3 — pairs: (0,0)=HH, (0,3)=OH, (3,3)=OO
        match (a, b_) {
            (0, 0) => hh += 1,
            (0, 3) => oh += 1,
            (3, 3) => oo += 1,
            _      => {}
        }
    }
    (oh, oo, hh)
}

// ── Single run ────────────────────────────────────────────────────────────────

fn run_single(st: &mut State, n_frames: u64, sep: &str, dump_atoms: bool, dump_bo: bool) {
    let ke_target = R_GAS * st.bath_temp * st.n_atoms as f64;
    let initial_bonds = count_bonds(st);
    let mut detector = SpikeDetector::new(ke_target, initial_bonds);

    const EL_SYMS: &[&str] = &["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];

    println!("frame{sep}ke_kj{sep}ke_target{sep}ke_ratio{sep}bonds{sep}z_mean_pm{sep}z_max_pm{sep}spike{sep}events{sep}bond_log");

    for _ in 0..n_frames {
        let n_ev  = step_frame_inner(st);
        let ke    = total_ke(st);
        let ratio = if ke_target > 0.0 { ke / ke_target } else { 0.0 };
        let bonds = count_bonds(st);
        let z     = mean_z(st);
        let z_max = max_z(st);
        let spike = detector.feed(st.frame_count, ke, bonds);

        let mut ev_log = String::new();
        for e in 0..st.n_events {
            let b = e * EVENT_STRIDE;
            let si = st.events[b]; let sj = st.events[b+1];
            let kind = if st.events[b+2] == 1 { "FORMED" } else { "BROKEN" };
            if !ev_log.is_empty() { ev_log.push(';'); }
            ev_log.push_str(&format!("{kind}({si},{sj})"));
        }
        if ev_log.is_empty() { ev_log.push('-'); }

        println!("{}{sep}{:.3}{sep}{:.3}{sep}{:.3}{sep}{}{sep}{:.1}{sep}{:.1}{sep}{}{sep}{}{sep}{}",
            st.frame_count, ke, ke_target, ratio, bonds, z, z_max,
            if spike { "SPIKE" } else { "-" }, n_ev, ev_log);

        // --atoms: position + velocity + cooldown for every active atom
        if dump_atoms {
            for &i in &st.slots {
                let sym = EL_SYMS.get(st.el_idx[i]).unwrap_or(&"?");
                let bonded = (0..st.n_bonds).any(|b| {
                    st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 &&
                    (st.bonds[b*BOND_STRIDE] as usize == i || st.bonds[b*BOND_STRIDE+1] as usize == i)
                });
                eprintln!("A\t{}\t{}\t{}\t{:.1}\t{:.1}\t{:.1}\t{:.3}\t{:.3}\t{}\t{}",
                    st.frame_count, i, sym,
                    st.atoms[i*ATOM_STRIDE], st.atoms[i*ATOM_STRIDE+1], st.atoms[i*ATOM_STRIDE+2],
                    st.atoms[i*ATOM_STRIDE+3], st.atoms[i*ATOM_STRIDE+4],
                    st.cooldowns[i], bonded as u8);
            }
        }

        // --bo: bond order for all non-noble pairs with r < 2.4*r0
        if dump_bo {
            let slots = st.slots.clone();
            let n = slots.len();
            for si in 0..n {
                for sj in (si+1)..n {
                    let i = slots[si]; let j = slots[sj];
                    let ei = st.el_idx[i]; let ej = st.el_idx[j];
                    let (_, r0, _, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
                    if noble { continue; }
                    let dx = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
                    let dy = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
                    let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
                    let r  = (dx*dx+dy*dy+dz*dz).sqrt();
                    let bo = bond_order_total(r, r0, r_pi, p_bo3, p_bo4);
                    if bo < 0.01 { continue; }
                    let sym_i = EL_SYMS.get(ei).unwrap_or(&"?");
                    let sym_j = EL_SYMS.get(ej).unwrap_or(&"?");
                    let latched = (0..st.n_bonds).any(|b| {
                        st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 && {
                            let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                            let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                            (bi==i && bj==j) || (bi==j && bj==i)
                        }
                    });
                    eprintln!("BO\t{}\t{}{}-{}{}\t{:.1}\t{:.4}\t{}/{}\t{}",
                        st.frame_count,
                        sym_i, i, sym_j, j,
                        r, bo,
                        st.cooldowns[i], st.cooldowns[j],
                        latched as u8);
                }
            }
        }
    }

    let final_bonds    = count_bonds(st);
    let final_ke_ratio = total_ke(st) / ke_target;
    eprintln!("\n── Summary ──────────────────────────────────────────");
    eprintln!("  gamma        = {:.3} fs⁻¹  (τ = {:.1} fs)", st.gamma, 1.0/st.gamma);
    eprintln!("  verdict      = {}", detector.verdict(final_bonds, final_ke_ratio));
    match detector.spike_frame {
        None => eprintln!("  spikes       = none"),
        Some(f) => {
            eprintln!("  first spike  = frame {} (ke_ratio={:.1}×, bonds={})",
                f, detector.spike_ke_ratio, detector.spike_bonds);
            eprintln!("  recovered    = {}", detector.recovered());
        }
    }
    eprintln!("  final bonds  = {} / {}", final_bonds, initial_bonds);
    eprintln!("  final KE     = {:.2}×", final_ke_ratio);
}

fn print_reaction_summary(st: &State) {
    let (oh, oo, hh) = bond_counts_by_type(st);
    eprintln!("  bond types   = OH:{} OO:{} HH:{}", oh, oo, hh);
    // Knallgas target: 4×H₂ + 2×O₂ → 4×H₂O = 8 O-H bonds, 0 O-O, 0 H-H
    let complete = oh == 8 && oo == 0 && hh == 0;
    let partial  = oh >= 4 && oo == 0;
    eprintln!("  reaction     = {}",
        if complete { "COMPLETE (4×H₂O)" }
        else if partial { "PARTIAL" }
        else { "INCOMPLETE" }
    );
}

/// General bond-type summary — all latched bonds by sorted symbol pair.
fn print_bond_summary(st: &State) {
    const EL_SYMS: &[&str] = &["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];
    let mut counts: std::collections::BTreeMap<String, usize> = std::collections::BTreeMap::new();
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 || st.bonds[b*BOND_STRIDE+5] < 0.5 { continue; }
        let ei = st.el_idx[st.bonds[b*BOND_STRIDE  ] as usize];
        let ej = st.el_idx[st.bonds[b*BOND_STRIDE+1] as usize];
        let sa = EL_SYMS.get(ei).unwrap_or(&"?");
        let sb = EL_SYMS.get(ej).unwrap_or(&"?");
        let key = if sa <= sb { format!("{}{}", sa, sb) } else { format!("{}{}", sb, sa) };
        *counts.entry(key).or_insert(0) += 1;
    }
    let summary: Vec<String> = counts.iter().map(|(k,v)| format!("{}:{}", k, v)).collect();
    eprintln!("  bonds  {}", summary.join(" "));
}
// ── Spark × Gamma sweep ───────────────────────────────────────────────────────
fn run_sweep_spark(scene: &LegacyScene, n_frames: u64, sep: &str) {
    println!("gamma{sep}tau_fs{sep}spark_f{sep}oh{sep}oo{sep}hh{sep}total{sep}verdict");
    let pairs: Vec<(f64, u64)> = GAMMA_VALUES.iter()
        .flat_map(|&g| SPARK_FRAMES.iter().map(move |&sf| (g, sf)))
        .filter(|&(_, sf)| sf < n_frames)
        .collect();
    let mut rows: Vec<_> = pairs.par_iter()
        .map(|&(gamma, spark_f)| sweep_spark_row(scene, n_frames, gamma, spark_f))
        .collect();
    rows.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap().then(a.1.cmp(&b.1)));
    for (gamma, spark_f, oh, oo, hh, total, rxn) in rows {
        println!("{:.3}{sep}{:.1}{sep}{}{sep}{}{sep}{}{sep}{}{sep}{}{sep}{}",
            gamma, 1.0/gamma, spark_f, oh, oo, hh, total, rxn);
    }
}

fn sweep_spark_row(scene: &LegacyScene, n_frames: u64, gamma: f64, spark_f: u64)
    -> (f64, u64, usize, usize, usize, usize, String)
{
    let mut st = State::new();
    load_legacy_scene(&mut st, scene);
    set_gamma(&mut st, gamma);
    for _ in 0..spark_f { step_frame_inner(&mut st); }
    scene.fire_ignition(&mut st);
    for _ in spark_f..n_frames { step_frame_inner(&mut st); }
    let total = count_bonds(&st);
    let (oh, oo, hh) = bond_counts_by_type(&st);
    (gamma, spark_f, oh, oo, hh, total, rxn_verdict(oh, oo, hh))
}

// ── Morse × Spark sweep ───────────────────────────────────────────────────────
fn run_sweep_morse(scene: &LegacyScene, n_frames: u64, sep: &str) {
    println!("morse{sep}spark_f{sep}oh{sep}oo{sep}hh{sep}total{sep}rxn");
    let pairs: Vec<(f64, u64)> = MORSE_VALUES.iter()
        .flat_map(|&m| SPARK_FRAMES.iter().map(move |&sf| (m, sf)))
        .filter(|&(_, sf)| sf < n_frames)
        .collect();
    let mut rows: Vec<_> = pairs.par_iter()
        .map(|&(morse, spark_f)| sweep_morse_row(scene, n_frames, morse, spark_f))
        .collect();
    rows.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap().then(a.1.cmp(&b.1)));
    for (morse, spark_f, oh, oo, hh, total, rxn) in rows {
        println!("{:.2}{sep}{}{sep}{}{sep}{}{sep}{}{sep}{}{sep}{}",
            morse, spark_f, oh, oo, hh, total, rxn);
    }
}

fn sweep_morse_row(scene: &LegacyScene, n_frames: u64, morse: f64, spark_f: u64)
    -> (f64, u64, usize, usize, usize, usize, String)
{
    let mut st = State::new();
    load_legacy_scene(&mut st, scene);
    st.morse_scale = morse;
    for _ in 0..spark_f { step_frame_inner(&mut st); }
    scene.fire_ignition(&mut st);
    for _ in spark_f..n_frames { step_frame_inner(&mut st); }
    let (oh, oo, hh) = bond_counts_by_type(&st);
    let total = count_bonds(&st);
    (morse, spark_f, oh, oo, hh, total, rxn_verdict(oh, oo, hh))
}

// ── Gamma sweep ───────────────────────────────────────────────────────────────
fn run_sweep(scene: &LegacyScene, n_frames: u64, sep: &str) {
    println!("gamma{sep}tau_fs{sep}first_spike{sep}spike_ke_ratio{sep}bonds_at_spike{sep}bonds_lost{sep}recovered{sep}final_bonds{sep}final_ke_ratio{sep}verdict");
    let mut rows: Vec<_> = GAMMA_VALUES.par_iter()
        .map(|&gamma| sweep_gamma_row(scene, n_frames, gamma))
        .collect();
    rows.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
    for (gamma, tau, initial_bonds, final_bonds, final_ke_ratio, detector) in rows {
        let verdict    = detector.verdict(final_bonds, final_ke_ratio);
        let bonds_lost = initial_bonds.saturating_sub(final_bonds);
        match detector.spike_frame {
            None => println!("{:.3}{sep}{:.1}{sep}-{sep}-{sep}-{sep}{}{sep}-{sep}{}{sep}{:.2}{sep}{}",
                gamma, tau, bonds_lost, final_bonds, final_ke_ratio, verdict),
            Some(f) => println!("{:.3}{sep}{:.1}{sep}{}{sep}{:.1}{sep}{}{sep}{}{sep}{}{sep}{}{sep}{:.2}{sep}{}",
                gamma, tau, f, detector.spike_ke_ratio, detector.spike_bonds,
                bonds_lost, detector.recovered(), final_bonds, final_ke_ratio, verdict),
        }
    }
}

fn sweep_gamma_row(scene: &LegacyScene, n_frames: u64, gamma: f64)
    -> (f64, f64, usize, usize, f64, SpikeDetector)
{
    let mut st = State::new();
    load_legacy_scene(&mut st, scene);
    set_gamma(&mut st, gamma);
    let ke_target     = R_GAS * st.bath_temp * st.n_atoms as f64;
    let initial_bonds = count_bonds(&st);
    let mut detector  = SpikeDetector::new(ke_target, initial_bonds);
    for _ in 0..n_frames {
        let ke    = { step_frame_inner(&mut st); total_ke(&st) };
        let bonds = count_bonds(&st);
        detector.feed(st.frame_count, ke, bonds);
    }
    let final_bonds    = count_bonds(&st);
    let final_ke_ratio = total_ke(&st) / ke_target;
    let tau            = 1.0 / gamma;
    (gamma, tau, initial_bonds, final_bonds, final_ke_ratio, detector)
}

// ── Photon energy × Spark sweep ────────────────────────────────────────────────────
fn run_sweep_photon(scene: &LegacyScene, n_frames: u64, sep: &str) {
    println!("energy_kj{sep}spark_f{sep}oh{sep}oo{sep}hh{sep}total{sep}rxn");
    let pairs: Vec<(f64, u64)> = PHOTON_ENERGY_VALUES.iter()
        .flat_map(|&e| SPARK_FRAMES.iter().map(move |&sf| (e, sf)))
        .filter(|&(_, sf)| sf < n_frames)
        .collect();
    let mut rows: Vec<_> = pairs.par_iter()
        .map(|&(energy_kj, spark_f)| sweep_photon_row(scene, n_frames, energy_kj, spark_f))
        .collect();
    rows.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap().then(a.1.cmp(&b.1)));
    for (energy_kj, spark_f, oh, oo, hh, total, rxn) in rows {
        println!("{:.0}{sep}{}{sep}{}{sep}{}{sep}{}{sep}{}{sep}{}",
            energy_kj, spark_f, oh, oo, hh, total, rxn);
    }
}

fn sweep_photon_row(scene: &LegacyScene, n_frames: u64, energy_kj: f64, spark_f: u64)
    -> (f64, u64, usize, usize, usize, usize, String)
{
    let mut st = State::new();
    load_legacy_scene(&mut st, scene);
    // Override ignition energy, keep mode/el_a/el_b from scene
    for _ in 0..spark_f { step_frame_inner(&mut st); }
    let mode_str = scene.ignition.mode.as_deref().unwrap_or("discharge");
    let mode: u8 = match mode_str { "photon" => 0, "collision" => 2, _ => 1 };
    const EL_SYMS: &[&str] = &["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];
    let el_a = scene.ignition.el_a.as_deref().and_then(|s| EL_SYMS.iter().position(|&e| e == s)).unwrap_or(255);
    let el_b = scene.ignition.el_b.as_deref().and_then(|s| EL_SYMS.iter().position(|&e| e == s)).unwrap_or(255);
    inject_energy(&mut st, mode, el_a, el_b, energy_kj);
    for _ in spark_f..n_frames { step_frame_inner(&mut st); }
    let (oh, oo, hh) = bond_counts_by_type(&st);
    let total = count_bonds(&st);
    (energy_kj, spark_f, oh, oo, hh, total, rxn_verdict(oh, oo, hh))
}

// ── Main ──────────────────────────────────────────────────────────────────────

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 3 {
        eprintln!("Usage: qas_sim <scene-id|scene.json> <frames> [--sweep] [--csv] [--spark] [--atoms] [--bo]");
        eprintln!("Built-in scenes: {}", SCENES.iter().map(|s| s.id).collect::<Vec<_>>().join(", "));
        process::exit(1);
    }

    let scene_arg = &args[1];
    let n_frames: u64 = args[2].parse().unwrap_or_else(|_| {
        eprintln!("frames must be a positive integer"); process::exit(1);
    });
    let sweep        = args.iter().any(|a| a == "--sweep");
    let sweep_spark  = args.iter().any(|a| a == "--sweep-spark");
    let sweep_morse  = args.iter().any(|a| a == "--sweep-morse");
    let sweep_photon = args.iter().any(|a| a == "--sweep-photon");
    let csv          = args.iter().any(|a| a == "--csv");
    let do_spark     = args.iter().any(|a| a == "--spark");
    let dump_atoms   = args.iter().any(|a| a == "--atoms");
    let dump_bo      = args.iter().any(|a| a == "--bo");
    let do_reaction  = args.iter().any(|a| a == "--reaction");
    let do_bonds     = args.iter().any(|a| a == "--bonds");
    let sep          = if csv { "," } else { "\t" };
    // --bath <K>: override bath_temp after scene load
    let bath_override: Option<f64> = args.windows(2)
        .find(|w| w[0] == "--bath")
        .and_then(|w| w[1].parse().ok());

    // Accept either a built-in scene id or a legacy JSON file path
    let mut st_main = State::new();
    let scene_for_sweeps: Option<LegacyScene>;

    if find_scene(scene_arg).is_some() {
        load_scene_by_id(&mut st_main, scene_arg);
        scene_for_sweeps = None;
    } else {
        let json = fs::read_to_string(scene_arg).unwrap_or_else(|e| {
            eprintln!("Cannot read {scene_arg}: {e}"); process::exit(1);
        });
        let scene: LegacyScene = serde_json::from_str(&json).unwrap_or_else(|e| {
            eprintln!("JSON parse error: {e}"); process::exit(1);
        });
        load_legacy_scene(&mut st_main, &scene);
        scene_for_sweeps = Some(scene);
    }

    if let Some(t) = bath_override {
        let g = st_main.gamma;
        st_main.bath_temp = t;
        set_gamma(&mut st_main, g);
        for &i in &st_main.slots.clone() { st_main.atoms[i*ATOM_STRIDE+13] = t; }
    }
    if sweep_morse || sweep_spark || sweep_photon || sweep {
        let scene = scene_for_sweeps.unwrap_or_else(|| {
            eprintln!("Sweeps require a JSON scene file, not a built-in id"); process::exit(1);
        });
        if sweep_morse       { run_sweep_morse(&scene, n_frames, sep); }
        else if sweep_spark  { run_sweep_spark(&scene, n_frames, sep); }
        else if sweep_photon { run_sweep_photon(&scene, n_frames, sep); }
        else                 { run_sweep(&scene, n_frames, sep); }
        return;
    }

    if do_spark {
        let (spark_f, mode, el_a, el_b, energy_kj) = if let Some(ref sc) = scene_for_sweeps {
            let sf = sc.spark_frame().unwrap_or(10);
            let mode_str = sc.ignition.mode.as_deref().unwrap_or("discharge");
            let mode: u8 = match mode_str { "photon"=>0, "collision"=>2, _=>1 };
            const EL_SYMS: &[&str] = &["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];
            let ea = sc.ignition.el_a.as_deref().and_then(|s| EL_SYMS.iter().position(|&e| e==s)).unwrap_or(255);
            let eb = sc.ignition.el_b.as_deref().and_then(|s| EL_SYMS.iter().position(|&e| e==s)).unwrap_or(255);
            (sf, mode, ea, eb, sc.ignition.energy_kj.unwrap_or(0.0))
        } else {
            let def = find_scene(scene_arg).unwrap();
            match &def.ignition {
                wasm_kernel::scenes::Ignition::Spark{frame,mode,el_a,el_b,energy_kj} => {
                    let m = match mode { wasm_kernel::scenes::InjMode::Photon=>0, wasm_kernel::scenes::InjMode::Collision=>2, _=>1 };
                    (*frame, m, *el_a, *el_b, *energy_kj)
                }
                _ => (10, 1, 255, 255, 0.0),
            }
        };
        for _ in 0..spark_f { step_frame_inner(&mut st_main); }
        inject_energy(&mut st_main, mode, el_a, el_b, energy_kj);
        eprintln!("[ignition] fired at frame {spark_f}");
    }
    run_single(&mut st_main, n_frames, sep, dump_atoms, dump_bo);
    if do_reaction { print_reaction_summary(&st_main); }
    if do_bonds    { print_bond_summary(&st_main); }
}
