// QAS physics — `leps-smooth` (task 5.30, B-LEPS; docs/physics-gaps.md G38).
//
// Two parts, both active only under `KernelConfig::leps_smooth`:
//
// 1. Smooth 1-2/1-3 exclusion of the pair-list LJ and Coulomb terms. The
//    binary exclusion bit (BO_σ > BO_ON, strict 1-2 ∪ 1-3) is replaced by the
//    weight n_ij = (1 − s_ij)·Π_k (1 − s_ik·s_kj), where s = S((B − 0.10)/0.10)
//    is a C² switch of the tapered σ bond order B (table r0, `cfg.taper`)
//    across BO_ON = 0.15 and k runs over the common neighbours of i and j.
//    The forces include ∂n/∂r on the pair and on both bond pairs of every
//    1-3 path (`excl_weight` accumulates dE/ds per pair, `excl_forces`
//    applies it), so there is no PE step and no missing force at BO_ON.
//
// 2. The smooth two-arm LEPS correction that replaces the 3D-LEPS block.
//    For every middle atom B with a Sato entry and every two neighbours A, C
//    of B with B > 0 (inside the taper end of their pair):
//      E = W · ΔV,   ΔV = Q_AB + Q_BC − √(J_AB² + J_BC² − J_AB·J_BC) − V_AB − V_BC,
//    scaled by λ = `cfg.leps_smooth`, with Q, J the Sato-weighted Coulomb and exchange integrals of the
//    tapered Morse V = D_e(x² − 2x), x = B(r)·e^{−α(r − r0)} (the pair loop's
//    `morse-taper` energy) and κ(θ_ABC) as in `config::sato`. ΔV is exactly 0
//    once either arm leaves the taper (x = 0, J ≤ 0), so the term switches on
//    and off without a step and no BO_ON or distance cutoff is needed. The
//    gate is smooth in the free valences f = valence − Σ B over the bonds
//    outside the triple:
//      W = g(f_A)·g(f_C)·h(f_B)·e(B_AC),
//    g = S((f − 0.5)/0.5) (an end atom with a free valence: H, O of OH, a
//    bare O; 0 for the O of H₂O), h = S((1.5 − f_B)/0.5) (the middle atom can
//    bond only one of A, C: H; 0 for a bare O, which can bond both), and
//    e = S(1 − B_AC/0.5) (A and C not bonded to each other: 0 for the
//    O···H′ of H–O–H with H as "middle"). The force is the exact −∇E: the
//    radial ΔV terms, the θ dependence of κ through r_CA (law of cosines), and
//    the gate derivatives as pair forces on every bond of A, B and C.
//
// Allocation-free: per-pair and per-slot buffers live in `LepsScratch`
// (allocated once in `Scratch::new`), the triple pass uses stack arrays.
// Pair-force convention as in `forces.rs`: `g = dE/dr` is applied as +n·g on
// i and −n·g on j with n = (r_j − r_i)/r, virial −r·g. No F_MAX clamp (the
// terms are bounded by the Morse scale), so the force stays −∇PE.
use super::types::*;
use super::pair;
use super::scratch::PairGeom;

/// Exclusion switch window on the tapered B (s = 0 below, 1 above).
pub const EXCL_BO_LO: f64 = 0.10;
pub const EXCL_BO_HI: f64 = 0.20;
/// Most switch neighbours (s > 0) kept per slot for the 1-3 product.
pub const NB_MAX: usize = 12;
/// End-atom gate g(f) window (f = free valence outside the triple).
const G_LO: f64 = 0.5;
const G_HI: f64 = 1.0;
/// Middle-atom gate h(f_B): 1 for f_B ≤ H_LO, 0 for f_B ≥ H_HI.
const H_LO: f64 = 1.0;
const H_HI: f64 = 1.5;
/// A–C gate e(B_AC): 0 once B_AC ≥ E_AC_HI.
const E_AC_HI: f64 = 0.5;
/// Most LEPS arms per middle atom (as `manybody::MAX_NB`).
const MAX_ARMS: usize = 8;

