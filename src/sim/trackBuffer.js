/**
 * The Track_Buffer (subatomic-expansion task 3.28; Req 34.1, 34.6, 34.8,
 * 34.10, 34.12; design Component 19). Pure: segments built from the Snapshot
 * track vertices, nothing drawn here.
 *
 * - Ring: one Float32Array of `TRACK_CAPACITY` (16 384) segments × `SEG_STRIDE`
 *   (10) floats, 640 KiB, allocated on the first segment, never resized; the
 *   oldest segment is overwritten first.
 * - Segments: each Track_Delivery (one per published Snapshot, none skipped)
 *   adds one segment per consecutive vertex pair of an id, joined across
 *   deliveries too, except into a birth (`START`) or the far side of a
 *   periodic face (`BREAK`); an `END` forgets the id. A segment keeps the
 *   kinetic energy at its first vertex (colour), its wall-clock birth (fade),
 *   its kind code (width) and its Bragg dim (`braggDim`, against the energy
 *   E₀ at the track's first vertex).
 * - Only e⁻, e⁺, α and proton vertices (`trackKind`) make segments, so none
 *   belongs to a photon, neutron or neutrino (Req 34.8, 34.12).
 * - A positron's `ANNIHILATION` end keeps a flash (Req 34.6) in a small ring,
 *   and every Photon_Ray (task 3.29, Req 35.2) its path, energy and birth in a
 *   ring of RAY_CAPACITY, unless the ray toggle is off.
 * - A new epoch (a load, reset or clear) empties everything; past `JOIN_MAX`
 *   open ids, those idle for 4 s (an `END` dropped at a cap) are forgotten.
 * @module sim/trackBuffer
 */
import { RAY_F, RAY_STRIDE, TRACK_F, TRACK_FLAG } from './simProtocolTracks.js';
import { TRACK_STRIDE, trackKind } from './simProtocolTracks.js';
import { FADE_MAX_S, braggDim, kindSlot } from './trackStyle.js';

/** Segments the ring holds. */
export const TRACK_CAPACITY = 16384;
/** Floats per segment and their offsets. */
export const SEG_STRIDE = 10;
export const SEG = Object.freeze({ X0: 0, Y0: 1, Z0: 2, X1: 3, Y1: 4, Z1: 5, KE: 6, BIRTH: 7, KIND: 8, DIM: 9 }); // prettier-ignore
/** Flashes `[x, y, z, birth]` and Photon_Rays `[x0, y0, z0, x1, y1, z1, e_ev, birth]` kept. */
export const FLASH_CAPACITY = 64;
export const FLASH_STRIDE = 4;
export const RAY_CAPACITY = 2048;
export const RAY_KEPT = 8;
const JOIN_MAX = 1024;
const START_OR_BREAK = TRACK_FLAG.START | TRACK_FLAG.BREAK;

/**
 * @typedef {{ x: number, y: number, z: number, ke: number, e0: number, t: number }} Join
 * @typedef {{ cap: number, data: Float32Array | null, head: number, count: number,
 *   newest: number, flashes: Float32Array | null, nFlash: number, rays: Float32Array | null,
 *   nRay: number, epoch: number, ingested: number, joins: Map<number, Join> }} TrackBuffer
 */

/** An empty Track_Buffer of `cap` segments; nothing is allocated until the first segment. */
export function createTrackBuffer(cap = TRACK_CAPACITY) {
  /** @type {TrackBuffer} */
  const b = { cap, data: null, head: 0, count: 0, newest: -Infinity, flashes: null, nFlash: 0 };
  return Object.assign(b, { rays: null, nRay: 0, epoch: NaN, ingested: 0, joins: new Map() });
}

/** Forget every segment, flash, ray and join (the arrays stay allocated). @param {TrackBuffer} b */
export function clearTracks(b) {
  [b.head, b.count, b.nFlash, b.nRay, b.newest, b.ingested] = [0, 0, 0, 0, -Infinity, 0];
  b.joins.clear();
}

/**
 * Append one segment (the oldest is overwritten when full), born at `birth` s.
 * @param {TrackBuffer} b
 * @param {number} x0 @param {number} y0 @param {number} z0
 * @param {number} x1 @param {number} y1 @param {number} z1
 * @param {number} ke @param {number} birth @param {number} kind @param {number} dim
 */
