/**
 * The Radiation Tools' page side (subatomic-expansion task 3.13; Req 17.4,
 * 17.5, 17.8): what a tap and a beam aim do on the sandbox page, bound by
 * `sandboxFieldPointer.js` into the pointer router (`sandboxFieldRadiation.js`).
 *
 * - A Radioactive_Source tap removes the source drawn within the pick radius
 *   of the tap, else places an isotropic source of the armed kind on the
 *   Focal_Slab under it (`toSlab`, as the Place_Tool places).
 * - A beam aim (an `emit` press dragged past the drag threshold) shows its
 *   arrow while it runs (`setSourceAim`, drawn by `rendererRadiation.js`),
 *   and its release places a source at the down point emitting along the
 *   drag, in the box's x–y plane; a release within the threshold (after a
 *   long press) places an isotropic one. A cancel places nothing.
 * - A Geiger_Counter tap removes the detector when the tap is inside it,
 *   else places it there.
 * While the scene has the Subatomic_Layer off a tap places and removes
 * nothing, returns false (so it selects, as under Explore), and an aim
 * shows nothing. Nothing here calls the kernel; the emission is
 * `sandboxFieldRadiationBind.js`.
 * @module pages/sandbox/sandboxFieldRadiationTools
 */
import SimState from '#store/SimState.js';
import { GEIGER, SOURCE } from '#sim/trapToolRegistry.js';
import { lastView } from '#sim/renderPick.js';
import { mic } from '#sim/renderCull.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { DRAG_THRESHOLD_PX } from '#pages/sandbox/sandboxFieldGesture.js';
import { PICK_RADIUS_PX } from '#pages/sandbox/sandboxFieldPointerGeom.js';
import * as src from '#pages/sandbox/sandboxFieldRadiationSource.js';
import { inGeiger, placeGeiger, removeGeiger } from '#pages/sandbox/sandboxFieldRadiationGeiger.js';

/** @typedef {{ x: number, y: number }} Pt  canvas px */
/** @typedef {{ x: number, y: number, z: number }} SlabPoint  box pm */
/**
 * @typedef {{ layerOn: () => boolean, box: () => number[], frame: () => number,
 *   project: (s: SlabPoint) => [number, number] | null }} RadiationPage
 */

/** The box, pm. */
const pageBox = () => [
  SimState.domainW || 2000,
  SimState.domainH || 1200,
  SimState.domainDepth || 0,
];

/** Canvas px of the box point `s` in the last drawn view, wrapped about its centre; null before one. */
function pageProject(/** @type {SlabPoint} */ s) {
  const v = lastView();
  if (!v) return null;
  const [W, H, D] = v.box;
  const c = v.center ?? v.focus;
  const z = D > 0 ? c[2] + mic(s.z - c[2], D) : 0;
  const [sx, sy] = v.project(c[0] + mic(s.x - c[0], W), c[1] + mic(s.y - c[1], H), z);
  return [sx, sy];
}

/** @type {RadiationPage} */
const PAGE = {
  layerOn: subatomicOn,
  box: pageBox,
  frame: () => SimState.simFrame ?? 0,
  project: pageProject,
};

/**
 * The source drawn nearest the canvas point `p` within `radius` px, or null.
 * @param {Pt} p @param {number} radius @param {RadiationPage['project']} project
 */
export function sourceNear(p, radius, project) {
  let best = null;
  let bestD = radius;
  for (const s of src.sources()) {
    const at = project(s);
    const d = at ? Math.hypot(at[0] - p.x, at[1] - p.y) : Infinity;
    if (d <= bestD) [best, bestD] = [s, d];
  }
  return best;
}

/**
 * The Radiation Tools for the router: `tap` and the beam `aim`.
 * @param {(p: Pt) => SlabPoint} toSlab  canvas px → the Focal_Slab point under it
 * @param {RadiationPage} [page]
 */
export function createRadiationTools(toSlab, page = PAGE) {
  /** @type {(toolId: string, p: Pt) => boolean} */
  const tap = (toolId, p) => {
    if (!page.layerOn()) return false;
    if (toolId === GEIGER) {
      const at = toSlab(p);
      if (inGeiger(at, page.box())) removeGeiger();
      else placeGeiger(at, page.box());
      return true;
    }
    if (toolId !== SOURCE) return false;
    const near = sourceNear(p, PICK_RADIUS_PX, page.project);
    if (near) src.removeSource(near.id);
    else src.placeSource(toSlab(p), null, page.frame());
    return true;
  };
  const aim = {
    begin: (/** @type {unknown} */ _id, /** @type {unknown} */ _ids, /** @type {Pt} */ p) =>
      src.setSourceAim(page.layerOn() ? { p0: { ...p }, p: { ...p } } : null),
    move(/** @type {unknown} */ _id, /** @type {Pt} */ p) {
      const a = src.sourceAim();
      if (a) a.p = { ...p };
    },
    release() {
      const a = src.sourceAim();
      src.setSourceAim(null);
      if (!a || !page.layerOn()) return;
      const [dx, dy] = [a.p.x - a.p0.x, a.p.y - a.p0.y];
      const len = Math.hypot(dx, dy);
      /** @type {[number, number, number] | null} */
      const dir = len > DRAG_THRESHOLD_PX ? [dx / len, dy / len, 0] : null;
      src.placeSource(toSlab(a.p0), dir, page.frame());
    },
    cancel: () => src.setSourceAim(null),
  };
  return { tap, aim };
}
