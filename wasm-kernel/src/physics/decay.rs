// Decay_Engine and Decay_Clock (subatomic-expansion task 3.2; design
// Component 4, D5, D11; Req 8.1–8.3, 8.8–8.11, 9.1–9.4).
//
// Once per frame, at the frame boundary (pipeline step 8, after the
// Composition_API drain), `step` walks the active slots in slot order. A slot
// whose Full_Tier row (`Composition::nuclide`) has a finite half-life decays
// when the keyed draw u = uniform(seed, Decay, frame, 0, slot, 0) is below
//
//   p = −expm1(−λ·s·Δt_frame),  λ = ln 2 / t½,  Δt_frame = N_SUB·DT = 1.5 fs,
//
// with s the Decay_Clock factor `st.decay_scale` (Req 8.1). λ is the
// Detailed_Tier entry's when the Nuclide has one, else the Full_Tier's
// (NUBASE2020; an estimate or a limit is taken at its value). A stable
// Nuclide, or one with no half-life, never decays. The draw happens whether
// or not the slot decays, so the decision of one slot never moves another's.
//
// Channel and level. The channel is picked by weight with draw k = 1
// (`decay_modes::channels`: the Detailed_Tier modes, or the Full_Tier items
// with the OD9 renormalisation and the `?` rule), then a Detailed_Tier
// mode's fed level with k = 2. Draws k = 3 … 31 are the products' (task 3.6,
// `decay_products::K_*`: directions and the β energy) and k ≥ 32 are
// Unbound_Breakup's (task 3.19, `breakup::K_BREAKUP` + 2·step). Every atom
// key has sub = 0 and the slot in the slot key. A free neutron's draws (task
// 3.21, `free_decay`) have sub = 1 (`free_decay::SUB_PARTICLE`) and the
// particle's id in the slot key, so no particle key equals an atom key
// whatever k either uses. An EC step on an atom with no electrons cannot
// happen: the decay is void this frame (`DecayStats::void_ec`), which leaves
// the other modes their partial rates λ·b_i, as a bare ⁷Be is stable.
//
// Unbound_Breakup (task 3.19, `breakup::run`). A slot that holds a
// Particle_Unbound_Nuclide (an op, a decay or a capture put it there) sheds
// one nucleon per step, each a Decay_Event of mode n or p with `DF_BREAKUP`,
// until it is bound: before the slot's decay decision, and again after a
// decay whose daughter is unbound (⁹C β⁺ → ⁹B → ⁸Be + p). It runs at every
// Decay_Clock factor, 0 included, because an unbound nucleus lives about
// 10⁻²² s, not a half-life the clock could stretch; a bound slot costs one
// table read and no draw.
//
// Apply (each step of the channel, at this boundary). The atom takes the
// step's (ΔZ, ΔN, Δe) (`Mode::delta`: β⁻ leaves the same electrons on Z + 1,
// so ³H gives ³He⁺; EC removes one), an explicit N and the daughter's
// Full_Tier row (the Detailed mode's daughter, else the ground state of the
// new (Z, N)); `composition::derive` then makes the element, the force-field
// columns, the mass and the charge follow, before the next force evaluation.
// A (Z, N) change clears `Composition::origin` (task 1.9).
//
// Products (task 3.6, `decay_products::emit`). The step's Radiation_Particles
// (α, e⁻, e⁺, photons, nucleons) are spawned at the atom, the (anti)neutrino
// is booked as escaped energy (OD5), the fed level's γ cascade follows, and
// the atom takes the recoil of exact momentum balance in the lab frame (its
// velocity is set from P_parent − Σ p_products over the daughter's mass),
// capped (`decay_products::recoil_cap`) with the excess in `medium`. Draws k ≥ 3 are
// the products' (`decay_products::K_*`), k ≥ 32 are left to Unbound_Breakup.
//
// Energy ledger (task 3.1, Component 6). The rest-mass column takes
// (M_after − M_before)·c² of the composition masses, as an op books it, plus
// the live products' rest energy; `particle_ke` the products' kinetic energy,
// `escaped` the neutrino and any product with no particle, `medium` a capped
// recoil, and the atom's kinetic energy change is read from the atoms. The
// sum is unchanged to the rounding of the kinematic solve.
//
// Free neutrons (task 3.21, `free_decay::step`, before the atoms). A neutron
// Radiation_Particle β⁻-decays with the NUBASE2020 half-life of the
// Full_Tier neutron row (609.8 s) times the Decay_Clock, into a proton and an
// electron particle with the antineutrino escaped. The neutrons are decided
// first, so one that an atom emits at this boundary waits for the next, as a
// radioactive daughter does; their Decay_Events come first in the log.
//
// Logs. Each step writes one Decay_Event to `st.decay_log` (`MAX_DECAY_LOG`
// per frame, cleared by `step`; past it the decay still applies and
// `DecayStats::overflow` counts it, Req 8.8) and one Composition_Event with
// cause `decay` and dE = −Q. A free particle's decay writes a Decay_Event
// with slot −1 and the particle's id in `DE_PARENT_PARTICLE` (−1 for an
// atom), and no Composition_Event. The CLI prints the Decay_Events under
// `--events` as `DE` lines, `wasm_decay_log` returns them, the worker's
// `decayLog` read too.
//
// Decay_Clock (D11, OD3). `st.decay_scale` multiplies λ and nothing else: it
// is not read by the forces, the integrator or any other process, so a run
// with no radioactive atom is the same at every factor (Property 13). It is
// one factor per run, 1 (real half-lives) after every load, set by the CLI
// `--decay-scale`, the Commands_File `decayScale`, `wasm_set_decay_scale`
// and the worker `decayScale`; 0 turns decays off (no draw is taken).
// With the Subatomic_Layer off nothing here runs. `shortest` (task 13.5)
// reads the shortest-lived Decaying_Nuclide present, for the page's
// Auto_Clock (`wasm_decay_shortest`, the worker `decayInfo`); it writes
// nothing.
//
// Nothing in `step` allocates: the channels are a stack array and the β
// cache, the log and the counters are preallocated by `State::new`.
use super::beta_spectrum::{self as beta, BetaCache};
use super::breakup;
use super::composition::{self, NO_NUCLIDE, M_E_U};
use super::composition_api::{self as api, Cause, CompEvent, Origin};
use super::decay_modes::{self as dm, Channels, Mode, Step};
use super::decay_products::{self as dp, StepIn};
use super::nuclides::{self, full};
use super::rng::{self, Stream};
use super::types::*;

