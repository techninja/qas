// Unbound_Breakup (subatomic-expansion task 3.19; design Component 14;
// Req 27.5–27.7, 8.2).
//
// From task 3.19 a nucleon op, a decay or a capture may leave an atom with a
// Particle_Unbound_Nuclide: one of the 108 resonances the Full_Tier flags
// `unbound` (⁴H, ⁵He, ⁸C, …), or a (Z, N) outside the listed N range of its
// Z (²He, ⁸H, ¹⁴⁸I; Req 27.1). `decay::step` takes such a nucleus apart at
// the same frame boundary (`run`): before the slot's decay decision, and
// again after a decay that leaves it unbound. One nucleon per step, until
// the atom holds a bound Nuclide.
//
// Which nucleon (`sheds`). A listed resonance sheds by its first direct
// emission mode: a neutron for n … 4n, a proton for p … 3p. A (Z, N)
// outside the listed range sheds towards it: a neutron past its neutron end,
// a proton before its proton end (the side `nuclides::bound_hint` names).
// So ⁴H → ³H + n, ⁵He → ⁴He + n, ²He → ¹H + p (the atom keeps one of the
// two protons), ⁶Be → ⁵Li + p → ⁴He + p, ⁸C in four proton steps, and ¹H
// with ten more neutrons in eight neutron steps to ³H. A 2n or 2p emitter
// sheds one nucleon per step, so every step is a two-body emission and
// writes one Decay_Event (mode `n` or `p`, flag `DF_BREAKUP`) and one
// Composition_Event (cause `decay`, dE = −Q).
//
// Kinematics. Each step is `decay_products::emit`'s two-body emission of a
// neutron or proton Radiation_Particle with exact momentum balance and the
// recoil cap, from the release Q = (M_parent − M_daughter − m_nucleon)·c² of
// the composition masses the Composition_API books: the Nuclide_Table's or,
// for a (Z, N) outside the listed range, the liquid-drop estimate
// (`liquid_drop::mass_u`), when the step carries `DF_ILLUSTRATIVE`. The
// atom keeps its electrons; the nucleon leaves bare.
//
// Q floor (decision; the design's "clamp to 0"). A step whose own Q is
// below `Q_FLOOR_KEV` still sheds its nucleon, with that kinetic energy:
// the liquid-drop estimate calls most heavy unlisted nuclei bound (¹⁴⁸I has
// Q = −2.1 MeV), and a 2p emitter's first proton has no energy alone
// (⁶Be → ⁵Li + p, Q = −0.6 MeV). A floor of 1 keV rather than 0 lets the
// two-body solve have a root for a moving parent, and lets the nucleon fly.
// The energy a step lacks is a debt that the next steps of the same breakup
// repay from their own release (⁵Li → ⁴He + p then takes ⁶Be's 2p Q-value
// less the 1 keV). Both kinds of step carry `DF_Q_CARRIED`, and Q in their
// Decay_Event is the kinetic energy they gave. The ledger books each step's
// borrowing as supplied by `external` and its repayment as returned
// (`Ledger::supplied`), so the sum is unchanged and `external` shows what the
// breakup could not repay.
//
// Draws. A step's nucleon direction is `rng::isotropic` on (seed, Decay,
// frame, 0, slot, k) with k = `K_BREAKUP` + 2·step (k and k + 1), counting
// the steps of the slot within the frame across both calls of `run` and the
// breakup of a capture later at the same boundary (task 3.23, which starts
// from `steps_taken`, the count `Marks` keeps). A decay's own keys are
// k < 32 (`decay_products::K_*`) and a free particle's have sub = 1, so no
// breakup key meets another.
//
// Cap. At most `MAX_BREAKUP_STEPS` steps per slot per frame, the queue's
// `MAX_PENDING_OPS`: the most nucleons one boundary's ops can add. A nucleus
// still unbound after them (only one set by hand can be) goes on at the next
// boundary, counted in `DecayStats::breakup_capped`. Each step removes a
// nucleon and ¹H is bound, so a breakup always ends.
//
// With the Subatomic_Layer off nothing here runs. A bound slot costs one
// table flag read. Nothing here allocates.
use super::composition::{self, NO_NUCLIDE};
use super::composition_api::{self as api, Cause, CompEvent, Origin, U_C2_KJ_MOL};
use super::decay::{self, DecayEvent, KJ_PER_KEV};
use super::decay_modes::{Mode, DF_ILLUSTRATIVE};
use super::decay_products::{self as dp, Body, StepIn};
use super::ledger::Col;
use super::nuclides::{self, full};
use super::particles::Kind;
use super::types::{State, ATOM_STRIDE, MAX_ATOMS};

/// Breakup steps one slot takes at most per frame (see the module comment).
pub const MAX_BREAKUP_STEPS: u32 = super::composition_api::MAX_PENDING_OPS as u32;
/// Draw k of step 0's nucleon direction; step s draws k = `K_BREAKUP` + 2s and k + 1.
pub const K_BREAKUP: u32 = 32;
/// Kinetic energy (keV) a breakup step gives at least (see the module comment).
pub const Q_FLOOR_KEV: f64 = 1.0;
/// Decay_Event flag: an Unbound_Breakup step.
pub const DF_BREAKUP: u16 = 256;
/// Decay_Event flag: the step's Q is not its own mass difference: it was
/// raised to `Q_FLOOR_KEV`, or it repaid an earlier step's floor.
pub const DF_Q_CARRIED: u16 = 512;

