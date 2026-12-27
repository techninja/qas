//! ignition.rs — count-limited photolysis and the thermal pulse
//! (Req 12.3, 13.3, 17.1; design Component 5).
//!
//! `scenes::SceneDef::fire_ignition` calls these at the ignition frame from
//! every entry point (`wasm_fire_ignition`, the CLI `--spark`/`--spark-at`,
//! the matrix `spark` axis). The end of a thermal pulse is applied by
//! `apply_ignition_schedule` at the start of `step_frame_inner`, so the
//! worker and the CLI switch the bath back on the same frame. Nothing here
//! allocates.
use super::types::*;
use super::bonds::kick_pair;
use super::rng::{self, Stream};

/// Set the bath target: `st.bath_temp` and the per-atom thermostat target of
/// every active slot except the dragged one (as `wasm_set_bath` does).
pub fn set_bath_temp(st: &mut State, temp_k: f64) {
    st.bath_temp = temp_k;
    for &i in &st.slots {
        if Some(i) != st.drag_slot { st.atoms[i*ATOM_STRIDE+13] = temp_k; }
    }
}

/// User bath change (`wasm_set_bath`, the CLI `--commands` bath event):
/// the bath target and Morse scale; ends any active ThermalPulse.
pub fn set_bath(st: &mut State, temp_k: f64, morse_scale: f64) {
    st.morse_scale = morse_scale;
    st.pulse_end = u64::MAX;
    set_bath_temp(st, temp_k);
}

/// Photolysis: give `energy_kj` to exactly `min(count, k)` of the k reported
/// `el_a`–`el_b` pairs (255 = any element). The candidates are listed in
/// (min slot, max slot) order and `count` distinct ones are drawn by a
/// partial Fisher–Yates shuffle with the `Ignition` Random_Stream keyed by
/// (`rng_seed`, `frame_count`). Each chosen pair gets the photon kick along
/// its minimum-image axis. Returns the number of pairs excited.
pub fn inject_photolysis(st: &mut State, el_a: usize, el_b: usize, count: usize, energy_kj: f64) -> usize {
    const ANY: usize = 255;
    let mut pairs = std::mem::take(&mut st.scratch.photolysis_pairs);
    pairs.clear();
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
        let i = st.bonds[b*BOND_STRIDE] as usize;
        let j = st.bonds[b*BOND_STRIDE+1] as usize;
        let (ei, ej) = (st.el_idx[i], st.el_idx[j]);
        let matches = el_a == ANY || el_b == ANY
            || (ei == el_a && ej == el_b) || (ei == el_b && ej == el_a);
        if matches && pairs.len() < pairs.capacity() {
            pairs.push((i.min(j) as u16, i.max(j) as u16));
        }
    }
    pairs.sort_unstable();
    let k = pairs.len();
    let n = count.min(k);
    for m in 0..n {
        let u = rng::uniform(st.rng_seed, Stream::Ignition, st.frame_count, 0, 0, m as u32);
        let pick = m + ((u * (k - m) as f64) as usize).min(k - m - 1);
        pairs.swap(m, pick);
        let (i, j) = (pairs[m].0 as usize, pairs[m].1 as usize);
        let (dx, dy, dz) = mic(
            st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ],
            st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1],
            st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2],
            st.width_pm, st.height_pm, st.depth_pm);
        let r = (dx*dx + dy*dy + dz*dz).sqrt().max(1.0);
        kick_pair(st, i, j, dx/r, dy/r, dz/r, energy_kj, super::tracks::PH_PHOTOLYSIS);
    }
    st.scratch.photolysis_pairs = pairs;
    // Same plasma-break hold-off as `inject_energy`.
    st.spark_ke_thresh = R_GAS * st.bath_temp * st.n_atoms as f64 * 3.0;
    st.spark_cooldown = 6000;
    n
}

/// Thermal pulse: the bath target is `temp_k` for the next `frames` frames
/// (frame_count `f0 .. f0 + frames − 1` with `f0` the current frame_count),
/// then returns to the bath in effect now. A pulse fired while another is
/// active restarts the window and keeps the original return temperature.
/// `frames == 0` does nothing.
pub fn start_thermal_pulse(st: &mut State, temp_k: f64, frames: u64) {
    if frames == 0 { return; }
    if st.pulse_end == u64::MAX { st.pulse_restore_temp = st.bath_temp; }
    st.pulse_end = st.frame_count.saturating_add(frames);
    set_bath_temp(st, temp_k);
}

/// Frame-pipeline step 2: end the thermal pulse when its window is over.
#[inline]
pub fn apply_ignition_schedule(st: &mut State) {
    if st.pulse_end != u64::MAX && st.frame_count >= st.pulse_end {
        st.pulse_end = u64::MAX;
        let t = st.pulse_restore_temp;
        set_bath_temp(st, t);
    }
}
