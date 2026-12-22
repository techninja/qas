/**
 * Pointer motion for damped grabs, the Force_Hand (canvas-first-ui task
 * 19.17; Req 27.2–27.4, 27.7, 11.2; design §18): the damping coefficient of
 * a grab, from the trapped mass, and the pointer-velocity target of each
 * move, so the kernel damps the atom (or the molecule's centre of mass)
 * toward the pointer's velocity as well as its position.
 *
 * - c = 2ζ·√(k·M) (ζ = 1: critical) for the trapped mass M, each atom
 *   counted as max(m, 1) u, the integrator's mass.
 * - The target velocity is the displacement across the last
 *   VELOCITY_WINDOW_MS of pointer samples (world pm, through the drawn
 *   view's transform) over its duration (at least MIN_WINDOW_MS), mapped
 *   wall → simulated time by the Finger_Speed_Map at `SimState.timeScale`
 *   and clamped to the Speed_Cap (`SimState.launchMaxSpeedPmFs`).
 * - A held pointer that stops sends no more moves, so SETTLE_MS after its
 *   last move the target velocity is sent as zero; a stale velocity would
 *   otherwise push the atom past a still pointer by c·v/k.
 * @module sim/trapToolHand
 */
import SimState from '#store/SimState.js';
import { wasmSetTrap } from '#sim/wasmBridge.js';
import { fingerSpeedToPmFs } from '#pages/sandbox/sandboxFieldUnits.js';

/** Pointer samples older than this (ms, from the newest) leave the velocity window. */
export const VELOCITY_WINDOW_MS = 50;
/** Shortest window duration (ms, one display frame), so coalesced samples do not spike. */
export const MIN_WINDOW_MS = 16;
/** A held pointer with no move for this long (ms) gets a zero target velocity. */
export const SETTLE_MS = 40;

/** @typedef {{ trapId: number, target: number | number[], k: number, cap: number, c?: number }} HeldTrap */
/** @typedef {{ t: number, x: number, y: number }} Sample  wall ms, world pm */
/** @typedef {{ set(fn: () => void, ms: number): unknown, clear(h: unknown): void }} Timer */
/** @typedef {{ timeScale?: number, cap?: number }} SpeedOpts */
/** @typedef {{ c: number, vx: number, vy: number }} Damp */
/**
 * @typedef {object} HandDeps
 * @property {() => number} [now]  wall clock, ms (default `performance.now`)
 * @property {Timer} [timer]  default setTimeout/clearTimeout
 * @property {() => SpeedOpts} [speed]  default SimState's timeScale and Speed_Cap
 * @property {(target: number | number[]) => number} [massOf]  default `trapMassU`
 */

/** Damping coefficient 2ζ·√(k·M), u/fs (kJ/mol·fs/pm²). @param {number} k @param {number} zeta @param {number} massU */
export const dampingFor = (k, zeta, massU) => 2 * zeta * Math.sqrt(k * Math.max(massU, 1));

/**
 * Integrator mass (u) of a trap target: Σ max(m, 1) over the atom ids in
 * `atoms` (SimState's snapshot mirror); an id not found counts 1 u.
 * @param {number | number[]} target @param {{ id: number, mass?: number }[]} [atoms]
 */
export function trapMassU(target, atoms = SimState.atoms ?? []) {
  const ids = Array.isArray(target) ? target : [target];
  const byId = new Map(atoms.map((a) => [a.id, a.mass]));
  return ids.reduce((m, id) => m + Math.max(Number(byId.get(id)) || 1, 1), 0);
}

/**
 * Target velocity (pm/fs) from the window `samples`, oldest first.
 * @param {Sample[]} samples @param {SpeedOpts} [opts]
 * @returns {{ vx: number, vy: number }}
 */
export function pointerVelocity(samples, opts = {}) {
  const [a, b] = [samples[0], samples[samples.length - 1]];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const dist = Math.hypot(dx, dy);
  const speed = fingerSpeedToPmFs(dist / (Math.max(b.t - a.t, MIN_WINDOW_MS) / 1000), 1, opts);
  return speed > 0 ? { vx: (dx / dist) * speed, vy: (dy / dist) * speed } : { vx: 0, vy: 0 };
}

/**
 * Send held Trap `h` with its target at `at`; a damped one (with `c`) also
 * sends c and the target velocity `v` (zero when null).
 * @param {HeldTrap} h @param {{ x: number, y: number }} at @param {{ vx: number, vy: number } | null} [v]
 */
export const sendTrap = (h, at, v) =>
  h.c === undefined
    ? wasmSetTrap(h.trapId, h.target, h.k, h.cap, at?.x, at?.y)
    : wasmSetTrap(h.trapId, h.target, h.k, h.cap, at?.x, at?.y, h.c, v?.vx ?? 0, v?.vy ?? 0);

const realTimer = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h) };
const simSpeed = () => ({ timeScale: SimState.timeScale, cap: SimState.launchMaxSpeedPmFs });

/** Per-pointer motion of damped grabs. @param {HandDeps} [deps] */
export function createHandMotion(deps = {}) {
  const { now = () => performance.now(), timer = realTimer, speed = simSpeed } = deps;
  const { massOf = (t) => trapMassU(t) } = deps;
  /** @type {Map<unknown, { samples: Sample[], settle: unknown }>} */
  const tracks = new Map();

  /** Forget `pid`'s samples and its pending settle. @param {unknown} pid */
  function drop(pid) {
    const tr = tracks.get(pid);
    if (tr?.settle !== null && tr?.settle !== undefined) timer.clear(tr.settle);
    tracks.delete(pid);
  }

  return {
    drop,
    /**
     * Start tracking `pid` at `at`: the damping of a grab of `target` by a
     * Tool with a damping ratio `zeta`, at rest; null for an undamped Tool.
     * @param {unknown} pid @param {{ k: number, zeta?: number }} tool
     * @param {number | number[]} target @param {{ x: number, y: number }} at
     * @returns {Damp | null}
     */
    grab(pid, tool, target, at) {
      drop(pid);
      if (!tool.zeta) return null;
      tracks.set(pid, { samples: [{ t: now(), x: at?.x, y: at?.y }], settle: null });
      return { c: dampingFor(tool.k, tool.zeta, massOf(target)), vx: 0, vy: 0 };
    },
    /**
     * The target velocity of `pid` moving to `at`, and (re)arm its settle:
     * `onSettle()` runs SETTLE_MS after the last move. Null when not tracked.
     * @param {unknown} pid @param {{ x: number, y: number }} at @param {() => void} onSettle
     */
    move(pid, at, onSettle) {
      const tr = tracks.get(pid);
      if (!tr) return null;
      const t = now();
      tr.samples.push({ t, x: at?.x, y: at?.y });
      while (tr.samples.length > 2 && t - tr.samples[0].t > VELOCITY_WINDOW_MS) tr.samples.shift();
      if (tr.settle !== null && tr.settle !== undefined) timer.clear(tr.settle);
      tr.settle = timer.set(() => {
        tr.settle = null;
        tr.samples = tr.samples.slice(-1);
        onSettle();
      }, SETTLE_MS);
      return pointerVelocity(tr.samples, speed());
    },
  };
}
