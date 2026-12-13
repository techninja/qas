// QAS physics — the Energy ledger (subatomic-expansion design Component 6,
// D7; Req 13.3, 13.4, 30.9; task 3.1).
//
// Nine columns, kJ/mol per mole of the system, kept while the
// Subatomic_Layer is on:
//
//   atom_ke      Σ ½m|v|² of the atoms at the end of the frame (`total_ke`)
//   pe           the frame's potential energy (`st.pe`, the last substep)
//   particle_ke  kinetic energy carried by Radiation_Particles (task 3.5:
//                a user spawn supplies it, an escape moves it to escaped)
//   rest_mass    Σ (M_after − M_before)·c² of the composition changes
//   ionization   Σ IE paid − EA released by electron ops (Req 30.9)
//   escaped      energy that left the box (photons, antineutrinos; 3.5, 3.6)
//   medium       energy deposited in the implicit chamber gas (task 3.27)
//   thermostat   energy the thermostat gave the atoms: Σ ΔKE of every O step
//   external     energy supplied from outside: the External_Work done since
//                the ledger started (`st.ext_work`: Traps, Impulses, the
//                momentum-keeping ΔKE of a mass change) plus the energy a
//                user op supplied to `rest_mass` and `ionization`, the rest
//                and kinetic energy of injected Radiation_Particles, the
//                energy an Unbound_Breakup step's Q floor borrowed (task
//                3.19), and the potential-energy jump of the user ops at
//                fixed positions (task 3.9, `pe_jump`)
//
// Every column but atom_ke and pe is cumulative since the ledger started:
// the end of the first frame stepped with the layer on after a scene load,
// `wasm_init` or a switch-on (`composition_api::set_layer`). The ledger sum
//
//   atom_ke + pe + particle_ke + rest_mass + ionization + escaped + medium
//     − thermostat − external
//
// is what the system holds minus what came in, so it stays constant up to
// the integrator's truncation error and whatever the kernel changes without
// booking it (the hard-core backstop, a spark, a page edit between frames;
// see the task 3.1 and 3.9 notes in the design). Since task 3.9 the
// frame-boundary force-field change of the Subatomic_Layer's own events (an
// op, a decay, a breakup, a kernel-born atom, a Particle_Interaction) is
// booked (`pe_jump`): a User op's into `external`, a decay's or breakup's
// into `rest_mass`, every Particle_Interaction's and born atom's into
// `ionization`. `drift_max` is the largest |sum − sum at the start| seen
// since the start.
//
// Exact pairing. The rest-mass energy of one nucleon is 9·10¹⁰ kJ/mol, so
// one f64 `external` column would round every later booking at 10⁻⁵
// kJ/mol. The ledger therefore keeps, for each booked column c, the part of
// `external` that supplied it (`ext[c]`). A user op adds the same f64 to
// `cols[c]` and `ext[c]` (`supply`), so `cols[c] − ext[c]` is 0 exactly and
// an op leaves the sum unchanged to the last bit of the atom terms. The
// `external` column is the sum of those parts and the External_Work, for
// display; the sum is taken pairwise, not from the displayed columns.
//
// Phase B hooks. A process inside the system moves energy between two booked
// columns (`transfer`: an escape from particle_ke to escaped, a deposit to
// medium); a decay books each column's part (`add`, task 3.6); a user tool
// that injects a particle supplies it (`supply`); an Unbound_Breakup step
// raised to its Q floor has the outside supply the energy it lacks
// (`supplied`, task 3.19); a Composition op with a
// cause other than `User` books only its own side (`book_op`), and its caller
// books the counterpart (task 3.9).
//
// Rest energy that leaves (task 3.6). A particle's rest energy is part of
// `rest_mass` while it lives; when it escapes (or a decay product gets no
// particle) the energy moves to `escaped`. An α carries 3.6·10¹⁴ kJ/mol, so
// two columns that swapped it would each round at 0.06 kJ/mol and grow with
// every α. The move is kept apart instead (`rest_out`): the row and `col`
// show it, and the sum never adds it, so it cancels exactly. Nothing here
// allocates.
use super::composition_api::Cause;
use super::types::State;

