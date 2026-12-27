/**
 * Locality region of the view (canvas-first-ui Req 22.2, task 14.2), pure.
 * While the locality is below 1, the Canvas_Renderer draws only the atoms
 * within the region of interest: a sphere of radius locality × the box
 * half-diagonal (at least LOCALITY_MIN_PM) around the Camera focus.
 *
 * The Camera focus is the world point drawn at the canvas centre on the
 * focal plane: the view anchor of `buildView` (the selected atom, or the box
 * centre) moved by the Camera pan, at the Focal_Slab depth in the 3D view
 * and the anchor's depth in 2D. So a pan, or a zoom about the cursor (which
 * pans), carries the region with the view, and in 3D the region follows the
 * focal plane in depth. Atoms are placed at their minimum image about this
 * centre (`cullAtoms`), so the region wraps across the periodic box.
 *
 * With the locality at 1 (the whole box) there is no region: the radius is
 * Infinity and the centre is the anchor, as before. At pan 0 in 2D the
 * region is the pre-14.2 one. Only the view settings are read (Req 22.3).
 * @module sim/renderLocality
 */

/** Smallest locality radius, pm. */
export const LOCALITY_MIN_PM = 50;
const fin = (v) => (Number.isFinite(v) ? v : 0);

/**
 * @typedef {object} LocalityRegion
 * @property {boolean} local  a region is set (locality < 1)
 * @property {number[]} center  [x, y, z] pm: the Camera focus, or the anchor with no region
 * @property {number} radius  pm; Infinity with no region
 */

/**
 * The locality region of view settings `vs`.
 * @param {{ locality?: number, panX?: number, panY?: number }} vs
 * @param {number[]} anchor  [x, y, z] pm, the view focus of `buildView`
 * @param {{ active: boolean, depth: number }} slab  the Focal_Slab in effect (renderSlab.js)
 * @param {number} halfDiag  half the box diagonal, pm
 * @returns {LocalityRegion}
 */
export function localityRegion(vs, anchor, slab, halfDiag) {
  const loc = Number(vs?.locality);
  if (!(loc < 1)) return { local: false, center: anchor, radius: Infinity };
  const center = [
    anchor[0] + fin(vs.panX),
    anchor[1] + fin(vs.panY),
    slab.active ? slab.depth : anchor[2],
  ];
  return { local: true, center, radius: Math.max(LOCALITY_MIN_PM, loc * halfDiag) };
}
