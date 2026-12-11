// QAS physics — Charge_Model: charge equilibration (QEq) with Gaussian
// shielding and one integer charge per Charge_Fragment (realism-expansion
// Component 9, Req 21, design D6, D8, D9, D10).
//
// Energy (eV), for the atoms of the active slots:
//   E(q) = Σᵢ (χᵢqᵢ + ½Jᵢqᵢ²) + Σ_{i<j} qᵢqⱼ·vᵢⱼ(r)  [+ the Ewald k-space,
//          self and background terms under `qeq-ewald`]
// with vᵢⱼ the Electrostatics_Solver kernel of the preset plus the Gaussian
// shielding −erfc(r/γᵢⱼ)/r, γᵢⱼ = √(Rᵢ² + Rⱼ²) (`elec::Kernel::pair`),
// converted from kJ/mol to eV with `KJ_PER_EV` (k_e = K_COUL/KJ_PER_EV =
// 1439.9645 eV·pm). Every pair of the pair list counts, bonded ones included
// (D8), so the force loop, the PE, and this matrix are one function.
//
// Constraint: for every Charge_Fragment F, Σ_{i∈F} qᵢ = Σ_{i∈F} formalᵢ.
// Fragments are the union-find components of the BO_Graph: the non-noble
// pair-list pairs with BO_σ > BO_ON that the 1-2 pass of the same
// `accumulate_forces` call wrote to `scratch.excl12` (D10). The reported bond
// list is never read, so Bond_Reporter thresholds cannot change charges.
//
// Solve: projected conjugate gradient on H q = −χ in the affine subspace,
// warm-started from the previous charges shifted per fragment onto the
// constraint. P subtracts the fragment mean. Stop when ‖P r‖_∞ < tol (the
// recursive residual, then confirmed with the true residual); at most
// `max_iter` iterations. On failure the previous charges are kept,
// `st.overflow` is incremented and the frame's `OBS_QEQ_FAIL` count is set
// (Req 21.7). Fixed operation order (slot order, pair-list order) and libm
// transcendentals make the CLI and wasm results bitwise equal (Req 21.6).
//
// Formal charges (D9): at scene load each BO_Graph fragment's formal sum is
// round(Σ q_fixed) and goes to its heaviest atom (lowest slot on ties).
//
// Nothing here allocates: every buffer is in `QeqScratch`, sized at
// `State::new`.
use super::elec::Kernel;
use super::elec_ewald;
use super::scratch::{PairGeom, MAX_PAIRS};
use super::types::*;

/// 1 eV in kJ/mol (CODATA 2018: e·N_A/1000).
pub const KJ_PER_EV: f64 = 96.485_332_12;

/// Charge_Model of a KernelConfig_Preset (`KernelConfig.charge_model`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum ChargeModel {
    /// Fixed scene charges in `atoms[b+10]` (Req 21.8).
    None,
    /// QEq solved before the force evaluation of every substep `c` (0-based,
    /// c < N_SUB) with `c % interval == 0`; `max_iter` CG iterations at most,
    /// converged when ‖P r‖_∞ < `tol_ev` (eV).
    Qeq { interval: u8, max_iter: u16, tol_ev: f64 },
    /// Split-charge equilibration on the covalent BO_Graph edges (`sqe.rs`,
    /// design D6, Component 9): same scheduling as `Qeq`; `max_iter` CG
    /// iterations, converged when ‖∂E/∂p‖_∞ < `tol_ev` (eV); SQE edges are
    /// BO_Graph edges with BO_σ > `bo_sqe_on`, bond weight
    /// s = smoothstep((BO_σ − `bo_sqe_on`)/(`bo_full` − `bo_sqe_on`)). A scene
    /// with an element (noble gases excepted: charge 0, no unknown) or
    /// load-time edge pair outside HSTF runs the reference QEq model with
    /// these solver settings (`sqe::model_used`).
    Sqe { interval: u8, max_iter: u16, tol_ev: f64, bo_sqe_on: f64, bo_full: f64 },
    /// Bond-capacitor electronegativity equilibration (`eeqbc.rs`, design D6,
    /// Component 9 "EEQBC", task 5.34): same scheduling as `Qeq`; at most
    /// `max_iter` projected-CG iterations for the charges (converged when the
    /// residual of the dimensionless system A q + λ1 = C x is below `tol_ev`,
    /// in e) and for the adjoint (residual below `tol_ev` eV/e); bond
    /// capacitance cut at min(`r_cap_pm`, the scene's tail distance) with a
    /// C² taper over the last `taper_pm`. Only the total charge is constrained.
    Eeqbc { interval: u8, max_iter: u16, tol_ev: f64, r_cap_pm: f64, taper_pm: f64 },
}

