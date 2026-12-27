// Composition_API (subatomic-expansion Req 3; design Component 2, D2, D5;
// task 1.9).
//
// Six operations change one atom slot's Atom_Composition by one unit: add or
// remove an electron, a proton or a neutron (`Op`). `apply_op` validates
// first and changes nothing on an error (`CompError`, Req 3.6); otherwise it
// writes the new (Z, N, e), runs `composition::derive` (element, force-field
// columns, mass, net charge; Req 3.2, 3.3), rescales the velocity so that m·v
// is unchanged and books the kinetic-energy change as External_Work
// (`st.ext_work`, `OBS_EXT_WORK`; Req 3.4), and logs one Composition_Event
// (Req 3.5) in the per-frame buffer `st.comp_events` (`MAX_COMP_EVENTS`;
// overflow counted, the op still applies).
//
// Queue. The CLI (`--tickle`, the Commands_File `tickle`), the Wasm_Build
// (`wasm_tickle`) and the Sim_Worker (`tickle`) never call `apply_op`: they
// call `tickle`, which validates the op against the slot's composition after
// the ops already queued for it and appends `(frame_count, slot, op)` to
// `st.pending_ops` (`MAX_PENDING_OPS`; a full queue drops the op and counts
// it). `subatomic_frame` drains the queue at pipeline step 8 (after
// `compute_bond_list`, before the Observables) in queue order, so the three
// paths, which enqueue at the same frame boundary, apply the same ops at the
// same point of the same frame. The next frame's first force evaluation uses
// the new element.
//
// Layer off. `tickle` rejects every op with `LayerOff`, so `pending_ops`
// stays empty, nothing is drained and no event is written: a layer-off run is
// unchanged by any tickle. Turning the layer off (`set_layer`) drops the
// queue.
//
// Round trips (Req 3.8). A nucleon op on a Natural_Mode atom first makes N
// explicit (the nuclide's N), so the atom takes the Nuclide_Table mass. The
// slot remembers the state it left (`Composition::origin`: its (Z, N),
// nuclide, Natural_Mode flag and stored mass); a later nucleon op that brings
// it back to that (Z, N) restores that state, so add-then-remove gives back
// Natural_Mode with the stored mass (the 2.0 u of isotope_ch4's D, the 1.008
// of a natural H) or the isomer it held, and the External_Work of the two
// mass changes cancels to rounding.
//
// Energy change of an event (`dE`, kJ/mol per mole of events). Nucleon ops:
// from the Nuclide_Table neutral-atom masses, dE = (M_after − M_before ∓
// m_particle)·c² with the atom masses of the explicit-N formula (`derive`);
// adding a nucleon gives −S (the separation energy released), removing one
// +S. The masses are the Detailed_Tier entry's where there is one and the
// Full_Tier row's otherwise (`nuclides::mass_u`, task 11.3). Electron ops
// (task 3.17, Req 30.4–30.6, 30.8, 30.10): from the Ionization_Table, −e on
// an atom of net charge q books dE = +IE(Z, q) and +e books dE = −IE(Z, q − 1)
// (`ionization::ie`; for q = 0 that is −EA), so a remove then an add sum to
// zero exactly. dE is the binding energy only, like a nucleon op's −S: the
// event carries it, and External_Work keeps only the momentum-keeping ΔKE of
// a mass change.
//
// Energy ledger (task 3.1, design Component 6, Req 30.9). Every op books
// (M_after − M_before)·c² into the ledger's rest-mass column (±m_e·c² for an
// electron op) and an electron op's dE into its ionization column; a `User`
// op takes both from the external column, so the ledger sum is unchanged
// (`ledger::book_op`).
//
// Unbound anions (task 3.17, Req 30.7). +e that would make an anion of
// charge −2 or lower, or the anion of an element Ning and Lu list as unbound
// (N⁻, the noble gases, Be⁻, Mg⁻, …), is `UnboundAnion` (12).
//
// Two tiers (task 11.3, Req 26.10). A nucleon op takes the new (Z, N)'s
// Full_Tier ground state when it has one: ¹²⁷I + p gives ¹²⁸Xe and ¹²⁷I + n
// gives ¹²⁸I. Z above 118 is `ZAboveMax` (4).
//
// Unbound nuclides (task 3.19, Req 27.5; tasks 11.3–11.4 refused them). A
// nucleon op may land on a Particle_Unbound_Nuclide: a listed resonance
// (⁴H, ⁵He, ⁸C) or a (Z, N) outside the listed N range of its Z (²He,
// ¹⁴⁸I), whose mass is the liquid-drop estimate (`liquid_drop::mass_u`,
// Illustrative). The op applies, and Unbound_Breakup (`breakup`) sheds the
// excess nucleons at the same frame boundary, in `decay::step` after the
// drain: ³H + n gives ⁴H, then ³H and a neutron. So `NoNuclide` (8) and
// `Unbound` (11) are no longer returned; their codes stay reserved.
// `unbound_hint` gives the target (Z, N) of an op that lands on one with its
// `nuclides::BoundHint` (the listed and bound ranges, the nearest bound N and
// what it sheds); `wasm_tickle_hint` carries it to the Inspector, which
// explains the breakup.
use super::composition::{self, M_E_U, NO_NUCLIDE, N_NATURAL};
use super::ionization;
use super::nuclides::{self, full, BoundHint};
use super::qeq::KJ_PER_EV;
use super::types::*;