/// f64 per ledger row (`State::ledger.row`, `wasm_ledger`, the CLI `LG` line).
pub const LEDGER_LEN: usize = 18;
pub const LG_ATOM_KE: usize = 0;
pub const LG_PE: usize = 1;
pub const LG_PARTICLE_KE: usize = 2;
pub const LG_REST_MASS: usize = 3;
pub const LG_IONIZATION: usize = 4;
pub const LG_ESCAPED: usize = 5;
pub const LG_MEDIUM: usize = 6;
pub const LG_THERMOSTAT: usize = 7;
pub const LG_EXTERNAL: usize = 8;
/// The ledger sum (kJ/mol).
pub const LG_SUM: usize = 9;
/// max |sum − sum at the start| since the start (kJ/mol); NaN once non-finite.
pub const LG_DRIFT_MAX: usize = 10;
/// Composition_Events not logged (`CompStats::overflow`).
pub const LG_COMP_OVERFLOW: usize = 11;
/// Ops dropped at a full queue (`CompStats::queue_full`).
pub const LG_QUEUE_FULL: usize = 12;
/// Queued ops dropped as stale (`CompStats::stale`).
pub const LG_STALE: usize = 13;
/// Decay_Events not logged since the load (`decay::DecayStats::overflow`, task 3.2).
pub const LG_DECAY_OVERFLOW: usize = 14;
/// Radiation_Particles dropped at `MAX_PARTICLES` since the load
/// (`particles::ParticleStats::dropped`, task 3.5).
pub const LG_PARTICLE_OVERFLOW: usize = 15;
/// Track vertices dropped at `tracks::MAX_TRACK_VERTS` since the load
/// (`tracks::TrackStats::vert_overflow`, task 3.27).
pub const LG_TRACK_OVERFLOW: usize = 16;
/// Photon_Rays dropped at `tracks::MAX_PHOTON_RAYS` since the load
/// (`tracks::TrackStats::ray_overflow`, task 3.27).
pub const LG_RAY_OVERFLOW: usize = 17;
/// Column names in row order (the CLI header, the parity readers).
pub const LEDGER_NAMES: [&str; LEDGER_LEN] = [
    "atom_ke", "pe", "particle_ke", "rest_mass", "ionization", "escaped", "medium", "thermostat",
    "external", "ledger_sum", "ledger_drift_max", "comp_overflow", "queue_full", "stale",
    "decay_overflow", "particle_overflow", "track_overflow", "ray_overflow",
];

/// A booked column: one that changes only through a booking, not by reading
/// the atoms. Its row index is `LG_PARTICLE_KE + col as usize`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Col { ParticleKe = 0, RestMass = 1, Ionization = 2, Escaped = 3, Medium = 4 }
const N_COLS: usize = 5;

/// The ledger state (`State::ledger`). `Default` is the reset ledger.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Ledger {
    /// The first layer-on frame has ended since the reset.
    pub started: bool,
    /// The booked columns, `Col` order. `rest_mass` and `escaped` here leave
    /// out `rest_out`; `col` and the row add it.
    pub cols: [f64; N_COLS],
    /// Rest energy of the Radiation_Particles that left (an escape, or a
    /// decay product with no particle; task 3.6), moved from `rest_mass` to
    /// `escaped` in the row but never added to the sum, so an α's
    /// 3.6·10¹⁴ kJ/mol rounds neither column the sum reads.
    pub rest_out: f64,
    /// Rest energy of the Radiation_Particles the outside injected
    /// (`particles::inject`, task 3.9): shown in `rest_mass` and `external`
    /// in the row, never added to the sum, so many injected α particles
    /// round neither column (the `rest_out` rule of task 3.6, for supply).
    pub rest_in: f64,
    /// Potential-energy jumps of User ops at fixed positions (task 3.9,
    /// `pe_jump`): the outside did that work, so `external` shows it and the
    /// sum subtracts it.
    pub ext_pe: f64,
    /// The frame boundary's PE jump waiting for the next frame's first force
    /// call (`pe_jump`, task 3.9).
    pub jump: super::pe_jump::Jump,
    /// The part of `external` that supplied each booked column.
    pub ext: [f64; N_COLS],
    /// Σ ΔKE of the O steps (`integrator::baoab_substeps` adds it while the
    /// layer is on; the start clears it).
    pub thermostat: f64,
    /// `st.ext_work` at the start.
    pub ext_work0: f64,
    pub sum0: f64,
    pub drift_max: f64,
    /// The last row, `LG_*` layout.
    pub row: [f64; LEDGER_LEN],
}

