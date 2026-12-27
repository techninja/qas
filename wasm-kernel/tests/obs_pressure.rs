//! Property 22: Virial pressure matches an independent reference (Req 11.3).
//!
//! The kernel accumulates W = Σ_pairs r_ij·f_ij inside `accumulate_forces`
//! and `refresh_obs` turns it into P = (2·KE + W)/(3V) × 1.66054e10 bar.
//!
//! The reference here never looks at the kernel's virial accumulator. It runs
//! the public force pass with confinement off (k_iso = 0, an external force
//! that is not part of the virial) and forms W_ref = Σ_i u_i·F_i, where u_i
//! are *unwrapped* positions. Σ_i u_i·F_i equals the pairwise virial when each
//! interaction's u_i − u_j equals the minimum-image vector the kernel used.
//!
//! To make that hold for every pair (LEPS r_ca is not cutoff-gated), each case
//! takes a real scene, jitters it, then places it in a periodic box more than
//! twice its extent in every axis (so every pair's minimum image is the direct
//! difference of u), and finally translates it by a random shift and wraps it
//! into the box. The wrap puts molecules across the periodic boundaries, so
//! the kernel must use minimum-image vectors for the result to match.
//!
//! Tolerance: |P − P_ref| ≤ 1e-9·|P_ref| + 1e-12·Σ_i |u_i|·|F_i| (converted to
//! bar). The second term bounds the round-off of the reference sum itself, as
//! u_i are measured from the centroid and ΣF_i = 0.
//!
//! Run: `cargo test --release --features cli --test obs_pressure`
use proptest::prelude::*;
use wasm_kernel::physics::{
    accumulate_forces, normal, refresh_obs, total_ke, xorshift64, State, ATOM_STRIDE,
    BAR_PER_KJ_MOL_PM3, OBS_P, OBS_T, R_CUT, R_GAS,
};
use wasm_kernel::scenes::load_scene_by_id_seeded;

const SCENES: &[&str] = &[
    "water_sphere", "water_cluster", "hf_water", "h2_f2", "nacl_water", "isotope_ch4",
    "knallgas", "methane_burn", "neutralization", "sodium_water", "peroxide_decomp",
];

fn unit(rng: &mut u64) -> f64 { (xorshift64(rng) >> 11) as f64 / (1u64 << 53) as f64 }

/// Thermal-scale random velocities (pm/fs): scenes load at rest.
fn thermalise(st: &mut State, temp_k: f64, rng: &mut u64) {
    for &i in &st.slots.clone() {
        let s = (R_GAS * temp_k / st.atoms[i * ATOM_STRIDE + 9]).sqrt();
        for k in 3..6 { st.atoms[i * ATOM_STRIDE + k] = s * normal(rng); }
    }
}

fn load(scene: &str, seed: u64) -> State {
    let mut st = State::new();
    assert!(load_scene_by_id_seeded(&mut st, scene, Some(seed)), "scene {scene}");
    st
}

/// A built case: kernel state (wrapped positions) and unwrapped positions u
/// (per active slot, measured from their centroid).
struct Case { st: State, u: Vec<[f64; 3]> }