/// The nucleon a (Z, N) sheds next, `Mode::Neutron` or `Mode::Proton`, when
/// it is a Particle_Unbound_Nuclide; None when it is bound or Z is outside
/// 1…118 (see the module comment).
pub fn sheds(z: u8, n: u16) -> Option<Mode> {
    if z == 0 || z > nuclides::max_z() { return None; }
    let past_neutron_end = || full::n_range(z).is_some_and(|(_, hi)| n > hi as u16);
    let neutron = match nuclides::find(z, n) {
        Some(k) if !full::is_unbound(k) => return None,
        Some(k) => nuclides::direct_emission_of(k).map_or_else(past_neutron_end, |s| s > 0),
        None => past_neutron_end(),
    };
    // ¹H's side has no proton to lose and N = 0 no neutron (never reached:
    // Z 1 is unbound only on its neutron side, and a neutron end is N ≥ 1).
    match (neutron, z, n) {
        (true, _, 0) | (false, 1, _) => None,
        (true, ..) => Some(Mode::Neutron),
        (false, ..) => Some(Mode::Proton),
    }
}

/// The slot may hold a Particle_Unbound_Nuclide: its Full_Tier row is flagged
/// `unbound`, or it has none and Z is in the table.
fn maybe_unbound(st: &State, slot: usize) -> bool {
    match st.comp.nuclide[slot] {
        NO_NUCLIDE => (1..=nuclides::max_z()).contains(&st.comp.z[slot]),
        k => full::is_unbound(k),
    }
}

/// Per slot, frame + 1 of the slot's last breakup step and the step count
/// it reached in that frame (`State::breakup_marks`), so a capture later in
/// the same boundary (task 3.23) continues the count and its keys.
/// Preallocated by `State::new`.
#[derive(Clone, Debug, PartialEq)]
pub struct Marks { pub frame: Vec<u64>, pub steps: Vec<u32> }

impl Default for Marks {
    fn default() -> Self { Self::new() }
}

impl Marks {
    pub fn new() -> Self { Marks { frame: vec![0; MAX_ATOMS], steps: vec![0; MAX_ATOMS] } }
}

/// The breakup steps `slot` has taken in this frame (0 for none): the step
/// index its next breakup at this boundary starts from.
pub fn steps_taken(st: &State, slot: usize) -> u32 {
    let m = &st.breakup_marks;
    if m.frame[slot] == st.frame_count + 1 { m.steps[slot] } else { 0 }
}

/// Take `slot` apart if it holds a Particle_Unbound_Nuclide, from step
/// `first` of this frame (0 before its decay decision, the count the first
/// call returned after a decay). Returns the next step index.
pub fn run(st: &mut State, slot: usize, first: u32) -> u32 { run_with(st, slot, first, 0.0) }

/// `run` whose first step owes `debt` (kJ/mol) already: a neutron capture
/// that made an unbound nucleus (task 3.23) passes minus its excitation E*,
/// which the outside lent it (`Ledger::supplied`), so the shed nucleon takes
/// the capture's centre-of-mass kinetic energy (the 1 keV floor still
/// applies). The step count is recorded in `State::breakup_marks`.
pub fn run_with(st: &mut State, slot: usize, first: u32, debt: f64) -> u32 {
    if !maybe_unbound(st, slot) { return first; }
    let (mut step, mut debt) = (first, debt);
    while let Some(mode) = sheds(st.comp.z[slot], composition::neutrons(st, slot)) {
        if step >= MAX_BREAKUP_STEPS {
            st.decay_stats.breakup_capped += 1;
            break;
        }
        debt = shed(st, slot, mode, step, debt);
        step += 1;
    }
    if step != first {
        st.breakup_marks.frame[slot] = st.frame_count + 1;
        st.breakup_marks.steps[slot] = step;
    }
    step
}