pub use super::breakup::{DF_BREAKUP, DF_Q_CARRIED};
/// The γ cascade of the γ decay, which a capture's Compound_Nucleus sheds its
/// excitation through (task 3.23, design Component 18).
pub(super) use super::decay_products::{gamma_cascade, GammaKeys};
pub use super::decay_modes::{DF_DELAYED, DF_EQUAL_WEIGHTS, DF_ILLUSTRATIVE, DF_RECOIL_MEDIUM, DF_RENORMALISED,
                             DF_SPLIT, DF_UNSPAWNED, DF_VACANCY};

/// Decay_Events kept per frame (OD1); more are counted (Req 8.8).
pub const MAX_DECAY_LOG: usize = 256;
/// f64 per Decay_Event in `st.decay_log`: `[frame, sub, slot, z0, n0, z1, n1,
/// parent, daughter, mode, q_kev, level_kev, flags, n_particles,
/// first_particle, nu_kev, recoil_kev, medium_kev, parent_particle]`.
pub const DECAY_EVENT_STRIDE: usize = 19;
pub const DE_FRAME: usize = 0;
pub const DE_SUB: usize = 1;
/// The decaying atom's slot; −1 for a free Radiation_Particle's decay
/// (task 3.21), whose id is in `DE_PARENT_PARTICLE`.
pub const DE_SLOT: usize = 2;
pub const DE_Z0: usize = 3;
pub const DE_N0: usize = 4;
pub const DE_Z1: usize = 5;
pub const DE_N1: usize = 6;
/// Full_Tier rows of the parent and the daughter (`NO_NUCLIDE` = 65535 for
/// a (Z, N) in neither tier).
pub const DE_PARENT: usize = 7;
pub const DE_DAUGHTER: usize = 8;
/// `Mode` code.
pub const DE_MODE: usize = 9;
/// Q-value of the step (keV): the kinetic energy it releases.
pub const DE_Q_KEV: usize = 10;
/// Energy of the Detailed_Tier level fed (keV), 0 for a ground state.
pub const DE_LEVEL_KEV: usize = 11;
/// `DF_*` bits (up to `DF_Q_CARRIED` = 512 since task 3.19).
pub const DE_FLAGS: usize = 12;
/// Radiation_Particles the step spawned and the id of the first (−1 for
/// none); the step's particles have the consecutive ids from it (task 3.6).
pub const DE_N_PARTICLES: usize = 13;
pub const DE_FIRST_PARTICLE: usize = 14;
/// (Anti)neutrino energy (keV), booked as escaped (OD5); 0 for no neutrino.
pub const DE_NU_KEV: usize = 15;
/// The daughter's recoil kinetic energy (keV) after the cap: ½M_d|Δv|² with
/// Δv the velocity the step's products gave it.
pub const DE_RECOIL_KEV: usize = 16;
/// Recoil energy the cap deposited in the ledger's `medium` column (keV).
pub const DE_MEDIUM_KEV: usize = 17;
/// The parent: −1 for an atom (the one in `DE_SLOT`), else the id of the
/// free Radiation_Particle that decayed, a neutron (task 3.21).
pub const DE_PARENT_PARTICLE: usize = 18;
/// Δt_frame in s: N_SUB·DT fs.
pub const FRAME_S: f64 = N_SUB as f64 * DT / 1e15;
/// keV in kJ/mol (1 keV per particle).
pub const KJ_PER_KEV: f64 = super::qeq::KJ_PER_EV * 1e3;

