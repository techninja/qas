/**
 * Picking and the screen-space centre of mass over the last built view
 * (split from renderView.js). Both read the view atoms' drawn screen points
 * (`_sx`, `_sy`), which `buildView` computes through the shared Camera
 * transform (`renderTransform.js`), so a pick hits the atom drawn under the
 * pointer at any zoom and pan. The pointer → world mapping for trap targets
 * uses the same view's transform (`view.xf`, `sandboxFieldPointer.js`).
 * @module sim/renderPick
 */

/** Last built view, for picking between frames. @type {any} */
let _last = null;
/** Last view built by `buildView` (renderView.js), or null. */
export const lastView = () => _last;
/** Record the view built this frame. @param {any} view */
export const setLastView = (view) => {
  _last = view;
};

/**
 * Nearest drawn atom to a screen point (px), using the last built view. In
 * the 3D view only atoms inside the Focal_Slab can be picked (Req 20.3): an
 * atom `buildView` marked `_inSlab: false` is skipped, so a tap or grab there
 * reaches an in-slab atom drawn behind it, or empty space. A Trap already
 * holding an atom that leaves the slab is not picked again and keeps working.
 * @param {number} px @param {number} py @param {number} [maxDist]
 * @returns {any|null} the SimState atom
 */
export function pickAtom(px, py, maxDist = 48) {
  const v = lastView();
  let pick = null,
    min = maxDist;
  if (v) {
    for (const a of v.atoms) {
      if (a._inSlab === false) continue;
      const d = Math.hypot(a._sx - px, a._sy - py);
      if (d < min) {
        min = d;
        pick = Object.getPrototypeOf(a);
      }
    }
  }
  return pick;
}

/**
 * Screen-space centre of mass (px) of atoms by id, from the last view.
 * @param {Iterable<number>} ids
 */
export function screenCoM(ids) {
  const v = lastView();
  let wx = 0,
    wy = 0,
    m = 0;
  for (const id of ids) {
    const a = v?.byId.get(id);
    if (!a) continue;
    wx += a._sx * a.mass;
    wy += a._sy * a.mass;
    m += a.mass;
  }
  return m > 0 ? { x: wx / m, y: wy / m } : { x: 0, y: 0 };
}