/// Composition_Events kept per frame (design D2); more are counted in
/// `CompStats::overflow`.
pub const MAX_COMP_EVENTS: usize = 128;
/// Ops the queue holds between two frame boundaries.
pub const MAX_PENDING_OPS: usize = 64;
/// f64 per Composition_Event in `st.comp_events`:
/// `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]`.
pub const COMP_EVENT_STRIDE: usize = 10;
pub const CE_FRAME: usize = 0;
pub const CE_SLOT: usize = 1;
pub const CE_Z0: usize = 2;
pub const CE_N0: usize = 3;
pub const CE_NE0: usize = 4;
pub const CE_Z1: usize = 5;
pub const CE_N1: usize = 6;
pub const CE_NE1: usize = 7;
pub const CE_CAUSE: usize = 8;
pub const CE_DE: usize = 9;

/// Proton and neutron rest masses in u (CODATA 2018:
/// 1.007 276 466 621(53) u, 1.008 664 915 95(49) u,
/// https://physics.nist.gov/cgi-bin/cuu/Value?mpu, …?mnu).
pub const M_P_U: f64 = 1.007_276_466_621;
pub const M_N_U: f64 = 1.008_664_915_95;
/// Atomic mass constant energy equivalent in kJ/mol: u·c² = 931 494.102 42 keV
/// (CODATA 2018, https://physics.nist.gov/cgi-bin/cuu/Value?muc2mev) times
/// `qeq::KJ_PER_EV` (F·1 V = 96.485 332 12 kJ/mol).
pub const U_C2_KJ_MOL: f64 = 931_494.102_42e3 * super::qeq::KJ_PER_EV;

/// One Composition_API operation (Req 3.1). The discriminant is the code of
/// `wasm_tickle`, the worker's `tickle` and the event log.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Op {
    AddE = 0,
    RemoveE = 1,
    AddP = 2,
    RemoveP = 3,
    AddN = 4,
    RemoveN = 5,
}

impl Op {
    pub const ALL: [Op; 6] = [
        Op::AddE,
        Op::RemoveE,
        Op::AddP,
        Op::RemoveP,
        Op::AddN,
        Op::RemoveN,
    ];
    /// The op of a code (`Op as u8`), or None.
    pub fn from_code(code: u8) -> Option<Op> {
        Op::ALL.get(code as usize).copied()
    }
    /// `+e -e +p -p +n -n`: the `--tickle` and Commands_File spelling.
    pub fn name(self) -> &'static str {
        ["+e", "-e", "+p", "-p", "+n", "-n"][self as usize]
    }
    pub fn parse(s: &str) -> Option<Op> {
        Op::ALL.into_iter().find(|o| o.name() == s)
    }
    /// The matching remove for an add, and the reverse.
    pub fn inverse(self) -> Op {
        Op::ALL[self as usize ^ 1]
    }
    pub fn is_add(self) -> bool {
        (self as u8) & 1 == 0
    }
    /// (ΔZ, ΔN, Δe).
    pub fn delta(self) -> (i32, i32, i32) {
        [
            (0, 0, 1),
            (0, 0, -1),
            (1, 0, 0),
            (-1, 0, 0),
            (0, 1, 0),
            (0, -1, 0),
        ][self as usize]
    }
    fn nucleon(self) -> bool {
        !matches!(self, Op::AddE | Op::RemoveE)
    }
}

