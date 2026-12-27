//! The legacy thermostat and plasma-break random draws (subatomic-expansion
//! task 1.3, Property 2), ported from `src/physics/integrator.rs`, and two
//! probes that read them back out of a running kernel. Used by
//! `tests/subatomic_inactive.rs` through `#[path = "support/legacy_draws.rs"] mod ...;`.
//!
//! Neither generator is a Random_Stream. Both are pure functions of frame
//! counters, re-seeded on every use, with no state carried between frames:
//!
//! * Thermostat (`baoab_substeps`, O step): for frame `f`, slot index `si`
//!   (the position in `st.slots`) and substep `sub`, the state is
//!   `mix(f + 1 + si·6364136223846793005 + sub·1442695040888963407)` and the
//!   three `normal` draws are the vx, vy, vz noise.
//! * Plasma break (`apply_plasma_break`, bath above 3800 K): for frame `f` the
//!   state is `mix(f·0x9e3779b97f4a7c15)`. Each live bond-list entry
//!   (`bonds[b+6] ≥ 0.5`, in list order) takes one `xorshift64` draw; below
//!   0.35 its two atoms get cooldown 8 and the pair is force-broken.
//!
//! The seed `st.rng_seed`, the scene and the Subatomic_Layer do not enter
//! either key. The probes check that the kernel still draws these values.
#![allow(dead_code)] // the including test uses a subset

use std::collections::BTreeSet;

use wasm_kernel::physics::*;

/// Bath temperature above which the plasma break runs.
pub const PLASMA_T_MIN: f64 = 3800.0;
/// A plasma-break draw below this breaks the pair.
pub const PLASMA_P: f64 = 0.35;
/// Cooldown the plasma break gives both atoms of a broken pair.
pub const PLASMA_COOLDOWN: u32 = 8;

/// The SplitMix64 finalizer both generators seed with.
pub fn mix(seed: u64) -> u64 {
    let mut r = seed ^ (seed >> 30);
    r = r.wrapping_mul(0xbf58_476d_1ce4_e5b9);
    r ^= r >> 27;
    r = r.wrapping_mul(0x94d0_49bb_1331_11eb);
    r ^= r >> 31;
    r
}

/// Thermostat generator state for (frame, slot index, substep).
pub fn thermostat_state(frame: u64, si: usize, sub: usize) -> u64 {
    mix(frame
        .wrapping_add(1)
        .wrapping_add((si as u64).wrapping_mul(6364136223846793005))
        .wrapping_add((sub as u64).wrapping_mul(1442695040888963407)))
}

/// The six `xorshift64` states the three thermostat normals consume.
pub fn thermostat_xorshifts(frame: u64, si: usize, sub: usize) -> [u64; 6] {
    let mut r = thermostat_state(frame, si, sub);
    std::array::from_fn(|_| xorshift64(&mut r))
}

/// The vx, vy, vz thermostat normals for (frame, slot index, substep).
pub fn thermostat_normals(frame: u64, si: usize, sub: usize) -> [f64; 3] {
    let mut r = thermostat_state(frame, si, sub);
    [normal(&mut r), normal(&mut r), normal(&mut r)]
}

/// Plasma-break generator state for a frame.
pub fn plasma_state(frame: u64) -> u64 {
    mix(frame.wrapping_mul(0x9e37_79b9_7f4a_7c15))
}

/// The first `n` plasma-break `xorshift64` states of a frame.
pub fn plasma_xorshifts(frame: u64, n: usize) -> Vec<u64> {
    let mut r = plasma_state(frame);
    (0..n).map(|_| xorshift64(&mut r)).collect()
}

/// The first `n` plasma-break uniforms of a frame, one per live bond entry.
pub fn plasma_uniforms(frame: u64, n: usize) -> Vec<f64> {
    plasma_xorshifts(frame, n).into_iter().map(|x| (x >> 11) as f64 * (1.0 / (1u64 << 53) as f64)).collect()
}

// ── Thermostat probe ─────────────────────────────────────────────────────────

