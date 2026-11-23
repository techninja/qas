// QAS physics — pairwise force accumulation and cell pair list.
use super::types::*;
use super::pair;
use super::scratch::{MAX_PAIRS, PairGeom};

/// Fill `st.scratch.pair_list` with every pair within R_CUT, as (min, max)
/// slot, in cell-traversal order. Returns the number of pairs. Allocation-free:
/// the buffer holds MAX_PAIRS and each pair is pushed at most once.
pub fn cell_pair_list(st: &mut State) -> usize {
    let w = st.width_pm; let h = st.height_pm; let d_pm = st.depth_pm;
    let d = if d_pm > 0.0 { d_pm } else { R_CUT };
    const WORDS: usize = MAX_ATOMS / 64;
    const OFFSETS: [(i32,i32,i32); 27] = [
        (-1,-1,-1),(0,-1,-1),(1,-1,-1),
        (-1, 0,-1),(0, 0,-1),(1, 0,-1),
        (-1, 1,-1),(0, 1,-1),(1, 1,-1),
        (-1,-1, 0),(0,-1, 0),(1,-1, 0),
        (-1, 0, 0),(0, 0, 0),(1, 0, 0),
        (-1, 1, 0),(0, 1, 0),(1, 1, 0),
        (-1,-1, 1),(0,-1, 1),(1,-1, 1),
        (-1, 0, 1),(0, 0, 1),(1, 0, 1),
        (-1, 1, 1),(0, 1, 1),(1, 1, 1),
    ];
    let pairs = &mut st.scratch.pair_list;
    pairs.clear();
    let mut dropped = 0u64;
    let (nx, ny, nz) = (st.cell_list.nx as i32, st.cell_list.ny as i32, st.cell_list.nz as i32);
    for &i in &st.slots { for ww in 0..WORDS { st.cell_list.seen[i*WORDS+ww] = 0; } }
    for cz in 0..nz { for cy in 0..ny { for cx in 0..nx {
        let cell_a = (cx + cy*nx + cz*nx*ny) as usize;
        // With < 3 cells on an axis several offsets wrap to the same cell_b.
        // A repeat visit of (cell_a, cell_b) only meets pairs already marked
        // in `seen`, so it pushes nothing: skipping it keeps the pair list
        // and its order unchanged.
        let mut visited = [usize::MAX; 27];
        for (oi, &(ox,oy,oz)) in OFFSETS.iter().enumerate() {
            let bx = ((cx+ox).rem_euclid(nx)) as usize;
            let by = ((cy+oy).rem_euclid(ny)) as usize;
            let bz = ((cz+oz).rem_euclid(nz)) as usize;
            let cell_b = bx + by*st.cell_list.nx + bz*st.cell_list.nx*st.cell_list.ny;
            if visited[..oi].contains(&cell_b) { continue; }
            visited[oi] = cell_b;
            let mut ii = st.cell_list.head[cell_a];
            while ii >= 0 {
                let i = ii as usize;
                let mut jj = st.cell_list.head[cell_b];
                while jj >= 0 {
                    let j = jj as usize;
                    if i != j {
                        let (a, b) = if i < j { (i, j) } else { (j, i) };
                        let word = a * WORDS + b / 64;
                        let bit  = 1u64 << (b & 63);
                        if st.cell_list.seen[word] & bit == 0 {
                            st.cell_list.seen[word] |= bit;
                            let dx_raw = st.atoms[b*ATOM_STRIDE  ] - st.atoms[a*ATOM_STRIDE  ];
                            let dy_raw = st.atoms[b*ATOM_STRIDE+1] - st.atoms[a*ATOM_STRIDE+1];
                            let dz_raw = st.atoms[b*ATOM_STRIDE+2] - st.atoms[a*ATOM_STRIDE+2];
                            let dx = dx_raw - w*(dx_raw/w).round();
                            let dy = dy_raw - h*(dy_raw/h).round();
                            let dz = if d_pm > 0.0 { dz_raw - d*(dz_raw/d).round() } else { dz_raw };
                            if dx*dx + dy*dy + dz*dz < R_CUT*R_CUT {
                                // Capacity is every distinct pair, so this
                                // never drops; counted for completeness.
                                if pairs.len() < MAX_PAIRS { pairs.push((a as u16, b as u16)); }
                                else { dropped += 1; }
                            }
                        }
                    }
                    jj = st.cell_list.next[j];
                }
                ii = st.cell_list.next[i];
            }
        }
    }}}
    st.overflow += dropped;
    st.scratch.pair_list.len()
}

/// True when the Noble_Wall applies to an element pair: `cfg.noble_wall` is
/// set and either element has max valency 0 (element-table column 5).
#[inline]
fn noble_wall_pair(st: &State, ei: usize, ej: usize) -> bool {
    st.cfg.noble_wall
        && (st.el_table[ei * EL_STRIDE + 5] == 0.0 || st.el_table[ej * EL_STRIDE + 5] == 0.0)
}

