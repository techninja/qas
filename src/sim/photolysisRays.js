/**
 * The Photon_Rays of the Photolysis_Record (subatomic-expansion task 15.13;
 * Req 56.3, 56.4; design Component 29). Pure: the page's ring of kicked
 * pairs, where each ray ends, its fade, and its screen points. The pass is
 * rendererTracksLamp.js; rendererTracks.js feeds it every delivery and draws
 * it with the Subatomic_Layer on or off.
 *
 * - One ray a kicked pair: one photon splits one molecule. It runs from the
 *   Light_Source anchor (`lightSourceAt`, the window of task 15.11's lamp on
 *   the box's left face, centred) to the pair's midpoint, and a bar from
 *   atom i to atom j in the ray's look keeps the pair joined to it.
 * - Where (`resolveLampRays`): the two atoms' positions in the newest
 *   mirrored Snapshot when the delivery arrives (the firing frame's or the
 *   one before), else in the first Snapshot drawn after it; j is taken by
 *   the minimum image of i, as a bond is. An id of −1 (no page id) or not
 *   mirrored leaves the other atom alone as the end. The points then stay
 *   put while the ray fades: it marks where the light was absorbed.
 * - Wrap (`lampRayPoints`): the lamp sits on a box face and is projected
 *   as it is; the pair's midpoint is wrapped about the view centre as the
 *   atoms are drawn; the segment between them is straight and never wraps.
 * - Fade: weight exp(−age/τ), τ = `LAMP_TAU_S` 0.3 s, gone at `LAMP_MAX_S`
 *   1.2 s of the tracks' fade clock: the 0.4 s flash of the kernel's rays
 *   (rayStyle.js), three times slower, since a photolysis happens once.
 * - Ring: `LAMP_CAPACITY` (1024, the Photolysis_Record's per-frame cap)
 *   pairs × `LAMP_STRIDE` (12) float64, 96 KiB, allocated at the first hit;
 *   a new epoch empties it.
 * @module sim/photolysisRays
 */
import { mic } from '#sim/renderCull.js';
import { KJ_PER_EV, lightSourceAt } from '#sim/emitterMarker.js';
import { PHOTOLYSIS_F, PHOTOLYSIS_STRIDE } from '#sim/simProtocolTracks.js';

/** The lamp rays' fade, s of the fade clock: τ and t_max. */
export const LAMP_TAU_S = 0.3;
export const LAMP_MAX_S = 1.2;
/** Pairs kept, and the fields of each: the ids, eV, source, firing frame, birth, midpoint, half i → j. */
export const LAMP_CAPACITY = 1024;
export const LAMP_STRIDE = 12;
export const LAMP = Object.freeze({ I: 0, J: 1, EV: 2, SOURCE: 3, FRAME: 4, BIRTH: 5, MX: 6, HX: 9 }); // prettier-ignore

/**
 * @typedef {{ data: Float64Array | null, n: number, pending: number, newest: number,
 *   epoch: number, live: boolean }} LampRays  `n` pairs kept in all (pair k at
 *   k % LAMP_CAPACITY); `live` from a hit until the renderer lets it go
 */
/** An empty ring; nothing is allocated until the first hit. @returns {LampRays} */
export const createLampRays = () => ({ data: null, n: 0, pending: 0, newest: -Infinity, epoch: NaN, live: false }); // prettier-ignore

/** Forget every pair (the array stays allocated). @param {LampRays} b */
export function clearLampRays(b) {
  [b.n, b.pending, b.newest, b.live] = [0, 0, -Infinity, false];
}

/** A ray's weight at age `t` s: exp(−t/τ), 0 at and after t_max. @param {number} t */
export const lampWeight = (t) => (t >= LAMP_MAX_S ? 0 : Math.exp(-Math.max(0, t) / LAMP_TAU_S));

/**
 * Give each unplaced live pair its midpoint and half-vector from `byId`
 * (page id → atom `{ x, y, z }`, pm) in the box `box` [W, H, D]; a pair
 * with neither atom there stays unplaced. Returns the pairs placed.
 * @param {LampRays} b @param {{ get(id: number): any }} byId @param {ArrayLike<number>} box
 * @param {number} [now]  the fade clock: a pair past t_max is not placed
 */