/// Why an op was rejected (Req 3.6). The discriminant is the code `wasm_tickle`
/// returns (0 = queued).
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CompError {
    /// Slot out of range or not an active atom.
    BadSlot = 1,
    /// Op code outside 0…5 (`wasm_tickle`, the worker).
    BadOp = 2,
    /// Z would fall below 1.
    ZBelowOne = 3,
    /// Z would exceed the Nuclide_Table's largest Z (`nuclides::max_z`, 118).
    ZAboveMax = 4,
    /// N would fall below 0.
    NNegative = 5,
    /// e would fall below 0.
    NeNegative = 6,
    /// e would exceed 255 (the `Composition::ne` range).
    NeOverflow = 7,
    /// Tasks 11.3–11.4: the new (Z, N) was outside the listed ground-state N
    /// range of its Z. No op returns it since task 3.19 (Unbound_Breakup);
    /// Z_Placement (task 13.3) does, for an explicit N outside that range.
    NoNuclide = 8,
    /// The Subatomic_Layer is off (`tickle` only).
    LayerOff = 9,
    /// `st.pending_ops` is full (`tickle` only; counted).
    QueueFull = 10,
    /// Task 11.4: the new (Z, N) was a listed Particle_Unbound_Nuclide such
    /// as ⁴H. No op returns it since task 3.19 (Unbound_Breakup);
    /// Z_Placement (task 13.3) does, in both layer states.
    Unbound = 11,
    /// +e would make an Unbound_Anion: charge −2 or lower, or the anion of an
    /// element the Ionization_Table lists as unbound, such as N⁻ (task 3.17,
    /// Req 30.7; `ionization::makes_unbound_anion`).
    UnboundAnion = 12,
    /// Z_Placement only (task 13.3, Req 41.4; `atom_add::place_z`): every
    /// atom slot is taken. `wasm_add_atom` overwrites slot 0 then; the
    /// Z_Placement channel refuses.
    NoFreeSlot = 13,
    /// Z_Placement only (task 13.3): a non-finite position, velocity or
    /// local temperature, or a neutron count below −1 (`N_NATURAL`).
    BadInput = 14,
}

impl CompError {
    pub const ALL: [CompError; 14] = [
        CompError::BadSlot,
        CompError::BadOp,
        CompError::ZBelowOne,
        CompError::ZAboveMax,
        CompError::NNegative,
        CompError::NeNegative,
        CompError::NeOverflow,
        CompError::NoNuclide,
        CompError::LayerOff,
        CompError::QueueFull,
        CompError::Unbound,
        CompError::UnboundAnion,
        CompError::NoFreeSlot,
        CompError::BadInput,
    ];
    pub fn code(self) -> u8 {
        self as u8
    }
    pub fn from_code(code: u8) -> Option<CompError> {
        CompError::ALL.into_iter().find(|e| e.code() == code)
    }
    /// The name the CLI prints and the worker returns (`badSlot`, `zBelowOne`, …).
    pub fn name(self) -> &'static str {
        [
            "badSlot",
            "badOp",
            "zBelowOne",
            "zAboveMax",
            "nNegative",
            "neNegative",
            "neOverflow",
            "noNuclide",
            "layerOff",
            "queueFull",
            "unbound",
            "unboundAnion",
            "noFreeSlot",
            "badInput",
        ][self as usize - 1]
    }
}

/// What caused a Composition_Event (design Component 2): `User` (the
/// queue), `Decay` (the Decay_Engine, task 3.2, which logs its own events);
/// the Particle_Interactions of task 3.9 (`interact`) apply `Ionization` (a
/// charged particle frees an electron), `Capture` (an ion takes a slow free
/// electron) and `Detachment` (an Unbound_Anion sheds its extra electron)
/// through `apply_op`. `NucleonCapture` (5, design Component 18) is a
/// neutron capture (`AddN`, task 3.23, `capture`) or a proton capture
/// (`AddP`, task 3.24): the caller sets the velocity from the merged momentum, so `apply_op` keeps
/// it and books no External_Work, the nucleon's mass is the
/// Radiation_Particle's, and the rest-mass column takes dE = −S.
/// `Deposition` (4) is task 7.2's continuous e-/e+ nearby-atom deposit; it
/// has the same electron/rest-mass bookkeeping as discrete `Ionization`.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cause {
    User = 0,
    Ionization = 1,
    Capture = 2,
    Decay = 3,
    Deposition = 4,
    NucleonCapture = 5,
    Detachment = 6,
}

