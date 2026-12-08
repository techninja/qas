/**
 * Camera gestures on empty canvas space (canvas-first-ui tasks 8.7, 14.2,
 * 28.4; Req 9.1–9.3, 9.5, 20.4, 22.1, 36.5, 36.6; design §10, §29), writing
 * the view settings only (`SimState.view.zoom`, `panX`, `panY`,
 * `slabDepth`). This module sends no Command and imports nothing that can
 * (design Property 10). Gesture map:
 * - one pointer: pan, in the 2D and the 3D view;
 * - two pointers: in the 2D view the pinch (zoom about the midpoint and pan
 *   with it). In the 3D view the touch waits until a finger has moved
 *   TWO_FINGER_DECIDE_PX, then `twoFingerKind` fixes it for the rest of the
 *   gesture: a parallel vertical drag moves the Focal_Slab depth (drag down
 *   = deeper), any other motion is the pinch;
 * - wheel: zoom about the cursor; in the 3D view with Shift or Alt held it
 *   moves the Focal_Slab depth instead (`wheelRoute`, scroll down = deeper).
 * Zooming out past the Zoom_Fit (zoom 1) and panning past the soft pan limit
 * are resisted while the gesture runs and spring back when the last pointer
 * lifts (the rubber-band, `sandboxFieldCameraRubber.js`); the wheel springs
 * back once it goes quiet. A refit (`sandboxFieldFit.js`) re-bases a running
 * gesture, as a pointer joining or leaving does. In the 3D view pan and zoom
 * hold the world at the Focal_Slab plane under the fingers or the cursor
 * (`cameraFrame`). The steps: `sandboxFieldCameraStep.js`; the math:
 * `sandboxFieldCameraMath.js` and `#sim/focalDepth.js`.
 * @module pages/sandbox/sandboxFieldCamera
 */
import SimState from '#store/SimState.js';
import { setSlabDepth, viewSettings } from '#sim/renderView.js';
import { depthByDrag, depthByWheel, twoFingerKind, wheelRoute } from '#sim/focalDepth.js';
import { cameraOf } from '#pages/sandbox/sandboxFieldCameraMath.js';
import * as R from '#pages/sandbox/sandboxFieldCameraRubber.js';
import { cancelSettle } from '#pages/sandbox/sandboxFieldCameraSettle.js';
import * as S from '#pages/sandbox/sandboxFieldCameraStep.js';

export * from '#pages/sandbox/sandboxFieldCameraMath.js';
export { cameraFrame } from '#pages/sandbox/sandboxFieldCameraStep.js';

/** Empty-space pointers held by the camera: pointerId → latest {x, y}. */
const held = new Map();
/** The gesture, re-based whenever a pointer joins or leaves or a refit lands. @type {any} */
let gesture = null;
/** The canvas of the last gesture step, for the limits at release. @type {any} */
let lastCanvas = null;

/**
 * Gesture kind for `n` held pointers: 'pan' for one; for two, 'pinch' in the
 * 2D view and, in the 3D view, 'two' until `cameraUpdate` tells a depth drag
 * ('depth') from a pinch ('pinch').
 */
const gestureKind = (n) =>
  n >= 2 ? (S.slabNow().active ? 'two' : 'pinch') : n === 1 ? 'pan' : null;

/** Start the gesture over the held pointers from the current camera and slab (no jump). */
function rebase() {
  const ids = [...held.keys()].slice(0, 2);
  const [a, b] = ids.map((id) => held.get(id));
  const kind = gestureKind(held.size);
  const cam0 = cameraOf(viewSettings());
  // The free Camera behind the view, over the canvas the limits were last measured on.
  const base = { kind, ids, cam0, free0: R.freeOf(cam0, lastCanvas), canvas: lastCanvas };
  if (kind === 'pan') gesture = { ...base, p0: { ...a } };
  else if (kind) {
    const pinch = { a0: { ...a }, b0: { ...b }, g0: S.mid(a, b), d0: S.spread(a, b) };
    gesture = { ...base, z0: S.slabNow().depth, ...pinch };
  } else gesture = null;
}

/** Begin: pointer `id` went down on empty space, a Camera gesture and never a Trap (Req 9.5). */
export function cameraBegin(id, p) {
  cancelSettle(); // catch the view where a spring-back has got to
  R.cancelWheelSettle();
  held.set(id, { x: p.x, y: p.y });
  rebase();
}

/**
 * Update: pointer `id` moved; pans (Req 9.1), pinch-zooms (9.2), or in the
 * 3D view moves the focal depth (9.3, 20.4), resisted past the soft limits
 * (36.5, 36.6). @returns {boolean}
 */
export function cameraUpdate(id, p, canvas) {
  if (!held.has(id)) return false;
  held.set(id, { x: p.x, y: p.y });
  const g = gesture;
  if (!g?.ids.includes(id)) return false;
  lastCanvas = canvas;
  if (g.canvas !== canvas) Object.assign(g, { canvas, free0: R.freeOf(g.cam0, canvas) });
  const f = S.cameraFrame(canvas);
  const [a, b] = g.ids.map((k) => held.get(k));
  if (g.kind === 'two') g.kind = twoFingerKind(g.a0, g.b0, a, b) ?? 'two';
  if (g.kind === 'pan') R.writeCamera(S.panStep(g, a, f, canvas));
  else if (g.kind === 'pinch') R.writeCamera(S.pinchStep(g, a, b, f, canvas));
  else if (g.kind === 'depth') {
    const D = SimState.domainDepth || 0;
    setSlabDepth(depthByDrag(g.z0, S.mid(a, b).y - g.g0.y, D, canvas.height));
  }
  return true;
}

/**
 * End (pointerup or cancel): the remaining pointers carry on from where they
 * are; when the last one lifts the view springs back within the limits.
 */
export function cameraEnd(id) {
  if (!held.delete(id)) return;
  rebase();
  if (!held.size) R.settleView(lastCanvas);
}

/** True while pointer `id` drives the camera. */
export const cameraHas = (id) => held.has(id);

/** Re-base a running gesture on the current view (after a refit); true when one runs. */
export function cameraRebase() {
  if (!gesture) return false;
  rebase();
  return true;
}

/**
 * Wheel at the cursor `p`: zoom about it (resisted past the Zoom_Fit, and
 * settled once the wheel is quiet), or in the 3D view with Shift or Alt held
 * move the focal depth (`wheelRoute`).
 * @param {{ deltaY: number, deltaX?: number, deltaMode?: number, shiftKey?: boolean,
 *   altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }} e
 */
export function cameraWheel(e, p, canvas) {
  const slab = S.slabNow();
  if (wheelRoute(e, slab.active) === 'depth') {
    setSlabDepth(depthByWheel(slab.depth, e, SimState.domainDepth || 0));
    return;
  }
  cancelSettle();
  lastCanvas = canvas;
  R.writeCamera(S.wheelStep(e, p, canvas));
  R.settleAfterWheel(canvas);
}
