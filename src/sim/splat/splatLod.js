/**
 * Canvas_LOD cloud set (canvas-first-ui task 31.3, Req 41.4; design §34), pure. Above
 * `CANVAS_SPLAT_MAX_ATOMS` atoms on the splat Canvas fallback (no usable WebGPU), while the
 * Canvas_LOD budget holds (splatLodBudget.js), the Splat_Renderer draws clouds for the `max`
 * atoms nearest the Selection, then the Camera focus, and the Canvas_Renderer draws the plain
 * glow for the rest (splatChoice.js `setSplatClouds(true, set)`, `cloudAtom`).
 *
 * `nearestForClouds` ranks the atoms: the Selection's atoms first, then by distance to the
 * focus, then by atom id, so equal distances rank the same whatever the input order. The
 * first `max` ids are the cloud set (in rank order) and the rest the glow set (in input
 * order): the two are disjoint, together they are every atom, and the cloud set has at most
 * `max`. In the 2D view (`flat`) the distance is in the screen plane, since that view draws
 * every atom in one plane; in the 3D view it is in 3D, about the Focal_Slab depth.
 *
 * With `keep` (the last cloud set) an incumbent's distance counts × (1 − `slack`), so an atom
 * near the cut changes sides only when another is clearly nearer: the cut's hysteresis, which
 * keeps the atoms there from flickering between a cloud and the glow as they move.
 * @module sim/splat/splatLod
 */
import { mic } from '#sim/renderCull.js';

/** How much nearer, as a fraction of its distance, an atom must be to displace an incumbent. */
export const LOD_SLACK = 0.15;

/** @typedef {{ id: number, x: number, y: number, z?: number }} LodAtom  an atom's position, pm */
/**
 * @typedef {object} LodOptions
 * @property {boolean} [flat]  the 2D view: the distance in the screen plane, depth left out
 * @property {ReadonlySet<number> | null} [keep]  the last cloud set, for the hysteresis
 * @property {number} [slack]  the incumbents' discount (default LOD_SLACK; 0: none)
 */

/** `v`, or 0 when it is not a finite number. @param {unknown} v */
const fin = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * Partition atoms into the Canvas_LOD cloud set and the glow set.
 * @param {readonly LodAtom[]} atoms
 * @param {readonly number[]} focus  the Camera focus [x, y, z], pm (`lodFocus`)
 * @param {Iterable<number> | null | undefined} selection  the Selection's atom ids
 * @param {number} max  the cloud set's size limit (`CANVAS_SPLAT_MAX_ATOMS`)
 * @param {LodOptions} [opts]
 * @returns {{ cloud: number[], glow: number[] }}  atom ids
 */
export function nearestForClouds(atoms, focus, selection, max, opts = {}) {
  const { flat = false, keep = null, slack = LOD_SLACK } = opts;
  const sel = new Set(selection ?? []);
  const bias = (1 - Math.min(1, Math.max(0, slack))) ** 2; // on the squared distance
  const [fx, fy, fz] = [fin(focus[0]), fin(focus[1]), fin(focus[2])];
  const ranked = atoms.map((a, i) => {
    const [dx, dy, dz] = [fin(a.x) - fx, fin(a.y) - fy, flat ? 0 : fin(a.z) - fz];
    const d = dx * dx + dy * dy + dz * dz;
    return { id: a.id, i, first: sel.has(a.id) ? 0 : 1, d: keep?.has(a.id) ? d * bias : d };
  });
  ranked.sort((a, b) => a.first - b.first || a.d - b.d || a.id - b.id || a.i - b.i);
  const n = Math.min(atoms.length, Math.max(0, Math.floor(max) || 0));
  const top = ranked.slice(0, n);
  const inCloud = new Set(top.map((r) => r.i));
  return {
    cloud: top.map((r) => r.id),
    glow: atoms.filter((_, i) => !inCloud.has(i)).map((a) => a.id),
  };
}

/**
 * The Camera focus of a view (renderView.js `buildView`): the world point drawn at the
 * projection centre, which is the view's anchor moved by the Camera pan, at the Focal_Slab
 * depth in the 3D view (renderLocality.js); and `flat`, the 2D view. Before the first view,
 * the centre of `box`.
 * @param {{ xf?: import('#sim/renderTransform.js').ViewTransform,
 *   slab?: { active: boolean, depth: number } } | null | undefined} view
 * @param {readonly number[]} box  [W, H, D], pm
 * @returns {{ focus: number[], flat: boolean }}
 */
export function lodFocus(view, box) {
  const xf = view?.xf;
  if (!xf) return { focus: [fin(box[0]) / 2, fin(box[1]) / 2, 0], flat: true };
  const z = view?.slab?.active ? view.slab.depth : xf.focus[2];
  return { focus: [xf.focus[0] + xf.panX, xf.focus[1] + xf.panY, z], flat: !xf.persp };
}

/**
 * The LodAtoms of world atoms (the Snapshot's, `SimState.atoms`), each at its minimum image
 * about the view's centre (`view.center`, else the Camera transform's focus, else the box
 * centre), where `buildView` and the Splat_Renderer's scene (splatScene.js) draw it.
 * @param {readonly { id: number, x: number, y: number, z?: number }[]} atoms
 * @param {{ center?: number[], xf?: { focus: number[] } } | null | undefined} view
 * @param {readonly number[]} box  [W, H, D], pm
 * @returns {LodAtom[]}
 */
export function lodAtoms(atoms, view, box) {
  const c = view?.center ?? view?.xf?.focus ?? [fin(box[0]) / 2, fin(box[1]) / 2, 0];
  const at = (/** @type {unknown} */ v, /** @type {number} */ i) =>
    c[i] + mic(fin(v) - c[i], fin(box[i]));
  return atoms.map((a) => ({ id: a.id, x: at(a.x, 0), y: at(a.y, 1), z: at(a.z, 2) }));
}