/// One step: `slot` sheds a nucleon of `mode`, drawing at step `step`, with
/// the energy debt `debt` (kJ/mol) of the steps before; returns the debt it
/// leaves (see the module comment).
fn shed(st: &mut State, slot: usize, mode: Mode, step: u32, debt: f64) -> f64 {
    let b = slot * ATOM_STRIDE;
    let (z0, n0, e) = (st.comp.z[slot], composition::neutrons(st, slot), st.comp.ne[slot]);
    let parent = st.comp.nuclide[slot];
    let (dz, dn, _) = mode.delta();
    let (z1, n1) = ((z0 as i32 + dz) as u8, (n0 as i32 + dn) as u16);
    let m_before = decay::comp_mass(parent, z0, n0, e);
    let (m_old, v_old) = (st.atoms[b + 9], [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]]);
    {
        let c = &mut st.comp;
        (c.z[slot], c.n[slot], c.nuclide[slot]) = (z1, n1 as i16, nuclides::find(z1, n1).unwrap_or(NO_NUCLIDE));
        c.origin[slot] = Origin::default();
    }
    composition::derive(st, slot);
    let daughter = st.comp.nuclide[slot];
    let d_mass_u = decay::comp_mass(daughter, z1, n1, e) - m_before;
    let kind = if mode == Mode::Neutron { Kind::Neutron } else { Kind::Proton };
    // The step's own release, as `emit` sums it: −(ΔM + m_nucleon)·c².
    let own = 0.0 - (d_mass_u + Body::Particle(kind).rest_u()) * U_C2_KJ_MOL;
    let avail = own - debt;
    let kinetic = avail.max(Q_FLOOR_KEV * KJ_PER_KEV);
    let carry = kinetic - own;
    let em = dp::emit(st, slot, &StepIn { mode, q_kev: kinetic / KJ_PER_KEV, last: true, d_mass_u, carry_kj: carry,
                                          m_old, v_old, cdf: None, level: None, k_nucleus: K_BREAKUP + 2 * step });
    st.ledger.supplied(Col::RestMass, carry);
    st.decay_stats.steps += 1;
    st.decay_stats.breakup += 1;
    let mut flags = DF_BREAKUP | em.flags as u16;
    if parent == NO_NUCLIDE || daughter == NO_NUCLIDE { flags |= DF_ILLUSTRATIVE as u16; }
    if carry != 0.0 { flags |= DF_Q_CARRIED; }
    let q_kev = kinetic / KJ_PER_KEV;
    let ev = DecayEvent { frame: st.frame_count, slot: slot as i64, parent_particle: -1, before: (z0, n0),
                          after: (z1, n1), parent, daughter, mode, q_kev, level_kev: 0.0, flags,
                          n_particles: em.n_particles, first_particle: em.first_particle, nu_kev: em.nu_kev,
                          recoil_kev: em.recoil_kev, medium_kev: em.medium_kev };
    decay::log(st, &ev);
    let ce = CompEvent { frame: st.frame_count, slot, before: (z0, n0, e), after: (z1, n1, e), cause: Cause::Decay,
                         de_kj: 0.0 - q_kev * KJ_PER_KEV };
    api::log_comp_event(st, &ce);
    kinetic - avail
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unbound_nuclei_shed_by_their_mode_or_towards_the_listed_range() {
        use Mode::{Neutron as N, Proton as P};
        // Listed resonances by their first direct mode.
        assert_eq!([sheds(1, 3), sheds(1, 4), sheds(2, 3), sheds(3, 2), sheds(4, 2), sheds(6, 2)],
                   [Some(N), Some(N), Some(N), Some(P), Some(P), Some(P)]);
        // Outside the listed range: ²He and ¹⁰⁵I on the proton side, ⁸H and ¹⁴⁸I on the neutron side.
        assert_eq!([sheds(2, 0), sheds(53, 52), sheds(1, 7), sheds(53, 95), sheds(118, 178)],
                   [Some(P), Some(P), Some(N), Some(N), Some(N)]);
        // Bound, or outside 1…118.
        assert_eq!([sheds(1, 0), sheds(1, 2), sheds(2, 2), sheds(4, 4), sheds(53, 74), sheds(0, 1), sheds(119, 180)],
                   [None; 7]);
        // Every listed resonance sheds the kind its bound hint names, and
        // every chain from it ends bound inside the cap.
        for k in 0..full::FULL_N_NUCLIDES as u16 {
            if full::isomer(k) != 0 || !full::is_unbound(k) { continue; }
            let (mut z, mut n) = (full::z(k), full::n(k) as u16);
            let h = nuclides::bound_hint(z, n).unwrap();
            assert_eq!(sheds(z, n), Some(if h.sheds > 0 { N } else { P }), "Z {z} N {n}");
            let mut steps = 0;
            while let Some(m) = sheds(z, n) {
                let (dz, dn, _) = m.delta();
                (z, n) = ((z as i32 + dz) as u8, (n as i32 + dn) as u16);
                steps += 1;
            }
            assert!(nuclides::is_bound(z, n) && steps <= 4, "row {k}: {steps} steps to Z {z} N {n}");
        }
        // Far outside: ¹H with ten more neutrons needs 8 steps; ²³⁸U with 64 more, 60.
        let chain = |mut z: u8, mut n: u16| {
            let mut s = 0;
            while let Some(m) = sheds(z, n) { let (dz, dn, _) = m.delta(); (z, n) = ((z as i32 + dz) as u8, (n as i32 + dn) as u16); s += 1; }
            (s, z, n)
        };
        assert_eq!(chain(1, 10), (8, 1, 2));
        let (s, z, n) = chain(92, 146 + 64);
        assert!(z == 92 && s < MAX_BREAKUP_STEPS && nuclides::is_bound(92, n), "{s} {z} {n}");
        assert_eq!((K_BREAKUP, MAX_BREAKUP_STEPS, DF_BREAKUP, DF_Q_CARRIED), (32, 64, 256, 512));
    }
}