/// Add every force term to `atoms[6..9]` of the active atoms.
///
/// Also sets `st.virial` = Σ r_ij·f_ij over the pair, overcoordination, LEPS,
/// and angle terms (Req 11.3) and, when `st.pe_on` is set, `st.pe` = the
/// potential energy. Both are summed in separate accumulators; no force value
/// or force arithmetic depends on them, so the dynamics are bit-identical
/// with or without the energy pass.
///
/// Virial convention: a pair force applied as `+n·f` on i and `−n·f` on j,
/// with n = (r_j − r_i)/r, contributes (r_i − r_j)·(n·f) = −r·f. Three-body
/// terms are written as sums of such pair forces (LEPS) or as Σ_k (r_k − r_B)·F_k
/// with minimum-image vectors (angles), which is equal because ΣF_k = 0.
pub fn accumulate_forces(st: &mut State) {
    let pe_on = st.pe_on;
    let mut w_vir = 0.0f64;
    let mut pe = 0.0f64;
    // Isotropic confinement — soft pressure toward domain center (k_iso=0 → pure PBC)
    if st.k_iso > 0.0 {
        let cx = st.width_pm * 0.5; let cy = st.height_pm * 0.5;
        for &i in &st.slots {
            let dx = st.atoms[i*ATOM_STRIDE  ] - cx;
            let dy = st.atoms[i*ATOM_STRIDE+1] - cy;
            let dz = st.atoms[i*ATOM_STRIDE+2];
            st.atoms[i*ATOM_STRIDE+6] -= st.k_iso * dx;
            st.atoms[i*ATOM_STRIDE+7] -= st.k_iso * dy;
            st.atoms[i*ATOM_STRIDE+8] -= st.k_iso * dz;
            // External field: energy ½k|d|² (so E_tot stays conserved), no
            // virial term (it is not an interatomic force).
            if pe_on { pe += 0.5 * st.k_iso * (dx*dx + dy*dy + dz*dz); }
        }
    }

    // Scratch buffers are moved out for the pass and restored at the end.
    let mut bo_sum = std::mem::take(&mut st.scratch.bo_sum);
    bo_sum.fill(0.0);

    // 1-2 / 1-3 exclusion bitset — built from BO(r) directly, no bond list needed.
    // Pass 1: mark 1-2 pairs (bo_s > BO_ON). Pass 2: mark 1-3 pairs.
    const WORDS: usize = MAX_ATOMS / 64;
    let mut excl = std::mem::take(&mut st.scratch.excl);
    excl.fill(0);
    let excl_set = |excl: &mut [u64], a: usize, b: usize| {
        excl[a * WORDS + b/64] |= 1u64 << (b & 63);
        excl[b * WORDS + a/64] |= 1u64 << (a & 63);
    };
    let excl_test = |excl: &[u64], a: usize, b: usize| -> bool {
        excl[a * WORDS + b/64] & (1u64 << (b & 63)) != 0
    };
    // Pre-build cell pair list for exclusion pass
    let pair_list = {
        let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
        st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d);
        cell_pair_list(st);
        std::mem::take(&mut st.scratch.pair_list)
    };
    // Positions are fixed for the whole call, so each pair's minimum-image
    // geometry is computed once here and reused by every pass below. The
    // expressions are the ones each pass used before (24.6), so all values
    // are bit-identical: r = sqrt(max(s, 1)) == sqrt(s).max(1) because sqrt is
    // correctly rounded, monotone and sqrt(1) = 1.
    let mut geom = std::mem::take(&mut st.scratch.pair_geom);
    let mut leps_pairs = std::mem::take(&mut st.scratch.leps_pairs);
    let mut bonded12 = std::mem::take(&mut st.scratch.bonded12);
    geom.clear(); leps_pairs.clear();
    for &k in &st.slots { bonded12[k] = false; }
    // Pass 1: 1-2 bonds from BO
    for (p, &(i, j)) in pair_list.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz_raw = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz_raw, st.width_pm, st.height_pm, st.depth_pm);
        let r2 = (dx*dx + dy*dy + dz*dz).max(1.0);
        let r  = r2.sqrt();
        geom.push(PairGeom { dx, dy, dz, r2, r, bo_s_tab: f64::NAN });
        let (_, r0, _, noble, _, _, _) = pair_params(st, ei, ej);
        // BO_σ test with the table r0, noble pairs included: the LEPS B–C
        // bond test (same r, same r0 in either orientation: mic(−d) = −mic(d)
        // and pair_params is symmetric).
        if bond_order_sigma(r, r0) > BO_ON {
            leps_pairs.push(p as u32);
            if !noble { excl_set(&mut excl[..], i, j); bonded12[i] = true; bonded12[j] = true; }
        }
    }
    // Pass 2: 1-3 pairs — any two atoms that share a common 1-2 neighbor.
    // For each active k in slot order, the first ≤ 8 pairs of k in pair-list
    // order whose exclusion bit is set at that moment (bits set by earlier k
    // included). The CSR adjacency lists each slot's pairs in pair-list order,
    // so this is the same selection as scanning the whole pair list per k.
    {
        let start = &mut st.scratch.pair_start;
        let nbr = &mut st.scratch.pair_nbr;
        start.fill(0);
        for &(i, j) in &pair_list { start[i as usize + 1] += 1; start[j as usize + 1] += 1; }
        for k in 0..MAX_ATOMS { start[k + 1] += start[k]; }
        // Fill with a running cursor per slot; afterwards start[k] is restored
        // by shifting (cursor[k] ends at start[k+1]).
        for &(i, j) in &pair_list {
            let (i, j) = (i as usize, j as usize);
            nbr[start[i] as usize] = j as u16; start[i] += 1;
            nbr[start[j] as usize] = i as u16; start[j] += 1;
        }
        for k in (1..=MAX_ATOMS).rev() { start[k] = start[k - 1]; }
        start[0] = 0;
        for k in 0..MAX_ATOMS {
            if !st.active[k] { continue; }
            let mut nb = [0usize; 8]; let mut nn = 0usize;
            for &o in &nbr[start[k] as usize..start[k + 1] as usize] {
                if nn >= 8 { break; }
                let o = o as usize;
                if excl_test(&excl, k, o) { nb[nn] = o; nn += 1; }
            }
            for a in 0..nn { for b in (a+1)..nn { excl_set(&mut excl[..], nb[a], nb[b]); } }
        }
    }

    for (p, &(i, j)) in pair_list.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (de_pt, r0_pt, al_pt, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
        let ovr = morse_override(st, i, j);
        let (de, r0, al) = ovr.unwrap_or((de_pt, r0_pt, al_pt));
        let PairGeom { dx, dy, dz, r2, r, .. } = geom[p];
        let nx = dx/r; let ny = dy/r; let nz = dz/r;
        let bo_s = if noble { 0.0 } else { bond_order_sigma(r, r0) };
        // Same value the overcoordination pass needs (table r0), unless a
        // Morse override replaced r0.
        if !noble && ovr.is_none() { geom[p].bo_s_tab = bo_s; }
        let bo   = if noble { 0.0 } else { bo_s + bond_order_pi(r, r_pi, p_bo3, p_bo4) };
        // Overcoordination sum: σ-only (π correction implicit); `valence-pi`
        // (G26) counts BO_σ + BO_π.
        // Under `morse-taper` the σ part is the tapered B (pair::bond_order_sigma_tapered),
        // so Δ has no step at the Pair_Cutoff either.
        let bo_v = if st.cfg.morse_taper && !noble {
            let (ts, te) = taper_for(st, ei, ej);
            pair::bond_order_sigma_tapered(r, r0, ts, te).0
                + if st.cfg.valence_pi { bo - bo_s } else { 0.0 }
        } else if st.cfg.valence_pi { bo } else { bo_s };
        bo_sum[i] += bo_v; bo_sum[j] += bo_v;
        let excluded = excl_test(&excl, i, j);
        let al_pm = al / 100.0;
        let f_morse = if bo_s > 1e-6 {
            if st.cfg.morse_taper {
                // G22+G23: −dV/dr of V = De(x² − 2x), x = BO_σ·S·e^{-u} (pair::morse_energy_taper).
                let (ts, te) = taper_for(st, ei, ej);
                (st.morse_scale * pair::morse_force_taper(r, de, r0, al_pm, ts, te)).clamp(-F_MAX, F_MAX)
            } else if st.cfg.conservative_bo {
                // D3: −dV/dr of the same V the PE below accumulates (BO_σ(r)).
                (st.morse_scale * pair::morse_force_conservative(r, de, r0, al_pm)).clamp(-F_MAX, F_MAX)
            } else {
                pair::morse_force(r, de, r0, al_pm, bo_s, st.morse_scale).clamp(-F_MAX, F_MAX)
            }
        } else if noble_wall_pair(st, ei, ej) {
            // D3a Noble_Wall (Req 10.3): Pauli half of the Morse split only,
            // covalent attraction 0 (BO_σ = 0). Off → 0, today's behaviour (Req 10.11).
            pair::morse_split(r, de, r0, al_pm, 0.0, st.morse_scale).0.clamp(-F_MAX, F_MAX)
        } else { 0.0 };
        let lj_w = if st.cfg.lj_smooth { pair::lj_weight(bo, excluded) }
                   else if excluded || bo >= BO_ON { 0.0 } else { 1.0 - bo };
        let el_i = el_params(st, i, ei);
        let el_j = el_params(st, j, ej);
        let (sig_ij, eps_ij) = pair::lj_mix(st.cfg.nb_set, &el_i, &el_j);
        // NOTE: lj_force is −dE/dr (repulsive > 0) but is added with + here, so
        // the legacy LJ term acts with inverted sign. Kept for golden parity.
        let f_lj = if lj_w > 0.0 {
            (pair::lj_force(r, sig_ij, eps_ij) * lj_w).clamp(-F_MAX, F_MAX)
        } else { 0.0 };
        let f_pair = (-f_morse + f_lj).clamp(-F_MAX, F_MAX);
        st.atoms[i*ATOM_STRIDE+6] += nx*f_pair; st.atoms[i*ATOM_STRIDE+7] += ny*f_pair; st.atoms[i*ATOM_STRIDE+8] += nz*f_pair;
        st.atoms[j*ATOM_STRIDE+6] -= nx*f_pair; st.atoms[j*ATOM_STRIDE+7] -= ny*f_pair; st.atoms[j*ATOM_STRIDE+8] -= nz*f_pair;
        w_vir -= r * f_pair;
        if pe_on {
            if bo_s > 1e-6 {
                pe += st.morse_scale * if st.cfg.morse_taper { let (ts, te) = taper_for(st, ei, ej); pair::morse_energy_taper(r, de, r0, al_pm, ts, te) }
                                       else { pair::morse_energy(r, de, r0, al_pm, bo_s) };
            }
            else if noble_wall_pair(st, ei, ej) {
                // Pauli energy De·e^{-2u} (linear below the u clamp), matching the force.
                pe += st.morse_scale * pair::morse_energy(r, de, r0, al_pm, 0.0);
            }
            // LJ sign quirk (NOTE above): the applied repulsive-positive force
            // is −lj_force·lj_w, the gradient of −lj_w·lj_energy. The energy
            // uses the force actually applied, so E_tot and P match the dynamics.
            if lj_w > 0.0 { pe -= lj_w * pair::lj_energy(r, sig_ij, eps_ij); }
        }
        let qi = st.atoms[i*ATOM_STRIDE+10]; let qj = st.atoms[j*ATOM_STRIDE+10];
        if qi != 0.0 && qj != 0.0 && !excl_test(&excl, i, j) {
            let f_c = (-pair::coulomb_force(r2, qi, qj)).clamp(-F_MAX, F_MAX);
            st.atoms[i*ATOM_STRIDE+6] += nx*f_c; st.atoms[i*ATOM_STRIDE+7] += ny*f_c; st.atoms[i*ATOM_STRIDE+8] += nz*f_c;
            st.atoms[j*ATOM_STRIDE+6] -= nx*f_c; st.atoms[j*ATOM_STRIDE+7] -= ny*f_c; st.atoms[j*ATOM_STRIDE+8] -= nz*f_c;
            w_vir -= r * f_c;
            if pe_on { pe += pair::coulomb_energy(r2, qi, qj); }
        }
    }

    // ReaxFF overcoordination. E_i = ko·Δ²/(1 + cs·Δ), Δ = max(ΣBO_σ − valence, 0);
    // dE_i/dΔ is the `dv` used for the force below.
    if pe_on {
        for &i in &st.slots {
            let (vi, ko, cs) = (st.reax[i*REAX_STRIDE], st.reax[i*REAX_STRIDE+1], st.reax[i*REAX_STRIDE+2]);
            let d = (bo_sum[i] - vi).max(0.0);
            if st.cfg.overcoord_linear { pe += pair::overcoord_linear_energy(d, ko, lin_delta(st, i)); }
            else if d > 1e-6 { pe += ko * d * d / (1.0 + cs * d); }
        }
    }
    for (p, &(i, j)) in pair_list.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (_, r0, _, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
        if noble { continue; }
        let PairGeom { dx, dy, dz, r, bo_s_tab, .. } = geom[p];
        let nx = dx/r; let ny = dy/r; let nz = dz/r;
        let bo = if bo_s_tab.is_nan() { bond_order_sigma(r, r0) } else { bo_s_tab };
        let dbo_dr = if st.cfg.valence_pi || st.cfg.morse_taper {
            // G26 `valence-pi`: Δ counts BO_σ + BO_π, so the gradient carries
            // dBO_π/dr too. `morse-taper`: σ part is the tapered B.
            let (bs, ds) = if st.cfg.morse_taper {
                { let (ts, te) = taper_for(st, ei, ej); pair::bond_order_sigma_tapered(r, r0, ts, te) }
            } else {
                (bo, if r <= r0 || bo == 0.0 { 0.0 } else { -2.0 * ABO * ((r - r0) / r0) / r0 * bo })
            };
            let (bp, dp) = if st.cfg.valence_pi {
                (bond_order_pi(r, r_pi, p_bo3, p_bo4), pair::bond_order_pi_deriv(r, r_pi, p_bo3, p_bo4))
            } else { (0.0, 0.0) };
            if bs + bp < 1e-4 { continue; }
            ds + dp
        } else {
            if bo < 1e-4 { continue; }
            if r <= r0 { 0.0 } else {
                let s = (r - r0) / r0;
                -2.0 * ABO * s / r0 * bo
            }
        };
        let vi_i = st.reax[i*REAX_STRIDE  ]; let ko_i = st.reax[i*REAX_STRIDE+1]; let cs_i = st.reax[i*REAX_STRIDE+2];
        let vi_j = st.reax[j*REAX_STRIDE  ]; let ko_j = st.reax[j*REAX_STRIDE+1]; let cs_j = st.reax[j*REAX_STRIDE+2];
        let di = (bo_sum[i] - vi_i).max(0.0);
        let dj = (bo_sum[j] - vi_j).max(0.0);
        let (dv_i, dv_j) = if st.cfg.overcoord_linear {
            (pair::overcoord_linear_de(di, ko_i, lin_delta(st, i)), pair::overcoord_linear_de(dj, ko_j, lin_delta(st, j)))
        } else {
            (if di > 1e-6 { ko_i * di * (2.0 + cs_i*di) / (1.0 + cs_i*di).powi(2) } else { 0.0 },
             if dj > 1e-6 { ko_j * dj * (2.0 + cs_j*dj) / (1.0 + cs_j*dj).powi(2) } else { 0.0 })
        };
        let f_over = if st.cfg.overcoord_inner && r < r0 {
            // G7/D4: BO_σ ≡ 1 inside r0, so dbo_dr = 0 there and the explicit
            // restoring term supplies the push (repulsive, hence negated).
            let d_ij = di + dj;
            if pe_on { pe += pair::overcoord_inner_energy(r, r0, d_ij, pair::K_OVER_IN); }
            let f_in = (-pair::overcoord_inner_force(r, r0, d_ij, pair::K_OVER_IN)).clamp(-F_MAX, F_MAX);
            // `valence-pi`: dBO_π/dr is nonzero inside r0, so keep that gradient too.
            if st.cfg.valence_pi { (f_in + (dv_i + dv_j) * dbo_dr).clamp(-F_MAX, F_MAX) } else { f_in }
        } else {
            ((dv_i + dv_j) * dbo_dr).clamp(-F_MAX, F_MAX)
        };
        st.atoms[i*ATOM_STRIDE+6] += nx*f_over; st.atoms[i*ATOM_STRIDE+7] += ny*f_over; st.atoms[i*ATOM_STRIDE+8] += nz*f_over;
        st.atoms[j*ATOM_STRIDE+6] -= nx*f_over; st.atoms[j*ATOM_STRIDE+7] -= ny*f_over; st.atoms[j*ATOM_STRIDE+8] -= nz*f_over;
        w_vir -= r * f_over;
    }

    // 24.5 many-body add-ons (off unless enabled): O–O single/double blend
    // and the H–O–H valence-angle bonus. They read the CSR adjacency above.
    if st.cfg.oo_single.0 > 0.0 {
        let (w, e) = super::manybody::oo_blend(st, &pair_list, pe_on);
        w_vir += w; if pe_on { pe += e; }
    }
    if st.cfg.hoh_bonus.0 > 0.0 {
        let (w, e) = super::manybody::hoh_bonus(st, pe_on);
        w_vir += w; if pe_on { pe += e; }
    }

    // 3D-LEPS exchange surface
    {
        let sato = |el: usize| -> (f64, f64, f64) {
            match el {
                0 => (0.15, 0.08, -1.0000), // H
                1 => (0.18, 0.25, -0.3333), // C
                2 => (0.18, 0.25, -0.2870), // N
                3 => (0.18, 0.25, -0.2505), // O
                4 => (0.15, 0.08, -1.0000), // F — back-attack, same geometry as H
                _ => (0.00, 0.00,  0.0000),
            }
        };
        let qj_fn = |de: f64, al_pm: f64, r: f64, r0: f64, ks: f64| -> (f64, f64, f64) {
            let u  = (al_pm * (r - r0)).max(-1.15);
            let x  = libm::exp(-u);
            let vm = de * (x*x - 2.0*x);
            let vt = 0.5 * de * (x*x + 2.0*x);
            let d  = 2.0 * (1.0 + ks);
            let q  = ((1.0+ks)*vm + (1.0-ks)*vt) / d;
            let j  = ((1.0+ks)*vm - (1.0-ks)*vt) / d;
            let dvm_dx = de * (2.0*x - 2.0);
            let dvt_dx = 0.5 * de * (2.0*x + 2.0);
            let dj_dr  = ((1.0+ks)*dvm_dx - (1.0-ks)*dvt_dx) / d * (-al_pm * x);
            (q, j, dj_dr)
        };
        let dq_dr_fn = |de: f64, al_pm: f64, r: f64, r0: f64, ks: f64| -> f64 {
            let u  = (al_pm * (r - r0)).max(-1.15);
            let x  = libm::exp(-u);
            let dvm_dx = de * (2.0*x - 2.0);
            let dvt_dx = 0.5 * de * (2.0*x + 2.0);
            ((1.0+ks)*dvm_dx + (1.0-ks)*dvt_dx) / (2.0*(1.0+ks)) * (-al_pm * x)
        };
        let n = st.n_atoms;
        let free_fast = leps_free_from_pairs(st);
        for si in 0..n {
            let a  = st.slots[si];
            let ea = st.el_idx[a];
            if st.el_table[ea * EL_STRIDE + 5] == 0.0 { continue; }
            let a_is_free = if free_fast { !bonded12[a] } else { !st.slots.iter().any(|&nb| {
                if nb == a { return false; }
                let enb = st.el_idx[nb];
                let (_, r0nb, _, noble_nb, _, _, _) = pair_params(st, ea, enb);
                if noble_nb { return false; }
                let dx = st.atoms[nb*ATOM_STRIDE  ] - st.atoms[a*ATOM_STRIDE  ];
                let dy = st.atoms[nb*ATOM_STRIDE+1] - st.atoms[a*ATOM_STRIDE+1];
                let dz = st.atoms[nb*ATOM_STRIDE+2] - st.atoms[a*ATOM_STRIDE+2];
                let (dx,dy,dz) = mic(dx,dy,dz,st.width_pm,st.height_pm,st.depth_pm);
                let r = (dx*dx+dy*dy+dz*dz).sqrt().max(1.0);
                bond_order_sigma(r, r0nb) > BO_ON
            }) };
            if !a_is_free { continue; }
            // Find bonded pairs (bb-bc) via BO threshold: `leps_pairs` holds
            // exactly the pair-list entries that pass it, in pair-list order,
            // so skipping the rest drops only iterations that did `continue`.
            for &p in &leps_pairs {
                let (pi, pj) = pair_list[p as usize];
                let (pi, pj) = (pi as usize, pj as usize);
                for &(bb, bc) in &[(pi,pj),(pj,pi)] {
                    if bb == a || bc == a { continue; }
                    let (ks0_b, ks_ang_b, cos_ts_b) = sato(st.el_idx[bb]);
                    if ks0_b == 0.0 { continue; }
                    let eb = st.el_idx[bb];
                    let (de_ab, r0_ab, al_ab, noble_ab, _, _, _) = pair_params(st, ea, eb);
                    if noble_ab { continue; }
                    if noble_ab { continue; }
                    let dxab_raw = st.atoms[bb*ATOM_STRIDE  ] - st.atoms[a*ATOM_STRIDE  ];
                    let dyab_raw = st.atoms[bb*ATOM_STRIDE+1] - st.atoms[a*ATOM_STRIDE+1];
                    let dzab     = st.atoms[bb*ATOM_STRIDE+2] - st.atoms[a*ATOM_STRIDE+2];
                    let (dxab, dyab, dzab) = mic(dxab_raw, dyab_raw, dzab, st.width_pm, st.height_pm, st.depth_pm);
                    let r_ab = (dxab*dxab + dyab*dyab + dzab*dzab).sqrt().max(1.0);
                    // Cutoff: 1.8×r0 for most bonds; 2.5× for H-H and F-F
                    // (needed for O•+H₂ and F•+H₂ reactions at safe molecule separation)
                    let leps_cutoff = if (eb == 0 && st.el_idx[bc] == 0)
                        || (eb == 4 && st.el_idx[bc] == 4) { 2.5 } else { 1.8 };
                    if r_ab >= leps_cutoff * r0_ab { continue; }
                    let ec = st.el_idx[bc];
                    let (de_bc, r0_bc, al_bc, _, _, _, _) = pair_params(st, eb, ec);
                    let (de_ca, r0_ca, al_ca, noble_ca, _, _, _) = pair_params(st, ec, ea);
                    if noble_ca { continue; }
                    let dxbc_raw = st.atoms[bc*ATOM_STRIDE  ] - st.atoms[bb*ATOM_STRIDE  ];
                    let dybc_raw = st.atoms[bc*ATOM_STRIDE+1] - st.atoms[bb*ATOM_STRIDE+1];
                    let dzbc     = st.atoms[bc*ATOM_STRIDE+2] - st.atoms[bb*ATOM_STRIDE+2];
                    let (dxbc, dybc, dzbc) = mic(dxbc_raw, dybc_raw, dzbc, st.width_pm, st.height_pm, st.depth_pm);
                    let r_bc = (dxbc*dxbc + dybc*dybc + dzbc*dzbc).sqrt().max(1.0);
                    let dxca_raw = st.atoms[a*ATOM_STRIDE  ] - st.atoms[bc*ATOM_STRIDE  ];
                    let dyca_raw = st.atoms[a*ATOM_STRIDE+1] - st.atoms[bc*ATOM_STRIDE+1];
                    let dzca     = st.atoms[a*ATOM_STRIDE+2] - st.atoms[bc*ATOM_STRIDE+2];
                    let (dxca, dyca, dzca) = mic(dxca_raw, dyca_raw, dzca, st.width_pm, st.height_pm, st.depth_pm);
                    let r_ca = (dxca*dxca + dyca*dyca + dzca*dzca).sqrt().max(1.0);
                    let nab_x = dxab/r_ab; let nab_y = dyab/r_ab; let nab_z = dzab/r_ab;
                    let nbc_x = dxbc/r_bc; let nbc_y = dybc/r_bc; let nbc_z = dzbc/r_bc;
                    let nca_x = dxca/r_ca; let nca_y = dyca/r_ca; let nca_z = dzca/r_ca;
                    let cos_t = ((-nab_x)*nbc_x + (-nab_y)*nbc_y + (-nab_z)*nbc_z).max(-0.9999).min(0.9999);
                    let dcos = cos_t - cos_ts_b;
                    let ks   = (ks0_b - ks_ang_b * dcos * dcos).max(0.0);
                    let al_ab_pm = al_ab / 100.0;
                    let al_bc_pm = al_bc / 100.0;
                    let al_ca_pm = al_ca / 100.0;
                    let (q_ab, j_ab, dj_ab) = qj_fn(de_ab, al_ab_pm, r_ab, r0_ab, ks);
                    let (q_bc, j_bc, dj_bc) = qj_fn(de_bc, al_bc_pm, r_bc, r0_bc, ks);
                    let (q_ca, j_ca, dj_ca) = qj_fn(de_ca, al_ca_pm, r_ca, r0_ca, ks);
                    let w2 = 0.5 * ((j_ab-j_bc).powi(2) + (j_bc-j_ca).powi(2) + (j_ca-j_ab).powi(2));
                    let w  = (w2 + 1e-12).sqrt();
                    let wi = 1.0 / (2.0 * w);
                    let u_bc = (al_bc_pm * (r_bc - r0_bc)).max(-1.15);
                    let x_bc = libm::exp(-u_bc);
                    let v_morse_bc = de_bc * (x_bc*x_bc - 2.0*x_bc);
                    let v_leps = q_ab + q_bc + q_ca - w;
                    if (v_leps - v_morse_bc).abs() < 1e-8 { continue; }
                    // Delta-LEPS: subtract the two-body B-C Morse gradient so LEPS only
                    // contributes the exchange correction on top of the existing Morse loop.
                    // Only subtract when r_bc > r0_bc (stretched bond); at compression the
                    // Morse is repulsive and LEPS should remain repulsive.
                    let bo_s_bc = bond_order_sigma(r_bc, r0_bc);
                    let f_morse_bc_2body = if r_bc > r0_bc {
                        pair::morse_force(r_bc, de_bc, r0_bc, al_bc_pm, bo_s_bc, 1.0)
                    } else { 0.0 };
                    let f_ab = -(dq_dr_fn(de_ab, al_ab_pm, r_ab, r0_ab, ks) - (2.0*j_ab - j_bc - j_ca) * wi * dj_ab).clamp(-F_MAX, F_MAX);
                    let f_bc_leps = dq_dr_fn(de_bc, al_bc_pm, r_bc, r0_bc, ks) - (2.0*j_bc - j_ca - j_ab) * wi * dj_bc;
                    let f_bc = (-(f_bc_leps - f_morse_bc_2body)).clamp(-F_MAX, F_MAX);
                    let f_ca = -(dq_dr_fn(de_ca, al_ca_pm, r_ca, r0_ca, ks) - (2.0*j_ca - j_ab - j_bc) * wi * dj_ca).clamp(-F_MAX, F_MAX);
                    st.atoms[a*ATOM_STRIDE+6]  += nab_x*f_ab - nca_x*f_ca;
                    st.atoms[a*ATOM_STRIDE+7]  += nab_y*f_ab - nca_y*f_ca;
                    st.atoms[a*ATOM_STRIDE+8]  += nab_z*f_ab - nca_z*f_ca;
                    st.atoms[bb*ATOM_STRIDE+6] -= nab_x*f_ab - nbc_x*f_bc;
                    st.atoms[bb*ATOM_STRIDE+7] -= nab_y*f_ab - nbc_y*f_bc;
                    st.atoms[bb*ATOM_STRIDE+8] -= nab_z*f_ab - nbc_z*f_bc;
                    st.atoms[bc*ATOM_STRIDE+6] += nca_x*f_ca - nbc_x*f_bc;
                    st.atoms[bc*ATOM_STRIDE+7] += nca_y*f_ca - nbc_y*f_bc;
                    st.atoms[bc*ATOM_STRIDE+8] += nca_z*f_ca - nbc_z*f_bc;
                    // The three LEPS forces are pair forces on (a,bb), (bb,bc), (bc,a).
                    w_vir -= r_ab*f_ab + r_bc*f_bc + r_ca*f_ca;
                    // Delta-LEPS energy: V_LEPS − V_Morse(B–C), which → 0 as A
                    // leaves. Approximate: the force omits dκ/dθ and the 2-body
                    // subtraction is applied only for r_bc > r0_bc.
                    if pe_on { pe += v_leps - v_morse_bc; }
                }
            }
        }
    }

    // UFF cosine angle forces — BO-gated (LAMMPS f7/f8 analogue)
    for a in 0..st.n_angles {
        let ci   = st.angles[a*ANGLE_STRIDE  ] as usize;
        let ji   = st.angles[a*ANGLE_STRIDE+1] as usize;
        let ki   = st.angles[a*ANGLE_STRIDE+2] as usize;
        let p = pair::AngleParams {
            cos0:  st.angles[a*ANGLE_STRIDE+3],
            sin2:  st.angles[a*ANGLE_STRIDE+4],
            kth:   st.angles[a*ANGLE_STRIDE+5],
            r0_ba: st.angles[a*ANGLE_STRIDE+6], // pm — equilibrium B-A bond length
            r0_bc: st.angles[a*ANGLE_STRIDE+7], // pm — equilibrium B-C bond length
        };
        if !st.active[ci] || !st.active[ji] || !st.active[ki] { continue; }
        let (jx, jy, jz) = mic(
            st.atoms[ji*ATOM_STRIDE  ] - st.atoms[ci*ATOM_STRIDE  ],
            st.atoms[ji*ATOM_STRIDE+1] - st.atoms[ci*ATOM_STRIDE+1],
            st.atoms[ji*ATOM_STRIDE+2] - st.atoms[ci*ATOM_STRIDE+2],
            st.width_pm, st.height_pm, st.depth_pm,
        );
        let (kx, ky, kz) = mic(
            st.atoms[ki*ATOM_STRIDE  ] - st.atoms[ci*ATOM_STRIDE  ],
            st.atoms[ki*ATOM_STRIDE+1] - st.atoms[ci*ATOM_STRIDE+1],
            st.atoms[ki*ATOM_STRIDE+2] - st.atoms[ci*ATOM_STRIDE+2],
            st.width_pm, st.height_pm, st.depth_pm,
        );
        // Gate by bond order — angle force vanishes as bonds break (None)
        let Some([fj, fc, fk]) = pair::angle_forces([jx, jy, jz], [0.0; 3], [kx, ky, kz], &p)
            else { continue; };
        st.atoms[ji*ATOM_STRIDE+6] += fj[0]; st.atoms[ji*ATOM_STRIDE+7] += fj[1]; st.atoms[ji*ATOM_STRIDE+8] += fj[2];
        st.atoms[ki*ATOM_STRIDE+6] += fk[0]; st.atoms[ki*ATOM_STRIDE+7] += fk[1]; st.atoms[ki*ATOM_STRIDE+8] += fk[2];
        st.atoms[ci*ATOM_STRIDE+6] += fc[0];
        st.atoms[ci*ATOM_STRIDE+7] += fc[1];
        st.atoms[ci*ATOM_STRIDE+8] += fc[2];
        // Σ_k (r_k − r_B)·F_k with B = centre: j and k are already minimum-imaged.
        w_vir += jx*fj[0] + jy*fj[1] + jz*fj[2] + kx*fk[0] + ky*fk[1] + kz*fk[2];
        if pe_on { pe += pair::angle_energy([jx, jy, jz], [0.0; 3], [kx, ky, kz], &p); }
    }
    st.virial = w_vir;
    if pe_on { st.pe = pe; }
    st.scratch.pair_list = pair_list;
    st.scratch.bo_sum = bo_sum;
    st.scratch.excl = excl;
    st.scratch.pair_geom = geom;
    st.scratch.leps_pairs = leps_pairs;
    st.scratch.bonded12 = bonded12;
}

