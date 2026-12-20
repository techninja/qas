/** Page geometry and source picking for Radiation Tools. */
import SimState from '#store/SimState.js';
import { lastView } from '#sim/renderPick.js';
import { mic } from '#sim/renderCull.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import * as src from '#pages/sandbox/sandboxFieldRadiationSource.js';

/** @typedef {{ x: number, y: number }} Pt canvas px */
/** @typedef {{ x: number, y: number, z: number }} SlabPoint box pm */
/** @typedef {{ layerOn: () => boolean, box: () => number[], frame: () => number,
 *   project: (s: SlabPoint) => [number, number] | null }} RadiationPage */

/** The box, pm. */
const pageBox = () => [
  SimState.domainW || 2000,
  SimState.domainH || 1200,
  SimState.domainDepth || 0,
];

/** Canvas px of a box point in the last drawn view, wrapped about its centre. */
function pageProject(/** @type {SlabPoint} */ s) {
  const v = lastView();
  if (!v) return null;
  const [W, H, D] = v.box;
  const c = v.center ?? v.focus;
  const z = D > 0 ? c[2] + mic(s.z - c[2], D) : 0;
  const [sx, sy] = v.project(
    c[0] + mic(s.x - c[0], W),
    c[1] + mic(s.y - c[1], H),
    z,
  );
  return [sx, sy];
}

/** The live page dependencies used by Radiation Tools. @type {RadiationPage} */
export const RADIATION_PAGE = {
  layerOn: subatomicOn,
  box: pageBox,
  frame: () => SimState.simFrame ?? 0,
  project: pageProject,
};

/** The source nearest canvas point `p` within `radius` px, or null. */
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