/// Counters since the load.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct DecayStats {
    /// Decay steps applied.
    pub steps: u64,
    /// Decay_Events not logged because the frame's log was full (Req 8.8).
    pub overflow: u64,
    /// Decays void because an EC step met an atom with no electrons.
    pub void_ec: u64,
    /// Steps whose recoil exceeded `decay_products::recoil_cap` (task 3.6).
    pub recoil_capped: u64,
    /// Products booked as escaped without a Radiation_Particle (task 3.6).
    pub unspawned: u64,
    /// Free Radiation_Particles that decayed: neutrons (task 3.21, `free_decay`).
    pub free: u64,
    /// Unbound_Breakup steps (task 3.19), also counted in `steps`.
    pub breakup: u64,
    /// Breakups stopped at `breakup::MAX_BREAKUP_STEPS` in a frame, to go on
    /// at the next boundary.
    pub breakup_capped: u64,
}

/// One Decay_Event (Req 8.3; glossary Decay_Event).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DecayEvent {
    pub frame: u64,
    /// The atom's slot, −1 for a free particle's decay.
    pub slot: i64,
    /// −1 for an atom's decay, else the decaying particle's id (task 3.21).
    pub parent_particle: i64,
    pub before: (u8, u16),
    pub after: (u8, u16),
    pub parent: u16,
    pub daughter: u16,
    pub mode: Mode,
    pub q_kev: f64,
    pub level_kev: f64,
    pub flags: u16,
    pub n_particles: u32,
    pub first_particle: i64,
    pub nu_kev: f64,
    pub recoil_kev: f64,
    pub medium_kev: f64,
}

/// The half-life (s) λ is taken from: the Detailed_Tier entry's when there
/// is one, else the Full_Tier's; 0 for a stable Nuclide or one with no
/// usable half-life.
pub fn half_life_s(k: u16) -> f64 {
    if k == NO_NUCLIDE { return 0.0; }
    let t = match nuclides::detailed(k) {
        Some(e) => if e.is_stable() { return 0.0 } else { e.half_life_s },
        None => if full::is_stable(k) { return 0.0 } else { full::half_life_s(k) as f64 },
    };
    if t > 0.0 && t.is_finite() { t } else { 0.0 }
}

