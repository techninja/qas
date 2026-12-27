//! Property 28: Plane_Alignment preserves molecular geometry (Req 15.3).
//!
//! One Plane_Alignment step is a rigid rotation of each bonded cluster about
//! its centre of mass, with velocities rotated about the COM velocity. So
//! every intra-cluster distance and angle, the COM, the total momentum, and
//! the kinetic energy must be unchanged up to rounding. Requirement 15.3 asks
//! for bond lengths and bond angles to change by less than 1e-6 relative.
//!
//! Two levels are tested:
//! 1. the pure `align_cluster` on random clusters (3–20 atoms, random masses,
//!    positions, velocities, alignment rate, and angle cap), and
//! 2. the kernel pass `apply_alignment` on real scenes with `st.align = true`,
//!    after translating the scene (periodically) so that a chosen cluster
//!    straddles the box corner. Distances are compared by minimum image.
//!
//! Run: `cargo test --release --features cli --test align_geometry`
use proptest::prelude::*;
use wasm_kernel::physics::align::{align_cluster, K_ALIGN_DEFAULT, MIN_CLUSTER, THETA_MAX};
use wasm_kernel::physics::{apply_alignment, compute_bond_list, mic, step_frame_inner, State, ATOM_STRIDE, BOND_STRIDE};
use wasm_kernel::scenes::load_scene_by_id_seeded;

type V = [f64; 3];

/// Relative tolerance on bond lengths and bond angles (Req 15.3).
const GEOM_REL: f64 = 1e-6;

