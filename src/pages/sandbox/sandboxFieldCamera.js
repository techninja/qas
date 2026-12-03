/**
 * Camera gestures on empty canvas space (canvas-first-ui tasks 8.7, 14.2;
 * Req 9.1–9.3, 9.5, 20.4, 22.1; design §10), writing the view settings only
 * (`SimState.view.zoom`, `panX`, `panY`, `slabDepth`). This module sends no
 * Command and imports nothing that can (design Property 10).
 * Gesture map:
 * - one pointer: pan, in the 2D and the 3D view;
 * - two pointers: in the 2D view the pinch (zoom about the midpoint and pan
 *   with it), as before. In the 3D view the touch waits until a finger has
 *   moved TWO_FINGER_DECIDE_PX, then `twoFingerKind` fixes it for the rest
 *   of the gesture: a parallel vertical drag moves the Focal_Slab depth
 *   (drag down = deeper; a drag the canvas height crosses the box), any
 *   other motion is the pinch, caught up from where the fingers went down;
 * - wheel: zoom about the cursor; in the 3D view with Shift or Alt held it
 *   moves the Focal_Slab depth instead (`wheelRoute`, scroll down = deeper).
 * The focal-depth gauge (`<focal-depth-gauge>`) is the always-available
 * control for the depth and the slab thickness. In the 3D view pan and zoom
 * hold the world at the Focal_Slab plane under the fingers or the cursor
 * (`cameraFrame`), so the sharp atoms stay put. The locality region (Req
 * 22.2, renderLocality.js) is centred on the Camera focus these gestures
 * move, so it follows every pan and zoom, and the slab depth in 3D.
 * The math: `sandboxFieldCameraMath.js` (pan, zoom) and `#sim/focalDepth.js`.
 * @module pages/sandbox/sandboxFieldCamera
 */
import SimState from '#store/SimState.js';
import { focalSlab, lastView, setSlabDepth, viewSettings } from '#sim/renderView.js';
import { perspScale } from '#sim/renderTransform.js';
import { depthByDrag, depthByWheel, twoFingerKind, wheelRoute } from '#sim/focalDepth.js';
import { cameraOf, panBy, pinchCamera, wheelZoom } from '#pages/sandbox/sandboxFieldCameraMath.js';

export * from '#pages/sandbox/sandboxFieldCameraMath.js';

/** @typedef {import('#pages/sandbox/sandboxFieldCameraMath.js').Frame} Frame */

/** The Focal_Slab in effect: active in the 3D view of a box with depth. */
const slabNow = () => focalSlab(viewSettings(), SimState.domainDepth || 0);

/**
 * Frame of a canvas ({ width, height }): its centre, and the px per pm of the
 * plane a gesture holds. That is the fit-to-scene scale, times in the 3D view
 * the perspective scale of the Focal_Slab plane in the last drawn view (1
 * when the slab is at the view focus depth, and in 2D). @returns {Frame}
 */
export function cameraFrame(c) {
  const slab = slabNow();
  const xf = lastView()?.xf;
  const s = slab.active && xf?.persp ? perspScale(slab.depth, xf.focus[2], xf.camDist) : 1;
  return { cx: c.width / 2, cy: c.height / 2, ppm: SimState.pxPerPm * s };
}

/** Empty-space pointers held by the camera: pointerId → latest {x, y}. */
const held = new Map();
/** The gesture, re-based whenever a pointer joins or leaves. @type {any} */
let gesture = null;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const spread = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
/** Write a Camera into the view settings; mode, locality, the slab and the rest are kept. */
const write = (cam) => Object.assign(viewSettings(), cam);

/**
 * Gesture kind for `n` held pointers: 'pan' for one; for two, 'pinch' in the
 * 2D view and, in the 3D view, 'two' until `cameraUpdate` tells a depth drag
 * ('depth') from a pinch ('pinch').
 */
const gestureKind = (n) => (n >= 2 ? (slabNow().active ? 'two' : 'pinch') : n === 1 ? 'pan' : null);

/** Start the gesture over the held pointers from the current camera and slab (no jump). */
function rebase() {
  const ids = [...held.keys()].slice(0, 2);
  const [a, b] = ids.map((id) => held.get(id));
  const kind = gestureKind(held.size);
  const cam0 = cameraOf(viewSettings());
  if (kind === 'pan') gesture = { kind, ids, cam0, p0: { ...a } };
  else if (kind) {
    const z0 = slabNow().depth;
    gesture = { kind, ids, cam0, z0, a0: { ...a }, b0: { ...b }, g0: mid(a, b), d0: spread(a, b) };
  } else gesture = null;
}

/** Begin: pointer `id` went down on empty space, a Camera gesture and never a Trap (Req 9.5). */
export function cameraBegin(id, p) {
  held.set(id, { x: p.x, y: p.y });
  rebase();
}

/**
 * Update: pointer `id` moved; pans (Req 9.1), pinch-zooms (9.2), or in the
 * 3D view moves the focal depth (9.3, 20.4). @returns {boolean}
 */
export function cameraUpdate(id, p, canvas) {
  if (!held.has(id)) return false;
  held.set(id, { x: p.x, y: p.y });
  const g = gesture;
  if (!g?.ids.includes(id)) return false;
  const f = cameraFrame(canvas);
  const [a, b] = g.ids.map((k) => held.get(k));
  if (g.kind === 'two') g.kind = twoFingerKind(g.a0, g.b0, a, b) ?? 'two';
  if (g.kind === 'pan') write(panBy(g.cam0, a.x - g.p0.x, a.y - g.p0.y, f.ppm));
  else if (g.kind === 'pinch') write(pinchCamera(g.cam0, g.g0, g.d0, mid(a, b), spread(a, b), f));
  else if (g.kind === 'depth') {
    const D = SimState.domainDepth || 0;
    setSlabDepth(depthByDrag(g.z0, mid(a, b).y - g.g0.y, D, canvas.height));
  }
  return true;
}

/** End (pointerup or cancel): the remaining pointers carry on from where they are. */
export function cameraEnd(id) {
  if (held.delete(id)) rebase();
}

/** True while pointer `id` drives the camera. */
export const cameraHas = (id) => held.has(id);

/**
 * Wheel at the cursor `p`: zoom about it, or in the 3D view with Shift or
 * Alt held move the focal depth (`wheelRoute`).
 * @param {{ deltaY: number, deltaX?: number, deltaMode?: number, shiftKey?: boolean,
 *   altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }} e
 */
export function cameraWheel(e, p, canvas) {
  const slab = slabNow();
  if (wheelRoute(e, slab.active) === 'depth') {
    setSlabDepth(depthByWheel(slab.depth, e, SimState.domainDepth || 0));
    return;
  }
  const f = cameraFrame(canvas);
  write(wheelZoom(cameraOf(viewSettings()), e.deltaY, e.deltaMode ?? 0, p.x, p.y, f));
}
