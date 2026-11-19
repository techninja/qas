// QAS physics — bond Schmitt trigger, spark ignition, utility queries.
use super::types::*;
use super::forces::cell_pair_list;

pub fn schmitt_sync(st: &mut State) {
    let pair_list = cell_pair_list(st);
    for &(i, j) in &pair_list {
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (_, r0, _, noble) = pair_params(st, ei, ej);
        if noble { continue; }
        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz     = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r  = (dx*dx+dy*dy+dz*dz).sqrt().max(1.0);
        let bo = bond_order(r, r0);

        let mut bond_idx: Option<usize> = None;
        for b in 0..st.n_bonds {
            let bi = st.bonds[b*BOND_STRIDE  ] as usize;
            let bj = st.bonds[b*BOND_STRIDE+1] as usize;
            if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
            if (bi==i && bj==j) || (bi==j && bj==i) { bond_idx = Some(b); break; }
        }
        let latched = bond_idx.map(|b| st.bonds[b*BOND_STRIDE+5] > 0.5).unwrap_or(false);

        if !latched && bo >= BO_ON && st.cooldowns[i] == 0 && st.cooldowns[j] == 0 {
            // O-O re-bond guard
            if ei == ej && ei == 3 {
                if st.spark_cooldown > 0 { continue; }
                let has_foreign_bond = |atom: usize| (0..st.n_bonds).any(|b| {
                    st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 && {
                        let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                        let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                        (bi == atom || bj == atom) && st.el_idx[bi] != st.el_idx[bj]
                    }
                });
                if has_foreign_bond(i) || has_foreign_bond(j) { continue; }
            }
            let max_i = st.el_table[st.el_idx[i] * EL_STRIDE + 5] as usize;
            let max_j = st.el_table[st.el_idx[j] * EL_STRIDE + 5] as usize;
            let bonds_i = (0..st.n_bonds).filter(|&b| {
                st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 &&
                (st.bonds[b*BOND_STRIDE] as usize == i || st.bonds[b*BOND_STRIDE+1] as usize == i)
            }).count();
            let bonds_j = (0..st.n_bonds).filter(|&b| {
                st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 &&
                (st.bonds[b*BOND_STRIDE] as usize == j || st.bonds[b*BOND_STRIDE+1] as usize == j)
            }).count();
            if max_i > 0 && bonds_i >= max_i { continue; }
            if max_j > 0 && bonds_j >= max_j { continue; }
            let mut free: Option<usize> = None;
            for b in 0..MAX_BONDS {
                if b >= st.n_bonds || st.bonds[b*BOND_STRIDE+6] < 0.5 { free = Some(b); break; }
            }
            if let Some(b) = free {
                let (de, r0b, alpha, _) = pair_params(st, ei, ej);
                st.bonds[b*BOND_STRIDE  ] = i as f64;
                st.bonds[b*BOND_STRIDE+1] = j as f64;
                st.bonds[b*BOND_STRIDE+2] = de;
                st.bonds[b*BOND_STRIDE+3] = r0b;
                st.bonds[b*BOND_STRIDE+4] = alpha;
                st.bonds[b*BOND_STRIDE+5] = 1.0;
                st.bonds[b*BOND_STRIDE+6] = 1.0;
                if b >= st.n_bonds { st.n_bonds = b + 1; }
                st.push_event(i, j, 1);
                st.angles_dirty = true;
            }
        } else if latched && bo < BO_OFF {
            if let Some(b) = bond_idx {
                let de = st.bonds[b*BOND_STRIDE+2];
                let vxi = st.atoms[i*ATOM_STRIDE+3]; let vyi = st.atoms[i*ATOM_STRIDE+4];
                let vxj = st.atoms[j*ATOM_STRIDE+3]; let vyj = st.atoms[j*ATOM_STRIDE+4];
                let rel_ke = {
                    let mi = st.atoms[i*ATOM_STRIDE+9].max(1.0);
                    let mj = st.atoms[j*ATOM_STRIDE+9].max(1.0);
                    let mu = mi*mj/(mi+mj);
                    let dvx = vxj-vxi; let dvy = vyj-vyi;
                    0.5*mu*(dvx*dvx+dvy*dvy)
                };
                if rel_ke <= de * 0.15 { continue; }
                st.bonds[b*BOND_STRIDE+5] = 0.0;
                st.bonds[b*BOND_STRIDE+6] = 0.0;
                let cd = if rel_ke > de * 0.5 { 0u32 } else { 25u32 };
                st.cooldowns[i] = cd;
                st.cooldowns[j] = cd;
                st.push_event(i, j, -1);
                st.angles_dirty = true;
            }
        }
    }
}

