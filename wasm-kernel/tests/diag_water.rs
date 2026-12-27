//! Task 24.2 diagnostics: why `knallgas` forms no H₂O.
//!
//! Isolated mechanism experiments on hand-built states. Every test is
//! `#[ignore]`d documentation: it prints tables and asserts nothing about the
//! physics, so it never gates `cargo test`. Results are written up in
//! `docs/physics-gaps.md` (G22+).
//!
//! Run all (prints to stdout):
//!   cargo test --release --features cli --test diag_water -- --ignored --nocapture --test-threads 1
//! or one experiment, e.g. `... --test diag_water pair_profiles -- --ignored --nocapture`.
use std::collections::BTreeMap;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id_seeded, EL_TABLE, PAIR_TABLE};

const H: usize = 0;
const O: usize = 3;
const MASS: [f64; 4] = [1.008, 12.011, 14.007, 15.999];
const SYM: [&str; 4] = ["H", "C", "N", "O"];

// ── State construction ───────────────────────────────────────────────────────

fn new_state(preset: &str, w: f64, h: f64, d: f64, bath: f64, gamma: f64) -> State {
    let mut st = State::new();
    st.set_config(preset).unwrap();
    st.el_table[..EL_TABLE.len()].copy_from_slice(&EL_TABLE);
    st.load_pair_table(&PAIR_TABLE);
    st.width_pm = w; st.height_pm = h; st.depth_pm = d; st.pad_pm = 75.0;
    st.bath_temp = bath;
    set_gamma(&mut st, gamma);
    st
}

fn add_atom(st: &mut State, el: usize, p: [f64; 3], v: [f64; 3]) -> usize {
    let slot = (0..MAX_ATOMS).find(|&k| !st.active[k]).unwrap();
    let b = slot * ATOM_STRIDE;
    let eb = el * EL_STRIDE;
    st.atoms[b..b + 14].copy_from_slice(&[p[0], p[1], p[2], v[0], v[1], v[2], 0.0, 0.0, 0.0,
        MASS[el], 0.0, st.el_table[eb], st.el_table[eb + 1], st.bath_temp]);
    st.reax[slot * REAX_STRIDE..slot * REAX_STRIDE + 3]
        .copy_from_slice(&[st.el_table[eb + 2], st.el_table[eb + 3], st.el_table[eb + 4]]);
    st.el_idx[slot] = el;
    st.active[slot] = true;
    st.rebuild_slots();
    slot
}

fn seed(st: &mut State, i: usize, j: usize) {
    let (de, r0, al, ..) = pair_params(st, st.el_idx[i], st.el_idx[j]);
    report::seed_bond(st, i, j, de, r0, al);
}

/// H–O–H angle term as the scene layout writes it for water (θ₀ = 104.5°).
fn seed_water_angle(st: &mut State, c: usize, j: usize, k: usize) {
    let n = st.n_angles;
    st.angles[n * ANGLE_STRIDE..(n + 1) * ANGLE_STRIDE]
        .copy_from_slice(&[c as f64, j as f64, k as f64, -0.250549, 0.937225, 600.499, 96.0, 96.0]);
    st.n_angles += 1;
}

struct Rng(u64);
impl Rng {
    fn uni(&mut self) -> f64 { (xorshift64(&mut self.0) >> 11) as f64 / (1u64 << 53) as f64 }
    fn gauss(&mut self) -> f64 { normal(&mut self.0) }
    fn unit(&mut self) -> [f64; 3] {
        let v = [self.gauss(), self.gauss(), self.gauss()];
        let n = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
        [v[0] / n, v[1] / n, v[2] / n]
    }
    fn maxwell(&mut self, el: usize, t: f64) -> [f64; 3] {
        let s = (R_GAS * t / MASS[el]).sqrt();
        [s * self.gauss(), s * self.gauss(), s * self.gauss()]
    }
}