/// Per-call buffers of the smooth exclusion.
pub struct LepsScratch {
    /// Switch s and ds/dr per `pair_list` entry (0 for noble pairs).
    pub s: Vec<f64>,
    pub ds: Vec<f64>,
    /// Accumulated dE/ds per pair.
    pub c: Vec<f64>,
    /// Per slot, up to `NB_MAX` (neighbour slot, pair index) with s > 0.
    pub nb: Vec<(u16, u32)>,
    pub cnt: Vec<u8>,
}
impl LepsScratch {
    pub fn new() -> Self {
        let n = super::scratch::MAX_PAIRS;
        LepsScratch { s: vec![0.0; n], ds: vec![0.0; n], c: vec![0.0; n],
                      nb: vec![(0, 0); MAX_ATOMS * NB_MAX], cnt: vec![0; MAX_ATOMS] }
    }
}
/// Empty buffers (no allocation), for `std::mem::take`.
impl Default for LepsScratch {
    fn default() -> Self {
        LepsScratch { s: Vec::new(), ds: Vec::new(), c: Vec::new(), nb: Vec::new(), cnt: Vec::new() }
    }
}

/// Tapered σ bond order B and dB/dr of an element pair at r (table r0,
/// `forces::taper_for` window); (0, 0) for noble pairs.
#[inline]
pub fn bond_b(st: &State, ei: usize, ej: usize, r: f64) -> (f64, f64) {
    let (_, r0, _, noble, _, _, _) = pair_params(st, ei, ej);
    if noble { return (0.0, 0.0); }
    let (ts, te) = super::forces::taper_for(st, ei, ej);
    pair::bond_order_sigma_tapered(r, r0, ts, te)
}

/// Exclusion switch s(B) and ds/dr given B and dB/dr.
#[inline]
pub fn excl_switch(b: f64, db: f64) -> (f64, f64) {
    let w = EXCL_BO_HI - EXCL_BO_LO;
    let (s, dsx) = pair::smoothstep01((b - EXCL_BO_LO) / w);
    (s, dsx / w * db)
}

#[inline]
fn push_nb(ls: &mut LepsScratch, a: usize, b: usize, p: usize) -> bool {
    let n = ls.cnt[a] as usize;
    if n >= NB_MAX { return false; }
    ls.nb[a * NB_MAX + n] = (b as u16, p as u32);
    ls.cnt[a] += 1;
    true
}

/// Fill s, ds per pair and the per-slot switch-neighbour lists, and clear
/// the dE/ds accumulators. Returns the number of list entries dropped at
/// `NB_MAX` (added to `st.overflow` by the caller).
pub fn excl_build(st: &State, pairs: &[(u16, u16)], geom: &[PairGeom], ls: &mut LepsScratch) -> u64 {
    for &k in &st.slots { ls.cnt[k] = 0; }
    let mut dropped = 0u64;
    for (p, &(i, j)) in pairs.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let (b, db) = bond_b(st, st.el_idx[i], st.el_idx[j], geom[p].r);
        let (s, ds) = if b > EXCL_BO_LO { excl_switch(b, db) } else { (0.0, 0.0) };
        ls.s[p] = s; ls.ds[p] = ds; ls.c[p] = 0.0;
        if s > 0.0 {
            dropped += !push_nb(ls, i, j, p) as u64;
            dropped += !push_nb(ls, j, i, p) as u64;
        }
    }
    dropped
}

