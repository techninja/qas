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
use super::types::State;

/// The Subatomic_Layer's work for one frame, once per frame at the frame
/// boundary (D5), in this order: drain the pending Composition ops
/// (`composition_api::drain`, task 1.9), decide and apply the decays
/// (`decay::step`, task 3.2), move the Radiation_Particles
/// (`particles::transport`, task 3.5), then — from later tasks —
/// `particles::interact`, `excitation::step`, `xray::step`, then the energy
/// ledger's row (`ledger::end_frame`, task 3.1). With no op queued, no decay
/// and no particle the drain only clears the frame's Composition_Event
/// count, the Decay_Engine only takes its keyed draws, the transport returns
/// at once and the ledger only reads the atoms, so such a run with the flag
/// on equals the same run with it off.
#[inline]
pub fn subatomic_frame(st: &mut State) {
    super::composition_api::drain(st);
    super::decay::step(st);
    super::particles::transport(st);
    super::ledger::end_frame(st);
}