/// Molecule templates placed on a jittered grid: each entry is a list of
/// (element, offset) with offsets in pm, plus the bonds to seed.
type Mol = (&'static [(usize, [f64; 3])], &'static [(usize, usize)]);
const ATOM_H: Mol = (&[(H, [0.0; 3])], &[]);
const ATOM_O: Mol = (&[(O, [0.0; 3])], &[]);
const MOL_OH: Mol = (&[(O, [0.0; 3]), (H, [96.0, 0.0, 0.0])], &[(0, 1)]);
const MOL_H2: Mol = (&[(H, [0.0; 3]), (H, [74.0, 0.0, 0.0])], &[(0, 1)]);
const MOL_O2: Mol = (&[(O, [0.0; 3]), (O, [121.0, 0.0, 0.0])], &[(0, 1)]);
const MOL_H2O: Mol = (&[(O, [0.0; 3]), (H, [96.0, 0.0, 0.0]), (H, [-24.05, 92.94, 0.0])], &[(0, 1), (0, 2)]);

/// Fill the box with `mix` (molecule, count) on a jittered grid with random
/// orientation and Maxwell velocities at the bath; zero total momentum.
fn fill(st: &mut State, mix: &[(Mol, usize)], angles: bool, seed_v: u64) {
    let mut rng = Rng(seed_v.max(1));
    let n_mol: usize = mix.iter().map(|m| m.1).sum();
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    // Grid with ≥ n_mol cells, cell edge from the volume.
    let a = (w * h * d / n_mol as f64).cbrt();
    let (nx, ny, nz) = ((w / a).ceil() as usize, (h / a).ceil() as usize, (d / a).ceil() as usize);
    let mut cells: Vec<usize> = (0..nx * ny * nz).collect();
    for k in (1..cells.len()).rev() { let r = (rng.uni() * (k + 1) as f64) as usize; cells.swap(k, r.min(k)); }
    let mut ci = 0;
    for &((atoms, bonds), count) in mix {
        for _ in 0..count {
            let c = cells[ci]; ci += 1;
            let (ix, iy, iz) = (c % nx, (c / nx) % ny, c / (nx * ny));
            let jit = |r: &mut Rng| (r.uni() - 0.5) * 0.3;
            let cen = [(ix as f64 + 0.5 + jit(&mut rng)) * w / nx as f64,
                       (iy as f64 + 0.5 + jit(&mut rng)) * h / ny as f64,
                       (iz as f64 + 0.5 + jit(&mut rng)) * d / nz as f64 - d * 0.5];
            // Random rotation: orthonormal frame from two random vectors.
            let e1 = rng.unit();
            let t = rng.unit();
            let dot = e1[0] * t[0] + e1[1] * t[1] + e1[2] * t[2];
            let mut e2 = [t[0] - dot * e1[0], t[1] - dot * e1[1], t[2] - dot * e1[2]];
            let n2 = (e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2]).sqrt();
            e2 = [e2[0] / n2, e2[1] / n2, e2[2] / n2];
            let slots: Vec<usize> = atoms.iter().map(|&(el, o)| {
                let p = [cen[0] + o[0] * e1[0] + o[1] * e2[0], cen[1] + o[0] * e1[1] + o[1] * e2[1],
                         cen[2] + o[0] * e1[2] + o[1] * e2[2]];
                let v = rng.maxwell(el, st.bath_temp);
                add_atom(st, el, p, v)
            }).collect();
            for &(i, j) in bonds { seed(st, slots[i], slots[j]); }
            if angles && atoms.len() == 3 { seed_water_angle(st, slots[0], slots[1], slots[2]); }
        }
    }
    let (mut p, mut m) = ([0.0; 3], 0.0);
    for &i in &st.slots { for k in 0..3 { p[k] += st.atoms[i * ATOM_STRIDE + 9] * st.atoms[i * ATOM_STRIDE + 3 + k]; } m += st.atoms[i * ATOM_STRIDE + 9]; }
    for &i in &st.slots.clone() { for k in 0..3 { st.atoms[i * ATOM_STRIDE + 3 + k] -= p[k] / m; } }
}

// ── Observables ──────────────────────────────────────────────────────────────

fn reported(st: &State) -> Vec<(usize, usize)> {
    (0..st.n_bonds).filter(|&b| st.bonds[b * BOND_STRIDE + 5] >= 0.5 && st.bonds[b * BOND_STRIDE + 6] >= 0.5)
        .map(|b| (st.bonds[b * BOND_STRIDE] as usize, st.bonds[b * BOND_STRIDE + 1] as usize)).collect()
}

