// QAS physics — Plane_Alignment (Req 15, G6, design D5).
//
// A display aid: each bonded cluster of ≥ 3 atoms is rotated rigidly about
// its centre of mass so that its principal-plane normal turns toward +z.
// Positions and velocities (relative to the cluster's COM velocity) are
// rotated together, so bond lengths, bond angles, kinetic energy, and total
// momentum are unchanged up to rounding.
//
// Clusters are the connected components of the reported-bond graph, found
// with the preallocated union-find in `st.scratch`. Nothing here allocates.
//
// The math is split into pure functions (`mass_moments`, `jacobi_eigen`,
// `plane_normal`, `planarity`, `torque_magnitude`, `align_angle`, `rotate`,
// `align_cluster`) so it can be property-tested without a `State`.
use super::types::*;

/// Default alignment rate k_align (fs⁻¹). θ per frame is k_align·η·|n × ẑ|·DT.
pub const K_ALIGN_DEFAULT: f64 = 0.1;
/// Largest rotation applied to one cluster in one frame (rad).
pub const THETA_MAX: f64 = 0.05;
/// Smallest cluster that is aligned.
pub const MIN_CLUSTER: usize = 3;

pub type Vec3 = [f64; 3];
pub type Mat3 = [[f64; 3]; 3];

#[inline] fn dot(a: Vec3, b: Vec3) -> f64 { a[0]*b[0] + a[1]*b[1] + a[2]*b[2] }
#[inline] fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]]
}
#[inline] fn norm(a: Vec3) -> f64 { libm::sqrt(dot(a, a)) }

/// Centre of mass and mass-weighted covariance C = Σ m (x − c)(x − c)ᵀ / M of
/// `(position, mass)` items. Two passes over a cloneable iterator, so the
/// covariance is taken about the COM directly. `None` if the total mass ≤ 0.
pub fn mass_moments<I>(items: I) -> Option<(Vec3, Mat3)>
where I: IntoIterator<Item = (Vec3, f64)>, I::IntoIter: Clone {
    let it = items.into_iter();
    let (mut mt, mut c) = (0.0, [0.0; 3]);
    for (x, m) in it.clone() {
        mt += m;
        for k in 0..3 { c[k] += m * x[k]; }
    }
    if !(mt > 0.0) { return None; }
    for k in 0..3 { c[k] /= mt; }
    let mut cov = [[0.0; 3]; 3];
    for (x, m) in it {
        let d = [x[0] - c[0], x[1] - c[1], x[2] - c[2]];
        for a in 0..3 { for b in a..3 { cov[a][b] += m * d[a] * d[b]; } }
    }
    for a in 0..3 {
        for b in a..3 { cov[a][b] /= mt; cov[b][a] = cov[a][b]; }
    }
    Some((c, cov))
}

/// Eigen-decomposition of a symmetric 3×3 matrix by cyclic Jacobi with a
/// fixed 8 sweeps. Returns eigenvalues sorted λ₁ ≥ λ₂ ≥ λ₃ and the matching
/// unit eigenvectors `vecs[k]`.
pub fn jacobi_eigen(m: Mat3) -> (Vec3, [Vec3; 3]) {
    let mut a = m;
    // Symmetrise against rounding in the input.
    for p in 0..3 { for q in p + 1..3 { let s = 0.5 * (a[p][q] + a[q][p]); a[p][q] = s; a[q][p] = s; } }
    let mut v = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]; // columns are eigenvectors
    for _ in 0..8 {
        for &(p, q) in &[(0usize, 1usize), (0, 2), (1, 2)] {
            let apq = a[p][q];
            if apq == 0.0 { continue; }
            let th = (a[q][q] - a[p][p]) / (2.0 * apq);
            let t = th.signum() / (th.abs() + libm::sqrt(th * th + 1.0));
            let c = 1.0 / libm::sqrt(t * t + 1.0);
            let s = t * c;
            for k in 0..3 {
                let (akp, akq) = (a[k][p], a[k][q]);
                a[k][p] = c * akp - s * akq;
                a[k][q] = s * akp + c * akq;
            }
            for k in 0..3 {
                let (apk, aqk) = (a[p][k], a[q][k]);
                a[p][k] = c * apk - s * aqk;
                a[q][k] = s * apk + c * aqk;
            }
            for k in 0..3 {
                let (vkp, vkq) = (v[k][p], v[k][q]);
                v[k][p] = c * vkp - s * vkq;
                v[k][q] = s * vkp + c * vkq;
            }
        }
    }
    let mut idx = [0usize, 1, 2];
    // Descending by eigenvalue; ties keep index order (deterministic).
    for i in 1..3 {
        let mut j = i;
        while j > 0 && a[idx[j]][idx[j]] > a[idx[j - 1]][idx[j - 1]] { idx.swap(j, j - 1); j -= 1; }
    }
    let vals = [a[idx[0]][idx[0]], a[idx[1]][idx[1]], a[idx[2]][idx[2]]];
    let col = |k: usize| { let u = [v[0][k], v[1][k], v[2][k]]; let n = norm(u); [u[0]/n, u[1]/n, u[2]/n] };
    (vals, [col(idx[0]), col(idx[1]), col(idx[2])])
}

