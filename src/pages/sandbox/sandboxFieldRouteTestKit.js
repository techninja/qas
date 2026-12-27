/**
 * Shared harness for the pointer-router node tests (`sandboxFieldRoute*.test.js`):
 * a router over stubbed picking, Camera, Slingshot, long-press timer, and
 * clock, with the real Trap tool over a stubbed bridge that records every Command.
 * Atom n is drawn at (100·n, 100); atoms 1–2 are one molecule, 3 is alone.
 * @module pages/sandbox/sandboxFieldRouteTestKit
 */
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { TOOLS, createTrapTool } from '#sim/trapTool.js';
import { emptySelection } from '#pages/sandbox/sandboxFieldSelect.js';
import * as route from '#pages/sandbox/sandboxFieldRoute.js';

export { route };
export const { k, cap } = TOOLS.tweezer;
export const at = (id, dx = 0, dy = 0) => ({ x: 100 * id + dx, y: 100 + dy });
export const EMPTY = { x: 50, y: 400 };
export const MOL = () => ({ moleculeIds: new Set([1, 2]), atomId: 1 });
export const ATOM = (atomId) => ({ moleculeIds: new Set(), atomId });
/** A single trap Command with the Tool `t` (toWorld doubles canvas px), and a clear. */
export const trap = (trapId, id, x, y, t = TOOLS.tweezer) => ({
  type: 'trap',
  trapId,
  id,
  k: t.k,
  cap: t.cap,
  x,
  y,
});
export const clear = (trapId) => ({ type: 'trap', trapId, id: -1 });
/**
 * The Force_Hand's clock, settle timer, speed, and masses: a still clock (every
 * move's window is MIN_WINDOW_MS long), no settle, 1×, every atom 1.008 u.
 */
export const HAND = {
  now: () => 0,
  timer: { set: () => null, clear: () => {} },
  speed: () => ({ timeScale: 1, cap: 62 }),
  massOf: (/** @type {number | number[]} */ t) => 1.008 * [t].flat().length,
};
const near = (p, n) => Math.hypot(p.x - 100 * n, p.y - 100) < 20;
const pickAt = (p) => [1, 2, 3].map((id) => ({ id })).find((a) => near(p, a.id)) ?? null;

/** ms past the Gesture_Window: a second finger after it on an atom is the deliberate split. */
export const PAST_WINDOW = route.GESTURE_WINDOW_MS + 1;

/**
 * A router over stubs; `hold()` fires the pending long-press timers, `tick(ms)`
 * advances the router's clock (it starts at 1000 ms and stands still).
 * @param {any} [sel] the starting Selection
 * @param {{ longPressAim?: boolean, tool?: string, place?: (p: any) => unknown,
 *   erase?: (id: number, t: number) => unknown,
 *   radiation?: (toolId: string, p: any) => boolean,
 *   track?: (p: any, atomId: number) => boolean }} [opts]
 *   a coarse Primary_Pointer (long press aims under a grab Tool) by default; `tool` the
 *   active Tool (default tweezer); `place` the Place_Tool's placer, `erase` the eraser,
 *   `radiation` the Radiation Tools' tap, `track` the track pick (none)
 */
export function harness(sel = emptySelection(), opts = {}) {
  const { longPressAim = true, tool, place, erase, radiation, track } = opts;
  const posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  const [calls, timers, state] = [[], new Map(), { sel, t: 1000 }];
  const plain = (x) => (x instanceof Set ? [...x] : x);
  const rec =
    (name) =>
    (...a) =>
      calls.push([name, ...a.map(plain)]);
  const stubs = (o, fns) => Object.fromEntries(fns.map((f) => [f, rec(`${o}.${f}`)]));
  const storage = { getItem: () => null, setItem: () => {} };
  const traps = createTrapTool({ storage, fallback: tool, hand: HAND });
  let next = 1;
  const router = route.createPointerRouter({
    pick: pickAt,
    toWorld: (p) => ({ x: 2 * p.x, y: 2 * p.y }),
    traps,
    camera: stubs('camera', ['begin', 'update', 'end']),
    aim: stubs('aim', ['begin', 'move', 'release', 'cancel']),
    selection: { get: () => state.sel, set: (s) => (state.sel = s) },
    moleculeOf: (id) => (id <= 2 ? [1, 2] : [id]),
    longPressAim,
    place,
    erase,
    radiation,
    track,
    now: () => state.t,
    timer: {
      set: (fn, ms) => (assert.equal(ms, route.LONG_PRESS_MS), timers.set(next, fn), next++),
      clear: (h) => timers.delete(h),
    },
  });
  /** Pointer `id` down at `p0`, then moved through `ps`. */
  const drag = (id, p0, ...ps) => (router.down(id, p0), ps.forEach((p) => router.move(id, p)));
  const hold = () => [...timers.keys()].forEach((h) => (timers.get(h)(), timers.delete(h)));
  const tick = (ms = PAST_WINDOW) => (state.t += ms);
  return { router, traps, posted, calls, state, hold, timers, drag, tick };
}

/** Clear the stubbed bridge (afterEach). */
export const detach = () => (bridge.client = null);
