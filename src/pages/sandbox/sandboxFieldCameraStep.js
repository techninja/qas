/**
 * Camera gesture steps (split from sandboxFieldCamera.js; canvas-first-ui
 * tasks 8.7, 14.2, 28.4; Req 9.1, 9.2, 22.1, 36.5, 36.6): the frame a
 * gesture holds, and the pan, pinch and wheel steps, each shown through the
 * rubber-band (`sandboxFieldCameraRubber.js` `shownStep`). A step returns
 * the shown Camera and writes nothing; no Command.
 *
 * A gesture `g` carries its start: the shown Camera `cam0`, the free Camera
 * behind it `free0`, and the pointers' start points (`p0` for a pan; `g0`,
 * the midpoint, and `d0`, the spread, for a pinch). Where nothing is
 * resisted (zoom at or above the Zoom_Fit, pan inside the limit) each step
 * is exactly the pre-rubber-band math of `sandboxFieldCameraMath.js`.
 * @module pages/sandbox/sandboxFieldCameraStep
 */
import SimState from '#store/SimState.js';
import { focalSlab, lastView, viewSettings } from '#sim/renderView.js';
import { perspScale, projectionCentre } from '#sim/renderTransform.js';
import { cameraOf, clampZoom, panBy, pinchCamera } from '#pages/sandbox/sandboxFieldCameraMath.js';
import { wheelFactor, zoomAbout } from '#pages/sandbox/sandboxFieldCameraMath.js';
import { freeOf, shownStep } from '#pages/sandbox/sandboxFieldCameraRubber.js';

/** @typedef {import('#pages/sandbox/sandboxFieldCameraMath.js').Frame} Frame */
/** @typedef {import('#pages/sandbox/sandboxFieldCameraMath.js').Camera} Camera */
/** @typedef {{ x: number, y: number }} Pt */

/** The Focal_Slab in effect: active in the 3D view of a box with depth. */
export const slabNow = () => focalSlab(viewSettings(), SimState.domainDepth || 0);

/**
 * Frame of a canvas ({ width, height }): its projection centre (the
 * Fit_Rect centre), and the px per pm of the plane a gesture holds: the
 * Zoom_Fit scale, times in the 3D view the perspective scale of the
 * Focal_Slab plane in the last drawn view (1 at the view focus depth, and in
 * 2D). @returns {Frame}
 */
export function cameraFrame(c) {
  const slab = slabNow();
  const xf = lastView()?.xf;
  const s = slab.active && xf?.persp ? perspScale(slab.depth, xf.focus[2], xf.camDist) : 1;
  const [cx, cy] = projectionCentre(c, SimState.fitRect);
  return { cx, cy, ppm: SimState.pxPerPm * s };
}

export const mid = (/** @type {Pt} */ a, /** @type {Pt} */ b) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
export const spread = (/** @type {Pt} */ a, /** @type {Pt} */ b) =>
  Math.hypot(b.x - a.x, b.y - a.y);

/** One-pointer pan to `a`: the world under the finger follows it, resisted past the pan limit. */
export function panStep(g, /** @type {Pt} */ a, /** @type {Frame} */ f, canvas) {
  const moveAt = () => panBy(g.cam0, a.x - g.p0.x, a.y - g.p0.y, f.ppm);
  return shownStep(g.cam0, g.free0, g.free0.zoom, moveAt, canvas);
}

/**
 * Two-pointer pinch to `a`, `b`: the free zoom by the spread ratio, shown
 * through the zoom rubber-band, about the start midpoint carried to the
 * current one, so the world under the fingers' midpoint follows it.
 */
export function pinchStep(
  g,
  /** @type {Pt} */ a,
  /** @type {Pt} */ b,
  /** @type {Frame} */ f,
  canvas,
) {
  const d1 = spread(a, b);
  const zFree = clampZoom(g.free0.zoom * (g.d0 >= 1 && d1 > 0 ? d1 / g.d0 : 1));
  const exact = g.free0.zoom === g.cam0.zoom;
  /** @param {number} z */
  const moveAt = (z) => {
    const d = exact && z === zFree ? d1 : (g.d0 * z) / g.cam0.zoom;
    return pinchCamera(g.cam0, g.g0, g.d0, mid(a, b), d, f);
  };
  return shownStep(g.cam0, g.free0, zFree, moveAt, canvas);
}

/**
 * One wheel event at the cursor `p`: the free zoom by the wheel factor,
 * shown through the rubber-band, about the cursor.
 * @param {{ deltaY: number, deltaMode?: number }} e @param {Pt} p
 * @param {{ width: number, height: number }} canvas
 * @returns {Camera}
 */
export function wheelStep(e, p, canvas) {
  const f = cameraFrame(canvas);
  const cam0 = cameraOf(viewSettings());
  const free0 = freeOf(cam0, canvas);
  const k = wheelFactor(e.deltaY, e.deltaMode ?? 0);
  const zFree = clampZoom(free0.zoom * k);
  const exact = free0.zoom === cam0.zoom;
  /** @param {number} z */
  const moveAt = (z) => zoomAbout(cam0, exact && z === zFree ? k : z / cam0.zoom, p.x, p.y, f);
  return shownStep(cam0, free0, zFree, moveAt, canvas);
}
