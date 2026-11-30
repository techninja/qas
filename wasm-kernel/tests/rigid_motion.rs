//! Property 13: Potential energy is invariant under rigid motion (Req 5.6).
//! Also realism-expansion Property 18: Potential energy is invariant under
//! rigid periodic motion (Req 23.8).
//!
//! For any configuration of 2–40 atoms placed far from periodic images, and
//! any rotation and translation, the total potential energy is unchanged
//! within a relative tolerance of 1e-9.
//!
//! Configurations come from real scenes (random layout seed): the `n` atoms
//! nearest a random atom are kept, unwrapped around that atom, and every
//! other atom is deactivated. The box is then enlarged so that every
//! intra-cluster separation stays well below half a box length after any
//! rotation, so minimum-image wrapping never changes a distance. The
//! external k_iso confinement depends on absolute position and is not an
//! interatomic term, so it is switched off (k_iso = 0); PE is then the sum of
//! the pair, Coulomb, overcoordination, LEPS, and angle terms.
//!
//! A second property covers the periodic case: translating a whole scene by
//! any vector (in its own periodic box) leaves PE unchanged.
//!
//! PE is read from `st.obs[OBS_PE]` after `refresh_obs`, which rebuilds the
//! cell list inside `accumulate_forces` before the force pass.
//!
//! Both properties run under the `g17-excl` preset, which closes G37
//! (realism-expansion task 5.9, `tests/g37_exclusion_order.rs`), and under
//! `baseline`, which has the same strict exclusion since the task 5.27 fold:
//! under `baseline-pre-b` the 1-3 exclusion cap depends on pair-list order,
//! so a rigid motion changes the excluded set and the Coulomb and LJ energies.
//! Layout seeds are drawn from 1..1000 because seed 0 hits G48 (the xorshift
//! state stays 0 and every atom lands at r = 0); widen to 0..1000 once G48
//! is fixed.
//!
//! Run: `cargo test --release --features cli --test rigid_motion`
use proptest::prelude::*;
use wasm_kernel::physics::{find_config, mic, refresh_obs, State, ATOM_STRIDE, MAX_ATOMS, OBS_PE, R_CUT};
use wasm_kernel::scenes::load_scene_by_id_seeded;

const SCENES: &[&str] = &[
    "water_sphere", "water_cluster", "hf_water", "h2_f2", "nacl_water", "isotope_ch4",
    "knallgas", "methane_burn", "neutralization", "sodium_water", "peroxide_decomp",
];
const REL_TOL: f64 = 1e-9;
/// The preset that closes G37 (1-3 exclusion built from 1-2 bits, no cap).
const G37_PRESET: &str = "g17-excl";
/// Presets with the strict exclusion: `g17-excl`, and `baseline` since the
/// task 5.27 fold of `coul-dsf` (strict exclusion + DSF).
const G37_CLOSED: [&str; 2] = [G37_PRESET, "baseline"];

fn load(scene: &str, seed: u64) -> State {
    load_cfg(scene, seed, "baseline")
}

/// Load `scene` under preset `cfg`. The preset is set both before and after
/// the load, as `g37_exclusion_order.rs` does, so the scene loader cannot
/// leave a different config in place.
fn load_cfg(scene: &str, seed: u64, cfg: &str) -> State {
    let mut st = State::new();
    st.cfg = find_config(cfg).unwrap_or_else(|| panic!("preset {cfg}"));
    assert!(load_scene_by_id_seeded(&mut st, scene, Some(seed)), "scene {scene}");
    st.cfg = find_config(cfg).unwrap();
    st.k_iso = 0.0;
    st
}

fn pos(st: &State, i: usize) -> [f64; 3] {
    let b = i * ATOM_STRIDE;
    [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
}

fn set_pos(st: &mut State, i: usize, p: [f64; 3]) {
    let b = i * ATOM_STRIDE;
    st.atoms[b..b + 3].copy_from_slice(&p);
}

fn pe(st: &mut State) -> f64 {
    refresh_obs(st);
    st.obs[OBS_PE]
}

/// Keep the `n` atoms nearest the `pick`-th active atom (minimum image),
/// unwrap them around it, deactivate the rest, and enlarge the box so no
/// periodic image is within reach after any rotation and translation.
fn isolate_cluster(st: &mut State, pick: usize, n: usize) {
    let centre = st.slots[pick % st.slots.len()];
    let c = pos(st, centre);
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    let mut near: Vec<(f64, usize, [f64; 3])> = st.slots.iter().map(|&i| {
        let p = pos(st, i);
        let (dx, dy, dz) = mic(p[0] - c[0], p[1] - c[1], p[2] - c[2], w, h, d);
        (dx * dx + dy * dy + dz * dz, i, [c[0] + dx, c[1] + dy, c[2] + dz])
    }).collect();
    near.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    near.truncate(n);
    for i in 0..MAX_ATOMS { st.active[i] = false; }
    for &(_, i, p) in &near {
        st.active[i] = true;
        set_pos(st, i, p);
    }
    st.rebuild_slots();
    // Largest separation inside the cluster; rotation preserves it.
    let mut d_max = 0.0f64;
    for a in &near { for b in &near {
        let r = ((a.2[0] - b.2[0]).powi(2) + (a.2[1] - b.2[1]).powi(2) + (a.2[2] - b.2[2]).powi(2)).sqrt();
        d_max = d_max.max(r);
    }}
    // A whole number of R_CUT cells: `CellList::rebuild_from` makes the last
    // cell narrower otherwise, and with 4+ cells per axis pairs that straddle
    // the periodic seam from cell n−2 to cell 0 are then missed. Scene boxes
    // have at most 3 cells per axis, where every cell is adjacent to every
    // other, so they are unaffected.
    let l = ((4.0 * d_max + 2.0 * R_CUT) / R_CUT).ceil() * R_CUT;
    st.width_pm = st.width_pm.max(l);
    st.height_pm = st.height_pm.max(l);
    if st.depth_pm > 0.0 { st.depth_pm = st.depth_pm.max(l); }
}

fn centroid(st: &State) -> [f64; 3] {
    let mut c = [0.0; 3];
    for &i in &st.slots { let p = pos(st, i); for k in 0..3 { c[k] += p[k]; } }
    let n = st.slots.len() as f64;
    [c[0] / n, c[1] / n, c[2] / n]
}

/// Rotation matrix of the unit quaternion (w, x, y, z).
fn rot(q: [f64; 4]) -> [[f64; 3]; 3] {
    let n = (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]).sqrt();
    let (w, x, y, z) = (q[0] / n, q[1] / n, q[2] / n, q[3] / n);
    [
        [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - w * z), 2.0 * (x * z + w * y)],
        [2.0 * (x * y + w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - w * x)],
        [2.0 * (x * z - w * y), 2.0 * (y * z + w * x), 1.0 - 2.0 * (x * x + y * y)],
    ]
}