/// QEq parameters (χ eV, J eV, R pm) per element index, in `layout::EL_SYMS`
/// order (H C N O F Na Mg P S Cl Ar K Ca Fe Br I He Li Be B Ne).
///
/// Source: Open Babel `data/qeq.txt` (columns Eneg V, Hard V/e, Radius Å; R
/// converted to pm), <https://github.com/openbabel/openbabel/blob/master/data/qeq.txt>,
/// which tabulates χ and J of Rappé & Goddard, J. Phys. Chem. 95, 3358
/// (1991) and the Gaussian radii of QTPIE, Chen & Martínez, Chem. Phys.
/// Lett. 438, 315 (2007). The radii satisfy R = √2·k_e/(√π·J) (design
/// Component 9; checked by `radii_follow_hardness`) except Ar, whose table
/// radius (1.2259 Å) is not derived from J; Ar is noble, so its charge is
/// always 0 and R_Ar has no effect. Hydrogen's
/// charge-dependent hardness from the 1991 paper is not used (D6).
pub const QEQ_PARAMS: [(f64, f64, f64); N_ELEMENTS] = [
    ( 4.528, 13.8904,  82.71), // H
    ( 5.343, 10.1260, 113.46), // C
    ( 6.899, 11.7600,  97.70), // N
    ( 8.741, 13.3640,  85.97), // O
    (10.874, 14.9480,  76.86), // F
    ( 2.843,  4.5920, 250.20), // Na
    ( 3.951,  7.3860, 155.55), // Mg
    ( 5.463,  8.0000, 143.62), // P
    ( 6.928,  8.9720, 128.06), // S
    ( 8.564,  9.8920, 116.15), // Cl
    ( 9.465, 12.7100, 122.59), // Ar
    ( 2.421,  3.8400, 299.20), // K
    ( 3.231,  5.7600, 199.47), // Ca
    ( 3.760,  8.2800, 138.76), // Fe
    ( 7.790,  8.8500, 129.82), // Br
    ( 6.822,  7.5240, 152.70), // I
    // Appended elements (subatomic task 1.4), same file. Their pairs are
    // non-bonding (noble flag), so every Charge_Model treats them like Ar:
    // one-atom fragments with q = formal = 0. He and Ne radii, like Ar's, are
    // not derived from J.
    ( 9.66,  29.8400, 176.40), // He
    ( 3.006,  4.7720, 240.76), // Li
    ( 4.877,  8.8860, 129.30), // Be
    ( 5.11,   9.5000, 120.94), // B
    (11.04,  21.1000, 143.94), // Ne
];

/// Gaussian shielding width γᵢⱼ = √(Rᵢ² + Rⱼ²) (pm) of element indices.
#[inline]
pub fn gamma(ei: usize, ej: usize) -> f64 {
    let (ri, rj) = (QEQ_PARAMS[ei].2, QEQ_PARAMS[ej].2);
    (ri * ri + rj * rj).sqrt()
}

/// Gaussian width γ of a pair under the active Charge_Model (0 = no shielding).
#[inline]
pub fn pair_gamma(st: &State, ei: usize, ej: usize) -> f64 {
    match st.cfg.charge_model {
        ChargeModel::None => 0.0,
        ChargeModel::Qeq { .. } => gamma(ei, ej),
        ChargeModel::Sqe { .. } if st.scratch.sqe.fallback => gamma(ei, ej),
        ChargeModel::Sqe { .. } => super::sqe::gamma(ei, ej),
        // EEQBC widths depend on the CN of each atom, so its presets take the
        // per-pair γ from the `eeqbc.kv`/`kf` cache. This element value (base
        // widths, CN = 0) is only reached by a path that bypasses the cache
        // (`dsf-long`'s all-pairs loop), which no `eeqbc-*` preset uses.
        ChargeModel::Eeqbc { .. } => super::eeqbc::base_gamma_pm(ei, ej),
    }
}

/// Solver statistics since scene load, plus this frame's Observables counts.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct QeqStats {
    /// Solves attempted.
    pub solves: u64,
    /// Solves that did not reach the tolerance (previous charges kept).
    pub fails: u64,
    /// CG iterations of the last solve, the largest, and the total.
    pub iters_last: u32,
    pub iters_max: u32,
    pub iters_total: u64,
    /// ‖P r‖_∞ (eV) at the end of the last solve (+∞ when not finite).
    pub res_last: f64,
    /// Solves stopped because pᵀHp ≤ 0 (H not positive definite on the
    /// constraint subspace along the search direction).
    pub indefinite: u64,
    /// Failed solves of the current frame (`OBS_QEQ_FAIL`).
    pub fail_frame: u32,
    /// Fragment membership changes of the current frame (`OBS_FRAG_CHANGES`)
    /// and since load: atoms whose fragment label (lowest slot of the
    /// fragment) differs from the previous solve's.
    pub frag_changes_frame: u64,
    pub frag_changes_total: u64,
    /// SQE: edges of the last solve, and BO_σ > `bo_sqe_on` BO_Graph edges
    /// without an HSTF row met by the solves since load (no split charge).
    pub edges_last: u32,
    pub uncovered_edges: u64,
    /// EEQBC adjoint solves (one per converged charge solve), the failed
    /// ones, and their CG iterations (largest and total).
    pub adj_solves: u64,
    pub adj_fails: u64,
    pub adj_iters_max: u32,
    pub adj_iters_total: u64,
}

