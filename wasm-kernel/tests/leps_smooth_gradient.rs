//! `leps-smooth` (task 5.30, G38): the whole kernel force is −∇PE for small
//! bent, charged clusters where the smooth LEPS gate, the smooth 1-2/1-3
//! exclusion of LJ and DSF Coulomb, and the free-valence gate derivatives are
//! all active, including geometries with a bond at BO_σ ≈ BO_ON. Central
//! differences with h = 1e-4 pm; tolerance 1e-4·(1 + |∇E|) kJ/mol/pm.
//!
//! Run: `cargo test --release --features cli --test leps_smooth_gradient`
use wasm_kernel::physics::{accumulate_forces, find_config, State, ATOM_STRIDE};
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A};
const EL_H: usize = 0;
const EL_O: usize = 3;
const C: f64 = 1000.0;

fn build(atoms: &[(usize, [f64; 3], f64)], cfg: &str) -> State {
    let a: Vec<A> = atoms.iter().map(|&(el, p, q)| A {
        x: C + p[0], y: C + p[1], z: C + p[2],
        mass: if el == EL_O { 15.999 } else { 1.008 }, charge: q, el,
    }).collect();
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "leps_smooth_test", bath_temp: 0.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: 2.0 * C, height_pm: 2.0 * C, depth_pm: 2.0 * C, pad_pm: 0.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(a.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let cfg = find_config(cfg).unwrap();
    let mut st = State::new();
    st.cfg = cfg;
    load_scene_def(&mut st, def);
    st.cfg = cfg;
    st.n_angles = 0;
    st.pe_on = true;
    st
}
fn eval(st: &mut State) -> f64 {
    for &i in &st.slots.clone() { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    accumulate_forces(st);
    st.pe
}
/// Largest |F + ∇E| over every coordinate; fails on the first coordinate
/// outside the tolerance.
fn check(atoms: &[(usize, [f64; 3], f64)], cfg: &str) -> Result<f64, String> {
    let mut st = build(atoms, cfg);
    eval(&mut st);
    let f: Vec<f64> = st.slots.iter().flat_map(|&i| (6..9).map(move |k| (i, k))).map(|(i, k)| st.atoms[i * ATOM_STRIDE + k]).collect();
    let h = 1e-4;
    let mut worst = 0.0f64;
    for (n, &slot) in st.slots.clone().iter().enumerate() {
        for x in 0..3 {
            let idx = slot * ATOM_STRIDE + x;
            let x0 = st.atoms[idx];
            st.atoms[idx] = x0 + h; let ep = eval(&mut st);
            st.atoms[idx] = x0 - h; let em = eval(&mut st);
            st.atoms[idx] = x0;
            let g = -(ep - em) / (2.0 * h);
            let err = (f[3 * n + x] - g).abs();
            worst = worst.max(err);
            if err > 1e-4 * (1.0 + g.abs()) {
                return Err(format!("{cfg}: slot {slot} axis {x}: F {} vs −dE {g}", f[3 * n + x]));
            }
        }
    }
    Ok(worst)
}
/// Bent H + H₂, a stretched H₂O with a third H and an H-bonded O (scene
/// charges), OH + H₂O₂ (charged), and O + H₂ with the H–H bond at BO_ON.
fn clusters() -> Vec<Vec<(usize, [f64; 3], f64)>> {
    vec![
        vec![(EL_H, [0.0, 0.0, 0.0], 0.0), (EL_H, [95.0, 10.0, 0.0], 0.0), (EL_H, [170.0, 60.0, 8.0], 0.0)],
        vec![(EL_O, [0.0, 0.0, 0.0], -0.8), (EL_H, [99.0, 3.0, 0.0], 0.4), (EL_H, [-26.0, 94.0, 4.0], 0.4),
             (EL_H, [-60.0, -110.0, 50.0], 0.0), (EL_O, [262.0, 30.0, -10.0], -0.8)],
        vec![(EL_O, [0.0, 0.0, 0.0], -0.4), (EL_H, [-25.0, 93.0, 0.0], 0.4), (EL_H, [130.0, 6.0, 3.0], 0.3),
             (EL_O, [228.0, 0.0, 0.0], -0.3), (EL_O, [255.0, 140.0, 10.0], -0.3), (EL_H, [350.0, 150.0, -20.0], 0.3)],
        vec![(EL_O, [0.0, 0.0, 0.0], 0.0), (EL_H, [118.0, 15.0, 0.0], 0.0), (EL_H, [244.0, 20.0, 5.0], 0.0)],
    ]
}

#[test]
fn leps_smooth_force_is_neg_gradient_on_charged_clusters() {
    for (k, c) in clusters().iter().enumerate() {
        let w = check(c, "leps-smooth").unwrap_or_else(|e| panic!("cluster {k}: {e}"));
        assert!(w < 1e-4, "cluster {k}: {w}");
    }
}
/// The new terms act on these clusters: `leps-smooth` and `baseline` give
/// different energies.
#[test]
fn leps_smooth_changes_the_energy_of_the_clusters() {
    for c in clusters() {
        let (mut a, mut b) = (build(&c, "leps-smooth"), build(&c, "baseline"));
        assert!((eval(&mut a) - eval(&mut b)).abs() > 1e-3);
    }
}
