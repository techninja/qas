// QAS physics — Particle_Interactions: radiation hands its energy and
// momentum to the atoms (subatomic-expansion task 3.9; design Components 5,
// 6, D5, D7; Req 12.1, 12.5, 12.6, 13.1–13.5).
//
// Where (Req 12.1). Once per frame at the frame boundary, inside the
// transport walk (`particles::transport`): every charged Radiation_Particle
// (electron, positron, α, proton; a photon's interactions are Phase C's and
// a neutron's or proton's capture is `capture`'s, tasks 3.23 and 3.24,
// through the same candidate rule, `each_candidate`; a proton's capture test
// runs before this segment's encounters) tests, per 25 pm segment, the atoms whose
// closest approach to its straight track lies in that segment (`segment`).
// The candidates come from the cell list (`st.cell_list`, rebuilt from the
// current positions when a charged particle lives, `begin`), from the cells
// within `R_INT_PM` of the segment, so a particle far from every atom does
// no per-atom work. An atom is met at its foot t on the track, s_a ≤ t < s_b,
// so one pass meets it once, with impact parameter b < `R_INT_PM` = 100 pm.
// On its first walk a particle skips the atom it was born at (within
// `R_SOURCE_PM`): a decay product's daughter, a δ electron's ion.
//
// Ionisation (Req 12.5). The energy a charged particle of charge z and speed
// βc gives a free electron at impact parameter b is Bohr's classical impulse
// transfer (N. Bohr, Phil. Mag. 25, 10 (1913)),
//
//   W(b) = 2 z² (e²/4πε₀)² / (m_e c² β² b²),
//
// capped at the kinematic maximum W_max (2 m_e c² β²γ² / (1 + 2γ m_e/M +
// (m_e/M)²) for a heavy particle, T/2 for an electron or a positron). Taken
// over b this is Thomson's classical ionisation cross section σ = 2π z² e⁴ /
// (m_e v²) · (1/IE − 1/W_max) per electron (J. J. Thomson, Phil. Mag. 23, 449
// (1912)): an Illustrative_Marker quantity, one electron per atom, the outer
// one. The atom is ionised, through `apply_op(.., RemoveE,
// Cause::Ionization)`, when W exceeds its current ionization energy
// IE(Z, q) from the Ionization_Table; below it nothing happens (excitation
// is the Phase C Excitation_Engine's). The particle keeps its direction and
// loses W; the freed electron leaves as a δ-electron Radiation_Particle with
// the rest, W − IE less the ion's recoil.
//
// Task 7.2 uses the same solve for continuous electron/positron loss handed
// to the nearest segment atom (`deposit_ionisation`). Its Composition_Event
// cause is `Deposition`; the Interaction_Event remains `Ionization`, because
// the physical event and its secondary fields are the same. Water/argon
// material selection and the one-atom hand-off are illustrative.
//
// Kinematics (Req 13.1, 13.2; exact in the simulation's own mechanics, as
// `decay_products`). The incident (relativistic) loses W and the momentum
// Δp = p(T) − p(T − W) along its track. The δ electron leaves at the
// binary-encounter angle cos θ = W(E + m_e c²)/(pc·√(W² + 2W m_e c²)) of a
// free electron (E, p the incident's), turned toward a positive incident's
// track and away from a negative one's. The ion (Newtonian, the MD mass the
// op gives it, `composition::mass_of`) takes the rest of the momentum: the
// electron's momentum s solves
//
//   T_e(s) + |P_atom + Δp·u − s·d_e|²/2M' = W − IE + KE_atom
//
// (`decay_products::massive`, convex, one root), so momentum closes by
// construction and energy to the rounding of the solve. An encounter with
// no root is skipped.
//
// Electron capture (Req 12.6). An electron whose kinetic energy is below
// the Coulomb energy q·e²/4πε₀·max(b, a₀) of a cation of charge q at its
// closest approach is bound there (the classical capture criterion, floored
// at the Bohr radius so that only an electron below q Hartree energies,
// q·27.2 eV, is ever "slow"), and the ion
// takes it through `apply_op(.., AddE, Cause::Capture)`: radiative
// recombination. The binding released, IE(Z, q − 1) from the
// Ionization_Table, plus the electron's kinetic energy, leaves as one
// photon along a keyed isotropic direction, with the ion's exact recoil
// (`decay_products::massless`). Only cations capture: a neutral atom's
// electron attachment is left out (the criterion gives it no binding). A
// kernel-born He²⁺ or H⁺ (task 3.21) gathers its electrons this way.
//
// Impulse_Channel and the cap (Req 13.1, 13.4; D7). The ion's velocity is
// set at the frame boundary from its solved momentum, with the energy booked
// against the particle columns (not External_Work, which `add_impulse`
// books for the user's tools). Its velocity change over the frame's
// interactions, measured from its velocity at the first one (`touch`), is
// capped at `decay_products::recoil_cap(M)` = min(15 pm/fs, √(2·2000
// kJ/mol / M)), the limit of the task 3.6 recoil scan; above it the ion keeps
// the capped change along the same direction and the excess kinetic energy,
// with its momentum, goes to the ledger's `medium` column (`IXF_CAPPED`).
// *Deviation (Req 13.4):* the excess goes to the medium instead of staying
// with the particle, which has already walked on; momentum and energy still
// close through the medium.
//
// Ledger (Component 6). `particle_ke` loses the incident's W and gains the
// secondary's kinetic energy (or a captured electron's T leaves it and the
// photon's arrives); `ionization` takes the op's dE (+IE, or −IE(Z, q − 1));
// `rest_mass` moves nothing, because the electron's rest energy stays in the
// column whether it is in the atom or a particle (`Cause::electron_to_particle`);
// `medium` takes the cap; the atom's kinetic energy is read from the atoms.
// A secondary the full buffer drops leaves as escaped energy, its rest
// energy through `Ledger::rest_leaves` (`IXF_UNSPAWNED`). The PE the ion's new
// charge adds at fixed positions is booked into `ionization` by `pe_jump`.
//
// Non-finite guard (Req 13.5; Error Handling). Every interaction checks its
// results before it changes anything and is skipped, with a `Guard` event,
// if one is not finite. After the pass `guard` checks the atoms it touched
// and the live particles; a non-finite atom gets back its velocity from
// before the frame's interactions and a non-finite particle is removed, each
// with a `Guard` event (`IXF_NONFINITE`), and the run continues (the
// design's "stops the step" became "flags and continues" at the task 3.9
// brief). Neither has fired in any test.
//
// Draws. Only the recombination photon's direction is random:
// `rng::isotropic(seed, Particle, frame, 0, particle id, K_RECOMB_DIR)`, k 0
// and 1. An electron captures at most once, so no key repeats. The Particle
// stream's keys: sub 0 with the particle's per-run id in the slot key, k 0–1
// recombination, k 2–7 reserved for later per-particle interaction draws
// (task 3.27's annihilation photons); task 3.27's per-segment scattering
// takes k 8–9 with sub = 1 + the segment index, so no two uses share a key.
//
// Log. Each interaction writes one Interaction_Event (`IX_*`,
// `MAX_INTERACT_LOG` per frame, more counted in `InteractStats::overflow`):
// the CLI `IX` lines under `--events`, `wasm_interact_log`, the worker's
// `interactLog` read. Nothing here allocates.
use super::composition;
use super::composition_api::{self as api, Cause, Op};
use super::decay::KJ_PER_KEV;
use super::decay_products::{ke_of, massive, massless, p_of, recoil_cap};
use super::ionization;
use super::ledger::Col;
use super::particles::{
    self, Kind, C_PM_PER_FS, TAG_ANNIHILATION, TAG_CHARGED_DEPOSIT, TAG_PHOTON_INTERACT,
};
use super::qeq::KJ_PER_EV;
use super::rng::{self, Stream};
use super::types::*;