/// Exclusion weight n of pair p = (i, j), and accumulate dE/ds of every
/// switch it depends on for a pair energy E = n·`e_n`.
pub fn excl_weight(ls: &mut LepsScratch, p: usize, i: usize, j: usize, e_n: f64) -> f64 {
    let s_ij = ls.s[p];
    // Common switch neighbours k: (pair i–k, pair j–k, s_ik, s_jk).
    let mut com = [(0u32, 0u32, 0.0f64, 0.0f64); NB_MAX];
    let mut nc = 0;
    let (ci, cj) = (ls.cnt[i] as usize, ls.cnt[j] as usize);
    for a in 0..ci {
        let (k, pik) = ls.nb[i * NB_MAX + a];
        if k as usize == j { continue; }
        for b in 0..cj {
            let (k2, pjk) = ls.nb[j * NB_MAX + b];
            if k2 == k {
                com[nc] = (pik, pjk, ls.s[pik as usize], ls.s[pjk as usize]);
                nc += 1;
                break;
            }
        }
    }
    let mut prod = 1.0;
    for q in &com[..nc] { prod *= 1.0 - q.2 * q.3; }
    let n = (1.0 - s_ij) * prod;
    if e_n != 0.0 {
        ls.c[p] -= e_n * prod;
        for q in 0..nc {
            let mut pm = 1.0 - s_ij;
            for (r, x) in com[..nc].iter().enumerate() { if r != q { pm *= 1.0 - x.2 * x.3; } }
            let (pik, pjk, sik, sjk) = com[q];
            ls.c[pik as usize] -= e_n * pm * sjk;
            ls.c[pjk as usize] -= e_n * pm * sik;
        }
    }
    n
}

/// Apply the accumulated dE/ds·ds/dr of every pair as a pair force; returns
/// the virial.
pub fn excl_forces(st: &mut State, pairs: &[(u16, u16)], geom: &[PairGeom], ls: &LepsScratch) -> f64 {
    let mut w = 0.0;
    for (p, &(i, j)) in pairs.iter().enumerate() {
        let g = ls.c[p] * ls.ds[p];
        if g == 0.0 { continue; }
        let PairGeom { dx, dy, dz, r, .. } = geom[p];
        w += apply_pair(st, i as usize, j as usize, [dx, dy, dz], r, g);
    }
    w
}

/// Minimum-image vector from slot i to slot j and its length (≥ 1 pm).
#[inline]
fn disp(st: &State, i: usize, j: usize) -> ([f64; 3], f64) {
    let (dx, dy, dz) = mic(
        st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ],
        st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1],
        st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2],
        st.width_pm, st.height_pm, st.depth_pm);
    let r = (dx*dx + dy*dy + dz*dz).max(1.0).sqrt();
    ([dx, dy, dz], r)
}

/// Apply g = dE/dr to (i, j) along d = r_j − r_i (no clamp); returns −r·g.
#[inline]
fn apply_pair(st: &mut State, i: usize, j: usize, d: [f64; 3], r: f64, g: f64) -> f64 {
    let (nx, ny, nz) = (d[0] / r, d[1] / r, d[2] / r);
    st.atoms[i*ATOM_STRIDE+6] += nx*g; st.atoms[i*ATOM_STRIDE+7] += ny*g; st.atoms[i*ATOM_STRIDE+8] += nz*g;
    st.atoms[j*ATOM_STRIDE+6] -= nx*g; st.atoms[j*ATOM_STRIDE+7] -= ny*g; st.atoms[j*ATOM_STRIDE+8] -= nz*g;
    -r * g
}

/// x = B(r)·e^{−α(r − r0)} of the tapered Morse and dx/dr. For r ≤ r0
/// (B ≡ 1) the exponent is clamped at `pair::MORSE_U_MIN` like the pair Morse.
#[inline]
pub fn arm_x(r: f64, r0: f64, al_pm: f64, ts: f64, te: f64) -> (f64, f64) {
    if r <= r0 {
        let u = al_pm * (r - r0);
        if u < pair::MORSE_U_MIN { return (libm::exp(-pair::MORSE_U_MIN), 0.0); }
        let x = libm::exp(-u);
        return (x, -al_pm * x);
    }
    let (b, db) = pair::bond_order_sigma_tapered(r, r0, ts, te);
    if b == 0.0 { return (0.0, 0.0); }
    let e = libm::exp(-al_pm * (r - r0));
    (b * e, (db - al_pm * b) * e)
}