fn sub(a: V, b: V) -> V { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn dot(a: V, b: V) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn cross(a: V, b: V) -> V { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn norm(a: V) -> f64 { dot(a, a).sqrt() }
/// Angle between two vectors, well conditioned near 0 and π.
fn angle(a: V, b: V) -> f64 { norm(cross(a, b)).atan2(dot(a, b)) }

fn com(xs: &[V], m: &[f64]) -> V {
    let mt: f64 = m.iter().sum();
    let mut c = [0.0; 3];
    for (x, &mi) in xs.iter().zip(m) { for k in 0..3 { c[k] += mi * x[k]; } }
    [c[0] / mt, c[1] / mt, c[2] / mt]
}
fn momentum(vs: &[V], m: &[f64]) -> V {
    let mut p = [0.0; 3];
    for (v, &mi) in vs.iter().zip(m) { for k in 0..3 { p[k] += mi * v[k]; } }
    p
}
fn ke(vs: &[V], m: &[f64]) -> f64 { vs.iter().zip(m).map(|(v, &mi)| 0.5 * mi * dot(*v, *v)).sum() }

/// Check that `after` is a rigid motion of `before`: all pairwise distances
/// and all angles at every vertex (arms ≥ `min_arm`) are unchanged.
fn assert_rigid(before: &[V], after: &[V], min_arm: f64, ctx: &str) -> Result<(), TestCaseError> {
    let n = before.len();
    for i in 0..n {
        for j in i + 1..n {
            let (d0, d1) = (norm(sub(before[j], before[i])), norm(sub(after[j], after[i])));
            prop_assert!((d1 - d0).abs() <= GEOM_REL * d0.max(1e-3),
                "{ctx}: distance {i}-{j} {d0} -> {d1}");
        }
    }
    for j in 0..n {
        for i in 0..n {
            for k in i + 1..n {
                if i == j || k == j { continue; }
                let (a0, b0) = (sub(before[i], before[j]), sub(before[k], before[j]));
                if norm(a0) < min_arm || norm(b0) < min_arm { continue; }
                let (a1, b1) = (sub(after[i], after[j]), sub(after[k], after[j]));
                let (t0, t1) = (angle(a0, b0), angle(a1, b1));
                prop_assert!((t1 - t0).abs() <= GEOM_REL * t0.max(1e-3),
                    "{ctx}: angle {i}-{j}-{k} {t0} -> {t1}");
            }
        }
    }
    Ok(())
}

// ── Level 1: pure align_cluster ──────────────────────────────────────────────

fn cluster() -> impl Strategy<Value = (Vec<V>, Vec<V>, Vec<f64>)> {
    (3usize..=20).prop_flat_map(|n| {
        let p = prop::array::uniform3(-300.0f64..300.0);
        let v = prop::array::uniform3(-2.0f64..2.0);
        (prop::array::uniform3(-5000.0f64..5000.0),
         prop::collection::vec(p, n), prop::collection::vec(v, n),
         prop::collection::vec(1.0f64..240.0, n),
         // Squash one axis sometimes, so near-planar clusters (η ≈ 1) appear.
         prop::array::uniform3(0.0f64..1.0))
            .prop_map(|(off, p, v, m, sq)| {
                let p = p.into_iter().map(|x| [off[0] + x[0] * sq[0].max(0.02),
                                                off[1] + x[1] * sq[1].max(0.02),
                                                off[2] + x[2] * sq[2].max(0.02)]).collect();
                (p, v, m)
            })
    })
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    /// Property 28 (pure): `align_cluster` is a rigid rotation about the COM.
    /// **Validates: Requirements 15.3**
    #[test]
    fn align_cluster_preserves_geometry(
        (p0, v0, m) in cluster(),
        k_align in prop_oneof![Just(K_ALIGN_DEFAULT), 0.0f64..50.0],
        theta_max in prop_oneof![Just(THETA_MAX), 0.0f64..1.0],
    ) {
        let (mut p, mut v) = (p0.clone(), v0.clone());
        let step = align_cluster(&mut p, &mut v, &m, k_align, theta_max);
        prop_assert!(step.is_some(), "cluster of {} atoms not aligned", p0.len());
        let step = step.unwrap();
        prop_assert!(step.theta >= 0.0 && step.theta <= theta_max + 1e-15, "theta {}", step.theta);

        assert_rigid(&p0, &p, 1.0, "align_cluster")?;

        // COM unchanged.
        let (c0, c1) = (com(&p0, &m), com(&p, &m));
        for k in 0..3 { prop_assert!((c1[k] - c0[k]).abs() <= 1e-9 * (1.0 + c0[k].abs()), "COM {c0:?} -> {c1:?}"); }
        // Total momentum and KE unchanged.
        let (q0, q1) = (momentum(&v0, &m), momentum(&v, &m));
        let qs: f64 = m.iter().zip(&v0).map(|(mi, v)| mi * norm(*v)).sum();
        for k in 0..3 { prop_assert!((q1[k] - q0[k]).abs() <= 1e-12 * qs.max(1e-12), "momentum {q0:?} -> {q1:?}"); }
        let (e0, e1) = (ke(&v0, &m), ke(&v, &m));
        prop_assert!((e1 - e0).abs() <= 1e-12 * e0.max(1e-12), "KE {e0} -> {e1}");
        // Relative velocities are a rotation too: their pairwise norms are kept.
        for i in 0..v.len() { for j in i + 1..v.len() {
            let (a, b) = (norm(sub(v0[j], v0[i])), norm(sub(v[j], v[i])));
            prop_assert!((a - b).abs() <= 1e-9 * a.max(1e-6), "relative velocity {i}-{j} {a} -> {b}");
        }}
    }

    /// Clusters below `MIN_CLUSTER` atoms are left untouched.
    #[test]
    fn small_clusters_untouched(n in 0usize..MIN_CLUSTER,
                                p in prop::collection::vec(prop::array::uniform3(-300.0f64..300.0), 2),
                                v in prop::collection::vec(prop::array::uniform3(-2.0f64..2.0), 2)) {
        let (mut p1, mut v1) = (p[..n.min(2)].to_vec(), v[..n.min(2)].to_vec());
        let m = vec![12.0; p1.len()];
        prop_assert!(align_cluster(&mut p1, &mut v1, &m, 10.0, 0.5).is_none());
        prop_assert_eq!(&p1[..], &p[..n.min(2)]);
        prop_assert_eq!(&v1[..], &v[..n.min(2)]);
    }
}

// ── Level 2: kernel apply_alignment on real scenes ───────────────────────────

const SCENES: &[&str] = &[
    "water_sphere", "water_cluster", "hf_water", "nacl_water", "isotope_ch4",
    "methane_burn", "neutralization", "sodium_water", "peroxide_decomp",
];

fn pos(st: &State, i: usize) -> V { let b = i * ATOM_STRIDE; [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]] }
fn vel(st: &State, i: usize) -> V { let b = i * ATOM_STRIDE; [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]] }
fn mass(st: &State, i: usize) -> f64 { st.atoms[i * ATOM_STRIDE + 9] }
fn mic_v(st: &State, d: V) -> V {
    let (x, y, z) = mic(d[0], d[1], d[2], st.width_pm, st.height_pm, st.depth_pm);
    [x, y, z]
}

