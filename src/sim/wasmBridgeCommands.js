/**
 * Fire-and-forget commands from the page to the Sim_Worker (split from
 * wasmBridge.js). Each is applied by the worker at a frame boundary.
 * @module sim/wasmBridgeCommands
 */

import SimState from '#store/SimState.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { angleTriplets } from '#sim/wasmBridgeAngles.js';
import { bridge, syncPaused } from '#sim/wasmBridgeState.js';

export const elIndex = (sym) => EL_SYMBOLS.indexOf(sym);

/** Register a page-created atom with the worker. Returns -1 (slots are worker-side). */
export function wasmAddAtom(atom) {
  if (!bridge.client) return -1;
  const ei = elIndex(atom.symbol);
  if (ei < 0) return -1;
  const seq = bridge.client.send('addAtom', {
    id: atom.id,
    x: atom.x,
    y: atom.y,
    z: atom.z ?? 0,
    vx: atom.vx ?? 0,
    vy: atom.vy ?? 0,
    vz: atom.vz ?? 0,
    mass: atom.mass,
    charge: atom.charge ?? 0,
    el: ei,
    tEff: SimState.bathTemp,
  });
  bridge.pendingAdd.set(atom.id, seq);
  return -1;
}

/** Unregister an atom by id. */
export function wasmRemoveAtom(atomId) {
  if (!bridge.client) return;
  bridge.pendingRemove.set(atomId, bridge.client.send('removeAtom', { id: atomId }));
  bridge.pendingAdd.delete(atomId);
}

// The position-pin drag (a page `drag` command → `wasm_set_drag`) is retired
// from the UI (canvas-first-ui Req 6.8): atoms move only through Trap and
// Impulse Commands. The worker command and the kernel export stay for replay.

/**
 * Velocity impulse (pm/fs) on an atom by id, or the same impulse on every
 * atom of `ids` (a molecule) in one `impulse` command, so the worker applies
 * all of them at one frame boundary.
 * @param {number | number[]} target  atom id, or atom ids
 */
export function wasmAddImpulse(target, dvx, dvy) {
  const who = Array.isArray(target) ? { ids: target.slice() } : { id: target };
  bridge.client?.send('impulse', { ...who, dvx, dvy });
}

/** Kernel Traps by atom id (`wasmBridgeTrap.js`, Req 12.3, 12.4). */
export { MAX_TRAPS, wasmSetTrap, wasmClearTrap } from '#sim/wasmBridgeTrap.js';
/** Z_Placement: an atom by proton count (`wasmBridgeAddAtomZ.js`, subatomic task 13.3). */
export { wasmAddAtomZ } from '#sim/wasmBridgeAddAtomZ.js';

/**
 * One Composition_API op (`+e -e +p -p +n -n`) on atom `id`, queued by the
 * worker for its next frame boundary (subatomic Req 5.4). Resolves `'ok'`
 * or the reason (`layerOff`, `unbound`, …), with `why` `{ result, hint }`
 * (task 11.4); null without a worker.
 * @returns {Promise<any>}
 */
export function wasmTickle(id, op, why = false) {
  return bridge.client ? bridge.client.tickle(id, op, why) : Promise.resolve(null);
}

/** Bath temperature (K) and Morse scale. */
export function wasmSetBath(bathTemp, morseScale) {
  bridge.client?.send('bath', {
    t: bathTemp,
    morseScale: morseScale ?? SimState.morseScale ?? 1.0,
  });
}

/** Langevin γ (fs⁻¹). */
export function wasmSetGamma(gamma) {
  bridge.client?.send('gamma', { g: gamma });
}

/** Pause/resume the worker loop (mirrors SimState.paused). */
export function wasmSetPaused(paused) {
  SimState.paused = Boolean(paused);
  syncPaused();
}

/** Sim speed multiplier of 60 steps/s; Infinity = as fast as the kernel runs. */
export function wasmSetSpeed(mult) {
  bridge.client?.setSpeed(mult);
}

/** Temporary slow-motion factor (aim mode), 1 = off. */
export function wasmSetSlowmo(factor) {
  bridge.client?.send('slowmo', { factor });
}

/** Discharge spark at (cx, cy) pm. */
export function wasmSpark(cxPm, cyPm) {
  bridge.client?.send('spark', { cx: cxPm, cy: cyPm });
}

/**
 * Fire the loaded scene's own ignition in the worker (the CLI `--spark`
 * call), falling back to a discharge spark at the box centre when no
 * catalog scene is loaded.
 * @returns {Promise<'ignition'|'spark'|null>}
 */
export function wasmFireIgnition() {
  if (!bridge.client) return Promise.resolve(null);
  return bridge.client.request('spark', {
    cx: (SimState.domainW ?? 2000) * 0.5,
    cy: (SimState.domainH ?? 1200) * 0.5,
  });
}

/** Targeted energy injection. mode: 'discharge'|'photon'|'collision'; energyKj per bond/atom. */
export function wasmInjectEnergy(mode, elA, elB, energyKj) {
  const MODE = { discharge: 1, photon: 0, collision: 2 };
  const toIdx = (e) => (typeof e === 'number' ? e : e ? EL_SYMBOLS.indexOf(e) : 255);
  const a = toIdx(elA),
    b = toIdx(elB);
  bridge.client?.send('inject', {
    mode: MODE[mode] ?? 1,
    elA: a < 0 ? 255 : a,
    elB: b < 0 ? 255 : b,
    energy: energyKj ?? 0,
  });
}

/** Rebuild the kernel angle terms from the mirrored bond graph (ids; the worker maps slots). */
export function syncAngles() {
  if (!bridge.client) return;
  bridge.client.send('setAngles', {
    data: new Float64Array(angleTriplets(SimState.atoms, SimState.bonds)),
  });
}

/** Dump the reported bond list of the newest snapshot — Shift+B. */
export function debugDumpBonds() {
  console.group(`[wasmBonds] ${SimState.bonds.length} reported bonds`);
  for (const b of SimState.bonds) console.log(`  ${b.a}-${b.b}  De=${b.De} r0=${b.r0_pm}`);
  console.groupEnd();
}