/// Formula → count over connected components of the reported-bond graph
/// (same rule and H-first order as `qas_sim/molecules.rs` for H/O systems).
fn population(st: &State) -> BTreeMap<String, u32> {
    let mut adj: BTreeMap<usize, Vec<usize>> = st.slots.iter().map(|&s| (s, vec![])).collect();
    for (i, j) in reported(st) { adj.get_mut(&i).unwrap().push(j); adj.get_mut(&j).unwrap().push(i); }
    let mut seen = std::collections::BTreeSet::new();
    let mut out = BTreeMap::new();
    for &s in &st.slots {
        if !seen.insert(s) { continue; }
        let (mut nh, mut no, mut q) = (0, 0, vec![s]);
        while let Some(k) = q.pop() {
            if st.el_idx[k] == H { nh += 1 } else { no += 1 }
            for &n in &adj[&k] { if seen.insert(n) { q.push(n); } }
        }
        let part = |s: &str, n: u32| match n { 0 => String::new(), 1 => s.into(), n => format!("{s}{n}") };
        *out.entry(part("H", nh) + &part("O", no)).or_insert(0) += 1;
    }
    out
}

fn fmt_pop(p: &BTreeMap<String, u32>) -> String {
    let mut v: Vec<_> = p.iter().collect();
    v.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
    v.iter().map(|(k, n)| format!("{k}:{n}")).collect::<Vec<_>>().join(" ")
}

/// Mean KE per atom of element `el` over 1.5·R·T_bath.
fn ke_ratio_el(st: &State, el: usize) -> f64 {
    let (mut ke, mut n) = (0.0, 0);
    for &i in &st.slots {
        if st.el_idx[i] != el { continue; }
        let b = i * ATOM_STRIDE;
        ke += 0.5 * st.atoms[b + 9] * (st.atoms[b + 3].powi(2) + st.atoms[b + 4].powi(2) + st.atoms[b + 5].powi(2));
        n += 1;
    }
    if n == 0 { f64::NAN } else { ke / n as f64 / (1.5 * R_GAS * st.bath_temp) }
}

#[derive(Default)]
struct Ev { formed: BTreeMap<&'static str, u32>, broken: BTreeMap<&'static str, u32> }
impl Ev {
    fn take(&mut self, st: &State) {
        for e in 0..st.n_events {
            let (i, j, k) = (st.events[e * 3] as usize, st.events[e * 3 + 1] as usize, st.events[e * 3 + 2]);
            let key = match (st.el_idx[i].min(st.el_idx[j]), st.el_idx[i].max(st.el_idx[j])) {
                (0, 0) => "H-H", (0, 3) => "H-O", (3, 3) => "O-O", _ => "?" };
            *(if k > 0 { &mut self.formed } else { &mut self.broken }).entry(key).or_insert(0) += 1;
        }
    }
    fn fmt(&self) -> String {
        ["H-H", "H-O", "O-O"].iter().map(|k| format!("{k} +{}/-{}",
            self.formed.get(k).unwrap_or(&0), self.broken.get(k).unwrap_or(&0))).collect::<Vec<_>>().join("  ")
    }
}

/// Run `frames`, printing population, KE ratios and events every `every` frames.
fn trace(label: &str, st: &mut State, frames: u64, every: u64, spark_at: Option<u64>) -> BTreeMap<String, u32> {
    println!("── {label}");
    println!("  frame {:>5}  KE_H {:>6}  KE_O {:>6}  {}", 0, "-", "-", fmt_pop(&population(st)));
    let mut ev = Ev::default();
    for f in 0..frames {
        if spark_at == Some(f) { inject_energy(st, 0, O, O, 600.0); }
        step_frame_inner(st);
        ev.take(st);
        if (f + 1) % every == 0 || f + 1 == frames {
            println!("  frame {:>5}  KE_H {:>6.2}  KE_O {:>6.2}  {:<48} {}", f + 1, ke_ratio_el(st, H),
                     ke_ratio_el(st, O), fmt_pop(&population(st)), ev.fmt());
        }
    }
    population(st)
}

// ── Experiments ──────────────────────────────────────────────────────────────