/// Minimum-image distance below which `cell_pair_list` is guaranteed to
/// list a pair (and, capped at R_CUT, every listed pair is closer than R_CUT).
///
/// `CellList::rebuild_from` cuts each periodic axis of extent e = max(L, R_CUT)
/// into n = ceil(e/R_CUT) cells of width R_CUT, the last one only
/// e − (n−1)·R_CUT wide. With n ≤ 3 every cell neighbours every other, so all
/// pairs are visited. With n ≥ 4, two atoms whose cells differ by ≥ 2 have a
/// whole cell between them, so any pair closer than the narrowest cell is
/// visited. Pairs across the periodic seam next to a narrow last cell can be
/// missed at shorter range (pre-existing; not changed by 24.6).
pub fn pair_list_complete_r(st: &State) -> f64 {
    let axis = |len: f64, n: usize| -> f64 {
        if n <= 3 { return f64::INFINITY; }
        let e = len.max(R_CUT);
        (e - (n - 1) as f64 * R_CUT).min(R_CUT)
    };
    let cl = &st.cell_list;
    let rz = if st.depth_pm > 0.0 { axis(st.depth_pm, cl.nz) } else { f64::INFINITY };
    axis(st.width_pm, cl.nx).min(axis(st.height_pm, cl.ny)).min(rz)
}