impl Cause {
    pub const ALL: [Cause; 7] = [
        Cause::User,
        Cause::Ionization,
        Cause::Capture,
        Cause::Decay,
        Cause::Deposition,
        Cause::NucleonCapture,
        Cause::Detachment,
    ];
    pub fn name(self) -> &'static str {
        [
            "user",
            "ionization",
            "capture",
            "decay",
            "deposition",
            "nucleonCapture",
            "detachment",
        ][self as usize]
    }
    /// The cause of a CE row's code, or None.
    pub fn from_code(c: u8) -> Option<Cause> {
        Cause::ALL.get(c as usize).copied()
    }
    /// An electron op whose electron comes from or goes to a
    /// Radiation_Particle (task 3.9): the caller solves the atom's new
    /// velocity from the interaction's momentum balance, so `apply_op` keeps
    /// the velocity as it is and books no External_Work, and the electron's
    /// rest energy stays in the ledger's rest-mass column (atom and particle
    /// masses count there alike), so it books no rest-mass move either.
    pub fn electron_to_particle(self) -> bool {
        matches!(
            self,
            Cause::Ionization | Cause::Capture | Cause::Deposition | Cause::Detachment
        )
    }
}

/// One Composition_Event. N is the resolved neutron count (a Natural_Mode
/// atom's nuclide N).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CompEvent {
    pub frame: u64,
    pub slot: usize,
    pub before: (u8, u16, u8),
    pub after: (u8, u16, u8),
    pub cause: Cause,
    /// Energy change (kJ/mol): −S or +S for a nucleon op, ∓ the
    /// Ionization_Table binding for an electron op (`electron_de_ev`).
    pub de_kj: f64,
}

/// One queued op: the frame it was queued at, the slot and the `Op` code.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PendingOp {
    pub frame: u64,
    pub slot: u32,
    pub op: u8,
}

/// Counters since the last scene load (`State::new`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CompStats {
    /// Composition_Events not logged because the frame's buffer was full.
    pub overflow: u64,
    /// Ops `tickle` dropped because the queue was full.
    pub queue_full: u64,
    /// Queued ops that were no longer valid when drained (the atom was
    /// removed or changed in between), dropped unapplied.
    pub stale: u64,
}

/// The state a slot left with its first nucleon op (`Composition::origin`).
/// `z == 0`: none.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Origin {
    pub z: u8,
    /// Resolved neutron count.
    pub n: u16,
    /// The slot was in Natural_Mode (`n == N_NATURAL`).
    pub natural: bool,
    pub nuclide: u16,
    /// Stored mass (u) then.
    pub mass: f64,
}

// ── Validation ────────────────────────────────────────────────────────────────

/// (Z, N, e) of `slot`, N resolved.
fn current(st: &State, slot: usize) -> (u8, u16, u8) {
    (
        st.comp.z[slot],
        composition::neutrons(st, slot),
        st.comp.ne[slot],
    )
}

/// The composition `op` makes of `c`, or why it is invalid (Req 3.6): Z
/// from 1 to 118, N ≥ 0, e from 0 to 255, and no Unbound_Anion. Any such
/// (Z, N) is accepted, a Particle_Unbound_Nuclide included (task 3.19, Req
/// 27.5): Unbound_Breakup takes it apart at the boundary that applies it.
pub fn target(c: (u8, u16, u8), op: Op) -> Result<(u8, u16, u8), CompError> {
    let (dz, dn, de) = op.delta();
    let (z, n, e) = (c.0 as i32 + dz, c.1 as i32 + dn, c.2 as i32 + de);
    if z < 1 {
        return Err(CompError::ZBelowOne);
    }
    if z > nuclides::max_z() as i32 {
        return Err(CompError::ZAboveMax);
    }
    if n < 0 {
        return Err(CompError::NNegative);
    }
    if e < 0 {
        return Err(CompError::NeNegative);
    }
    if e > u8::MAX as i32 {
        return Err(CompError::NeOverflow);
    }
    if op == Op::AddE && ionization::makes_unbound_anion(c.0, c.0 as i16 - c.2 as i16) {
        return Err(CompError::UnboundAnion);
    }
    Ok((z as u8, n as u16, e as u8))
}

/// The target (Z, N) of nucleon op `op` on `slot`, after the ops already
/// queued for it, with its `BoundHint`, when the op is valid and the target
/// is a Particle_Unbound_Nuclide that Unbound_Breakup will take apart (task
/// 3.19; task 11.4 gave it for the rejection). None for any other outcome.
/// Read before the op is queued, it names what the Inspector explains.
/// Allocates nothing.
pub fn unbound_hint(st: &State, slot: usize, op: Op) -> Option<(u8, u16, BoundHint)> {
    live(st, slot).ok()?;
    if !op.nucleon() {
        return None;
    }
    let (z, n, _) = target(projected(st, slot), op).ok()?;
    super::breakup::sheds(z, n)?;
    Some((z, n, nuclides::bound_hint(z, n)?))
}

fn live(st: &State, slot: usize) -> Result<(), CompError> {
    if slot < MAX_ATOMS && st.active[slot] {
        Ok(())
    } else {
        Err(CompError::BadSlot)
    }
}