/// Preallocated Charge_Model buffers (structure of arrays, D26).
pub struct QeqScratch {
    /// Kernel value vᵢⱼ (eV per e²) of each `pair_list` entry, same index.
    pub v: Vec<f64>,
    /// Per slot: diagonal of H (eV), χ (eV), charges, residual, direction, H·p.
    pub diag: Vec<f64>,
    pub chi:  Vec<f64>,
    pub q:    Vec<f64>,
    pub r:    Vec<f64>,
    pub p:    Vec<f64>,
    pub ap:   Vec<f64>,
    /// Union-find parent per slot.
    pub uf:   Vec<u16>,
    /// Fragment label (lowest slot of the fragment) per slot, this solve.
    pub frag_of:   Vec<u16>,
    /// Labels of the previous solve (or of the load), for `frag_changes`.
    pub frag_prev: Vec<u16>,
    /// Per fragment label: target charge Σ formal, running sum, atom count.
    pub frag_q:   Vec<f64>,
    pub frag_sum: Vec<f64>,
    pub frag_n:   Vec<u32>,
    /// Per fragment label: heaviest slot (formal assignment at load).
    pub frag_heavy: Vec<u16>,
}

impl QeqScratch {
    pub fn new() -> Self {
        QeqScratch {
            v: vec![0.0; MAX_PAIRS],
            diag: vec![0.0; MAX_ATOMS], chi: vec![0.0; MAX_ATOMS], q: vec![0.0; MAX_ATOMS],
            r: vec![0.0; MAX_ATOMS], p: vec![0.0; MAX_ATOMS], ap: vec![0.0; MAX_ATOMS],
            uf: vec![0u16; MAX_ATOMS],
            frag_of: (0..MAX_ATOMS as u16).collect(), frag_prev: (0..MAX_ATOMS as u16).collect(),
            frag_q: vec![0.0; MAX_ATOMS], frag_sum: vec![0.0; MAX_ATOMS],
            frag_n: vec![0u32; MAX_ATOMS], frag_heavy: vec![0u16; MAX_ATOMS],
        }
    }
}

impl Default for QeqScratch {
    /// Empty buffers (no allocation), for `std::mem::take`.
    fn default() -> Self {
        QeqScratch { v: Vec::new(), diag: Vec::new(), chi: Vec::new(), q: Vec::new(), r: Vec::new(),
                     p: Vec::new(), ap: Vec::new(), uf: Vec::new(), frag_of: Vec::new(), frag_prev: Vec::new(),
                     frag_q: Vec::new(), frag_sum: Vec::new(), frag_n: Vec::new(), frag_heavy: Vec::new() }
    }
}

// ── Union-find (labels = lowest slot of the component) ───────────────────────

#[inline]
fn find(uf: &mut [u16], mut x: usize) -> usize {
    while uf[x] as usize != x {
        let g = uf[uf[x] as usize];
        uf[x] = g; // path halving
        x = g as usize;
    }
    x
}

#[inline]
fn union(uf: &mut [u16], a: usize, b: usize) {
    let (ra, rb) = (find(uf, a), find(uf, b));
    if ra == rb { return; }
    // The smaller root wins, so a root is always its component's lowest slot.
    if ra < rb { uf[rb] = ra as u16; } else { uf[ra] = rb as u16; }
}

/// Write `frag_of` from `uf` for `slots`; returns the number of slots whose
/// label differs from `frag_prev`, and copies the labels into `frag_prev`.
fn finish_labels(qs: &mut QeqScratch, slots: &[usize]) -> u64 {
    let mut changes = 0u64;
    for &i in slots {
        let l = find(&mut qs.uf, i) as u16;
        qs.frag_of[i] = l;
        if qs.frag_prev[i] != l { changes += 1; }
        qs.frag_prev[i] = l;
    }
    changes
}

/// True when the BO_Graph has an edge (i, j): non-noble, BO_σ(r, r0_table) > BO_ON
/// (the 1-2 pass predicate of `accumulate_forces`).
#[inline]
fn bo_edge(st: &State, i: usize, j: usize, r: f64) -> bool {
    let (_, r0, _, noble, _, _, _) = pair_params(st, st.el_idx[i], st.el_idx[j]);
    !noble && bond_order_sigma(r, r0) > BO_ON
}

