// QAS physics — task 5.35 (G38): the old 3D-LEPS block split into its parts
// (diagnostics, `LepsBlock::Diag`) and the conservative entrance channel of
// `leps-cons` (`LepsBlock::Cons`). See docs/physics-leps-cons.md.
//
// The old block (`forces.rs`, `LepsBlock::Legacy`) acts on every triple
// A + B–C with A "free" (no non-noble partner above BO_ON), B–C above BO_ON,
// B with a Sato entry and r_AB < 1.8·r0_AB (2.5·r0 for H–H and F–F B–C). Its
// energy is E = V_LEPS(r_AB, r_BC, r_CA; κ(θ)) − V_M(r_BC), both on the
// untapered Morse (exponent clamped at u ≥ −1.15). Its force, written as
// pair forces g = dE/dr in the `forces.rs` convention, is
//   g_AB = −∂V_LEPS/∂r_AB,  g_CA = −∂V_LEPS/∂r_CA,
//   g_BC = −(∂V_LEPS/∂r_BC + dV_M/dr)   (r_BC > r0; −∂V_LEPS/∂r_BC below),
// all at fixed κ: the force of −V_LEPS − V_M, not of E.
// `Diag` applies the exact −∇E (`grad`) and/or the remainder F_old + ∇E on
// the A–B and C–A pairs (`nc_ab`) and on B–C (`nc_bc`), on the same triples.
use super::types::*;
use super::config::LepsBlock;

/// Minimum-image vector from slot i to slot j and its length (≥ 1 pm).
#[inline]
fn disp(st: &State, i: usize, j: usize) -> ([f64; 3], f64) {
    let (dx, dy, dz) = mic(
        st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ],
        st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1],
        st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2],
        st.width_pm, st.height_pm, st.depth_pm);
    let r = (dx*dx + dy*dy + dz*dz).sqrt().max(1.0);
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

/// Untapered Morse arm of the old block: x = e^{−max(u, −1.15)}, u = α(r − r0),
/// and dx/dr (0 inside the clamp; the old force uses −α·x there too).
#[inline]
fn arm(al_pm: f64, r: f64, r0: f64) -> (f64, f64, f64) {
    let u = al_pm * (r - r0);
    let x = libm::exp(-u.max(-1.15));
    (x, if u > -1.15 { -al_pm * x } else { 0.0 }, -al_pm * x)
}

/// One triple of the old block: energy, the old pair forces and the exact
/// gradient, as (g_AB, g_BC, g_CA) in the `forces.rs` pair convention.
pub struct OldTriple { pub e: f64, pub g_old: [f64; 3], pub g_grad: [f64; 3] }

