/**
 * The Camera's soft limits (canvas-first-ui task 28.4; Req 36.5, 36.6,
 * 36.15; design §29), pure: the zoom-out rubber-band about zoom 1 (the
 * Zoom_Fit, since `SimState.pxPerPm` is the fit scale) and the soft pan
 * limit, each with a resist map for a running gesture, its exact inverse (so
 * a gesture re-based mid-stretch does not jump), and a settle for release.
 *
 * Resistance: past a bound the excess x maps to the rational curve
 *   band(x, d) = d · c · x / (c · x + d)
 * which starts at slope c = 0.55 (motion at once damped to about half, the
 * iOS scroll-view constant) and never reaches the span d, so there is no
 * hard wall. The zoom is banded in log units with d = ln 2 (the shown zoom
 * stays above half the fit; `ZOOM_MIN` stays the hard floor of the free
 * zoom), the pan in pm with d = a quarter of the Fit_Rect on that axis.
 * @module pages/sandbox/sandboxFieldCameraLimit
 */
import { camDistOf, perspScale } from '#sim/renderTransform.js';
import { ZOOM_MAX, ZOOM_MIN } from '#pages/sandbox/sandboxFieldCameraMath.js';

/** @typedef {{ zoom: number, panX: number, panY: number }} Camera */
/** @typedef {{ lo: number, hi: number, span: number }} Axis pan bound (pm) and resist span (pm) */
/** @typedef {{ x: Axis, y: Axis }} PanBounds */

/** Slope of the rubber-band at the bound. */
export const RESIST_C = 0.55;
/** The zoom rubber-band span, ln units: the shown zoom stays above e^−span = 1/2. */
export const ZOOM_SPAN = Math.LN2;
/** The pan rubber-band span as a fraction of the Fit_Rect's size on that axis. */
export const PAN_SPAN_FRAC = 0.25;

/** Rubber-band of an excess `x` ≥ 0 with span `d`; 0 for no excess or no span. */
export const band = (x, d) => (x > 0 && d > 0 ? (d * RESIST_C * x) / (RESIST_C * x + d) : 0);

/** Inverse of `band` for r in [0, d): the excess that shows as `r` (r ≥ d reads just under d). */
export function unband(r, d) {
  if (!(r > 0 && d > 0)) return 0;
  const q = Math.min(r, d * (1 - 1e-6));
  return (q * d) / (RESIST_C * (d - q));
}

/** The shown zoom of a free zoom `z`: banded below 1 (in log units), unchanged at or above. */
export function resistZoom(z) {
  if (!(z < 1)) return z;
  return Math.exp(-band(-Math.log(Math.max(z, ZOOM_MIN)), ZOOM_SPAN));
}

/** The free zoom behind a shown zoom `z` (the inverse of `resistZoom`), at least ZOOM_MIN. */
export function unresistZoom(z) {
  if (!(z < 1)) return z;
  return Math.max(ZOOM_MIN, Math.exp(-unband(-Math.log(Math.max(z, ZOOM_MIN)), ZOOM_SPAN)));
}

/** The zoom a release settles to: at least 1 (the Zoom_Fit), at most ZOOM_MAX; NaN is 1. */
export const settleZoom = (z) => (z > 1 ? Math.min(z, ZOOM_MAX) : 1);

/**
 * The soft pan limit for a box and a Fit_Rect at drawn scale `scale` (px per
 * pm at the focal plane, `pxPerPm · zoom`). Measured on the footprint: the
 * box grown by `marginFrac` on every side, at its near face's perspective
 * scale in the 3D view (the largest of the eight projected corners). Per
 * axis, where the footprint is wider than the Fit_Rect the pan may move it
 * until a footprint edge meets the Fit_Rect edge, so the Fit_Rect stays
 * inside the box plus margin; where it is narrower the pan centres the box.
 * Pan is the `viewTransform` pan, from `focus` (the box centre by default).
 * @param {number[]} box  [W, H, D] pm @param {number} marginFrac
 * @param {{ w: number, h: number }} rect @param {number} scale @param {boolean} persp
 * @param {number[]} [focus]  [x, y, z] pm
 * @returns {PanBounds}
 */
export function panBounds(box, marginFrac, rect, scale, persp, focus) {
  const [W, H, D = 0] = box;
  const [fx, fy, fz] = focus ?? [W / 2, H / 2, 0];
  const dist = camDistOf(box);
  const s = persp && D > 0 && dist > 0 ? perspScale(D / 2, fz ?? 0, dist) : 1;
  const k = scale * s;
  const grow = 1 + 2 * Math.max(0, marginFrac || 0);
  /** @returns {Axis} */
  const axis = (L, R, f) => {
    const c0 = L / 2 - f;
    if (!(k > 0 && Number.isFinite(k))) return { lo: c0, hi: c0, span: 0 };
    const px = (L * grow * k - R) / 2; // the footprint's overhang past each rect edge
    // Rounding at the Zoom_Fit (footprint = rect) leaves no room, not a sub-pixel one.
    const slack = px > 1e-9 * R ? px / k : 0;
    return { lo: c0 - slack, hi: c0 + slack, span: (PAN_SPAN_FRAC * R) / k };
  };
  return { x: axis(W, rect.w, fx), y: axis(H, rect.h, fy) };
}

/** `p` clamped into an axis bound. @param {number} p @param {Axis} a */
const clampAxis = (p, a) => (p > a.hi ? a.hi : p < a.lo ? a.lo : p);
/** @param {number} p @param {Axis} a */
const resistAxis = (p, a) =>
  p > a.hi ? a.hi + band(p - a.hi, a.span) : p < a.lo ? a.lo - band(a.lo - p, a.span) : p;
/** @param {number} p @param {Axis} a */
const unresistAxis = (p, a) =>
  p > a.hi ? a.hi + unband(p - a.hi, a.span) : p < a.lo ? a.lo - unband(a.lo - p, a.span) : p;

/** `cam` with its pan clamped to the bounds `b`. @param {Camera} cam @param {PanBounds} b */
export const clampPan = (cam, b) => ({
  ...cam,
  panX: clampAxis(cam.panX, b.x),
  panY: clampAxis(cam.panY, b.y),
});

/** `cam` with a free pan shown past the bounds `b` by the rubber-band. @param {Camera} cam @param {PanBounds} b */
export const resistPan = (cam, b) => ({
  ...cam,
  panX: resistAxis(cam.panX, b.x),
  panY: resistAxis(cam.panY, b.y),
});

/** `cam` with a shown pan mapped back to its free pan (the inverse of `resistPan`). */
export const unresistPan = (cam, b) => ({
  ...cam,
  panX: unresistAxis(cam.panX, b.x),
  panY: unresistAxis(cam.panY, b.y),
});

/** The pan a release settles to: clamped into the bounds. */
export const settlePan = clampPan;