/// Planarity factor η = 1 − 2λ_min/(λ₁ + λ₂), clamped to [0, 1]. η = 1 for a
/// planar (or linear) cluster, η = 0 for an isotropic one. 0 when λ₁ + λ₂ ≤ 0.
pub fn planarity(vals: Vec3) -> f64 {
    let s = vals[0] + vals[1];
    if !(s > 0.0) { return 0.0; }
    (1.0 - 2.0 * vals[2].max(0.0) / s).clamp(0.0, 1.0)
}

/// Principal-plane normal (the λ_min eigenvector, sign chosen so n_z ≥ 0) and
/// the planarity η of a covariance matrix.
pub fn plane_normal(cov: Mat3) -> (Vec3, f64) {
    let (vals, vecs) = jacobi_eigen(cov);
    let mut n = vecs[2];
    if n[2] < 0.0 { n = [-n[0], -n[1], -n[2]]; }
    (n, planarity(vals))
}

/// Torque magnitude τ = k_align·η·|n × ẑ| (design D5, Req 15.4).
pub fn torque_magnitude(n: Vec3, eta: f64, k_align: f64) -> f64 {
    k_align * eta * norm(cross(n, [0.0, 0.0, 1.0]))
}

/// Rotation axis (unit n × ẑ) and angle θ = min(k_align·η·|n × ẑ|·DT, θ_max).
/// θ = 0 and axis = ẑ when n is parallel to z.
pub fn align_angle(n: Vec3, eta: f64, k_align: f64, theta_max: f64) -> (Vec3, f64) {
    let ax = cross(n, [0.0, 0.0, 1.0]);
    let s = norm(ax);
    if !(s > 1e-12) { return ([0.0, 0.0, 1.0], 0.0); }
    let theta = (k_align * eta * s * DT).min(theta_max).max(0.0);
    ([ax[0]/s, ax[1]/s, ax[2]/s], theta)
}

/// Rodrigues rotation of `v` about unit axis `k` by the angle with cosine `c`
/// and sine `s`.
#[inline]
pub fn rotate(v: Vec3, k: Vec3, c: f64, s: f64) -> Vec3 {
    let kxv = cross(k, v);
    let kd = dot(k, v) * (1.0 - c);
    [v[0]*c + kxv[0]*s + k[0]*kd, v[1]*c + kxv[1]*s + k[1]*kd, v[2]*c + kxv[2]*s + k[2]*kd]
}

/// Result of one alignment step on one cluster.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AlignStep {
    /// Normal before the step (n_z ≥ 0).
    pub normal: Vec3,
    pub eta: f64,
    /// Applied angle (rad).
    pub theta: f64,
    pub axis: Vec3,
}

