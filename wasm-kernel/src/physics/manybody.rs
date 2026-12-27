// QAS physics — many-body add-ons of the T24 second fix round (task 24.5).
//
// Both terms are off unless the active `KernelConfig` enables them, and both
// read bond orders as the tapered σ BO of `pair::bond_order_sigma_tapered`
// (table r0, `cfg.taper` window), the B the `morse-taper` overcoordination
// sum uses. Neighbours come from the CSR adjacency `accumulate_forces` builds
// in its 1-3 exclusion pass (`scratch.pair_start` / `pair_nbr`), so the
// terms see exactly the pair list. Neither term changes the BO_ON tests
// (exclusion, `bonded12`, `leps_pairs`), so the LEPS free-atom shortcut
// (`forces::leps_free_from_pairs`) is unaffected. Allocation-free.
//
// Pair-force convention as in `forces.rs`: `f_pair = dE/dr` is applied as
// +n·f on i and −n·f on j with n = (r_j − r_i)/r, virial −r·f.
use super::types::*;
use super::pair;

const EL_H: usize = 0;
const EL_N: usize = 2;
const EL_O: usize = 3;
/// cos 104.5°, the gas-phase H–O–H angle.
pub const HOH_COS0: f64 = -0.250_380_004_054_441_6;
/// Most bonded neighbours per centre the terms consider (as the 1-3 pass).
const MAX_NB: usize = 8;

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

/// Tapered σ BO of an element pair at r and dB/dr; (0, 0) for noble pairs.
#[inline]
fn tapered_b(st: &State, ei: usize, ej: usize, r: f64) -> (f64, f64) {
    let (_, r0, _, noble, _, _, _) = pair_params(st, ei, ej);
    if noble { return (0.0, 0.0); }
    let (ts, te) = super::forces::taper_for(st, ei, ej);
    pair::bond_order_sigma_tapered(r, r0, ts, te)
}

/// Apply `f_pair = dE/dr` to (i, j) along d = r_j − r_i; returns the virial −r·f.
#[inline]
fn apply_pair(st: &mut State, i: usize, j: usize, d: [f64; 3], r: f64, f: f64) -> f64 {
    let f = f.clamp(-F_MAX, F_MAX);
    let (nx, ny, nz) = (d[0] / r, d[1] / r, d[2] / r);
    st.atoms[i*ATOM_STRIDE+6] += nx*f; st.atoms[i*ATOM_STRIDE+7] += ny*f; st.atoms[i*ATOM_STRIDE+8] += nz*f;
    st.atoms[j*ATOM_STRIDE+6] -= nx*f; st.atoms[j*ATOM_STRIDE+7] -= ny*f; st.atoms[j*ATOM_STRIDE+8] -= nz*f;
    -r * f
}

/// `hoh-bonus`: for every O with H neighbours a, b, E = −E_s·B_a·B_b·G(cos θ)
/// ([`pair::hoh_bonus_energy`]). It is the HO–H vs O–H bond-energy difference
/// a pair potential cannot hold (real D0: HO–H 499, O–H 428 kJ/mol), and it is
/// a valence-angle term for runtime-formed water (G28). Returns (virial, PE).
pub fn hoh_bonus(st: &mut State, pe_on: bool) -> (f64, f64) {
    let (e_s, k2, c0) = st.cfg.hoh_bonus;
    let (mut w, mut pe) = (0.0, 0.0);
    for si in 0..st.n_atoms {
        let k = st.slots[si];
        if st.el_idx[k] != EL_O { continue; }
        let mut nb = [(0usize, [0.0f64; 3], 0.0f64, 0.0f64, 0.0f64); MAX_NB];
        let mut nn = 0;
        let (s0, s1) = (st.scratch.pair_start[k] as usize, st.scratch.pair_start[k + 1] as usize);
        for q in s0..s1 {
            if nn >= MAX_NB { break; }
            let j = st.scratch.pair_nbr[q] as usize;
            if st.el_idx[j] != EL_H { continue; }
            let (d, r) = disp(st, k, j);
            let (b, db) = tapered_b(st, EL_O, EL_H, r);
            if b <= 0.0 { continue; }
            nb[nn] = (j, d, r, b, db); nn += 1;
        }
        for x in 0..nn {
            for y in (x + 1)..nn {
                let (ja, da, ra, ba, dba) = nb[x];
                let (jb, db_, rb, bb, dbb) = nb[y];
                let (fa, fb) = pair::hoh_bonus_forces(da, ra, ba, dba, db_, rb, bb, dbb, e_s, c0, k2);
                for c in 0..3 {
                    let (fa_c, fb_c) = (fa[c].clamp(-F_MAX, F_MAX), fb[c].clamp(-F_MAX, F_MAX));
                    st.atoms[ja*ATOM_STRIDE+6+c] += fa_c;
                    st.atoms[jb*ATOM_STRIDE+6+c] += fb_c;
                    st.atoms[k*ATOM_STRIDE+6+c] -= fa_c + fb_c;
                    w += da[c]*fa_c + db_[c]*fb_c;
                }
                if pe_on { pe += pair::hoh_bonus_energy(da, db_, ba, bb, e_s, c0, k2); }
            }
        }
    }
    (w, pe)
}

