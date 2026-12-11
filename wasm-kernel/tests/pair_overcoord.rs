//! Property 16: Overcoordination pushes compressed bonded pairs apart
//! (Req 10.6, G7, design decision D4).
//!
//! Two levels:
//!   1. The pure term `pair::overcoord_inner_force(r, r0, Δ, k)`: repulsive
//!      (> 0) for r < r0 and Δ > 0, growing with compression, 0 at r = r0 and
//!      at Δ = 0, and equal to −dE/dr of `overcoord_inner_energy`.
//!   2. The kernel: an O with three H inside r0_OH is overcoordinated
//!      (ΣBO_σ ≈ 3 > valence 2). Under the `overcoord-inner` preset the net
//!      force from `accumulate_forces` pushes every compressed O–H pair apart,
//!      (F_H − F_O)·(r_H − r_O) > 0. The force difference between
//!      `overcoord-inner` and `baseline` equals the sum of the explicit inner
//!      terms (with Δ_O + Δ_H from a brute-force ΣBO_σ), and in the symmetric
//!      trigonal case each pair is pushed apart more strongly than under
//!      `baseline`.
//!
//! Run: `cargo test --release --features cli --test pair_overcoord`
use proptest::prelude::*;
use wasm_kernel::physics::{
    accumulate_forces, bond_order_sigma, find_config, pair, pair_params, KernelConfig, State,
    ATOM_STRIDE, REAX_STRIDE,
};
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A};

const EL_H: usize = 0;
const EL_O: usize = 3;
const K: f64 = pair::K_OVER_IN;
/// Domain centre; z has no periodicity (depth 0).
const C: f64 = 1000.0;

type V3 = [f64; 3];

fn norm(v: V3) -> V3 {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    [v[0] / l, v[1] / l, v[2] / l]
}
fn dot(a: V3, b: V3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }

/// Rotate `v` by Euler angles (z, y, x).
fn rotate(v: V3, (a, b, c): (f64, f64, f64)) -> V3 {
    let (sa, ca) = a.sin_cos();
    let (sb, cb) = b.sin_cos();
    let (sc, cc) = c.sin_cos();
    let v = [ca * v[0] - sa * v[1], sa * v[0] + ca * v[1], v[2]];
    let v = [cb * v[0] + sb * v[2], v[1], -sb * v[0] + cb * v[2]];
    [v[0], cc * v[1] - sc * v[2], sc * v[1] + cc * v[2]]
}

/// O at the domain centre with H at `dirs[k]·rs[k]`. Slot 0 is O, slots 1..
/// are H. Charges are 0 so Coulomb does not enter.
fn build(dirs: &[V3], rs: &[f64], cfg: &'static KernelConfig) -> State {
    let mut atoms = vec![A { x: C, y: C, z: 0.0, mass: 15.999, charge: 0.0, el: EL_O }];
    for (d, &r) in dirs.iter().zip(rs) {
        atoms.push(A { x: C + d[0] * r, y: C + d[1] * r, z: d[2] * r, mass: 1.008, charge: 0.0, el: EL_H });
    }
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "overcoord_test", bath_temp: 0.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: 2.0 * C, height_pm: 2.0 * C, depth_pm: 0.0, pad_pm: 0.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = State::new();
    st.cfg = cfg;
    load_scene_def(&mut st, def);
    st.cfg = cfg;
    st
}

fn pos(st: &State, i: usize) -> V3 {
    let b = i * ATOM_STRIDE;
    [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
}

/// Forces on every active slot after one `accumulate_forces` pass. The pass
/// rebuilds the cell list itself.
fn forces(st: &mut State) -> Vec<V3> {
    for &i in &st.slots.clone() {
        for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; }
    }
    accumulate_forces(st);
    st.slots.iter().map(|&i| {
        let b = i * ATOM_STRIDE;
        [st.atoms[b + 6], st.atoms[b + 7], st.atoms[b + 8]]
    }).collect()
}

fn r0_oh(st: &State) -> f64 { pair_params(st, EL_O, EL_H).1 }

