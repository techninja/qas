//! `hb-intermol` (task 5.31, G39): the force change the damping makes is
//! −∇ of its energy change. On water clusters whose intermolecular H···O
//! contacts sit inside the damping window (BO_σ between `HB_INTERMOL_LO` and
//! BO_ON, H···O ≈ 170–200 pm), F(hb-intermol) − F(ref) equals
//! −∇(E(hb-intermol) − E(ref)) by central differences (h = 1e-4 pm,
//! tolerance 1e-4·(1 + |∇ΔE|) kJ/mol/pm), and ΔE ≠ 0. `ref` is
//! `hb-intermol` with the window's lower edge at −10⁹ (w = 1 to rounding,
//! the `baseline-pre-hb` Δ on the same code path), so baseline terms whose force is
//! not exactly −∇PE (the LJ smooth weight, the 1e-4 bond-order skip that
//! `hb-intermol` drops) cancel in the difference.
//!
//! Task 5.37 adds the same check under `hb-scoped` and a test that its
//! B < 1e-4 overcoordination force is zero for non-H–O pairs.
//!
//! Run: `cargo test --release --features cli --test hb_intermol_gradient`
use wasm_kernel::physics::{accumulate_forces, find_config, KernelConfig, State, ATOM_STRIDE};
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A};
const EL_H: usize = 0;
const EL_O: usize = 3;
const C: f64 = 1000.0;
/// `water_liquid` charges.
const QO: f64 = -0.66;
const QH: f64 = 0.33;

fn build(atoms: &[(usize, [f64; 3])], cfg: &'static KernelConfig) -> State {
    let a: Vec<A> = atoms.iter().map(|&(el, p)| A {
        x: C + p[0], y: C + p[1], z: C + p[2],
        mass: if el == EL_O { 15.999 } else { 1.008 }, charge: if el == EL_O { QO } else { QH }, el,
    }).collect();
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "hb_intermol_test", bath_temp: 0.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: 2.0 * C, height_pm: 2.0 * C, depth_pm: 2.0 * C, pad_pm: 0.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(a.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = State::new();
    st.cfg = cfg;
    load_scene_def(&mut st, def);
    st.cfg = cfg;
    st.n_angles = 0;
    st.pe_on = true;
    st
}
/// (PE, forces in slot order).
fn eval(st: &mut State) -> (f64, Vec<f64>) {
    for &i in &st.slots.clone() { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    accumulate_forces(st);
    let f = st.slots.iter().flat_map(|&i| (6..9).map(move |k| i * ATOM_STRIDE + k)).map(|k| st.atoms[k]).collect();
    (st.pe, f)
}
fn configs_of(name: &str) -> (&'static KernelConfig, &'static KernelConfig) {
    let hb = find_config(name).unwrap();
    let full: &'static KernelConfig = Box::leak(Box::new(KernelConfig { hb_intermol: Some(-1e9), ..*hb }));
    (hb, full)
}
fn configs() -> (&'static KernelConfig, &'static KernelConfig) { configs_of("hb-intermol") }
/// Largest |ΔF + ∇ΔE| over every coordinate, and |ΔE|.
fn check(atoms: &[(usize, [f64; 3])]) -> Result<(f64, f64), String> { check_with("hb-intermol", atoms, 1e-4) }
fn check_with(name: &str, atoms: &[(usize, [f64; 3])], tol: f64) -> Result<(f64, f64), String> {
    let (hb, full) = configs_of(name);
    let (mut a, mut b) = (build(atoms, hb), build(atoms, full));
    let (ea, fa) = eval(&mut a);
    let (eb, fb) = eval(&mut b);
    let h = 1e-4;
    let mut worst = 0.0f64;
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
            let err = (df - g).abs();
            worst = worst.max(err);
            if err > tol * (1.0 + g.abs()) {
                return Err(format!("slot {slot} axis {x}: ΔF {df} vs −dΔE {g}"));
            }
        }
    }
    Ok((worst, (ea - eb).abs()))
}
/// Water at `o` with H's along unit vectors `d` (r_OH 96 pm).
fn water(o: [f64; 3], d: [[f64; 3]; 2]) -> [(usize, [f64; 3]); 3] {
    let h = |u: [f64; 3]| (EL_H, [o[0] + 96.0 * u[0], o[1] + 96.0 * u[1], o[2] + 96.0 * u[2]]);
    [(EL_O, o), h(d[0]), h(d[1])]
}
/// A bent dimer at O···O 270 pm (H···O ≈ 176 pm) and a chain trimer whose
/// two H-bonds are at different BO_σ inside the window.
fn clusters() -> Vec<Vec<(usize, [f64; 3])>> {
    let (c, s) = (104.5f64.to_radians().cos(), 104.5f64.to_radians().sin());
    let n = |v: [f64; 3]| { let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt(); [v[0] / l, v[1] / l, v[2] / l] };
    let mut dimer = water([0.0, 0.0, 0.0], [[1.0, 0.0, 0.0], [c, s, 0.0]]).to_vec();
    dimer.extend(water([270.0, 12.0, 5.0], [n([0.6, 0.1, 0.79]), n([0.6, -0.1, -0.79])]));
    let mut trimer = water([0.0, 0.0, 0.0], [[1.0, 0.0, 0.0], [c, s, 0.0]]).to_vec();
    trimer.extend(water([280.0, 0.0, 0.0], [n([1.0, 0.05, 0.0]), n([0.25, 0.0, 0.97])]));
    trimer.extend(water([565.0, 20.0, -10.0], [n([0.55, 0.2, 0.81]), n([0.55, -0.2, -0.81])]));
    vec![dimer, trimer]
}