// ── Apply ─────────────────────────────────────────────────────────────────────

/// Neutral-atom mass (u) of (Z, N) as `derive` takes it for an explicit N:
/// the slot's nuclide `hint` when it is this (Z, N) (an isomer), else the
/// ground state (`nuclides::mass_u`: Detailed_Tier first, then Full_Tier),
/// else the liquid-drop estimate (`liquid_drop::mass_u`, Illustrative; task
/// 3.19), the value `derive` gives the atom.
fn nuclear_mass(z: u8, n: u16, hint: u16) -> f64 {
    let same = hint != NO_NUCLIDE && full::z(hint) == z && full::n(hint) as u16 == n;
    let k = if same {
        Some(hint)
    } else {
        nuclides::find(z, n)
    };
    match k {
        Some(k) => nuclides::mass_u(k),
        None => super::liquid_drop::mass_u(z, n),
    }
}

/// dE (eV) of electron op `op` on composition `c` (Req 30.4–30.6, 30.8): −e
/// on net charge q books +IE(Z, q); +e books −IE(Z, q − 1), which for a
/// neutral atom is −EA (`ionization::ie`). `0.0 − x` keeps a zero +0.
pub fn electron_de_ev(c: (u8, u16, u8), op: Op) -> f64 {
    let q = c.0 as i16 - c.2 as i16;
    let bound = |q: i16| ionization::ie(c.0, q).map_or(0.0, |v| v.0);
    if op == Op::RemoveE {
        bound(q)
    } else {
        0.0 - bound(q - 1)
    }
}

/// Apply `op` to `slot` now and log its Composition_Event; Err with nothing
/// changed when it is invalid. Called by the queue drain (`Cause::User`)
/// and, from Phase B, by the Particle_System. Does not test the
/// Subatomic_Layer (`tickle` does). Allocates nothing.
pub fn apply_op(st: &mut State, slot: usize, op: Op, cause: Cause) -> Result<CompEvent, CompError> {
    live(st, slot)?;
    let before = current(st, slot);
    let after = target(before, op)?;
    let b = slot * ATOM_STRIDE;
    let (m0, nuc0) = (st.atoms[b + 9], st.comp.nuclide[slot]);
    let mut restored: Option<Origin> = None;
    if op.nucleon() {
        let c = &mut st.comp;
        if c.origin[slot].z == 0 {
            c.origin[slot] = Origin {
                z: before.0,
                n: before.1,
                natural: c.n[slot] < 0,
                nuclide: nuc0,
                mass: m0,
            };
        }
        c.z[slot] = after.0;
        c.n[slot] = after.1 as i16;
        let o = c.origin[slot];
        if (o.z, o.n) == (after.0, after.1) {
            // Back where it started: its nuclide (an isomer stays one) and,
            // for Natural_Mode, its stored mass.
            c.nuclide[slot] = o.nuclide;
            if o.natural {
                c.n[slot] = N_NATURAL;
            }
            c.origin[slot] = Origin::default();
            restored = Some(o);
        }
    } else {
        st.comp.ne[slot] = after.2;
    }
    composition::derive(st, slot);
    if let Some(o) = restored.filter(|o| o.natural) {
        st.atoms[b + 9] = o.mass;
        st.comp.nuclide[slot] = o.nuclide;
    }
    // A Particle_Interaction's caller sets the velocity itself (task 3.9),
    // and so does a nucleon capture's (task 3.23), from the merged momentum.
    let via_particle = cause.electron_to_particle() && !op.nucleon();
    let capture = cause == Cause::NucleonCapture;
    if !via_particle && !capture {
        keep_momentum(st, slot, m0);
    }
    let sign = if op.is_add() { 1.0 } else { -1.0 };
    // (M_after − M_before)·c² (`rest_kj`, the energy ledger's rest-mass
    // move) and dE. An electron op changes the mass by ±m_e exactly; when
    // the electron goes to or comes from a Radiation_Particle, its rest
    // energy stays in the column and nothing moves (task 3.9). A capture's
    // nucleon is a Radiation_Particle, so its mass is the particle's
    // (`Kind::rest_u`) and dE is −S of the atom masses exactly; the
    // particle's rest energy leaves the column as the atom takes it, so the
    // column moves by dE itself, summed in u.
    let (rest_kj, de_kj) = if op.nucleon() {
        let me = |c: (u8, u16, u8)| (c.2 as f64 - c.0 as f64) * M_E_U;
        let m_before = nuclear_mass(before.0, before.1, nuc0) + me(before);
        let m_after = nuclear_mass(after.0, after.1, st.comp.nuclide[slot]) + me(after);
        let proton = matches!(op, Op::AddP | Op::RemoveP);
        let particle = match (proton, capture) {
            (true, true) => super::particles::Kind::Proton.rest_u(),
            (false, true) => super::particles::Kind::Neutron.rest_u(),
            (true, false) => M_P_U,
            (false, false) => M_N_U,
        };
        let de = (m_after - m_before - sign * particle) * U_C2_KJ_MOL;
        (
            if capture {
                de
            } else {
                (m_after - m_before) * U_C2_KJ_MOL
            },
            de,
        )
    } else {
        let rest = if via_particle {
            0.0
    } else {
            sign * M_E_U * U_C2_KJ_MOL
        };
        (rest, electron_de_ev(before, op) * KJ_PER_EV)
    };
    let ion_kj = if op.nucleon() { 0.0 } else { de_kj };
    super::ledger::book_op(&mut st.ledger, rest_kj, ion_kj, cause);
    let ev = CompEvent {
        frame: st.frame_count,
        slot,
        before,
        after,
        cause,
        de_kj,
    };
    log_event(st, &ev);
    Ok(ev)
}