/// One Plane_Alignment step on an isolated cluster given in unwrapped
/// coordinates. Rotates `pos` about the centre of mass and `vel` about the
/// COM velocity. Clusters with fewer than `MIN_CLUSTER` atoms, or mismatched
/// slice lengths, are left unchanged (`None`).
pub fn align_cluster(pos: &mut [Vec3], vel: &mut [Vec3], mass: &[f64],
                     k_align: f64, theta_max: f64) -> Option<AlignStep> {
    let n = pos.len();
    if n < MIN_CLUSTER || vel.len() != n || mass.len() != n { return None; }
    let (com, cov) = mass_moments(pos.iter().copied().zip(mass.iter().copied()))?;
    let (vcom, _) = mass_moments(vel.iter().copied().zip(mass.iter().copied()))?;
    let (normal, eta) = plane_normal(cov);
    let (axis, theta) = align_angle(normal, eta, k_align, theta_max);
    if theta > 0.0 {
        let (c, s) = (libm::cos(theta), libm::sin(theta));
        for x in pos.iter_mut() {
            let r = rotate([x[0]-com[0], x[1]-com[1], x[2]-com[2]], axis, c, s);
            *x = [com[0]+r[0], com[1]+r[1], com[2]+r[2]];
        }
        for v in vel.iter_mut() {
            let r = rotate([v[0]-vcom[0], v[1]-vcom[1], v[2]-vcom[2]], axis, c, s);
            *v = [vcom[0]+r[0], vcom[1]+r[1], vcom[2]+r[2]];
        }
    }
    Some(AlignStep { normal, eta, theta, axis })
}

// ── Kernel pass ───────────────────────────────────────────────────────────────

fn uf_find(parent: &mut [u16], mut x: usize) -> usize {
    while parent[x] as usize != x {
        let p = parent[x] as usize;
        parent[x] = parent[p]; // path halving
        x = parent[x] as usize;
    }
    x
}

fn uf_union(parent: &mut [u16], rank: &mut [u8], a: usize, b: usize) {
    let (ra, rb) = (uf_find(parent, a), uf_find(parent, b));
    if ra == rb { return; }
    // Union by rank; ties attach the larger slot under the smaller (deterministic).
    let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
    if rank[lo] >= rank[hi] {
        parent[hi] = lo as u16;
        if rank[lo] == rank[hi] { rank[lo] = rank[lo].saturating_add(1); }
    } else {
        parent[lo] = hi as u16;
    }
}

/// Group active slots into clusters of the reported-bond graph. Afterwards
/// cluster `c` is `scratch.cluster_atoms[cluster_start[c]..cluster_start[c+1]]`,
/// with slots in ascending order. Returns the number of clusters.
pub fn build_clusters(st: &mut State) -> usize {
    let sc = &mut st.scratch;
    for &i in &st.slots { sc.uf_parent[i] = i as u16; sc.uf_rank[i] = 0; }
    for b in 0..st.n_bonds {
        let base = b * BOND_STRIDE;
        if st.bonds[base + 6] < 0.5 { continue; }
        let i = st.bonds[base] as usize;
        let j = st.bonds[base + 1] as usize;
        if i >= MAX_ATOMS || j >= MAX_ATOMS || !st.active[i] || !st.active[j] { continue; }
        uf_union(&mut sc.uf_parent, &mut sc.uf_rank, i, j);
    }
    // Cluster ids in order of each root's first appearance in slot order.
    let mut nc = 0usize;
    for &i in &st.slots {
        let r = uf_find(&mut sc.uf_parent, i);
        if r == i { sc.cluster_of[i] = nc as u16; nc += 1; }
    }
    for &i in &st.slots {
        let r = uf_find(&mut sc.uf_parent, i);
        sc.cluster_of[i] = sc.cluster_of[r];
    }
    // Counting sort into cluster_atoms (both within preallocated capacity).
    sc.cluster_start.clear();
    sc.cluster_start.resize(nc + 1, 0);
    for &i in &st.slots { sc.cluster_start[sc.cluster_of[i] as usize + 1] += 1; }
    for c in 0..nc { sc.cluster_start[c + 1] += sc.cluster_start[c]; }
    // uf_parent is no longer needed: reuse it as the per-cluster write cursor.
    for c in 0..nc { sc.uf_parent[c] = sc.cluster_start[c]; }
    sc.cluster_atoms.clear();
    sc.cluster_atoms.resize(st.slots.len(), 0);
    for &i in &st.slots {
        let c = sc.cluster_of[i] as usize;
        let k = sc.uf_parent[c] as usize;
        sc.cluster_atoms[k] = i as u16;
        sc.uf_parent[c] += 1;
    }
    nc
}

#[inline]
fn vel_of(atoms: &[f64], s: u16) -> Vec3 {
    let b = s as usize * ATOM_STRIDE;
    [atoms[b+3], atoms[b+4], atoms[b+5]]
}