#[test]
fn hb_intermol_force_change_is_neg_gradient_of_its_energy_change() {
    for (k, c) in clusters().iter().enumerate() {
        let (w, de) = check(c).unwrap_or_else(|e| panic!("cluster {k}: {e}"));
        assert!(w < 1e-4, "cluster {k}: {w}");
        assert!(de > 1e-2, "cluster {k}: the damping does not act (|ΔE| = {de})");
    }
}
/// The reference config reproduces the energy of `baseline-pre-hb` (the
/// `baseline` before the 5.31 fold; w = 1 to rounding), so the test above
/// differences against the undamped Δ.
#[test]
fn full_window_reference_has_the_pre_fold_baseline_energy() {
    let (_, full) = configs();
    for c in clusters() {
        let (mut a, mut b) = (build(&c, full), build(&c, find_config("baseline-pre-hb").unwrap()));
        let (ea, eb) = (eval(&mut a).0, eval(&mut b).0);
        assert!((ea - eb).abs() < 1e-9 * (1.0 + eb.abs()), "{ea} vs {eb}");
    }
}

/// `hb-scoped` (task 5.37): the same −∇ΔE check under the preset that keeps
/// the B < 1e-4 overcoordination force only for the damped H–O pairs, on
/// the dimer (no non-H–O pair at 0 < B < 1e-4). In the trimer the O···O pair
/// at 280 pm has 0 < B < 1e-4: it stays in Δ but its force is skipped (the
/// pre-5.31 rule, maintainer choice 2026-11-29), and the damping changes
/// dE/dΔ_O, so the skipped term no longer cancels against the reference
/// (ΔF −0.42586 vs −∇ΔE −0.42416 kJ/mol/pm at slot 3). That residual is
/// bounded below, not asserted zero.
#[test]
fn hb_scoped_force_change_is_neg_gradient_of_its_energy_change() {
    let c = clusters();
    let (w, de) = check_with("hb-scoped", &c[0], 1e-4).unwrap_or_else(|e| panic!("dimer: {e}"));
    assert!(w < 1e-4 && de > 1e-2, "dimer: worst {w}, |ΔE| {de}");
    assert!(check_with("hb-scoped", &c[1], 1e-4).is_err(), "trimer: the skipped O···O term should show");
    let (w, _) = check_with("hb-scoped", &c[1], 1e-2).unwrap_or_else(|e| panic!("trimer: {e}"));
    assert!(w < 1e-2, "trimer: {w}");
}
/// `hb-scoped` (task 5.37): an overcoordinated O (three H inside r0, Δ_O ≈ 1)
/// and an N far enough out that its O–N σ bond order is below 1e-4. No H–O
/// pair crosses fragments, so under `hb-scoped` the O–N overcoordination
/// force is zero: the forces equal, bit for bit, those of the same preset
/// with `hb_intermol` off (the pre-5.31 skip). Under `baseline` (the 5.31
/// rule) the same pair carries a nonzero force on N at some distance.
#[test]
fn hb_scoped_drops_the_small_bond_order_force_of_non_h_o_pairs() {
    const EL_N: usize = 2;
    let scoped = find_config("hb-scoped").unwrap();
    let off: &'static KernelConfig = Box::leak(Box::new(KernelConfig { hb_intermol: None, ..*scoped }));
    let base = find_config("baseline").unwrap();
    let (c, s) = (109.5f64.to_radians().cos(), 109.5f64.to_radians().sin());
    let mut differs = 0;
    for k in 0..40 {
        let d = 260.0 + 5.0 * k as f64;
        let atoms = [
            (EL_O, [0.0, 0.0, 0.0]),
            (EL_H, [90.0, 0.0, 0.0]),
            (EL_H, [90.0 * c, 90.0 * s, 0.0]),
            (EL_H, [90.0 * c, -45.0 * s, 78.0 * s]),
            (EL_N, [-d, 0.0, 0.0]),
        ];
        let (_, fs) = eval(&mut build(&atoms, scoped));
        let (_, fo) = eval(&mut build(&atoms, off));
        assert_eq!(fs, fo, "N at {d} pm: hb-scoped keeps a non-H–O force");
        let (_, fb) = eval(&mut build(&atoms, base));
        if fb[12..15] != fs[12..15] { differs += 1; }
    }
    assert!(differs > 0, "baseline never applies the B < 1e-4 force to the O–N pair");
}