/// hc in keV·pm (the same digits as eV·nm).
pub const HC_KEV_PM: f64 = 1239.841_984_332_002_6;
/// Electron Compton wavelength h/(m_e c), pm (CODATA 2018).
pub const COMPTON_PM: f64 = 2.426_310_238_67;
/// Illustrative photoabsorption radius. The rest of `R_INT_PM` is the
/// illustrative Compton cross section.
pub const R_PHOTO_PM: f64 = 20.0;
const SUB_PHOTON_BASE: u32 = 256;
const K_COMPTON_POLAR: u32 = 0;
const K_COMPTON_AZIMUTH: u32 = 1;
/// Draw k of the annihilation pair direction on Particle/sub 0.
pub const K_ANNIHILATION_DIR: u32 = 2;

/// Largest impact parameter (pm) of an encounter.
pub const R_INT_PM: f64 = 100.0;
/// A particle's first walk skips the atom within this distance (pm) of its
/// birth point: the atom it came from.
pub const R_SOURCE_PM: f64 = 1e-3;
/// e²/4πε₀ in keV·pm (`K_COUL` in kJ/mol·pm): 1.43996 keV·pm.
pub const E2_KEV_PM: f64 = K_COUL / KJ_PER_KEV;
/// Bohr radius a₀ (pm; CODATA 2018, 5.291 772 109 03·10⁻¹¹ m): the
/// smallest distance of the capture criterion, so an electron is captured
/// only below q·e²/4πε₀a₀ = q·27.2 eV (q Hartree energies) however close it
/// passes.
pub const BOHR_PM: f64 = 52.917_721_090_3;
/// Draw k of the recombination photon's direction (k, k + 1), Particle stream.
pub const K_RECOMB_DIR: u32 = 0;
/// Interaction_Events kept per frame; more are counted.
pub const MAX_INTERACT_LOG: usize = 256;
/// f64 per Interaction_Event: `[frame, type, particle, kind, slot, z, q0,
/// b_pm, deposit_kev, bind_kev, secondary, secondary_kev, recoil_kev,
/// medium_kev, flags]`.
pub const IX_STRIDE: usize = 15;
pub const IX_FRAME: usize = 0;
/// `Ix` code.
pub const IX_TYPE: usize = 1;
/// The particle's id and kind code (−1 for a detachment).
pub const IX_PARTICLE: usize = 2;
pub const IX_KIND: usize = 3;
/// The atom, its Z and its charge before.
pub const IX_SLOT: usize = 4;
pub const IX_Z: usize = 5;
pub const IX_Q0: usize = 6;
/// Impact parameter (pm), 0 for a detachment.
pub const IX_B_PM: usize = 7;
/// Ionisation: the incident's energy loss W; capture: the electron's kinetic energy (keV).
pub const IX_DEPOSIT_KEV: usize = 8;
/// The Ionization_Table binding paid (ionisation) or released (capture), keV.
pub const IX_BIND_KEV: usize = 9;
/// The δ electron, recombination photon or shed electron: its id (−1 for
/// none) and kinetic energy (keV).
pub const IX_SECONDARY: usize = 10;
pub const IX_SECONDARY_KEV: usize = 11;
/// ½M'|Δv|² of the ion after the cap, and the cap's deposit (keV).
pub const IX_RECOIL_KEV: usize = 12;
pub const IX_MEDIUM_KEV: usize = 13;
/// `IXF_*` bits.
pub const IX_FLAGS: usize = 14;
/// The ion's velocity change hit the cap; the excess went to `medium`.
pub const IXF_CAPPED: u32 = 1;
/// The secondary found no room in the buffer and left as escaped energy.
pub const IXF_UNSPAWNED: u32 = 2;
/// The guard found a non-finite value (see the module comment).
pub const IXF_NONFINITE: u32 = 4;

/// Interaction_Event types.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ix { Ionization = 1, Capture = 2, Detachment = 3, Guard = 4,
              Photoelectric = 5, Compton = 6, Annihilation = 7 }

impl Ix {
    pub fn from_code(c: u8) -> Option<Ix> {
        [Ix::Ionization, Ix::Capture, Ix::Detachment, Ix::Guard, Ix::Photoelectric, Ix::Compton, Ix::Annihilation]
            .get(c.wrapping_sub(1) as usize).copied()
    }
    pub fn name(self) -> &'static str {
        ["ionization", "capture", "detachment", "guard", "photoelectric", "compton", "annihilation"]
            [self as usize - 1]
    }
}

/// Counters since the load.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct InteractStats {
    /// Atom–particle encounters inside `R_INT_PM` tested.
    pub encounters: u64,
    pub ionized: u64,
    pub captured: u64,
    pub photoelectric: u64,
    pub compton: u64,
    pub annihilated: u64,
    /// Unbound_Anion electrons shed (`detach`).
    pub detached: u64,
    /// Interactions whose ion hit the velocity cap.
    pub capped: u64,
    /// Secondaries booked as escaped for want of room.
    pub unspawned: u64,
    /// Guard events.
    pub nonfinite: u64,
    /// Interaction_Events not logged (the frame's log was full).
    pub overflow: u64,
}

