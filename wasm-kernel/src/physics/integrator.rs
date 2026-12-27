// QAS physics — BAOAB integrator, boundary conditions, frame driver.
use super::types::*;
use super::config::Backstop;
use super::forces::{accumulate_forces, cell_pair_list};
use super::report::{self, compute_bond_list};

pub fn baoab_substeps(st: &mut State) {
    // Energy ledger (subatomic task 3.1): with the Subatomic_Layer on, the KE
    // the O step adds is booked as thermostat energy. Read-only, outside the
    // per-atom loops; with the layer off it costs one test per substep.
    let ledger_on = st.subatomic;
    for &i in &st.slots {
        st.atoms[i*ATOM_STRIDE+6] = 0.0;
        st.atoms[i*ATOM_STRIDE+7] = 0.0;
        st.atoms[i*ATOM_STRIDE+8] = 0.0;
    }
    // Charge_Model solve before force call c (0 here, sub + 1 below), `qeq::due`.
    st.qeq_due = super::qeq::due(&st.cfg.charge_model, 0);
    // Trap forces go in before each force call; skipped with no active trap,
    // so the accumulators are untouched. Trapped atoms stay in B, A and O.
    if st.n_traps > 0 { super::traps::apply_traps(st); }
    // Energy ledger (subatomic task 3.9, `pe_jump`): after a frame boundary
    // whose Subatomic_Layer events changed an atom, this call also sums the
    // PE at the new force field and the jump is booked. `pe_on` gates only
    // the energy sums, so the forces are bit-identical; no event, no sum.
    let jump = ledger_on && st.ledger.jump.pending();
    if jump { st.pe_on = true; }
    accumulate_forces(st);
    if jump {
        st.pe_on = false;
        let pe = st.pe;
        super::pe_jump::book(st, pe);
    }

    for sub in 0..N_SUB {
        // B: half velocity kick
        for &i in &st.slots {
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
        for &i in &st.slots {
            if Some(i) == st.drag_slot { continue; }
            st.atoms[i*ATOM_STRIDE  ] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+3];
            st.atoms[i*ATOM_STRIDE+1] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+4];
            st.atoms[i*ATOM_STRIDE+2] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+5];
        }
        // O: Ornstein-Uhlenbeck
        let ke_before_o = if ledger_on { total_ke(st) } else { 0.0 };
        for (si, &i) in st.slots.iter().enumerate() {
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
        if ledger_on { st.ledger.thermostat += total_ke(st) - ke_before_o; }
        // A: second half drift
        for &i in &st.slots {
            if Some(i) == st.drag_slot { continue; }
            st.atoms[i*ATOM_STRIDE  ] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+3];
            st.atoms[i*ATOM_STRIDE+1] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+4];
            st.atoms[i*ATOM_STRIDE+2] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+5];
        }
        // B: recompute forces + second half kick
        for &i in &st.slots {
            st.atoms[i*ATOM_STRIDE+6] = 0.0;
            st.atoms[i*ATOM_STRIDE+7] = 0.0;
            st.atoms[i*ATOM_STRIDE+8] = 0.0;
        }
        // PE only on the last substep (positions at the end of the frame).
        st.pe_on = sub == N_SUB - 1;
        st.qeq_due = super::qeq::due(&st.cfg.charge_model, sub + 1);
        if st.n_traps > 0 { super::traps::apply_traps(st); }
        accumulate_forces(st);
        st.pe_on = false;
        for &i in &st.slots {
            if Some(i) == st.drag_slot { continue; }
            let m = st.atoms[i*ATOM_STRIDE+9].max(1.0);
            let hdt = 0.5 * DT / m;
            st.atoms[i*ATOM_STRIDE+3] += hdt * st.atoms[i*ATOM_STRIDE+6];
            st.atoms[i*ATOM_STRIDE+4] += hdt * st.atoms[i*ATOM_STRIDE+7];
            st.atoms[i*ATOM_STRIDE+5] += hdt * st.atoms[i*ATOM_STRIDE+8];
        }
    }
}

/// Hard-core overlap distance (G8, Req 10.7, 20.5). `R0Half` uses `0.5·r0_ij`
/// when the pair has a pair-table entry (`r0 > 0`); pairs without one, and
/// the `SigmaFrac0325` rule, use `0.325·(σ_i + σ_j)`.
#[inline]
pub fn backstop_r_min(rule: Backstop, sig_i: f64, sig_j: f64, r0: f64) -> f64 {
    match rule {
        Backstop::R0Half if r0 > 0.0 => 0.5 * r0,
        _ => (sig_i + sig_j) * 0.325,
    }
}

