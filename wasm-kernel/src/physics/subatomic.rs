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
/// (`composition_api::drain`, task 1.9), then — from later tasks —
/// `decay::step`, `particles::transport` and `interact`, `excitation::step`,
/// `xray::step`, then the energy ledger's row (`ledger::end_frame`, task
/// 3.1). With no op queued the drain only clears the frame's
/// Composition_Event count, and the ledger only reads the atoms, so a run
/// with the flag on and no op equals the same run with it off.
#[inline]
pub fn subatomic_frame(st: &mut State) {
    super::composition_api::drain(st);
    super::ledger::end_frame(st);
}
