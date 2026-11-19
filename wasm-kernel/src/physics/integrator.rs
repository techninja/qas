// QAS physics — BAOAB integrator, boundary conditions, frame driver.
use super::types::*;
use super::forces::{accumulate_forces, cell_pair_list};
use super::bonds::compute_bond_list;

pub fn baoab_substeps(st: &mut State) {
    let slots = st.slots.clone();
    for &i in &slots {
        st.atoms[i*ATOM_STRIDE+6] = 0.0;
        st.atoms[i*ATOM_STRIDE+7] = 0.0;
        st.atoms[i*ATOM_STRIDE+8] = 0.0;
    }
    accumulate_forces(st);

    for sub in 0..N_SUB {
        // B: half velocity kick
        for &i in &slots {
            if Some(i) == st.drag_slot { continue; }
            let m = st.atoms[i*ATOM_STRIDE+9].max(1.0);
            let hdt = 0.5 * DT / m;
            st.atoms[i*ATOM_STRIDE+3] += hdt * st.atoms[i*ATOM_STRIDE+6];
            st.atoms[i*ATOM_STRIDE+4] += hdt * st.atoms[i*ATOM_STRIDE+7];
            st.atoms[i*ATOM_STRIDE+5] += hdt * st.atoms[i*ATOM_STRIDE+8];
            let v2 = st.atoms[i*ATOM_STRIDE+3].powi(2)
                   + st.atoms[i*ATOM_STRIDE+4].powi(2)
                   + st.atoms[i*ATOM_STRIDE+5].powi(2);
            if v2 > C_LIGHT*C_LIGHT {
                let sc = C_LIGHT / v2.sqrt();
                st.atoms[i*ATOM_STRIDE+3] *= sc;
                st.atoms[i*ATOM_STRIDE+4] *= sc;
                st.atoms[i*ATOM_STRIDE+5] *= sc;
            }
        }
        // A: half position drift
        for &i in &slots {
            if Some(i) == st.drag_slot { continue; }
            st.atoms[i*ATOM_STRIDE  ] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+3];
            st.atoms[i*ATOM_STRIDE+1] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+4];
            st.atoms[i*ATOM_STRIDE+2] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+5];
        }
        // O: Ornstein-Uhlenbeck
        for (si, &i) in slots.iter().enumerate() {
            if Some(i) == st.drag_slot { continue; }
            let m     = st.atoms[i*ATOM_STRIDE+9].max(1.0);
            let t_eff = st.atoms[i*ATOM_STRIDE+13].max(0.0);
            let sv    = (R_GAS * t_eff / m).sqrt();
            let seed  = st.frame_count
                .wrapping_add(1)
                .wrapping_add((si as u64).wrapping_mul(6364136223846793005))
                .wrapping_add((sub as u64).wrapping_mul(1442695040888963407));
            let mut rng = seed ^ (seed >> 30);
            rng = rng.wrapping_mul(0xbf58476d1ce4e5b9);
            rng ^= rng >> 27;
            rng = rng.wrapping_mul(0x94d049bb133111eb);
            rng ^= rng >> 31;
            st.atoms[i*ATOM_STRIDE+3] = st.c1*st.atoms[i*ATOM_STRIDE+3] + st.c2*sv*normal(&mut rng);
            st.atoms[i*ATOM_STRIDE+4] = st.c1*st.atoms[i*ATOM_STRIDE+4] + st.c2*sv*normal(&mut rng);
            st.atoms[i*ATOM_STRIDE+5] = st.c1*st.atoms[i*ATOM_STRIDE+5] + st.c2*sv*normal(&mut rng);
        }
        // A: second half drift
        for &i in &slots {
            if Some(i) == st.drag_slot { continue; }
            st.atoms[i*ATOM_STRIDE  ] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+3];
            st.atoms[i*ATOM_STRIDE+1] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+4];
            st.atoms[i*ATOM_STRIDE+2] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+5];
        }
        // B: recompute forces + second half kick
        for &i in &slots {
            st.atoms[i*ATOM_STRIDE+6] = 0.0;
            st.atoms[i*ATOM_STRIDE+7] = 0.0;
            st.atoms[i*ATOM_STRIDE+8] = 0.0;
        }
        accumulate_forces(st);
        for &i in &slots {
            if Some(i) == st.drag_slot { continue; }
            let m = st.atoms[i*ATOM_STRIDE+9].max(1.0);
            let hdt = 0.5 * DT / m;
            st.atoms[i*ATOM_STRIDE+3] += hdt * st.atoms[i*ATOM_STRIDE+6];
            st.atoms[i*ATOM_STRIDE+4] += hdt * st.atoms[i*ATOM_STRIDE+7];
            st.atoms[i*ATOM_STRIDE+5] += hdt * st.atoms[i*ATOM_STRIDE+8];
        }
    }
}