/// Velocity of a force-free atom after one frame that starts at `frame`: per
/// substep the O step sets `v = c1·v + c2·sv·n`; the B kicks add a zero force
/// and the A drifts do not touch `v`, so only the thermostat draws move it.
pub fn thermostat_velocity(st: &State, si: usize, v0: [f64; 3], frame: u64) -> [f64; 3] {
    let i = st.slots[si];
    let m = st.atoms[i * ATOM_STRIDE + 9].max(1.0);
    let t_eff = st.atoms[i * ATOM_STRIDE + 13].max(0.0);
    let sv = (R_GAS * t_eff / m).sqrt();
    let mut v = v0;
    for sub in 0..N_SUB {
        let n = thermostat_normals(frame, si, sub);
        for d in 0..3 {
            v[d] = st.c1 * v[d] + st.c2 * sv * n[d];
        }
    }
    v
}

pub fn velocity(st: &State, si: usize) -> [f64; 3] {
    let b = st.slots[si] * ATOM_STRIDE;
    [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]]
}

/// Step one frame and check every atom's velocity against
/// `thermostat_velocity`, bit for bit. The atoms must be out of each other's
/// range (`R_CUT`) with no field, trap or drag on them.
pub fn step_thermostat_probe(st: &mut State) -> Result<(), String> {
    let frame = st.frame_count;
    let want: Vec<[f64; 3]> = (0..st.slots.len()).map(|si| thermostat_velocity(st, si, velocity(st, si), frame)).collect();
    step_frame_inner(st);
    for (si, w) in want.iter().enumerate() {
        let got = velocity(st, si);
        if got.map(f64::to_bits) != w.map(f64::to_bits) {
            return Err(format!("frame {frame}: slot index {si} velocity {got:?}, the legacy thermostat draws give {w:?}"));
        }
    }
    Ok(())
}

// ── Plasma-break probe ───────────────────────────────────────────────────────

/// The atoms the coming frame's plasma break will hit, from the bond list
/// before the frame (the plasma break runs before `compute_bond_list`, on the
/// previous frame's list), and the number of draws it takes. Only for presets
/// without `bo_dynamics`, whose plasma break draws per BO pair instead.
pub fn predict_plasma_hits(st: &State) -> (usize, BTreeSet<usize>) {
    assert!(!st.cfg.bo_dynamics, "{}: the bo_dynamics plasma break draws per BO pair", st.cfg.name);
    if st.bath_temp <= PLASMA_T_MIN {
        return (0, BTreeSet::new());
    }
    let live: Vec<(usize, usize)> = (0..st.n_bonds)
        .map(|b| b * BOND_STRIDE)
        .filter(|&e| st.bonds[e + 6] >= 0.5)
        .map(|e| (st.bonds[e] as usize, st.bonds[e + 1] as usize))
        .collect();
    let mut hits = BTreeSet::new();
    for (&(i, j), r) in live.iter().zip(plasma_uniforms(st.frame_count, live.len())) {
        if r < PLASMA_P {
            hits.insert(i);
            hits.insert(j);
        }
    }
    (live.len(), hits)
}

/// Step one frame and check that exactly the predicted atoms were hit: after
/// the frame's `decrement_cooldowns` a hit atom has cooldown 7, and no other
/// path sets a cooldown above 0, so cooldown 7 marks this frame's hits.
/// Returns (draws, hit atoms).
pub fn step_plasma_probe(st: &mut State) -> Result<(usize, usize), String> {
    let frame = st.frame_count;
    let (draws, want) = predict_plasma_hits(st);
    step_frame_inner(st);
    let got: BTreeSet<usize> =
        st.slots.iter().copied().filter(|&i| st.cooldowns[i] == PLASMA_COOLDOWN - 1).collect();
    if got != want {
        return Err(format!(
            "frame {frame}: plasma break hit {:?}, the legacy draws over {draws} live bonds give {:?}",
            got, want
        ));
    }
    Ok((draws, want.len()))
}