/// (1) Two-body radial profile for H–H, H–O, O–O: force on the second atom
/// (> 0 pushes apart), the kernel PE, and U_eff(r) = ∫_r^∞ F dr' (the work
/// an approaching atom must do; equals PE only for a conservative force).
#[test]
#[ignore]
fn pair_profiles() {
    for preset in ["baseline", "conservative-bo", "morse-taper"] {
        for (ea, eb) in [(H, H), (H, O), (O, O)] {
            let (de, r0, ..) = { let st = new_state(preset, 4000.0, 4000.0, 4000.0, 298.0, 0.0); pair_params(&st, ea, eb) };
            let dr = 0.5;
            let mut rows = vec![];
            let mut r = 790.0;
            while r >= 0.6 * r0 {
                let mut st = new_state(preset, 4000.0, 4000.0, 4000.0, 298.0, 0.0);
                add_atom(&mut st, ea, [2000.0, 2000.0, 0.0], [0.0; 3]);
                let j = add_atom(&mut st, eb, [2000.0 + r, 2000.0, 0.0], [0.0; 3]);
                st.pe_on = true;
                accumulate_forces(&mut st);
                rows.push((r, st.atoms[j * ATOM_STRIDE + 6], st.pe));
                r -= dr;
            }
            // U_eff by trapezoid from the far end inward.
            let mut u = 0.0; let mut ueff = vec![0.0];
            for k in 1..rows.len() { u += 0.5 * (rows[k].1 + rows[k - 1].1) * dr; ueff.push(u); }
            // LJ part as applied (G15 sign quirk: repulsive-positive force is −lj_force·w).
            let el = |e: usize| pair::ElParams { sigma: EL_TABLE[e * EL_STRIDE + 1], epsilon: EL_TABLE[e * EL_STRIDE],
                x1: EL_TABLE[e * EL_STRIDE + EL_UFF_X1], d1: EL_TABLE[e * EL_STRIDE + EL_UFF_D1] };
            let (sig, eps) = pair::lj_mix(NbSet::LegacyLB, &el(ea), &el(eb));
            let f_lj = |r: f64| -pair::lj_force(r, sig, eps) * pair::lj_weight(bond_order_sigma(r, r0), false);
            let mut ul = 0.0; let mut ulj = vec![0.0];
            for k in 1..rows.len() { ul += 0.5 * (f_lj(rows[k].0) + f_lj(rows[k - 1].0)) * dr; ulj.push(ul); }
            let (kmax, umax) = ueff.iter().enumerate().fold((0, f64::MIN), |a, (k, &v)| if v > a.1 { (k, v) } else { a });
            let (kmin, umin) = ueff.iter().enumerate().fold((0, f64::MAX), |a, (k, &v)| if v < a.1 { (k, v) } else { a });
            let pemax = rows.iter().fold((0.0, f64::MIN), |a, r| if r.2 > a.1 { (r.0, r.2) } else { a });
            println!("{preset:16} {}-{}  De={de} r0={r0}  U_eff barrier {umax:7.2} kJ/mol at r={:6.1} pm  well {umin:8.2} at r={:6.1}  PE max {:7.2} at r={:6.1}",
                SYM[ea], SYM[eb], rows[kmax].0, rows[kmin].0, pemax.1, pemax.0);
            for &rr in &[0.8, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4, 2.6] {
                let k = rows.iter().position(|x| x.0 <= rr * r0).unwrap();
                println!("      r={:5.2}·r0 ({:6.1} pm)  F={:9.4}  PE={:9.3}  U_eff={:9.3}  U_LJ(applied)={:8.3}  BO_σ={:.3}",
                    rr, rows[k].0, rows[k].1, rows[k].2, ueff[k], ulj[k], bond_order_sigma(rows[k].0, r0));
            }
        }
    }
}

