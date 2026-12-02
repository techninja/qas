/**
 * Screen ↔ world transform of the canvas view, one formula for the renderer
 * (`renderView.js` `project`/`unproject`), picking, the pointer router (trap
 * targets) and the Camera (`sandboxFieldCamera.js`):
 *
 *   screen = c + (world − (focus + pan)) · ppm · zoom · s(z)
 *
 * - c: the canvas centre (px);
 * - focus: the view focus of `buildView` (the box centre, or the selected
 *   atom in locality mode), pm;
 * - pan (pm) and zoom: the Camera, `SimState.view.panX/panY/zoom`;
 * - ppm: the fit-to-scene scale `SimState.pxPerPm`;
 * - s(z): the perspective scale at depth z (`perspScale`), 1 in the
 *   orthographic view.
 *
 * World x and y are wrapped into the periodic box, as `buildView`'s
 * `unproject` does; the kernel measures trap springs by minimum image.
 * The operations run in the order of the pre-Camera `buildView` formula, so
 * at zoom 1 and pan 0 every drawn coordinate is bit-for-bit the same.
 * @module sim/renderTransform
 */

/** @typedef {{ zoom?: number, panX?: number, panY?: number }} CameraLike */
/**
 * @typedef {object} ViewTransform
 * @property {number} cx  canvas centre x, px
 * @property {number} cy  canvas centre y, px
 * @property {number} ppm  base px per pm
 * @property {number} zoom
 * @property {number} panX  pm
 * @property {number} panY  pm
 * @property {number[]} focus  [x, y, z] pm
 * @property {number[]} box  [W, H, D] pm
 * @property {boolean} persp
 * @property {number} camDist  perspective camera distance, pm
 */

/** Perspective camera distance for a box: 1.6 × its largest side (as `buildView`). */
export const camDistOf = (box) => 1.6 * Math.max(box[0], box[1], box[2] ?? 0);

/**
 * Perspective scale of depth `z` seen from `camDist` in front of `focusZ`;
 * the near side is limited to 1 / 0.15 so a point at the camera stays finite.
 * @param {number} z @param {number} focusZ @param {number} camDist
 */
export const perspScale = (z, focusZ, camDist) =>
  camDist / Math.max(0.15 * camDist, camDist - (z - focusZ));

const finite = (v, d) => (Number.isFinite(v) ? v : d);

/**
 * The transform of a canvas, a view and a Camera.
 * @param {{ width: number, height: number }} canvas
 * @param {{ ppm: number, box: number[], focus: number[], persp?: boolean }} view  the
 *   `buildView` result (or the same fields before the first frame)
 * @param {CameraLike} [cam]  absent fields: zoom 1, pan 0
 * @returns {ViewTransform}
 */
export function viewTransform(canvas, view, cam = {}) {
  const box = [view.box[0], view.box[1], view.box[2] ?? 0];
  const zoom = finite(cam.zoom, 1) > 0 ? finite(cam.zoom, 1) : 1;
  return {
    cx: canvas.width / 2,
    cy: canvas.height / 2,
    ppm: view.ppm,
    zoom,
    panX: finite(cam.panX, 0),
    panY: finite(cam.panY, 0),
    focus: [view.focus[0], view.focus[1], view.focus[2] ?? 0],
    box,
    persp: Boolean(view.persp),
    camDist: camDistOf(box),
  };
}

/** px per pm at depth `z`. @param {ViewTransform} xf @param {number} z */
const scaleOf = (xf, z) =>
  xf.ppm * xf.zoom * (xf.persp ? perspScale(z, xf.focus[2], xf.camDist) : 1);

/** `v` wrapped into [0, L); a non-positive `L` leaves it as is. */
const wrap = (v, L) => (L > 0 ? ((v % L) + L) % L : v);

/**
 * World point (pm, unwrapped near the focus) → screen px and its perspective scale.
 * @param {ViewTransform} xf @param {number} x @param {number} y
 * @param {number} [z]  depth, pm (default: the focal plane)
 * @returns {[number, number, number]} [sx, sy, s]
 */
export function worldToScreen(xf, x, y, z = xf.focus[2]) {
  const s = xf.persp ? perspScale(z, xf.focus[2], xf.camDist) : 1;
  const k = xf.ppm * xf.zoom;
  return [
    xf.cx + (x - xf.focus[0] - xf.panX) * k * s,
    xf.cy + (y - xf.focus[1] - xf.panY) * k * s,
    s,
  ];
}

/**
 * Screen px → world x, y (pm, wrapped into the box) in the depth plane `z`.
 * @param {ViewTransform} xf @param {number} sx @param {number} sy
 * @param {number} [z]  depth, pm (default: the focal plane)
 * @returns {[number, number]}
 */
export function screenToWorld(xf, sx, sy, z = xf.focus[2]) {
  const k = scaleOf(xf, z);
  const x = xf.focus[0] + xf.panX + (sx - xf.cx) / k;
  const y = xf.focus[1] + xf.panY + (sy - xf.cy) / k;
  return [wrap(x, xf.box[0]), wrap(y, xf.box[1])];
}
