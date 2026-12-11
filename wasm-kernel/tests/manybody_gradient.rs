//! The 24.5 many-body add-ons are conservative: for random small O/H
//! clusters, the force the kernel adds for `oo-blend` and `hoh-bonus` equals
//! the negative gradient of the PE they add.
//!
//! Both quantities are taken as differences between a config with the term
//! on and the same config with it off, so the other (partly approximate)
//! terms cancel: ΔF_k = F_on − F_off, ΔE = PE_on − PE_off, and
//! ΔF_k ≈ −(ΔE(x + h) − ΔE(x − h))/(2h) per coordinate. h = 1e-4 pm; the
//! terms are C¹ (C² switches, tapered B), so the tolerance is
//! 1e-4·|ΔF| + 1e-5 kJ/mol/pm. Samples whose pair geometry sits within 0.05 pm
//! of r0 (B is C¹ there) are rejected.
//!
//! Run: `cargo test --release --features cli --test manybody_gradient`
use proptest::prelude::*;
use wasm_kernel::physics::{accumulate_forces, find_config, KernelConfig, State, ATOM_STRIDE};
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A};
const EL_H: usize = 0;
const EL_O: usize = 3;
const C: f64 = 1000.0;
const H: f64 = 1e-4;

/// `base` with each term taken from `water-fix-2-t3` (the stiffer bonus) or
/// switched off. Also checked with the r0 147.5 pm single bond, where the
/// blend's V_S reaches past the table O=O cutoff.
fn cfg(base: &str, oo: bool, hoh: bool) -> &'static KernelConfig {
    let w = *find_config("water-fix-2-t3").unwrap();
    let mut c = *find_config(base).unwrap();
    c.oo_single = if oo { w.oo_single } else { (0.0, 0.0, 0.0, 1.0) };
    c.hoh_bonus = if hoh { w.hoh_bonus } else { (0.0, 0.0, -0.25) };
    Box::leak(Box::new(c))
}
fn cfg_long_single() -> &'static KernelConfig {
    let mut c = *cfg("water-fix-2", true, true);
    c.oo_single = (213.0, 147.5, 2.27, 0.5);
    Box::leak(Box::new(c))
}
fn build(atoms: &[(usize, [f64; 3])], cfg: &'static KernelConfig) -> State {
    let a: Vec<A> = atoms.iter().map(|&(el, p)| A {
        x: C + p[0], y: C + p[1], z: p[2],
        mass: if el == EL_O { 15.999 } else { 1.008 }, charge: 0.0, el,
    }).collect();
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "manybody_test", bath_temp: 0.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: 2.0 * C, height_pm: 2.0 * C, depth_pm: 0.0, pad_pm: 0.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(a.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = State::new();
    st.cfg = cfg;
    load_scene_def(&mut st, def);
    st.cfg = cfg;
    st.pe_on = true;
    st
}
/// (forces per slot, PE) after one pass.
fn eval(st: &mut State) -> (Vec<[f64; 3]>, f64) {
    for &i in &st.slots.clone() { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    accumulate_forces(st);
    let f = st.slots.iter().map(|&i| {
        let b = i * ATOM_STRIDE;
        [st.atoms[b + 6], st.atoms[b + 7], st.atoms[b + 8]]
    }).collect();
    (f, st.pe)
}
fn delta_e(on: &mut State, off: &mut State) -> f64 { eval(on).1 - eval(off).1 }

fn check(atoms: &[(usize, [f64; 3])], on: &'static KernelConfig, off: &'static KernelConfig) -> Result<f64, String> {
    let mut fmax = 0.0f64;
    let (mut s_on, mut s_off) = (build(atoms, on), build(atoms, off));
    let (f_on, _) = eval(&mut s_on);
    let (f_off, _) = eval(&mut s_off);
    for (k, &slot) in s_on.slots.clone().iter().enumerate() {
        for x in 0..3 {
            let df = f_on[k][x] - f_off[k][x];
            fmax = fmax.max(df.abs());
            let idx = slot * ATOM_STRIDE + x;
            let x0 = s_on.atoms[idx];
            s_on.atoms[idx] = x0 + H; s_off.atoms[idx] = x0 + H;
            let ep = delta_e(&mut s_on, &mut s_off);
            s_on.atoms[idx] = x0 - H; s_off.atoms[idx] = x0 - H;
            let em = delta_e(&mut s_on, &mut s_off);
            s_on.atoms[idx] = x0; s_off.atoms[idx] = x0;
            let g = -(ep - em) / (2.0 * H);
            if (df - g).abs() > 1e-4 * df.abs().max(g.abs()) + 1e-5 {
                return Err(format!("slot {slot} axis {x}: ΔF {df} vs −dΔE {g}"));
            }
        }
    }
    Ok(fmax)
}
/// True when some O–H or O–O distance is within 0.05 pm of its r0 (96 / 121 /
/// 147.5 pm), where the tapered B is only C¹.
fn near_kink(atoms: &[(usize, [f64; 3])]) -> bool {
    for (i, &(ei, a)) in atoms.iter().enumerate() {
        for &(ej, b) in &atoms[i + 1..] {
            let r = ((a[0]-b[0]).powi(2) + (a[1]-b[1]).powi(2) + (a[2]-b[2]).powi(2)).sqrt();
            let r0s: &[f64] = match (ei.min(ej), ei.max(ej)) {
                (EL_H, EL_O) => &[96.0], (EL_O, EL_O) => &[121.0, 147.5], (EL_H, EL_H) => &[74.0], _ => &[],
            };
            if r0s.iter().any(|&r0| (r - r0).abs() < 0.05) { return true; }
        }
    }
    false
}
fn jitter() -> impl Strategy<Value = Vec<f64>> { prop::collection::vec(-25.0f64..25.0, 15) }
/// H–O–O–H with a fifth atom (H) approaching one O: H₂O₂ + H.
fn peroxide_plus_h(j: &[f64]) -> Vec<(usize, [f64; 3])> {
    let base = [(EL_H, [-60.0, 80.0, 10.0]), (EL_O, [0.0, 0.0, 0.0]), (EL_O, [145.0, 0.0, 0.0]),
                (EL_H, [205.0, -80.0, -10.0]), (EL_H, [-120.0, -60.0, 0.0])];
    base.iter().enumerate().map(|(k, &(el, p))| (el, [p[0] + j[3*k], p[1] + j[3*k+1], p[2] + j[3*k+2]])).collect()
}
/// O₃ bent chain plus an H near the centre.
fn ozone_plus_h(j: &[f64]) -> Vec<(usize, [f64; 3])> {
    let base = [(EL_O, [0.0, 0.0, 0.0]), (EL_O, [120.0, 70.0, 0.0]), (EL_O, [240.0, 0.0, 5.0]),
                (EL_H, [120.0, 170.0, 0.0]), (EL_H, [400.0, 300.0, 0.0])];
    base.iter().enumerate().map(|(k, &(el, p))| (el, [p[0] + j[3*k], p[1] + j[3*k+1], p[2] + j[3*k+2]])).collect()
}
/// H₂O with a third H and an O nearby (H₃O-like and HO–H···O geometries).
fn water_cluster(j: &[f64]) -> Vec<(usize, [f64; 3])> {
    let base = [(EL_O, [0.0, 0.0, 0.0]), (EL_H, [96.0, 0.0, 0.0]), (EL_H, [-24.0, 93.0, 0.0]),
                (EL_H, [-40.0, -90.0, 60.0]), (EL_O, [230.0, 40.0, 0.0])];
    base.iter().enumerate().map(|(k, &(el, p))| (el, [p[0] + j[3*k], p[1] + j[3*k+1], p[2] + j[3*k+2]])).collect()
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]
    #[test]
    fn oo_blend_force_is_neg_gradient(j in jitter(), shape in 0usize..3) {
        let atoms = match shape { 0 => peroxide_plus_h(&j), 1 => ozone_plus_h(&j), _ => water_cluster(&j) };
        prop_assume!(!near_kink(&atoms));
        let f = check(&atoms, cfg("morse-taper", true, false), cfg("morse-taper", false, false)).map_err(TestCaseError::fail)?;
        // H₂O₂ and O₃ always have a blended O–O pair.
        if shape < 2 { prop_assert!(f > 1e-2, "ΔF max {f}"); }
    }
    #[test]
    fn hoh_bonus_force_is_neg_gradient(j in jitter(), shape in 0usize..3) {
        let atoms = match shape { 0 => peroxide_plus_h(&j), 1 => ozone_plus_h(&j), _ => water_cluster(&j) };
        prop_assume!(!near_kink(&atoms));
        let f = check(&atoms, cfg("morse-taper", false, true), cfg("morse-taper", false, false)).map_err(TestCaseError::fail)?;
        // The water geometry always has an H–O–H.
        if shape == 2 { prop_assert!(f > 1e-2, "ΔF max {f}"); }
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(32))]
    /// Both terms together on the full `water-fix-2` force field, plus a
    /// longer-range single bond, against `water-fix-2` without them.
    #[test]
    fn combined_terms_are_conservative(j in jitter(), shape in 0usize..3) {
        let atoms = match shape { 0 => peroxide_plus_h(&j), 1 => ozone_plus_h(&j), _ => water_cluster(&j) };
        prop_assume!(!near_kink(&atoms));
        let off = cfg("water-fix-2", false, false);
        check(&atoms, find_config("water-fix-2").unwrap(), off).map_err(TestCaseError::fail)?;
        check(&atoms, cfg_long_single(), off).map_err(TestCaseError::fail)?;
    }
}

/// O₂ keeps the double bond (no change), H₂O₂ gets the single bond: the
/// O–O energy correction is 0 for bare O₂ and −(V_S − V_D)-sized for HO–OH.
#[test]
fn oo_blend_changes_peroxide_but_not_o2() {
    let o2 = [(EL_O, [0.0, 0.0, 0.0]), (EL_O, [121.0, 0.0, 0.0])];
    let (on, off) = (cfg("morse-taper", true, false), cfg("morse-taper", false, false));
    let d_o2 = delta_e(&mut build(&o2, on), &mut build(&o2, off));
    assert_eq!(d_o2, 0.0);
    let hooh = [(EL_H, [-30.0, 91.0, 0.0]), (EL_O, [0.0, 0.0, 0.0]), (EL_O, [147.5, 0.0, 0.0]), (EL_H, [177.5, -91.0, 0.0])];
    let d = delta_e(&mut build(&hooh, on), &mut build(&hooh, off));
    // Same r0 for both, so at r = 147.5 pm ΔE = V_S − V_D = (213 − 498)·(x² − 2x) with
    // x = B·e^{-u} ≈ 0.43: about +195 kJ/mol.
    assert!(d > 120.0 && d < 260.0, "ΔE = {d}");
}