/// (2) Head-on collisions at a fixed relative KE, NVE (γ = 0) and γ = 0.05:
/// minimum separation, maximum BO_σ, and whether the pair is reported at the
/// end. Targets: free H, free O, OH radical (H aimed at O along the
/// 104.5° direction, so the product would be bent water).
#[test]
#[ignore]
fn collisions() {
    let rt = R_GAS * 298.0;
    for preset in ["baseline", "conservative-bo"] {
        for (name, target) in [("H+H", 0), ("H+O", 1), ("H+OH", 2)] {
            for ke_rt in [1.5, 3.0, 10.0, 30.0] {
                for gamma in [0.0, 0.05] {
                    let mut st = new_state(preset, 4000.0, 4000.0, 4000.0, 298.0, gamma);
                    st.bath_temp = if gamma > 0.0 { 298.0 } else { 0.0 };
                    let c = [2000.0, 2000.0, 0.0];
                    let (tgt, tgt_el, dir) = match target {
                        0 => (add_atom(&mut st, H, c, [0.0; 3]), H, [1.0, 0.0, 0.0]),
                        1 => (add_atom(&mut st, O, c, [0.0; 3]), O, [1.0, 0.0, 0.0]),
                        _ => {
                            let o = add_atom(&mut st, O, c, [0.0; 3]);
                            let h1 = add_atom(&mut st, H, [c[0] - 96.0, c[1], c[2]], [0.0; 3]);
                            seed(&mut st, o, h1);
                            // H–O–H 104.5°: the incoming H direction from O.
                            let th = 104.5f64.to_radians();
                            (o, O, [-th.cos(), th.sin(), 0.0])
                        }
                    };
                    let _ = tgt_el;
                    let mu = MASS[H] * MASS[tgt_el] / (MASS[H] + MASS[tgt_el]);
                    let v = (2.0 * ke_rt * rt / mu).sqrt();
                    let start = 600.0;
                    // Put the target at rest and give the incoming H all of v·μ/m_H
                    // in the COM frame is not needed: relative velocity v.
                    let p = [c[0] + dir[0] * start, c[1] + dir[1] * start, c[2]];
                    let hi = add_atom(&mut st, H, p, [-dir[0] * v, -dir[1] * v, 0.0]);
                    for &i in &st.slots { st.atoms[i * ATOM_STRIDE + 13] = st.bath_temp; }
                    let (mut rmin, mut bomax) = (f64::MAX, 0.0f64);
                    let r0 = pair_params(&st, H, tgt_el).1;
                    let mut first_bound = None;
                    for f in 0..2000u64 {
                        step_frame_inner(&mut st);
                        let (dx, dy, dz) = mic(st.atoms[hi * 14] - st.atoms[tgt * 14], st.atoms[hi * 14 + 1] - st.atoms[tgt * 14 + 1],
                                               st.atoms[hi * 14 + 2] - st.atoms[tgt * 14 + 2], st.width_pm, st.height_pm, st.depth_pm);
                        let r = (dx * dx + dy * dy + dz * dz).sqrt();
                        rmin = rmin.min(r);
                        bomax = bomax.max(bond_order_sigma(r, r0));
                        if first_bound.is_none() && report::is_reported(&st, hi, tgt) { first_bound = Some(f); }
                    }
                    let bound = report::is_reported(&st, hi, tgt);
                    println!("{preset:16} {name:5} KE={ke_rt:5.1}RT ({:6.1} kJ/mol) γ={gamma:<5} r_min={rmin:6.1} pm ({:4.2}·r0)  BO_max={bomax:.3}  reported@{:?}  bound_at_end={bound}  final {}",
                        ke_rt * rt, rmin / r0, first_bound, fmt_pop(&population(&st)));
                }
            }
        }
    }
}

/// (3) Gas-phase mechanism experiments in the knallgas box (1800×1200×800 pm),
/// 298 K: free H atoms only; H + O atoms; OH + H; O atoms; O₂ only; and seeded
/// water with and without the H–O–H angle term.
#[test]
#[ignore]
fn gas_experiments() {
    let cases: &[(&str, &[(Mol, usize)], bool)] = &[
        ("16 H atoms (H+H→H2?)", &[(ATOM_H, 16)], false),
        ("8 H + 8 O atoms", &[(ATOM_H, 8), (ATOM_O, 8)], false),
        ("8 OH + 8 H (H+OH→H2O?)", &[(MOL_OH, 8), (ATOM_H, 8)], false),
        ("8 O atoms (O chains?)", &[(ATOM_O, 8)], false),
        ("4 O2 + 8 H2, no spark", &[(MOL_O2, 4), (MOL_H2, 8)], false),
        ("4 O atoms + 8 H2 (O+H2→OH+H?)", &[(ATOM_O, 4), (MOL_H2, 8)], false),
        ("8 H2O seeded, no angle term", &[(MOL_H2O, 8)], false),
        ("8 H2O seeded, with angle term", &[(MOL_H2O, 8)], true),
    ];
    for &(label, mix, angles) in cases {
        for preset in ["baseline", "conservative-bo"] {
            for gamma in [0.005, 0.05, 0.3] {
                let mut st = new_state(preset, 1800.0, 1200.0, 800.0, 298.0, gamma);
                fill(&mut st, mix, angles, 11);
                trace(&format!("{label}  preset={preset} γ={gamma}"), &mut st, 3000, 1000, None);
            }
        }
    }
}