/// Interaction state (`State::interact`), preallocated by `State::new`.
#[derive(Clone, Debug, PartialEq)]
pub struct Interact {
    /// Per slot, frame + 1 of the slot's first interaction in that frame.
    pub stamp: Vec<u64>,
    /// Per slot, its velocity before that frame's first interaction.
    pub v_start: Vec<f64>,
    /// Force buffer of `pe_jump::probe` (3 per atom).
    pub force_save: Vec<f64>,
    /// This frame's Interaction_Events.
    pub log: Vec<f64>,
    pub n_log: usize,
    pub stats: InteractStats,
    /// The Subatomic_Layer's frame boundary is running (`begin_frame` …
    /// `end_frame`): `composition::derive` notes each change (`note_change`).
    pub in_frame: bool,
    /// `derive` calls inside frame boundaries since the load: the
    /// `pe_jump` stages compare it before and after each stage.
    pub edits: u64,
    /// Per slot, frame + 1 of its last composition change at a boundary,
    /// and this boundary's changed slots in order, each once (the
    /// Unbound_Anion check, `detach`).
    pub comp_stamp: Vec<u64>,
    pub changed: Vec<u16>,
    pub n_changed: usize,
}

impl Default for Interact {
    fn default() -> Self { Self::new() }
}

impl Interact {
    pub fn new() -> Self {
        Interact { stamp: vec![0; MAX_ATOMS], v_start: vec![0.0; 3 * MAX_ATOMS], force_save: vec![0.0; 3 * MAX_ATOMS],
                   log: vec![0.0; MAX_INTERACT_LOG * IX_STRIDE], n_log: 0, stats: InteractStats::default(),
                   in_frame: false, edits: 0, comp_stamp: vec![0; MAX_ATOMS], changed: vec![0; MAX_ATOMS], n_changed: 0 }
    }
}

/// `composition::derive` changed `slot`: inside a frame boundary, count it
/// and list the slot (once per boundary). Outside one (a loader, a page
/// edit between frames) nothing is noted.
pub fn note_change(st: &mut State, slot: usize) {
    let f = st.frame_count + 1;
    let x = &mut st.interact;
    if !x.in_frame || slot >= MAX_ATOMS { return; }
    x.edits += 1;
    if x.comp_stamp[slot] != f {
        x.comp_stamp[slot] = f;
        x.changed[x.n_changed] = slot as u16;
        x.n_changed += 1;
    }
}

/// This boundary's changed slots, in the order they first changed.
pub fn changed(st: &State) -> &[u16] { &st.interact.changed[..st.interact.n_changed] }

/// The end of the Subatomic_Layer's frame boundary.
pub fn end_frame(st: &mut State) { st.interact.in_frame = false; }

/// What a segment's encounters did to the particle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hit { None, Slowed, Absorbed, Scattered }

/// This frame's Interaction_Events, `IX_STRIDE` f64 each.
pub fn events(st: &State) -> &[f64] { &st.interact.log[..st.interact.n_log * IX_STRIDE] }

/// The start of the Subatomic_Layer's frame boundary: clear the frame's log
/// and changed slots, and note the changes from here (`note_change`).
pub fn begin_frame(st: &mut State) {
    let x = &mut st.interact;
    (x.n_log, x.n_changed, x.in_frame) = (0, 0, true);
}

/// The start of a transport pass: true when a charged particle lives, after
/// rebuilding the cell list from the current positions.
pub fn begin(st: &mut State) -> bool {
    let charged = charged_live(st);
    if charged { rebuild_cells(st); }
    charged
}

/// A charged Radiation_Particle lives: the transport may change an atom
/// (an interaction, or a stopped proton or α becoming one).
pub fn charged_live(st: &State) -> bool {
    let p = &st.particles;
    (0..p.n).any(|i| Kind::from_code(p.kind[i]).is_some_and(|k| k.charge() != 0))
}

/// An externally injected photon lives and may take a Phase C matter path.
/// Kernel-born Phase B photons remain ballistic for start-hash compatibility.
pub fn photon_live(st: &State) -> bool {
    let p = &st.particles;
    (0..p.n).any(|i| {
        p.kind[i] == Kind::Photon as u8 && p.tag[i] & TAG_PHOTON_INTERACT != 0
    })
}

/// Rebuild the cell list from the current positions (a kernel-born atom joins it).
pub fn rebuild_cells(st: &mut State) {
    let (w, h, d, u) = (st.width_pm, st.height_pm, st.depth_pm, st.cfg.cells_uniform);
    st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d, u);
}

pub(super) fn log(st: &mut State, row: &[f64; IX_STRIDE]) {
    let x = &mut st.interact;
    if x.n_log >= MAX_INTERACT_LOG { x.stats.overflow += 1; return; }
    x.log[x.n_log * IX_STRIDE..(x.n_log + 1) * IX_STRIDE].copy_from_slice(row);
    x.n_log += 1;
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn axpy(a: [f64; 3], k: f64, b: [f64; 3]) -> [f64; 3] { [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]] }
fn finite3(a: [f64; 3]) -> bool { a.iter().all(|x| x.is_finite()) }
fn vel(st: &State, slot: usize) -> [f64; 3] { let b = slot * ATOM_STRIDE; [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]] }
fn pos(st: &State, slot: usize) -> [f64; 3] { let b = slot * ATOM_STRIDE; [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]] }

/// The velocity `slot` had before this frame's first interaction (stamped now if none).
pub fn touch(st: &mut State, slot: usize) -> [f64; 3] {
    let f = st.frame_count + 1;
    if st.interact.stamp[slot] != f {
        st.interact.stamp[slot] = f;
        let v = vel(st, slot);
        st.interact.v_start[3 * slot..3 * slot + 3].copy_from_slice(&v);
    }
    let v = &st.interact.v_start[3 * slot..3 * slot + 3];
    [v[0], v[1], v[2]]
}

/// Set `slot`'s velocity to `v_new` (MD mass `m`) through the capped
/// Impulse_Channel (see the module comment); returns (the velocity set, the
/// kinetic energy the cap sent to `medium` in kJ/mol), booking the medium.
/// A neutron capture (task 3.23) sets its Compound_Nucleus through it too.
pub(super) fn kick(st: &mut State, slot: usize, v_new: [f64; 3], m: f64) -> ([f64; 3], f64) {
    let v0 = touch(st, slot);
    let dv = axpy(v_new, -1.0, v0);
    let (speed, cap) = (libm::sqrt(dot(dv, dv)), recoil_cap(m));
    let v = if speed > cap { axpy(v0, cap / speed, dv) } else { v_new };
    let medium = if speed > cap { 0.5 * m * (dot(v_new, v_new) - dot(v, v)) } else { 0.0 };
    if speed > cap {
        st.ledger.add(Col::Medium, medium);
        st.interact.stats.capped += 1;
    }
    let b = slot * ATOM_STRIDE;
    for a in 0..3 { st.atoms[b + 3 + a] = v[a]; }
    (v, medium)
}