/// Rescale `slot`'s velocity by m_old/m_new so that its momentum is unchanged
/// and add the kinetic-energy change to External_Work (Req 3.4).
fn keep_momentum(st: &mut State, slot: usize, m_old: f64) {
    let b = slot * ATOM_STRIDE;
    let m_new = st.atoms[b + 9];
    if m_new == m_old {
        return;
    }
    let v2 = |a: &[f64]| a[b + 3] * a[b + 3] + a[b + 4] * a[b + 4] + a[b + 5] * a[b + 5];
    let ke0 = 0.5 * m_old * v2(&st.atoms);
    let s = m_old / m_new;
    for d in 3..6 {
        st.atoms[b + d] *= s;
    }
    st.ext_work += 0.5 * m_new * v2(&st.atoms) - ke0;
}

/// Log a Composition_Event another process made (the Decay_Engine, cause
/// `Decay`, task 3.2), with the same per-frame buffer and overflow count.
pub(crate) fn log_comp_event(st: &mut State, ev: &CompEvent) {
    log_event(st, ev);
}

fn log_event(st: &mut State, ev: &CompEvent) {
    if st.n_comp >= MAX_COMP_EVENTS {
        st.comp_stats.overflow += 1;
        return;
    }
    let r = &mut st.comp_events[st.n_comp * COMP_EVENT_STRIDE..(st.n_comp + 1) * COMP_EVENT_STRIDE];
    r.copy_from_slice(&[
        ev.frame as f64,
        ev.slot as f64,
        ev.before.0 as f64,
        ev.before.1 as f64,
        ev.before.2 as f64,
        ev.after.0 as f64,
        ev.after.1 as f64,
        ev.after.2 as f64,
        ev.cause as u8 as f64,
        ev.de_kj,
    ]);
    st.n_comp += 1;
}

/// This frame's Composition_Events, `COMP_EVENT_STRIDE` f64 each.
pub fn events(st: &State) -> &[f64] {
    &st.comp_events[..st.n_comp * COMP_EVENT_STRIDE]
}

// ── Queue ─────────────────────────────────────────────────────────────────────

/// (Z, N, e) of `slot` after the ops already queued for it, in queue order.
fn projected(st: &State, slot: usize) -> (u8, u16, u8) {
    let mut c = current(st, slot);
    for p in &st.pending_ops[..st.n_pending] {
        if p.slot as usize != slot {
            continue;
        }
        if let Some(t) = Op::from_code(p.op).and_then(|op| target(c, op).ok()) {
            c = t;
        }
    }
    c
}

/// Queue `op` on `slot` for the next frame boundary (the CLI `--tickle`, the
/// Commands_File and worker `tickle`, `wasm_tickle`). Err, with nothing
/// queued: `LayerOff` while the Subatomic_Layer is off, `BadSlot`, the op's
/// own error against the slot's composition after its queued ops, or
/// `QueueFull` (counted in `CompStats::queue_full`).
pub fn tickle(st: &mut State, slot: usize, op: Op) -> Result<(), CompError> {
    if !st.subatomic {
        return Err(CompError::LayerOff);
    }
    live(st, slot)?;
    target(projected(st, slot), op)?;
    if st.n_pending >= MAX_PENDING_OPS {
        st.comp_stats.queue_full += 1;
        return Err(CompError::QueueFull);
    }
    st.pending_ops[st.n_pending] = PendingOp {
        frame: st.frame_count,
        slot: slot as u32,
        op: op as u8,
    };
    st.n_pending += 1;
    Ok(())
}

