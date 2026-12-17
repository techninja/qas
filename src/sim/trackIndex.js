/**
 * The Track_Index (subatomic-expansion task 13.17; design Component 26
 * "Page store"; read by track inspection, task 13.22, Req 47). Pure: one
 * record per charged Radiation_Particle id, built from the Particle_Births
 * and the track vertices of the Radiation_Deliveries, nothing drawn here.
 *
 * - Record: the kind code (`PARTICLE_KINDS`: 1 electron, 2 positron, 3 α,
 *   5 proton), the birth energy in keV, the birth frame, the parent event
 *   (the store's `links` entry, or null for a source, a beam, or an
 *   annihilation photon's pair), up to `MAX_VERTS` vertices, the path
 *   length, the end and the second its last vertex arrived (the store
 *   passes the Track_Renderer's fade clock, task 13.22's visible rule).
 * - Vertices: `[x, y, z, flags]` per vertex (box pm, the `TRACK_FLAG` bits).
 *   Past `MAX_VERTS` the newest overwrites the last slot, so the kept
 *   polyline still ends where the track ends.
 * - Path length: the sum of the distances between consecutive vertices of
 *   the id, joined across deliveries, but not into a `START` or a `BREAK`
 *   vertex (the far side of a periodic face), over every vertex, kept or not.
 * - End, from the last vertex: `ANNIHILATION` annihilated, `CAPTURE`
 *   captured, `END` at or below `STOP_KEV` stopped (the kernel stops a
 *   particle at its thermal threshold, 3/2·k_B·T, 3.9×10⁻⁵ keV at 300 K),
 *   and `END` with more energy escaped at the path cap; null while it flies.
 * - Capacity: `INDEX_CAP` ids, the oldest record evicted first. A vertex of
 *   an id with no birth (a birth dropped at the delivery cap) starts a
 *   record of its own, its energy that of its `START` vertex.
 * @module sim/trackIndex
 */
import { TRACK_F, TRACK_FLAG, TRACK_STRIDE, trackKind } from './simProtocolTracks.js';

/** Records kept, and vertices kept per record. */
export const INDEX_CAP = 4096;
export const MAX_VERTS = 256;
/** Numbers per kept vertex: x, y, z (pm) and the vertex flags. */
export const VERT_STRIDE = 4;
/** An `END` vertex at or below this energy (keV) stopped; above it, the particle escaped. */
export const STOP_KEV = 0.01;
/** The kind codes that leave tracks: electron, positron, α, proton. */
export const CHARGED_KINDS = Object.freeze([1, 2, 3, 5]);
/** True for a kind code with a track. @param {number} code */
export const isCharged = (code) => CHARGED_KINDS.includes(code);

/** @typedef {'stopped' | 'escaped' | 'annihilated' | 'captured'} TrackEnd */
/**
 * @typedef {{ id: number, kind: number, keV: number, frame: number, parent: any,
 *   verts: number[], nVerts: number, pathPm: number, end: TrackEnd | null, endKeV: number,
 *   seen: number, last: number[] | null }} TrackRecord
 * @typedef {{ cap: number, map: Map<number, TrackRecord> }} TrackIndex
 */

/** An empty Track_Index of `cap` records. @param {number} [cap] @returns {TrackIndex} */
export const createTrackIndex = (cap = INDEX_CAP) => ({ cap, map: new Map() });

/** Forget every record. @param {TrackIndex} ix */
export const clearIndex = (ix) => ix.map.clear();

/** The record of particle `id`, or null. @param {TrackIndex} ix @param {number} id */
export const trackOf = (ix, id) => ix.map.get(id) ?? null;

/** How a track ended at a vertex with `flags` and `ke` keV, null while it flies. */
export function trackEnd(/** @type {number} */ flags, /** @type {number} */ ke) {
  if (flags & TRACK_FLAG.ANNIHILATION) return 'annihilated';
  if (flags & TRACK_FLAG.CAPTURE) return 'captured';
  if (flags & TRACK_FLAG.END) return ke <= STOP_KEV ? 'stopped' : 'escaped';
  return null;
}

/** A new record, the oldest evicted past the cap. */
function create(/** @type {TrackIndex} */ ix, /** @type {Partial<TrackRecord>} */ r) {
  /** @type {TrackRecord} */
  const rec = { id: 0, kind: 0, keV: NaN, frame: 0, parent: null, seen: 0, ...r };
  Object.assign(rec, { verts: [], nVerts: 0, pathPm: 0, end: null, endKeV: NaN, last: null });
  ix.map.set(rec.id, rec);
  if (ix.map.size > ix.cap) ix.map.delete(/** @type {number} */ (ix.map.keys().next().value));
  return rec;
}

/**
 * Index the Particle_Birth of a charged particle (any other kind is skipped).
 * @param {TrackIndex} ix @param {number} id @param {number} kind @param {number} keV
 * @param {number} frame @param {any} [parent] @param {number} [now]
 * @returns {TrackRecord | null}
 */
export function indexBirth(ix, id, kind, keV, frame, parent = null, now = 0) {
  if (!isCharged(kind)) return null;
  const old = ix.map.get(id);
  if (old) return Object.assign(old, { kind, keV, frame, parent: parent ?? old.parent });
  return create(ix, { id, kind, keV, frame, parent, seen: now });
}

/** Add one vertex to `r`. */
function addVertex(/** @type {TrackRecord} */ r, x, y, z, ke, flags) {
  if (r.last && !(flags & (TRACK_FLAG.START | TRACK_FLAG.BREAK)))
    r.pathPm += Math.hypot(x - r.last[0], y - r.last[1], z - r.last[2]);
  r.last = [x, y, z];
  const o = Math.min(r.nVerts, MAX_VERTS - 1) * VERT_STRIDE;
  [r.verts[o], r.verts[o + 1], r.verts[o + 2], r.verts[o + 3]] = [x, y, z, flags];
  r.nVerts = Math.min(r.nVerts + 1, MAX_VERTS);
  if (flags & TRACK_FLAG.START && !Number.isFinite(r.keV)) r.keV = ke;
  const end = trackEnd(flags, ke);
  if (end) [r.end, r.endKeV] = [end, ke];
}

/**
 * Index `n` track vertices of `V` (`TRACK_STRIDE` each, a delivery's
 * `trackVerts`) of the delivery at `frame`, received at wall-clock `now` s.
 * Returns the records touched.
 * @param {TrackIndex} ix @param {ArrayLike<number> | null | undefined} V @param {number} n
 * @param {number} frame @param {number} [now]
 */
export function indexVertices(ix, V, n, frame, now = 0) {
  let touched = 0;
  for (let k = 0; V && k < n; k++) {
    const o = k * TRACK_STRIDE;
    const flags = V[o + TRACK_F.FLAGS];
    const kind = trackKind(flags);
    if (!isCharged(kind)) continue;
    const id = V[o + TRACK_F.ID];
    const r = ix.map.get(id) ?? create(ix, { id, kind, frame, seen: now });
    addVertex(r, V[o + 1], V[o + 2], V[o + 3], V[o + TRACK_F.KE], flags);
    r.seen = now;
    touched++;
  }
  return touched;
}
