//! The `qas_sim` single run as a function of its parameters.
//!
//! `run_single` builds a fresh `State` from a `RunParams`, runs it, and writes
//! everything a single run prints to the given sinks. It touches no global
//! mutable state, so a Matrix_Cell can call it on any Rayon thread with
//! `Vec<u8>` sinks and get the same bytes as the command line (Req 22.16).

use super::{commands, load_legacy_scene, molecules, output, LegacyScene, SpikeDetector};
use std::collections::BTreeMap;
use std::io::{self, Write};
use std::time::Instant;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_by_id_seeded, SceneDef};

/// What a single run prints besides the frame table.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct OutputFlags {
    pub csv:        bool,
    pub atoms:      bool,
    pub bo:         bool,
    pub reaction:   bool,
    pub bonds:      bool,
    /// `--molecules`: final-state formula line (stderr).
    pub molecules:  bool,
    /// `--events`: `EV` stderr lines.
    pub events:     bool,
    /// `--trans`: `TR` stderr lines.
    pub trans:      bool,
    pub state_hash: bool,
    /// `--obs`: Observables columns on every frame row.
    pub obs:        bool,
    pub no_timing:  bool,
}

impl OutputFlags {
    pub fn sep(&self) -> &'static str { if self.csv { "," } else { "\t" } }
}

/// Every input of one single run. `None` means "the scene's value".
#[derive(Debug, Clone)]
pub struct RunParams {
    /// Built-in scene id or legacy JSON scene path.
    pub scene:  String,
    pub preset: &'static KernelConfig,
    /// Plane_Alignment (`--align`); off unless requested (Req 15.6).
    pub align:  bool,
    pub seed:   Option<u64>,
    pub bath:   Option<f64>,
    pub gamma:  Option<f64>,
    pub morse:  Option<f64>,
    /// Fire the scene ignition after this many frames of the run (`--spark-at`).
    /// Frames ≥ `frames` never fire.
    pub spark:  Option<u64>,
    /// Plain `--spark` without `--spark-at`: the original behaviour, which runs
    /// the scene's ignition frame count unprinted before the `frames` printed
    /// frames. Ignored when `spark` is set.
    pub legacy_spark: bool,
    /// Ignition uses photolysis (mode 0) with this energy per target pair.
    /// Only takes effect when an ignition fires.
    pub photon: Option<f64>,
    /// `--commands`: timestamped user commands, sorted by frame; each
    /// applies after `frame` frames, before a `spark` at the same frame.
    pub commands: Vec<commands::Timed>,
    pub frames: u64,
    pub output: OutputFlags,
}

impl RunParams {
    pub fn from_args(a: &super::args::Args) -> Self {
        RunParams {
            scene:  a.scene.clone().unwrap_or_default(),
            preset: a.kernel_config(),
            align:  a.align,
            seed:   a.seed,
            bath:   a.bath,
            gamma:  a.gamma,
            morse:  a.morse,
            spark:  a.spark_at,
            legacy_spark: a.spark && a.spark_at.is_none(),
            photon: a.photon,
            commands: Vec::new(),
            frames: a.frames.unwrap_or(0),
            output: OutputFlags {
                csv: a.csv, atoms: a.atoms, bo: a.bo, reaction: a.reaction, bonds: a.bonds, molecules: a.molecules,
                events: a.events, trans: a.trans, state_hash: a.state_hash, obs: a.obs, no_timing: a.no_timing,
            },
        }
    }
}

