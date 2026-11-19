// QAS physics — pairwise force accumulation and cell pair list.
use super::types::*;

pub fn cell_pair_list(st: &mut State) -> Vec<(usize, usize)> {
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
    let mut pairs: Vec<(usize,usize)> = Vec::with_capacity(st.n_atoms * 8);
    let (nx, ny, nz) = (st.cell_list.nx as i32, st.cell_list.ny as i32, st.cell_list.nz as i32);
    for &i in &st.slots { for ww in 0..WORDS { st.cell_list.seen[i*WORDS+ww] = 0; } }
    for cz in 0..nz { for cy in 0..ny { for cx in 0..nx {
        let cell_a = (cx + cy*nx + cz*nx*ny) as usize;
        for &(ox,oy,oz) in &OFFSETS {
            let bx = ((cx+ox).rem_euclid(nx)) as usize;
            let by = ((cy+oy).rem_euclid(ny)) as usize;
            let bz = ((cz+oz).rem_euclid(nz)) as usize;
            let cell_b = bx + by*st.cell_list.nx + bz*st.cell_list.nx*st.cell_list.ny;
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
                                pairs.push((a, b));
                            }
                        }
                    }
                    jj = st.cell_list.next[j];
                }
                ii = st.cell_list.next[i];
            }
        }
    }}}
    pairs
}

