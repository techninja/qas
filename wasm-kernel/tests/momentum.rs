//! Property 12: Total internal force is zero (Req 5.5).
//!
//! For a configuration taken from a real scene (random layout seed, random
//! subset of 2–40 atoms, random jitter), with γ = 0, k_iso = 0, no drag and no
//! boundary step, the forces written by `accumulate_forces` sum to zero.
//!
//! Every internal term (pair Morse/LJ/Coulomb, overcoordination, LEPS, angles)
//! is applied as equal and opposite contributions. The `F_MAX` clamps act on
//! the scalar pair magnitude before it is applied to both atoms, so clamping
//! does not break the pairwise symmetry; large jitter is included so clamped
//! pairs are exercised.
//!
//! Run: `cargo test --release --features cli --test momentum`
use proptest::prelude::*;
use wasm_kernel::physics::{
    accumulate_forces, compute_bond_list, xorshift64, State, ATOM_STRIDE, F_MAX,
};
use wasm_kernel::scenes::load_scene_by_id_seeded;

const SCENES: &[&str] = &[
    "water_sphere", "water_cluster", "hf_water", "h2_f2", "nacl_water", "isotope_ch4",
    "knallgas", "methane_burn", "neutralization", "sodium_water", "peroxide_decomp",
];

fn unit(rng: &mut u64) -> f64 { (xorshift64(rng) >> 11) as f64 / (1u64 << 53) as f64 }

/// Load `scene`, keep at most `keep` atoms (a contiguous run of slots starting
/// at a random offset, so bonded neighbours stay together), jitter positions by
/// ±`amp` pm, switch off external forces, and run the force pass.
/// Returns (n atoms, ΣF per axis, Σ|F_i| per axis, any term hit F_MAX).
fn net_force(scene: &str, seed: u64, keep: usize, jseed: u64, amp: f64) -> (usize, [f64; 3], [f64; 3], bool) {
    net_force_squeezed(scene, seed, keep, jseed, amp, None, "baseline")
}

/// As [`net_force`]; with `squeeze = Some(r)` the second kept atom is moved to
/// `r` pm from the first along x, forcing a short-range clamped pair.
fn net_force_squeezed(
    scene: &str, seed: u64, keep: usize, jseed: u64, amp: f64, squeeze: Option<f64>, cfg: &str,
) -> (usize, [f64; 3], [f64; 3], bool) {
    let mut st = State::new();
    st.set_config(cfg).unwrap();
    assert!(load_scene_by_id_seeded(&mut st, scene, Some(seed)), "scene {scene}");
    let mut rng = jseed | 1;
    let slots = st.slots.clone();
    let keep = keep.min(slots.len());
    let start = (xorshift64(&mut rng) as usize) % (slots.len() - keep + 1);
    for (n, &i) in slots.iter().enumerate() {
        if n < start || n >= start + keep { st.active[i] = false; }
    }
    st.rebuild_slots();
    // External forces off: thermostat, confinement, drag.
    st.gamma = 0.0;
    st.k_iso = 0.0;
    st.drag_slot = None;
    for &i in &st.slots.clone() {
        for k in 0..3 { st.atoms[i * ATOM_STRIDE + k] += amp * (2.0 * unit(&mut rng) - 1.0); }
        for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; }
    }
    if let Some(r) = squeeze {
        let (a, b) = (st.slots[0], st.slots[1]);
        for k in 0..3 { st.atoms[b * ATOM_STRIDE + k] = st.atoms[a * ATOM_STRIDE + k]; }
        st.atoms[b * ATOM_STRIDE] += r;
    }
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d, st.cfg.cells_uniform);
    compute_bond_list(&mut st);
    for &i in &st.slots.clone() { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    accumulate_forces(&mut st);
    let (mut sum, mut abs, mut big) = ([0.0; 3], [0.0; 3], false);
    for &i in &st.slots {
        for k in 0..3 {
            let f = st.atoms[i * ATOM_STRIDE + 6 + k];
            sum[k] += f;
            abs[k] += f.abs();
            big |= f.abs() >= 0.999 * F_MAX;
        }
    }
    (st.n_atoms, sum, abs, big)
}