/// Spawn a secondary of `kind` (`t_kj` > 0) at `at` along `d`, booking its
/// kinetic energy; or book it as escaped (its rest energy through
/// `rest_leaves`). Returns (its id or −1, its kinetic energy in keV, unspawned).
fn secondary(st: &mut State, kind: Kind, at: [f64; 3], d: [f64; 3], t_kj: f64) -> (f64, f64, bool) {
    let t_kev = t_kj / KJ_PER_KEV;
    match particles::spawn(st, kind, at, d, t_kev) {
        Ok(id) => {
            st.ledger.add(Col::ParticleKe, t_kev * KJ_PER_KEV);
            (id as f64, t_kev, false)
        }
        Err(_) => {
            st.ledger.add(Col::Escaped, t_kj.max(0.0));
            st.ledger.rest_leaves(kind.rest_kj());
            st.interact.stats.unspawned += 1;
            (-1.0, t_kev, true)
        }
    }
}

/// A unit vector perpendicular to unit `u` (a fixed construction, for b = 0;
/// the scattering's azimuth origin, task 3.27).
pub(super) fn perpendicular(u: [f64; 3]) -> [f64; 3] {
    let a = if u[0].abs() <= u[1].abs() && u[0].abs() <= u[2].abs() { [1.0, 0.0, 0.0] }
            else if u[1].abs() <= u[2].abs() { [0.0, 1.0, 0.0] } else { [0.0, 0.0, 1.0] };
    let w = axpy(a, -dot(a, u), u);
    let n = libm::sqrt(dot(w, w));
    [w[0] / n, w[1] / n, w[2] / n]
}

/// The cells of one axis within `r` of coordinate `x`: (count, indices).
fn axis_cells(n: usize, e: f64, cw: f64, x: f64, r: f64, periodic_z: Option<f64>) -> (usize, [usize; 8]) {
    let mut out = [0usize; 8];
    if n <= 1 { return (1, out); }
    let idx = |c: f64| {
        let c = match periodic_z { Some(d) => (c + d * 0.5).rem_euclid(d), None => c.rem_euclid(e) };
        ((c / cw) as usize).min(n - 1)
    };
    let (mut c, end) = (idx(x - r), idx(x + r));
    let mut k = 0;
    loop {
        out[k] = c;
        k += 1;
        if c == end || k == n.min(8) { break; }
        c = (c + 1) % n;
    }
    (k, out)
}

/// The encounters of live record `i` on its segment [s_a, s_b) of the track
/// p0 + u·s (see the module comment). `first`: the particle's first walk.
pub fn segment(st: &mut State, i: usize, p0: [f64; 3], u: [f64; 3], s_a: f64, s_b: f64, first: bool) -> Hit {
    let Some(kind) = Kind::from_code(st.particles.kind[i]) else { return Hit::None };
    let mut hit = Hit::None;
    each_candidate(st, p0, u, s_a, s_b, first, |st, slot, bp, bv| {
        st.interact.stats.encounters += 1;
        match encounter(st, i, kind, slot, bp, bv, u) {
            Hit::Absorbed => { hit = Hit::Absorbed; true }
            Hit::Scattered => { hit = Hit::Scattered; true }
            Hit::Slowed => { hit = Hit::Slowed; false }
            Hit::None => false,
        }
    });
    hit
}

/// Nearest atom met by this segment, with deterministic slot tie-breaking.
/// Electron/positron continuous loss uses it for task 7.2's illustrative
/// nearby-atom deposit. The first segment skips the source atom exactly as
/// the discrete interaction path does.
pub(super) fn deposition_target(
    st: &mut State,
    p0: [f64; 3],
    u: [f64; 3],
    s_a: f64,
    s_b: f64,
    first: bool,
) -> Option<(usize, f64, [f64; 3])> {
    let mut best: Option<(usize, f64, [f64; 3])> = None;
    each_candidate(st, p0, u, s_a, s_b, first, |_, slot, bp, bv| {
        if best.is_none_or(|(s, b, _)| bp < b || (bp == b && slot < s)) {
            best = Some((slot, bp, bv));
        }
        false
    });
    best
}

/// Visit, in cell order, every active atom whose closest approach to the
/// track p0 + u·s falls in [s_a, s_b) at an impact parameter below
/// `R_INT_PM` (on the first walk, not the atom within `R_SOURCE_PM` of the
/// birth point), from `st.cell_list`: `visit(st, slot, b, b_vec)`, where
/// `b_vec` points from the track to the atom, until it returns true. The
/// candidate rule of the charged particles' interactions (`segment`) and of
/// neutron and proton capture (tasks 3.23, 3.24, `capture::segment`).
pub(super) fn each_candidate(st: &mut State, p0: [f64; 3], u: [f64; 3], s_a: f64, s_b: f64, first: bool,
                             mut visit: impl FnMut(&mut State, usize, f64, [f64; 3]) -> bool) {
    let b = particles::Bounds::of(st);
    let sm = 0.5 * (s_a + s_b);
    let m = [b.wrap(0, p0[0] + u[0] * sm), b.wrap(1, p0[1] + u[1] * sm), b.wrap(2, p0[2] + u[2] * sm)];
    let r = R_INT_PM + 0.5 * (s_b - s_a);
    let cl = &st.cell_list;
    let uni = st.cfg.cells_uniform;
    let width = |e: f64| if uni { uniform_axis(e).1 } else { R_CUT };
    let (ew, eh) = (st.width_pm.max(R_CUT), st.height_pm.max(R_CUT));
    let ed = if st.depth_pm > 0.0 { st.depth_pm.max(R_CUT) } else { R_CUT };
    let (nx, xs) = axis_cells(cl.nx, ew, width(ew), m[0], r, None);
    let (ny, ys) = axis_cells(cl.ny, eh, width(eh), m[1], r, None);
    let (nz, zs) = axis_cells(cl.nz, ed, width(ed), m[2], r, Some(ed));
    let (cnx, cny) = (cl.nx, cl.ny);
    for &cz in &zs[..nz] {
        for &cy in &ys[..ny] {
            for &cx in &xs[..nx] {
                let mut j = st.cell_list.head[cx + cy * cnx + cz * cnx * cny];
                while j >= 0 {
                    let slot = j as usize;
                    j = st.cell_list.next[slot];
                    if !st.active[slot] { continue; }
                    let a = pos(st, slot);
                    let (dx, dy, dz) = mic(a[0] - m[0], a[1] - m[1], a[2] - m[2], st.width_pm, st.height_pm, st.depth_pm);
                    if dx * dx + dy * dy + dz * dz > r * r { continue; }
                    // The atom's image near the track, in the track's coordinates.
                    let img = [p0[0] + u[0] * sm + dx, p0[1] + u[1] * sm + dy, p0[2] + u[2] * sm + dz];
                    let t = dot(axpy(img, -1.0, p0), u);
                    if !(t >= s_a && t < s_b) { continue; }
                    let bv = axpy(img, -1.0, axpy(p0, t, u));
                    let bp = libm::sqrt(dot(bv, bv));
                    if !(bp < R_INT_PM) { continue; }
                    let from = axpy(img, -1.0, p0);
                    if first && dot(from, from) < R_SOURCE_PM * R_SOURCE_PM { continue; }
                    if visit(st, slot, bp, bv) { return; }
                }
            }
        }
    }
}