/// `tickle` by op code: 0 when queued, else the `CompError` code
/// (`BadOp` for a code outside 0…5). The `wasm_tickle` return value.
pub fn tickle_code(st: &mut State, slot: usize, op: u8) -> u8 {
    match Op::from_code(op) {
        None => CompError::BadOp.code(),
        Some(op) => tickle(st, slot, op).map_or_else(|e| e.code(), |_| 0),
    }
}

/// Frame-pipeline step 8, first of the Subatomic_Layer work (D5): clear the
/// frame's event log, then apply every queued op whose frame has come, in
/// queue order, as `Cause::User`. An op that is no longer valid is dropped
/// and counted (`CompStats::stale`). Allocates nothing.
pub fn drain(st: &mut State) {
    st.n_comp = 0;
    let n = st.n_pending;
    let mut keep = 0;
    for k in 0..n {
        let p = st.pending_ops[k];
        if p.frame > st.frame_count {
            st.pending_ops[keep] = p;
            keep += 1;
            continue;
        }
        let ok =
            Op::from_code(p.op).map(|op| apply_op(st, p.slot as usize, op, Cause::User).is_ok());
        if ok != Some(true) {
            st.comp_stats.stale += 1;
        }
    }
    st.n_pending = keep;
}

/// Drop every queued op on `slot` (the atom was removed: `wasm_remove_atom`).
pub fn forget_slot(st: &mut State, slot: usize) {
    let mut keep = 0;
    for k in 0..st.n_pending {
        let p = st.pending_ops[k];
        if p.slot as usize == slot {
            continue;
        }
        st.pending_ops[keep] = p;
        keep += 1;
    }
    st.n_pending = keep;
}

