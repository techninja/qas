/**
 * Read-only views of the Sim_Worker bridge for the HUD, plots and renderer
 * (split from wasmBridge.js).
 * @module sim/wasmBridgeStatus
 */

import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { OBS } from '#sim/wasmBridgeViews.js';

/** The Sim_Worker client, or null before `initWasm`. */
export const simClient = () => bridge.client;
/**
 * Cached Observables of the newest snapshot (Req 11.5), or null before the
 * first one: length `OBS_LEN`, indexed by `OBS` (External_Work at `OBS.EXT_WORK`).
 */
export const wasmObs = () => (bridge.ready ? bridge.obs : null);
/** External_Work (kJ/mol) of the newest snapshot (canvas-first-ui Req 10.2), or null before one. */
export const wasmExtWork = () => wasmObs()?.[OBS.EXT_WORK] ?? null;
/** Transition_Pair view (ids, not slots) and count of the newest snapshot (Req 9.5). */
export const wasmTransitions = () =>
  bridge.ready ? { view: bridge.trans.view, count: bridge.trans.count } : null;
export const wasmReady = () => bridge.ready;

/** Count one rendered frame; updates SimState.renderFps about twice a second. */
export function noteRenderFrame(t = performance.now()) {
  const r = bridge.rates;
  if (!r.t0) r.t0 = t;
  r.frames++;
  if (t - r.t0 >= 500) {
    r.renderFps = (r.frames * 1000) / (t - r.t0);
    r.frames = 0;
    r.t0 = t;
    SimState.renderFps = r.renderFps;
  }
}

/**
 * Sim/render status for the HUD and controls.
 * @returns {{ ready: boolean, config: string, configs: string[], stepsPerSec: number, renderFps: number, frame: number, speed: number, paused: boolean, products: Record<string, number> }}
 */
export function wasmStatus() {
  const c = bridge.client;
  const s = c?.stats();
  return {
    ready: bridge.ready,
    config: c?.config() ?? '',
    configs: c?.configs() ?? [],
    stepsPerSec: SimState.simStepsPerSec ?? 0,
    renderFps: bridge.rates.renderFps,
    frame: SimState.simFrame ?? 0,
    speed: s?.status?.speed ?? 1,
    paused: Boolean(SimState.paused),
    products: s?.products ?? {},
  };
}

// ─── Transition_Pairs for the renderer (Req 16.1) ──────────────────────────────

/**
 * Transition_Pair view (atom ids), pair count, and active-preset thresholds,
 * or null before init.
 * @returns {{view: Float64Array, count: number, off: number, on: number} | null}
 */
export function wasmTransitionFrame() {
  const t = bridge.trans;
  return bridge.ready ? { view: t.view, count: t.count, off: t.off, on: t.on } : null;
}

/** Snapshots carry atom ids, so a Transition_Pair "slot" is already the id. */
export const wasmSlotToId = (slot) => slot;
