//! `val-pi` generated angle terms (task 5.32, G42, G45; `physics::angles`).
//!
//! Fragments built atom by atom (no seeded angles) get one UFF term per pair
//! of BO_Graph neighbours of each C, N and O centre; seeded triplets are not
//! duplicated; θ₀ follows the centre's π bond order (sp³ → sp²) and the
//! `val-pi` per-element table (N 106.7°); `baseline-pre-val` generates nothing; and
//! the generated terms bend a formed O₃ ring open.
//!
//! Run: `cargo test --release --features cli --test gen_angles`
use wasm_kernel::physics::{accumulate_forces, find_config, step_frame_inner, State, ATOM_STRIDE};
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A, Ang};

const C: f64 = 1200.0;
fn mass(el: usize) -> f64 { [1.008, 12.011, 14.007, 15.999][el] }
fn build(atoms: &[(usize, [f64; 3])], angles: &'static [Ang], cfg: &str) -> State {
    let a: Vec<A> = atoms.iter().map(|&(el, p)| A { x: C + p[0], y: C + p[1], z: p[2], mass: mass(el), charge: 0.0, el }).collect();
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "gen_angles_test", bath_temp: 0.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: 2.0 * C, height_pm: 2.0 * C, depth_pm: 2.0 * C, pad_pm: 0.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(a.into_boxed_slice()), bonds: &[], angles },
    }));
    let mut st = State::new();
    st.set_config(cfg).unwrap();
    load_scene_def(&mut st, def);
    st.pe_on = true;
    st
}
fn gen(st: &mut State) -> Vec<(usize, usize, usize, f64)> {
    accumulate_forces(st);
    st.scratch.gen_angles.iter().map(|g| (g.c as usize, g.j as usize, g.k as usize, g.p.cos0.acos().to_degrees())).collect()
}
fn water() -> Vec<(usize, [f64; 3])> {
    vec![(3, [0.0, 0.0, 0.0]), (0, [96.0, 0.0, 0.0]), (0, [-24.0, 93.0, 0.0])]
}
fn ammonia() -> Vec<(usize, [f64; 3])> {
    vec![(2, [0.0, 0.0, 0.0]), (0, [101.0, 0.0, -20.0]), (0, [-50.0, 87.0, -20.0]), (0, [-50.0, -87.0, -20.0])]
}
/// Equilateral O₃ ring of side `s` pm.
fn ring(s: f64) -> Vec<(usize, [f64; 3])> {
    vec![(3, [0.0, 0.0, 0.0]), (3, [s, 0.0, 0.0]), (3, [0.5 * s, 0.866_025_403_784_438_6 * s, 0.0])]
}
/// Bent O₃ with bonds of `r` pm and a 117° angle.
fn bent(r: f64) -> Vec<(usize, [f64; 3])> {
    let t = 117.0_f64.to_radians();
    vec![(3, [r, 0.0, 0.0]), (3, [0.0, 0.0, 0.0]), (3, [r * t.cos(), r * t.sin(), 0.0])]
}

#[test]
fn baseline_pre_val_generates_no_angle_terms() {
    for atoms in [water(), ammonia(), ring(150.0)] {
        let mut st = build(&atoms, &[], "baseline-pre-val");
        assert!(gen(&mut st).is_empty());
    }
}

#[test]
fn formed_fragments_get_one_term_per_neighbour_pair() {
    let mut st = build(&water(), &[], "val-pi");
    let g = gen(&mut st);
    assert_eq!(g.len(), 1);
    assert!((g[0].3 - 104.5).abs() < 1e-9, "O sp³ θ₀ {}", g[0].3);
    // NH₃: three H–N–H terms at the per-element θ₀ (G45, UFF N_3).
    let mut st = build(&ammonia(), &[], "val-pi");
    let g = gen(&mut st);
    assert_eq!(g.len(), 3);
    assert!(g.iter().all(|t| t.0 == g[0].0 && (t.3 - 106.7).abs() < 1e-9), "{g:?}");
    // O₃ ring: three O–O–O terms; ring bonds (150 pm) carry little π: sp³.
    let mut st = build(&ring(150.0), &[], "val-pi");
    let g = gen(&mut st);
    assert_eq!(g.len(), 3);
    assert!(g.iter().all(|t| (t.3 - 104.5).abs() < 0.5), "{g:?}");
    // Bent O₃ at 127 pm: the centre has BO_π ≈ 2 × 0.47, so θ₀ is the sp² 120°.
    let mut st = build(&bent(127.0), &[], "val-pi");
    let g = gen(&mut st);
    assert_eq!(g.len(), 1);
    assert_eq!(g[0].0, st.slots[1]);
    assert!((g[0].3 - 120.0).abs() < 1e-6, "sp² θ₀ {}", g[0].3);
    assert_eq!(st.overflow, 0);
}

