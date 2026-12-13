// QAS physics — booking the potential-energy jump of the Subatomic_Layer's
// frame-boundary events (subatomic-expansion task 3.9; design Component 6,
// D7; Req 13.3; the task 3.1 "Known gaps", the task 3.21 born-atom gap).
//
// The problem. An op, a decay, an Unbound_Breakup step, a kernel-born atom
// or a Particle_Interaction changes an atom's element or charge at the frame
// boundary, after the frame's PE (`st.pe`, the last substep's) was taken.
// The next frame's first force call already uses the new force field, so the
// potential energy jumps at fixed positions and nothing booked it: the DSF
// self term alone is −196.36 kJ/mol per unit of Σq² under `baseline`
// (Na⁺ → Na²⁺: −589.1 kJ/mol), and the task 3.1 notes measured −200.7 to
// +196.4 kJ/mol per op.
//
// The method (the cheapest that is exact). Every such change goes through
// `composition::derive`, which counts it inside the boundary
// (`interact::note_change`, `Interact::edits`).
// `subatomic::subatomic_frame` runs its stages in order, each with one
// target column:
//
//   drain (User ops)              → external   (the user did the work)
//   decay::step (decays, breakups) → rest_mass  (the decay's Q in the medium)
//   detach (Unbound_Anion electrons), transport (born atoms, ionisation,
//   electron capture)             → ionization (the electronic binding)
//
// and marks a stage that changed an atom (`mark`). The PE before the first
// change is `st.pe` itself, PE_end of the frame. The PE after the last change
// is the next frame's first force call (`baoab_substeps`, call 0), which the
// integrator then runs with `pe_on` set: `pe_on` only gates the energy sums,
// so the forces and the trajectory are bit-identical (`accumulate_forces`).
// Its PE minus PE_end is the jump, booked there (`book`) before the
// substeps. A frame with no change sets nothing, so a layer-on run with no
// event costs nothing and a layer-off run never reaches this module.
//
// Several targets at one boundary (an α decay whose α ionises an atom: rest
// mass, then ionization). Before a stage that may change an atom and whose
// target differs from the last marked stage's, the PE is evaluated at the
// current positions with the current force field (`probe`: one
// `accumulate_forces` call with no Charge_Model solve, its forces, virial
// and PE restored, so nothing else sees it). Each stage then books the PE
// it moved: PE(after it) − PE(before it). Probes are taken only under a
// fixed-charge preset (no Charge_Model): a Charge_Model call re-solves or
// refreshes the charges as a side effect, so there the stages collapse into
// the last one, which takes the whole jump (a documented limitation).
//
// What the jump also holds. PE_end is taken before `apply_boundary`, so the
// hard-core backstop's and Plane_Alignment's moves of that frame join the
// first stage's jump; the next frame's call 0 follows any page edit made
// between the frames (`wasm_add_atom`, a drag, `wasm_set_charge`) and, under
// a Charge_Model, its solve at call 0, which join the last stage's. Frames
// without an event book none of them, as before.
//
// Signs. The PE rose by J, so the target column falls by J (`cols[c] −= J`)
// and the sum is unchanged; for `external` the outside did J
// (`Ledger::ext_pe += J`, which the sum subtracts). Nothing here allocates.
use super::ledger::Col;
use super::types::*;

/// Stages one frame boundary can mark (drain, decay, detach, transport).
pub const MAX_STAGES: usize = 4;

/// The column a stage's PE change goes to.
#[repr(u8)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Target {
    #[default]
    External = 0,
    RestMass = 1,
    Ionization = 2,
}

/// One marked stage: its target and, once a later stage of another target
/// probed it, the PE after it.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Stage { pub target: Target, pub pe_after: f64, pub measured: bool }

/// The jump of one frame boundary, waiting for the next frame's call 0.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Jump {
    pub n: usize,
    pub stages: [Stage; MAX_STAGES],
    /// `st.pe` at the first mark: the PE before every change.
    pub pe_end: f64,
    /// Totals booked since the ledger started, by `Target` (kJ/mol), and the
    /// probes taken, for the tests and the CLI.
    pub booked: [f64; 3],
    pub probes: u64,
}

impl Jump {
    /// A jump waits for the next force call.
    pub fn pending(&self) -> bool { self.n > 0 }
}

/// A fixed-charge preset: a force call has no side effect beyond its
/// outputs, so `probe` may run.
fn probe_safe(st: &State) -> bool { st.cfg.charge_model == super::qeq::ChargeModel::None }