/// Formal charges at load (D9): label the BO_Graph fragments of the current
/// positions (all-pairs minimum image, the 1-2 pass geometry), then give
/// each fragment's heaviest atom (lowest slot on ties) round(Σ atoms[b+10])
/// and every other atom 0. Also records the labels as the previous solve's.
/// Allocation-free, O(N²); called at scene load and after atom edits.
pub fn assign_formal(st: &mut State) {
    let mut qs = std::mem::take(&mut st.scratch.qeq);
    // The SQE fallback decision (Component 9) reads the same load-time
    // BO_Graph: elements and edge pairs without an HSTF row. Only the
    // `sqe-*` presets read it.
    let mut sq = std::mem::take(&mut st.scratch.sqe);
    super::sqe::clear_coverage(&mut sq);
    for &i in &st.slots {
        qs.uf[i] = i as u16;
        let el = st.el_idx[i];
        super::sqe::note_element(&mut sq, el, pair_params(st, el, el).3);
    }
    let n = st.slots.len();
    for a in 0..n {
        for b in (a + 1)..n {
            let (i, j) = { let (x, y) = (st.slots[a], st.slots[b]); if x < y { (x, y) } else { (y, x) } };
            let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
            let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
            let dz_raw = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
            let (dx, dy, dz) = mic(dx_raw, dy_raw, dz_raw, st.width_pm, st.height_pm, st.depth_pm);
            let r2 = (dx*dx + dy*dy + dz*dz).max(1.0);
            if r2 >= R_CUT * R_CUT { continue; }
            if bo_edge(st, i, j, r2.sqrt()) {
                union(&mut qs.uf, i, j);
                super::sqe::note_edge(&mut sq, st.el_idx[i], st.el_idx[j]);
            }
        }
    }
    // New formal charges invalidate the stored SQE split charges and the
    // EEQBC adjoint warm start (so a reload starts from the same state as a
    // fresh one).
    sq.prev_n = 0;
    st.scratch.eeqbc.z.fill(0.0);
    finish_labels(&mut qs, &st.slots);
    for &i in &st.slots { let l = qs.frag_of[i] as usize; qs.frag_sum[l] = 0.0; qs.frag_heavy[l] = l as u16; }
    for &i in &st.slots {
        let l = qs.frag_of[i] as usize;
        qs.frag_sum[l] += st.atoms[i*ATOM_STRIDE+10];
        let h = qs.frag_heavy[l] as usize;
        // Slots ascend, so `>` keeps the lowest slot on ties.
        if st.atoms[i*ATOM_STRIDE+9] > st.atoms[h*ATOM_STRIDE+9] { qs.frag_heavy[l] = i as u16; }
    }
    for &i in &st.slots { st.formal[i] = 0; }
    for &i in &st.slots {
        let l = qs.frag_of[i] as usize;
        if l == i {
            let f = qs.frag_sum[l].round().clamp(i8::MIN as f64, i8::MAX as f64) as i8;
            st.formal[qs.frag_heavy[l] as usize] = f;
        }
    }
    // SQE coverage: a noble-gas atom is covered only with formal charge 0.
    for &i in &st.slots { super::sqe::note_noble_formal(&mut sq, st.el_idx[i], st.formal[i]); }
    st.scratch.sqe = sq;
    st.formal_dirty = false;
    st.scratch.qeq = qs;
}

/// Charge_Fragments of one solve: union-find components of the BO_σ > BO_ON
/// graph (the `excl12` bits of this call's pair list) written to
/// `qs.frag_of`; membership changes since the previous solve are added to
/// `frag_changes_*` (shared by the QEq and SQE solves).
pub(crate) fn label_fragments(stats: &mut QeqStats, qs: &mut QeqScratch, slots: &[usize],
                              pairs: &[(u16, u16)], excl12: &[u64]) {
    for &i in slots { qs.uf[i] = i as u16; }
    for &(i, j) in pairs {
        let (i, j) = (i as usize, j as usize);
        if excl12[i * PAIR_WORDS + j / 64] & (1u64 << (j & 63)) != 0 { union(&mut qs.uf, i, j); }
    }
    let changes = finish_labels(qs, slots);
    stats.frag_changes_frame += changes;
    stats.frag_changes_total += changes;
}

/// Ewald k-space part of the solve (`qeq-ewald`): (α, kmax).
pub type EwaldParams = Option<(f64, u16)>;

/// y = H·x (eV) for the slots of `slots`: diagonal, pair-list kernel values,
/// and the Ewald k-space potential when `grid` is set.
pub(crate) fn apply_h(qs: &mut QeqScratch, slots: &[usize], pairs: &[(u16, u16)], ew: &mut elec_ewald::EwaldScratch,
           grid: Option<&elec_ewald::RecipGrid>, from_p: bool) {
    let QeqScratch { v, diag, q, p, ap, .. } = qs;
    let x: &[f64] = if from_p { &p[..] } else { &q[..] };
    for &i in slots { ap[i] = diag[i] * x[i]; }
    for (k, &(i, j)) in pairs.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        ap[i] += v[k] * x[j];
        ap[j] += v[k] * x[i];
    }
    if let Some(g) = grid {
        for (m, &i) in slots.iter().enumerate() { ew.q[m] = x[i]; }
        elec_ewald::recip_potential(g, ew);
        for (m, &i) in slots.iter().enumerate() { ap[i] += ew.f[m] / KJ_PER_EV; }
    }
}

/// Subtract the fragment mean from `vec` over `slots` (projection P).
fn project(vec: &mut [f64], frag_of: &[u16], sum: &mut [f64], cnt: &[u32], slots: &[usize]) {
    for &i in slots { sum[frag_of[i] as usize] = 0.0; }
    for &i in slots { sum[frag_of[i] as usize] += vec[i]; }
    for &i in slots { let l = frag_of[i] as usize; vec[i] -= sum[l] / cnt[l] as f64; }
}