/// Δ per slot from a brute-force ΣBO_σ over all non-noble pairs.
fn deltas(st: &State) -> Vec<f64> {
    let n = st.slots.len();
    let mut sum = vec![0.0; n];
    for a in 0..n {
        for b in (a + 1)..n {
            let (i, j) = (st.slots[a], st.slots[b]);
            let (_, r0, _, noble, _, _, _) = pair_params(st, st.el_idx[i], st.el_idx[j]);
            if noble { continue; }
            let (pi, pj) = (pos(st, i), pos(st, j));
            let d = [pj[0] - pi[0], pj[1] - pi[1], pj[2] - pi[2]];
            let bo = bond_order_sigma(dot(d, d).sqrt(), r0);
            sum[a] += bo; sum[b] += bo;
        }
    }
    (0..n).map(|a| (sum[a] - st.reax[st.slots[a] * REAX_STRIDE]).max(0.0)).collect()
}

/// (F_j − F_i)·(r_j − r_i)/r for slots `a`, `b` (indices into `st.slots`).
fn pair_push(st: &State, f: &[V3], a: usize, b: usize) -> f64 {
    let (pi, pj) = (pos(st, st.slots[a]), pos(st, st.slots[b]));
    let u = norm([pj[0] - pi[0], pj[1] - pi[1], pj[2] - pi[2]]);
    let df = [f[b][0] - f[a][0], f[b][1] - f[a][1], f[b][2] - f[a][2]];
    dot(df, u)
}

/// Trigonal-planar unit vectors, each tilted by up to `tilt` rad, then
/// rotated as a whole. Pairwise angles stay ≥ 120° − 2·tilt.
fn dirs_strategy(max_tilt: f64) -> impl Strategy<Value = Vec<V3>> {
    let ang = -std::f64::consts::PI..std::f64::consts::PI;
    (
        prop::collection::vec((-max_tilt..=max_tilt, -max_tilt..=max_tilt), 3),
        (ang.clone(), ang.clone(), ang),
    ).prop_map(|(tilts, rot)| {
        (0..3).map(|k| {
            let phi = k as f64 * 2.0 * std::f64::consts::PI / 3.0 + tilts[k].0;
            let th = tilts[k].1;
            rotate([phi.cos() * th.cos(), phi.sin() * th.cos(), th.sin()], rot)
        }).collect()
    })
}

fn cfg(name: &str) -> &'static KernelConfig {
    find_config(name).unwrap_or_else(|| panic!("preset {name}"))
}

