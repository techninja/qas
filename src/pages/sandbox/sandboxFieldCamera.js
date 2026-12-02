/**
 * Camera gestures on empty canvas space (canvas-first-ui task 8.7, Req 9.1,
 * 9.2, 9.5, 22.1): one-finger pan, two-finger pinch zoom and wheel zoom,
 * writing the view settings (`SimState.view.zoom`, `panX`, `panY`) only. This
 * module sends no Command and imports nothing that can (design Property 10).
 * Model, `buildView` (renderView.js) at the focal plane, in canvas px:
 *   screen = canvasCentre + (world − (defaultFocus + pan)) · SimState.pxPerPm · zoom
 * Pan is in pm, so a zoom never shifts the world. The pointer router (task
 * 8.6) calls `cameraBegin`/`cameraUpdate`/`cameraEnd` per pointer and `cameraWheel`.
 * @module pages/sandbox/sandboxFieldCamera
 */
import SimState from '#store/SimState.js';
import { viewSettings } from '#sim/renderView.js';

/** @typedef {{ zoom: number, panX: number, panY: number }} Camera */
/** @typedef {{ cx: number, cy: number, ppm: number }} Frame canvas centre (px), base px/pm */

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 8;
/** Wheel zoom per px of scroll: a 100 px step scales by e^−0.15 ≈ 0.86. */
export const WHEEL_RATE = 0.0015;
/** px per wheel delta unit for deltaMode 0 (pixel), 1 (line) and 2 (page). */
const WHEEL_UNIT = [1, 16, 800];
const fin = (v) => (Number.isFinite(v) ? v : 0);