/// The old block's energy and forces for distances (r_AB, r_BC, r_CA), cos θ
/// at B (as the block computes it), the three (D_e, r0, α in 1/pm) rows,
/// the Sato entry of B, and the BO_σ of B–C (its Morse subtraction).
pub fn old_triple(r: [f64; 3], cos_raw: f64, p: [(f64, f64, f64); 3], sato: (f64, f64, f64), bo_bc: f64) -> OldTriple {
    let (ks0, kang, cs) = sato;
    let cos_t = cos_raw.max(-0.9999).min(0.9999);
    let dcos = cos_t - cs;
    let ks_raw = ks0 - kang * dcos * dcos;
    let ks = ks_raw.max(0.0);
    let dks_dcos = if ks_raw > 0.0 && cos_raw > -0.9999 && cos_raw < 0.9999 { -2.0 * kang * dcos } else { 0.0 };
    // Per arm: q, j, dq/dx, dj/dx, dq/dκ, dj/dκ, dx/dr (exact), dx/dr (old).
    let d = 2.0 * (1.0 + ks);
    let mut a = [[0.0f64; 8]; 3];
    for k in 0..3 {
        let (de, r0, al) = p[k];
        let (x, dx, dx_old) = arm(al, r[k], r0);
        let vm = de * (x*x - 2.0*x);
        let vt = 0.5 * de * (x*x + 2.0*x);
        let dvm = de * (2.0*x - 2.0);
        let dvt = 0.5 * de * (2.0*x + 2.0);
        let q = ((1.0+ks)*vm + (1.0-ks)*vt) / d;
        let j = ((1.0+ks)*vm - (1.0-ks)*vt) / d;
        let dq = ((1.0+ks)*dvm + (1.0-ks)*dvt) / d;
        let dj = ((1.0+ks)*dvm - (1.0-ks)*dvt) / d;
        let kk = vt / ((1.0 + ks) * (1.0 + ks));
        a[k] = [q, j, dq, dj, -kk, kk, dx, dx_old];
    }
    let (j0, j1, j2) = (a[0][1], a[1][1], a[2][1]);
    let w2 = 0.5 * ((j0-j1).powi(2) + (j1-j2).powi(2) + (j2-j0).powi(2));
    let w = (w2 + 1e-12).sqrt();
    let wi = 1.0 / (2.0 * w);
    let dwj = [(2.0*j0 - j1 - j2) * wi, (2.0*j1 - j2 - j0) * wi, (2.0*j2 - j0 - j1) * wi];
    let v_leps = a[0][0] + a[1][0] + a[2][0] - w;
    let (de_bc, r0_bc, al_bc) = p[1];
    let (x_bc, dx_bc, _) = arm(al_bc, r[1], r0_bc);
    let v_m = de_bc * (x_bc*x_bc - 2.0*x_bc);
    let dvm_bc = de_bc * (2.0*x_bc - 2.0) * dx_bc;
    // ∂V_LEPS/∂κ and κ through cos θ (law of cosines, θ at B).
    let dv_dk: f64 = (0..3).map(|k| a[k][4] - dwj[k] * a[k][5]).sum();
    let (ra, rb, re) = (r[0], r[1], r[2]);
    let dc = [(ra*ra - rb*rb + re*re) / (2.0*ra*ra*rb), (rb*rb - ra*ra + re*re) / (2.0*ra*rb*rb), -re / (ra*rb)];
    let mut g_grad = [0.0; 3];
    let mut g_old = [0.0; 3];
    for k in 0..3 {
        let radial = a[k][2] - dwj[k] * a[k][3];
        g_grad[k] = radial * a[k][6] + dv_dk * dks_dcos * dc[k];
        g_old[k] = -(radial * a[k][7]).clamp(-F_MAX, F_MAX);
    }
    g_grad[1] -= dvm_bc;
    // Old B–C force: the Morse term `pair::morse_force` (= −dV/dr at BO_σ)
    // is subtracted from ∂V_LEPS/∂r_BC for a stretched bond, then clamped.
    let f_m = if r[1] > r0_bc { super::pair::morse_force(r[1], de_bc, r0_bc, al_bc, bo_bc, 1.0) } else { 0.0 };
    g_old[1] = (-((a[1][2] - dwj[1] * a[1][3]) * a[1][7] - f_m)).clamp(-F_MAX, F_MAX);
    OldTriple { e: v_leps - v_m, g_old, g_grad }
}

/// Loop over the old block's triples and gates (`forces.rs`), applying the
/// `Diag` split of its force. `bonded12`, `leps_pairs`, `pair_list` are the
/// pass-1 buffers of `accumulate_forces`. Returns (virial, PE).
pub fn diag(st: &mut State, pair_list: &[(u16, u16)], leps_pairs: &[u32], bonded12: &[bool],
            grad: bool, nc_ab: bool, nc_bc: bool, pe_on: bool) -> (f64, f64) {
    let (mut w_vir, mut pe) = (0.0, 0.0);
    let free_fast = super::forces::leps_free_from_pairs(st);
    for si in 0..st.n_atoms {
        let a = st.slots[si];
        let ea = st.el_idx[a];
        if st.el_table[ea * EL_STRIDE + 5] == 0.0 { continue; }
        if !atom_is_free(st, a, free_fast, bonded12) { continue; }
        for &p in leps_pairs {
            let (pi, pj) = pair_list[p as usize];
            let (pi, pj) = (pi as usize, pj as usize);
            for &(bb, bc) in &[(pi, pj), (pj, pi)] {
                if bb == a || bc == a { continue; }
                let Some((t, d)) = triple_at(st, a, bb, bc) else { continue };
                let tr = &t;
                if (tr.e).abs() < 1e-8 { continue; }
                let mut g = [0.0; 3];
                for k in 0..3 {
                    let nc = if k == 1 { nc_bc } else { nc_ab };
                    if grad { g[k] += tr.g_grad[k]; }
                    if nc { g[k] += tr.g_old[k] - tr.g_grad[k]; }
                }
                w_vir += apply_pair(st, a, bb, d[0], d[3][0], g[0]);
                w_vir += apply_pair(st, bb, bc, d[1], d[3][1], g[1]);
                w_vir += apply_pair(st, bc, a, d[2], d[3][2], g[2]);
                if pe_on && grad { pe += tr.e; }
            }
        }
    }
    (w_vir, pe)
}

