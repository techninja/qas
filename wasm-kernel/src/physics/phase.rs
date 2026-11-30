//! Per-phase timing marks for `qas_sim --bench` (Req 26.2, T48).
//!
//! The kernel marks where the Charge_Model and the Electrostatics_Solver
//! run; it never reads a clock. Under the `cli` feature a binary can install
//! a hook (`set_hook`) that is called with the phase whose interval just
//! ended each time the current phase changes; `qas_sim`'s `bench.rs` reads a
//! monotonic clock there. Without a hook, `span` is one thread-local read and
//! does nothing else, so normal runs are unchanged. Without the `cli` feature
//! (the Wasm_Build) `span` is an empty inline function.
//!
//! Spans nest: an Electrostatics_Solver span inside the Charge_Model span
//! (an Ewald reciprocal potential inside a CG iteration) is attributed to the
//! Electrostatics_Solver, and its end returns to the Charge_Model.
//!
//! Phase assignment:
//! - `Charge`: the Charge_Model call of `accumulate_forces` (`sqe::update`,
//!   `eeqbc::update`, `qeq::solve`): set-up, CG and adjoint iterations with
//!   their real-space matrix products, and the charge-response forces.
//! - `Elec`: the pair-kernel pass of `sqe::update` and `qeq::solve`, the
//!   Ewald k-space tables, potentials and reciprocal sum (`elec_ewald`), the
//!   `dsf-long` all-pairs loop, and the DSF self term. The Coulomb term of
//!   the shared pair loop (fused with the Morse/LJ terms) and the EEQBC
//!   pass 2, which evaluates the model and solver kernels in one loop, are
//!   not split, since a clock read per pair would cost more than the term;
//!   they count as `Rest` and `Charge` respectively.
//! - `Rest`: everything else in the frame.

/// A timed phase of a frame.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum Phase {
    Rest = 0,
    Charge = 1,
    Elec = 2,
}

/// Number of `Phase` values (index = `Phase as usize`).
pub const N_PHASES: usize = 3;

#[cfg(feature = "cli")]
mod imp {
    use super::Phase;
    use std::cell::Cell;
    thread_local! {
        static HOOK: Cell<Option<fn(Phase)>> = const { Cell::new(None) };
        static CUR: Cell<Phase> = const { Cell::new(Phase::Rest) };
    }
    pub fn set_hook(f: Option<fn(Phase)>) {
        HOOK.with(|h| h.set(f));
        CUR.with(|c| c.set(Phase::Rest));
    }
    pub fn current() -> Phase { CUR.with(Cell::get) }
    /// Switch to `p`; calls the hook with the ended phase. Returns the
    /// previous phase, or None without a hook.
    #[inline]
    pub fn switch(p: Phase) -> Option<Phase> {
        let f = HOOK.with(Cell::get)?;
        let prev = CUR.with(|c| c.replace(p));
        if prev != p { f(prev); }
        Some(prev)
    }
}

/// Install (or remove, with None) this thread's phase hook; resets the
/// current phase to `Rest`.
#[cfg(feature = "cli")]
pub fn set_hook(f: Option<fn(Phase)>) { imp::set_hook(f) }

/// The current phase of this thread (`Rest` outside any span).
#[cfg(feature = "cli")]
pub fn current() -> Phase { imp::current() }

/// Guard of a phase span; the previous phase resumes when it drops.
#[must_use]
pub struct Span {
    #[cfg(feature = "cli")]
    prev: Option<Phase>,
}

/// Enter phase `p` until the returned guard drops.
#[inline]
pub fn span(p: Phase) -> Span {
    #[cfg(feature = "cli")]
    { Span { prev: imp::switch(p) } }
    #[cfg(not(feature = "cli"))]
    { let _ = p; Span {} }
}

#[cfg(feature = "cli")]
impl Drop for Span {
    #[inline]
    fn drop(&mut self) {
        if let Some(prev) = self.prev { imp::switch(prev); }
    }
}

#[cfg(all(test, feature = "cli"))]
mod tests {
    use super::*;
    use std::cell::RefCell;
    thread_local! { static LOG: RefCell<Vec<Phase>> = const { RefCell::new(Vec::new()) }; }
    fn rec(p: Phase) { LOG.with(|l| l.borrow_mut().push(p)); }

    #[test]
    fn spans_nest_and_report_each_ended_phase() {
        set_hook(Some(rec));
        {
            let _c = span(Phase::Charge);
            assert_eq!(current(), Phase::Charge);
            { let _e = span(Phase::Elec); assert_eq!(current(), Phase::Elec); }
            // Same phase again: no switch, no hook call.
            { let _c2 = span(Phase::Charge); }
        }
        assert_eq!(current(), Phase::Rest);
        set_hook(None);
        { let _e = span(Phase::Elec); assert_eq!(current(), Phase::Rest); }
        LOG.with(|l| assert_eq!(*l.borrow(), [Phase::Rest, Phase::Charge, Phase::Elec, Phase::Charge]));
    }
}