/// Two-arm LEPS correction ΔV for arms (x, dx/dr, D_e) A–B and B–C and Sato
/// κ with dκ/dr_AB, dκ/dr_BC, dκ/dr_CA. Returns (ΔV, dΔV/dr_AB, dΔV/dr_BC,
/// dΔV/dr_CA); all zero when both exchange integrals vanish.
pub fn delta_v(a1: (f64, f64, f64), a2: (f64, f64, f64), kappa: f64, dk: [f64; 3]) -> (f64, [f64; 3]) {
    let am = (1.0 - kappa) / (1.0 + kappa);
    let dam = -2.0 / ((1.0 + kappa) * (1.0 + kappa));
    // (Q, J, dQ/dx, dJ/dx, dQ/dκ, dJ/dκ, V, dV/dx) per arm.
    let arm = |(x, _, de): (f64, f64, f64)| {
        let vm = de * (x * x - 2.0 * x);
        let vt = 0.5 * de * (x * x + 2.0 * x);
        let dvm = 2.0 * de * (x - 1.0);
        let dvt = de * (x + 1.0);
        (0.5 * (vm + am * vt), 0.5 * (vm - am * vt), 0.5 * (dvm + am * dvt), 0.5 * (dvm - am * dvt),
         0.5 * vt * dam, -0.5 * vt * dam, vm, dvm)
    };
    let (q1, j1, dq1, dj1, qk1, jk1, v1, dv1) = arm(a1);
    let (q2, j2, dq2, dj2, qk2, jk2, v2, dv2) = arm(a2);
    let d = j1 * j1 + j2 * j2 - j1 * j2;
    if d <= 0.0 { return (0.0, [0.0; 3]); }
    let s = d.sqrt();
    let dv = q1 + q2 - s - v1 - v2;
    let (pj1, pj2) = (-(2.0 * j1 - j2) / (2.0 * s), -(2.0 * j2 - j1) / (2.0 * s));
    let dx1 = dq1 + pj1 * dj1 - dv1;
    let dx2 = dq2 + pj2 * dj2 - dv2;
    let dkap = qk1 + qk2 + pj1 * jk1 + pj2 * jk2;
    (dv, [dx1 * a1.1 + dkap * dk[0], dx2 * a2.1 + dkap * dk[1], dkap * dk[2]])
}

/// Sato κ(cos θ_ABC) of middle element `eb` from the three distances (law
/// of cosines), and dκ/dr_AB, dκ/dr_BC, dκ/dr_CA.
#[inline]
pub fn kappa(sato: (f64, f64, f64), a: f64, b: f64, e: f64) -> (f64, [f64; 3]) {
    let (ks0, kang, cs) = sato;
    let c = (a * a + b * b - e * e) / (2.0 * a * b);
    let k = ks0 - kang * (c - cs) * (c - cs);
    if k <= 0.0 { return (0.0, [0.0; 3]); }
    let dkc = -2.0 * kang * (c - cs);
    let (dca, dcb, dce) = ((a * a - b * b + e * e) / (2.0 * a * a * b),
                           (b * b - a * a + e * e) / (2.0 * a * b * b), -e / (a * b));
    (k, [dkc * dca, dkc * dcb, dkc * dce])
}