pub fn spark(st: &mut State, cx: f64, cy: f64) {
    let slots = st.slots.clone();
    let mut bonded = vec![false; MAX_ATOMS];
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 || st.bonds[b*BOND_STRIDE+5] < 0.5 { continue; }
        let i = st.bonds[b*BOND_STRIDE  ] as usize;
        let j = st.bonds[b*BOND_STRIDE+1] as usize;
        if !st.active[i] || !st.active[j] { continue; }
        if st.el_table[st.el_idx[i]*EL_STRIDE+5] == 0.0 { continue; }
        if st.el_table[st.el_idx[j]*EL_STRIDE+5] == 0.0 { continue; }
        let max_i = st.el_table[st.el_idx[i] * EL_STRIDE + 5] as usize;
        let max_j = st.el_table[st.el_idx[j] * EL_STRIDE + 5] as usize;
        if max_i <= 1 || max_j <= 1 { continue; }
        let dx = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let r  = (dx*dx + dy*dy + dz*dz).sqrt().max(1.0);
        let nx = dx/r; let ny = dy/r;
        let de  = st.bonds[b*BOND_STRIDE+2];
        let r0b = st.bonds[b*BOND_STRIDE+3];
        let al  = st.bonds[b*BOND_STRIDE+4];
        let mi  = st.atoms[i*ATOM_STRIDE+9].max(1.0);
        let mj  = st.atoms[j*ATOM_STRIDE+9].max(1.0);
        let mu  = mi * mj / (mi + mj);
        let al_pm = al / 100.0;
        let r_inflect = r0b + (2.0_f64.ln()) / al_pm;
        let u_inf = al_pm * (r_inflect - r0b);
        let pe_inflect = de * (1.0 - (-u_inf).exp()).powi(2);
        let v_rel = (2.0 * pe_inflect / mu).sqrt() * 0.6;
        let va = v_rel * mj / (mi + mj);
        let vb = v_rel * mi / (mi + mj);
        st.atoms[i*ATOM_STRIDE+3] -= nx * va;
        st.atoms[i*ATOM_STRIDE+4] -= ny * va;
        st.atoms[j*ATOM_STRIDE+3] += nx * vb;
        st.atoms[j*ATOM_STRIDE+4] += ny * vb;
        bonded[i] = true; bonded[j] = true;
    }
    let mut rng = st.frame_count.wrapping_add(0xdeadbeef);
    for &i in &slots {
        if bonded[i] { continue; }
        if st.el_table[st.el_idx[i]*EL_STRIDE+5] == 0.0 { continue; }
        let m = st.atoms[i*ATOM_STRIDE+9].max(1.0);
        let rand = 15.0 / m.sqrt();
        let ax = st.atoms[i*ATOM_STRIDE  ]; let ay = st.atoms[i*ATOM_STRIDE+1];
        let n1 = normal(&mut rng); let n2 = normal(&mut rng);
        st.atoms[i*ATOM_STRIDE+3] += (cx - ax) * 0.05 + n1 * rand;
        st.atoms[i*ATOM_STRIDE+4] += (cy - ay) * 0.05 + n2 * rand;
    }
    st.spark_ke_thresh = R_GAS * st.bath_temp * st.n_atoms as f64 * 3.0;
    st.spark_cooldown = 6000;
}

pub fn add_impulse(st: &mut State, slot: usize, dvx: f64, dvy: f64) {
    if slot >= MAX_ATOMS || !st.active[slot] { return; }
    st.atoms[slot*ATOM_STRIDE+3] += dvx;
    st.atoms[slot*ATOM_STRIDE+4] += dvy;
}

pub fn set_gamma(st: &mut State, gamma: f64) {
    st.gamma = gamma;
    st.c1 = (-gamma * DT).exp();
    st.c2 = (1.0 - st.c1 * st.c1).sqrt();
}

pub fn set_k_iso(st: &mut State, k_iso: f64) {
    st.k_iso = k_iso;
}

pub fn count_bonds(st: &State) -> usize {
    (0..st.n_bonds).filter(|&b|
        st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5
    ).count()
}

pub fn mean_z(st: &State) -> f64 {
    if st.n_atoms == 0 { return 0.0; }
    st.slots.iter().map(|&i| st.atoms[i*ATOM_STRIDE+2].abs()).sum::<f64>() / st.n_atoms as f64
}

pub fn max_z(st: &State) -> f64 {
    st.slots.iter().map(|&i| st.atoms[i*ATOM_STRIDE+2].abs())
        .fold(0.0f64, f64::max)
}
