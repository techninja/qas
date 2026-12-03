/**
 * Focal-depth gesture math of the 3D view (canvas-first-ui task 14.2, Req
 * 9.3, 20.4; design §10), pure: which wheel events move the Focal_Slab, how
 * far a wheel step, a drag or a key moves it, how a two-finger touch tells a
 * parallel vertical drag (the focal-depth gesture) from a pinch, the slab
 * thickness steps, and the focal-depth gauge's track mapping.
 *
 * Depth z is the box frame of renderSlab.js: z ∈ [−D/2, D/2], 0 the
 * midplane, +z toward the viewer (the perspective scale grows with z).
 * "Down" on every control is deeper, away from the viewer (−z): a wheel or
 * trackpad scroll down, a two-finger drag down, and down the gauge, whose
 * top is the front face. Every result is clamped to the box.
 * @module sim/focalDepth
 */
import { clampSlabDepth, clampSlabThickness } from '#sim/renderSlab.js';

/** Wheel scroll, px, that moves the focal plane through the whole box depth (20 steps of 100 px). */
export const DEPTH_WHEEL_SPAN_PX = 2000;
/** Finger travel, CSS px, before a two-finger touch is classified as a pinch or a depth drag. */
export const TWO_FINGER_DECIDE_PX = 10;
/**
 * Largest spread change of a depth drag, as a fraction of its vertical move:
 * fingers side by side drift a few px apart while swiping, a pinch changes
 * the spread by about as much as the fingers move.
 */
export const SPREAD_RATIO = 0.75;
/** How far, in TWO_FINGER_DECIDE_PX, one finger may lead before a still second finger is waited for no longer. */
export const LAG_WAIT = 3;
/** Slab thickness factor per gauge step. */
export const THICKNESS_STEP = 1.25;
/** Depth step of the gauge keys as a fraction of the box depth: arrows, then Page Up/Down. */
export const KEY_STEP = 0.05;
export const PAGE_STEP = 0.2;
/** px per wheel delta unit for deltaMode 0 (pixel), 1 (line) and 2 (page). */
const WHEEL_UNIT = [1, 16, 800];
const fin = (v) => (Number.isFinite(v) ? v : 0);

/** Scroll px of one wheel delta in `deltaMode` units, at most ±500 px per event. */
export function wheelPx(delta, deltaMode = 0) {
  const px = fin(delta) * (WHEEL_UNIT[deltaMode] ?? 1);
  return Math.max(-500, Math.min(500, px));
}

/**
 * Route of a wheel event: 'depth' moves the Focal_Slab (Shift or Alt held
 * while `depthOn`, the 3D view of a box with depth), 'zoom' zooms about the
 * cursor (every other wheel, in either view). Ctrl+wheel is a trackpad
 * pinch and Meta+wheel is left to the platform, so both stay zoom.
 * @param {{ shiftKey?: boolean, altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }} e
 * @param {boolean} depthOn
 * @returns {'depth' | 'zoom'}
 */
export const wheelRoute = (e, depthOn) =>
  depthOn && (e.shiftKey || e.altKey) && !e.ctrlKey && !e.metaKey ? 'depth' : 'zoom';

/**
 * Focal depth after a depth wheel event: a scroll down (positive delta) goes
 * deeper; DEPTH_WHEEL_SPAN_PX of scroll crosses the box. Shift+wheel arrives
 * as a horizontal delta in some browsers, so the larger axis is used.
 * @param {number} depth @param {{ deltaY?: number, deltaX?: number, deltaMode?: number }} e
 * @param {number} D  box depth, pm
 */
export function depthByWheel(depth, e, D) {
  const [dy, dx] = [fin(e.deltaY), fin(e.deltaX)];
  const px = wheelPx(Math.abs(dy) >= Math.abs(dx) ? dy : dx, e.deltaMode ?? 0);
  return clampSlabDepth(fin(depth) - (px * Math.max(0, D)) / DEPTH_WHEEL_SPAN_PX, D);
}

/**
 * Focal depth after a vertical drag of `dy` px (down positive) from the
 * depth `depth0` at its start: a drag of `spanPx` crosses the box.
 * @param {number} depth0 @param {number} dy @param {number} D @param {number} spanPx
 */
