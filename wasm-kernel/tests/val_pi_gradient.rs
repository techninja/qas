//! `val-pi` (task 5.32): the two new energy terms are conservative.
//!
//! - O–O π valence (`valence_pi` under the O–O blend): Δ counts F·BO_π with
//!   F the blend's double-bond weight, including the ∂F/∂r_ik cross terms.
//! - N–N single/triple blend (`nn_triple`, `manybody::nn_blend`).
//!
//! Each is checked as a difference between `val-pi` and `val-pi` with the
//! term switched off, so the other terms (the BO-gated angle terms, whose
//! force ignores the gate derivative, and the LJ smooth weight) cancel:
//! ΔF = F_on − F_off against −(ΔE(x + h) − ΔE(x − h))/(2h), h = 1e-4 pm,
//! tolerance 1e-4·(1 + |∇ΔE|) kJ/mol/pm, as `hb_intermol_gradient.rs`.
//! Samples within 0.05 pm of an r0 (B is C¹ there) are rejected.
//!
//! **Validates: Requirements 2.1, 18.4** (task 5.32)
//!
//! Run: `cargo test --release --features cli --test val_pi_gradient`
use proptest::prelude::*;
use wasm_kernel::physics::{accumulate_forces, find_config, KernelConfig, State, ATOM_STRIDE, F_MAX};
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A};
const EL_H: usize = 0;
const EL_N: usize = 2;
const EL_O: usize = 3;
const C: f64 = 1000.0;
fn build(atoms: &[(usize, [f64; 3])], cfg: &'static KernelConfig) -> State {
    let a: Vec<A> = atoms.iter().map(|&(el, p)| A {
        x: C + p[0], y: C + p[1], z: C + p[2],
        mass: [1.008, 12.011, 14.007, 15.999][el], charge: 0.0, el,
    }).collect();
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "val_pi_test", bath_temp: 0.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: 2.0 * C, height_pm: 2.0 * C, depth_pm: 2.0 * C, pad_pm: 0.0, k_iso: 0.0, subatomic: false,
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
fn eval(st: &mut State) -> (f64, Vec<f64>) {
    for &i in &st.slots.clone() { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    accumulate_forces(st);
    let f = st.slots.iter().flat_map(|&i| (6..9).map(move |k| i * ATOM_STRIDE + k)).map(|k| st.atoms[k]).collect();
    (st.pe, f)
}
fn val_pi() -> &'static KernelConfig { find_config("val-pi").unwrap() }
fn without_pi() -> &'static KernelConfig { Box::leak(Box::new(KernelConfig { valence_pi: false, ..*val_pi() })) }
fn without_nn() -> &'static KernelConfig { Box::leak(Box::new(KernelConfig { nn_triple: (0.0, 0.0, 0.0, 1.0), ..*val_pi() })) }
/// The finite-difference property applies before the kernel's safety cap.
fn force_capped(atoms: &[(usize, [f64; 3])], cfg: &'static KernelConfig) -> bool {
    let mut st = build(atoms, cfg);
    let (_, forces) = eval(&mut st);
    forces.iter().any(|f| f.abs() >= F_MAX - 1e-12)
}
/// (largest |ΔF|, |ΔE|) or the first coordinate where ΔF ≠ −∇ΔE.
fn check(atoms: &[(usize, [f64; 3])], on: &'static KernelConfig, off: &'static KernelConfig) -> Result<(f64, f64), String> {
    let (mut a, mut b) = (build(atoms, on), build(atoms, off));
    let (ea, fa) = eval(&mut a);
    let (eb, fb) = eval(&mut b);
    let h = 1e-4;
    let mut fmax = 0.0f64;
    for (n, &slot) in a.slots.clone().iter().enumerate() {
        for x in 0..3 {
            let idx = slot * ATOM_STRIDE + x;
            let x0 = a.atoms[idx];
            let mut de = [0.0; 2];
            for (s, sign) in [(0, 1.0), (1, -1.0)] {
                a.atoms[idx] = x0 + sign * h;
                b.atoms[idx] = x0 + sign * h;
                de[s] = eval(&mut a).0 - eval(&mut b).0;
            }
            a.atoms[idx] = x0;
            b.atoms[idx] = x0;
            let g = -(de[0] - de[1]) / (2.0 * h);
            let df = fa[3 * n + x] - fb[3 * n + x];
            fmax = fmax.max(df.abs());
            if (df - g).abs() > 1e-4 * (1.0 + g.abs()) {
                return Err(format!("slot {slot} axis {x}: ΔF {df} vs −dΔE {g}"));
            }
        }
    }
    Ok((fmax, (ea - eb).abs()))
}
fn near_kink(atoms: &[(usize, [f64; 3])]) -> bool {
    for (i, &(ei, a)) in atoms.iter().enumerate() {
        for &(ej, b) in &atoms[i + 1..] {
            let r = ((a[0]-b[0]).powi(2) + (a[1]-b[1]).powi(2) + (a[2]-b[2]).powi(2)).sqrt();
            let r0s: &[f64] = match (ei.min(ej), ei.max(ej)) {
                (EL_H, EL_O) => &[96.0], (EL_O, EL_O) => &[121.0], (EL_H, EL_H) => &[74.0],
                (EL_N, EL_N) => &[145.0, 109.768], (EL_H, EL_N) => &[101.0], _ => &[],
            };
            if r0s.iter().any(|&r0| (r - r0).abs() < 0.05) { return true; }
        }
    }
    false
}
fn jittered(base: &[(usize, [f64; 3])], j: &[f64]) -> Vec<(usize, [f64; 3])> {
    base.iter().enumerate().map(|(k, &(el, p))| (el, [p[0] + j[3*k], p[1] + j[3*k+1], p[2] + j[3*k+2]])).collect()
}
fn jitter() -> impl Strategy<Value = Vec<f64>> { prop::collection::vec(-20.0f64..20.0, 15) }
/// O₂ with a second O₂ end-on at ≈ 175 pm (the O₄ contact), a bent O₃ with an
/// O nearby, and H₂O₂ next to an O₂: O–O pairs with 0 < F < 1.
fn o_shape(k: usize, j: &[f64]) -> Vec<(usize, [f64; 3])> {
    let b: &[(usize, [f64; 3])] = match k {
        0 => &[(EL_O, [0.0, 0.0, 0.0]), (EL_O, [120.0, 0.0, 0.0]), (EL_O, [290.0, 20.0, 0.0]), (EL_O, [400.0, 60.0, 10.0]), (EL_H, [700.0, 0.0, 0.0])],
        1 => &[(EL_O, [0.0, 0.0, 0.0]), (EL_O, [115.0, 65.0, 0.0]), (EL_O, [230.0, 0.0, 5.0]), (EL_O, [380.0, 40.0, 0.0]), (EL_H, [-60.0, -80.0, 0.0])],
        _ => &[(EL_H, [-60.0, 80.0, 10.0]), (EL_O, [0.0, 0.0, 0.0]), (EL_O, [140.0, 0.0, 0.0]), (EL_O, [300.0, 30.0, 0.0]), (EL_O, [410.0, 70.0, 0.0])],
    };
    jittered(b, j)
}
/// N₂ with an N atom approaching, N₂ + N₂ side by side, N₂ + H₂.
fn n_shape(k: usize, j: &[f64]) -> Vec<(usize, [f64; 3])> {
    let b: &[(usize, [f64; 3])] = match k {
        0 => &[(EL_N, [0.0, 0.0, 0.0]), (EL_N, [112.0, 0.0, 0.0]), (EL_N, [330.0, 60.0, 0.0]), (EL_H, [600.0, 0.0, 0.0]), (EL_H, [674.0, 0.0, 0.0])],
        1 => &[(EL_N, [0.0, 0.0, 0.0]), (EL_N, [112.0, 0.0, 0.0]), (EL_N, [10.0, 215.0, 0.0]), (EL_N, [122.0, 220.0, 0.0]), (EL_H, [-300.0, 0.0, 0.0])],
        _ => &[(EL_N, [0.0, 0.0, 0.0]), (EL_N, [130.0, 0.0, 0.0]), (EL_H, [60.0, 190.0, 0.0]), (EL_H, [134.0, 190.0, 0.0]), (EL_N, [400.0, 0.0, 0.0])],
    };
    jittered(b, j)
}
proptest! {
    #![proptest_config(ProptestConfig::with_cases(48))]
    #[test]
    fn oo_pi_valence_force_is_neg_gradient(j in jitter(), k in 0usize..3) {
        let atoms = o_shape(k, &j);
        prop_assume!(!near_kink(&atoms));
        prop_assume!(!force_capped(&atoms, val_pi()) && !force_capped(&atoms, without_pi()));
        check(&atoms, val_pi(), without_pi()).map_err(TestCaseError::fail)?;
    }
    #[test]
    fn nn_blend_force_is_neg_gradient(j in jitter(), k in 0usize..3) {
        let atoms = n_shape(k, &j);
        prop_assume!(!near_kink(&atoms));
        prop_assume!(!force_capped(&atoms, val_pi()) && !force_capped(&atoms, without_nn()));
        check(&atoms, val_pi(), without_nn()).map_err(TestCaseError::fail)?;
    }
}
/// The O–O π weight is 1 for a bare O₂ (π counts, as plain `valence_pi`) and
/// 0 for H₂O₂ (no π valence, the blend's single bond): ΔE(valence_pi) = 0 for both,
/// since neither O is over-coordinated, but an O₂ end-on to an O₃ centre is.
#[test]
fn oo_pi_weight_spares_peroxide() {
    let hooh = [(EL_H, [-30.0, 91.0, 0.0]), (EL_O, [0.0, 0.0, 0.0]), (EL_O, [125.0, 0.0, 0.0]), (EL_H, [155.0, -91.0, 0.0])];
    let (mut a, mut b) = (build(&hooh, val_pi()), build(&hooh, without_pi()));
    assert_eq!(eval(&mut a).0, eval(&mut b).0, "H₂O₂ at a compressed 125 pm O–O gets no π penalty");
    // Plain `valence_pi` (no blend weight) would penalise it: BO_π(125) ≈ 0.5.
    let plain: &'static KernelConfig = Box::leak(Box::new(KernelConfig { oo_single: (0.0, 0.0, 0.0, 1.0), ..*val_pi() }));
    let ref_off: &'static KernelConfig = Box::leak(Box::new(KernelConfig { valence_pi: false, ..*plain }));
    let (mut c, mut d) = (build(&hooh, plain), build(&hooh, ref_off));
    assert!(eval(&mut c).0 - eval(&mut d).0 > 50.0);
}
/// The unjittered shapes all have an N₂ with F > 0 (shape 1 with 0 < F < 1,
/// so the ∂F cross terms act), so the blend changes both E and F there.
#[test]
fn nn_blend_acts_on_the_reference_shapes() {
    for k in 0..3 {
        let atoms = n_shape(k, &[0.0; 15]);
        let (f, e) = check(&atoms, val_pi(), without_nn()).unwrap();
        assert!(f > 1e-2 && e > 1.0, "shape {k}: ΔF max {f}, |ΔE| {e}");
    }
}
/// The O₄ contact (shape 0): an O of O₂ with BO_σ ≈ 0.5 to another O₂ is
/// over its valence 2 once its O=O π counts (F > 0), so the π weight changes
/// E and F there.
#[test]
fn oo_pi_valence_acts_on_the_o4_contact() {
    let (f, e) = check(&o_shape(0, &[0.0; 15]), val_pi(), without_pi()).unwrap();
    assert!(f > 1e-2 && e > 1e-2, "ΔF max {f}, |ΔE| {e}");
}
