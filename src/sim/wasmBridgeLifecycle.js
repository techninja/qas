/**
 * Kernel reset, field clear and rehydration commands (split from wasmBridge.js).
 * @module sim/wasmBridgeLifecycle
 */

import SimState from '#store/SimState.js';
import { buildElementTable } from '#sim/elementTable.js';
import { bridge, dropPending } from '#sim/wasmBridgeState.js';
import { syncAngles } from '#sim/wasmBridgeCommands.js';

/** Wipe the kernel state (new epoch). Called from resetField. */
export function wasmReset() {
  if (!bridge.client) return;
  bridge.client.send('init', { elementTable: buildElementTable() });
  dropPending({ obs: true });
}

/**
 * Clear the field (Clear button): the worker drops every atom and starts a
 * new epoch at frame 0 with the same box. Older snapshots are ignored, so
 * the mirror cannot bring the cleared atoms back.
 */
export function wasmClear() {
  if (!bridge.client) return;
  bridge.client.send('clear', {
    elementTable: buildElementTable(),
    pad: SimState.domainPad ?? 75,
  });
  dropPending({ obs: true });
  bridge.lastSeq = -1;
  SimState.simFrame = 0;
}

/** Atoms spawned before the worker was ready were queued as messages; seed their bonds. */
export function rehydrateWasm() {
  const client = bridge.client;
  if (!client) return;
  for (const bd of SimState.bonds) {
    client.send('seedBond', {
      a: bd.a,
      b: bd.b,
      De: bd.De ?? 400,
      r0: bd.r0_pm ?? 150,
      alpha: bd.alpha ?? 1.8,
    });
  }
  syncAngles();
  client.send('setBounds', {
    w: SimState.domainW ?? 2000,
    h: SimState.domainH ?? 1200,
    pad: SimState.domainPad ?? 75,
    d: SimState.domainDepth ?? 600,
    kIso: SimState.k_iso ?? 0,
  });
}