impl Ledger {
    /// A process inside the system moves `kj` from `from` to `to`; the sum is unchanged.
    pub fn transfer(&mut self, from: Col, to: Col, kj: f64) {
        self.cols[from as usize] -= kj;
        self.cols[to as usize] += kj;
    }
    /// The outside supplies `kj` to `col` (negative: takes it away); the sum is unchanged.
    pub fn supply(&mut self, col: Col, kj: f64) {
        self.cols[col as usize] += kj;
        self.ext[col as usize] += kj;
    }
    /// Book `kj` into `col` alone; the caller books the counterpart.
    pub fn add(&mut self, col: Col, kj: f64) { self.cols[col as usize] += kj; }
    /// The outside supplied `kj` (negative: took it back) that a process
    /// spent through its own bookings, of which `col` is the source (an
    /// Unbound_Breakup step raised to its Q floor, task 3.19); the sum is
    /// unchanged to the rounding of those bookings.
    pub fn supplied(&mut self, col: Col, kj: f64) { self.ext[col as usize] += kj; }
    /// The rest energy `kj` of particles that left moves from `rest_mass`
    /// to `escaped` (see `rest_out`); the sum is unchanged exactly.
    pub fn rest_leaves(&mut self, kj: f64) { self.rest_out += kj; }
    /// The outside supplied the rest energy `kj` of an injected particle to
    /// `rest_mass` (see `rest_in`); the sum is unchanged exactly.
    pub fn rest_supplied(&mut self, kj: f64) { self.rest_in += kj; }
    /// The column's value as the row shows it.
    pub fn col(&self, col: Col) -> f64 {
        let c = self.cols[col as usize];
        match col { Col::RestMass => c - self.rest_out + self.rest_in, Col::Escaped => c + self.rest_out, _ => c }
    }
    /// The `external` column: every supply, the injected rest energy, the
    /// User ops' PE jumps and the External_Work since the start.
    pub fn external(&self, ext_work: f64) -> f64 {
        self.ext.iter().sum::<f64>() + self.rest_in + self.ext_pe + (ext_work - self.ext_work0)
    }
    /// The ledger sum for atom KE `ke`, PE `pe` and External_Work `ext_work`,
    /// each booked column taken with its own supply (exact for user ops).
    pub fn sum(&self, ke: f64, pe: f64, ext_work: f64) -> f64 {
        let mut s = ke + pe - self.thermostat - self.ext_pe - (ext_work - self.ext_work0);
        for c in 0..N_COLS { s += self.cols[c] - self.ext[c]; }
        s
    }
}

/// Book a Composition_API op (design Component 6, Req 30.9): `rest_kj` =
/// (M_after − M_before)·c² into `rest_mass` and `ion_kj` (an electron op's
/// Ionization_Table dE, 0 for a nucleon op) into `ionization`. A `User` op
/// is supplied by the outside, so `external` takes the same amounts and the
/// sum is unchanged. Any other cause books its own side only.
pub fn book_op(l: &mut Ledger, rest_kj: f64, ion_kj: f64, cause: Cause) {
    if cause == Cause::User {
        l.supply(Col::RestMass, rest_kj);
        l.supply(Col::Ionization, ion_kj);
    } else {
        l.add(Col::RestMass, rest_kj);
        l.add(Col::Ionization, ion_kj);
    }
}

/// The ledger sum of `st` now: its current KE, `st.pe` and External_Work.
pub fn sum_now(st: &State) -> f64 {
    st.ledger.sum(super::integrator::total_ke(st), st.pe, st.ext_work)
}

/// The last row while the Subatomic_Layer is on and the ledger has started
/// (`wasm_ledger`, the CLI `LG` line); None otherwise.
pub fn row(st: &State) -> Option<&[f64; LEDGER_LEN]> {
    (st.subatomic && st.ledger.started).then_some(&st.ledger.row)
}