/// Jitter `scene` by ±amp pm, enlarge the box to > 2× the extent, shift by a
/// random fraction of the box, and wrap. `k_iso` is randomised on or off.
fn build(scene: &str, seed: u64, rseed: u64, amp: f64, k_iso_on: bool) -> Case {
    let mut st = load(scene, seed);
    let mut rng = rseed | 1;
    let slots = st.slots.clone();
    let mut p: Vec<[f64; 3]> = slots.iter().map(|&i| {
        let b = i * ATOM_STRIDE;
        [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
    }).collect();
    for q in &mut p { for k in 0..3 { q[k] += amp * (2.0 * unit(&mut rng) - 1.0); } }
    // Centroid-relative unwrapped coordinates and extent per axis.
    let n = p.len() as f64;
    let mut c = [0.0; 3];
    for q in &p { for k in 0..3 { c[k] += q[k] / n; } }
    let u: Vec<[f64; 3]> = p.iter().map(|q| [q[0] - c[0], q[1] - c[1], q[2] - c[2]]).collect();
    let mut ext = [0.0f64; 3];
    for k in 0..3 {
        let lo = u.iter().map(|q| q[k]).fold(f64::INFINITY, f64::min);
        let hi = u.iter().map(|q| q[k]).fold(f64::NEG_INFINITY, f64::max);
        ext[k] = hi - lo;
    }
    let box_len: Vec<f64> = (0..3).map(|k| 2.0 * ext[k] + 100.0 + R_CUT * unit(&mut rng)).collect();
    st.width_pm = box_len[0]; st.height_pm = box_len[1]; st.depth_pm = box_len[2];
    let shift: Vec<f64> = (0..3).map(|k| box_len[k] * unit(&mut rng)).collect();
    for (s, &i) in slots.iter().enumerate() {
        let b = i * ATOM_STRIDE;
        st.atoms[b]     = (u[s][0] + shift[0]).rem_euclid(box_len[0]);
        st.atoms[b + 1] = (u[s][1] + shift[1]).rem_euclid(box_len[1]);
        let d = box_len[2];
        st.atoms[b + 2] = (u[s][2] + shift[2] + d * 0.5).rem_euclid(d) - d * 0.5;
    }
    st.k_iso = if k_iso_on { 5e-5 } else { 0.0 };
    thermalise(&mut st, 100.0 + 900.0 * unit(&mut rng), &mut rng);
    Case { st, u }
}

/// Independent reference P (bar), its round-off scale (bar), and W_ref.
fn reference(case: &mut Case) -> (f64, f64, f64) {
    let st = &mut case.st;
    let k_iso = st.k_iso;
    st.k_iso = 0.0; // confinement is external: excluded from the virial
    let slots = st.slots.clone();
    for &i in &slots { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    accumulate_forces(st);
    st.k_iso = k_iso;
    let (mut w, mut scale) = (0.0, 0.0);
    for (s, &i) in slots.iter().enumerate() {
        let f = &st.atoms[i * ATOM_STRIDE + 6..i * ATOM_STRIDE + 9];
        let u = case.u[s];
        w += u[0] * f[0] + u[1] * f[1] + u[2] * f[2];
        scale += (u[0].abs() + u[1].abs() + u[2].abs()) * (f[0].abs() + f[1].abs() + f[2].abs());
    }
    let v = st.width_pm * st.height_pm * st.depth_pm;
    let to_bar = BAR_PER_KJ_MOL_PM3 / (3.0 * v);
    ((2.0 * total_ke(st) + w) * to_bar, scale * to_bar, w)
}

/// Ok((virial part of P_ref, tolerance), both in bar) when the kernel P matches.
fn check(scene: &str, seed: u64, rseed: u64, amp: f64, k_iso_on: bool) -> Result<(f64, f64), String> {
    let mut case = build(scene, seed, rseed, amp, k_iso_on);
    let (p_ref, scale, w) = reference(&mut case);
    refresh_obs(&mut case.st);
    let p = case.st.obs[OBS_P];
    let tol = 1e-9 * p_ref.abs() + 1e-12 * scale;
    let v = case.st.width_pm * case.st.height_pm * case.st.depth_pm;
    let w_bar = w / (3.0 * v) * BAR_PER_KJ_MOL_PM3;
    if (p - p_ref).abs() <= tol && p.is_finite() { Ok((w_bar, tol)) } else {
        Err(format!("{scene} seed={seed} rseed={rseed} amp={amp} k_iso={k_iso_on}: \
                     P={p} P_ref={p_ref} |Δ|={} tol={tol}", (p - p_ref).abs()))
    }
}

#[test]
fn every_scene_matches_reference() {
    for (n, s) in SCENES.iter().enumerate() {
        let (w_bar, tol) = check(s, 1, 0x9e37_79b9 + n as u64, 10.0, n % 2 == 0).unwrap();
        // Non-vacuous: the tolerance is far below the virial contribution.
        assert!(tol < 1e-6 * w_bar.abs(), "{s}: W={w_bar} bar, tol={tol} bar");
    }
}

#[test]
fn ideal_gas_when_no_interactions() {
    // Eight atoms of a real scene on a cube lattice, spacing 900 pm > R_CUT
    // (also under the minimum image), no angles: W = 0 and P = 2KE/(3V).
    // With T on 3N − 3 DOF that is (N − 1)·R·T/V; with 3N DOF it is N·R·T'/V.
    let mut st = load("water_cluster", 3);
    let keep: Vec<usize> = st.slots[..8].to_vec();
    for &i in &st.slots.clone() { if !keep.contains(&i) { st.active[i] = false; } }
    st.rebuild_slots();
    st.n_angles = 0;
    st.k_iso = 0.0;
    thermalise(&mut st, 298.0, &mut 12345);
    let (l, a) = (1800.0, 900.0);
    st.width_pm = l; st.height_pm = l; st.depth_pm = l;
    for (s, &i) in keep.iter().enumerate() {
        let b = i * ATOM_STRIDE;
        st.atoms[b]     = 450.0 + a * (s & 1) as f64;
        st.atoms[b + 1] = 450.0 + a * ((s >> 1) & 1) as f64;
        st.atoms[b + 2] = -450.0 + a * ((s >> 2) & 1) as f64;
    }
    refresh_obs(&mut st);
    assert_eq!(st.virial, 0.0);
    let ke = total_ke(&st);
    assert!(ke > 0.0);
    let v = l * l * l;
    let n = keep.len() as f64;
    let p = st.obs[OBS_P];
    let ideal = 2.0 * ke / (3.0 * v) * BAR_PER_KJ_MOL_PM3;
    assert!((p - ideal).abs() <= 1e-12 * ideal, "P={p} ideal={ideal}");
    let t_3n = 2.0 * ke / (3.0 * n * R_GAS);
    assert!((p - n * R_GAS * t_3n / v * BAR_PER_KJ_MOL_PM3).abs() <= 1e-12 * ideal);
    let t = st.obs[OBS_T];
    assert!((p - (n - 1.0) * R_GAS * t / v * BAR_PER_KJ_MOL_PM3).abs() <= 1e-12 * ideal);
}

#[test]
fn pressure_is_nan_without_depth() {
    for s in SCENES {
        let mut st = load(s, 1);
        st.depth_pm = 0.0;
        refresh_obs(&mut st);
        assert!(st.obs[OBS_P].is_nan(), "{s}: P={}", st.obs[OBS_P]);
        assert!(st.obs[OBS_T].is_finite());
    }
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 48, .. ProptestConfig::default() })]
    /// **Validates: Requirements 11.3**
    #[test]
    fn virial_pressure_matches_reference(
        scene in prop::sample::select(SCENES),
        seed in 0u64..1000,
        rseed in any::<u64>(),
        amp in 0.0f64..30.0,
        k_iso_on in any::<bool>(),
    ) {
        check(scene, seed, rseed, amp, k_iso_on).map_err(TestCaseError::fail)?;
    }
}
