/**
 * The Subatomic_Layer switch from the page (subatomic-expansion task 1.13):
 * one `subatomic` Command to the Sim_Worker, applied at its next frame
 * boundary like every Command, and the layer state the page shows. Snapshots
 * carry the state (`H.SUBATOMIC`, mirrored as `SimState.subatomic`); until
 * one has applied the Command (`SimState.cmdSeq` ≥ its seq) the page shows
 * the requested state, so the switch does not flick back for a frame.
 * Nothing here calls the kernel. `wasmTickle` is in `wasmBridgeCommands.js`.
 * @module sim/wasmBridgeComp
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';

/** @type {{ seq: number, on: boolean } | null} */
let pending = null;

/**
 * Turn the Subatomic_Layer on or off for the loaded scene, until the next
 * load or reset. Returns the Command's seq, or null without a worker.
 * @param {boolean} on
 * @returns {number | null}
 */
export function wasmSetSubatomic(on) {
  if (!bridge.client) return null;
  const seq = bridge.client.setSubatomic(on);
  pending = { seq, on: Boolean(on) };
  return seq;
}

/**
 * The Unbound_Breakup steps of atom `id` after the op a `why` tickle queued
 * at worker frame `frame` (task 3.19; `simCoreBreakup.js`): the `breakups`
 * read stamped `frame + 1`, so it resolves after the step that applies the
 * op. Resolves [] without a worker.
 * @param {number} id @param {number} frame
 * @returns {Promise<import('#sim/simCoreBreakup.js').BreakupStep[]>}
 */
export function wasmBreakups(id, frame) {
  if (!bridge.client) return Promise.resolve([]);
  return bridge.client.request('breakups', { id }, { atFrame: frame + 1 });
}
/** Whether the page shows the Subatomic_Layer on: the newest Snapshot's state, or a pending switch. */
export function subatomicOn() {
  if (pending && (SimState.cmdSeq ?? 0) < pending.seq) return pending.on;
  pending = null;
  return SimState.subatomic === true;
}