/// Per-frame values a Matrix_Row needs, collected without changing output.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct CellProbe {
    /// KE / KE_target per printed frame.
    pub ke_ratio: Vec<f64>,
    /// Wall-clock milliseconds per `step_frame`; empty under `--no-timing`.
    pub frame_ms: Vec<f64>,
    /// Bond events over the run by pair type `"A-B"` (symbols in alphabetical order).
    pub formed:   BTreeMap<String, u32>,
    pub broken:   BTreeMap<String, u32>,
    /// Whether an ignition fired during the run.
    pub spark_fired: bool,
    /// `state_hash` of the final state.
    pub state_hash:  u64,
    /// Observables per printed frame (`st.obs` after each step).
    pub t_k:      Vec<f64>,
    pub p_bar:    Vec<f64>,
    pub etot:     Vec<f64>,
    /// E_tot at frame 0 of the printed run (before its first step).
    pub etot0:    Option<f64>,
    /// `st.obs` overflow counter after the last frame.
    pub overflow: u64,
    /// Input: capture `traj` every this many printed frames (0 = off).
    pub traj_stride: u64,
    /// `detail: traj` frames: frame 0, then every `traj_stride` printed
    /// frames. Collected here in the CLI, outside the kernel step.
    pub traj: Vec<super::matrix::row::TrajFrame>,
    /// Charge_Model the scene ran under a Charge_Model preset (`sqe::model_used`:
    /// "qeq", "sqe", "qeq-fallback"); None without one.
    pub charge_model_used: Option<String>,
}

impl CellProbe {
    /// Borrowed view for `matrix::row::Row::from_probe`.
    #[allow(dead_code)]
    pub fn view(&self) -> super::matrix::row::ProbeView<'_> {
        super::matrix::row::ProbeView {
            ke_ratio: &self.ke_ratio, frame_ms: &self.frame_ms,
            formed: &self.formed, broken: &self.broken,
            spark_fired: self.spark_fired, state_hash: self.state_hash,
            t_k: &self.t_k, p_bar: &self.p_bar, etot: &self.etot, etot0: self.etot0,
            overflow: self.overflow, charge_model_used: self.charge_model_used.as_deref(),
        }
    }
}

/// The scene a run was loaded from.
pub enum LoadedScene {
    Builtin(&'static SceneDef),
    Legacy(LegacyScene),
}

/// Ignition event: (default frame, mode, el_a, el_b, energy_kj).
type IgnitionSpec = (u64, u8, usize, usize, f64);

impl LoadedScene {
    /// The scene's ignition, with the same defaults as the original `--spark`
    /// path: frame 10, discharge, any element, 0 kJ/mol.
    pub fn ignition(&self) -> IgnitionSpec {
        let sym = |s: &Option<String>| s.as_deref()
            .and_then(|s| output::EL_SYMS.iter().position(|&e| e == s)).unwrap_or(255);
        match self {
            LoadedScene::Legacy(sc) => {
                let mode = match sc.ignition.mode.as_deref().unwrap_or("discharge") {
                    "photon" => 0, "collision" => 2, _ => 1,
                };
                (sc.spark_frame().unwrap_or(10), mode, sym(&sc.ignition.el_a), sym(&sc.ignition.el_b),
                 sc.ignition.energy_kj.unwrap_or(0.0))
            }
            LoadedScene::Builtin(def) => def.ignition_spec(),
        }
    }
    /// Fire the ignition now. Built-in scenes go through
    /// `SceneDef::fire_ignition` (the `wasm_fire_ignition` path, so Photolysis
    /// and ThermalPulse fire as in the browser); legacy scenes call
    /// `inject_energy` with `ignition()` and the `--photon` override.
    pub fn fire(&self, st: &mut State, photon: Option<f64>) {
        match self {
            LoadedScene::Builtin(def) => def.fire_ignition(st, photon),
            LoadedScene::Legacy(_) => {
                let (_, mut mode, a, b, mut e) = self.ignition();
                if let Some(p) = photon { mode = 0; e = p; }
                inject_energy(st, mode, a, b, e);
            }
        }
    }
}

/// Fresh `State` for `p`: scene, preset, seed, then the bath, γ, and Morse
/// overrides in that order (γ's thermostat terms depend on the bath).
pub fn build_state(p: &RunParams) -> Result<(State, LoadedScene), String> {
    let mut st = State::new();
    st.cfg = p.preset; // scene loaders keep the active config
    st.align = p.align;
    let scene = if let Some(def) = find_scene(&p.scene) {
        load_scene_by_id_seeded(&mut st, &p.scene, p.seed);
        LoadedScene::Builtin(def)
    } else {
        let json = std::fs::read_to_string(&p.scene)
            .map_err(|e| format!("Cannot read {}: {e}", p.scene))?;
        let sc: LegacyScene = serde_json::from_str(&json)
            .map_err(|e| format!("JSON parse error: {e}"))?;
        load_legacy_scene(&mut st, &sc);
        LoadedScene::Legacy(sc)
    };
    // Design error table: an Ewald box that needs more than the preset's
    // kmax is a scene load error; no run starts.
    st.elec_box_check().map_err(|e| format!("scene '{}' with config '{}': {e}", p.scene, st.cfg.name))?;
    if let Some(t) = p.bath {
        let g = st.gamma;
        st.bath_temp = t;
        set_gamma(&mut st, g);
        for &i in &st.slots.clone() { st.atoms[i*ATOM_STRIDE+13] = t; }
    }
    if let Some(g) = p.gamma { set_gamma(&mut st, g); }
    if let Some(m) = p.morse { st.morse_scale = m; }
    Ok((st, scene))
}

/// FNV-1a 64 over the little-endian bytes of the active slots' positions
/// (x, y, z), then velocities (vx, vy, vz), then element ids (as u64).
pub fn state_hash(st: &State) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut eat = |bytes: [u8; 8]| for b in bytes { h ^= b as u64; h = h.wrapping_mul(0x0000_0100_0000_01b3); };
    for off in [0usize, 3] {
        for &i in &st.slots {
            for d in 0..3 { eat(st.atoms[i*ATOM_STRIDE + off + d].to_le_bytes()); }
        }
    }
    for &i in &st.slots { eat((st.el_idx[i] as u64).to_le_bytes()); }
    h
}