/// The old block's free-atom test of slot `a`.
fn atom_is_free(st: &State, a: usize, free_fast: bool, bonded12: &[bool]) -> bool {
    if free_fast { return !bonded12[a]; }
    let ea = st.el_idx[a];
    !st.slots.iter().any(|&nb| {
        if nb == a { return false; }
        let (_, r0nb, _, noble_nb, _, _, _) = pair_params(st, ea, st.el_idx[nb]);
        if noble_nb { return false; }
        let (_, r) = disp(st, a, nb);
        bond_order_sigma(r, r0nb) > BO_ON
    })
}

/// The old block's triple (A = a, B = bb, C = bc) if it passes the block's
/// tests (Sato entry, non-noble A–B and C–A, cutoff); with the vectors
/// A→B, B→C, C→A and their lengths in `d[3]`.
fn triple_at(st: &State, a: usize, bb: usize, bc: usize) -> Option<(OldTriple, [[f64; 3]; 4])> {
    let (ea, eb, ec) = (st.el_idx[a], st.el_idx[bb], st.el_idx[bc]);
    let sato = super::config::sato(st.cfg, eb);
    if sato.0 == 0.0 { return None; }
    let (de_ab, r0_ab, al_ab, noble_ab, _, _, _) = pair_params(st, ea, eb);
    if noble_ab { return None; }
    let (dab, r_ab) = disp(st, a, bb);
    let cut = if (eb == 0 && ec == 0) || (eb == 4 && ec == 4) { 2.5 } else { 1.8 };
    if r_ab >= cut * r0_ab { return None; }
    let (de_bc, r0_bc, al_bc, _, _, _, _) = pair_params(st, eb, ec);
    let (de_ca, r0_ca, al_ca, noble_ca, _, _, _) = pair_params(st, ec, ea);
    if noble_ca { return None; }
    let (dbc, r_bc) = disp(st, bb, bc);
    let (dca, r_ca) = disp(st, bc, a);
    let cos = -(dab[0]*dbc[0] + dab[1]*dbc[1] + dab[2]*dbc[2]) / (r_ab * r_bc);
    let t = old_triple([r_ab, r_bc, r_ca], cos,
                       [(de_ab, r0_ab, al_ab / 100.0), (de_bc, r0_bc, al_bc / 100.0), (de_ca, r0_ca, al_ca / 100.0)],
                       sato, bond_order_sigma(r_bc, r0_bc));
    Some((t, [dab, dbc, dca, [r_ab, r_bc, r_ca]]))
}

/// Dispatch of a non-legacy `leps_block` (called by `accumulate_forces`).
pub fn accumulate(st: &mut State, pair_list: &[(u16, u16)], leps_pairs: &[u32], bonded12: &[bool], pe_on: bool) -> (f64, f64) {
    match st.cfg.leps_block {
        LepsBlock::Legacy => (0.0, 0.0),
        LepsBlock::Diag { grad, nc_ab, nc_bc } => diag(st, pair_list, leps_pairs, bonded12, grad, nc_ab, nc_bc, pe_on),
        LepsBlock::Cons { table } => cons(st, table, pe_on),
    }
}

// ── `leps-cons`: conservative entrance channel ─────────────────────────────
//
// For every middle atom B and every two neighbours A, C of B with tapered σ
// bond orders B_AB, B_BC > 0 (table r0, `cfg.taper`, as the overcoordination
// sum):
//   E = K(e_A, e_B, e_C) · W · B_AB · B_BC,
//   W = g(f_A) · g(f_C) · h(f_B) · e(B_AC),
// with the free valences f_X = valence − Σ B over the bonds of X outside the
// triple. g(f) = S((f − 0.5)/0.5)·S((1.75 − f)/0.5) is 1 for an end atom with
// one free valence (H, Cl, F, the O of OH) and 0 for none (the O of H₂O) or
// two (a bare O); h(f) = S((1.5 − f)/0.5) is 1 for a monovalent middle atom
// (H, Cl, F) and 0 for a bare O; e = S(1 − B_AC/0.5) is 0 once A and C bond.
// S is the C² smootherstep `pair::smoothstep01`. E is 0 at the reactants
// (B_AB = 0) and products (B_BC = 0) and smooth everywhere, so there is no PE
// step and no cutoff; the force is the exact −∇E (the B_AB·B_BC radial terms,
// de/dB_AC on A–C, and the gate derivatives as pair forces on every other
// bond of A, B and C). K < 0 lowers the barrier of A + B–C → A–B + C (the
// attraction of A towards B and the weakening of B–C that drive the old
// block's non-gradient force), K > 0 raises it.
const G_LO: f64 = 0.5;
const G_W: f64 = 0.5;
const G_HI: f64 = 1.75;
const H_HI: f64 = 1.5;
const H_W: f64 = 0.5;
const E_AC_HI: f64 = 0.5;
/// Most arms per middle atom (as `leps::MAX_ARMS`).
const MAX_ARMS: usize = 8;