/// Smooth LEPS correction over every middle atom and pair of arms (see the
/// module comment). Needs the CSR adjacency of the current call
/// (`scratch.pair_start` / `pair_nbr`). Returns (virial, PE).
pub fn accumulate(st: &mut State, pe_on: bool) -> (f64, f64) {
    // λ·morse_scale: the correction is built from the scaled pair Morse.
    let ms = st.morse_scale * st.cfg.leps_smooth;
    // T_X = Σ_k B_Xk over the pair-list neighbours of X.
    let mut tsum = [0.0f64; MAX_ATOMS];
    for si in 0..st.n_atoms {
        let x = st.slots[si];
        let (s0, s1) = (st.scratch.pair_start[x] as usize, st.scratch.pair_start[x + 1] as usize);
        let mut t = 0.0;
        for q in s0..s1 {
            let k = st.scratch.pair_nbr[q] as usize;
            let (_, r) = disp(st, x, k);
            t += bond_b(st, st.el_idx[x], st.el_idx[k], r).0;
        }
        tsum[x] = t;
    }
    let (mut w, mut pe) = (0.0, 0.0);
    for si in 0..st.n_atoms {
        let b = st.slots[si];
        let eb = st.el_idx[b];
        let sato = super::config::sato(st.cfg, eb);
        if sato.0 == 0.0 { continue; }
        let (s0, s1) = (st.scratch.pair_start[b] as usize, st.scratch.pair_start[b + 1] as usize);
        let mut arm = [(0usize, [0.0f64; 3], 0.0f64, 0.0f64); MAX_ARMS];
        let mut na = 0;
        for q in s0..s1 {
            if na >= MAX_ARMS { break; }
            let k = st.scratch.pair_nbr[q] as usize;
            let (d, r) = disp(st, b, k);
            let bk = bond_b(st, eb, st.el_idx[k], r).0;
            if bk <= 0.0 { continue; }
            arm[na] = (k, d, r, bk); na += 1;
        }
        let vb = st.reax[b * REAX_STRIDE];
        for x in 0..na {
            for y in (x + 1)..na {
                let (a, da, rab, bab) = arm[x];
                let (c, dc, rbc, bbc) = arm[y];
                let (ea, ec) = (st.el_idx[a], st.el_idx[c]);
                let (h, dh) = pair::smoothstep01((H_HI - (vb - (tsum[b] - bab - bbc))) / (H_HI - H_LO));
                if h == 0.0 { continue; }
                let (dac, rac) = disp(st, a, c);
                let (bac, dbac) = bond_b(st, ea, ec, rac);
                let (e, de) = pair::smoothstep01((E_AC_HI - bac) / E_AC_HI);
                if e == 0.0 { continue; }
                let (va, vc) = (st.reax[a * REAX_STRIDE], st.reax[c * REAX_STRIDE]);
                let (ga, dga) = pair::smoothstep01(((va - (tsum[a] - bab - bac)) - G_LO) / (G_HI - G_LO));
                if ga == 0.0 { continue; }
                let (gc, dgc) = pair::smoothstep01(((vc - (tsum[c] - bbc - bac)) - G_LO) / (G_HI - G_LO));
                if gc == 0.0 { continue; }
                let wgt = ga * gc * h * e;
                let (de1, r01, al1, _, _, _, _) = pair_params(st, eb, ea);
                let (de2, r02, al2, _, _, _, _) = pair_params(st, eb, ec);
                let (ts1, te1) = super::forces::taper_for(st, eb, ea);
                let (ts2, te2) = super::forces::taper_for(st, eb, ec);
                let (x1, dx1) = arm_x(rab, r01, al1 / 100.0, ts1, te1);
                let (x2, dx2) = arm_x(rbc, r02, al2 / 100.0, ts2, te2);
                let (kap, dk) = kappa(sato, rab, rbc, rac);
                let (dv, g) = delta_v((x1, dx1, de1), (x2, dx2, de2), kap, dk);
                if dv == 0.0 && g == [0.0; 3] { continue; }
                if pe_on { pe += ms * wgt * dv; }
                w += apply_pair(st, b, a, da, rab, ms * wgt * g[0]);
                w += apply_pair(st, b, c, dc, rbc, ms * wgt * g[1]);
                // dW/dr_AC through e(B_AC).
                let de_dr = de * (-1.0 / E_AC_HI) * dbac;
                w += apply_pair(st, a, c, dac, rac, ms * (wgt * g[2] + dv * ga * gc * h * de_dr));
                // Gates: f_X = v_X − Σ_{k ∉ triple} B_Xk, so dE/dr_Xk = −E·(∂W/∂f_X)·dB_Xk/dr.
                let gates = [
                    (a, b, c, dga / (G_HI - G_LO) * gc * h * e),
                    (c, a, b, dgc / (G_HI - G_LO) * ga * h * e),
                    (b, a, c, -dh / (H_HI - H_LO) * ga * gc * e),
                ];
                for (ctr, o1, o2, dwdf) in gates {
                    if dwdf == 0.0 { continue; }
                    let coef = -ms * dv * dwdf;
                    let (t0, t1) = (st.scratch.pair_start[ctr] as usize, st.scratch.pair_start[ctr + 1] as usize);
                    for q in t0..t1 {
                        let k = st.scratch.pair_nbr[q] as usize;
                        if k == o1 || k == o2 { continue; }
                        let (dk_, rk) = disp(st, ctr, k);
                        let (bk, dbk) = bond_b(st, st.el_idx[ctr], st.el_idx[k], rk);
                        if bk <= 0.0 || dbk == 0.0 { continue; }
                        w += apply_pair(st, ctr, k, dk_, rk, coef * dbk);
                    }
                }
            }
        }
    }
    (w, pe)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn delta_v_vanishes_with_one_arm_and_equals_minus_j_at_symmetry() {
        // One arm at x = 0: LEPS reduces to the other arm's tapered Morse.
        let (dv, g) = delta_v((0.0, 0.0, 458.0), (0.8, -0.01, 458.0), 0.15, [0.0; 3]);
        assert!(dv.abs() < 1e-12 && g[0] == 0.0, "{dv} {g:?}");
        // Symmetric arms: ΔV = −J = |J| > 0 (the H₃ barrier term).
        let x = 0.6;
        let (dv, _) = delta_v((x, 0.0, 458.0), (x, 0.0, 458.0), 0.15, [0.0; 3]);
        let vm = 458.0 * (x * x - 2.0 * x);
        let vt = 0.5 * 458.0 * (x * x + 2.0 * x);
        let j = 0.5 * (vm - (0.85 / 1.15) * vt);
        assert!((dv + j).abs() < 1e-9 && dv > 0.0, "{dv} vs {}", -j);
    }
    #[test]
    fn delta_v_gradient_matches_finite_differences() {
        // ΔV(r_ab, r_bc, r_ca) for an H₃-like triple, H–H table values.
        let (de, r0, al) = (458.39, 74.0, 0.0194);
        let f = |a: f64, b: f64, e: f64| {
            let (x1, d1) = arm_x(a, r0, al, 2.0, 2.4);
            let (x2, d2) = arm_x(b, r0, al, 2.0, 2.4);
            let (k, dk) = kappa((0.15, 0.08, -1.0), a, b, e);
            delta_v((x1, d1, de), (x2, d2, de), k, dk)
        };
        for &(a, b, e) in &[(93.0, 95.0, 180.0), (120.0, 80.0, 150.0), (150.0, 76.0, 140.0)] {
            let (_, g) = f(a, b, e);
            let h = 1e-5;
            let num = [(f(a + h, b, e).0 - f(a - h, b, e).0) / (2.0 * h),
                       (f(a, b + h, e).0 - f(a, b - h, e).0) / (2.0 * h),
                       (f(a, b, e + h).0 - f(a, b, e - h).0) / (2.0 * h)];
            for k in 0..3 { assert!((g[k] - num[k]).abs() < 1e-5 * (1.0 + num[k].abs()), "{a} {b} {e} k{k}: {} vs {}", g[k], num[k]); }
        }
    }
    #[test]
    fn excl_switch_is_zero_below_and_one_above_the_window() {
        assert_eq!(excl_switch(0.05, -1.0), (0.0, 0.0));
        assert_eq!(excl_switch(0.5, -1.0), (1.0, 0.0));
        let (s, ds) = excl_switch(0.15, -0.01);
        assert!((s - 0.5).abs() < 1e-12 && ds < 0.0);
    }
}