pub fn apply_boundary(st: &mut State) {
    let (w, h) = (st.width_pm, st.height_pm);
    for &i in &st.slots {
        let b = i * ATOM_STRIDE;
        st.atoms[b  ] = st.atoms[b  ].rem_euclid(w);
        st.atoms[b+1] = st.atoms[b+1].rem_euclid(h);
        if st.depth_pm > 0.0 {
            let d = st.depth_pm;
            st.atoms[b+2] = ((st.atoms[b+2] + d * 0.5).rem_euclid(d)) - d * 0.5;
        }
    }
    // Hard-core overlap resolution
    cell_pair_list(st);
    let pair_list = std::mem::take(&mut st.scratch.pair_list);
    // Bitset of bond entries with flags [6] > 0.5 and [5] > 0.5, both
    // orientations: the same predicate as scanning the bond list per pair.
    // The bond list does not change inside this loop.
    // Under `bo_dynamics` (G19) the skip set is the non-noble BO_σ > BO_ON
    // pairs of the last `accumulate_forces` call (`scratch.excl12`), which
    // does not depend on the Bond_Reporter.
    let bo_dyn = st.cfg.bo_dynamics;
    let mut bond_bits = std::mem::take(if bo_dyn { &mut st.scratch.excl12 } else { &mut st.scratch.bond_bits });
    if !bo_dyn {
        bond_bits.fill(0);
        for b in 0..st.n_bonds {
            if st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 {
                let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                if bi < MAX_ATOMS && bj < MAX_ATOMS {
                    bond_bits[bi*PAIR_WORDS + bj/64] |= 1u64 << (bj & 63);
                    bond_bits[bj*PAIR_WORDS + bi/64] |= 1u64 << (bi & 63);
                }
            }
        }
    }
    for &(i, j) in &pair_list {
        let (i, j) = (i as usize, j as usize);
        let bonded = bond_bits[i*PAIR_WORDS + j/64] & (1u64 << (j & 63)) != 0;
        if bonded { continue; }
        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz     = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r2 = dx*dx + dy*dy + dz*dz;
        let sig_i = st.atoms[i*ATOM_STRIDE+12];
        let sig_j = st.atoms[j*ATOM_STRIDE+12];
        let r0 = match st.cfg.backstop {
            Backstop::SigmaFrac0325 => 0.0,
            Backstop::R0Half => pair_params(st, st.el_idx[i], st.el_idx[j]).1,
        };
        let r_min = backstop_r_min(st.cfg.backstop, sig_i, sig_j, r0);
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
    st.scratch.pair_list = pair_list;
    if bo_dyn { st.scratch.excl12 = bond_bits; } else { st.scratch.bond_bits = bond_bits; }
}

pub fn apply_plasma_break(st: &mut State) {
    if st.bath_temp <= 3800.0 { return; }
    let mut rng = st.frame_count.wrapping_mul(0x9e3779b97f4a7c15);
    rng ^= rng >> 30; rng = rng.wrapping_mul(0xbf58476d1ce4e5b9);
    rng ^= rng >> 27; rng = rng.wrapping_mul(0x94d049bb133111eb);
    rng ^= rng >> 31;
    if st.cfg.bo_dynamics { plasma_break_bo(st, rng); return; }
    // Snapshot the reported pairs first: the RNG draws once per live bond entry.
    let mut live = std::mem::take(&mut st.scratch.live_pairs);
    live.clear();
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] >= 0.5 {
            live.push((st.bonds[b*BOND_STRIDE] as u16, st.bonds[b*BOND_STRIDE+1] as u16));
        }
    }
    for &(i, j) in &live {
        let (i, j) = (i as usize, j as usize);
        xorshift64(&mut rng);
        let r = (rng >> 11) as f64 * (1.0 / (1u64 << 53) as f64);
        if r < 0.35 {
            st.cooldowns[i] = 8;
            st.cooldowns[j] = 8;
            // BROKEN only if the pair is still reported (Req 9.7).
            report::force_break(st, i, j);
            st.angles_dirty = true;
        }
    }
    st.scratch.live_pairs = live;
}