/// The PE at the current positions with the current force field: one
/// `accumulate_forces` call with no Charge_Model solve, with the forces, the
/// virial, `st.pe`, `pe_on` and `qeq_due` restored (see the module comment).
pub fn probe(st: &mut State) -> f64 {
    let (pe0, vir0, on0, due0) = (st.pe, st.virial, st.pe_on, st.qeq_due);
    let mut save = core::mem::take(&mut st.interact.force_save);
    for (k, &i) in st.slots.iter().enumerate() {
        for c in 0..3 {
            save[3 * k + c] = st.atoms[i * ATOM_STRIDE + 6 + c];
            st.atoms[i * ATOM_STRIDE + 6 + c] = 0.0;
        }
    }
    (st.pe_on, st.qeq_due) = (true, false);
    super::forces::accumulate_forces(st);
    let pe = st.pe;
    for (k, &i) in st.slots.iter().enumerate() {
        for c in 0..3 { st.atoms[i * ATOM_STRIDE + 6 + c] = save[3 * k + c]; }
    }
    st.interact.force_save = save;
    (st.pe, st.virial, st.pe_on, st.qeq_due) = (pe0, vir0, on0, due0);
    st.ledger.jump.probes += 1;
    pe
}

/// Before a stage of `target`: when the last marked stage has another
/// target and no PE after it yet, and the stage may change an atom (`may`,
/// asked only then), take it now.
pub fn prepare(st: &mut State, target: Target, may: impl Fn(&State) -> bool) {
    let j = st.ledger.jump;
    if j.n == 0 || !probe_safe(st) { return; }
    let last = j.stages[j.n - 1];
    if last.target == target || last.measured || !may(st) { return; }
    let pe = probe(st);
    let s = &mut st.ledger.jump.stages[j.n - 1];
    (s.pe_after, s.measured) = (pe, true);
}

/// After a stage of `target` that changed an atom (`Interact::edits`
/// moved): mark it (see the module comment).
pub fn mark(st: &mut State, target: Target) {
    let pe = st.pe;
    let j = &mut st.ledger.jump;
    if j.n == 0 {
        j.pe_end = pe;
        j.stages[0] = Stage { target, ..Stage::default() };
        j.n = 1;
        return;
    }
    let last = &mut j.stages[j.n - 1];
    if last.target == target {
        last.measured = false;
    } else if !last.measured {
        // No probe (a Charge_Model preset): the last stage takes it all.
        last.target = target;
    } else if j.n < MAX_STAGES {
        j.stages[j.n] = Stage { target, ..Stage::default() };
        j.n += 1;
    } else {
        last.target = target;
        last.measured = false;
    }
}

/// Book the waiting jump against `pe_start`, the PE of this frame's first
/// force call (see the module comment), and clear it.
pub fn book(st: &mut State, pe_start: f64) {
    let j = st.ledger.jump;
    let mut prev = j.pe_end;
    let l = &mut st.ledger;
    for (k, s) in j.stages[..j.n].iter().enumerate() {
        let end = if k + 1 == j.n || !s.measured { pe_start } else { s.pe_after };
        let d = end - prev;
        match s.target {
            Target::External => l.ext_pe += d,
            Target::RestMass => l.add(Col::RestMass, 0.0 - d),
            Target::Ionization => l.add(Col::Ionization, 0.0 - d),
        }
        l.jump.booked[s.target as usize] += d;
        prev = end;
    }
    l.jump.n = 0;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn marks_merge_a_target_and_collapse_without_a_probe() {
        let mut st = Box::new(State::new());
        st.pe = -100.0;
        mark(&mut st, Target::RestMass);
        mark(&mut st, Target::RestMass);
        assert_eq!((st.ledger.jump.n, st.ledger.jump.pe_end), (1, -100.0));
        // Unprobed, a stage of another target takes the whole jump.
        mark(&mut st, Target::Ionization);
        assert_eq!((st.ledger.jump.n, st.ledger.jump.stages[0].target), (1, Target::Ionization));
        // Measured, it starts a stage of its own.
        st.ledger.jump.stages[0] = Stage { target: Target::External, pe_after: -90.0, measured: true };
        mark(&mut st, Target::Ionization);
        assert_eq!(st.ledger.jump.n, 2);
        let s0 = st.ledger.sum(0.0, -100.0, 0.0);
        book(&mut st, -70.0);
        // +10 to external, +20 to ionization: the sum at the new PE is the old one.
        assert_eq!((st.ledger.ext_pe, st.ledger.col(Col::Ionization), st.ledger.jump.n), (10.0, -20.0, 0));
        assert_eq!(st.ledger.sum(0.0, -70.0, 0.0), s0);
        assert_eq!(st.ledger.jump.booked, [10.0, 0.0, 20.0]);
    }
}