/// Reported bonds as slot pairs.
fn bonds(st: &State) -> Vec<(usize, usize)> {
    (0..st.n_bonds)
        .filter(|&b| st.bonds[b * BOND_STRIDE + 6] >= 0.5)
        .map(|b| (st.bonds[b * BOND_STRIDE] as usize, st.bonds[b * BOND_STRIDE + 1] as usize))
        .collect()
}

/// Connected components of the reported-bond graph (independent of the kernel's union-find).
fn clusters(st: &State, bl: &[(usize, usize)]) -> Vec<Vec<usize>> {
    let mut lab: Vec<usize> = (0..st.active.len()).collect();
    fn find(l: &mut [usize], mut x: usize) -> usize { while l[x] != x { l[x] = l[l[x]]; x = l[x]; } x }
    for &(i, j) in bl {
        if !st.active[i] || !st.active[j] { continue; }
        let (a, b) = (find(&mut lab, i), find(&mut lab, j));
        if a != b { lab[a.max(b)] = a.min(b); }
    }
    let mut out: Vec<(usize, Vec<usize>)> = Vec::new();
    for &i in &st.slots {
        let r = find(&mut lab, i);
        match out.iter_mut().find(|(k, _)| *k == r) { Some((_, v)) => v.push(i), None => out.push((r, vec![i])) }
    }
    out.into_iter().map(|(_, v)| v).collect()
}

/// Unwrapped cluster positions: breadth-first from the first member, taking
/// each reported bond by minimum image. A cluster can extend past half the
/// box from its first member (e.g. along a thin z axis), so a
/// root-relative minimum image would fold far members back.
fn unwrapped(st: &State, mem: &[usize], bl: &[(usize, usize)]) -> Vec<V> {
    let mut out: Vec<Option<V>> = vec![None; mem.len()];
    let idx = |s: usize| mem.iter().position(|&m| m == s);
    out[0] = Some(pos(st, mem[0]));
    let mut queue = vec![0usize];
    while let Some(k) = queue.pop() {
        let (s, p) = (mem[k], out[k].unwrap());
        for &(i, j) in bl {
            let t = if i == s { j } else if j == s { i } else { continue };
            let Some(kt) = idx(t) else { continue };
            if out[kt].is_some() { continue; }
            let e = mic_v(st, sub(pos(st, t), pos(st, s)));
            out[kt] = Some([p[0] + e[0], p[1] + e[1], p[2] + e[2]]);
            queue.push(kt);
        }
    }
    out.into_iter().map(|p| p.expect("cluster member not reachable by bonds")).collect()
}

