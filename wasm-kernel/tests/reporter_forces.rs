//! Property 20: Reporter thresholds do not change forces (Req 9.6).
//!
//! For the same scene, seed, and positions, running the Bond_Reporter with two
//! different (report_on, report_off) pairs and then `accumulate_forces` gives
//! bitwise-identical forces. Only `accumulate_forces` is covered: whole
//! trajectories may still differ through `apply_boundary`, which skips
//! reported pairs in the hard-core overlap step.
//!
//! Run: `cargo test --release --features cli --test reporter_forces`
use proptest::prelude::*;
use wasm_kernel::physics::{
    accumulate_forces, compute_bond_list, xorshift64, KernelConfig, State, ATOM_STRIDE,
    DEFAULT_CONFIG,
};
use wasm_kernel::scenes::load_scene_by_id_seeded;

const SCENES: &[&str] = &["water_cluster", "hf_water", "knallgas", "methane_burn", "peroxide_decomp"];

/// A config that differs from `baseline` only in its reporter thresholds.
fn thresholds(on: f64, off: f64) -> &'static KernelConfig {
    Box::leak(Box::new(KernelConfig { report_on: on, report_off: off, ..*DEFAULT_CONFIG }))
}

/// Jittered copy of `base` positions: ±`amp` pm per axis, from `rng`.
fn jitter(st: &mut State, base: &[f64], amp: f64, rng: &mut u64) {
    for &i in &st.slots.clone() {
        for k in 0..3 {
            let u = (xorshift64(rng) >> 11) as f64 / (1u64 << 53) as f64;
            st.atoms[i * ATOM_STRIDE + k] = base[i * ATOM_STRIDE + k] + amp * (2.0 * u - 1.0);
        }
    }
}

/// Load `scene`, run the reporter over `frames` jittered position sets with
/// `cfg`, then compute forces at the final position set. Returns
/// (force bits per active slot, n_bonds after the reporter).
fn forces_after_reporter(
    scene: &str, seed: u64, cfg: &'static KernelConfig, jseed: u64, amp: f64, frames: usize,
) -> (Vec<u64>, usize) {
    let mut st = State::new();
    st.cfg = cfg;
    assert!(load_scene_by_id_seeded(&mut st, scene, Some(seed)), "scene {scene}");
    st.cfg = cfg;
    let base = st.atoms.clone();
    let mut rng = jseed | 1;
    for _ in 0..frames {
        jitter(&mut st, &base, amp, &mut rng);
        // As in `step_frame_inner`: the reporter's pair list reads the cell list.
        let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
        st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d, st.cfg.cells_uniform);
        compute_bond_list(&mut st);
    }
    for &i in &st.slots.clone() {
        for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; }
    }
    accumulate_forces(&mut st);
    let bits = st.slots.iter()
        .flat_map(|&i| (6..9).map(move |k| (i, k)))
        .map(|(i, k)| st.atoms[i * ATOM_STRIDE + k].to_bits())
        .collect();
    (bits, st.n_bonds)
}

/// (on, off) with 0 < off < on < 1.
fn threshold_pair() -> impl Strategy<Value = (f64, f64)> {
    (0.02f64..0.98, 0.0f64..1.0).prop_map(|(on, t)| (on, (on * t).max(0.01).min(on - 0.005)))
}

#[test]
fn extreme_thresholds_change_bonds_but_not_forces() {
    let lo = thresholds(0.05, 0.01);
    let hi = thresholds(0.99, 0.98);
    let (fa, na) = forces_after_reporter("water_cluster", 1, lo, 7, 25.0, 3);
    let (fb, nb) = forces_after_reporter("water_cluster", 1, hi, 7, 25.0, 3);
    assert_ne!(na, nb, "thresholds should change the reported bond list");
    assert!(fa.iter().any(|&b| f64::from_bits(b) != 0.0), "forces should be non-zero");
    assert_eq!(fa, fb);
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 24, .. ProptestConfig::default() })]

    /// **Validates: Requirements 9.6**
    #[test]
    fn reporter_thresholds_do_not_change_forces(
        scene in prop::sample::select(SCENES),
        seed in 0u64..1000,
        a in threshold_pair(),
        b in threshold_pair(),
        jseed in any::<u64>(),
        amp in 0.0f64..40.0,
        frames in 1usize..4,
    ) {
        let (fa, _) = forces_after_reporter(scene, seed, thresholds(a.0, a.1), jseed, amp, frames);
        let (fb, _) = forces_after_reporter(scene, seed, thresholds(b.0, b.1), jseed, amp, frames);
        prop_assert_eq!(fa.len(), fb.len());
        for (k, (x, y)) in fa.iter().zip(&fb).enumerate() {
            prop_assert_eq!(x, y, "force component {} differs: {} vs {}", k, f64::from_bits(*x), f64::from_bits(*y));
        }
    }
}