/// Rotate every active atom by `m` about the centroid, then translate by `t`.
fn rigid_motion(st: &mut State, m: [[f64; 3]; 3], t: [f64; 3]) {
    let c = centroid(st);
    for &i in &st.slots.clone() {
        let p = pos(st, i);
        let r = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
        let mut q = [0.0; 3];
        for a in 0..3 { q[a] = c[a] + t[a] + m[a][0] * r[0] + m[a][1] * r[1] + m[a][2] * r[2]; }
        set_pos(st, i, q);
    }
}

fn close(a: f64, b: f64) -> bool {
    (a - b).abs() <= REL_TOL * a.abs().max(b.abs())
}

fn quat() -> impl Strategy<Value = [f64; 4]> {
    prop::array::uniform4(-1.0f64..1.0)
        .prop_filter("non-degenerate quaternion", |q| q.iter().map(|v| v * v).sum::<f64>() > 0.01)
}

#[test]
fn water_cluster_pe_invariant_under_quarter_turn() {
    let mut st = load("water_cluster", 1);
    isolate_cluster(&mut st, 0, 12);
    let e0 = pe(&mut st);
    assert!(e0 != 0.0 && e0.is_finite(), "PE should be non-zero: {e0}");
    let s = std::f64::consts::FRAC_1_SQRT_2;
    rigid_motion(&mut st, rot([s, 0.0, 0.0, s]), [123.0, -45.0, 6.0]);
    let e1 = pe(&mut st);
    assert!(close(e0, e1), "{e0} vs {e1}");
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 100, .. ProptestConfig::default() })]

    // Feature: realism-expansion, Property 18: Potential energy is invariant under rigid periodic motion
    // Feature: physics-platform-buildout, Property 13: Potential energy is invariant under rigid motion
    /// **Validates: Requirements 5.6** (physics-platform-buildout), **Requirements 23.8** (realism-expansion)
    #[test]
    fn pe_invariant_under_rotation_and_translation(
        scene in prop::sample::select(SCENES),
        seed in 1u64..1000, // not 0: G48
        pick in 0usize..MAX_ATOMS,
        n in 2usize..=40,
        q in quat(),
        t in prop::array::uniform3(-5000.0f64..5000.0),
        preset in prop::sample::select(G37_CLOSED.to_vec()),
    ) {
        let mut st = load_cfg(scene, seed, preset);
        isolate_cluster(&mut st, pick, n);
        let e0 = pe(&mut st);
        prop_assert!(e0.is_finite());
        rigid_motion(&mut st, rot(q), t);
        let e1 = pe(&mut st);
        prop_assert!(close(e0, e1), "{} n={} seed={}: PE {} -> {} (diff {:e})", scene, st.n_atoms, seed, e0, e1, e1 - e0);
    }

    // Feature: realism-expansion, Property 18: Potential energy is invariant under rigid periodic motion
    // Feature: physics-platform-buildout, Property 13: Potential energy is invariant under rigid motion
    /// **Validates: Requirements 5.6** (physics-platform-buildout), **Requirements 23.8** (realism-expansion)
    #[test]
    fn pe_invariant_under_periodic_translation(
        scene in prop::sample::select(SCENES),
        seed in 1u64..1000, // not 0: G48
        frac in prop::array::uniform3(-2.0f64..2.0),
        preset in prop::sample::select(G37_CLOSED.to_vec()),
    ) {
        let mut st = load_cfg(scene, seed, preset);
        let e0 = pe(&mut st);
        prop_assert!(e0.is_finite());
        let t = [frac[0] * st.width_pm, frac[1] * st.height_pm, frac[2] * st.depth_pm.max(R_CUT)];
        rigid_motion(&mut st, [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]], t);
        let e1 = pe(&mut st);
        prop_assert!(close(e0, e1), "{} seed={}: PE {} -> {} (diff {:e})", scene, seed, e0, e1, e1 - e0);
    }
}