/// Unwrap every cluster member along its bonds into `scratch.unwrap_pos`,
/// relative to the cluster's first slot. Each bond is taken by minimum image,
/// so a cluster that extends past half the box from its first slot (a long
/// chain, or a thin box axis) stays connected. Each result is
/// `(x − x_root) − L·n` with an integer image count `n` per axis, which is
/// bit-identical to the root-relative minimum image whenever the two agree.
fn unwrap_clusters(st: &mut State, nc: usize) {
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    let sc = &mut st.scratch;
    for &i in &st.slots { sc.unwrap_set[i] = false; }
    for c in 0..nc {
        let (a0, a1) = (sc.cluster_start[c] as usize, sc.cluster_start[c + 1] as usize);
        if a1 - a0 < MIN_CLUSTER { continue; }
        let r = sc.cluster_atoms[a0] as usize;
        sc.unwrap_pos[r] = [0.0; 3];
        sc.unwrap_set[r] = true;
    }
    let atoms = &st.atoms;
    let p = |s: usize| { let b = s * ATOM_STRIDE; [atoms[b], atoms[b + 1], atoms[b + 2]] };
    // Sweep the bond list until no member is newly placed; the number of
    // sweeps is bounded by the cluster's bond-graph diameter.
    loop {
        let mut changed = false;
        for b in 0..st.n_bonds {
            let base = b * BOND_STRIDE;
            if st.bonds[base + 6] < 0.5 { continue; }
            let (i, j) = (st.bonds[base] as usize, st.bonds[base + 1] as usize);
            if i >= MAX_ATOMS || j >= MAX_ATOMS || !st.active[i] || !st.active[j] { continue; }
            let (from, to) = match (sc.unwrap_set[i], sc.unwrap_set[j]) {
                (true, false) => (i, j),
                (false, true) => (j, i),
                _ => continue,
            };
            let root = sc.cluster_atoms[sc.cluster_start[sc.cluster_of[to] as usize] as usize] as usize;
            let (xt, xf, xr) = (p(to), p(from), p(root));
            let (ex, ey, ez) = mic(xt[0] - xf[0], xt[1] - xf[1], xt[2] - xf[2], w, h, d);
            let u = sc.unwrap_pos[from];
            let cand = [u[0] + ex, u[1] + ey, u[2] + ez];
            let dr = [xt[0] - xr[0], xt[1] - xr[1], xt[2] - xr[2]];
            let img = |dk: f64, ck: f64, l: f64| if l > 0.0 { dk - l * ((dk - ck) / l).round() } else { dk };
            sc.unwrap_pos[to] = [img(dr[0], cand[0], w), img(dr[1], cand[1], h), img(dr[2], cand[2], d)];
            sc.unwrap_set[to] = true;
            changed = true;
        }
        if !changed { break; }
    }
}