/// True when the LEPS free-atom test ("no non-noble atom with BO_σ > BO_ON",
/// scanned over all slots) can be read from the pass-1 `bonded12` flags,
/// which only see `pair_list`. That holds when no non-noble pair-table entry
/// has BO_σ > BO_ON at `pair_list_complete_r` (BO_σ is non-increasing in r),
/// so every pair that passes the test is in the pair list. Otherwise the
/// caller falls back to the full scan. Needs the cell list built for the
/// current box (as `accumulate_forces` does first).
pub fn leps_free_from_pairs(st: &State) -> bool {
    let r_c = pair_list_complete_r(st);
    if r_c == f64::INFINITY { return true; }
    for a in 0..N_ELEMENTS {
        for b in a..N_ELEMENTS {
            let (_, r0, _, noble, _, _, _) = pair_params(st, a, b);
            if !noble && bond_order_sigma(r_c, r0) > BO_ON { return false; }
        }
    }
    true
}
/// `morse-taper` window of an element pair: `cfg.taper_hh` for H–H when set
/// (end > start), else `cfg.taper`.
#[inline]
pub fn taper_for(st: &State, ei: usize, ej: usize) -> (f64, f64) {
    let t = st.cfg.taper_hh;
    if ei == 0 && ej == 0 && t.1 > t.0 { t } else { st.cfg.taper }
}
/// `overcoord-linear` onset width δ of the atom in `slot` (H has its own).
#[inline]
fn lin_delta(st: &State, slot: usize) -> f64 {
    if st.el_idx[slot] == 0 { st.cfg.over_lin_delta_h } else { st.cfg.over_lin_delta }
}
/// Non-bonded parameters of the atom in `slot` (element `el`): the per-atom
/// LJ σ/ε cached at load, and the UFF x1/D1 columns of the element table.
#[inline]
fn el_params(st: &State, slot: usize, el: usize) -> pair::ElParams {
    pair::ElParams {
        sigma:   st.atoms[slot*ATOM_STRIDE+12],
        epsilon: st.atoms[slot*ATOM_STRIDE+11],
        x1:      st.el_table[el*EL_STRIDE + EL_UFF_X1],
        d1:      st.el_table[el*EL_STRIDE + EL_UFF_D1],
    }
}