/// (4) Box size / density: 16 H atoms in a 2× and 4× larger cubic box (side a
/// multiple of 800 pm) vs the knallgas box, γ = 0.05 — does recombination
/// depend on encounter rate or is it blocked per encounter?
#[test]
#[ignore]
fn density() {
    for preset in ["baseline", "conservative-bo"] {
        for (w, h, d) in [(1800.0, 1200.0, 800.0), (1600.0, 1600.0, 1600.0), (2400.0, 2400.0, 2400.0)] {
            let mut st = new_state(preset, w, h, d, 298.0, 0.05);
            fill(&mut st, &[(ATOM_H, 16)], false, 11);
            trace(&format!("16 H in {w}×{h}×{d}  preset={preset}"), &mut st, 3000, 3000, None);
        }
    }
}

/// (5) Per-frame trace of the real `knallgas` scene (seed 11, photon 600 kJ/mol
/// O–O at frame 10): populations, per-species KE / (1.5 R T_bath), events.
#[test]
#[ignore]
fn knallgas_trace() {
    for (preset, gamma, bath) in [("baseline", 0.005, 298.0), ("baseline", 0.05, 298.0),
                                  ("conservative-bo", 0.005, 298.0), ("conservative-bo", 0.005, 1000.0)] {
        let mut st = State::new();
        st.set_config(preset).unwrap();
        load_scene_by_id_seeded(&mut st, "knallgas", Some(11));
        st.bath_temp = bath;
        set_gamma(&mut st, gamma);
        for &i in &st.slots.clone() { st.atoms[i * ATOM_STRIDE + 13] = bath; }
        trace(&format!("knallgas seed 11 preset={preset} γ={gamma} bath={bath}"), &mut st, 3010, 100, Some(10));
    }
}

/// (6) LEPS / three-body term for H approaching OH: radial work on the incoming
/// H along the H–O–H 104.5° direction with the full kernel, versus the sum of
/// the two-body H–O and H–H forces (pair-only states). The difference is the
/// three-body (Delta-LEPS) contribution; overcoordination is 0 here (ΣBO ≤ 2).
#[test]
#[ignore]
fn leps_h_plus_oh() {
    for preset in ["baseline", "conservative-bo"] {
        let th = 104.5f64.to_radians();
        let dir = [-th.cos(), th.sin(), 0.0];
        let c = [2000.0, 2000.0, 0.0];
        let h1p = [c[0] - 96.0, c[1], c[2]];
        let force_on = |atoms: &[(usize, [f64; 3])], probe: usize| -> f64 {
            let mut st = new_state(preset, 4000.0, 4000.0, 4000.0, 298.0, 0.0);
            let slots: Vec<usize> = atoms.iter().map(|&(e, p)| add_atom(&mut st, e, p, [0.0; 3])).collect();
            accumulate_forces(&mut st);
            let s = slots[probe];
            st.atoms[s * 14 + 6] * dir[0] + st.atoms[s * 14 + 7] * dir[1]
        };
        let dr = 0.5;
        let (mut w3, mut w2) = (0.0, 0.0);
        let (mut prev3, mut prev2) = (None::<f64>, None::<f64>);
        let mut out = vec![];
        let mut r = 400.0;
        while r >= 80.0 {
            let p = [c[0] + dir[0] * r, c[1] + dir[1] * r, c[2]];
            let f3 = force_on(&[(O, c), (H, h1p), (H, p)], 2);
            let f2 = force_on(&[(O, c), (H, p)], 1) + force_on(&[(H, h1p), (H, p)], 1);
            if let (Some(a), Some(b)) = (prev3, prev2) { w3 += 0.5 * (a + f3) * dr; w2 += 0.5 * (b + f2) * dr; }
            prev3 = Some(f3); prev2 = Some(f2);
            out.push((r, f3, f2, w3, w2));
            r -= dr;
        }
        println!("── {preset}: H → OH along 104.5°, r = O···H distance");
        for &(r, f3, f2, w3, w2) in out.iter().filter(|x| (x.0 as i64) % 10 == 0 && x.0.fract() == 0.0 && x.0 <= 240.0) {
            println!("  r={r:5.0}  F_full={f3:8.3}  F_2body={f2:8.3}  U_full={w3:8.2}  U_2body={w2:8.2}  Δ(3-body)={:7.2}", w3 - w2);
        }
    }
}

