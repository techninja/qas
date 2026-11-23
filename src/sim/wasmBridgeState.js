/**
 * Shared mutable state of the Sim_Worker bridge (split from wasmBridge.js).
 *
 * One object so the command, mirror and lifecycle modules all see the same
 * client, readiness flag, pending-command maps and caches.
 * @module sim/wasmBridgeState
 */

import SimState from '#store/SimState.js';
import { TRANS_STRIDE } from '#sim/simProtocol.js';
import { MAX_TRANSITIONS } from '#sim/wasmBridgeViews.js';

export const bridge = {
  /** @type {ReturnType<typeof import('#sim/simClient.js').createSimClient> | null} */
  client: null,
  ready: false,
  lastSeq: -1,
  lastEpoch: -1,
  sentPaused: false,
  /** @type {Float64Array | null} */
  obs: null,
  trans: {
    view: new Float64Array(MAX_TRANSITIONS * TRANS_STRIDE),
    count: 0,
    off: 0.25,
    on: 0.55,
  },
  /** Atoms created / removed on the page whose command the worker has not applied yet: id → cmd seq. */
  pendingAdd: new Map(),
  pendingRemove: new Map(),
  /** Bond objects by "a-b" key, reused across snapshots. */
  bondCache: new Map(),
  /** Render-side rates. */
  rates: { renderFps: 0, frames: 0, t0: 0 },
};

/** Forget pending commands and cached snapshot data (scene load, reset, clear). */
export function dropPending({ obs = false } = {}) {
  bridge.pendingAdd.clear();
  bridge.pendingRemove.clear();
  bridge.bondCache = new Map();
  if (obs) {
    bridge.obs = null;
    bridge.trans.count = 0;
  }
}

/** Send the pause state to the worker when it differs from SimState.paused. */
export function syncPaused() {
  if (!bridge.client || bridge.sentPaused === SimState.paused) return;
  bridge.sentPaused = SimState.paused;
  bridge.client.pause(bridge.sentPaused);
}