/// `oo-blend`: the O–O pair energy is f_i·f_j·V_D + (1 − f_i·f_j)·V_S, V_D the
/// table O=O Morse (what the pair loop already applies) and V_S the O–O single
/// bond `cfg.oo_single` = (De, r0, α in 1/Å, window w), both `pair::morse_energy_taper`,
/// f = [`pair::oo_free_valence`] of each O's σ bond order to atoms other than
/// its partner. So O₂ keeps 498 kJ/mol while HO–OH, HO–O and O–O–O get the
/// single bond. This pass adds ΔE = (1 − F)(V_S − V_D) and its gradient: the
/// radial term on (i, j) and, through f_i, a pair force on every other bonded
/// neighbour of i (and of j). Pairs with a scene Morse override (seeded bonds
/// with their own De/r0/α) are left to the pair loop. Returns (virial, PE).
pub fn oo_blend(st: &mut State, pair_list: &[(u16, u16)], pe_on: bool) -> (f64, f64) {
    let alt = st.cfg.oo_single;
    blend(st, pair_list, pe_on, EL_O, alt, false)
}

/// `val-pi` `nn_triple` (task 5.32, G43): the N–N pair energy is
/// V_S + F·(V_T − V_S), V_S the table N–N single bond (hydrazine, 163 kJ/mol,
/// what the pair loop applies), V_T the N≡N Morse `cfg.nn_triple`, F = f_i·f_j
/// the N free valences ([`pair::oo_free_valence`] of each N's tapered σ bond
/// order to atoms other than its partner, window w). A bare N₂ (F = 1) has
/// the triple well; once either N carries about one more bond (hydrazine,
/// N₂ + N₂ → N₄) the pair is the single bond, so aggregation pays the
/// triple-bond energy. Unlike `oo_blend`, scene Morse seeds of N–N pairs do
/// not exempt a pair (the pair loop ignores them under `nn_triple`). Same
/// gradient as `oo_blend`. Returns (virial, PE).
pub fn nn_blend(st: &mut State, pair_list: &[(u16, u16)], pe_on: bool) -> (f64, f64) {
    let alt = st.cfg.nn_triple;
    blend(st, pair_list, pe_on, EL_N, alt, true)
}

/// `val-pi` (`valence_pi` under the O–O blend): `out[i]` = Σ_k B_ik of every
/// O slot (tapered σ, table r0, over the CSR adjacency), the sum `oo_blend`
/// builds for its free valences.
pub fn o_bsum(st: &State, out: &mut [f64]) {
    for si in 0..st.n_atoms {
        let i = st.slots[si];
        if st.el_idx[i] != EL_O { continue; }
        let (s0, s1) = (st.scratch.pair_start[i] as usize, st.scratch.pair_start[i + 1] as usize);
        let mut s = 0.0;
        for q in s0..s1 {
            let k = st.scratch.pair_nbr[q] as usize;
            let (_, r) = disp(st, i, k);
            s += tapered_b(st, EL_O, st.el_idx[k], r).0;
        }
        out[i] = s;
    }
}

/// `val-pi` O–O π weight of pair (i, j) at distance r: (F, f_i, df_i/do_i,
/// f_j, df_j/do_j), F = f_i·f_j the `oo_blend` double-bond fraction,
/// f = [`pair::oo_free_valence`] of o_i = Σ_{k≠j} B_ik (`bsum` from [`o_bsum`]).
#[inline]
pub fn oo_pi_weight(st: &State, bsum: &[f64], i: usize, j: usize, r: f64) -> (f64, f64, f64, f64, f64) {
    let ww = st.cfg.oo_single.3;
    let b_ij = tapered_b(st, EL_O, EL_O, r).0;
    let (fi, dfi) = pair::oo_free_valence((bsum[i] - b_ij).max(0.0), ww);
    let (fj, dfj) = pair::oo_free_valence((bsum[j] - b_ij).max(0.0), ww);
    (fi * fj, fi, dfi, fj, dfj)
}