/// (7) O atom approaching H₂ (collinear O···H–H and broadside to the bond
/// midpoint): the H–H stretching force on the far/second H with the full
/// kernel versus the H–H pair alone. A positive Δ pulls the bond apart; this
/// is the three-body (Delta-LEPS, cutoff 2.5·r0_OH = 240 pm) term.
#[test]
#[ignore]
fn leps_o_plus_h2() {
    for preset in ["baseline", "conservative-bo"] {
        for geom in ["collinear", "broadside"] {
            println!("── {preset}: O → H2 {geom}, d = O to nearest H (collinear) or to bond midpoint (broadside)");
            for d in [300.0, 260.0, 240.0, 220.0, 200.0, 180.0, 170.0, 160.0, 140.0, 120.0] {
                let c = [2000.0, 2000.0, 0.0];
                let (h1, h2, o) = if geom == "collinear" {
                    (c, [c[0] + 74.0, c[1], c[2]], [c[0] - d, c[1], c[2]])
                } else {
                    ([c[0] - 37.0, c[1], c[2]], [c[0] + 37.0, c[1], c[2]], [c[0], c[1] + d, c[2]])
                };
                let fx_h2 = |with_o: bool| {
                    let mut st = new_state(preset, 4000.0, 4000.0, 4000.0, 298.0, 0.0);
                    add_atom(&mut st, H, h1, [0.0; 3]);
                    let j = add_atom(&mut st, H, h2, [0.0; 3]);
                    if with_o { add_atom(&mut st, O, o, [0.0; 3]); }
                    accumulate_forces(&mut st);
                    st.atoms[j * 14 + 6]
                };
                let (full, pair) = (fx_h2(true), fx_h2(false));
                let o_h2 = {
                    let mut st = new_state(preset, 4000.0, 4000.0, 4000.0, 298.0, 0.0);
                    let j = add_atom(&mut st, H, h2, [0.0; 3]);
                    add_atom(&mut st, O, o, [0.0; 3]);
                    accumulate_forces(&mut st);
                    st.atoms[j * 14 + 6]
                };
                println!("  d={d:5.0}  F_x(second H): full={full:8.3}  H–H only={pair:8.3}  O–H pair={o_h2:8.3}  Δ(3-body)={:8.3}",
                         full - pair - o_h2);
            }
        }
    }
}

const MOL_H2O2: Mol = (&[(H, [-30.0, 91.0, 0.0]), (O, [0.0; 3]), (O, [147.5, 0.0, 0.0]), (H, [177.5, 0.0, 91.0])],
                       &[(0, 1), (1, 2), (2, 3)]);
/// (24.5) Elementary steps of the H₂/O₂ chain at 298 K, γ = 0.02, in the
/// knallgas box, per preset (`QAS_DIAG_PRESETS`, comma-separated; default
/// `morse-taper,water-fix,water-fix-2`): H + O₂, OH + H₂, H + H₂O₂, O + H₂,
/// OH + OH, H + OH.
#[test]
#[ignore]
fn elementary_steps() {
    let presets = std::env::var("QAS_DIAG_PRESETS").unwrap_or_else(|_| "morse-taper,water-fix,water-fix-2".into());
    let cases: &[(&str, &[(Mol, usize)])] = &[
        ("8 H + 4 O2 (H+O2→HO2 / OH+O)", &[(ATOM_H, 8), (MOL_O2, 4)]),
        ("8 OH + 8 H2 (OH+H2→H2O+H)", &[(MOL_OH, 8), (MOL_H2, 8)]),
        ("4 H2O2 + 8 H (H+H2O2→H2O+OH)", &[(MOL_H2O2, 4), (ATOM_H, 8)]),
        ("4 O + 8 H2 (O+H2→OH+H)", &[(ATOM_O, 4), (MOL_H2, 8)]),
        ("8 OH (OH+OH→H2O+O / H2O2)", &[(MOL_OH, 8)]),
    ];
    for &(label, mix) in cases {
        for preset in presets.split(',') {
            let mut st = new_state(preset, 1800.0, 1200.0, 800.0, 298.0, 0.02);
            fill(&mut st, mix, false, 11);
            trace(&format!("{label}  preset={preset}"), &mut st, 2000, 500, None);
        }
    }
}