export function pushSegment(b, x0, y0, z0, x1, y1, z1, ke, birth, kind, dim) {
  const d = (b.data ??= new Float32Array(b.cap * SEG_STRIDE));
  const o = b.head * SEG_STRIDE;
  [d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5]] = [x0, y0, z0, x1, y1, z1];
  [d[o + 6], d[o + 7], d[o + 8], d[o + 9]] = [ke, birth, kind, dim];
  b.head = (b.head + 1) % b.cap;
  b.count = Math.min(b.cap, b.count + 1);
  b.newest = Math.max(b.newest, birth);
}

/**
 * Keep `n` values of `src` from `o`, then `birth`, in the ring `key` (allocated on first use).
 * @param {any} b @param {'flashes' | 'rays'} key @param {ArrayLike<number>} src
 * @param {number} o @param {number} n @param {number} birth
 */
function keep(b, key, src, o, n, birth) {
  const [count, cap] = key === 'flashes' ? ['nFlash', FLASH_CAPACITY] : ['nRay', RAY_CAPACITY];
  const ring = (b[key] ??= new Float32Array(cap * (n + 1)));
  const p = (b[count]++ % cap) * (n + 1);
  for (let k = 0; k < n; k++) ring[p + k] = src[o + k];
  ring[p + n] = birth;
  b.newest = Math.max(b.newest, birth);
}

/** Add vertex `o` of `V` (kind `code`, `flags`) at `now`; returns 1 for a new segment. */
function vertex(/** @type {TrackBuffer} */ b, V, o, code, flags, now) {
  const id = V[o + TRACK_F.ID];
  const [x, y, z, ke] = [V[o + 1], V[o + 2], V[o + 3], V[o + TRACK_F.KE]];
  const prev = b.joins.get(id);
  const joined = prev !== undefined && !(flags & START_OR_BREAK);
  if (joined) pushSegment(b, prev.x, prev.y, prev.z, x, y, z, prev.ke, now, code, braggDim(code, prev.ke, prev.e0)); // prettier-ignore
  if (flags & TRACK_FLAG.ANNIHILATION) keep(b, 'flashes', V, o + 1, 3, now);
  if (flags & TRACK_FLAG.END) b.joins.delete(id);
  else if (prev)
    Object.assign(prev, { x, y, z, ke, t: now, e0: flags & TRACK_FLAG.START ? ke : prev.e0 }); // prettier-ignore
  else b.joins.set(id, { x, y, z, ke, e0: ke, t: now });
  return joined ? 1 : 0;
}

/**
 * Add the segments, flashes and (with `rays`) Photon_Rays of one Track_Delivery
 * `d` (or any Snapshot-shaped object with the two blocks) at wall-clock `now` s.
 * Returns the segments added.
 * @param {TrackBuffer} b
 * @param {{ epoch?: number, trackVerts: ArrayLike<number> | null, nTrackVerts: number,
 *   photonRays: ArrayLike<number> | null, nPhotonRays: number }} d
 * @param {number} now @param {boolean} [rays]  the ray toggle
 */
export function ingestDelivery(b, d, now, rays = true) {
  if (d.epoch !== undefined && d.epoch !== b.epoch) {
    clearTracks(b);
    b.epoch = d.epoch;
  }
  let added = 0;
  const V = d.trackVerts;
  for (let k = 0; V && k < d.nTrackVerts; k++) {
    const o = k * TRACK_STRIDE;
    const flags = V[o + TRACK_F.FLAGS];
    const code = trackKind(flags);
    if (kindSlot(code) < 0) continue; // no track for a neutral kind (Req 34.8)
    b.ingested++;
    added += vertex(b, V, o, code, flags, now);
  }
  const R = rays ? d.photonRays : null;
  for (let o = 0; R && o < d.nPhotonRays * RAY_STRIDE; o += RAY_STRIDE)
    keep(b, 'rays', R, o + RAY_F.X0, RAY_F.E_EV + 1, now); // x0 … z1 and e_ev, then the birth
  if (b.joins.size > JOIN_MAX) {
    for (const [id, j] of b.joins) if (now - j.t > 2 * FADE_MAX_S) b.joins.delete(id);
  }
  return added;
}

/** True while a segment, flash or ray born less than t_max ago may still show. */
export const tracksVisible = (/** @type {TrackBuffer} */ b, /** @type {number} */ now) =>
  now - b.newest < FADE_MAX_S;

/**
 * The oldest segment's index and the count: segment `i` of `n` is at `(first + i) % cap`.
 * @param {TrackBuffer} b
 */
export const ringSpan = (b) => ({ first: (b.head - b.count + b.cap) % b.cap, n: b.count });