/// `apply_plasma_break` under `bo_dynamics` (G19, Req 23.6): one draw per
/// non-noble pair with BO_σ > BO_ON (`scratch.excl12` from the last
/// `accumulate_forces` call), in (i, j) order with i < j. The cooldowns and
/// `angles_dirty` follow the draw; BROKEN is still emitted only for a
/// reported pair (Req 9.7), and `force_break` does not touch `excl12`.
fn plasma_break_bo(st: &mut State, mut rng: u64) {
    let bits = std::mem::take(&mut st.scratch.excl12);
    for i in 0..MAX_ATOMS {
        let row = &bits[i * PAIR_WORDS..(i + 1) * PAIR_WORDS];
        for w in i / 64..PAIR_WORDS {
            let mut word = row[w];
            if w == i / 64 {
                let b = i & 63;
                word &= if b == 63 { 0 } else { u64::MAX << (b + 1) };
            }
            while word != 0 {
                let j = w * 64 + word.trailing_zeros() as usize;
                word &= word - 1;
                xorshift64(&mut rng);
                let r = (rng >> 11) as f64 * (1.0 / (1u64 << 53) as f64);
                if r < 0.35 {
                    st.cooldowns[i] = 8;
                    st.cooldowns[j] = 8;
                    report::force_break(st, i, j);
                    st.angles_dirty = true;
                }
            }
        }
    }
    st.scratch.excl12 = bits;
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

/// A frame of an empty box whose scene has a beam, with the Subatomic_Layer
/// on (subatomic task 15.14, the Beam_Target scene, which loads with no
/// atom): the steps of `step_frame_inner` that need no atom, in its order,
/// so the beam enters and its particles fly, decay and are counted. With no
/// atom there is no molecular dynamics: no force call, so the potential
/// energy and the virial are those of no atoms (0), against which a PE jump
/// left by the last boundary is booked, as the next force call books it.
fn empty_box_frame(st: &mut State) {
    st.n_events = 0;
    st.qeq.fail_frame = 0;
    st.qeq.frag_changes_frame = 0;
    super::ignition::apply_ignition_schedule(st);
    if st.ledger.jump.pending() { super::pe_jump::book(st, 0.0); }
    (st.pe, st.virial) = (0.0, 0.0);
    super::subatomic::subatomic_frame(st);
    decrement_cooldowns(st);
    st.frame_count += 1;
    super::observables::update_obs(st);
    update_positions_cache(st); // an atom a stopped proton made (`particle_stop::settle`)
}

pub fn step_frame_inner(st: &mut State) -> u32 {
    // Photolysis_Record (subatomic task 15.8): the layer on or off, a sealed
    // record restarts here, and the kicks made since the last frame ended
    // (an ignition, a Spark) stay for this frame's readers.
    super::tracks::begin_photolysis(st);
    if st.n_atoms == 0 {
        // An empty box does nothing, unless its scene beam may run (task 15.14).
        if st.subatomic && st.scene_beam.is_some() { empty_box_frame(st); }
        super::tracks::end_photolysis(st);
        return 0;
    }
    st.n_events = 0;
    st.qeq.fail_frame = 0;
    st.qeq.frag_changes_frame = 0;
    // Ignition schedule: end of an active ThermalPulse (bath switch).
    super::ignition::apply_ignition_schedule(st);
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d, st.cfg.cells_uniform);
    baoab_substeps(st);
    if st.align { super::align::apply_alignment(st); }
    apply_boundary(st);
    apply_plasma_break(st);
    compute_bond_list(st);
    // Subatomic_Layer (subatomic-expansion D1, D5): off for every existing
    // scene and preset, so nothing below runs and the frame is unchanged.
    if st.subatomic { super::subatomic::subatomic_frame(st); }
    decrement_cooldowns(st);
    st.frame_count += 1;
    super::observables::update_obs(st);
    update_positions_cache(st);
    super::tracks::end_photolysis(st); // this frame's photolysis hits are complete (task 15.8)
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backstop_rule_selects_r_min() {
        // SigmaFrac0325 ignores r0 and keeps the exact legacy expression.
        assert_eq!(backstop_r_min(Backstop::SigmaFrac0325, 100.0, 200.0, 74.0), (100.0 + 200.0) * 0.325);
        // R0Half with a pair-table entry.
        assert_eq!(backstop_r_min(Backstop::R0Half, 100.0, 200.0, 74.0), 37.0);
        // R0Half without a pair-table entry falls back to the sigma rule.
        assert_eq!(backstop_r_min(Backstop::R0Half, 100.0, 200.0, 0.0), (100.0 + 200.0) * 0.325);
    }
}