/** Zoom clamped to [ZOOM_MIN, ZOOM_MAX]; NaN or a non-number is 1. */
export function clampZoom(z) {
  if (typeof z !== 'number' || Number.isNaN(z)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
}

/** Camera of view settings `vs` (absent fields: zoom 1, pan 0). @returns {Camera} */
export function cameraOf(vs) {
  return { zoom: clampZoom(vs?.zoom ?? 1), panX: fin(vs?.panX), panY: fin(vs?.panY) };
}

/** World point (pm, from the default focus) drawn at screen (gx, gy). @param {Frame} f */
export function worldAt(cam, gx, gy, f) {
  const k = f.ppm * cam.zoom;
  return [cam.panX + (gx - f.cx) / k, cam.panY + (gy - f.cy) / k];
}

/** Pan by a pointer delta (px): the world point under the finger moves with it. */
export function panBy(cam, dx, dy, ppm) {
  const k = ppm * cam.zoom;
  if (!(k > 0) || !Number.isFinite(dx) || !Number.isFinite(dy)) return { ...cam };
  return { zoom: cam.zoom, panX: cam.panX - dx / k, panY: cam.panY - dy / k };
}

/**
 * Zoom by `factor` about the screen point (gx, gy): the zoom is clamped and
 * the world point under (gx, gy) stays there (Req 22.1). A non-positive or
 * non-finite factor or focus leaves the camera unchanged.
 * @param {Camera} cam @param {number} factor @param {number} gx @param {number} gy @param {Frame} f
 */
export function zoomAbout(cam, factor, gx, gy, f) {
  const ok = factor > 0 && Number.isFinite(factor) && f.ppm > 0;
  if (!ok || !Number.isFinite(gx) || !Number.isFinite(gy)) return { ...cam };
  const zoom = clampZoom(cam.zoom * factor);
  const d = 1 / (f.ppm * cam.zoom) - 1 / (f.ppm * zoom);
  return { zoom, panX: cam.panX + (gx - f.cx) * d, panY: cam.panY + (gy - f.cy) * d };
}

/** Wheel zoom factor; scrolling down (deltaY > 0) zooms out, one event at most ±500 px. */
export function wheelFactor(deltaY, deltaMode = 0) {
  const px = fin(deltaY) * (WHEEL_UNIT[deltaMode] ?? 1);
  return Math.exp(-Math.max(-500, Math.min(500, px)) * WHEEL_RATE);
}

/** Wheel zoom about the cursor (gx, gy). */
export const wheelZoom = (cam, deltaY, deltaMode, gx, gy, f) =>
  zoomAbout(cam, wheelFactor(deltaY, deltaMode), gx, gy, f);

/**
 * Two-finger pinch from its start (camera cam0, midpoint g0, spread d0): zoom
 * by d1/d0 about g0, then pan by the midpoint's move g0 → g1, so the world
 * point under the start midpoint ends under the current one.
 */
export function pinchCamera(cam0, g0, d0, g1, d1, f) {
  const z = d0 >= 1 && d1 > 0 ? zoomAbout(cam0, d1 / d0, g0.x, g0.y, f) : { ...cam0 };
  return panBy(z, g1.x - g0.x, g1.y - g0.y, f.ppm);
}

// ── Gesture entry points for the pointer router (task 8.6) ─────────────────
/** Frame of a canvas ({ width, height }) at the current fit-to-scene scale. @returns {Frame} */
export const cameraFrame = (c) => ({ cx: c.width / 2, cy: c.height / 2, ppm: SimState.pxPerPm });

/** Empty-space pointers held by the camera: pointerId → latest {x, y}. */
const held = new Map();
/** The gesture, re-based whenever a pointer joins or leaves. @type {any} */
let gesture = null;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const spread = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
/** Write a Camera into the view settings; mode, locality and the rest are kept. */
const write = (cam) => Object.assign(viewSettings(), cam);

/**
 * Gesture kind for `n` held pointers. Extension point for task 14.2: in the 3D
 * view (`viewSettings().mode === 'persp'`) the focal-depth drag or pinch
 * returns 'depth' here, `rebase` and `cameraUpdate` gain a 'depth' branch that
 * moves `view.slabDepth`, and `cameraWheel` routes its scroll the same way.
 */
const gestureKind = (n) => (n >= 2 ? 'pinch' : n === 1 ? 'pan' : null);

/** Start the gesture over the held pointers from the current camera (no jump). */
function rebase() {
  const ids = [...held.keys()].slice(0, 2);
  const [a, b] = ids.map((id) => held.get(id));
  const kind = gestureKind(held.size);
  const cam0 = cameraOf(viewSettings());
  if (kind === 'pan') gesture = { kind, ids, cam0, p0: { ...a } };
  else if (kind === 'pinch') gesture = { kind, ids, cam0, g0: mid(a, b), d0: spread(a, b) };
  else gesture = null;
}

/** Begin: pointer `id` went down on empty space, a Camera gesture and never a Trap (Req 9.5). */
export function cameraBegin(id, p) {
  held.set(id, { x: p.x, y: p.y });
  rebase();
}

/** Update: pointer `id` moved; pans (Req 9.1) or pinch-zooms (Req 9.2). @returns {boolean} */
export function cameraUpdate(id, p, canvas) {
  if (!held.has(id)) return false;
  held.set(id, { x: p.x, y: p.y });
  if (!gesture?.ids.includes(id)) return false;
  const { kind, ids, cam0, p0 } = gesture;
  const f = cameraFrame(canvas);
  const [a, b] = ids.map((k) => held.get(k));
  if (kind === 'pan') write(panBy(cam0, a.x - p0.x, a.y - p0.y, f.ppm));
  else write(pinchCamera(cam0, gesture.g0, gesture.d0, mid(a, b), spread(a, b), f));
  return true;
}

/** End (pointerup or cancel): the remaining pointers carry on from where they are. */
export function cameraEnd(id) {
  if (held.delete(id)) rebase();
}

/** True while pointer `id` drives the camera. */
export const cameraHas = (id) => held.has(id);

/** Wheel zoom about the cursor `p`. @param {{deltaY: number, deltaMode?: number}} e */
export function cameraWheel(e, p, canvas) {
  const f = cameraFrame(canvas);
  write(wheelZoom(cameraOf(viewSettings()), e.deltaY, e.deltaMode ?? 0, p.x, p.y, f));
}
