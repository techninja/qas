/**
 * Picking, screen-space centre of mass and drag targets over the last built
 * view (split from renderView.js).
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
 * Nearest drawn atom to a screen point (px), using the last built view.
 * @param {number} px @param {number} py @param {number} [maxDist]
 * @returns {any|null} the SimState atom
 */
export function pickAtom(px, py, maxDist = 48) {
  const v = lastView();
  let pick = null,
    min = maxDist;
  if (v) {
    for (const a of v.atoms) {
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

/**
 * Drag target (pm, wrapped into the box) for a screen point, in the depth
 * plane of atom `id`.
 * @param {number} id @param {number} px @param {number} py
 * @returns {[number, number] | null}
 */
export function dragTarget(id, px, py) {
  const v = lastView();
  const a = v?.byId.get(id);
  if (!v) return null;
  return v.unproject(px, py, a ? a._wz : v.focus[2]);
}