/// `"A-B"` with the element symbols in alphabetical order.
pub fn pair_key(ei: usize, ej: usize) -> String {
    let a = output::EL_SYMS.get(ei).copied().unwrap_or("?");
    let b = output::EL_SYMS.get(ej).copied().unwrap_or("?");
    if a <= b { format!("{a}-{b}") } else { format!("{b}-{a}") }
}

fn io_err(e: io::Error) -> String { format!("write failed: {e}") }

/// Run one simulation and write its stdout and stderr to `out` and `err`.
pub fn run_single(p: &RunParams, out: &mut dyn Write, err: &mut dyn Write,
                  probe: &mut CellProbe) -> Result<(), String> {
    run_single_state(p, out, err, probe, &mut |_| {}).map(|_| ())
}

/// `run_single` that calls `on_init` with the state right after
/// `build_state` (frame 0) and returns the final state. Prints the same bytes.
pub fn run_single_state(p: &RunParams, out: &mut dyn Write, err: &mut dyn Write,
                        probe: &mut CellProbe, on_init: &mut dyn FnMut(&State))
                        -> Result<State, String> {
    let (mut st, scene) = build_state(p)?;
    on_init(&st);
    if st.cfg.charge_model != ChargeModel::None {
        probe.charge_model_used = Some(sqe::model_used(&st).to_string());
    }
    // `sqe-*` run header (design Component 9): the model used and, for a
    // scene outside HSTF, the missing elements and load-time edge pairs.
    if matches!(st.cfg.charge_model, ChargeModel::Sqe { .. }) {
        writeln!(err, "[charge_model] preset={} model={} {}", st.cfg.name, sqe::model_used(&st), sqe::fallback_detail(&st))
            .map_err(io_err)?;
    }
    // `eeqbc-*` run header: the scene's capacitance cutoff and elements.
    if matches!(st.cfg.charge_model, ChargeModel::Eeqbc { .. }) {
        writeln!(err, "[charge_model] preset={} model={} {}", st.cfg.name, sqe::model_used(&st), eeqbc::run_detail(&st))
            .map_err(io_err)?;
    }
    let default_frame = scene.ignition().0;

    if p.legacy_spark && p.spark.is_none() {
        for _ in 0..default_frame { step_frame_inner(&mut st); }
        scene.fire(&mut st, p.photon);
        probe.spark_fired = true;
        writeln!(err, "[ignition] fired at frame {default_frame}").map_err(io_err)?;
    }

    let sep = p.output.sep();
    let ke_target = R_GAS * st.bath_temp * st.n_atoms as f64;
    let initial_bonds = count_bonds(&st);
    let mut detector = SpikeDetector::new(ke_target, initial_bonds);

    output::print_frame_header(out, sep, p.output.obs).map_err(io_err)?;
    // Frame-0 Observables; recomputing forces here does not change later frames.
    refresh_obs(&mut st);
    probe.etot0 = Some(st.obs[OBS_ETOT]);
    if probe.traj_stride > 0 { probe.traj.push(molecules::traj_frame(&st, 0)); }

    let mut next_cmd = 0;
    for k in 0..p.frames {
        while let Some(c) = p.commands.get(next_cmd).filter(|c| c.frame <= k) {
            commands::apply(&mut st, &scene, &c.cmd);
            next_cmd += 1;
        }
        if p.spark == Some(k) {
            scene.fire(&mut st, p.photon);
            probe.spark_fired = true;
            writeln!(err, "[ignition] fired at frame {k}").map_err(io_err)?;
        }
        let t0 = (!p.output.no_timing).then(Instant::now);
        let n_ev = step_frame_inner(&mut st);
        if let Some(t0) = t0 { probe.frame_ms.push(t0.elapsed().as_secs_f64() * 1e3); }

        let ke    = total_ke(&st);
        let ratio = if ke_target > 0.0 { ke / ke_target } else { 0.0 };
        let bonds = count_bonds(&st);
        let z     = mean_z(&st);
        let z_max = max_z(&st);
        let spike = detector.feed(st.frame_count, ke, bonds);
        let ev_log = output::event_log(&st);
        probe.ke_ratio.push(ratio);
        probe.t_k.push(st.obs[OBS_T]);
        probe.p_bar.push(st.obs[OBS_P]);
        probe.etot.push(st.obs[OBS_ETOT]);
        if probe.traj_stride > 0 && (k + 1) % probe.traj_stride == 0 {
            probe.traj.push(molecules::traj_frame(&st, k + 1));
        }
        // Same reporter events as the `events` column and `--events` lines.
        for (i, j, formed) in output::frame_events(&st) {
            let key = pair_key(st.el_idx[i], st.el_idx[j]);
            let map = if formed { &mut probe.formed } else { &mut probe.broken };
            *map.entry(key).or_insert(0) += 1;
        }

        output::print_frame_row(out, sep, st.frame_count, ke, ke_target, ratio, bonds, z, z_max,
                                spike, n_ev, &ev_log,
                                &if p.output.obs { output::obs_cols(sep, &st) } else { String::new() })
            .map_err(io_err)?;
        if p.output.atoms { output::print_atoms(err, &st).map_err(io_err)?; }
        if p.output.bo    { output::print_bo(err, &st).map_err(io_err)?; }
        if p.output.events { output::print_events(err, &st).map_err(io_err)?; }
        if p.output.trans  { output::print_transitions(err, &st).map_err(io_err)?; }
    }

    let final_bonds    = count_bonds(&st);
    let final_ke_ratio = total_ke(&st) / ke_target;
    output::print_summary(err, &st, &detector, initial_bonds, final_bonds, final_ke_ratio)
        .map_err(io_err)?;
    if p.output.reaction { output::print_reaction_summary(err, &st).map_err(io_err)?; }
    if p.output.bonds    { output::print_bond_summary(err, &st).map_err(io_err)?; }
    if p.output.molecules { output::print_molecules(err, &st).map_err(io_err)?; }

    if matches!(st.cfg.charge_model, ChargeModel::Sqe { .. }) {
        let q = st.qeq;
        writeln!(err, "[charge_model] solves={} fails={} iters_mean={:.2} iters_max={} edges_last={} uncovered_edges={}",
                 q.solves, q.fails, q.iters_total as f64 / q.solves.max(1) as f64, q.iters_max, q.edges_last,
                 q.uncovered_edges).map_err(io_err)?;
    }
    if matches!(st.cfg.charge_model, ChargeModel::Eeqbc { .. }) {
        let q = st.qeq;
        let qmax = st.slots.iter().map(|&i| st.atoms[i * ATOM_STRIDE + 10].abs()).fold(0.0f64, f64::max);
        writeln!(err, "[charge_model] solves={} fails={} iters_mean={:.2} iters_max={} adj_solves={} adj_fails={} \
                       adj_iters_mean={:.2} adj_iters_max={} max_abs_q_final={:.4}",
                 q.solves, q.fails, q.iters_total as f64 / q.solves.max(1) as f64, q.iters_max, q.adj_solves, q.adj_fails,
                 q.adj_iters_total as f64 / q.adj_solves.max(1) as f64, q.adj_iters_max, qmax).map_err(io_err)?;
    }
    probe.state_hash = state_hash(&st);
    probe.overflow = st.overflow;
    if st.overflow > 0 {
        writeln!(err, "[warn] buffer overflow: {} entries dropped (events, transitions, or pairs)", st.overflow)
            .map_err(io_err)?;
    }
    if p.output.state_hash {
        writeln!(err, "HASH\t{:016x}", probe.state_hash).map_err(io_err)?;
    }
    Ok(st)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(scene: &str, frames: u64) -> RunParams {
        let argv = [scene, &frames.to_string()];
        RunParams::from_args(&super::super::args::parse(&argv).unwrap())
    }

    fn run(p: &RunParams) -> (String, String, CellProbe) {
        let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
        run_single(p, &mut o, &mut e, &mut probe).unwrap();
        (String::from_utf8(o).unwrap(), String::from_utf8(e).unwrap(), probe)
    }

    /// Task 5.31 (G39, G27): `hb-intermol` damps intermolecular H···O out of
    /// the overcoordination sum, which G27's linear onset uses to stop H₃O.
    /// On the T24 `knallgas` runs (spark at frame 10, catalog seed +0..+11),
    /// the H₃O + H₃O₂ count summed over the snapshots of the T24 window end
    /// (frames 2510..=3010, every 50) is within one persistent molecule of
    /// `baseline-pre-hb` (the `baseline` before the 5.31 fold) and below a
    /// third of `diag-g36-no-oclin` (no G27 term, the sink G27 closed).
    /// Recorded: 29 / 34 / 152.
    #[test]
    fn hb_intermol_does_not_bring_back_the_knallgas_h3o_sink() {
        let def = wasm_kernel::scenes::SCENES.iter().find(|d| d.id == "knallgas").unwrap();
        let s0 = wasm_kernel::scenes::layout_seed(def).unwrap_or(0);
        // (H₃O + H₃O₂ over the snapshots, H₂O at frame 3010) of one run.
        let sink = |cfg: &str, k: u64| -> (u32, u32) {
            let seed = s0.wrapping_add(k).to_string();
            let argv = ["knallgas", "2510", "--spark-at", "10", "--seed", &seed, "--config", cfg];
            let mut p = RunParams::from_args(&super::super::args::parse(&argv).unwrap());
            p.output.no_timing = true;
            let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
            let mut st = run_single_state(&p, &mut o, &mut e, &mut probe, &mut |_| {}).unwrap();
            let count = |st: &State| {
                let f = molecules::formulas(st);
                ["H3O", "H3O2"].iter().map(|k| f.get(*k).copied().unwrap_or(0)).sum::<u32>()
            };
            let mut n = count(&st);
            for _ in 0..10 {
                for _ in 0..50 { step_frame_inner(&mut st); }
                n += count(&st);
            }
            (n, molecules::formulas(&st).get("H2O").copied().unwrap_or(0))
        };
        let mut tot = [0u32; 3];
        for k in 0..12 {
            let r = ["baseline-pre-hb", "hb-intermol", "diag-g36-no-oclin"].map(|c| sink(c, k));
            eprintln!("knallgas seed +{k}: H3O+H3O2 snapshots pre-hb {} hb-intermol {} no-oclin {}; \
                       H2O {} / {} / {}", r[0].0, r[1].0, r[2].0, r[0].1, r[1].1, r[2].1);
            for c in 0..3 { tot[c] += r[c].0; }
        }
        eprintln!("totals: pre-hb {} hb-intermol {} no-oclin {}", tot[0], tot[1], tot[2]);
        // One H₃O that lives through the window counts 11, and which seeds
        // grow one is chaotic, so the margin is one such molecule; the sink
        // itself (no G27 term) is several times larger.
        assert!(tot[1] <= tot[0] + 11, "H3O sink under hb-intermol: {} vs baseline-pre-hb {}", tot[1], tot[0]);
        assert!(3 * tot[1] < tot[2], "hb-intermol {} near the no-oclin sink {}", tot[1], tot[2]);
        assert!(tot[2] > tot[0] + 11, "reference: no-oclin {} should show the sink (baseline-pre-hb {})", tot[2], tot[0]);
    }

    #[test]
    fn repeat_runs_and_threads_give_identical_bytes() {
        let mut p = params("knallgas", 30);
        p.output.no_timing = true;
        p.output.atoms = true;
        let a = run(&p);
        let b = std::thread::spawn({ let p = p.clone(); move || run(&p) }).join().unwrap();
        assert_eq!(a, b);
        assert!(a.2.frame_ms.is_empty());
        assert_eq!(a.2.ke_ratio.len(), 30);
        assert_eq!(a.0.lines().count(), 31);
    }

    #[test]
    fn probe_matches_printed_ratio_and_events() {
        let mut p = params("knallgas", 40);
        p.spark = Some(5);
        let (out, _, probe) = run(&p);
        assert!(probe.spark_fired);
        assert_eq!(probe.frame_ms.len(), 40);
        let (mut formed, mut broken) = (0u32, 0u32);
        for (row, r) in out.lines().skip(1).zip(&probe.ke_ratio) {
            let cols: Vec<&str> = row.split('\t').collect();
            assert_eq!(cols[3], format!("{r:.3}"));
            formed += cols[9].matches("FORMED").count() as u32;
            broken += cols[9].matches("BROKEN").count() as u32;
        }
        assert_eq!(probe.formed.values().sum::<u32>(), formed);
        assert_eq!(probe.broken.values().sum::<u32>(), broken);
        assert!(probe.formed.keys().chain(probe.broken.keys()).all(|k| {
            let (a, b) = k.split_once('-').unwrap(); a <= b
        }));
    }

    #[test]
    fn events_and_trans_lines_match_reporter() {
        let mut p = params("knallgas", 40);
        p.spark = Some(5);
        p.output.no_timing = true;
        let (out0, err0, probe0) = run(&p);
        p.output.events = true;
        p.output.trans = true;
        let (out, err, probe) = run(&p);
        assert_eq!((out0, probe0), (out, probe.clone()), "stdout and probe unchanged by the flags");
        let ev: Vec<Vec<&str>> = err.lines().filter(|l| l.starts_with("EV\t"))
            .map(|l| l.split('\t').collect()).collect();
        assert!(!err0.contains("EV\t") && !err0.contains("TR\t"));
        let formed = ev.iter().filter(|c| c[4] == "FORMED").count() as u32;
        let broken = ev.iter().filter(|c| c[4] == "BROKEN").count() as u32;
        assert_eq!(formed, probe.formed.values().sum::<u32>());
        assert_eq!(broken, probe.broken.values().sum::<u32>());
        let cfg = p.preset;
        let mut n_tr = 0;
        for l in err.lines().filter(|l| l.starts_with("TR\t")) {
            let c: Vec<&str> = l.split('\t').collect();
            assert_eq!(c.len(), 5, "{l}");
            let bo: f64 = c[4].parse().unwrap();
            assert!(bo >= cfg.report_off - 5e-5 && bo <= cfg.report_on + 5e-5, "{l}");
            n_tr += 1;
        }
        assert!(n_tr > 0, "knallgas has in-between pairs after ignition");
    }

    #[test]
    fn obs_appends_columns_and_fills_probe() {
        let mut p = params("water_cluster", 20);
        p.output.no_timing = true;
        let (out0, _, probe0) = run(&p);
        p.output.obs = true;
        let (out, _, probe) = run(&p);
        assert_eq!(probe0, probe, "probe does not depend on --obs");
        let extra = ["T_K", "P_bar", "ke_kj", "pe_kj", "etot_kj", "n_trans"];
        for (a, b) in out0.lines().zip(out.lines()) {
            let (a, b): (Vec<&str>, Vec<&str>) = (a.split('\t').collect(), b.split('\t').collect());
            assert_eq!(&b[..a.len()], &a[..], "existing columns unchanged");
            assert_eq!(b.len(), a.len() + extra.len());
        }
        assert_eq!(&out.lines().next().unwrap().split('\t').collect::<Vec<_>>()[10..], &extra);
        assert_eq!(probe.t_k.len(), 20);
        assert!(probe.t_k.iter().all(|t| *t > 0.0) && probe.p_bar.iter().all(|x| x.is_finite()));
        assert!(probe.etot0.unwrap().is_finite() && probe.overflow == 0);
    }
    #[test]
    fn spark_at_past_end_never_fires_and_state_hash_line() {
        let mut p = params("knallgas", 10);
        p.spark = Some(10);
        p.output.state_hash = true;
        let (_, err, probe) = run(&p);
        assert!(!probe.spark_fired);
        assert!(!err.contains("[ignition]"));
        let last = err.lines().last().unwrap();
        assert_eq!(last, format!("HASH\t{:016x}", probe.state_hash));
        // Without the flag nothing is printed, but the probe still has the hash.
        p.output.state_hash = false;
        let (_, err2, probe2) = run(&p);
        assert!(!err2.contains("HASH"));
        assert_eq!(probe2.state_hash, probe.state_hash);
    }

    #[test]
    fn morse_and_photon_change_the_state() {
        let base = params("knallgas", 20);
        let h0 = run(&base).2.state_hash;
        let mut m = base.clone(); m.morse = Some(2.0);
        assert_ne!(run(&m).2.state_hash, h0);
        let mut s = base.clone(); s.spark = Some(3);
        let mut ph = s.clone(); ph.photon = Some(50.0);
        assert_ne!(run(&s).2.state_hash, run(&ph).2.state_hash);
        // Photon alone fires nothing.
        let mut only = base.clone(); only.photon = Some(50.0);
        assert_eq!(run(&only).2.state_hash, h0);
    }

    #[test]
    fn state_hash_is_fnv1a_over_slots() {
        let mut st = State::new();
        assert_eq!(state_hash(&st), 0xcbf2_9ce4_8422_2325);
        load_scene_by_id_seeded(&mut st, "knallgas", None);
        let h = state_hash(&st);
        st.atoms[st.slots[0]*ATOM_STRIDE + 4] += 1e-12;
        assert_ne!(state_hash(&st), h);
    }

    #[test]
    fn missing_scene_is_an_error() {
        let p = params("no/such/scene.json", 5);
        let r = run_single(&p, &mut Vec::new(), &mut Vec::new(), &mut CellProbe::default());
        assert!(r.unwrap_err().contains("Cannot read"));
    }
}
