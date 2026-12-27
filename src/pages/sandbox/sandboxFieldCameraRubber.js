/**
 * The Camera's rubber-band glue (canvas-first-ui task 28.4; Req 36.5, 36.6,
 * 36.15, 36.16; design §29): the soft limits of `sandboxFieldCameraLimit.js`
 * applied to the scene, the Fit_Rect and the view settings in `SimState`.
 *
 * A gesture keeps two Cameras: the shown one (the view settings) and the
 * free one behind it (`freeOf`, the inverse of the resistance). Each step
 * moves the free Camera by the gesture's own motion and shows it through
 * the resistance (`shownStep`), so a gesture re-based mid-stretch (a pointer
 * joins or leaves, a refit) carries on with no jump. A release springs the
 * view back to `settledCamera` (`settleView`); the wheel, which has no
 * release, settles WHEEL_IDLE_MS after its last event. View-only: no Command.
 * @module pages/sandbox/sandboxFieldCameraRubber
 */
import SimState from '#store/SimState.js';
import { lastView, viewSettings } from '#sim/renderView.js';
import { fitRectIn } from '#sim/renderTransform.js';
import { GHOST_MARGIN_FRAC } from '#sim/renderFit.js';
import { cameraOf } from '#pages/sandbox/sandboxFieldCameraMath.js';
import * as L from '#pages/sandbox/sandboxFieldCameraLimit.js';
import { cancelSettle, sameCamera, settleTo } from '#pages/sandbox/sandboxFieldCameraSettle.js';

/** @typedef {import('#pages/sandbox/sandboxFieldCameraMath.js').Camera} Camera */
/** @typedef {{ width: number, height: number } | null | undefined} CanvasLike */

/** Quiet time after the last wheel event before the wheel's stretch springs back, ms. */
export const WHEEL_IDLE_MS = 160;

/** Write a Camera into the view settings; mode, locality, the slab and the rest are kept. */
export const writeCamera = (/** @type {Camera} */ cam) => Object.assign(viewSettings(), cam);

/**
 * The soft pan limit at zoom `zoom` for the scene, the view mode and the
 * Fit_Rect over `canvas` (`SimState.fitRect` alone without a canvas); null
 * when there is neither, which leaves the pan free.
 * @param {number} zoom @param {CanvasLike} [canvas]
 */
export function boundsAt(zoom, canvas) {
  const rect = canvas ? fitRectIn(canvas, SimState.fitRect) : SimState.fitRect;
  if (!rect) return null;
  const box = [SimState.domainW || 2000, SimState.domainH || 1200, SimState.domainDepth || 0];
  const persp = viewSettings().mode === 'persp';
  const v = lastView();
  // The pan is measured from the view focus: the box centre, or the selected atom in a locality view.
  const focus = v?.local ? v.focus : undefined;
  return L.panBounds(box, GHOST_MARGIN_FRAC, rect, SimState.pxPerPm * zoom, persp, focus);
}

/** The free Camera behind the shown Camera `cam` (the inverse of the resistance). */
export function freeOf(/** @type {Camera} */ cam, /** @type {CanvasLike} */ canvas) {
  const b = boundsAt(cam.zoom, canvas);
  const pan = b ? L.unresistPan(cam, b) : cam;
  return { zoom: L.unresistZoom(cam.zoom), panX: pan.panX, panY: pan.panY };
}

/**
 * The shown Camera of a gesture step. `cam0` and `free0` are the shown and
 * the free Camera at the gesture's start, `zFree` the step's free zoom, and
 * `moveAt(zoom)` the step's motion applied to `cam0` at the shown zoom (the
 * pan that holds the gesture's anchor under the fingers or the cursor). The
 * free pan moves by that motion's pan change; both are then resisted.
 * @param {Camera} cam0 @param {Camera} free0 @param {number} zFree
 * @param {(zoom: number) => Camera} moveAt @param {CanvasLike} canvas
 * @returns {Camera}
 */
export function shownStep(cam0, free0, zFree, moveAt, canvas) {
  const moved = moveAt(L.resistZoom(zFree));
  const free = (k) => (free0[k] === cam0[k] ? moved[k] : free0[k] + (moved[k] - cam0[k]));
  const cam = { zoom: moved.zoom, panX: free('panX'), panY: free('panY') };
  const b = boundsAt(cam.zoom, canvas);
  return b ? L.resistPan(cam, b) : cam;
}

/**
 * The Camera a release settles `cam` to: the zoom at least the Zoom_Fit
 * (and at most ZOOM_MAX), the pan inside the soft limit at that zoom.
 * @param {Camera} cam @param {CanvasLike} [canvas]
 * @returns {Camera}
 */
export function settledCamera(cam, canvas) {
  const zoom = L.settleZoom(cam.zoom);
  const c = { zoom, panX: cam.panX, panY: cam.panY };
  const b = boundsAt(zoom, canvas);
  return b ? L.settlePan(c, b) : c;
}

/**
 * Spring the view back to its settled Camera: eased over SETTLE_MS, or at
 * once with `animate: false` (a refit, a scene load, a restore).
 * @param {CanvasLike} [canvas] @param {{ animate?: boolean }} [opts]
 */
export function settleView(canvas, { animate = true } = {}) {
  cancelWheelSettle();
  const cam = cameraOf(viewSettings());
  const to = settledCamera(cam, canvas);
  if (animate) settleTo(cam, to, writeCamera);
  else {
    cancelSettle();
    if (!sameCamera(cam, to)) writeCamera(to);
  }
}

/** @type {ReturnType<typeof setTimeout> | null} */
let wheelTimer = null;

/** Cancel a pending wheel settle. */
export function cancelWheelSettle() {
  if (wheelTimer !== null) clearTimeout(wheelTimer);
  wheelTimer = null;
}

/** After a wheel event: settle once the wheel has been quiet WHEEL_IDLE_MS, when the view is stretched. */
export function settleAfterWheel(/** @type {CanvasLike} */ canvas) {
  cancelWheelSettle();
  const cam = cameraOf(viewSettings());
  if (sameCamera(cam, settledCamera(cam, canvas))) return;
  wheelTimer = setTimeout(() => {
    wheelTimer = null;
    settleView(canvas);
  }, WHEEL_IDLE_MS);
  /** @type {any} */ (wheelTimer)?.unref?.();
}