/// r = −P(χ + H q), using `ap` for H q; returns ‖r‖_∞ (NaN-propagating:
/// returns +∞ when any entry is not finite).
fn true_residual(qs: &mut QeqScratch, slots: &[usize], pairs: &[(u16, u16)], ew: &mut elec_ewald::EwaldScratch,
                 grid: Option<&elec_ewald::RecipGrid>) -> f64 {
    apply_h(qs, slots, pairs, ew, grid, false);
    for &i in slots { qs.r[i] = -(qs.chi[i] + qs.ap[i]); }
    project(&mut qs.r, &qs.frag_of, &mut qs.frag_sum, &qs.frag_n, slots);
    max_abs(&qs.r, slots)
}

#[inline]
fn max_abs(vec: &[f64], slots: &[usize]) -> f64 {
    let mut m = 0.0f64;
    for &i in slots {
        let a = vec[i].abs();
        if !a.is_finite() { return f64::INFINITY; }
        if a > m { m = a; }
    }
    m
}

#[inline]
fn dot(a: &[f64], b: &[f64], slots: &[usize]) -> f64 {
    let mut s = 0.0;
    for &i in slots { s += a[i] * b[i]; }
    s
}

/// Projected conjugate gradient on H q = −χ in the affine subspace of the
/// fragment constraints (`qs.frag_of`, `qs.frag_n`; P subtracts the fragment
/// mean), starting from `qs.q` (already on the constraint), with H applied by
/// [`apply_h`] from `qs.diag`, `qs.v` and the k-space `grid`. Stops when
/// ‖P r‖_∞ < `tol` (the recursive residual, then confirmed with the true
/// residual) or after `max_iter` iterations; pᵀHp ≤ 0 adds 1 to `indefinite`
/// and stops. Returns (converged, iterations, final ‖P r‖_∞). The solution is
/// left in `qs.q`. Shared by the reference QEq solve (`solve`) and the EEQBC
/// charge and adjoint solves (`eeqbc.rs`, one fragment).
#[allow(clippy::too_many_arguments)]
pub(crate) fn projected_cg(qs: &mut QeqScratch, slots: &[usize], pairs: &[(u16, u16)], ew: &mut elec_ewald::EwaldScratch,
                           grid: Option<&elec_ewald::RecipGrid>, max_iter: u16, tol: f64, indefinite: &mut u64)
                           -> (bool, u32, f64) {
    let mut iters = 0u32;
    let mut res = true_residual(qs, slots, pairs, ew, grid);
    let mut converged = res < tol;
    let mut restart = true;
    let mut rr = 0.0;
    while !converged && (iters as u16) < max_iter {
        if restart {
            for &i in slots { qs.p[i] = qs.r[i]; }
            rr = dot(&qs.r, &qs.r, slots);
            restart = false;
        }
        apply_h(qs, slots, pairs, ew, grid, true);
        let pap = dot(&qs.p, &qs.ap, slots);
        if !(pap > 0.0) || !pap.is_finite() { *indefinite += 1; break; }
        let a = rr / pap;
        for &i in slots { qs.q[i] += a * qs.p[i]; }
        project(&mut qs.ap, &qs.frag_of, &mut qs.frag_sum, &qs.frag_n, slots);
        for &i in slots { qs.r[i] -= a * qs.ap[i]; }
        iters += 1;
        res = max_abs(&qs.r, slots);
        if res < tol {
            // Confirm with the true residual; restart from it if it drifted.
            res = true_residual(qs, slots, pairs, ew, grid);
            converged = res < tol;
            restart = true;
            continue;
        }
        if !res.is_finite() { break; }
        let rr_new = dot(&qs.r, &qs.r, slots);
        let beta = rr_new / rr;
        for &i in slots { qs.p[i] = qs.r[i] + beta * qs.p[i]; }
        rr = rr_new;
    }
    (converged, iters, res)
}