pub fn accumulate_forces(st: &mut State) {
    let slots = st.slots.clone();

    // Isotropic confinement — soft pressure toward domain center (k_iso=0 → pure PBC)
    if st.k_iso > 0.0 {
        let cx = st.width_pm * 0.5; let cy = st.height_pm * 0.5;
        for &i in &slots {
            let dx = st.atoms[i*ATOM_STRIDE  ] - cx;
            let dy = st.atoms[i*ATOM_STRIDE+1] - cy;
            let dz = st.atoms[i*ATOM_STRIDE+2];
            st.atoms[i*ATOM_STRIDE+6] -= st.k_iso * dx;
            st.atoms[i*ATOM_STRIDE+7] -= st.k_iso * dy;
            st.atoms[i*ATOM_STRIDE+8] -= st.k_iso * dz;
        }
    }

    let mut bo_sum = vec![0.0f64; MAX_ATOMS];

    // 1-2 / 1-3 exclusion bitset — built from BO(r) directly, no bond list needed.
    // Pass 1: mark 1-2 pairs (bo_s > BO_ON). Pass 2: mark 1-3 pairs.
    const WORDS: usize = MAX_ATOMS / 64;
    let mut excl = vec![0u64; MAX_ATOMS * WORDS];
    let excl_set = |excl: &mut Vec<u64>, a: usize, b: usize| {
        excl[a * WORDS + b/64] |= 1u64 << (b & 63);
        excl[b * WORDS + a/64] |= 1u64 << (a & 63);
    };
    let excl_test = |excl: &Vec<u64>, a: usize, b: usize| -> bool {
        excl[a * WORDS + b/64] & (1u64 << (b & 63)) != 0
    };
    // Pre-build cell pair list for exclusion pass
    let pair_list = {
        let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
        st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d);
        cell_pair_list(st)
    };
    // Pass 1: 1-2 bonds from BO
    for &(i, j) in &pair_list {
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (_, r0, _, noble, _, _, _) = pair_params(st, ei, ej);
        if noble { continue; }
        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz_raw = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz_raw, st.width_pm, st.height_pm, st.depth_pm);
        let r = (dx*dx+dy*dy+dz*dz).sqrt().max(1.0);
        if bond_order_sigma(r, r0) > BO_ON { excl_set(&mut excl, i, j); }
    }
    // Pass 2: 1-3 pairs — any two atoms that share a common 1-2 neighbor
    for k in 0..MAX_ATOMS {
        if !st.active[k] { continue; }
        // collect neighbors of k
        let mut nb = [0usize; 8]; let mut nn = 0usize;
        for &(i, j) in &pair_list {
            if nn >= 8 { break; }
            if i == k && excl_test(&excl, i, j) { nb[nn] = j; nn += 1; }
            else if j == k && excl_test(&excl, i, j) { nb[nn] = i; nn += 1; }
        }
        for a in 0..nn { for b in (a+1)..nn { excl_set(&mut excl, nb[a], nb[b]); } }
    }

    for &(i, j) in &pair_list {
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (de_pt, r0_pt, al_pt, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
        let (de, r0, al) = morse_override(st, i, j).unwrap_or((de_pt, r0_pt, al_pt));
        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz     = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r2 = (dx*dx + dy*dy + dz*dz).max(1.0);
        let r  = r2.sqrt();
        let nx = dx/r; let ny = dy/r; let nz = dz/r;
        let bo_s = if noble { 0.0 } else { bond_order_sigma(r, r0) };
        let bo   = if noble { 0.0 } else { bo_s + bond_order_pi(r, r_pi, p_bo3, p_bo4) };
        bo_sum[i] += bo_s; bo_sum[j] += bo_s; // overcoord uses σ-only (π correction implicit)
        let excluded = excl_test(&excl, i, j);
        let al_pm = al / 100.0;
        let f_morse = if bo_s > 1e-6 {
            let u  = (al_pm * (r - r0)).max(-1.15);
            let eu = (-u).exp();
            (2.0 * al_pm * de * st.morse_scale * eu * (eu - bo_s)).clamp(-F_MAX, F_MAX)
        } else { 0.0 };
        let lj_w = if excluded || bo >= BO_ON { 0.0 } else { 1.0 - bo };
        let eps_i = st.atoms[i*ATOM_STRIDE+11]; let eps_j = st.atoms[j*ATOM_STRIDE+11];
        let sig_i = st.atoms[i*ATOM_STRIDE+12]; let sig_j = st.atoms[j*ATOM_STRIDE+12];
        let sig_ij = (sig_i + sig_j) * 0.5;
        let eps_ij = (eps_i * eps_j).sqrt();
        let f_lj = if lj_w > 0.0 && r < sig_ij * 3.5 {
            let safe = r.max(sig_ij * 0.7);
            let sr = sig_ij / safe; let sr6 = sr.powi(6);
            ((4.0 * eps_ij / safe) * (12.0*sr6*sr6 - 6.0*sr6) * lj_w).clamp(-F_MAX, F_MAX)
        } else { 0.0 };
        let f_pair = (-f_morse + f_lj).clamp(-F_MAX, F_MAX);
        st.atoms[i*ATOM_STRIDE+6] += nx*f_pair; st.atoms[i*ATOM_STRIDE+7] += ny*f_pair; st.atoms[i*ATOM_STRIDE+8] += nz*f_pair;
        st.atoms[j*ATOM_STRIDE+6] -= nx*f_pair; st.atoms[j*ATOM_STRIDE+7] -= ny*f_pair; st.atoms[j*ATOM_STRIDE+8] -= nz*f_pair;
        let qi = st.atoms[i*ATOM_STRIDE+10]; let qj = st.atoms[j*ATOM_STRIDE+10];
        if qi != 0.0 && qj != 0.0 && !excl_test(&excl, i, j) {
            let f_c = (-(K_COUL * qi * qj) / ((r2 + 400.0) * r)).clamp(-F_MAX, F_MAX);
            st.atoms[i*ATOM_STRIDE+6] += nx*f_c; st.atoms[i*ATOM_STRIDE+7] += ny*f_c; st.atoms[i*ATOM_STRIDE+8] += nz*f_c;
            st.atoms[j*ATOM_STRIDE+6] -= nx*f_c; st.atoms[j*ATOM_STRIDE+7] -= ny*f_c; st.atoms[j*ATOM_STRIDE+8] -= nz*f_c;
        }
    }

    // ReaxFF overcoordination
    for &(i, j) in &pair_list {
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (_, r0, _, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
        if noble { continue; }
        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz     = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r = (dx*dx + dy*dy + dz*dz).sqrt().max(1.0);
        let nx = dx/r; let ny = dy/r; let nz = dz/r;
        let bo = bond_order_sigma(r, r0);
        if bo < 1e-4 { continue; }
        let dbo_dr = if r <= r0 { 0.0 } else {
            let s = (r - r0) / r0;
            -2.0 * ABO * s / r0 * bo
        };
        let vi_i = st.reax[i*REAX_STRIDE  ]; let ko_i = st.reax[i*REAX_STRIDE+1]; let cs_i = st.reax[i*REAX_STRIDE+2];
        let vi_j = st.reax[j*REAX_STRIDE  ]; let ko_j = st.reax[j*REAX_STRIDE+1]; let cs_j = st.reax[j*REAX_STRIDE+2];
        let di = (bo_sum[i] - vi_i).max(0.0);
        let dj = (bo_sum[j] - vi_j).max(0.0);
        let dv_i = if di > 1e-6 { ko_i * di * (2.0 + cs_i*di) / (1.0 + cs_i*di).powi(2) } else { 0.0 };
        let dv_j = if dj > 1e-6 { ko_j * dj * (2.0 + cs_j*dj) / (1.0 + cs_j*dj).powi(2) } else { 0.0 };
        let f_over = ((dv_i + dv_j) * dbo_dr).clamp(-F_MAX, F_MAX);
        st.atoms[i*ATOM_STRIDE+6] += nx*f_over; st.atoms[i*ATOM_STRIDE+7] += ny*f_over; st.atoms[i*ATOM_STRIDE+8] += nz*f_over;
        st.atoms[j*ATOM_STRIDE+6] -= nx*f_over; st.atoms[j*ATOM_STRIDE+7] -= ny*f_over; st.atoms[j*ATOM_STRIDE+8] -= nz*f_over;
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
            let x  = (-u).exp();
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
            let x  = (-u).exp();
            let dvm_dx = de * (2.0*x - 2.0);
            let dvt_dx = 0.5 * de * (2.0*x + 2.0);
            ((1.0+ks)*dvm_dx + (1.0-ks)*dvt_dx) / (2.0*(1.0+ks)) * (-al_pm * x)
        };
        let n = st.n_atoms;
        let slots = st.slots.clone();
        for si in 0..n {
            let a  = slots[si];
            let ea = st.el_idx[a];
            if st.el_table[ea * EL_STRIDE + 5] == 0.0 { continue; }
            let a_is_free = !slots.iter().any(|&nb| {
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
            });
            if !a_is_free { continue; }
            // Find bonded pairs (bb-bc) via BO threshold
            for &(pi, pj) in &pair_list {
                for &(bb, bc) in &[(pi,pj),(pj,pi)] {
                    if bb == a || bc == a { continue; }
                    let eb = st.el_idx[bb];
                    let (_, r0bb, _, _, _, _, _) = pair_params(st, eb, st.el_idx[bc]);
                    let dxbb = st.atoms[bc*ATOM_STRIDE  ] - st.atoms[bb*ATOM_STRIDE  ];
                    let dybb = st.atoms[bc*ATOM_STRIDE+1] - st.atoms[bb*ATOM_STRIDE+1];
                    let dzbb = st.atoms[bc*ATOM_STRIDE+2] - st.atoms[bb*ATOM_STRIDE+2];
                    let (dxbb,dybb,dzbb) = mic(dxbb,dybb,dzbb,st.width_pm,st.height_pm,st.depth_pm);
                    let rbb = (dxbb*dxbb+dybb*dybb+dzbb*dzbb).sqrt().max(1.0);
                    if bond_order_sigma(rbb, r0bb) <= BO_ON { continue; }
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
                    let x_bc = (-u_bc).exp();
                    let v_morse_bc = de_bc * (x_bc*x_bc - 2.0*x_bc);
                    let v_leps = q_ab + q_bc + q_ca - w;
                    if (v_leps - v_morse_bc).abs() < 1e-8 { continue; }
                    // Delta-LEPS: subtract the two-body B-C Morse gradient so LEPS only
                    // contributes the exchange correction on top of the existing Morse loop.
                    // Only subtract when r_bc > r0_bc (stretched bond); at compression the
                    // Morse is repulsive and LEPS should remain repulsive.
                    let bo_s_bc = bond_order_sigma(r_bc, r0_bc);
                    let f_morse_bc_2body = if r_bc > r0_bc {
                        2.0 * al_bc_pm * de_bc * x_bc * (x_bc - bo_s_bc)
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
                }
            }
        }
    }

    // UFF cosine angle forces — BO-gated (LAMMPS f7/f8 analogue)
    for a in 0..st.n_angles {
        let ci   = st.angles[a*ANGLE_STRIDE  ] as usize;
        let ji   = st.angles[a*ANGLE_STRIDE+1] as usize;
        let ki   = st.angles[a*ANGLE_STRIDE+2] as usize;
        let cos0 = st.angles[a*ANGLE_STRIDE+3];
        let sin2 = st.angles[a*ANGLE_STRIDE+4];
        let kth  = st.angles[a*ANGLE_STRIDE+5];
        let r0_ba = st.angles[a*ANGLE_STRIDE+6]; // pm — equilibrium B-A bond length
        let r0_bc = st.angles[a*ANGLE_STRIDE+7]; // pm — equilibrium B-C bond length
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
        let rj = (jx*jx+jy*jy+jz*jz).sqrt().max(20.0);
        let rk = (kx*kx+ky*ky+kz*kz).sqrt().max(20.0);
        // Gate by bond order — angle force vanishes as bonds break
        let bo_ba = bond_order_sigma(rj, r0_ba);
        let bo_bc = bond_order_sigma(rk, r0_bc);
        let gate  = bo_ba * bo_bc;
        if gate < 1e-6 { continue; }
        let ux = jx/rj; let uy = jy/rj; let uz = jz/rj;
        let vx = kx/rk; let vy = ky/rk; let vz = kz/rk;
        let cos_t = (ux*vx+uy*vy+uz*vz).max(-0.9999).min(0.9999);
        let k_eff = gate * if sin2 < 1e-6 { kth } else { kth / sin2 * (cos_t - cos0) };
        let fjx = -k_eff*(vx-cos_t*ux)/rj; let fjy = -k_eff*(vy-cos_t*uy)/rj; let fjz = -k_eff*(vz-cos_t*uz)/rj;
        let fkx = -k_eff*(ux-cos_t*vx)/rk; let fky = -k_eff*(uy-cos_t*vy)/rk; let fkz = -k_eff*(uz-cos_t*vz)/rk;
        st.atoms[ji*ATOM_STRIDE+6] += fjx; st.atoms[ji*ATOM_STRIDE+7] += fjy; st.atoms[ji*ATOM_STRIDE+8] += fjz;
        st.atoms[ki*ATOM_STRIDE+6] += fkx; st.atoms[ki*ATOM_STRIDE+7] += fky; st.atoms[ki*ATOM_STRIDE+8] += fkz;
        st.atoms[ci*ATOM_STRIDE+6] -= fjx+fkx;
        st.atoms[ci*ATOM_STRIDE+7] -= fjy+fky;
        st.atoms[ci*ATOM_STRIDE+8] -= fjz+fkz;
    }
}
