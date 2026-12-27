// QAS physics — energy injection and utility queries.
// The reported bond list is built by the Bond_Reporter in `report.rs`.
use super::types::*;

// Bond_Reporter thresholds live in `st.cfg.report_on` / `st.cfg.report_off`.

/// Energy injection modes:
/// 0 = photon  — targets bonds between el_a/el_b, injects energy_kj as bond-stretch KE
/// 1 = discharge — stretches all multi-valent bonds + random kicks (old spark)
/// 2 = collision — uniform random velocity kick to all atoms
/// el_a/el_b: element indices (255 = any). energy_kj: kJ/mol per bond/atom.
pub fn inject_energy(st: &mut State, mode: u8, el_a: usize, el_b: usize, energy_kj: f64) {
    match mode {
        0 => inject_photon(st, el_a, el_b, energy_kj),
        1 => inject_discharge(st),
        2 => inject_collision(st, energy_kj),
        _ => {}
    }
    st.spark_ke_thresh = R_GAS * st.bath_temp * st.n_atoms as f64 * 3.0;
    st.spark_cooldown = 6000;
}

/// Photon: deposit energy_kj into each pair matching el_a–el_b with BO ≥ cfg.report_off.
fn inject_photon(st: &mut State, el_a: usize, el_b: usize, energy_kj: f64) {
    let any = 255usize;
    let slots = st.slots.clone();
    let n = slots.len();
    for si in 0..n {
        for sj in (si+1)..n {
            let i = slots[si]; let j = slots[sj];
            let ei = st.el_idx[i]; let ej = st.el_idx[j];
            let matches = (el_a == any || el_b == any)
                || (ei == el_a && ej == el_b)
                || (ei == el_b && ej == el_a);
            if !matches { continue; }
            let (_, r0, _, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
            if noble { continue; }
            let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
            let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
            let dz_raw = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
            let (dx, dy, dz) = mic(dx_raw, dy_raw, dz_raw, st.width_pm, st.height_pm, st.depth_pm);
            let r = (dx*dx+dy*dy+dz*dz).sqrt().max(1.0);
            if bond_order_total(r, r0, r_pi, p_bo3, p_bo4) < st.cfg.report_off { continue; }
            kick_pair(st, i, j, dx/r, dy/r, dz/r, energy_kj, super::tracks::PH_PHOTON);
        }
    }
}
/// The photon kick: give the pair (i, j) relative kinetic energy `energy_kj`
/// along the unit vector (nx, ny, nz) from i to j, momentum conserved. The
/// one photon-kick path: it also records the pair in the Photolysis_Record
/// with its `source` (`tracks::PH_*`; subatomic task 15.8), a side buffer
/// outside `state_hash` that no force or draw reads.
#[allow(clippy::too_many_arguments)]
pub(super) fn kick_pair(st: &mut State, i: usize, j: usize, nx: f64, ny: f64, nz: f64, energy_kj: f64, source: u8) {
    let mi = st.atoms[i*ATOM_STRIDE+9].max(1.0);
    let mj = st.atoms[j*ATOM_STRIDE+9].max(1.0);
    let mu = mi * mj / (mi + mj);
    let v_rel = (2.0 * energy_kj / mu).sqrt();
    let vi = v_rel * mj / (mi + mj);
    let vj = v_rel * mi / (mi + mj);
    st.atoms[i*ATOM_STRIDE+3] -= nx * vi;
    st.atoms[i*ATOM_STRIDE+4] -= ny * vi;
    st.atoms[i*ATOM_STRIDE+5] -= nz * vi;
    st.atoms[j*ATOM_STRIDE+3] += nx * vj;
    st.atoms[j*ATOM_STRIDE+4] += ny * vj;
    st.atoms[j*ATOM_STRIDE+5] += nz * vj;
    super::tracks::photolysis_hit(st, i, j, energy_kj, source);
}

/// Collision: add random velocity kick to all atoms, total KE ≈ energy_kj.
fn inject_collision(st: &mut State, energy_kj: f64) {
    if st.n_atoms == 0 { return; }
    let mut rng = st.frame_count.wrapping_add(0xdeadbeef);
    let ke_per_atom = energy_kj / st.n_atoms as f64;
    for &i in &st.slots.clone() {
        let m = st.atoms[i*ATOM_STRIDE+9].max(1.0);
        let v = (2.0 * ke_per_atom / m).sqrt();
        st.atoms[i*ATOM_STRIDE+3] += normal(&mut rng) * v;
        st.atoms[i*ATOM_STRIDE+4] += normal(&mut rng) * v;
        st.atoms[i*ATOM_STRIDE+5] += normal(&mut rng) * v;
    }
}

/// Discharge: stretch all multi-valent bonds past Morse inflection + random kicks to free atoms.
/// Equivalent to the old spark() — electrical discharge / plasma initiation.
fn inject_discharge(st: &mut State) {
    let cx = st.width_pm * 0.5;
    let cy = st.height_pm * 0.5;
    discharge_inner(st, cx, cy);
}

pub fn spark(st: &mut State, cx: f64, cy: f64) {
    discharge_inner(st, cx, cy);
    st.spark_ke_thresh = R_GAS * st.bath_temp * st.n_atoms as f64 * 3.0;
    st.spark_cooldown = 6000;
}

fn discharge_inner(st: &mut State, cx: f64, cy: f64) {
    let slots = st.slots.clone();
    let mut bonded = vec![false; MAX_ATOMS];
    let n = slots.len();
    for si in 0..n {
        for sj in (si+1)..n {
            let i = slots[si]; let j = slots[sj];
            let ei = st.el_idx[i]; let ej = st.el_idx[j];
            let max_i = st.el_table[ei * EL_STRIDE + 5] as usize;
            let max_j = st.el_table[ej * EL_STRIDE + 5] as usize;
            if max_i <= 1 || max_j <= 1 { continue; }
            let (de, r0b, al, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
            if noble { continue; }
            let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
            let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
            let dz_raw = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
            let (dx, dy, dz) = mic(dx_raw, dy_raw, dz_raw, st.width_pm, st.height_pm, st.depth_pm);
            let r = (dx*dx+dy*dy+dz*dz).sqrt().max(1.0);
            if bond_order_total(r, r0b, r_pi, p_bo3, p_bo4) < st.cfg.report_off { continue; }
            let nx = dx/r; let ny = dy/r;
            let mi = st.atoms[i*ATOM_STRIDE+9].max(1.0);
            let mj = st.atoms[j*ATOM_STRIDE+9].max(1.0);
            let mu = mi * mj / (mi + mj);
            let al_pm = al / 100.0;
            let r_inflect = r0b + libm::log(2.0_f64) / al_pm;
            let u_inf = al_pm * (r_inflect - r0b);
            let pe_inflect = de * (1.0 - libm::exp(-u_inf)).powi(2);
            let v_rel = (2.0 * pe_inflect / mu).sqrt() * 0.6;
            let va = v_rel * mj / (mi + mj);
            let vb = v_rel * mi / (mi + mj);
            st.atoms[i*ATOM_STRIDE+3] -= nx * va;
            st.atoms[i*ATOM_STRIDE+4] -= ny * va;
            st.atoms[j*ATOM_STRIDE+3] += nx * vb;
            st.atoms[j*ATOM_STRIDE+4] += ny * vb;
            bonded[i] = true; bonded[j] = true;
        }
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
}

/// Add a velocity impulse (dvx, dvy) in pm/fs to one atom. The kinetic
/// energy change ½m(|v + Δv|² − |v|²) is added to External_Work
/// (`st.ext_work`, canvas-first-ui Req 10.1); the velocity update itself is
/// unchanged.
pub fn add_impulse(st: &mut State, slot: usize, dvx: f64, dvy: f64) {
    if slot >= MAX_ATOMS || !st.active[slot] { return; }
    let b = slot * ATOM_STRIDE;
    let (vx, vy, m) = (st.atoms[b+3], st.atoms[b+4], st.atoms[b+9]);
    let (nx, ny) = (vx + dvx, vy + dvy);
    st.ext_work += 0.5 * m * ((nx*nx + ny*ny) - (vx*vx + vy*vy));
    st.atoms[slot*ATOM_STRIDE+3] += dvx;
    st.atoms[slot*ATOM_STRIDE+4] += dvy;
}

pub fn set_gamma(st: &mut State, gamma: f64) {
    st.gamma = gamma;
    st.c1 = libm::exp(-gamma * DT);
    st.c2 = (1.0 - st.c1 * st.c1).sqrt();
}

pub fn set_k_iso(st: &mut State, k_iso: f64) {
    st.k_iso = k_iso;
}

pub fn count_bonds(st: &State) -> usize { st.n_bonds }

pub fn mean_z(st: &State) -> f64 {
    if st.n_atoms == 0 { return 0.0; }
    st.slots.iter().map(|&i| st.atoms[i*ATOM_STRIDE+2].abs()).sum::<f64>() / st.n_atoms as f64
}

pub fn max_z(st: &State) -> f64 {
    st.slots.iter().map(|&i| st.atoms[i*ATOM_STRIDE+2].abs())
        .fold(0.0f64, f64::max)
}