/// Apply Plane_Alignment to every cluster of ≥ 3 atoms (Req 15.1, 15.2).
/// Positions are unwrapped along the bond tree relative to the cluster's
/// first slot (`unwrap_clusters`), rotated, and written back unwrapped;
/// `apply_boundary` re-wraps them. Clusters containing the dragged atom are
/// skipped.
pub fn apply_alignment(st: &mut State) {
    if st.n_atoms < MIN_CLUSTER { return; }
    let nc = build_clusters(st);
    unwrap_clusters(st, nc);
    let k_align = st.cfg.k_align;
    for c in 0..nc {
        let (a0, a1) = (st.scratch.cluster_start[c] as usize, st.scratch.cluster_start[c + 1] as usize);
        if a1 - a0 < MIN_CLUSTER { continue; }
        let members = &st.scratch.cluster_atoms[a0..a1];
        if let Some(ds) = st.drag_slot {
            if members.iter().any(|&s| s as usize == ds) { continue; }
        }
        let atoms = &st.atoms;
        let root = members[0] as usize * ATOM_STRIDE;
        let rp = [atoms[root], atoms[root + 1], atoms[root + 2]];
        let mass = |s: u16| atoms[s as usize * ATOM_STRIDE + 9];
        let up = &st.scratch.unwrap_pos;
        let Some((com, cov)) = mass_moments(members.iter().map(|&s| (up[s as usize], mass(s)))) else { continue };
        let Some((vcom, _)) = mass_moments(members.iter().map(|&s| (vel_of(atoms, s), mass(s)))) else { continue };
        let (n, eta) = plane_normal(cov);
        let (axis, theta) = align_angle(n, eta, k_align, THETA_MAX);
        if !(theta > 0.0) { continue; }
        let (cs, sn) = (libm::cos(theta), libm::sin(theta));
        for k in a0..a1 {
            let s = st.scratch.cluster_atoms[k];
            let x = st.scratch.unwrap_pos[s as usize];
            let v = vel_of(&st.atoms, s);
            let r = rotate([x[0]-com[0], x[1]-com[1], x[2]-com[2]], axis, cs, sn);
            let u = rotate([v[0]-vcom[0], v[1]-vcom[1], v[2]-vcom[2]], axis, cs, sn);
            let b = s as usize * ATOM_STRIDE;
            st.atoms[b    ] = rp[0] + com[0] + r[0];
            st.atoms[b + 1] = rp[1] + com[1] + r[1];
            st.atoms[b + 2] = rp[2] + com[2] + r[2];
            st.atoms[b + 3] = vcom[0] + u[0];
            st.atoms[b + 4] = vcom[1] + u[1];
            st.atoms[b + 5] = vcom[2] + u[2];
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn water() -> (Vec<Vec3>, Vec<f64>) {
        // H–O–H, 96 pm, 104.5°, lying in the x–z plane (normal along y).
        let a = 104.5f64.to_radians() / 2.0;
        (vec![[0.0, 0.0, 0.0], [96.0 * a.sin(), 0.0, 96.0 * a.cos()], [-96.0 * a.sin(), 0.0, 96.0 * a.cos()]],
         vec![15.999, 1.008, 1.008])
    }

    #[test]
    fn jacobi_recovers_diagonal_and_rotated_spectra() {
        let (vals, _) = jacobi_eigen([[1.0, 0.0, 0.0], [0.0, 3.0, 0.0], [0.0, 0.0, 2.0]]);
        assert_eq!(vals, [3.0, 2.0, 1.0]);
        let (vals, vecs) = jacobi_eigen([[2.0, 1.0, 0.0], [1.0, 2.0, 0.0], [0.0, 0.0, 5.0]]);
        for (v, e) in vals.iter().zip([5.0, 3.0, 1.0]) { assert!((v - e).abs() < 1e-12); }
        assert!((vecs[2][0] + vecs[2][1]).abs() < 1e-12 && vecs[2][2].abs() < 1e-12);
    }

    #[test]
    fn planar_cluster_has_eta_one_and_tetrahedron_zero() {
        let (p, m) = water();
        let (_, cov) = mass_moments(p.iter().copied().zip(m.iter().copied())).unwrap();
        let (n, eta) = plane_normal(cov);
        assert!((eta - 1.0).abs() < 1e-9, "eta {eta}");
        assert!((n[1].abs() - 1.0).abs() < 1e-9, "normal {n:?}");
        let t = [[1.0, 1.0, 1.0], [1.0, -1.0, -1.0], [-1.0, 1.0, -1.0], [-1.0, -1.0, 1.0]];
        let (_, cov) = mass_moments(t.iter().map(|&x| ([x[0]*63.0, x[1]*63.0, x[2]*63.0], 1.008))).unwrap();
        assert!(plane_normal(cov).1 < 1e-9);
    }

    #[test]
    fn step_turns_normal_toward_z_and_keeps_geometry() {
        let (mut p, m) = water();
        let mut v = vec![[0.1, 0.0, 0.0], [0.0, 0.2, 0.0], [0.0, 0.0, -0.3]];
        let d01 = norm([p[1][0]-p[0][0], p[1][1]-p[0][1], p[1][2]-p[0][2]]);
        let p_before: Vec3 = (0..3).fold([0.0; 3], |acc, i| [acc[0]+m[i]*v[i][0], acc[1]+m[i]*v[i][1], acc[2]+m[i]*v[i][2]]);
        let s = align_cluster(&mut p, &mut v, &m, K_ALIGN_DEFAULT, THETA_MAX).unwrap();
        assert!((s.theta - (K_ALIGN_DEFAULT * DT).min(THETA_MAX)).abs() < 1e-12);
        let (_, cov) = mass_moments(p.iter().copied().zip(m.iter().copied())).unwrap();
        let (n2, _) = plane_normal(cov);
        assert!(n2[2] > s.normal[2], "normal did not turn toward z");
        let d01b = norm([p[1][0]-p[0][0], p[1][1]-p[0][1], p[1][2]-p[0][2]]);
        assert!(((d01b - d01) / d01).abs() < 1e-12);
        let p_after: Vec3 = (0..3).fold([0.0; 3], |acc, i| [acc[0]+m[i]*v[i][0], acc[1]+m[i]*v[i][1], acc[2]+m[i]*v[i][2]]);
        for k in 0..3 { assert!((p_after[k] - p_before[k]).abs() < 1e-12); }
    }

    /// Mean |n_z| over 3-atom clusters, the cluster sizes, and mean O–H bond length.
    fn water_stats(st: &mut State) -> (f64, Vec<usize>, f64) {
        let nc = build_clusters(st);
        unwrap_clusters(st, nc);
        let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
        let (mut nz, mut n3, mut sizes) = (0.0, 0, Vec::new());
        for c in 0..nc {
            let (a0, a1) = (st.scratch.cluster_start[c] as usize, st.scratch.cluster_start[c+1] as usize);
            let mem = &st.scratch.cluster_atoms[a0..a1];
            sizes.push(mem.len());
            if mem.len() != 3 { continue; }
            let (_, cov) = mass_moments(mem.iter().map(|&s| (st.scratch.unwrap_pos[s as usize],
                                                                  st.atoms[s as usize * ATOM_STRIDE + 9]))).unwrap();
            nz += plane_normal(cov).0[2].abs();
            n3 += 1;
        }
        let mut oh = (0.0, 0);
        for b in 0..st.n_bonds {
            if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
            let (i, j) = (st.bonds[b*BOND_STRIDE] as usize, st.bonds[b*BOND_STRIDE+1] as usize);
            let (bi, bj) = (i*ATOM_STRIDE, j*ATOM_STRIDE);
            let (dx, dy, dz) = mic(st.atoms[bj]-st.atoms[bi], st.atoms[bj+1]-st.atoms[bi+1], st.atoms[bj+2]-st.atoms[bi+2], w, h, d);
            oh.0 += libm::sqrt(dx*dx + dy*dy + dz*dz); oh.1 += 1;
        }
        (nz / n3.max(1) as f64, sizes, oh.0 / oh.1.max(1) as f64)
    }

    #[test]
    fn water_cluster_aligns_and_stays_intact() {
        let def = crate::scenes::SCENES.iter().find(|d| d.id == "water_cluster").unwrap();
        let run = |align: bool| {
            let mut st = State::new();
            crate::scenes::load_scene_def_seeded(&mut st, def, None);
            st.align = align;
            for _ in 0..300 { super::super::step_frame_inner(&mut st); }
            water_stats(&mut st)
        };
        let (nz_off, _, oh_off) = run(false);
        let (nz_on, sizes, oh_on) = run(true);
        assert!(sizes.iter().all(|&s| s == 3), "clusters {sizes:?}");
        assert!(nz_on > 0.85 && nz_on > nz_off, "mean |n_z| on {nz_on} off {nz_off}");
        assert!(((oh_on - oh_off) / oh_off).abs() < 0.02, "O–H {oh_on} vs {oh_off}");
    }

    #[test]
    fn clusters_follow_reported_bonds() {
        let mut st = State::new();
        for i in [0usize, 1, 2, 5, 7] { st.active[i] = true; }
        st.rebuild_slots();
        super::super::report::seed_bond(&mut st, 0, 2, 1.0, 100.0, 1.0);
        super::super::report::seed_bond(&mut st, 2, 7, 1.0, 100.0, 1.0);
        let nc = build_clusters(&mut st);
        assert_eq!(nc, 3);
        let sc = &st.scratch;
        let groups: Vec<Vec<u16>> = (0..nc).map(|c| sc.cluster_atoms[sc.cluster_start[c] as usize..sc.cluster_start[c+1] as usize].to_vec()).collect();
        assert_eq!(groups, vec![vec![0, 2, 7], vec![1], vec![5]]);
    }
}