/// λ (1/s) of Full_Tier row `k`: ln 2 / `half_life_s(k)`; 0 for a stable
/// Nuclide or one with no usable half-life.
pub fn lambda(k: u16) -> f64 {
    let t = half_life_s(k);
    if t > 0.0 { core::f64::consts::LN_2 / t } else { 0.0 }
}

/// Row `k` is a Decaying_Nuclide (task 13.5): radioactive, with at least one
/// channel the engine models (`decay_modes::modelled_weight`). ²⁸²Cn, whose
/// only mode is spontaneous fission, is radioactive but not one.
pub fn is_decaying(k: u16) -> bool { lambda(k) > 0.0 && dm::modelled_weight(k) > 0.0 }

/// The shortest-lived Decaying_Nuclide present (`shortest`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shortest {
    /// Its half-life (s), the one λ is taken from (`half_life_s`).
    pub t_half_s: f64,
    /// Its Full_Tier row.
    pub row: u16,
    /// The active atoms that hold it.
    pub count: u32,
}

impl Shortest {
    /// `[t_half_s, row, count, z, n, isomer]`, the `wasm_decay_shortest` record.
    pub fn record(&self) -> [f64; 6] {
        let k = self.row;
        [self.t_half_s, k as f64, self.count as f64, full::z(k) as f64, full::n(k) as f64, full::isomer(k) as f64]
    }
}

/// The shortest half-life among the Decaying_Nuclides of the active slots,
/// its row and the number of atoms that hold it (task 13.5, Req 42.6; the
/// Auto_Clock's input). None when no slot holds one, or with the
/// Subatomic_Layer off, where nothing decays. Two rows with the same
/// half-life: the lower row. Reads only, and asks `modelled_weight` only of
/// a row that would become the shortest; for the exports, not the step loop.
pub fn shortest(st: &State) -> Option<Shortest> {
    if !st.subatomic { return None; }
    let mut best: Option<Shortest> = None;
    for &s in &st.slots {
        let k = st.comp.nuclide[s];
        let t = half_life_s(k);
        if t == 0.0 { continue; }
        if let Some(b) = best.as_mut() {
            if k == b.row { b.count += 1; continue; }
            if t > b.t_half_s || (t == b.t_half_s && k > b.row) { continue; }
        }
        if dm::modelled_weight(k) > 0.0 { best = Some(Shortest { t_half_s: t, row: k, count: 1 }); }
    }
    best
}

/// Decay probability per frame of a Nuclide with decay constant `lambda`
/// (1/s) under Decay_Clock factor `scale` (Req 8.1).
pub fn frame_probability(lambda: f64, scale: f64) -> f64 { -libm::expm1(-lambda * scale * FRAME_S) }

/// Set the Decay_Clock factor (finite, ≥ 0); false, changing nothing, otherwise.
pub fn set_scale(st: &mut State, s: f64) -> bool {
    if !(s >= 0.0) || !s.is_finite() { return false; }
    st.decay_scale = s;
    true
}

/// This frame's Decay_Events, `DECAY_EVENT_STRIDE` f64 each.
pub fn events(st: &State) -> &[f64] { &st.decay_log[..st.n_decay * DECAY_EVENT_STRIDE] }

/// Fill the β cache for the radioactive Full_Tier-only Nuclides of the
/// active slots (the load-time fill; called at a layer-on scene load and a
/// switch-on). Results never depend on it.
pub fn prepare(st: &mut State) {
    for idx in 0..st.slots.len() {
        let k = st.comp.nuclide[st.slots[idx]];
        if k != NO_NUCLIDE && lambda(k) > 0.0 && nuclides::detailed(k).is_none() {
            dm::channels(&mut st.beta_cache, k);
        }
    }
}

/// The CDF of a channel step's β spectrum (task 3.6's sampler): the
/// Detailed_Tier level's table row, else the β cache row. None for a step
/// with no β particle.
pub fn beta_cdf<'a>(cache: &'a BetaCache, step: &Step, level: Option<&'static nuclides::DecayLevel>)
                    -> Option<&'a [f64]> {
    if let Some(l) = level { return l.cdf().map(|c| &c[..]); }
    (step.beta_row != beta::NO_ROW).then(|| cache.cdf_row(step.beta_row as usize))
}

