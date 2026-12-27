//! Task 3.15 (realism-expansion) G36 diagnostics: the intermolecular O···O
//! curve of a rigid water dimer per preset.
//!
//! The `#[ignore]`d tests are documentation: they print tables and assert no
//! physics. Results are in `docs/physics-gaps.md` (G36, G39).
//! `hb_intermol_dimer_has_a_well_near_the_reference` (task 5.31) is a unit
//! test and runs by default.
//!
//!   cargo test --release --features cli --test diag_g36 -- --ignored --nocapture
//!
//! Optional `QAS_DIAG_PRESETS=a,b,…` replaces the preset list.
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{EL_TABLE, PAIR_TABLE};

const H: usize = 0;
const O: usize = 3;
/// `water_liquid` charges (scenes.rs `WATER_LIQUID_SPECIES`).
const Q: [f64; 4] = [0.33, 0.0, 0.0, -0.66];
const MASS: [f64; 4] = [1.008, 12.011, 14.007, 15.999];
const R_OH: f64 = 96.0;
const HALF: f64 = 52.25 * std::f64::consts::PI / 180.0;
const PRESETS: &str = "baseline,baseline-pre-wf3,diag-g36-no-taper,diag-g36-no-cons,diag-g36-no-oclin,\
diag-g36-no-ooblend,diag-g36-no-hoh,diag-g36-no-hode,conservative-bo,morse-taper,taper-oc-linear";

fn new_state_cfg(cfg: &'static KernelConfig) -> State {
    let mut st = State::new();
    st.cfg = cfg;
    st.align = cfg.align;
    st.el_table[..EL_TABLE.len()].copy_from_slice(&EL_TABLE);
    st.load_pair_table(&PAIR_TABLE);
    st.width_pm = 4000.0; st.height_pm = 4000.0; st.depth_pm = 4000.0; st.pad_pm = 75.0;
    st.bath_temp = 298.0;
    set_gamma(&mut st, 0.0);
    st
}

