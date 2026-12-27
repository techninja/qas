/**
 * The Zoom_Fit framing model (canvas-first-ui task 28.4; Req 36.8,
 * 36.10–36.14; design §29), pure. `SimState.pxPerPm` is the Zoom_Fit scale
 * itself, so zoom 1 is the Zoom_Fit in both views and on every canvas, and a
 * stored zoom means "times the fit".
 *
 * - The Fit_Rect is the canvas minus the left and right columns of the
 *   shown, docked Floating_Panels (`fitRect`); its centre is the projection
 *   centre (`renderTransform.js` `projectionCentre`).
 * - The Zoom_Fit (`fitScale`) is the px per pm at which the box grown by the
 *   Ghost_Margin on every side, projected, just fits the Fit_Rect: the `min`
 *   takes the limiting axis from both aspect ratios, and in the 3D view the
 *   near face (z = +D/2, drawn largest) is the footprint (`footprintScale`).
 * - `refitCamera` is the rule for a recomputed Zoom_Fit.
 * @module sim/renderFit
 */
import { camDistOf, perspScale } from '#sim/renderTransform.js';

/**
 * Ghost_Margin: the room kept outside the box on every side, as a fraction
 * of the box size, at the Zoom_Fit. The Periodic_Ghost fade (task 28.3) ends
 * at the same margin. At the fit the box spans 1 / 1.24 ≈ 81 % of the
 * limiting axis.
 */
export const GHOST_MARGIN_FRAC = 0.12;

/** Docked columns that would leave less than this fraction of the canvas width are ignored. */
export const FIT_MIN_FRAC = 0.4;

/** @typedef {{ x: number, y: number, w: number, h: number }} Rect canvas px */
/** @typedef {{ zoom: number, panX: number, panY: number }} Camera */

const finite = (...v) => v.every(Number.isFinite);

/**
 * The Fit_Rect of a canvas: the canvas rect minus the left and right
 * columns of the docked panels (`docked`: their canvas-px rects). A rect
 * whose centre is left of the canvas centre is a left column, else a right
 * one. With no docked panel, or when the columns would leave less than
 * FIT_MIN_FRAC of the width, the whole canvas.
 * @param {{ width: number, height: number }} canvas
 * @param {Iterable<Rect> | null} [docked]
 * @returns {Rect}
 */
export function fitRect(canvas, docked = []) {
  const W = canvas.width,
    H = canvas.height;
  let left = 0,
    right = W;
  for (const r of docked ?? []) {
    if (!r || !finite(r.x, r.y, r.w, r.h) || !(r.w > 0 && r.h > 0)) continue;
    if (r.x + r.w / 2 < W / 2) left = Math.max(left, Math.min(W, r.x + r.w));
    else right = Math.min(right, Math.max(0, r.x));
  }
  const w = right - left;
  return w >= FIT_MIN_FRAC * W && w > 0 ? { x: left, y: 0, w, h: H } : { x: 0, y: 0, w: W, h: H };
}

/**
 * The largest perspective scale over the box depth: the near face's,
 * `perspScale(D / 2, 0, camDistOf(box))`, in the 3D view (at most
 * 1.6 / 1.1 ≈ 1.45); 1 in the 2D view or for a flat box.
 * @param {number[]} box  [W, H, D] pm @param {boolean} persp
 */
export function footprintScale(box, persp) {
  const D = box[2] ?? 0;
  const dist = camDistOf(box);
  if (!persp || !(D > 0) || !(dist > 0) || !finite(D, dist)) return 1;
  return perspScale(D / 2, 0, dist);
}

/**
 * The Zoom_Fit: px per pm at which the box grown by `marginFrac` on every
 * side in x and y, projected, just fits `rect`:
 *
 *   min(rect.w / W, rect.h / H) / ((1 + 2·m) · footprintScale(box, persp))
 *
 * A degenerate box or rect (W or H not > 0, a non-finite size, a zero-size
 * rect) gives null, never 0, a negative value or Infinity.
 * @param {number[]} box  [W, H, D] pm @param {number} marginFrac
 * @param {Rect} rect @param {boolean} persp
 * @returns {number | null}
 */
export function fitScale(box, marginFrac, rect, persp) {
  const [W, H] = box;
  const D = finite(box[2]) ? Math.max(0, box[2]) : 0;
  const m = finite(marginFrac) ? Math.max(0, marginFrac) : 0;
  if (!finite(W, H, rect?.w, rect?.h) || !(W > 0 && H > 0 && rect.w > 0 && rect.h > 0)) return null;
  const s = Math.min(rect.w / W, rect.h / H) / ((1 + 2 * m) * footprintScale([W, H, D], persp));
  return Number.isFinite(s) && s > 0 ? s : null;
}

/** The fitted camera: the Zoom_Fit, the box centred in the Fit_Rect. */
export const FITTED = Object.freeze({ zoom: 1, panX: 0, panY: 0 });

/**
 * The Camera after the Zoom_Fit moved from `oldScale` to `newScale` px per
 * pm (Req 36.13, 36.14). At or beyond the old fit (zoom ≤ 1): the fitted
 * camera. Closer in: the same drawn scale, zoom · oldScale / newScale, and
 * the same pan in pm, so the world point at the Fit_Rect centre stays put;
 * the fitted camera instead when that scale is at or beyond the new fit.
 * An unchanged scale returns `cam` itself.
 * @param {Camera} cam @param {number} oldScale @param {number} newScale
 * @returns {Camera}
 */
export function refitCamera(cam, oldScale, newScale) {
  if (oldScale === newScale) return cam;
  if (!(cam.zoom > 1)) return { ...FITTED };
  const zoom = (cam.zoom * oldScale) / newScale;
  return zoom > 1 && Number.isFinite(zoom)
    ? { zoom, panX: cam.panX, panY: cam.panY }
    : { ...FITTED };
}