/// End-of-frame update, last in `subatomic_frame`: start the ledger on its
/// first frame, then write the row from this frame's KE and PE.
pub fn end_frame(st: &mut State) {
    let ke = super::integrator::total_ke(st);
    let (pe, w, cs, decay_overflow) = (st.pe, st.ext_work, st.comp_stats, st.decay_stats.overflow);
    let particle_overflow = st.particles.stats.dropped;
    let (track_overflow, ray_overflow) = (st.tracks.stats.vert_overflow, st.tracks.stats.ray_overflow);
    let l = &mut st.ledger;
    if !l.started {
        l.started = true;
        l.thermostat = 0.0;
        l.ext_work0 = w;
        l.sum0 = l.sum(ke, pe, w);
        l.drift_max = 0.0;
    }
    let sum = l.sum(ke, pe, w);
    let d = (sum - l.sum0).abs();
    if d.is_nan() || d > l.drift_max { l.drift_max = d; }
    let (rest, escaped, external) = (l.col(Col::RestMass), l.col(Col::Escaped), l.external(w));
    let r = &mut l.row;
    r[LG_ATOM_KE] = ke;
    r[LG_PE] = pe;
    for c in 0..N_COLS { r[LG_PARTICLE_KE + c] = l.cols[c]; }
    r[LG_REST_MASS] = rest;
    r[LG_ESCAPED] = escaped;
    r[LG_THERMOSTAT] = l.thermostat;
    r[LG_EXTERNAL] = external;
    r[LG_SUM] = sum;
    r[LG_DRIFT_MAX] = l.drift_max;
    r[LG_COMP_OVERFLOW] = cs.overflow as f64;
    r[LG_QUEUE_FULL] = cs.queue_full as f64;
    r[LG_STALE] = cs.stale as f64;
    for k in LG_DECAY_OVERFLOW..LEDGER_LEN { r[k] = 0.0; }
    r[LG_DECAY_OVERFLOW] = decay_overflow as f64;
    r[LG_PARTICLE_OVERFLOW] = particle_overflow as f64;
    r[LG_TRACK_OVERFLOW] = track_overflow as f64;
    r[LG_RAY_OVERFLOW] = ray_overflow as f64;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_is_fixed() {
        assert_eq!(LEDGER_NAMES.len(), LEDGER_LEN);
        assert_eq!([LG_SUM, LG_DRIFT_MAX, LG_RAY_OVERFLOW], [9, 10, 17]);
        let at = |c: Col| LEDGER_NAMES[LG_PARTICLE_KE + c as usize];
        assert_eq!([Col::ParticleKe, Col::RestMass, Col::Ionization, Col::Escaped, Col::Medium].map(at),
                   ["particle_ke", "rest_mass", "ionization", "escaped", "medium"]);
        assert_eq!((LEDGER_NAMES[LG_THERMOSTAT], LEDGER_NAMES[LG_EXTERNAL]), ("thermostat", "external"));
    }

    #[test]
    fn bookings_keep_the_sum() {
        let mut l = Ledger::default();
        let s0 = l.sum(500.0, -1200.0, 3.0);
        // A nucleon's rest energy and an ionization, supplied, then undone.
        let (rest, ion) = (9.06e10_f64 + 0.123, 1312.0494786643467);
        book_op(&mut l, rest, 0.0, Cause::User);
        book_op(&mut l, -5.4858e-4 * 8.98755e10, ion, Cause::User);
        assert_eq!(l.sum(500.0, -1200.0, 3.0).to_bits(), s0.to_bits());
        assert!((l.external(3.0) - (rest + ion - 5.4858e-4 * 8.98755e10 + 3.0)).abs() < 1e-3);
        // Moves inside the system keep the sum to the rounding of the column
        // they leave: one ulp of 9·10¹⁰ kJ/mol is 1.5·10⁻⁵.
        l.transfer(Col::RestMass, Col::ParticleKe, 9.6e7);
        l.transfer(Col::ParticleKe, Col::Escaped, 9.6e7);
        assert!((l.sum(500.0, -1200.0, 3.0) - s0).abs() < 1e-4);
        // Another cause books one side; its caller books the other.
        book_op(&mut l, 0.0, 1312.0, Cause::Ionization);
        l.add(Col::ParticleKe, -1312.0);
        assert!((l.sum(500.0, -1200.0, 3.0) - s0).abs() < 1e-4);
        // An α's rest energy that leaves moves between the shown columns and
        // keeps the sum bit for bit (task 3.6).
        let (s2, rest, esc) = (l.sum(500.0, -1200.0, 3.0), l.col(Col::RestMass), l.col(Col::Escaped));
        l.rest_leaves(3.6e14);
        assert_eq!(l.sum(500.0, -1200.0, 3.0).to_bits(), s2.to_bits());
        assert_eq!((l.col(Col::RestMass), l.col(Col::Escaped)), (rest - 3.6e14, esc + 3.6e14));
        // The thermostat and External_Work are sources: KE they add keeps the sum.
        let s1 = l.sum(500.0, -1200.0, 3.0);
        l.thermostat += 7.0;
        assert!((l.sum(507.0, -1200.0, 3.0) - s1).abs() < 1e-6);
        assert!((l.sum(512.0, -1200.0, 8.0) - s1).abs() < 1e-6);
    }
}
