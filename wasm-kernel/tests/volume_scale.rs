//! Property 23: Volume rescale preserves fractional coordinates (Req 14.3, 14.4).
//!
//! `set_volume_scale(st, sx, sy, sz)` multiplies the box and every active
//! atom's coordinates per axis. x and y live in `[0, W)`, `[0, H)` and z is
//! centred on 0, so x/W, y/H and (z + D/2)/D must be unchanged (within 1e-9,
//! Req 14.4). Real scenes are loaded with a random seed and stepped a few
//! frames first so the atoms are spread over the box and carry velocities.
//!
//! Also checked: velocities and every other per-atom field are bit-identical,
//! inactive slots are untouched, the drag target scales with the atoms, a
//! 2-D scene (`depth_pm == 0`) keeps z and depth, scaling by s then 1/s is a
//! round trip, rejected factors leave the State bit-identical, and the next
//! frame rebuilds the cell list for the new box and steps cleanly.
//!
//! Run: `cargo test --release --features cli --test volume_scale`
use proptest::prelude::*;
use wasm_kernel::physics::volume::cell_count;
use wasm_kernel::physics::{
    set_volume_scale, step_frame_inner, State, VolumeScaleError, ATOM_STRIDE, CELL_HEAD_CAP,
    MAX_ATOMS, R_CUT,
};
use wasm_kernel::scenes::load_scene_by_id_seeded;
/// Tolerance on fractional coordinates (Req 14.4).
const FRAC_TOL: f64 = 1e-9;
const SCENES: &[&str] = &[
    "water_sphere", "water_cluster", "hf_water", "nacl_water", "isotope_ch4",
    "methane_burn", "neutralization", "sodium_water", "peroxide_decomp",
];
fn scene(id: &str, seed: u64, frames: usize) -> Result<State, TestCaseError> {
    let mut st = State::new();
    prop_assert!(load_scene_by_id_seeded(&mut st, id, Some(seed)), "scene {}", id);
    for _ in 0..frames { step_frame_inner(&mut st); }
    prop_assert!(st.n_atoms > 0, "scene {} has no atoms", id);
    Ok(st)
}
/// Fractional coordinates of active atom `i`. z is reported raw in 2-D.
fn frac(st: &State, i: usize) -> [f64; 3] {
    let b = i * ATOM_STRIDE;
    let (x, y, z) = (st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]);
    let fz = if st.depth_pm > 0.0 { (z + st.depth_pm * 0.5) / st.depth_pm } else { z };
    [x / st.width_pm, y / st.height_pm, fz]
}
fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }
/// Everything `set_volume_scale` may touch, as bits, for "unchanged" checks.
fn snapshot(st: &State) -> (Vec<u64>, Vec<u64>, [u64; 5]) {
    (
        bits(&st.atoms),
        bits(&st.positions),
        [st.width_pm, st.height_pm, st.depth_pm, st.drag_x, st.drag_y].map(f64::to_bits),
    )
}
fn factor() -> impl Strategy<Value = f64> { 0.5f64..2.0 }
proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]
    /// Property 23: fractional coordinates are preserved within 1e-9; the box
    /// and drag target scale per axis; velocities and all other per-atom
    /// fields are bit-identical; inactive slots are untouched; the positions
    /// cache matches the scaled atoms.
    /// **Validates: Requirements 14.3, 14.4**
    #[test]
    fn rescale_preserves_fractional_coordinates(
        id in prop::sample::select(SCENES),
        seed in any::<u64>(),
        frames in 1usize..20,
        sx in factor(), sy in factor(), sz in factor(),
        drag in prop::array::uniform2(0.0f64..1.0),
        flat in any::<bool>(),
    ) {
        let mut st = scene(id, seed, frames)?;
        if flat { st.depth_pm = 0.0; }
        st.drag_x = drag[0] * st.width_pm;
        st.drag_y = drag[1] * st.height_pm;
        let before = st.atoms.clone();
        let slots = st.slots.clone();
        let fr0: Vec<[f64; 3]> = slots.iter().map(|&i| frac(&st, i)).collect();
        let (w0, h0, d0) = (st.width_pm, st.height_pm, st.depth_pm);
        let (dx0, dy0) = (st.drag_x, st.drag_y);

        prop_assert_eq!(set_volume_scale(&mut st, sx, sy, sz), Ok(()));

        prop_assert_eq!(st.width_pm, w0 * sx);
        prop_assert_eq!(st.height_pm, h0 * sy);
        prop_assert_eq!(st.depth_pm, if flat { 0.0 } else { d0 * sz });
        prop_assert_eq!(st.drag_x, dx0 * sx);
        prop_assert_eq!(st.drag_y, dy0 * sy);
        prop_assert_eq!(&st.slots, &slots);
        for (si, &i) in slots.iter().enumerate() {
            let f1 = frac(&st, i);
            for k in 0..3 {
                if flat && k == 2 {
                    prop_assert_eq!(f1[2].to_bits(), fr0[si][2].to_bits(), "2-D z changed, atom {}", i);
                } else {
                    prop_assert!((f1[k] - fr0[si][k]).abs() <= FRAC_TOL,
                        "atom {} axis {}: {} -> {}", i, k, fr0[si][k], f1[k]);
                }
            }
            let b = i * ATOM_STRIDE;
            prop_assert_eq!(bits(&st.atoms[b + 3..b + ATOM_STRIDE]), bits(&before[b + 3..b + ATOM_STRIDE]),
                "atom {} non-position fields (velocity etc.) changed", i);
            prop_assert_eq!(bits(&st.positions[si * 3..si * 3 + 3]), bits(&st.atoms[b..b + 3]),
                "positions cache stale for atom {}", i);
        }
        for i in (0..MAX_ATOMS).filter(|i| !slots.contains(i)) {
            let b = i * ATOM_STRIDE;
            prop_assert_eq!(bits(&st.atoms[b..b + ATOM_STRIDE]), bits(&before[b..b + ATOM_STRIDE]),
                "inactive slot {} touched", i);
        }
    }

    /// Property 23 (round trip): (s, s, s) then (1/s, 1/s, 1/s) returns the
    /// box and every position within tolerance.
    /// **Validates: Requirements 14.3, 14.4**
    #[test]
    fn rescale_round_trip(
        id in prop::sample::select(SCENES),
        seed in any::<u64>(),
        frames in 1usize..20,
        s in factor(),
    ) {
        let mut st = scene(id, seed, frames)?;
        let before = st.atoms.clone();
        let (w0, h0, d0) = (st.width_pm, st.height_pm, st.depth_pm);
        prop_assert_eq!(set_volume_scale(&mut st, s, s, s), Ok(()));
        prop_assert_eq!(set_volume_scale(&mut st, 1.0 / s, 1.0 / s, 1.0 / s), Ok(()));
        let tol = |l: f64| FRAC_TOL * l;
        prop_assert!((st.width_pm - w0).abs() <= tol(w0));
        prop_assert!((st.height_pm - h0).abs() <= tol(h0));
        prop_assert!((st.depth_pm - d0).abs() <= tol(d0));
        for &i in &st.slots {
            let b = i * ATOM_STRIDE;
            for (k, l) in [w0, h0, d0].into_iter().enumerate() {
                prop_assert!((st.atoms[b + k] - before[b + k]).abs() <= tol(l),
                    "atom {} axis {}: {} -> {}", i, k, before[b + k], st.atoms[b + k]);
            }
        }
    }

    /// Rejected rescales (NaN, ±inf, ≤ 0 on any axis, or a box needing more
    /// than `CELL_HEAD_CAP` cells) return the matching error and leave the
    /// State bit-identical.
    /// **Validates: Requirements 14.3**
    #[test]
    fn rejected_rescale_leaves_state_unchanged(
        id in prop::sample::select(SCENES),
        seed in any::<u64>(),
        frames in 1usize..10,
        bad in prop::sample::select(vec![0.0, -0.0, -1.0, -1e-300, f64::NAN, f64::INFINITY, f64::NEG_INFINITY]),
        axis in 0usize..3,
        others in prop::array::uniform3(factor()),
        big in prop::array::uniform3(15.0f64..40.0),
    ) {
        let mut st = scene(id, seed, frames)?;
        let snap = snapshot(&st);
        let mut f = others;
        f[axis] = bad;
        prop_assert_eq!(set_volume_scale(&mut st, f[0], f[1], f[2]), Err(VolumeScaleError::BadFactor));
        prop_assert!(snapshot(&st) == snap, "state changed after BadFactor");

        prop_assume!(cell_count(st.width_pm * big[0], st.height_pm * big[1], st.depth_pm * big[2]) > CELL_HEAD_CAP);
        prop_assert_eq!(set_volume_scale(&mut st, big[0], big[1], big[2]), Err(VolumeScaleError::TooManyCells));
        prop_assert!(snapshot(&st) == snap, "state changed after TooManyCells");
    }

    /// Req 14.4: after a rescale the next frame rebuilds the cell list for
    /// the new box (grid size and every atom's cell from the rescaled
    /// coordinates), and stepping keeps atoms finite and inside the new box.
    /// **Validates: Requirements 14.3, 14.4**
    #[test]
    fn step_after_rescale_uses_new_box(
        id in prop::sample::select(SCENES),
        seed in any::<u64>(),
        frames in 1usize..20,
        sx in factor(), sy in factor(), sz in factor(),
        more in 1usize..5,
    ) {
        let mut st = scene(id, seed, frames)?;
        prop_assert_eq!(set_volume_scale(&mut st, sx, sy, sz), Ok(()));
        let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
        // Reference: same State with the cell list already rebuilt for the
        // new box. The stale (old-box) cell list must not affect the frame.
        // State is not Clone; the kernel is deterministic, so rebuild it.
        let mut reference = scene(id, seed, frames)?;
        prop_assert_eq!(set_volume_scale(&mut reference, sx, sy, sz), Ok(()));
        prop_assert!(bits(&reference.atoms) == bits(&st.atoms), "reference diverged before stepping");
        reference.cell_list.rebuild_from(&reference.atoms, &reference.slots, w, h, d, reference.cfg.cells_uniform);
        step_frame_inner(&mut st);
        step_frame_inner(&mut reference);
        prop_assert!(bits(&st.atoms) == bits(&reference.atoms), "frame after rescale used a stale cell list");

        let n = |l: f64| (l.max(R_CUT) / R_CUT).ceil() as usize;
        let cl = &st.cell_list;
        let nz = if d > 0.0 { n(d) } else { 1 };
        prop_assert_eq!((cl.nx, cl.ny, cl.nz), (n(w), n(h), nz));
        prop_assert!(cl.nx * cl.ny * cl.nz <= CELL_HEAD_CAP);
        prop_assert_eq!(cl.head.len(), CELL_HEAD_CAP, "cell head grew");
        // Every active atom sits exactly once in the linked lists of the new
        // grid, in the cell recorded in `cell_of`.
        let ncells = cl.nx * cl.ny * cl.nz;
        let mut seen = vec![0u32; MAX_ATOMS];
        for c in 0..ncells {
            let mut i = cl.head[c];
            while i >= 0 {
                prop_assert_eq!(cl.cell_of[i as usize], c as i32, "atom {} cell_of mismatch", i);
                seen[i as usize] += 1;
                prop_assert!(seen[i as usize] == 1, "atom {} listed twice", i);
                i = cl.next[i as usize];
            }
        }
        for &i in &st.slots { prop_assert_eq!(seen[i], 1, "atom {} missing from cell list", i); }
        for _ in 0..more { step_frame_inner(&mut st); }
        for &i in &st.slots {
            let b = i * ATOM_STRIDE;
            let (x, y, z) = (st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]);
            prop_assert!(x.is_finite() && y.is_finite() && z.is_finite(), "atom {} not finite", i);
            prop_assert!((0.0..w).contains(&x) && (0.0..h).contains(&y) && (-d * 0.5..d * 0.5).contains(&z),
                "atom {} at ({}, {}, {}) outside box {}x{}x{}", i, x, y, z, w, h, d);
        }
        prop_assert_eq!((st.width_pm, st.height_pm, st.depth_pm), (w, h, d), "box changed by stepping");
    }
}