/// Translate every atom by `t` and wrap into the box the same way `apply_boundary` does.
fn translate_wrapped(st: &mut State, t: V) {
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    for i in st.slots.clone() {
        let b = i * ATOM_STRIDE;
        st.atoms[b] = (st.atoms[b] + t[0]).rem_euclid(w);
        st.atoms[b + 1] = (st.atoms[b + 1] + t[1]).rem_euclid(h);
        st.atoms[b + 2] = if d > 0.0 { (st.atoms[b + 2] + t[2] + d * 0.5).rem_euclid(d) - d * 0.5 } else { st.atoms[b + 2] + t[2] };
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]

    /// Property 28 (kernel): `apply_alignment` keeps every bond length, bond
    /// angle, and intra-cluster distance (minimum image), the cluster COM,
    /// the total momentum, and the KE, for clusters straddling the box edges.
    /// **Validates: Requirements 15.3**
    #[test]
    fn apply_alignment_preserves_geometry(
        scene in prop::sample::select(SCENES),
        seed in any::<u64>(),
        pick in any::<usize>(),
        delta in prop::array::uniform3(-40.0f64..40.0),
        frames in 20usize..60,
    ) {
        let mut st = State::new();
        prop_assert!(load_scene_by_id_seeded(&mut st, scene, Some(seed)), "scene {}", scene);
        // Bond reporting has hysteresis: run some frames (alignment off) so
        // the reported-bond graph forms.
        // Some scenes only hold a ≥ 3-atom cluster for part of the run, so
        // keep stepping (up to 60 more frames) until one is reported.
        for _ in 0..frames { step_frame_inner(&mut st); }
        let mut big: Vec<Vec<usize>> = Vec::new();
        for _ in 0..60 {
            compute_bond_list(&mut st);
            big = clusters(&st, &bonds(&st)).into_iter().filter(|c| c.len() >= MIN_CLUSTER).collect();
            if !big.is_empty() { break; }
            step_frame_inner(&mut st);
        }
        prop_assume!(!big.is_empty(), "no cluster of 3 or more atoms");
        st.align = true;

        // Move the chosen cluster's first atom onto the box corner (x = 0,
        // y = 0, z = ±d/2) plus a small offset, so the cluster straddles all
        // periodic boundaries.
        let root = pos(&st, big[pick % big.len()][0]);
        let zc = if st.depth_pm > 0.0 { st.depth_pm * 0.5 } else { 0.0 };
        translate_wrapped(&mut st, [delta[0] - root[0], delta[1] - root[1], zc + delta[2] - root[2]]);
        compute_bond_list(&mut st);
        let bl = bonds(&st);
        let cl = clusters(&st, &bl);

        let before: Vec<(Vec<V>, Vec<V>, Vec<f64>)> = cl.iter()
            .map(|c| (unwrapped(&st, c, &bl), c.iter().map(|&s| vel(&st, s)).collect(), c.iter().map(|&s| mass(&st, s)).collect()))
            .collect();
        let all_v0: Vec<V> = st.slots.iter().map(|&s| vel(&st, s)).collect();
        let all_m: Vec<f64> = st.slots.iter().map(|&s| mass(&st, s)).collect();
        let atoms0 = st.atoms.clone();

        apply_alignment(&mut st);

        let mut rotated = 0usize;
        for (c, (p0, v0, m)) in cl.iter().zip(&before) {
            if c.len() < MIN_CLUSTER {
                for &s in c {
                    let b = s * ATOM_STRIDE;
                    prop_assert_eq!(&st.atoms[b..b + 6], &atoms0[b..b + 6], "{}: small cluster atom {} moved", scene, s);
                }
                continue;
            }
            // Positions are written back unwrapped; compare by minimum image.
            let p1 = unwrapped(&st, c, &bl);
            if p1 != *p0 { rotated += 1; }
            assert_rigid(p0, &p1, 1.0, scene)?;
            // Bond lengths by minimum image on the raw stored coordinates.
            for &(i, j) in &bl {
                if !c.contains(&i) { continue; }
                let l0 = norm(mic_v(&st, sub([atoms0[j * ATOM_STRIDE], atoms0[j * ATOM_STRIDE + 1], atoms0[j * ATOM_STRIDE + 2]],
                                             [atoms0[i * ATOM_STRIDE], atoms0[i * ATOM_STRIDE + 1], atoms0[i * ATOM_STRIDE + 2]])));
                let l1 = norm(mic_v(&st, sub(pos(&st, j), pos(&st, i))));
                prop_assert!((l1 - l0).abs() <= GEOM_REL * l0, "{}: bond {}-{} {} -> {}", scene, i, j, l0, l1);
            }
            // COM unchanged modulo the box.
            let dc = mic_v(&st, sub(com(&p1, m), com(p0, m)));
            prop_assert!(norm(dc) <= 1e-8, "{}: cluster COM moved by {:?}", scene, dc);
            // Cluster momentum and KE unchanged.
            let v1: Vec<V> = c.iter().map(|&s| vel(&st, s)).collect();
            let (q0, q1) = (momentum(v0, m), momentum(&v1, m));
            let qs: f64 = m.iter().zip(v0).map(|(mi, v)| mi * norm(*v)).sum();
            for k in 0..3 { prop_assert!((q1[k] - q0[k]).abs() <= 1e-12 * qs.max(1e-12), "{}: momentum {:?} -> {:?}", scene, q0, q1); }
            prop_assert!((ke(&v1, m) - ke(v0, m)).abs() <= 1e-12 * ke(v0, m).max(1e-12), "{}: cluster KE changed", scene);
        }
        prop_assert!(rotated > 0, "{}: no cluster was rotated", scene);

        // Whole-system momentum and KE.
        let all_v1: Vec<V> = st.slots.iter().map(|&s| vel(&st, s)).collect();
        let (q0, q1) = (momentum(&all_v0, &all_m), momentum(&all_v1, &all_m));
        let qs: f64 = all_m.iter().zip(&all_v0).map(|(mi, v)| mi * norm(*v)).sum();
        for k in 0..3 { prop_assert!((q1[k] - q0[k]).abs() <= 1e-12 * qs, "{}: total momentum {:?} -> {:?}", scene, q0, q1); }
        let (e0, e1) = (ke(&all_v0, &all_m), ke(&all_v1, &all_m));
        prop_assert!((e1 - e0).abs() <= 1e-12 * e0, "{}: total KE {} -> {}", scene, e0, e1);
    }
}