/// The active cation (charge Z − e ≥ 1) nearest to the point `at` within
/// `R_INT_PM`, by the minimum image, from `st.cell_list`, as (slot,
/// distance); the first in cell order on a tie. `skip`: on a particle's
/// first walk its birth point, whose atom (within `R_SOURCE_PM`) is passed
/// over, so a δ electron that stops at once is not handed back to the ion it
/// left (task 3.27, the stopped electron's capture, `particle_stop::at_rest`).
pub(super) fn nearest_cation(st: &State, at: [f64; 3], skip: Option<[f64; 3]>) -> Option<(usize, f64)> {
    let cl = &st.cell_list;
    let uni = st.cfg.cells_uniform;
    let width = |e: f64| if uni { uniform_axis(e).1 } else { R_CUT };
    let (ew, eh) = (st.width_pm.max(R_CUT), st.height_pm.max(R_CUT));
    let ed = if st.depth_pm > 0.0 { st.depth_pm.max(R_CUT) } else { R_CUT };
    let (nx, xs) = axis_cells(cl.nx, ew, width(ew), at[0], R_INT_PM, None);
    let (ny, ys) = axis_cells(cl.ny, eh, width(eh), at[1], R_INT_PM, None);
    let (nz, zs) = axis_cells(cl.nz, ed, width(ed), at[2], R_INT_PM, Some(ed));
    let dist = |a: [f64; 3], p: [f64; 3]| {
        let (dx, dy, dz) = mic(a[0] - p[0], a[1] - p[1], a[2] - p[2], st.width_pm, st.height_pm, st.depth_pm);
        libm::sqrt(dx * dx + dy * dy + dz * dz)
    };
    let mut best: Option<(usize, f64)> = None;
    for &cz in &zs[..nz] {
        for &cy in &ys[..ny] {
            for &cx in &xs[..nx] {
                let mut j = cl.head[cx + cy * cl.nx + cz * cl.nx * cl.ny];
                while j >= 0 {
                    let slot = j as usize;
                    j = cl.next[slot];
                    if !st.active[slot] || (st.comp.z[slot] as i16) - (st.comp.ne[slot] as i16) < 1 { continue; }
                    let d = dist(pos(st, slot), at);
                    if !(d < R_INT_PM) || skip.is_some_and(|s| dist(pos(st, slot), s) < R_SOURCE_PM) { continue; }
                    if best.is_none_or(|(_, b)| d < b) { best = Some((slot, d)); }
                }
            }
        }
    }
    best
}

/// One encounter of record `i` (a charged `kind`) with `slot` at impact
/// parameter `bp` (pm), `bv` the vector from the track to the atom.
fn encounter(st: &mut State, i: usize, kind: Kind, slot: usize, bp: f64, bv: [f64; 3], u: [f64; 3]) -> Hit {
    if kind == Kind::Photon {
        if photoelectric(st, i, slot, bp, u) { return Hit::Absorbed; }
        if compton(st, i, slot, u) { return Hit::Scattered; }
        return Hit::None;
    }
    if kind == Kind::Electron && capture(st, i, slot, bp, u) { return Hit::Absorbed; }
    if ionise(st, i, kind, slot, bp, bv, u) { Hit::Slowed } else { Hit::None }
}

/// A guard event for an interaction skipped on a non-finite result.
fn skip_nonfinite(st: &mut State, i: usize, kind: Kind, slot: usize, ix: Ix) {
    st.interact.stats.nonfinite += 1;
    let row = [st.frame_count as f64, ix as u8 as f64, st.particles.id[i] as f64, kind as u8 as f64, slot as f64,
               st.comp.z[slot] as f64, st.comp.net[slot] as f64, 0.0, 0.0, 0.0, -1.0, 0.0, 0.0, 0.0,
               IXF_NONFINITE as f64];
    log(st, &row);
}

/// Bohr's energy transfer W (keV) of a `kind` with kinetic energy `t_kev`
/// at impact parameter `bp` (pm), capped at the kinematic maximum.
pub fn transfer_kev(kind: Kind, t_kev: f64, bp: f64) -> f64 {
    let (e0, me) = (kind.rest_kev(), Kind::Electron.rest_kev());
    let x = t_kev / e0;
    let (gamma, beta2) = (1.0 + x, (x * (x + 2.0)) / ((1.0 + x) * (1.0 + x)));
    let z = kind.charge().unsigned_abs() as f64;
    let w = 2.0 * z * z * E2_KEV_PM * E2_KEV_PM / (me * beta2 * bp * bp);
    let w_max = if matches!(kind, Kind::Electron | Kind::Positron) { 0.5 * t_kev } else {
        let r = me / e0;
        2.0 * me * beta2 * gamma * gamma / (1.0 + 2.0 * gamma * r + r * r)
    };
    w.min(w_max)
}

/// Ionisation of `slot` by record `i` (see the module comment); true when it happened.
fn ionise(
    st: &mut State,
    i: usize,
    kind: Kind,
    slot: usize,
    bp: f64,
    bv: [f64; 3],
    u: [f64; 3],
) -> bool {
    let w_kev = transfer_kev(kind, st.particles.ke[i], bp);
    ionise_with(st, i, kind, slot, bp, bv, u, w_kev, Cause::Ionization)
}

/// Hand a continuous electron/positron stopping loss to one nearby atom.
/// The same exact ionisation kinematics as a discrete encounter create the
/// delta electron. A sub-threshold deposit is left to the caller's medium
/// booking. Task 7.2, illustrative.
pub(super) fn deposit_ionisation(
    st: &mut State,
    i: usize,
    kind: Kind,
    slot: usize,
    bp: f64,
    bv: [f64; 3],
    u: [f64; 3],
    w_kev: f64,
) -> bool {
    ionise_with(st, i, kind, slot, bp, bv, u, w_kev, Cause::Deposition)
}

