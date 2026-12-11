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

/** Whether the page shows the Subatomic_Layer on: the newest Snapshot's state, or a pending switch. */
export function subatomicOn() {
  if (pending && (SimState.cmdSeq ?? 0) < pending.seq) return pending.on;
  pending = null;
  return SimState.subatomic === true;
}
