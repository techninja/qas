/**
 * Pointer geometry of the sim-canvas binding (split from
 * sandboxFieldPointer.js, canvas-first-ui tasks 8.6, 11.1): canvas px of a
 * pointer event, the pick radius, and the Trap target in world pm through
 * the transform of the last drawn view (Camera zoom and pan included).
 * @module pages/sandbox/sandboxFieldPointerGeom
 */
import SimState from '#store/SimState.js';
import { lastView } from '#sim/renderPick.js';
import { viewSettings } from '#sim/renderView.js';
import { screenToWorld, viewTransform } from '#sim/renderTransform.js';
import { cameraOf } from '#pages/sandbox/sandboxFieldCamera.js';

/**
 * px from an atom's drawn centre that still picks it: about a drawn atom
 * plus a 44 px touch target, leaving gaps between atoms for camera gestures.
 */
export const PICK_RADIUS_PX = 32;

/**
 * Canvas px of a pointer event (canvas pixels per CSS pixel applied).
 * @param {HTMLCanvasElement} canvas @param {{ clientX: number, clientY: number }} e
 */
export function canvasPoint(canvas, e) {
  const r = canvas.getBoundingClientRect();
  const kx = r.width > 0 ? canvas.width / r.width : 1;
  const ky = r.height > 0 ? canvas.height / r.height : 1;
  return { x: (e.clientX - r.left) * kx, y: (e.clientY - r.top) * ky };
}

/**
 * World pm of canvas point `p` in the depth plane of atom `atomId`, through
 * the transform of the last drawn view (`view.xf`: what is on screen, Camera
 * included), so the trap target is the world point drawn under the pointer.
 * Before the first frame: the box centre and the current Camera.
 * @param {{ width: number, height: number }} canvas @param {{ x: number, y: number }} p
 * @param {number} atomId
 */
export function pointerToWorld(canvas, p, atomId) {
  const v = lastView();
  const box = [SimState.domainW || 2000, SimState.domainH || 1200, SimState.domainDepth || 0];
  const base = { ppm: SimState.pxPerPm, box, focus: [box[0] / 2, box[1] / 2, 0] };
  const xf = v?.xf ?? viewTransform(canvas, base, cameraOf(viewSettings()));
  const [x, y] = screenToWorld(xf, p.x, p.y, v?.byId.get(atomId)?._wz ?? xf.focus[2]);
  return { x, y };
}

/** Pick radius at the last view's zoom: PICK_RADIUS_PX, growing with the drawn atoms when zoomed in. */
export const pickRadiusPx = () => PICK_RADIUS_PX * Math.max(1, lastView()?.zoom ?? 1);