/// K of the triple (e_A, e_B, e_C) from `table`, in either A/C order; 0 if absent.
#[inline]
pub fn table_k(table: &[(usize, usize, usize, f64)], ea: usize, eb: usize, ec: usize) -> f64 {
    for &(a, b, c, k) in table {
        if b == eb && ((a == ea && c == ec) || (a == ec && c == ea)) { return k; }
    }
    0.0
}

/// End-atom gate g(f) and dg/df.
#[inline]
pub fn gate_end(f: f64) -> (f64, f64) {
    let (s1, d1) = super::pair::smoothstep01((f - G_LO) / G_W);
    let (s2, d2) = super::pair::smoothstep01((G_HI - f) / G_W);
    (s1 * s2, (d1 * s2 - s1 * d2) / G_W)
}

/// The `leps-cons` term over every middle atom and pair of arms (see above).
/// Needs the CSR adjacency of the current call. Returns (virial, PE).
pub fn cons(st: &mut State, table: &[(usize, usize, usize, f64)], pe_on: bool) -> (f64, f64) {
    let ms = st.morse_scale;
    let mut tsum = [0.0f64; MAX_ATOMS];
    for si in 0..st.n_atoms {
        let x = st.slots[si];
        let (s0, s1) = (st.scratch.pair_start[x] as usize, st.scratch.pair_start[x + 1] as usize);
        let mut t = 0.0;
        for q in s0..s1 {
            let k = st.scratch.pair_nbr[q] as usize;
            let (_, r) = disp(st, x, k);
            t += super::leps::bond_b(st, st.el_idx[x], st.el_idx[k], r).0;
        }
        tsum[x] = t;
    }
    let (mut w, mut pe) = (0.0, 0.0);
    for si in 0..st.n_atoms {
        let b = st.slots[si];
        let eb = st.el_idx[b];
        if !table.iter().any(|t| t.1 == eb) { continue; }
        let (s0, s1) = (st.scratch.pair_start[b] as usize, st.scratch.pair_start[b + 1] as usize);
        let mut arm = [(0usize, [0.0f64; 3], 0.0f64, 0.0f64, 0.0f64); MAX_ARMS];
        let mut na = 0;
        for q in s0..s1 {
            if na >= MAX_ARMS { break; }
            let k = st.scratch.pair_nbr[q] as usize;
            let (d, r) = disp(st, b, k);
            let (bk, dbk) = super::leps::bond_b(st, eb, st.el_idx[k], r);
            if bk <= 0.0 { continue; }
            arm[na] = (k, d, r, bk, dbk); na += 1;
        }
        let vb = st.reax[b * REAX_STRIDE];
        for x in 0..na {
            for y in (x + 1)..na {
                let (a, da, rab, bab, dbab) = arm[x];
                let (c, dc, rbc, bbc, dbbc) = arm[y];
                let (ea, ec) = (st.el_idx[a], st.el_idx[c]);
                let kk = table_k(table, ea, eb, ec);
                if kk == 0.0 { continue; }
                let (h, dh) = super::pair::smoothstep01((H_HI - (vb - (tsum[b] - bab - bbc))) / H_W);
                if h == 0.0 { continue; }
                let (dac, rac) = disp(st, a, c);
                let (bac, dbac) = super::leps::bond_b(st, ea, ec, rac);
                let (e, de) = super::pair::smoothstep01((E_AC_HI - bac) / E_AC_HI);
                if e == 0.0 { continue; }
                let (va, vc) = (st.reax[a * REAX_STRIDE], st.reax[c * REAX_STRIDE]);
                let (ga, dga) = gate_end(va - (tsum[a] - bab - bac));
                if ga == 0.0 { continue; }
                let (gc, dgc) = gate_end(vc - (tsum[c] - bbc - bac));
                if gc == 0.0 { continue; }
                let kp = ms * kk * bab * bbc;
                let wgt = ga * gc * h * e;
                if pe_on { pe += kp * wgt; }
                w += apply_pair(st, b, a, da, rab, ms * kk * wgt * bbc * dbab);
                w += apply_pair(st, b, c, dc, rbc, ms * kk * wgt * bab * dbbc);
                // dW/dr_AC through e(B_AC).
                w += apply_pair(st, a, c, dac, rac, kp * ga * gc * h * de * (-1.0 / E_AC_HI) * dbac);
                // Gates: f_X = v_X − Σ_{k ∉ triple} B_Xk, so dE/dr_Xk = −E·(∂W/∂f_X)·dB_Xk/dr.
                let gates = [
                    (a, b, c, dga * gc * h * e),
                    (c, a, b, dgc * ga * h * e),
                    (b, a, c, -dh / H_W * ga * gc * e),
                ];
                for (ctr, o1, o2, dwdf) in gates {
                    if dwdf == 0.0 { continue; }
                    let coef = -kp * dwdf;
                    let (t0, t1) = (st.scratch.pair_start[ctr] as usize, st.scratch.pair_start[ctr + 1] as usize);
                    for q in t0..t1 {
                        let k = st.scratch.pair_nbr[q] as usize;
                        if k == o1 || k == o2 { continue; }
                        let (dk_, rk) = disp(st, ctr, k);
                        let (bk, dbk) = super::leps::bond_b(st, st.el_idx[ctr], st.el_idx[k], rk);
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
    fn table_lookup_is_a_c_order_free_and_gate_end_is_a_bump() {
        let t = [(3, 0, 0, -25.0), (0, 9, 9, -102.0)];
        assert_eq!((table_k(&t, 3, 0, 0), table_k(&t, 0, 0, 3), table_k(&t, 0, 0, 0), table_k(&t, 9, 0, 9)), (-25.0, -25.0, 0.0, 0.0));
        assert_eq!(table_k(&t, 9, 9, 0), -102.0);
        assert_eq!(gate_end(0.0), (0.0, 0.0));
        assert_eq!(gate_end(1.0), (1.0, 0.0));
        assert_eq!(gate_end(2.0), (0.0, 0.0));
        let (g, dg) = gate_end(1.5);
        assert!(g > 0.0 && g < 1.0 && dg < 0.0);
        let h = 1e-6;
        for f in [0.7, 1.4, 1.6] {
            let num = (gate_end(f + h).0 - gate_end(f - h).0) / (2.0 * h);
            assert!((gate_end(f).1 - num).abs() < 1e-6, "{f}");
        }
    }
    #[test]
    fn old_triple_gradient_matches_finite_differences_of_its_energy() {
        // H + H₂-like rows (D_e, r0, α/pm) and the H Sato entry, θ from the
        // law of cosines so the κ(θ) term is exercised.
        let p = [(458.39, 74.0, 0.0194); 3];
        let e = |r: [f64; 3]| {
            let cos = (r[0]*r[0] + r[1]*r[1] - r[2]*r[2]) / (2.0 * r[0] * r[1]);
            old_triple(r, cos, p, (0.15, 0.08, -1.0), 1.0).e
        };
        for r in [[150.0, 76.0, 200.0], [120.0, 80.0, 170.0], [160.0, 74.5, 230.0]] {
            let cos = (r[0]*r[0] + r[1]*r[1] - r[2]*r[2]) / (2.0 * r[0] * r[1]);
            let t = old_triple(r, cos, p, (0.15, 0.08, -1.0), 1.0);
            for k in 0..3 {
                let h = 1e-5;
                let (mut a, mut b) = (r, r);
                a[k] += h; b[k] -= h;
                let num = (e(a) - e(b)) / (2.0 * h);
                assert!((t.g_grad[k] - num).abs() < 1e-5 * (1.0 + num.abs()), "{r:?} k{k}: {} vs {num}", t.g_grad[k]);
            }
        }
        // Collinear (κ at its clamp, dκ = 0): the old A–B and C–A forces are
        // exactly the forces of −V_LEPS, the opposite of −∇E.
        let r = [150.0, 76.0, 226.0];
        let t = old_triple(r, -1.0, p, (0.15, 0.08, -1.0), 1.0);
        for k in [0, 2] { assert!((t.g_old[k] + t.g_grad[k]).abs() < 1e-12 * (1.0 + t.g_grad[k].abs()) && t.g_grad[k] != 0.0, "k{k}: {:?} {:?}", t.g_old, t.g_grad); }
    }
}