/// Whether `step` can change an atom this frame: a slot holds an unbound
/// nucleus (Unbound_Breakup runs at every factor) or, with the clock on, a
/// radioactive one. Asked only before a potential-energy probe (`pe_jump`,
/// task 3.9), so it costs nothing otherwise.
pub fn may_change(st: &State) -> bool {
    let clock = st.decay_scale != 0.0;
    st.slots.iter().any(|&s| {
        breakup::sheds(st.comp.z[s], composition::neutrons(st, s)).is_some()
            || (clock && lambda(st.comp.nuclide[s]) > 0.0)
    })
}

/// Frame-pipeline step 8, after the Composition_API drain: decide and apply
/// this frame's decays (see the module comment). Allocates nothing.
pub fn step(st: &mut State) {
    st.n_decay = 0;
    let clock = st.decay_scale != 0.0;
    // Free neutrons first (task 3.21), so a neutron an atom emits at this
    // boundary, a breakup's included, is decided at the next one, as a
    // radioactive daughter is.
    if clock { super::free_decay::step(st); }
    for idx in 0..st.slots.len() {
        let slot = st.slots[idx];
        // Unbound_Breakup (task 3.19) at every factor, before the decision.
        let next = breakup::run(st, slot, 0);
        if !clock { continue; }
        let k = st.comp.nuclide[slot];
        let l = lambda(k);
        if l == 0.0 { continue; }
        let u = rng::uniform(st.rng_seed, Stream::Decay, st.frame_count, 0, slot as u32, 0);
        if u < frame_probability(l, st.decay_scale) {
            decay_slot(st, slot, k);
            breakup::run(st, slot, next);
        }
    }
}

/// Decay `slot` (Full_Tier row `k`) by the channel the k = 1 draw picks.
fn decay_slot(st: &mut State, slot: usize, k: u16) {
    let ch: Channels = dm::channels(&mut st.beta_cache, k);
    let draw = |k: u32| rng::uniform(st.rng_seed, Stream::Decay, st.frame_count, 0, slot as u32, k);
    let Some(c) = ch.pick(draw(1)).copied() else { return };
    let level = if ch.detailed {
        let m = &nuclides::DECAY_MODES[c.item as usize];
        let (u, ls) = (draw(2), m.levels());
        let mut acc = 0.0;
        ls.iter().find(|l| { acc += l.branch; u < acc }).or(ls.last())
    } else { None };
    let mut e = st.comp.ne[slot];
    for s in &c.steps[..c.n_steps as usize] {
        if s.mode.captures() {
            if e == 0 { st.decay_stats.void_ec += 1; return; }
            e -= 1;
        }
    }
    let daughter = ch.detailed.then(|| nuclides::full_row(nuclides::DECAY_MODES[c.item as usize].daughter));
    let mut carry = 0.0;
    for (i, s) in c.steps[..c.n_steps as usize].iter().enumerate() {
        let flags = ch.flags | c.flags | if i > 0 { DF_DELAYED } else { 0 };
        let last = i + 1 == c.n_steps as usize;
        let first = i == 0;
        carry = apply_step(st, slot, s, if first { daughter } else { None }, if first { level } else { None }, flags,
                           last, carry);
    }
}

/// Neutral-atom mass (u) of a composition, as the Composition_API books it:
/// the Nuclide_Table mass of row `k` plus (e − Z)·m_e, or, for a (Z, N) in
/// neither tier, the liquid-drop estimate (`liquid_drop::mass_u`, task 3.19).
pub(super) fn comp_mass(k: u16, z: u8, n: u16, e: u8) -> f64 {
    let neutral = if k == NO_NUCLIDE { super::liquid_drop::mass_u(z, n) } else { nuclides::mass_u(k) };
    neutral + (e as f64 - z as f64) * M_E_U
}

