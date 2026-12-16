/**
 * The Radiation_Analysis store's data (subatomic-expansion task 13.17;
 * design Component 26 "Page store"). Pure: `radiationStore.js` holds one of
 * these while the panel is open or the chamber view is on, and re-exports
 * this module.
 *
 * - Birth ring: `BIRTH_CAP` (65 536) births × `[frame, kind, keV, parent]`
 *   (`RING_F`) in one Float64Array made on the first birth: the delivery's
 *   frame, the kind code (`PARTICLE_KINDS`), the energy at birth, and its
 *   Parent_Table index (−1 for a source, a beam or an annihilation pair),
 *   the oldest overwritten. `kinds` and `total` count the births taken.
 * - `links`, the Parent_Table and the event list: radiationLinks.js.
 * - Track_Index of the charged births and their vertices: trackIndex.js.
 * - A new epoch (a load, a reset, a clear) empties it.
 * @module sim/radiationIngest
 */
import { BIRTH_F, BIRTH_STRIDE } from '#sim/simProtocolTracks.js';
import { clearIndex, createTrackIndex, indexBirth, indexVertices } from '#sim/trackIndex.js';
import { EVENT_CAP, clearLinks, createLinks, linkEvents, listEvent } from '#sim/radiationLinks.js';

/** Births the ring keeps, and the numbers per birth. */
export const BIRTH_CAP = 65536;
export const BIRTH_FIELDS = 4;
/** Field offsets inside a ring birth. */
export const RING_F = Object.freeze({ FRAME: 0, KIND: 1, KEV: 2, PARENT: 3 });
/** The kind codes (`PARTICLE_KINDS`) the per-kind totals count. */
export const KIND_COUNT = 6;

/**
 * @typedef {import('#sim/radiationLinks.js').LinkState & {
 *   epoch: number, frame: number, ring: Float64Array | null, head: number, count: number,
 *   total: number, kinds: number[], deliveries: number,
 *   index: import('#sim/trackIndex.js').TrackIndex }} RadiationStore
 */

/** An empty store; nothing large is allocated until the first birth. @returns {RadiationStore} */
export function createRadiationStore() {
  const s = { epoch: NaN, frame: 0, ring: null, head: 0, count: 0, total: 0, deliveries: 0 };
  return { ...s, kinds: Array(KIND_COUNT).fill(0), index: createTrackIndex(), ...createLinks() };
}

/** Forget every birth, link, event and track (the ring stays allocated). @param {RadiationStore} s */
export function clearRadiation(s) {
  Object.assign(s, { head: 0, count: 0, total: 0, deliveries: 0 });
  s.kinds.fill(0);
  clearLinks(s);
  clearIndex(s.index);
}

/** Append one birth to the ring. */
function ringBirth(/** @type {RadiationStore} */ s, frame, kind, keV, parent) {
  const ring = (s.ring ??= new Float64Array(BIRTH_CAP * BIRTH_FIELDS));
  const o = s.head * BIRTH_FIELDS;
  [ring[o], ring[o + 1], ring[o + 2], ring[o + 3]] = [frame, kind, keV, parent];
  s.head = (s.head + 1) % BIRTH_CAP;
  s.count = Math.min(BIRTH_CAP, s.count + 1);
}

/**
 * Take one Radiation_Delivery `d` (a Track_Delivery from before task 13.1
 * adds only its vertices), received at wall-clock `now` s: its event rows
 * first, so a birth finds its parent in the same delivery, then its births,
 * then its track vertices. Returns the births taken.
 * @param {RadiationStore} s @param {any} d @param {number} [now]
 */
export function ingestRadiation(s, d, now = 0) {
  if (d.epoch !== s.epoch) {
    clearRadiation(s);
    s.epoch = d.epoch;
  }
  s.deliveries++;
  s.frame = d.frame;
  linkEvents(s, d);
  const [B, n] = [d.births, d.nBirths ?? 0];
  for (let i = 0; B && i < n; i++) {
    const o = i * BIRTH_STRIDE;
    const [id, kind, keV] = [B[o + BIRTH_F.ID], B[o + BIRTH_F.KIND], B[o + BIRTH_F.KE]];
    const event = s.links.get(id) ?? null;
    ringBirth(s, d.frame, kind, keV, event ? event.parent : -1);
    if (kind >= 0 && kind < KIND_COUNT) s.kinds[kind]++;
    indexBirth(s.index, id, kind, keV, d.frame, event, now);
    // Only a delivery's last EVENT_CAP births can stay in the event list.
    if (i >= n - EVENT_CAP) listEvent(s, { type: 'birth', frame: d.frame, id, kind, keV, event });
  }
  s.total += n;
  indexVertices(s.index, d.trackVerts, d.nTrackVerts ?? 0, d.frame, now);
  return n;
}

/**
 * Birth `i` of the ring, 0 the oldest kept: `[frame, kind, keV, parent]`
 * (a fresh array), or null past the count.
 * @param {RadiationStore} s @param {number} i
 */
export function ringAt(s, i) {
  if (!s.ring || i < 0 || i >= s.count) return null;
  const o = ((s.head - s.count + i + BIRTH_CAP) % BIRTH_CAP) * BIRTH_FIELDS;
  return Array.from(s.ring.subarray(o, o + BIRTH_FIELDS));
}