/// Turn the Subatomic_Layer on or off (`wasm_set_subatomic`). Off drops the
/// queue, this frame's Composition_Events and Decay_Events, every live
/// Radiation_Particle, and every electronic excitation (tasks 3.5, 5.2),
/// so nothing waits for a layer that no longer runs. Switching it on from off resets the
/// energy ledger, which starts again at the end of the next frame (task
/// 3.1), and fills the Decay_Engine's β cache for the atoms present (task 3.2).
pub fn set_layer(st: &mut State, on: bool) {
    if on && !st.subatomic {
        st.ledger = super::ledger::Ledger::default();
        st.subatomic = true;
        super::decay::prepare(st);
    }
    st.subatomic = on;
    if !on {
        st.n_pending = 0;
        st.n_comp = 0;
        st.n_decay = 0;
        st.interact.n_log = 0;
        super::particles::clear(st);
        super::excitation::clear(st);
        super::xray::clear(st);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_and_names_are_fixed() {
        assert_eq!(Op::ALL.map(|o| o as u8), [0, 1, 2, 3, 4, 5]);
        assert_eq!(Op::ALL.map(Op::name), ["+e", "-e", "+p", "-p", "+n", "-n"]);
        for o in Op::ALL {
            assert_eq!(
                (Op::parse(o.name()), Op::from_code(o as u8)),
                (Some(o), Some(o))
            );
            assert_eq!(o.inverse().inverse(), o);
            assert_ne!(o.is_add(), o.inverse().is_add());
            let (a, b) = (o.delta(), o.inverse().delta());
            assert_eq!((a.0 + b.0, a.1 + b.1, a.2 + b.2), (0, 0, 0));
        }
        assert_eq!(
            (Op::from_code(6), Op::parse("e"), Op::parse("+E")),
            (None, None, None)
        );
        assert_eq!(
            CompError::ALL.map(CompError::code),
            [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
        );
        for e in CompError::ALL {
            assert_eq!(CompError::from_code(e.code()), Some(e));
        }
        assert_eq!(
            (CompError::from_code(0), CompError::NoNuclide.name()),
            (None, "noNuclide")
        );
        assert_eq!(
            (CompError::from_code(11), CompError::Unbound.name()),
            (Some(CompError::Unbound), "unbound")
        );
        assert_eq!(CompError::UnboundAnion.name(), "unboundAnion");
        // Task 13.3: the two Z_Placement codes.
        assert_eq!(
            [CompError::NoFreeSlot.name(), CompError::BadInput.name()],
            ["noFreeSlot", "badInput"]
        );
        assert_eq!(CompError::from_code(15), None);
        assert_eq!(
            [Cause::User, Cause::Decay].map(Cause::name),
            ["user", "decay"]
        );
    }

    #[test]
    fn target_names_each_reason() {
        let h1 = (1, 0, 1);
        assert_eq!(target(h1, Op::AddN), Ok((1, 1, 1)));
        assert_eq!(target(h1, Op::RemoveP), Err(CompError::ZBelowOne));
        assert_eq!(target(h1, Op::RemoveN), Err(CompError::NNegative));
        assert_eq!(target((1, 0, 0), Op::RemoveE), Err(CompError::NeNegative));
        assert_eq!(target((1, 0, 255), Op::AddE), Err(CompError::NeOverflow));
        assert_eq!(target((118, 176, 118), Op::AddP), Err(CompError::ZAboveMax));
        assert_eq!(
            target((84, 126, 84), Op::AddP),
            Ok((85, 126, 84)),
            "²¹⁰Po → ²¹¹At (Full_Tier)"
        );
        assert_eq!(
            target((53, 74, 53), Op::AddP),
            Ok((54, 74, 53)),
            "¹²⁷I → ¹²⁸Xe"
        );
        assert_eq!(
            target((6, 20, 6), Op::AddE),
            Ok((6, 20, 7)),
            "an electron op on an untabulated nucleus"
        );
        assert_eq!(target((6, 17, 6), Op::RemoveN), Ok((6, 16, 6)), "²³C → ²²C");
        // Task 3.19: Particle_Unbound_Nuclides are accepted (Unbound_Breakup takes them apart).
        assert_eq!(
            target(h1, Op::AddP),
            Ok((2, 0, 1)),
            "²He, outside the listed ³He–¹⁰He"
        );
        assert_eq!(
            target((1, 2, 1), Op::AddN),
            Ok((1, 3, 1)),
            "⁴H, a listed resonance"
        );
        assert_eq!(
            target((1, 6, 1), Op::AddN),
            Ok((1, 7, 1)),
            "⁸H, past the listed ⁷H"
        );
        assert_eq!(
            target((53, 94, 53), Op::AddN),
            Ok((53, 95, 53)),
            "¹⁴⁸I, past the listed range"
        );
        assert_eq!(
            target((6, 18, 6), Op::RemoveN),
            Ok((6, 17, 6)),
            "²³C, a listed resonance"
        );
        assert_eq!(
            target((6, 3, 6), Op::RemoveN),
            Ok((6, 2, 6)),
            "⁸C, a 2p emitter"
        );
        assert_eq!(
            target((118, 177, 118), Op::AddN),
            Ok((118, 178, 118)),
            "²⁹⁶Og"
        );
        // Task 3.17: unbound anions (Req 30.7).
        assert_eq!(
            target((7, 7, 7), Op::AddE),
            Err(CompError::UnboundAnion),
            "N⁻"
        );
        assert_eq!(
            target((18, 22, 18), Op::AddE),
            Err(CompError::UnboundAnion),
            "Ar⁻"
        );
        assert_eq!(
            target((17, 18, 18), Op::AddE),
            Err(CompError::UnboundAnion),
            "Cl²⁻"
        );
        assert_eq!(
            target((17, 18, 17), Op::AddE),
            Ok((17, 18, 18)),
            "Cl⁻ is bound"
        );
        assert_eq!(
            target((104, 163, 104), Op::AddE),
            Ok((104, 163, 105)),
            "Rf: not listed, allowed"
        );
        assert_eq!(
            target((7, 7, 7), Op::AddN),
            Ok((7, 8, 7)),
            "a nucleon op on N is unaffected"
        );
    }

    #[test]
    fn electron_ops_book_the_ionization_table() {
        let ev = |c, op| electron_de_ev(c, op);
        assert_eq!(ev((1, 0, 1), Op::RemoveE), 13.598434599702, "H −e");
        assert_eq!(ev((11, 12, 10), Op::AddE), -5.13907696, "Na⁺ +e: −IE(Na⁰)");
        assert_eq!(ev((17, 18, 17), Op::AddE), -3.612725, "Cl +e: −EA(Cl)");
        assert_eq!(ev((17, 18, 18), Op::RemoveE), 3.612725, "Cl⁻ −e: +EA(Cl)");
        assert_eq!(
            ev((8, 8, 10), Op::RemoveE).to_bits(),
            0f64.to_bits(),
            "O²⁻ −e: +0, not −0"
        );
        assert_eq!(
            ev((104, 163, 104), Op::AddE).to_bits(),
            0f64.to_bits(),
            "Rf +e: +0"
        );
    }

    #[test]
    fn energy_constant_matches_codata() {
        // M_u·c² = 0.999 999 999 65e-3 kg/mol × c² = 8.987 551 784e10 kJ/mol.
        assert!(
            (U_C2_KJ_MOL / 8.987_551_784e10 - 1.0).abs() < 1e-9,
            "{U_C2_KJ_MOL}"
        );
    }
}