#[test]
fn trigonal_oh3_is_overcoordinated_and_pushed_apart() {
    let dirs: Vec<V3> = (0..3).map(|k| {
        let p = k as f64 * 2.0 * std::f64::consts::PI / 3.0;
        [p.cos(), p.sin(), 0.0]
    }).collect();
    let r = 0.8 * r0_oh(&build(&dirs, &[0.0; 3], cfg("baseline-pre-wf3")));
    let mut on = build(&dirs, &[r; 3], cfg("overcoord-inner"));
    let mut off = build(&dirs, &[r; 3], cfg("baseline-pre-wf3"));
    let d = deltas(&on);
    assert!(d[0] > 0.5, "O should be overcoordinated, Δ_O = {}", d[0]);
    let (fon, foff) = (forces(&mut on), forces(&mut off));
    for b in 1..4 {
        let (p_on, p_off) = (pair_push(&on, &fon, 0, b), pair_push(&off, &foff, 0, b));
        assert!(p_on > 0.0, "pair O-H{b} not pushed apart: {p_on}");
        assert!(p_on > p_off, "pair O-H{b}: overcoord-inner {p_on} ≤ baseline {p_off}");
    }
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 256, .. ProptestConfig::default() })]

    /// Pure term: sign, monotonicity, edges, and −dE/dr.
    /// **Validates: Requirements 10.6**
    #[test]
    fn inner_term_is_repulsive_monotone_and_conservative(
        r0 in 60.0f64..200.0,
        s1 in 0.05f64..0.95,
        s2 in 0.05f64..0.95,
        delta in 1e-3f64..3.0,
    ) {
        let (ra, rb) = (r0 * s1.min(s2), r0 * s1.max(s2));
        let fa = pair::overcoord_inner_force(ra, r0, delta, K);
        let fb = pair::overcoord_inner_force(rb, r0, delta, K);
        prop_assert!(fa > 0.0 && fb > 0.0, "not repulsive: f({ra})={fa}, f({rb})={fb}");
        prop_assert!(fa >= fb, "not monotone in compression: f({ra})={fa} < f({rb})={fb}");
        prop_assert_eq!(pair::overcoord_inner_force(r0, r0, delta, K), 0.0);
        prop_assert_eq!(pair::overcoord_inner_force(ra, r0, 0.0, K), 0.0);
        prop_assert_eq!(pair::overcoord_inner_force(r0 * (1.0 + s1), r0, delta, K), 0.0);
        let h = 1e-4;
        let e = |x: f64| pair::overcoord_inner_energy(x, r0, delta, K);
        let g = -(e(ra + h) - e(ra - h)) / (2.0 * h);
        prop_assert!((fa - g).abs() <= 1e-6 * fa.abs().max(1.0), "f={fa} vs -dE/dr={g}");
    }

    /// Kernel: under `overcoord-inner` every compressed O–H pair of an
    /// overcoordinated OH₃ is pushed apart, and the preset's force change is
    /// exactly the explicit inner term.
    /// **Validates: Requirements 10.6**
    #[test]
    fn overcoordinated_oh3_pairs_are_pushed_apart(
        dirs in dirs_strategy(0.25),
        ss in prop::collection::vec(0.6f64..0.98, 3),
    ) {
        let probe = build(&dirs, &[0.0; 3], cfg("baseline-pre-wf3"));
        let r0 = r0_oh(&probe);
        let rs: Vec<f64> = ss.iter().map(|s| s * r0).collect();
        let mut on = build(&dirs, &rs, cfg("overcoord-inner"));
        let mut off = build(&dirs, &rs, cfg("baseline-pre-wf3"));
        let d = deltas(&on);
        prop_assert!(d[0] > 0.0, "O not overcoordinated: Δ = {:?}", d);
        let (fon, foff) = (forces(&mut on), forces(&mut off));

        // Reference force change: Σ over compressed O–H pairs of the inner term.
        // Each pair's term is +f·u on H and −f·u on O with f > 0 (repulsive).
        let mut dref = vec![[0.0f64; 3]; 4];
        for b in 1..4 {
            let u = norm(dirs[b - 1]);
            let f = pair::overcoord_inner_force(rs[b - 1], r0, d[0] + d[b], K);
            prop_assert!(f > 0.0, "pair O-H{} inner term not repulsive: {}", b, f);
            for k in 0..3 { dref[b][k] += f * u[k]; dref[0][k] -= f * u[k]; }
        }
        let scale = fon.iter().chain(&foff).flat_map(|v| v.iter()).fold(1.0f64, |m, x| m.max(x.abs()));
        for a in 0..4 {
            for k in 0..3 {
                let got = fon[a][k] - foff[a][k];
                prop_assert!((got - dref[a][k]).abs() <= 1e-6 * scale,
                    "slot {} axis {}: ΔF {} vs reference {}", a, k, got, dref[a][k]);
            }
        }
    }

    /// Kernel, symmetric OH₃ (trigonal planar, common r, random orientation):
    /// the net force pushes every O–H pair apart, more strongly than under
    /// `baseline`. With unequal r the net pair projection can be negative
    /// (two strongly compressed H drive O toward a third, barely compressed
    /// H), so the net check is limited to the symmetric case.
    /// **Validates: Requirements 10.6**
    #[test]
    fn symmetric_oh3_net_force_pushes_pairs_apart(
        dirs in dirs_strategy(0.0),
        s in 0.6f64..0.98,
    ) {
        let r0 = r0_oh(&build(&dirs, &[0.0; 3], cfg("baseline-pre-wf3")));
        let rs = [s * r0; 3];
        let mut on = build(&dirs, &rs, cfg("overcoord-inner"));
        let mut off = build(&dirs, &rs, cfg("baseline-pre-wf3"));
        let (fon, foff) = (forces(&mut on), forces(&mut off));
        for b in 1..4 {
            let (p_on, p_off) = (pair_push(&on, &fon, 0, b), pair_push(&off, &foff, 0, b));
            prop_assert!(p_on > 0.0, "pair O-H{} at r={} not pushed apart: {}", b, rs[0], p_on);
            prop_assert!(p_on > p_off, "pair O-H{}: overcoord-inner {} ≤ baseline {}", b, p_on, p_off);
        }
    }
}
