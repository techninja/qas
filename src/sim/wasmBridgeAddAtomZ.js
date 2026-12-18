/**
 * Z_Placement from the page (subatomic-expansion task 13.3, Req 41.5; design
 * Component 23): one atom by proton count through the Sim_Worker's
 * `addAtomZ` Command (`simCoreAddAtomZ.js`), which the worker applies at its
 * next frame boundary and logs frame-stamped in the Commands_File spelling.
 * Re-exported by `wasmBridgeCommands.js`. The canvas-first-ui Element_Palette
 * places every element outside the 16 page elements this way (its task 41,
 * this spec's OD22); the 16 keep `wasmAddAtom`.
 * @module sim/wasmBridgeAddAtomZ
 */

import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { autoForPlacement } from '#sim/decaySpeedState.js';

/**
 * Place atom `id` by proton count. `cmd` is `{ id, x, y, z, vx, vy, vz,
 * protons, neutrons, charge, tEff }`: `neutrons` −1 or absent for the
 * natural nuclide of Z, `charge` the net integer charge (0 when absent),
 * `tEff` the bath temperature when absent. A page atom with this id is kept
 * until a Snapshot has applied the Command, as for `wasmAddAtom`. In Auto
 * decay speed a Decaying_Nuclide's Auto_Clock is posted first
 * (`autoForPlacement`, subatomic task 15.1, Req 49.1). Resolves
 * the worker's `{ slot, code }`: code 0 placed, else the refusal
 * (`Z_PLACEMENT_RESULTS[code]`) with no atom; null without a worker.
 * @param {{ id: number, x: number, y: number, z?: number, vx?: number, vy?: number, vz?: number,
 *   protons: number, neutrons?: number, charge?: number, tEff?: number }} cmd
 * @returns {Promise<{ slot: number, code: number } | null>}
 */
export function wasmAddAtomZ(cmd) {
  if (!bridge.client) return Promise.resolve(null);
  void autoForPlacement(cmd.protons, cmd.neutrons ?? -1);
  const { reply, seq } = bridge.client.addAtomZ({ tEff: SimState.bathTemp, ...cmd });
  bridge.pendingAdd.set(cmd.id, seq);
  return reply;
}