fn ionise_with(
    st: &mut State,
    i: usize,
    kind: Kind,
    slot: usize,
    bp: f64,
    bv: [f64; 3],
    u: [f64; 3],
    w_kev: f64,
    cause: Cause,
) -> bool {
    let (z, n, ne) = (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]);
    if ne == 0 { return false; }
    let q = z as i16 - ne as i16;
    let Some((ie_ev, _)) = ionization::ie(z, q) else { return false };
    let t_kev = st.particles.ke[i];
    if !(w_kev > 0.0 && w_kev < t_kev && w_kev * 1e3 > ie_ev) {
        return false;
    }
    let (mi, me) = (kind.rest_kj(), Kind::Electron.rest_kj());
    let t_new_kev = t_kev - w_kev;
    let (ti, tf) = (t_kev * KJ_PER_KEV, t_new_kev * KJ_PER_KEV);
    let w = ti - tf;
    let ie = ie_ev * KJ_PER_EV;
    // An explicit free electron can create OD7's one K-shell vacancy when
    // this transfer can also pay a sourced characteristic line. The held
    // line energy leaves the delta-electron/recoil budget and is emitted by
    // `xray::step` later in this same frame boundary.
    let xray_kev = if kind == Kind::Electron && st.particles.tag[i] & TAG_CHARGED_DEPOSIT != 0 {
        super::xray::vacancy_energy_kev(st, slot, w_kev - ie_ev * 1e-3)
    } else {
        None
    };
    let xray_kj = xray_kev.unwrap_or(0.0) * KJ_PER_KEV;
    let (pi, pf) = (p_of(mi, ti), p_of(mi, tf));
    let dp = w * (ti + tf + 2.0 * mi) / (C_PM_PER_FS * C_PM_PER_FS * (pi + pf));
    // The δ electron's direction: the binary-encounter angle about the track,
    // toward a positive incident's track and away from a negative one's.
    let cos = (w * (ti + mi + me) / (pi * C_PM_PER_FS * libm::sqrt(w * (w + 2.0 * me)))).clamp(-1.0, 1.0);
    let sin = libm::sqrt((1.0 - cos * cos).max(0.0));
    let side = if kind.charge() > 0 { -1.0 } else { 1.0 };
    let nperp = if bp > 1e-9 { [side * bv[0] / bp, side * bv[1] / bp, side * bv[2] / bp] } else { perpendicular(u) };
    let d_e = axpy([cos * u[0], cos * u[1], cos * u[2]], sin, nperp);
    let b = slot * ATOM_STRIDE;
    let (m_old, v_old) = (st.atoms[b + 9], vel(st, slot));
    let (m_new, _) = composition::mass_of(st, slot, z, n, ne - 1);
    let pa = axpy([m_old * v_old[0], m_old * v_old[1], m_old * v_old[2]], dp, u);
    let ke_old = 0.5 * m_old * dot(v_old, v_old);
    let Some(s) = massive(pa, m_new, &[me], &[d_e], w - ie - xray_kj + ke_old) else {
        return false;
    };
    let t_e = ke_of(me, s);
    let p_new = axpy(pa, -s, d_e);
    let v_new = [p_new[0] / m_new, p_new[1] / m_new, p_new[2] / m_new];
    if !(finite3(v_new) && finite3(d_e) && t_e.is_finite() && t_new_kev > 0.0) {
        skip_nonfinite(st, i, kind, slot, Ix::Ionization);
        return false;
    }
    if api::apply_op(st, slot, Op::RemoveE, cause).is_err() {
        return false;
    }
    if let Some(energy) = xray_kev {
        let held = super::xray::hold_vacancy(st, slot, energy);
        debug_assert!(held);
    }
    let (v, medium) = kick(st, slot, v_new, m_new);
    st.particles.ke[i] = t_new_kev;
    st.ledger.add(Col::ParticleKe, 0.0 - w);
    let at = pos(st, slot);
    let (id, sec_kev, lost) = secondary(st, Kind::Electron, at, d_e, t_e);
    st.interact.stats.ionized += 1;
    let dv = axpy(v, -1.0, v_old);
    let flags = if medium != 0.0 { IXF_CAPPED } else { 0 } | if lost { IXF_UNSPAWNED } else { 0 };
    let row = [st.frame_count as f64, Ix::Ionization as u8 as f64, st.particles.id[i] as f64, kind as u8 as f64,
               slot as f64, z as f64, q as f64, bp, w_kev, ie_ev * 1e-3, id, sec_kev,
               0.5 * m_new * dot(dv, dv) / KJ_PER_KEV, medium / KJ_PER_KEV, flags as f64];
    log(st, &row);
    true
}

/// Electron capture of record `i` (an electron moving along `u`) by the
/// cation `slot` (see the module comment); true when it happened. A stopped
/// electron (task 3.27, `particle_stop::at_rest`) is tested with `bp` its
/// distance to the nearest cation (`nearest_cation`).
pub(super) fn capture(st: &mut State, i: usize, slot: usize, bp: f64, u: [f64; 3]) -> bool {
    let (z, n, ne) = (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]);
    let q = z as i16 - ne as i16;
    if q < 1 { return false; }
    let t_kev = st.particles.ke[i];
    let t = t_kev * KJ_PER_KEV;
    if !(t < q as f64 * K_COUL / bp.max(BOHR_PM)) { return false; }
    if api::target((z, composition::neutrons(st, slot), ne), Op::AddE).is_err() { return false; }
    let Some((bind_ev, _)) = ionization::ie(z, q - 1) else { return false };
    let me = Kind::Electron.rest_kj();
    let b = slot * ATOM_STRIDE;
    let (m_old, v_old) = (st.atoms[b + 9], vel(st, slot));
    let (m_new, _) = composition::mass_of(st, slot, z, n, ne + 1);
    let pa = axpy([m_old * v_old[0], m_old * v_old[1], m_old * v_old[2]], p_of(me, t), u);
    let k = 0.5 * m_old * dot(v_old, v_old) + t + bind_ev * KJ_PER_EV;
    let id = st.particles.id[i];
    let d = rng::isotropic(st.rng_seed, Stream::Particle, st.frame_count, 0, id, K_RECOMB_DIR);
    let Some(pg) = massless(pa, m_new, d, k) else { return false };
    let p_new = axpy(pa, -pg, d);
    let v_new = [p_new[0] / m_new, p_new[1] / m_new, p_new[2] / m_new];
    if !(finite3(v_new) && pg.is_finite()) {
        skip_nonfinite(st, i, Kind::Electron, slot, Ix::Capture);
        return false;
    }
    if api::apply_op(st, slot, Op::AddE, Cause::Capture).is_err() { return false; }
    let (v, medium) = kick(st, slot, v_new, m_new);
    st.ledger.add(Col::ParticleKe, 0.0 - t);
    let at = pos(st, slot);
    let (gid, g_kev, lost) = secondary(st, Kind::Photon, at, d, pg * C_PM_PER_FS);
    st.interact.stats.captured += 1;
    let dv = axpy(v, -1.0, v_old);
    let flags = if medium != 0.0 { IXF_CAPPED } else { 0 } | if lost { IXF_UNSPAWNED } else { 0 };
    let row = [st.frame_count as f64, Ix::Capture as u8 as f64, id as f64, Kind::Electron as u8 as f64, slot as f64,
               z as f64, q as f64, bp, t_kev, bind_ev * 1e-3, gid, g_kev, 0.5 * m_new * dot(dv, dv) / KJ_PER_KEV,
               medium / KJ_PER_KEV, flags as f64];
    log(st, &row);
    true
}

