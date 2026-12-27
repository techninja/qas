//! G37 diagnosis (realism-expansion task 5.9, design D16).
//!
//! Under `baseline-pre-b` (the `baseline` before the task 5.27 fold; the
//! folded `baseline` has the strict exclusion) the 1-3 exclusion pass reads bits it is still writing,
//! so exclusion cascades through intermolecular BO_σ > BO_ON contacts, and
//! then keeps only the first 8 excluded neighbours of each atom in pair-list
//! order. Pair-list order follows cell traversal, which changes when the
//! system moves rigidly, so the excluded set changes and with it the Coulomb
//! and LJ energies. Every other term is unchanged. `g17-excl` builds the 1-3
//! bits from the 1-2 bits only, with no cap, and the PE is invariant.
//!
//! The two inputs are the minimal failing cases of the ignored
//! `tests/rigid_motion.rs` properties (`.check/t2410-check.out`).
//!
//! Run: `cargo test --release --features cli --test g37_exclusion_order`
use wasm_kernel::physics::{find_config, refresh_obs, State, ATOM_STRIDE, MAX_ATOMS, OBS_PE};
use wasm_kernel::scenes::load_scene_by_id_seeded;

const REL_TOL: f64 = 1e-9;
/// The `baseline` the diagnosis was recorded on (before the task 5.27 fold).
const PRE_FOLD: &str = "baseline-pre-b";

/// The recorded motion applied to `peroxide_decomp` seed 526.
#[derive(Clone, Copy)]
enum Motion { Periodic, ClusterRotation }

fn pos(st: &State, i: usize) -> [f64; 3] {
    let b = i * ATOM_STRIDE;
    [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
}

/// Same steps as `rigid_motion.rs::isolate_cluster` for pick 164, n 11.
fn isolate_cluster(st: &mut State, pick: usize, n: usize) {
    let centre = st.slots[pick % st.slots.len()];
    let c = pos(st, centre);
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    let mut near: Vec<(f64, usize, [f64; 3])> = st.slots.iter().map(|&i| {
        let p = pos(st, i);
        let (dx, dy, dz) = wasm_kernel::physics::mic(p[0] - c[0], p[1] - c[1], p[2] - c[2], w, h, d);
        (dx * dx + dy * dy + dz * dz, i, [c[0] + dx, c[1] + dy, c[2] + dz])
    }).collect();
    near.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    near.truncate(n);
    for i in 0..MAX_ATOMS { st.active[i] = false; }
    for &(_, i, p) in &near { st.active[i] = true; st.atoms[i * ATOM_STRIDE..i * ATOM_STRIDE + 3].copy_from_slice(&p); }
    st.rebuild_slots();
    let mut d_max = 0.0f64;
    for a in &near { for b in &near {
        let r = ((a.2[0] - b.2[0]).powi(2) + (a.2[1] - b.2[1]).powi(2) + (a.2[2] - b.2[2]).powi(2)).sqrt();
        d_max = d_max.max(r);
    }}
    let r_cut = wasm_kernel::physics::R_CUT;
    let l = ((4.0 * d_max + 2.0 * r_cut) / r_cut).ceil() * r_cut;
    st.width_pm = st.width_pm.max(l);
    st.height_pm = st.height_pm.max(l);
    if st.depth_pm > 0.0 { st.depth_pm = st.depth_pm.max(l); }
}

/// Rotate about the centroid by the unit quaternion `q`, then translate by `t`.
fn rigid_motion(st: &mut State, q: [f64; 4], t: [f64; 3]) {
    let n = (q.iter().map(|v| v * v).sum::<f64>()).sqrt();
    let (w, x, y, z) = (q[0] / n, q[1] / n, q[2] / n, q[3] / n);
    let m = [
        [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - w * z), 2.0 * (x * z + w * y)],
        [2.0 * (x * y + w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - w * x)],
        [2.0 * (x * z - w * y), 2.0 * (y * z + w * x), 1.0 - 2.0 * (x * x + y * y)],
    ];
    let slots = st.slots.clone();
    let mut c = [0.0; 3];
    for &i in &slots { let p = pos(st, i); for k in 0..3 { c[k] += p[k]; } }
    for k in 0..3 { c[k] /= slots.len() as f64; }
    for &i in &slots {
        let p = pos(st, i);
        let r = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
        for a in 0..3 { st.atoms[i * ATOM_STRIDE + a] = c[a] + t[a] + m[a][0] * r[0] + m[a][1] * r[1] + m[a][2] * r[2]; }
    }
}

/// PE with charges (bit 0) and/or LJ ε (bit 1) zeroed after the motion.
fn pe(cfg: &str, motion: Motion, moved: bool, zero: u8) -> f64 {
    let mut st = State::new();
    st.cfg = find_config(cfg).unwrap();
    assert!(load_scene_by_id_seeded(&mut st, "peroxide_decomp", Some(526)));
    st.cfg = find_config(cfg).unwrap();
    st.k_iso = 0.0;
    match motion {
        Motion::Periodic => if moved {
            let t = [0.0, 0.8719529784341477 * st.height_pm, 0.0];
            rigid_motion(&mut st, [1.0, 0.0, 0.0, 0.0], t);
        },
        Motion::ClusterRotation => {
            isolate_cluster(&mut st, 164, 11);
            if moved { rigid_motion(&mut st, [0.0, 0.0, 0.0, 0.6437546701706118], [0.0, 0.0, 2583.271068755287]); }
        }
    }
    for &i in &st.slots.clone() {
        if zero & 1 != 0 { st.atoms[i * ATOM_STRIDE + 10] = 0.0; }
        if zero & 2 != 0 { st.atoms[i * ATOM_STRIDE + 11] = 0.0; }
    }
    refresh_obs(&mut st);
    st.obs[OBS_PE]
}

/// ΔPE of the motion: [total, Coulomb, LJ, every other term].
fn delta_terms(cfg: &str, m: Motion) -> [f64; 4] {
    let d = |z: u8| pe(cfg, m, true, z) - pe(cfg, m, false, z);
    let (all, no_q, no_lj, rest) = (d(0), d(1), d(2), d(3));
    [all, all - no_q, all - no_lj, rest]
}

fn small(dx: f64, e: f64) -> bool { dx.abs() <= REL_TOL * e.abs() }

#[test]
fn baseline_pe_change_is_coulomb_and_lj_only() {
    // Recorded on the pre-5.27 `baseline`, now preset `baseline-pre-b`.
    for (m, total) in [(Motion::Periodic, -0.15245392124870705), (Motion::ClusterRotation, -0.04148282672110781)] {
        let e0 = pe(PRE_FOLD, m, false, 0);
        let [all, coul, lj, rest] = delta_terms(PRE_FOLD, m);
        assert!((all - total).abs() < 1e-9, "recorded ΔPE {total}, got {all}");
        assert!(coul.abs() > 1e-3 && lj.abs() > 1e-3, "coulomb {coul} lj {lj}");
        assert!(small(rest, e0), "other terms changed by {rest}");
    }
}

#[test]
fn g17_excl_pe_invariant_on_recorded_inputs() {
    // `baseline` has the strict exclusion since the task 5.27 fold (G37 closed).
    for cfg in ["g17-excl", "baseline"] {
        for m in [Motion::Periodic, Motion::ClusterRotation] {
            let (e0, e1) = (pe(cfg, m, false, 0), pe(cfg, m, true, 0));
            assert!(small(e1 - e0, e0), "{cfg}: {e0} -> {e1}");
        }
    }
}