/// One Charge_Model solve at the current positions (called from
/// `accumulate_forces` after the 1-2 pass, before the pair loop).
///
/// `pairs`/`geom` are this call's pair list and geometry, `excl12` its 1-2
/// bits (the BO_Graph), `kernel` the Electrostatics_Solver kernel and `ewald`
/// the Ewald (α, kmax) when the method is Ewald. On success the charges are
/// written to `atoms[b+10]`; on failure they are left as they were.
///
/// Under an `sqe-*` preset this is the reference-model fallback of a scene
/// outside HSTF (`sqe::model_used` = "qeq-fallback"), with the preset's
/// `max_iter` and `tol_ev`.
pub fn solve(st: &mut State, pairs: &[(u16, u16)], geom: &[PairGeom], excl12: &[u64],
             kernel: &Kernel, ewald: EwaldParams) {
    let (max_iter, tol_ev) = match st.cfg.charge_model {
        ChargeModel::Qeq { max_iter, tol_ev, .. } | ChargeModel::Sqe { max_iter, tol_ev, .. } => (max_iter, tol_ev),
        ChargeModel::None | ChargeModel::Eeqbc { .. } => return,
    };
    if st.n_atoms == 0 { return; }
    if st.formal_dirty { assign_formal(st); }
    let mut qs = std::mem::take(&mut st.scratch.qeq);
    let slots = std::mem::take(&mut st.slots);

    label_fragments(&mut st.qeq, &mut qs, &slots, pairs, excl12);

    // Per-slot parameters, the self term of the kernel on the diagonal, and
    // the pair kernel values (eV per e²).
    let self_diag = 2.0 * kernel.self_energy(1.0) / KJ_PER_EV;
    for &i in &slots {
        let (chi, j, _) = QEQ_PARAMS[st.el_idx[i]];
        qs.chi[i] = chi;
        qs.diag[i] = j + self_diag;
        qs.q[i] = st.atoms[i * ATOM_STRIDE + 10];
    }
    {
        // Electrostatics_Solver kernel pass (timing mark only, `phase.rs`).
        let _t = super::phase::span(super::phase::Phase::Elec);
        for (k, &(i, j)) in pairs.iter().enumerate() {
            let g = gamma(st.el_idx[i as usize], st.el_idx[j as usize]);
            qs.v[k] = kernel.pair(geom[k].r, geom[k].r2, 1.0, 1.0, g).1 / KJ_PER_EV;
        }
    }
    let grid = match ewald {
        Some((alpha, kmax)) => elec_ewald::recip_tables(&st.atoms, &slots, st.width_pm, st.height_pm,
                                                        st.depth_pm, alpha, kmax, &mut st.scratch.ewald),
        None => None,
    };
    let grid = grid.as_ref();

    // Warm start: previous charges shifted per fragment onto Σ q = Σ formal.
    for &i in &slots { let l = qs.frag_of[i] as usize; qs.frag_q[l] = 0.0; qs.frag_sum[l] = 0.0; qs.frag_n[l] = 0; }
    for &i in &slots {
        let l = qs.frag_of[i] as usize;
        qs.frag_q[l] += st.formal[i] as f64;
        qs.frag_sum[l] += qs.q[i];
        qs.frag_n[l] += 1;
    }
    for &i in &slots {
        let l = qs.frag_of[i] as usize;
        qs.q[i] += (qs.frag_q[l] - qs.frag_sum[l]) / qs.frag_n[l] as f64;
    }

    let (converged, iters, res) = projected_cg(&mut qs, &slots, pairs, &mut st.scratch.ewald, grid, max_iter, tol_ev,
                                               &mut st.qeq.indefinite);

    st.qeq.solves += 1;
    st.qeq.iters_last = iters;
    st.qeq.iters_max = st.qeq.iters_max.max(iters);
    st.qeq.iters_total += iters as u64;
    st.qeq.res_last = res;
    if converged {
        for &i in &slots { st.atoms[i * ATOM_STRIDE + 10] = qs.q[i]; }
    } else {
        st.qeq.fails += 1;
        st.qeq.fail_frame += 1;
        st.overflow += 1;
    }
    st.slots = slots;
    st.scratch.qeq = qs;
}

/// QEq atomic energy Σᵢ (χᵢqᵢ + ½Jᵢqᵢ²) of the active atoms, in kJ/mol.
pub fn atomic_energy(st: &State) -> f64 {
    let mut e = 0.0;
    for &i in &st.slots {
        let (chi, j, _) = QEQ_PARAMS[st.el_idx[i]];
        let q = st.atoms[i * ATOM_STRIDE + 10];
        e += chi * q + 0.5 * j * q * q;
    }
    e * KJ_PER_EV
}

