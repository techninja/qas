// QAS physics — the Subatomic_Layer frame-boundary block (subatomic-expansion
// design D1, D5, Component 1; Req 1.1, 1.5).
//
// `State.subatomic` is set at scene load from `SceneDef.subatomic ||
// KernelConfig.subatomic` (`scenes::load_scene_def_seeded`), at `wasm_init`
// from the preset, by `wasm_set_subatomic`, and by the CLI `--subatomic`.
// `step_frame_inner` calls `subatomic_frame` only while it is set, after
// `compute_bond_list` and before `decrement_cooldowns`: the one insertion into
// the frame pipeline. With the flag off (every existing scene and preset) no
// function of this layer runs, no Random_Stream is drawn, and nothing is
// allocated, so the trajectory and `state_hash` are unchanged (Property 1).
use super::pe_jump::{self as jump, Target};
use super::types::State;

/// Run `stage` and mark the PE jump of `target` when it changed an atom
/// (`composition::derive` inside the boundary, `interact::note_change`).
fn staged(st: &mut State, target: Target, stage: impl FnOnce(&mut State)) {
    let e = st.interact.edits;
    stage(st);
    if st.interact.edits != e {
        jump::mark(st, target);
    }
}

/// The Subatomic_Layer's work for one frame, once per frame at the frame
/// boundary (D5), in this order: emit the scene's nucleon beam when one is
/// due (`beam::scene_step`, task 3.32; a scene without `Ignition::Beam`
/// returns at once), drain the pending Composition ops
/// (`composition_api::drain`, task 1.9), decide and apply the decays and
/// Unbound_Breakups (`decay::step`, tasks 3.2, 3.19), shed the Unbound_Anion
/// electrons the ops and decays left (`detach::step`, task 3.9), move the
/// Radiation_Particles with their Particle_Interactions, nucleon captures,
/// slowing-down and scattering, recording the frame's track vertices and
/// Photon_Rays (`particles::transport`, tasks 3.5, 3.9, 3.23, 3.24, 3.27), absorb
/// matching photons, excite hot atoms with keyed illustrative collision
/// rates, and run spontaneous electronic emission (`excitation::step`, tasks
/// 5.2 and 5.5), then characteristic and bremsstrahlung emission
/// (`xray::step`, task 7.4), and the energy ledger's row
/// (`ledger::end_frame`, task 3.1), and seal the frame's Particle_Births
/// (`tracks::end_frame`, task 13.1). Each stage that changes an atom marks
/// the potential-energy jump it causes, which the next frame's first force
/// call books (`pe_jump`, task 3.9). With no op queued, no decay and no
/// particle the drain only clears the frame's Composition_Event count, the
/// Decay_Engine only takes its keyed draws, nothing is shed, the transport
/// returns at once and the ledger only reads the atoms, so such a run with
/// the flag on equals the same run with it off.
#[inline]
pub fn subatomic_frame(st: &mut State) {
    super::interact::begin_frame(st);
    super::capture::begin_frame(st);
    super::tracks::begin_frame(st);
    super::xray::begin_frame(st);
    super::beam::scene_step(st);
    staged(st, Target::External, super::composition_api::drain);
    jump::prepare(st, Target::RestMass, super::decay::may_change);
    staged(st, Target::RestMass, super::decay::step);
    if super::detach::pending(st) {
        jump::prepare(st, Target::Ionization, |_| true);
        staged(st, Target::Ionization, super::detach::step);
    }
    // The transport changes atoms through its charged particles and, from
    // task 3.23, its neutron captures (whose (n,γ) changes no element or
    // charge, so its jump is the boundary's apply_boundary residue only).
    // A proton capture (task 3.24) changes both, and its jump joins this
    // stage's like a kernel-born H⁺'s.
    jump::prepare(st, Target::Ionization, |s| {
        super::interact::charged_live(s)
            || super::interact::photon_live(s)
            || super::capture::may_change(s)
    });
    staged(st, Target::Ionization, super::particles::transport);
    super::excitation::step(st);
    super::xray::step(st);
    super::interact::end_frame(st);
    super::ledger::end_frame(st);
    super::tracks::end_frame(st); // the frame's Particle_Births are complete (task 13.1)
}