export function resolveLampRays(b, byId, box, now = -Infinity) {
  const D = b.data;
  let [placed, left] = [0, 0];
  for (let k = 0; D && b.pending && k < Math.min(b.n, LAMP_CAPACITY); k++) {
    const p = k * LAMP_STRIDE;
    if (!Number.isNaN(D[p + LAMP.MX]) || now - D[p + LAMP.BIRTH] >= LAMP_MAX_S) continue;
    const [a, c] = [byId.get(D[p + LAMP.I]), byId.get(D[p + LAMP.J])];
    if (!a && !c) {
      left++;
      continue;
    }
    const [u, v] = [a ?? c, c ?? a];
    for (let ax = 0; ax < 3; ax++) {
      const [pu, pv] = ax === 0 ? [u.x, v.x] : ax === 1 ? [u.y, v.y] : [u.z ?? 0, v.z ?? 0];
      const h = mic(pv - pu, Number(box[ax]) || 0) / 2;
      [D[p + LAMP.MX + ax], D[p + LAMP.HX + ax]] = [pu + h, h];
    }
    placed++;
  }
  b.pending = left;
  return placed;
}

/**
 * Keep the photolysis hits of one Radiation_Delivery `d` (`photolysis`,
 * `nPhotolysis`, task 15.8), born at `now` on the fade clock, and place
 * them from `atoms` (the newest mirrored Snapshot's) in `box`. A delivery
 * of another epoch empties the ring first. Returns the pairs kept.
 * @param {LampRays} b @param {{ epoch?: number, photolysis?: ArrayLike<number> | null,
 *   nPhotolysis?: number }} d @param {number} now
 * @param {readonly any[]} [atoms] @param {ArrayLike<number>} [box]
 */
export function ingestPhotolysis(b, d, now, atoms = [], box = [0, 0, 0]) {
  if (d.epoch !== undefined && d.epoch !== b.epoch) {
    clearLampRays(b);
    b.epoch = d.epoch;
  }
  const [P, n] = [d.photolysis, d.nPhotolysis ?? 0];
  if (!P || !(n > 0)) return 0;
  const D = (b.data ??= new Float64Array(LAMP_CAPACITY * LAMP_STRIDE));
  const F = PHOTOLYSIS_F;
  for (let k = 0; k < n; k++) {
    const [o, p] = [k * PHOTOLYSIS_STRIDE, (b.n++ % LAMP_CAPACITY) * LAMP_STRIDE];
    [D[p], D[p + 1], D[p + 2]] = [P[o + F.I], P[o + F.J], P[o + F.E_KJ] / KJ_PER_EV];
    [D[p + 3], D[p + 4], D[p + 5]] = [P[o + F.SOURCE], P[o + F.FRAME], now];
    D.fill(NaN, p + LAMP.MX, p + LAMP_STRIDE);
  }
  [b.pending, b.newest, b.live] = [Math.min(LAMP_CAPACITY, b.pending + n), now, true];
  if (atoms.length) resolveLampRays(b, new Map(atoms.map((a) => [a.id, a])), box);
  return n;
}

/**
 * Pair `k`'s screen points through `view` (`project`, `center` or `focus`,
 * `box`), into `out[o … o+7]`: the lamp anchor, the pair's midpoint
 * wrapped about the view centre, and the bar's two ends. False while the
 * pair is unplaced.
 * @param {LampRays} b @param {number} k
 * @param {{ project: Function, center?: number[], focus: number[], box: number[] }} view
 * @param {Float32Array} out @param {number} o
 */
export function lampRayPoints(b, k, view, out, o) {
  const [D, p] = [b.data, k * LAMP_STRIDE];
  if (!D || Number.isNaN(D[p + LAMP.MX])) return false;
  const c = view.center ?? view.focus;
  const w = [0, 1, 2].map((ax) => (c[ax] ?? 0) + mic(D[p + LAMP.MX + ax] - (c[ax] ?? 0), view.box[ax])); // prettier-ignore
  const [hx, hy, hz] = [D[p + LAMP.HX], D[p + LAMP.HX + 1], D[p + LAMP.HX + 2]];
  const lamp = lightSourceAt(view.box);
  const pts = [
    view.project(lamp.x, lamp.y, lamp.z),
    view.project(w[0], w[1], w[2]),
    view.project(w[0] - hx, w[1] - hy, w[2] - hz),
    view.project(w[0] + hx, w[1] + hy, w[2] + hz),
  ];
  for (let i = 0; i < 4; i++) [out[o + 2 * i], out[o + 2 * i + 1]] = [pts[i][0], pts[i][1]];
  return true;
}