/// True when force call `c` of a frame (0 = before substep 0, c = s + 1
/// after substep s) is preceded by a Charge_Model solve: c < N_SUB and
/// c % interval == 0.
#[inline]
pub fn due(cm: &ChargeModel, c: usize) -> bool {
    match *cm {
        ChargeModel::None => false,
        ChargeModel::Qeq { interval, .. } | ChargeModel::Sqe { interval, .. } | ChargeModel::Eeqbc { interval, .. } =>
            c < N_SUB && c % (interval.max(1) as usize) == 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::{step_frame_inner, State};

    /// Sum of partial charges and of formal charges per fragment label.
    fn fragment_sums(st: &State) -> Vec<(usize, f64, f64)> {
        let qs = &st.scratch.qeq;
        let mut out: Vec<(usize, f64, f64)> = Vec::new();
        for &i in &st.slots {
            let l = qs.frag_of[i] as usize;
            let k = match out.iter().position(|e| e.0 == l) { Some(k) => k, None => { out.push((l, 0.0, 0.0)); out.len() - 1 } };
            out[k].1 += st.atoms[i * ATOM_STRIDE + 10];
            out[k].2 += st.formal[i] as f64;
        }
        out
    }

    fn charges(st: &State) -> Vec<f64> {
        st.slots.iter().map(|&i| st.atoms[i * ATOM_STRIDE + 10]).collect()
    }

    fn loaded(cfg: &str, scene: &str) -> State {
        let mut st = State::new();
        st.set_config(cfg).unwrap();
        assert!(crate::scenes::load_scene_by_id(&mut st, scene), "scene {scene}");
        st
    }

    #[test]
    fn radii_follow_hardness() {
        // R = √2·k_e/(√π·J) with k_e = K_COUL/KJ_PER_EV (eV·pm), within the
        // table's 4-digit rounding.
        let k_e = K_COUL / KJ_PER_EV;
        assert!((k_e - 1439.9645).abs() < 1e-3, "k_e {k_e}");
        // The noble gases (Ar, He, Ne: max valency 0) are the exception:
        // their table radii are not derived from J (as for every noble gas
        // in qeq.txt). They are noble in the pair table, so each is always a
        // one-atom fragment with q = formal = 0 and its R never enters a
        // force or a solve.
        let noble_gas = |el: usize| crate::scenes::EL_TABLE[el * EL_STRIDE + 5] == 0.0;
        assert_eq!((0..N_ELEMENTS).filter(|&e| noble_gas(e)).collect::<Vec<_>>(), vec![10, 16, 20]);
        for (el, &(_, j, r)) in QEQ_PARAMS.iter().enumerate() {
            if noble_gas(el) { continue; }
            let want = std::f64::consts::SQRT_2 * k_e / (std::f64::consts::PI.sqrt() * j);
            assert!((want - r).abs() < 0.01, "el {el}: R {r} vs {want}");
        }
        // Shielded self interaction at r → 0 equals the hardness:
        // k_e·erf(r/γ)/r → 2k_e/(√π·γ) with γ = √2·R.
        for el in (0..N_ELEMENTS).filter(|&e| !noble_gas(e)) {
            let g = gamma(el, el);
            let v0 = 2.0 * k_e / (std::f64::consts::PI.sqrt() * g);
            assert!((v0 - QEQ_PARAMS[el].1).abs() < 1e-3 * QEQ_PARAMS[el].1, "el {el}: {v0}");
        }
    }

    #[test]
    fn formal_charges_follow_d9() {
        // Water: every molecule sums to 0, so every formal charge is 0.
        let st = loaded("baseline", "water_cluster");
        assert!(st.slots.iter().all(|&i| st.formal[i] == 0));
        // Ionic scenes: ±1 ions alone in a fragment keep their integer charge
        // on the ion itself; every fragment's formal sum is round(Σ q_fixed).
        for scene in crate::scenes::SCENES.iter().map(|d| d.id) {
            let st = loaded("baseline", scene);
            for (l, q, f) in fragment_sums(&st) {
                assert_eq!(f, q.round(), "{scene}: fragment {l} q {q} formal {f}");
            }
        }
    }

    #[test]
    fn baseline_keeps_fixed_scene_charges() {
        // Req 21.8: no Charge_Model, so atoms[b+10] never changes.
        let mut st = loaded("baseline", "water_cluster");
        let q0 = charges(&st);
        for _ in 0..10 { step_frame_inner(&mut st); }
        assert_eq!(charges(&st), q0);
        assert_eq!(st.qeq.solves, 0);
        assert_eq!(st.obs[OBS_QEQ_FAIL], 0.0);
    }

    #[test]
    fn fragments_conserve_formal_charge() {
        // Req 21.2, 21.3: each fragment's partial charges sum to its formal
        // charge within 1e-9 e after every frame, including after bonds break.
        for (cfg, scene) in [("qeq-dsf", "water_cluster"), ("qeq-dsf", "nacl_water"), ("qeq-ewald", "nacl_dissolve_3d"), ("qeq-dsf-sub1", "water_cluster"),
                             ("qeq-ewald", "water_cluster")] {
            let Some(_) = crate::scenes::find_scene(scene) else { continue };
            let mut st = loaded(cfg, scene);
            for f in 0..15 {
                if f == 5 { let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5); crate::physics::spark(&mut st, cx, cy); }
                step_frame_inner(&mut st);
                if st.obs[OBS_QEQ_FAIL] > 0.0 { continue; }
                for (l, q, f_sum) in fragment_sums(&st) {
                    assert!((q - f_sum).abs() < 1e-9, "{cfg} {scene} frame {f}: fragment {l} Σq {q} vs {f_sum}");
                }
            }
            assert!(st.qeq.solves > 0, "{cfg} {scene}");
            assert!(st.qeq.fails < st.qeq.solves, "{cfg} {scene}: every solve failed");
        }
    }

    #[test]
    fn water_charges_are_polar() {
        // O negative, H positive.
        let mut st = loaded("qeq-dsf", "water_cluster");
        step_frame_inner(&mut st);
        assert_eq!(st.qeq.fails, 0);
        for &i in &st.slots {
            let q = st.atoms[i * ATOM_STRIDE + 10];
            match st.el_idx[i] { 0 => assert!(q > 0.05, "H {q}"), 3 => assert!(q < -0.1, "O {q}"), _ => {} }
        }
    }

    #[test]
    fn warm_start_converges_in_fewer_iterations() {
        let mut st = loaded("qeq-dsf", "water_cluster");
        for _ in 0..10 { step_frame_inner(&mut st); }
        assert_eq!(st.qeq.fails, 0);
        let solve_now = |st: &mut State| {
            st.qeq_due = true;
            crate::physics::accumulate_forces(st);
            assert!(!st.qeq_due);
            st.qeq.iters_last
        };
        // Warm: from the last frame's charges (positions moved one frame).
        let warm = solve_now(&mut st);
        let q_warm = charges(&st);
        // Same positions again: the warm start is already the solution.
        assert_eq!(solve_now(&mut st), 0, "re-solve at fixed positions");
        // Cold: from zero charges at the same positions, same solution.
        for &i in &st.slots { st.atoms[i * ATOM_STRIDE + 10] = 0.0; }
        let cold = solve_now(&mut st);
        assert_eq!(st.qeq.fails, 0);
        assert!(warm < cold, "warm {warm} vs cold {cold} iterations");
        for (a, b) in q_warm.iter().zip(charges(&st)) {
            assert!((a - b).abs() < 1e-9, "warm {a} vs cold {b}");
        }
    }

    #[test]
    fn failure_keeps_previous_charges() {
        // A tolerance below the f64 resolution of the residual never
        // converges: previous charges kept, overflow + 1, OBS_QEQ_FAIL set.
        let tight: &'static crate::physics::KernelConfig = Box::leak(Box::new(crate::physics::KernelConfig {
            name: "qeq-test-tight",
            charge_model: ChargeModel::Qeq { interval: 6, max_iter: 3, tol_ev: 0.0 },
            ..*crate::physics::find_config("qeq-dsf").unwrap()
        }));
        let mut st = loaded("qeq-dsf", "water_cluster");
        step_frame_inner(&mut st);
        st.cfg = tight;
        let before = charges(&st);
        let ov = st.overflow;
        step_frame_inner(&mut st);
        assert_eq!(charges(&st), before);
        assert_eq!(st.overflow, ov + 1);
        assert_eq!(st.obs[OBS_QEQ_FAIL], 1.0);
        assert_eq!(st.qeq.iters_last, 3);
    }

    #[test]
    fn cg_matches_dense_constrained_solve() {
        // The CG charges equal a direct solve of the KKT system
        // [H Cᵀ; C 0][q; λ] = [−χ; Q] built independently from the kernel
        // (all minimum-image pairs within R_CUT, DSF self term on the
        // diagonal) and the solver's fragment labels.
        let mut st = loaded("qeq-dsf", "water_cluster");
        for _ in 0..3 { step_frame_inner(&mut st); }
        st.qeq_due = true;
        crate::physics::accumulate_forces(&mut st);
        assert!(st.qeq.res_last < 1e-9);
        let slots = st.slots.clone();
        let n = slots.len();
        let labels: Vec<usize> = { let mut l: Vec<usize> = slots.iter().map(|&i| st.scratch.qeq.frag_of[i] as usize).collect(); l.sort(); l.dedup(); l };
        let nf = labels.len();
        let dim = n + nf;
        let mut a = vec![vec![0.0f64; dim + 1]; dim];
        let k = Kernel::dsf(0.0025, 800.0);
        for (x, &i) in slots.iter().enumerate() {
            let (chi, j, _) = QEQ_PARAMS[st.el_idx[i]];
            a[x][x] = j + 2.0 * k.self_energy(1.0) / KJ_PER_EV;
            a[x][dim] = -chi;
            for (y, &jj) in slots.iter().enumerate() {
                if y == x { continue; }
                let d: Vec<f64> = (0..3).map(|c| st.atoms[jj * ATOM_STRIDE + c] - st.atoms[i * ATOM_STRIDE + c]).collect();
                let (dx, dy, dz) = mic(d[0], d[1], d[2], st.width_pm, st.height_pm, st.depth_pm);
                let r2 = (dx * dx + dy * dy + dz * dz).max(1.0);
                if r2 >= R_CUT * R_CUT { continue; }
                a[x][y] = k.pair(r2.sqrt(), r2, 1.0, 1.0, gamma(st.el_idx[i], st.el_idx[jj])).1 / KJ_PER_EV;
            }
            let f = labels.iter().position(|&l| l == st.scratch.qeq.frag_of[i] as usize).unwrap();
            a[x][n + f] = 1.0;
            a[n + f][x] = 1.0;
            a[n + f][dim] += st.formal[i] as f64;
        }
        // Gaussian elimination with partial pivoting.
        for c in 0..dim {
            let p = (c..dim).max_by(|&u, &v| a[u][c].abs().partial_cmp(&a[v][c].abs()).unwrap()).unwrap();
            a.swap(c, p);
            for r in 0..dim {
                if r == c { continue; }
                let m = a[r][c] / a[c][c];
                if m == 0.0 { continue; }
                for cc in c..=dim { a[r][cc] -= m * a[c][cc]; }
            }
        }
        for (x, &i) in slots.iter().enumerate() {
            let want = a[x][dim] / a[x][x];
            let got = st.atoms[i * ATOM_STRIDE + 10];
            assert!((got - want).abs() < 1e-8, "slot {i}: CG {got} vs direct {want}");
        }
    }

    #[test]
    fn due_substeps_follow_interval() {
        let six = ChargeModel::Qeq { interval: 6, max_iter: 60, tol_ev: 1e-9 };
        let one = ChargeModel::Qeq { interval: 1, max_iter: 60, tol_ev: 1e-9 };
        assert_eq!((0..=N_SUB).filter(|&c| due(&six, c)).collect::<Vec<_>>(), [0]);
        assert_eq!((0..=N_SUB).filter(|&c| due(&one, c)).count(), N_SUB);
        assert!(!(0..=N_SUB).any(|c| due(&ChargeModel::None, c)));
    }
}