/// `val-pi`: apply dE/dr_ck = `a`·dB_ck/dr to every neighbour k ≠ `partner`
/// of O slot `c` (pair-force convention of [`apply_pair`]); returns the virial.
pub fn oo_pi_cross(st: &mut State, c: usize, partner: usize, a: f64) -> f64 {
    if a == 0.0 { return 0.0; }
    let mut w = 0.0;
    let (s0, s1) = (st.scratch.pair_start[c] as usize, st.scratch.pair_start[c + 1] as usize);
    for q in s0..s1 {
        let k = st.scratch.pair_nbr[q] as usize;
        if k == partner { continue; }
        let (dk, rk) = disp(st, c, k);
        let (b, db) = tapered_b(st, EL_O, st.el_idx[k], rk);
        if b <= 0.0 || db == 0.0 { continue; }
        w += apply_pair(st, c, k, dk, rk, a * db);
    }
    w
}

/// Shared body of [`oo_blend`] and [`nn_blend`] for like pairs of element
/// `el`: ΔE = W·(V_A − V_T), V_T the table Morse of the pair, V_A the `alt`
/// Morse (De, r0, α in 1/Å, window w), both `pair::morse_energy_taper`, and
/// W = F (`alt_when_free`, the N≡N case) or 1 − F (the O–O single case),
/// F = f_i·f_j. Under `oo_blend` pairs with a scene Morse override are left
/// to the pair loop. The O–O arithmetic is the pre-5.32 `oo_blend` body.
fn blend(st: &mut State, pair_list: &[(u16, u16)], pe_on: bool, el: usize, alt: (f64, f64, f64, f64),
         alt_when_free: bool) -> (f64, f64) {
    let (de_s, r0_s, al_s, ww) = alt;
    let al_s = al_s / 100.0;
    let (ts, te) = st.cfg.taper;
    let (de_d, r0_d, al_d, _, _, _, _) = pair_params(st, el, el);
    let al_d = al_d / 100.0;
    let r_max = te * r0_d.max(r0_s);
    let ms = st.morse_scale;
    // Σ_k B_ik of every `el` atom (tapered σ, table r0, non-noble neighbours).
    let mut bsum = [0.0f64; MAX_ATOMS];
    for si in 0..st.n_atoms {
        let i = st.slots[si];
        if st.el_idx[i] != el { continue; }
        let (s0, s1) = (st.scratch.pair_start[i] as usize, st.scratch.pair_start[i + 1] as usize);
        let mut s = 0.0;
        for q in s0..s1 {
            let k = st.scratch.pair_nbr[q] as usize;
            let (_, r) = disp(st, i, k);
            s += tapered_b(st, el, st.el_idx[k], r).0;
        }
        bsum[i] = s;
    }
    let (mut w, mut pe) = (0.0, 0.0);
    for &(i, j) in pair_list {
        let (i, j) = (i as usize, j as usize);
        if st.el_idx[i] != el || st.el_idx[j] != el { continue; }
        let (d, r) = disp(st, i, j);
        if r >= r_max || (!alt_when_free && morse_override(st, i, j).is_some()) { continue; }
        let b_ij = tapered_b(st, el, el, r).0;
        let (fi, dfi) = pair::oo_free_valence((bsum[i] - b_ij).max(0.0), ww);
        let (fj, dfj) = pair::oo_free_valence((bsum[j] - b_ij).max(0.0), ww);
        let big_f = fi * fj;
        let wt = if alt_when_free { big_f } else { 1.0 - big_f };
        if wt <= 0.0 { continue; }
        let v_d = ms * pair::morse_energy_taper(r, de_d, r0_d, al_d, ts, te);
        let v_s = ms * pair::morse_energy_taper(r, de_s, r0_s, al_s, ts, te);
        let f_d = ms * pair::morse_force_taper(r, de_d, r0_d, al_d, ts, te);
        let f_s = ms * pair::morse_force_taper(r, de_s, r0_s, al_s, ts, te);
        if pe_on { pe += wt * (v_s - v_d); }
        // dΔE/dr_ij at fixed f (−dV/dr = F_x).
        w += apply_pair(st, i, j, d, r, wt * (f_d - f_s));
        // ∂ΔE/∂o_i = ∓(V_A − V_T)·f_j·df_i, then dE/dr_ik = that · dB_ik/dr.
        let (gi, gj) = if alt_when_free { ((v_s - v_d) * fj * dfi, (v_s - v_d) * fi * dfj) }
                       else { (-(v_s - v_d) * fj * dfi, -(v_s - v_d) * fi * dfj) };
        for (c, a_c) in [(i, gi), (j, gj)] {
            if a_c == 0.0 { continue; }
            let partner = if c == i { j } else { i };
            let (s0, s1) = (st.scratch.pair_start[c] as usize, st.scratch.pair_start[c + 1] as usize);
            for q in s0..s1 {
                let k = st.scratch.pair_nbr[q] as usize;
                if k == partner { continue; }
                let (dk, rk) = disp(st, c, k);
                let (b, db) = tapered_b(st, el, st.el_idx[k], rk);
                if b <= 0.0 || db == 0.0 { continue; }
                w += apply_pair(st, c, k, dk, rk, a_c * db);
            }
        }
    }
    (w, pe)
}
