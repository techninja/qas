/**
 * Adaptive_Grid geometry (canvas-first-ui task 28.2, Req 35.1–35.3, 35.6;
 * design §28), pure: the 1-2-5 Grid_Level for a zoom with a cross-fade to
 * the next level, and the world-anchored grid lines of a view.
 *
 * The lines sit at whole multiples of the level in world pm and are placed
 * on screen by `view.project` alone, at the Focal_Slab depth in the 3D view,
 * so the grid moves exactly with Camera pan and zoom and follows any change
 * of the projection centre. Every fifth line is a major line.
 *
 * Level rule: the fine level is the smallest 1-2-5 step whose on-screen
 * spacing is at least the Readable_Band minimum (40 px), so its spacing is
 * 40–100 px. Zooming out, the coarser level fades in (weight `t`, a
 * smoothstep in log spacing) while the fine spacing falls through
 * [40·f, 40] px, f = min(2, 120 / (r·40)) for the step ratio r (1.5 for
 * ×2 steps, 1.2 for ×2.5): both levels are inside the band throughout the
 * fade, and t reaches 1 just as the fine level would leave the band, where
 * the next pair starts at t = 0. No level pops in or out.
 * @module sim/renderGrid
 */

/** The Readable_Band: on-screen minor-line spacing, CSS px (the canvas is sized in CSS px). */
export const READABLE_BAND = Object.freeze({ min: 40, max: 120 });
/** Ladder indices drawn: step(0) = 1 pm to step(15) = 100 000 pm (100 nm). */
export const LADDER = Object.freeze({ min: 0, max: 15 });
/** Every fifth line of a level is a major line. */
export const MAJOR_EVERY = 5;
/** Lines per axis above which a level is skipped (a degenerate zoom draws no grid). */
export const MAX_LINES = 400;
/** World length, pm, over which the projected px per pm is measured. */
const PROBE = 1000;

/**
 * The 1-2-5 ladder: `step(n) = [1, 2, 5][n mod 3] · 10^⌊n/3⌋` pm.
 * @param {number} n  integer
 */
export const gridStep = (n) => [1, 2, 5][((n % 3) + 3) % 3] * 10 ** Math.floor(n / 3);

/** Index of the smallest ladder step ≥ `x` pm (x > 0, finite). @param {number} x */
export function stepIndexAtLeast(x) {
  let n = 3 * Math.floor(Math.log10(x));
  while (gridStep(n) < x) n++;
  while (gridStep(n - 1) >= x) n--;
  return n;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * @typedef {object} GridLevels
 * @property {number} fine  the finer step, pm, drawn with weight 1 − t
 * @property {number} coarse  the next step, pm, drawn with weight t (= fine when clamped)
 * @property {number} t  cross-fade weight in [0, 1]
 * @property {number} level  the chosen (dominant) step, pm: fine while t < 0.5, else coarse
 */
/**
 * The Grid_Levels for `worldPerPx` (pm per on-screen px). At a zoom beyond
 * the ladder the level clamps to its end with t = 0; a non-finite or
 * non-positive `worldPerPx` gives null (no grid this frame).
 * @param {number} worldPerPx
 * @param {{ min: number, max: number }} [band]
 * @returns {GridLevels | null}
 */
export function gridLevels(worldPerPx, band = READABLE_BAND) {
  if (!(worldPerPx > 0) || !Number.isFinite(worldPerPx)) return null;
  const n = clamp(stepIndexAtLeast(band.min * worldPerPx), LADDER.min, LADDER.max);
  const fine = gridStep(n);
  const coarse = gridStep(Math.min(n + 1, LADDER.max));
  const px = fine / worldPerPx;
  const f = Math.min(2, band.max / ((coarse / fine) * band.min));
  const u = coarse > fine && f > 1 ? clamp(Math.log((band.min * f) / px) / Math.log(f), 0, 1) : 0;
  const t = u * u * (3 - 2 * u);
  return { fine, coarse, t, level: t < 0.5 ? fine : coarse };
}

/**
 * The grid plane depth, pm: the Focal_Slab depth in the 3D view, else the focal plane.
 * @param {{ slab?: { active: boolean, depth: number }, focus?: number[] }} view
 */
export const gridDepth = (view) => (view.slab?.active ? view.slab.depth : (view.focus?.[2] ?? 0));

/**
 * World pm per on-screen px in the depth plane `z`, measured through `view.project`.
 * @param {{ project: (x: number, y: number, z?: number) => number[] }} view
 * @param {number} z
 */
export const worldPerPxAt = (view, z) =>
  PROBE / Math.abs(view.project(PROBE, 0, z)[0] - view.project(0, 0, z)[0]);

/** @typedef {{ pm: number, at: number, major: boolean }} GridLine */

/** Lines at multiples of `step` between world `a` and `b`, placed by `toScreen`. */
function axisLines(a, b, step, toScreen, maxLines) {
  const lo = Math.ceil(Math.min(a, b) / step),
    hi = Math.floor(Math.max(a, b) / step);
  /** @type {GridLine[]} */
  const out = [];
  if (!(hi - lo < maxLines)) return out; // also NaN: nothing to draw
  for (let i = lo; i <= hi; i++) {
    const pm = i * step;
    out.push({ pm, at: toScreen(pm), major: i % MAJOR_EVERY === 0 });
  }
  return out;
}

/**
 * The world-anchored lines of one Grid_Level over a `w` × `h` canvas:
 * vertical lines `v` (screen x) and horizontal lines `h` (screen y), each
 * at a whole multiple `pm` of `step`, placed through `view.project` in the
 * depth plane `z` (the Focal_Slab depth in 3D).
 * @param {{ project: (x: number, y: number, z?: number) => number[], slab?: any, focus?: number[] }} view
 * @param {number} step  pm
 * @param {{ w: number, h: number, z?: number, maxLines?: number }} rect
 * @returns {{ v: GridLine[], h: GridLine[] }}
 */
export function gridLines(view, step, { w, h, z = gridDepth(view), maxLines = MAX_LINES }) {
  const o = view.project(0, 0, z);
  const kx = (view.project(PROBE, 0, z)[0] - o[0]) / PROBE;
  const ky = (view.project(0, PROBE, z)[1] - o[1]) / PROBE;
  return {
    v: axisLines(-o[0] / kx, (w - o[0]) / kx, step, (pm) => view.project(pm, 0, z)[0], maxLines),
    h: axisLines(-o[1] / ky, (h - o[1]) / ky, step, (pm) => view.project(0, pm, z)[1], maxLines),
  };
}