/// (24.5) Barrier of OH + H₂ → H₂O + H on a collinear O···H_b–H_c scan
/// (OH's own H at 104.5° to the O→H_b axis, r_OH 96 pm), per preset
/// (`QAS_DIAG_PRESETS`). The barrier is the minimax path energy over the
/// (r_OHb, r_HbHc) grid from reactants (r_OHb = 300) to products
/// (r_HbHc = 300), relative to the reactant corner; also printed: the
/// product-corner energy (reaction energy at this geometry).
#[test]
#[ignore]
fn abstraction_barrier() {
    let presets = std::env::var("QAS_DIAG_PRESETS").unwrap_or_else(|_| "morse-taper,taper-oc-linear,water-fix".into());
    let grid: Vec<f64> = (0..=115).map(|k| 70.0 + 2.0 * k as f64).collect(); // 70..300 pm
    let n = grid.len();
    for preset in presets.split(',') {
        let mut st = new_state(preset, 4000.0, 4000.0, 4000.0, 0.0, 0.0);
        let (o, ha, hb, hc) = (add_atom(&mut st, O, [0.0; 3], [0.0; 3]), add_atom(&mut st, H, [0.0; 3], [0.0; 3]),
                               add_atom(&mut st, H, [0.0; 3], [0.0; 3]), add_atom(&mut st, H, [0.0; 3], [0.0; 3]));
        st.pe_on = true;
        let th = 104.5f64.to_radians();
        let mut e = vec![0.0; n * n];
        for (i, &d1) in grid.iter().enumerate() {
            for (j, &d2) in grid.iter().enumerate() {
                let c = 2000.0;
                let set = |st: &mut State, s: usize, p: [f64; 3]| { for k in 0..3 { st.atoms[s * ATOM_STRIDE + k] = p[k]; } };
                set(&mut st, o, [c, c, 0.0]);
                set(&mut st, ha, [c + 96.0 * th.cos(), c + 96.0 * th.sin(), 0.0]);
                set(&mut st, hb, [c + d1, c, 0.0]);
                set(&mut st, hc, [c + d1 + d2, c, 0.0]);
                for &s in &st.slots.clone() { for k in 6..9 { st.atoms[s * ATOM_STRIDE + k] = 0.0; } }
                accumulate_forces(&mut st);
                e[i * n + j] = st.pe;
            }
        }
        // Reactants: d1 = 300, d2 at its minimum; products: d2 = 300, d1 at its minimum.
        let (ir, jr) = (n - 1, (0..n).min_by(|&a, &b| e[(n - 1) * n + a].total_cmp(&e[(n - 1) * n + b])).unwrap());
        let (ip, jp) = ((0..n).min_by(|&a, &b| e[a * n + n - 1].total_cmp(&e[b * n + n - 1])).unwrap(), n - 1);
        let mut order: Vec<usize> = (0..n * n).collect();
        order.sort_by(|&a, &b| e[a].total_cmp(&e[b]));
        let mut parent: Vec<usize> = (0..n * n).collect();
        fn find(p: &mut Vec<usize>, x: usize) -> usize { let mut x = x; while p[x] != x { p[x] = p[p[x]]; x = p[x]; } x }
        let mut on = vec![false; n * n];
        let mut barrier = f64::NAN; let mut saddle = (0, 0);
        for &q in &order {
            on[q] = true;
            let (qi, qj) = (q / n, q % n);
            for (di, dj) in [(-1i32, 0i32), (1, 0), (0, -1), (0, 1)] {
                let (a, b) = (qi as i32 + di, qj as i32 + dj);
                if a < 0 || b < 0 || a >= n as i32 || b >= n as i32 { continue; }
                let nb = a as usize * n + b as usize;
                if on[nb] { let (x, y) = (find(&mut parent, q), find(&mut parent, nb)); parent[x] = y; }
            }
            if find(&mut parent, ir * n + jr) == find(&mut parent, ip * n + jp) { barrier = e[q]; saddle = (qi, qj); break; }
        }
        let e_r = e[ir * n + jr];
        println!("{preset:<28} barrier {:>7.1} kJ/mol at r_OHb {:.0} r_HbHc {:.0}; ΔE(products − reactants) {:>7.1}",
                 barrier - e_r, grid[saddle.0], grid[saddle.1], e[ip * n + jp] - e_r);
    }
}