/// Apply one step to `slot` (see the module comment): the composition, then
/// the products (`decay_products::emit`). `last` is the channel's last step
/// and `carry` the excitation (kJ/mol) the step before left; returns the
/// excitation this step leaves.
#[allow(clippy::too_many_arguments)]
fn apply_step(st: &mut State, slot: usize, s: &Step, daughter: Option<u16>,
              level: Option<&'static nuclides::DecayLevel>, flags: u8, last: bool, carry: f64) -> f64 {
    let b = slot * ATOM_STRIDE;
    let (z0, n0, e0) = (st.comp.z[slot], composition::neutrons(st, slot), st.comp.ne[slot]);
    let parent = st.comp.nuclide[slot];
    let (dz, dn, de) = s.mode.delta();
    let (z1, n1, e1) = ((z0 as i32 + dz) as u8, (n0 as i32 + dn).max(0) as u16, (e0 as i32 + de).max(0) as u8);
    let row = daughter.unwrap_or_else(|| {
        let iso = if s.mode == Mode::Gamma { full::find_state(z1, n1, 0) } else { nuclides::find(z1, n1) };
        iso.unwrap_or(NO_NUCLIDE)
    });
    let m_before = comp_mass(parent, z0, n0, e0);
    let (m_old, v_old) = (st.atoms[b + 9], [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]]);
    {
        let c = &mut st.comp;
        (c.z[slot], c.n[slot], c.ne[slot], c.nuclide[slot]) = (z1, n1 as i16, e1, row);
        if (z1, n1) != (z0, n0) { c.origin[slot] = Origin::default(); }
    }
    composition::derive(st, slot);
    let d_mass_u = comp_mass(st.comp.nuclide[slot], z1, n1, e1) - m_before;
    let cdf = step_cdf(&st.beta_cache, s, level, z1);
    let em = dp::emit(st, slot, &StepIn { mode: s.mode, q_kev: s.q_kev, last, d_mass_u, carry_kj: carry, m_old, v_old,
                                          cdf, level, k_nucleus: dp::K_NUCLEUS });
    st.decay_stats.steps += 1;
    let ev = DecayEvent { frame: st.frame_count, slot: slot as i64, parent_particle: -1, before: (z0, n0), after: (z1, n1), parent,
                          daughter: st.comp.nuclide[slot], mode: s.mode, q_kev: s.q_kev,
                          level_kev: level.map_or(0.0, |l| l.e_kev), flags: (flags | em.flags) as u16,
                          n_particles: em.n_particles, first_particle: em.first_particle, nu_kev: em.nu_kev,
                          recoil_kev: em.recoil_kev, medium_kev: em.medium_kev };
    log(st, &ev);
    let ce = CompEvent { frame: st.frame_count, slot, before: (z0, n0, e0), after: (z1, n1, e1), cause: Cause::Decay,
                         de_kj: 0.0 - s.q_kev * KJ_PER_KEV };
    api::log_comp_event(st, &ce);
    em.carry_kj
}