#[test]
fn seeded_triplets_are_not_duplicated() {
    // The seeded H–O–H of the water scenes (slots 0 = O, 1, 2 = H).
    static ANG: &[Ang] = &[Ang { c: 0, j: 1, k: 2, cos0: -0.250_380_004_054_441_6, sin2: 0.937_309_853_6, kt: 242.85, r0ba: 96.0, r0bc: 96.0 }];
    let mut st = build(&water(), ANG, "val-pi");
    assert_eq!(st.n_angles, 1);
    assert!(gen(&mut st).is_empty());
    // A third H on the O adds the two new pairs only.
    let mut w = water();
    w.push((0, [-30.0, -40.0, 85.0]));
    let mut st = build(&w, ANG, "val-pi");
    let g = gen(&mut st);
    assert_eq!(g.len(), 2, "{g:?}");
    assert!(g.iter().all(|t| t.1 == st.slots[3] || t.2 == st.slots[3]));
}

#[test]
fn generated_terms_strain_an_o3_ring_but_not_bent_o3() {
    // `val-pi` with and without `gen_angles`: the three O–O–O terms of a
    // 60° ring add strain energy and a force that widens each angle.
    let on = *find_config("val-pi").unwrap();
    let off: &'static wasm_kernel::physics::KernelConfig =
        Box::leak(Box::new(wasm_kernel::physics::KernelConfig { gen_angles: false, ..on }));
    let mut a = build(&ring(154.0), &[], "val-pi");
    let mut b = build(&ring(154.0), &[], "val-pi");
    b.cfg = off;
    accumulate_forces(&mut a);
    accumulate_forces(&mut b);
    let strain = a.pe - b.pe;
    // 3 × kθ/(2 sin²θ₀)·(cos 60° − cos 104.5°)²·gate, gate = B(154)² ≈ 0.58.
    assert!(strain > 60.0 && strain < 200.0, "ring strain {strain}");
    // A bent O₃ at its sp² θ₀ carries no strain.
    let mut c = build(&bent(127.0), &[], "val-pi");
    let mut d = build(&bent(127.0), &[], "val-pi");
    d.cfg = off;
    accumulate_forces(&mut c);
    accumulate_forces(&mut d);
    assert!((c.pe - d.pe).abs() < 2.0, "bent O₃ strain {}", c.pe - d.pe);
    let _ = step_frame_inner;
}

#[test]
fn val_pi_n_triple_well_holds_a_bare_n2_at_its_r_e() {
    // A bare N₂ under `val-pi` relaxes to the N≡N r_e (no seed, no thermostat
    // energy: start at r_e, the force there is ≈ 0).
    let t = wasm_kernel::physics::config::NN_TRIPLE;
    let mut st = build(&[(2, [0.0, 0.0, 0.0]), (2, [t.1, 0.0, 0.0])], &[], "val-pi");
    accumulate_forces(&mut st);
    let f = st.atoms[st.slots[0] * ATOM_STRIDE + 6];
    assert!(f.abs() < 1e-6, "force at r_e {f}");
    // Well depth: E(r_e) − E(far) ≈ −De.
    let e0 = st.pe;
    let mut far = build(&[(2, [0.0, 0.0, 0.0]), (2, [900.0, 0.0, 0.0])], &[], "val-pi");
    accumulate_forces(&mut far);
    assert!((e0 - far.pe + t.0).abs() < 1.0, "well {} vs {}", e0 - far.pe, -t.0);
    let _ = find_config("val-pi").unwrap();
}