/// Photoabsorption at the atom's current Ionization_Table threshold. The
/// photoelectron receives Eγ − B exactly, except when task 7.4 also holds a
/// sourced K-line energy for an inner-shell vacancy; then the photoelectron
/// receives Eγ − B − E_X and `xray::step` emits E_X. The implicit medium
/// balances the ion's recoil-energy term so the ledger closes with exact
/// energy and momentum across the modelled products.
fn photoelectric(st: &mut State, i: usize, slot: usize, bp: f64, u: [f64; 3]) -> bool {
    if bp >= R_PHOTO_PM || st.comp.ne[slot] == 0 { return false; }
    let (z, n, ne) = (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]);
    let q = z as i16 - ne as i16;
    let Some((bind_ev, _)) = ionization::ie(z, q) else { return false };
    let photon_kev = st.particles.ke[i];
    let bind_kev = bind_ev * 1e-3;
    if photon_kev <= bind_kev {
        return false;
    }
    let xray_kev = super::xray::vacancy_energy_kev(st, slot, photon_kev - bind_kev);
    let electron_kev = photon_kev - bind_kev - xray_kev.unwrap_or(0.0);
    let b = slot * ATOM_STRIDE;
    let (m_old, v_old) = (st.atoms[b + 9], vel(st, slot));
    let (m_new, _) = composition::mass_of(st, slot, z, n, ne - 1);
    let photon_p = photon_kev * KJ_PER_KEV / C_PM_PER_FS;
    let electron_p = p_of(Kind::Electron.rest_kj(), electron_kev * KJ_PER_KEV);
    let atom_p = [0, 1, 2].map(|a| m_old * v_old[a] + (photon_p - electron_p) * u[a]);
    let v_new = atom_p.map(|p| p / m_new);
    if !finite3(v_new) {
        skip_nonfinite(st, i, Kind::Photon, slot, Ix::Photoelectric);
        return false;
    }
    if api::apply_op(st, slot, Op::RemoveE, Cause::Ionization).is_err() {
        return false;
    }
    if let Some(energy) = xray_kev {
        let held = super::xray::hold_vacancy(st, slot, energy);
        debug_assert!(held);
    }
    let old_ke = 0.5 * m_old * dot(v_old, v_old);
    let (v, cap_medium) = kick(st, slot, v_new, m_new);
    let recoil = 0.5 * m_new * dot(v, v) - old_ke;
    st.ledger.add(Col::ParticleKe, -photon_kev * KJ_PER_KEV);
    let at = pos(st, slot);
    let (eid, e_kev, lost) = secondary(st, Kind::Electron, at, u, electron_kev * KJ_PER_KEV);
    st.ledger.add(Col::Medium, -recoil - cap_medium);
    st.interact.stats.photoelectric += 1;
    let flags = if cap_medium != 0.0 { IXF_CAPPED } else { 0 } | if lost { IXF_UNSPAWNED } else { 0 };
    let row = [st.frame_count as f64, Ix::Photoelectric as u8 as f64, st.particles.id[i] as f64,
               Kind::Photon as u8 as f64, slot as f64, z as f64, q as f64, bp, photon_kev, bind_kev,
               eid, e_kev, recoil / KJ_PER_KEV, -recoil / KJ_PER_KEV, flags as f64];
    log(st, &row);
    true
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

fn scatter_direction(u: [f64; 3], c: f64, phi: f64) -> [f64; 3] {
    let a = perpendicular(u);
    let b = cross(u, a);
    let s = libm::sqrt((1.0 - c * c).max(0.0));
    [0, 1, 2].map(|k| c * u[k] + s * (libm::cos(phi) * a[k] + libm::sin(phi) * b[k]))
}

/// Compton scattering from an illustrative free electron at an atom that
/// has at least one electron. The keyed angle shifts the wavelength by
/// λ_C(1 − cos θ); the recoil electron takes the lost photon energy.
fn compton(st: &mut State, i: usize, slot: usize, u: [f64; 3]) -> bool {
    if st.comp.ne[slot] == 0 { return false; }
    let (id, photon_kev) = (st.particles.id[i], st.particles.ke[i]);
    let sub = SUB_PHOTON_BASE + slot as u32;
    let c = 2.0 * rng::uniform(st.rng_seed, Stream::Particle, st.frame_count, sub, id, K_COMPTON_POLAR) - 1.0;
    let phi = 2.0 * core::f64::consts::PI
        * rng::uniform(st.rng_seed, Stream::Particle, st.frame_count, sub, id, K_COMPTON_AZIMUTH);
    let d = scatter_direction(u, c, phi);
    let lambda = HC_KEV_PM / photon_kev;
    let scattered_kev = HC_KEV_PM / (lambda + COMPTON_PM * (1.0 - c));
    let electron_kev = photon_kev - scattered_kev;
    if !(electron_kev > 0.0 && scattered_kev > 0.0 && finite3(d)) { return false; }
    let p0 = photon_kev * KJ_PER_KEV / C_PM_PER_FS;
    let p1 = scattered_kev * KJ_PER_KEV / C_PM_PER_FS;
    let recoil_p = [0, 1, 2].map(|a| p0 * u[a] - p1 * d[a]);
    let norm = libm::sqrt(dot(recoil_p, recoil_p));
    if !(norm > 0.0 && norm.is_finite()) { return false; }
    let e_dir = recoil_p.map(|p| p / norm);
    st.particles.ke[i] = scattered_kev;
    st.particles.dir[3 * i..3 * i + 3].copy_from_slice(&d);
    st.ledger.add(Col::ParticleKe, -electron_kev * KJ_PER_KEV);
    st.ledger.rest_supplied(Kind::Electron.rest_kj());
    let at = pos(st, slot);
    let (eid, e_kev, lost) = secondary(st, Kind::Electron, at, e_dir, electron_kev * KJ_PER_KEV);
    st.interact.stats.compton += 1;
    let row = [st.frame_count as f64, Ix::Compton as u8 as f64, id as f64, Kind::Photon as u8 as f64,
               slot as f64, st.comp.z[slot] as f64, st.comp.net[slot] as f64, 0.0, electron_kev, 0.0,
               eid, e_kev, 0.0, 0.0, if lost { IXF_UNSPAWNED as f64 } else { 0.0 }];
    log(st, &row);
    true
}