fn add_atom(st: &mut State, el: usize, p: [f64; 3]) -> usize {
    let slot = (0..MAX_ATOMS).find(|&k| !st.active[k]).unwrap();
    let b = slot * ATOM_STRIDE;
    let eb = el * EL_STRIDE;
    st.atoms[b..b + 14].copy_from_slice(&[p[0], p[1], p[2], 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        MASS[el], Q[el], st.el_table[eb], st.el_table[eb + 1], st.bath_temp]);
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

/// One water: O at `o`, H at `o + R_OH·d` for each direction; bonds and the
/// scene's H–O–H angle term (θ₀ = 104.5°) seeded. Returns the slots.
fn water(st: &mut State, o: [f64; 3], d: [[f64; 3]; 2]) -> [usize; 3] {
    let so = add_atom(st, O, o);
    let h = d.map(|u| add_atom(st, H, [o[0] + R_OH * u[0], o[1] + R_OH * u[1], o[2] + R_OH * u[2]]));
    seed(st, so, h[0]);
    seed(st, so, h[1]);
    let n = st.n_angles;
    st.angles[n * ANGLE_STRIDE..(n + 1) * ANGLE_STRIDE]
        .copy_from_slice(&[so as f64, h[0] as f64, h[1] as f64, -0.250549, 0.937225, 600.499, 96.0, 96.0]);
    st.n_angles += 1;
    [so, h[0], h[1]]
}

/// Linear H-bonded dimer at O···O = `r`: donor H on the O···O axis (+x),
/// donor's free H at 104.5° in the xy plane; acceptor H₂ bisector along +x
/// (away from the donor), H's in the xz plane. Returns (PE, x force on the
/// acceptor molecule, > 0 = repulsive).
fn dimer(preset: &str, r: f64) -> (f64, f64) {
    dimer_cfg(find_config(preset).unwrap_or_else(|| panic!("preset {preset}")), r)
}

fn dimer_cfg(cfg: &'static KernelConfig, r: f64) -> (f64, f64) {
    let mut st = new_state_cfg(cfg);
    let c = [2000.0 - r / 2.0, 2000.0, 0.0];
    let t = 2.0 * HALF;
    water(&mut st, c, [[1.0, 0.0, 0.0], [t.cos(), t.sin(), 0.0]]);
    let a = water(&mut st, [c[0] + r, c[1], c[2]],
                  [[HALF.cos(), 0.0, HALF.sin()], [HALF.cos(), 0.0, -HALF.sin()]]);
    st.pe_on = true;
    accumulate_forces(&mut st);
    let f = a.iter().map(|&k| st.atoms[k * ATOM_STRIDE + 6]).sum();
    (st.pe, f)
}

/// O···O dimer scan 230 → 700 pm per preset: E(r) − E(700) from the PE and
/// U_eff = −∫F dr from 700 pm (the curve the dynamics feel; differs from PE
/// where the force is not −∇PE), with their minima and the values at 272,
/// 280, 300, 317.5 pm.
#[test]
#[ignore]
fn dimer_oo_profiles() {
    let list = std::env::var("QAS_DIAG_PRESETS").unwrap_or_else(|_| PRESETS.into());
    let dr = 0.5;
    println!("preset\tPE_min_r\tPE_min\tUeff_min_r\tUeff_min\tUeff@272\tUeff@280\tUeff@300\tUeff@317.5\tPE@280\tPE@317.5");
    for preset in list.split(',').map(str::trim).filter(|s| !s.is_empty()) {
        let far = dimer(preset, 700.0).0;
        let mut rows: Vec<(f64, f64, f64)> = vec![]; // r, PE − far, U_eff
        let mut r = 700.0;
        let mut prev_f = dimer(preset, r).1;
        let mut u = 0.0;
        while r >= 230.0 {
            let (pe, f) = dimer(preset, r);
            if !rows.is_empty() { u += 0.5 * (f + prev_f) * dr; }
            rows.push((r, pe - far, u));
            prev_f = f;
            r -= dr;
        }
        let at = |x: f64| rows.iter().find(|w| w.0 <= x + 1e-9).unwrap();
        let pmin = rows.iter().fold((0.0, f64::MAX), |m, w| if w.1 < m.1 { (w.0, w.1) } else { m });
        let umin = rows.iter().fold((0.0, f64::MAX), |m, w| if w.2 < m.1 { (w.0, w.2) } else { m });
        println!("{preset}\t{:.1}\t{:.2}\t{:.1}\t{:.2}\t{:.2}\t{:.2}\t{:.2}\t{:.2}\t{:.2}\t{:.2}",
                 pmin.0, pmin.1, umin.0, umin.1, at(272.0).2, at(280.0).2, at(300.0).2, at(317.5).2,
                 at(280.0).1, at(317.5).1);
    }
}

// ── Task 5.31 (G39) `hb-intermol` ────────────────────────────────────────────

/// Rigid linear dimer scan 700 → 230 pm (0.5 pm): (r, PE(r) − PE(700),
/// U_eff(r) = −∫F dr from 700 pm).
fn scan(cfg: &'static KernelConfig) -> Vec<(f64, f64, f64)> {
    let dr = 0.5;
    let far = dimer_cfg(cfg, 700.0).0;
    let mut rows = vec![];
    let (mut r, mut u) = (700.0, 0.0);
    let mut prev_f = dimer_cfg(cfg, r).1;
    while r >= 230.0 {
        let (pe, f) = dimer_cfg(cfg, r);
        if !rows.is_empty() { u += 0.5 * (f + prev_f) * dr; }
        rows.push((r, pe - far, u));
        prev_f = f;
        r -= dr;
    }
    rows
}

/// (r, depth) of the PE minimum of a scan (depth > 0 for a well).
fn pe_well(rows: &[(f64, f64, f64)]) -> (f64, f64) {
    rows.iter().fold((0.0, 0.0), |m, w| if -w.1 > m.1 { (w.0, -w.1) } else { m })
}

/// Task 5.31 (G39): under `hb-intermol` and `hb-intermol-lj` the rigid
/// linear dimer has an O···O well near the reference (D_e 20.88 kJ/mol,
/// `water_dimer.D_e`; R_OO 291.2 pm, `water_dimer.R_OO`): depth within 15 %
/// and position within 5 %, deeper and closer than under `baseline-pre-hb`
/// (the `baseline` before the 5.31 fold; `baseline` now equals
/// `hb-intermol`), and the
/// force is −∇PE along the scan (U_eff = −∫F dr equals PE − PE(700)).
#[test]
fn hb_intermol_dimer_has_a_well_near_the_reference() {
    let (rb, db) = pe_well(&scan(find_config("baseline-pre-hb").unwrap()));
    // `baseline` (after the 5.32 fold) and the task 5.37 `hb-scoped` re-checked.
    for name in ["hb-intermol", "hb-intermol-lj", "baseline", "hb-scoped"] {
        let rows = scan(find_config(name).unwrap());
        let (r, d) = pe_well(&rows);
        assert!((d - 20.88).abs() <= 0.15 * 20.88, "{name}: D_e {d:.2} kJ/mol at {r} pm");
        assert!((r - 291.2).abs() <= 0.05 * 291.2, "{name}: R_OO {r} pm (D_e {d:.2})");
        assert!(d > db + 3.0 && r < rb, "{name}: {d:.2} at {r} vs baseline {db:.2} at {rb}");
        // From 700 pm in to the well and 20 pm past it (closer in, the
        // baseline's non-conservative terms dominate both presets alike).
        let gap = rows.iter().filter(|w| w.0 >= r - 20.0).map(|w| (w.1 - w.2).abs()).fold(0.0, f64::max);
        assert!(gap < 0.2, "{name}: max |PE − U_eff| = {gap:.3} kJ/mol");
        println!("{name}\tR_OO {r:.1} pm\tD_e {d:.3} kJ/mol\tmax|PE − U_eff| {gap:.4}");
    }
}

/// Sweep of the `hb-intermol` damping lower edge, with and without the G15
/// LJ sign fix (documentation; selects `HB_INTERMOL_LO`).
///
///   cargo test --release --features cli --test diag_g36 hb_lo_sweep -- --ignored --nocapture
#[test]
#[ignore]
fn hb_lo_sweep() {
    println!("lo\tlj_fix\tPE_min_r\tD_e\tUeff_min_r\tUeff_min\tPE@291");
    for lj in [false, true] {
        for lo in [-1.0, -0.5, -0.3, -0.2, -0.15, -0.1, -0.05, 0.0, 0.04, 0.08, 0.12] {
            let base = find_config(if lj { "hb-intermol-lj" } else { "hb-intermol" }).unwrap();
            let cfg: &'static KernelConfig = Box::leak(Box::new(KernelConfig { hb_intermol: Some(lo), ..*base }));
            let rows = scan(cfg);
            let (r, d) = pe_well(&rows);
            let umin = rows.iter().fold((0.0, f64::MAX), |m, w| if w.2 < m.1 { (w.0, w.2) } else { m });
            let at = rows.iter().find(|w| w.0 <= 291.0 + 1e-9).unwrap();
            println!("{lo}\t{lj}\t{r:.1}\t{d:.2}\t{:.1}\t{:.2}\t{:.2}", umin.0, umin.1, at.1);
        }
    }
    for name in ["baseline-pre-hb", "g15-lj"] {
        let rows = scan(find_config(name).unwrap());
        let (r, d) = pe_well(&rows);
        println!("{name}\t-\t{r:.1}\t{d:.2}");
    }
}