export function depthByDrag(depth0, dy, D, spanPx) {
  const k = spanPx > 0 && D > 0 ? D / spanPx : 0;
  return clampSlabDepth(fin(depth0) - fin(dy) * k, D);
}

/**
 * Focal depth after a gauge key, or null for a key the gauge does not use:
 * ArrowUp/ArrowDown step KEY_STEP·D toward the front/back, PageUp/PageDown
 * PAGE_STEP·D, Home the front face and End the back face.
 * @param {number} depth @param {string} key @param {number} D
 */
export function depthByKey(depth, key, D) {
  const step = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP, PageUp: PAGE_STEP, PageDown: -PAGE_STEP };
  if (key === 'Home' || key === 'End') return clampSlabDepth(key === 'Home' ? D / 2 : -D / 2, D);
  return key in step ? clampSlabDepth(fin(depth) + step[key] * D, D) : null;
}

/**
 * Classify a two-finger touch from its start (a0, b0) to now (a1, b1): null
 * until a finger has moved `decidePx`. Each finger reports its own
 * pointermove, so while the other finger has not moved yet (under 1 px) the
 * touch also waits, up to LAG_WAIT × `decidePx` (then it is a pinch about a
 * resting finger). Decided: 'depth' for a parallel vertical drag (both
 * fingers move the same way up or down, the midpoint moves at least twice as
 * far vertically as horizontally, and the spread changes by less than
 * SPREAD_RATIO of that vertical move), else 'pinch'.
 * @typedef {{ x: number, y: number }} Pt
 * @param {Pt} a0 @param {Pt} b0 @param {Pt} a1 @param {Pt} b1 @param {number} [decidePx]
 * @returns {'depth' | 'pinch' | null}
 */
export function twoFingerKind(a0, b0, a1, b1, decidePx = TWO_FINGER_DECIDE_PX) {
  const [dax, day, dbx, dby] = [a1.x - a0.x, a1.y - a0.y, b1.x - b0.x, b1.y - b0.y];
  const [ma, mb] = [Math.hypot(dax, day), Math.hypot(dbx, dby)];
  const lead = Math.max(ma, mb);
  if (!(lead >= decidePx) || (Math.min(ma, mb) < 1 && lead < LAG_WAIT * decidePx)) return null;
  const [tx, ty] = [(dax + dbx) / 2, (day + dby) / 2];
  const ds = Math.abs(Math.hypot(b1.x - a1.x, b1.y - a1.y) - Math.hypot(b0.x - a0.x, b0.y - a0.y));
  const vertical = day * dby > 0 && Math.abs(ty) >= 2 * Math.abs(tx);
  return vertical && ds < SPREAD_RATIO * Math.abs(ty) ? 'depth' : 'pinch';
}

/**
 * Slab thickness one gauge step thicker (`dir` > 0) or thinner (< 0), by
 * THICKNESS_STEP, clamped to [SLAB_MIN_PM, D].
 * @param {number} t @param {number} dir @param {number} D
 */
export const stepThickness = (t, dir, D) =>
  clampSlabThickness(clampSlabThickness(t, D) * THICKNESS_STEP ** Math.sign(fin(dir)), D);

/**
 * The gauge's slab band and focal line, as fractions of its track from the
 * top (the front face, z = D/2) to the bottom (the back face, z = −D/2).
 * @param {{ depth: number, half: number }} slab  `focalSlab(…)` of an active slab
 * @param {number} D
 * @returns {{ top: number, height: number, focus: number }}
 */
export function gaugeBand(slab, D) {
  if (!(D > 0)) return { top: 0, height: 1, focus: 0.5 };
  const u = (z) => Math.min(1, Math.max(0, 0.5 - z / D));
  const top = u(slab.depth + slab.half);
  return { top, height: u(slab.depth - slab.half) - top, focus: u(slab.depth) };
}

/** Focal depth at fraction `u` of the gauge track from the top, clamped to the box. */
export const depthAtGauge = (u, D) => clampSlabDepth((0.5 - fin(u)) * D, D);