/// The β spectrum CDF of step `s` (None for a step with no β particle): the
/// Detailed_Tier level's row or the cache row (`beta_cdf`), copied; the
/// scratch row of a full cache, which a later channel may have reused, is
/// recomputed from the step's endpoint and daughter charge `z1`.
pub(super) fn step_cdf(cache: &BetaCache, s: &Step, level: Option<&'static nuclides::DecayLevel>, z1: u8)
            -> Option<[f64; beta::CDF_POINTS]> {
    let sign = match s.mode { Mode::BetaMinus => 1.0, Mode::BetaPlus => -1.0, _ => return None };
    let row = beta_cdf(cache, s, level).filter(|_| level.is_some() || s.beta_row as usize != beta::BETA_CACHE_CAP);
    Some(dp::cdf_of(row, s.q_kev, z1, sign))
}

/// Write `ev` to the frame's Decay_Log, or count it past `MAX_DECAY_LOG`.
pub(super) fn log(st: &mut State, ev: &DecayEvent) {
    if st.n_decay >= MAX_DECAY_LOG { st.decay_stats.overflow += 1; return; }
    let r = &mut st.decay_log[st.n_decay * DECAY_EVENT_STRIDE..(st.n_decay + 1) * DECAY_EVENT_STRIDE];
    r.copy_from_slice(&[ev.frame as f64, 0.0, ev.slot as f64, ev.before.0 as f64, ev.before.1 as f64,
                        ev.after.0 as f64, ev.after.1 as f64, ev.parent as f64, ev.daughter as f64,
                        ev.mode as u8 as f64, ev.q_kev, ev.level_kev, ev.flags as f64, ev.n_particles as f64,
                        ev.first_particle as f64, ev.nu_kev, ev.recoil_kev, ev.medium_kev,
                        ev.parent_particle as f64]);
    st.n_decay += 1;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_and_modes_are_fixed() {
        assert_eq!((DE_FIRST_PARTICLE, DE_PARENT_PARTICLE + 1, FRAME_S), (14, DECAY_EVENT_STRIDE, 1.5e-15));
        assert_eq!([DF_VACANCY, DF_RECOIL_MEDIUM, DF_UNSPAWNED], [32, 64, 128]);
        assert_eq!(Mode::ALL.map(|m| m as u8), core::array::from_fn(|i| i as u8));
        assert_eq!([Mode::Alpha, Mode::BetaMinus, Mode::BetaPlus, Mode::EC, Mode::Gamma].map(Mode::name),
                   ["alpha", "beta-", "beta+", "EC", "gamma"]);
        for m in Mode::ALL { assert_eq!(Mode::from_code(m as u8), Some(m)); }
        // Charge and nucleons balance with the emitted bare nucleus or β
        // particle (Req 10.1, 10.2): −Δ(Z − e) of the atom is the emitted
        // charge and −Δ(Z + N) the emitted nucleons.
        for m in Mode::ALL {
            let (dz, dn, de) = m.delta();
            let beta = match m { Mode::BetaMinus => -1, Mode::BetaPlus => 1, _ => 0 };
            assert_eq!(-(dz - de), [2, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 1, 1, 2, 3][m as usize] + beta, "{m:?}");
            assert_eq!(-(dz + dn), [4, 0, 0, 0, 0, 1, 2, 3, 4, 1, 2, 3, 2, 3, 3, 5][m as usize], "{m:?}");
        }
    }

    #[test]
    fn decay_constants_follow_the_tiers() {
        let t = nuclides::find(1, 2).unwrap();
        // 12.32 y (NUBASE2020, 1 y = 365.24219878 d), the Detailed_Tier value.
        assert_eq!(lambda(t), core::f64::consts::LN_2 / nuclides::detailed(t).unwrap().half_life_s);
        assert!((lambda(t) - core::f64::consts::LN_2 / (12.32 * 365.24219878 * 86400.0)).abs() < 1e-24);
        assert_eq!((lambda(nuclides::find(1, 0).unwrap()), lambda(NO_NUCLIDE)), (0.0, 0.0));
        // ¹²⁸I has a Detailed_Tier entry since task 3.33; ¹⁰⁸Ag (2.382 min) is Full_Tier only.
        let (i128, ag108) = (nuclides::find(53, 75).unwrap(), nuclides::find(47, 61).unwrap());
        assert_eq!(lambda(i128), core::f64::consts::LN_2 / nuclides::detailed(i128).unwrap().half_life_s);
        assert_eq!(lambda(ag108), core::f64::consts::LN_2 / 142.92f32 as f64);
        for k in 0..full::FULL_N_NUCLIDES as u16 {
            if nuclides::is_stable(k) { assert_eq!(lambda(k), 0.0, "row {k}"); }
            assert!(lambda(k).is_finite() && lambda(k) >= 0.0);
        }
        let x = lambda(t) * 1e22 * FRAME_S;
        assert!((frame_probability(lambda(t), 1e22) - (1.0 - libm::exp(-x))).abs() < 1e-15, "p = 1 − e^(−λsΔt)");
        assert_eq!(frame_probability(lambda(t), 0.0), 0.0);
        assert_eq!(frame_probability(lambda(t), 1e300), 1.0);
    }
}