/// A stopped positron and one medium electron annihilate into two exactly
/// back-to-back photons of one electron rest energy each.
pub(super) fn annihilate(st: &mut State, i: usize, at: [f64; 3]) -> u32 {
    let (id, t_kev) = (st.particles.id[i], st.particles.ke[i]);
    st.ledger.transfer(Col::ParticleKe, Col::Medium, t_kev * KJ_PER_KEV);
    st.particles.ke[i] = 0.0;
    let (me_kj, me_kev) = (Kind::Electron.rest_kj(), Kind::Electron.rest_kev());
    st.ledger.supply(Col::RestMass, me_kj);
    st.ledger.add(Col::RestMass, -2.0 * me_kj);
    let d = rng::isotropic(st.rng_seed, Stream::Particle, st.frame_count, 0, id, K_ANNIHILATION_DIR);
    let mut first = -1.0;
    let mut lost = false;
    for dir in [d, d.map(|x| -x)] {
        match particles::spawn(st, Kind::Photon, at, dir, me_kev) {
            Ok(pid) => {
                if first < 0.0 { first = pid as f64; }
                st.particles.tag[st.particles.n - 1] = TAG_ANNIHILATION;
                st.ledger.add(Col::ParticleKe, me_kj);
            }
            Err(_) => { st.ledger.add(Col::Escaped, me_kj); lost = true; }
        }
    }
    st.particles.stats.annihilated += 1;
    st.interact.stats.annihilated += 1;
    let row = [st.frame_count as f64, Ix::Annihilation as u8 as f64, id as f64, Kind::Positron as u8 as f64,
               -1.0, 0.0, 0.0, 0.0, t_kev, 0.0, first, me_kev, 0.0, t_kev,
               if lost { IXF_UNSPAWNED as f64 } else { 0.0 }];
    log(st, &row);
    super::tracks::TV_ANNIHILATION
}

/// After the transport pass (see the module comment): the atoms an
/// interaction touched this frame and the live particles must be finite.
pub fn guard(st: &mut State) {
    let f = st.frame_count + 1;
    for k in 0..st.slots.len() {
        let slot = st.slots[k];
        if st.interact.stamp[slot] != f { continue; }
        let b = slot * ATOM_STRIDE;
        if st.atoms[b..b + 9].iter().all(|x| x.is_finite()) { continue; }
        for a in 0..3 { st.atoms[b + 3 + a] = st.interact.v_start[3 * slot + a]; }
        st.interact.stats.nonfinite += 1;
        let row = [st.frame_count as f64, Ix::Guard as u8 as f64, -1.0, -1.0, slot as f64, st.comp.z[slot] as f64,
                   st.comp.net[slot] as f64, 0.0, 0.0, 0.0, -1.0, 0.0, 0.0, 0.0, IXF_NONFINITE as f64];
        log(st, &row);
    }
    let mut i = 0;
    while i < st.particles.n {
        let p = &st.particles;
        let ok = p.ke[i].is_finite() && (0..3).all(|a| p.pos[3 * i + a].is_finite() && p.dir[3 * i + a].is_finite());
        if ok { i += 1; continue; }
        let row = [st.frame_count as f64, Ix::Guard as u8 as f64, p.id[i] as f64, p.kind[i] as f64, -1.0, 0.0, 0.0,
                   0.0, 0.0, 0.0, -1.0, 0.0, 0.0, 0.0, IXF_NONFINITE as f64];
        st.particles.remove(i);
        st.interact.stats.nonfinite += 1;
        log(st, &row);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bohr_transfer_matches_the_hand_values_and_its_caps() {
        // 5 MeV α: W(b) = 2z²e⁴/(m_e c² β² b²) ≈ 12.1 keV·pm²/b², capped at
        // 2m_e c²β²γ²/(…) ≈ 2.74 keV.
        let a = transfer_kev(Kind::Alpha, 5000.0, 30.0);
        assert!((a * 1e3 - 13.46).abs() < 0.05, "{a}");
        assert!((transfer_kev(Kind::Alpha, 5000.0, 1e-3) - 2.7429).abs() < 1e-3);
        // 100 keV electron at 2 pm: 6.75 eV; at b → 0 it gives at most T/2.
        assert!((transfer_kev(Kind::Electron, 100.0, 2.0) * 1e3 - 6.75).abs() < 0.02);
        assert_eq!(transfer_kev(Kind::Electron, 100.0, 1e-9), 50.0);
        assert_eq!(transfer_kev(Kind::Positron, 1.0, 1e-9), 0.5);
        assert!((E2_KEV_PM - 1.439964).abs() < 1e-6, "{E2_KEV_PM}");
        assert_eq!([Ix::Ionization, Ix::Capture, Ix::Detachment, Ix::Guard, Ix::Photoelectric, Ix::Compton, Ix::Annihilation]
                       .map(|x| Ix::from_code(x as u8)),
                   [Some(Ix::Ionization), Some(Ix::Capture), Some(Ix::Detachment), Some(Ix::Guard),
                    Some(Ix::Photoelectric), Some(Ix::Compton), Some(Ix::Annihilation)]);
        assert_eq!((Ix::from_code(0), Ix::from_code(8), Ix::Detachment.name()), (None, None, "detachment"));
    }

    #[test]
    fn axis_cells_cover_the_interval_once() {
        assert_eq!(axis_cells(1, 800.0, 800.0, 10.0, 112.0, None).0, 1);
        let (n, c) = axis_cells(3, 2000.0, 800.0, 790.0, 112.0, None);
        assert_eq!(&c[..n], &[0, 1]);
        let (n, c) = axis_cells(3, 2000.0, 800.0, 5.0, 112.0, None);
        assert_eq!(&c[..n], &[2, 0], "across the periodic seam");
        // A narrow last cell (2410 pm): the interval crosses it.
        let (n, c) = axis_cells(4, 2410.0, 800.0, 5.0, 112.0, None);
        assert_eq!(&c[..n], &[2, 3, 0]);
        let p = perpendicular([0.0, 0.6, 0.8]);
        assert!(dot(p, [0.0, 0.6, 0.8]).abs() < 1e-15 && (dot(p, p) - 1.0).abs() < 1e-15);
    }
}