/// |ΣF| within the design bound (1e-6 per atom) and within round-off of Σ|F_i|.
fn check(n: usize, sum: [f64; 3], abs: [f64; 3]) -> Result<(), String> {
    for k in 0..3 {
        let tol_abs = 1e-6 * n as f64;
        let tol_rel = 1e-9 * abs[k] + 1e-9;
        if sum[k].abs() > tol_abs.min(tol_rel) {
            return Err(format!("axis {k}: ΣF = {:e}, Σ|F| = {:e}, n = {n}", sum[k], abs[k]));
        }
    }
    Ok(())
}

#[test]
fn full_scenes_have_zero_net_force() {
    for &scene in SCENES {
        let (n, sum, abs, _) = net_force(scene, 1, usize::MAX, 7, 10.0);
        assert!(abs.iter().any(|&a| a > 0.0), "{scene}: forces should be non-zero");
        check(n, sum, abs).unwrap_or_else(|e| panic!("{scene}: {e}"));
    }
}

#[test]
fn clamped_pair_forces_still_cancel() {
    // An atom squeezed to 5–20 pm from a neighbour drives the pair force into
    // the F_MAX clamp; the clamp is applied to the scalar before ±n·f, so the
    // net force stays zero.
    let mut clamped = false;
    for &scene in SCENES {
        for (jseed, r) in [(1u64, 5.0), (2, 10.0), (3, 20.0)] {
            for keep in [2usize, 12, usize::MAX] {
                let (n, sum, abs, big) = net_force_squeezed(scene, 3, keep, jseed, 5.0, Some(r), "baseline");
                clamped |= big;
                check(n, sum, abs).unwrap_or_else(|e| panic!("{scene} r={r} keep={keep}: {e}"));
            }
        }
    }
    assert!(clamped, "expected a per-atom force at F_MAX");
}

/// The T24 fix presets (tasks 24.4, 24.5) keep every internal term pairwise.
#[test]
fn t24_fix_presets_have_zero_net_force() {
    for cfg in ["morse-taper", "valence-pi", "overcoord-linear", "taper-overcoord", "taper-valence-pi", "taper-oc-linear", "water-fix", "water-fix-2", "water-fix-2-t3", "water-fix-3"] {
        for &scene in SCENES {
            for (jseed, amp, squeeze) in [(7u64, 10.0, None), (2, 30.0, None), (3, 5.0, Some(10.0))] {
                let (n, sum, abs, _) = net_force_squeezed(scene, 1, usize::MAX, jseed, amp, squeeze, cfg);
                check(n, sum, abs).unwrap_or_else(|e| panic!("{cfg} {scene} jseed={jseed}: {e}"));
            }
        }
    }
}
/// `so-quench` (task 3.18): the spin–orbit force is a sum of pair forces
/// along the bonds, so the net force stays zero.
#[test]
fn so_quench_has_zero_net_force() {
    for &scene in SCENES {
        for (jseed, amp, squeeze) in [(7u64, 10.0, None), (2, 30.0, None), (3, 5.0, Some(10.0))] {
            let (n, sum, abs, _) = net_force_squeezed(scene, 1, usize::MAX, jseed, amp, squeeze, "so-quench");
            check(n, sum, abs).unwrap_or_else(|e| panic!("so-quench {scene} jseed={jseed}: {e}"));
        }
    }
}
proptest! {
    #![proptest_config(ProptestConfig { cases: 64, .. ProptestConfig::default() })]
    /// **Validates: Requirements 5.5**
    #[test]
    fn total_internal_force_is_zero(
        scene in prop::sample::select(SCENES),
        seed in 0u64..1000,
        keep in 2usize..=40,
        jseed in any::<u64>(),
        amp in 0.0f64..60.0,
    ) {
        let (n, sum, abs, _) = net_force(scene, seed, keep, jseed, amp);
        prop_assert!(n >= 2);
        if let Err(e) = check(n, sum, abs) { prop_assert!(false, "{} seed {}: {}", scene, seed, e); }
    }
}