pub fn apply_boundary(st: &mut State) {
    let (w, h) = (st.width_pm, st.height_pm);
    for &i in &st.slots.clone() {
        let b = i * ATOM_STRIDE;
        st.atoms[b  ] = st.atoms[b  ].rem_euclid(w);
        st.atoms[b+1] = st.atoms[b+1].rem_euclid(h);
        if st.depth_pm > 0.0 {
            let d = st.depth_pm;
            st.atoms[b+2] = ((st.atoms[b+2] + d * 0.5).rem_euclid(d)) - d * 0.5;
        }
    }
    // Hard-core overlap resolution
    let pair_list = cell_pair_list(st);
    for &(i, j) in &pair_list {
        let bonded = (0..st.n_bonds).any(|b| {
            st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 && {
                let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                (bi==i && bj==j) || (bi==j && bj==i)
            }
        });
        if bonded { continue; }
        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz     = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r2 = dx*dx + dy*dy + dz*dz;
        let sig_i = st.atoms[i*ATOM_STRIDE+12];
        let sig_j = st.atoms[j*ATOM_STRIDE+12];
        let r_min = (sig_i + sig_j) * 0.325;
        if r2 < r_min * r_min && r2 > 0.01 {
            let r = r2.sqrt();
            let nx = dx/r; let ny = dy/r; let nz = dz/r;
            let push = (r_min - r) * 0.5;
            st.atoms[i*ATOM_STRIDE  ] -= nx*push; st.atoms[i*ATOM_STRIDE+1] -= ny*push; st.atoms[i*ATOM_STRIDE+2] -= nz*push;
            st.atoms[j*ATOM_STRIDE  ] += nx*push; st.atoms[j*ATOM_STRIDE+1] += ny*push; st.atoms[j*ATOM_STRIDE+2] += nz*push;
            let dvx = st.atoms[j*ATOM_STRIDE+3] - st.atoms[i*ATOM_STRIDE+3];
            let dvy = st.atoms[j*ATOM_STRIDE+4] - st.atoms[i*ATOM_STRIDE+4];
            let dvz = st.atoms[j*ATOM_STRIDE+5] - st.atoms[i*ATOM_STRIDE+5];
            let vn = dvx*nx + dvy*ny + dvz*nz;
            if vn < 0.0 {
                let mi = st.atoms[i*ATOM_STRIDE+9].max(1.0);
                let mj = st.atoms[j*ATOM_STRIDE+9].max(1.0);
                let j_imp = -2.0 * vn / (1.0/mi + 1.0/mj);
                st.atoms[i*ATOM_STRIDE+3] -= j_imp/mi * nx; st.atoms[i*ATOM_STRIDE+4] -= j_imp/mi * ny; st.atoms[i*ATOM_STRIDE+5] -= j_imp/mi * nz;
                st.atoms[j*ATOM_STRIDE+3] += j_imp/mj * nx; st.atoms[j*ATOM_STRIDE+4] += j_imp/mj * ny; st.atoms[j*ATOM_STRIDE+5] += j_imp/mj * nz;
            }
        }
    }
}

pub fn apply_plasma_break(st: &mut State) {
    if st.bath_temp <= 3800.0 { return; }
    let mut rng = st.frame_count.wrapping_mul(0x9e3779b97f4a7c15);
    rng ^= rng >> 30; rng = rng.wrapping_mul(0xbf58476d1ce4e5b9);
    rng ^= rng >> 27; rng = rng.wrapping_mul(0x94d049bb133111eb);
    rng ^= rng >> 31;
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
        xorshift64(&mut rng);
        let r = (rng >> 11) as f64 * (1.0 / (1u64 << 53) as f64);
        if r < 0.35 {
            let i = st.bonds[b*BOND_STRIDE  ] as usize;
            let j = st.bonds[b*BOND_STRIDE+1] as usize;
            st.bonds[b*BOND_STRIDE+5] = 0.0;
            st.bonds[b*BOND_STRIDE+6] = 0.0;
            st.cooldowns[i] = 8;
            st.cooldowns[j] = 8;
            st.push_event(i, j, -1);
            st.angles_dirty = true;
        }
    }
}

pub fn decrement_cooldowns(st: &mut State) {
    for &i in &st.slots { if st.cooldowns[i] > 0 { st.cooldowns[i] -= 1; } }
    if st.spark_cooldown > 0 {
        if st.spark_ke_thresh > 0.0 && total_ke(st) < st.spark_ke_thresh {
            st.spark_cooldown = 0;
        } else {
            st.spark_cooldown -= 1;
        }
    }
}

pub fn update_positions_cache(st: &mut State) {
    for (si, &i) in st.slots.iter().enumerate() {
        st.positions[si*3  ] = st.atoms[i*ATOM_STRIDE  ];
        st.positions[si*3+1] = st.atoms[i*ATOM_STRIDE+1];
        st.positions[si*3+2] = st.atoms[i*ATOM_STRIDE+2];
    }
}

pub fn step_frame_inner(st: &mut State) -> u32 {
    if st.n_atoms == 0 { return 0; }
    st.n_events = 0;
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d);
    baoab_substeps(st);
    apply_boundary(st);
    apply_plasma_break(st);
    compute_bond_list(st);
    decrement_cooldowns(st);
    update_positions_cache(st);
    st.frame_count += 1;
    st.n_events as u32
}

pub fn total_ke(st: &State) -> f64 {
    st.slots.iter().map(|&i| {
        let m = st.atoms[i*ATOM_STRIDE+9];
        let vx = st.atoms[i*ATOM_STRIDE+3];
        let vy = st.atoms[i*ATOM_STRIDE+4];
        let vz = st.atoms[i*ATOM_STRIDE+5];
        0.5 * m * (vx*vx + vy*vy + vz*vz)
    }).sum()
}
