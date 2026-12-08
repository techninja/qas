/**
 * Camera math (split from sandboxFieldCamera.js; canvas-first-ui tasks 8.7,
 * 14.2; Req 9.1, 9.2, 22.1), pure: the Camera of view settings, pan, zoom
 * about a screen point, wheel zoom, and the two-finger pinch.
 * Model, `buildView` (renderView.js) at the plane a gesture holds, canvas px:
 *   screen = centre + (world − (defaultFocus + pan)) · ppm · zoom
 * with `centre` the projection centre (the Fit_Rect centre, task 28.4) and
 * `ppm` the Frame's px per pm at that plane (the Zoom_Fit scale,
 * times the perspective scale of the Focal_Slab plane in the 3D view; see
 * `cameraFrame`). Pan is in pm, so a zoom never shifts the world.
 * @module pages/sandbox/sandboxFieldCameraMath
 */
import { wheelPx } from '#sim/focalDepth.js';

/** @typedef {{ zoom: number, panX: number, panY: number }} Camera */
/** @typedef {{ cx: number, cy: number, ppm: number }} Frame projection centre (px), px/pm at the held plane */

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 8;
/** Wheel zoom per px of scroll: a 100 px step scales by e^−0.15 ≈ 0.86. */
export const WHEEL_RATE = 0.0015;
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
  return Math.exp(-wheelPx(deltaY, deltaMode) * WHEEL_RATE);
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
