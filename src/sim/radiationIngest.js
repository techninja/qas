/**
 * The Radiation_Analysis store's data (subatomic-expansion task 13.17;
 * design Component 26 "Page store"). Pure: `radiationStore.js` holds one of
 * these while the panel is open or the chamber view is on, and re-exports
 * this module.
 *
 * - Birth ring: `BIRTH_CAP` (65 536) records × `[frame, kind, keV,
 *   parent, x, y, z]` (`RING_F`) in one Float64Array made on the first
 *   birth. The first four fields are the public `ringAt` record; positions
 *   support the Spectrometer region. `absorbed` is a second ring in the same
 *   layout, populated from PR_ABSORBED ray endpoints for Spectrum mode.
 * - `links`, the Parent_Table and the event list: radiationLinks.js.
 * - Track_Index of the charged births and their vertices: trackIndex.js.
 * - A new epoch (a load, a reset, a clear) empties it.
 * @module sim/radiationIngest
 */
import {
  BIRTH_F,
  BIRTH_STRIDE,
  RAY_F,
  RAY_FLAG,
  RAY_STRIDE,
} from '#sim/simProtocolTracks.js';
import {
  clearIndex,
  createTrackIndex,
  indexBirth,
  indexVertices,
} from '#sim/trackIndex.js';
import {
  EVENT_CAP,
  clearLinks,
  createLinks,
  linkEvents,
  listEvent,
} from '#sim/radiationLinks.js';
import {
  BIRTH_CAP,
  BIRTH_FIELDS,
  KIND_COUNT,
  RING_F,
  clearSeries,
  createSeries,
  ringRecord,
} from '#sim/radiationSeries.js';
export { BIRTH_CAP, BIRTH_FIELDS, KIND_COUNT, RING_F, ringAt } from '#sim/radiationSeries.js';

/**
 * @typedef {import('#sim/radiationLinks.js').LinkState & {
 *   epoch: number, frame: number, ring: Float64Array | null, head: number, count: number,
 *   total: number, kinds: number[], deliveries: number, absorbed: RadiationSeries,
 *   index: import('#sim/trackIndex.js').TrackIndex }} RadiationStore
 * @typedef {{ epoch: number, frame: number, ring: Float64Array | null, head: number,
 *   count: number, total: number, kinds: number[] }} RadiationSeries
 */

/** An empty store; nothing large is allocated until the first birth or absorption. @returns {RadiationStore} */
export function createRadiationStore() {
  const s = {
    epoch: NaN,
    frame: 0,
    ring: null,
    head: 0,
    count: 0,
    total: 0,
    deliveries: 0,
  };
  return {
    ...s,
    kinds: Array(KIND_COUNT).fill(0),
    absorbed: createSeries(),
    index: createTrackIndex(),
    ...createLinks(),
  };
}


/** Forget every birth, absorption, link, event and track (the rings stay allocated). @param {RadiationStore} s */
export function clearRadiation(s) {
  Object.assign(s, { head: 0, count: 0, total: 0, deliveries: 0 });
  s.kinds.fill(0);
  clearSeries(s.absorbed);
  clearLinks(s);
  clearIndex(s.index);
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
    s.absorbed.epoch = d.epoch;
  }
  s.deliveries++;
  s.frame = d.frame;
  s.absorbed.frame = d.frame;
  linkEvents(s, d);
  const [B, n] = [d.births, d.nBirths ?? 0];
  for (let i = 0; B && i < n; i++) {
    const o = i * BIRTH_STRIDE;
    const [id, kind, keV] = [
      B[o + BIRTH_F.ID],
      B[o + BIRTH_F.KIND],
      B[o + BIRTH_F.KE],
    ];
    const event = s.links.get(id) ?? null;
    ringRecord(s, d.frame, kind, keV, event ? event.parent : -1, [B[o + BIRTH_F.X], B[o + BIRTH_F.X + 1], B[o + BIRTH_F.X + 2]]); // prettier-ignore
    indexBirth(s.index, id, kind, keV, d.frame, event, now);
    // Only a delivery's last EVENT_CAP births can stay in the event list.
    if (i >= n - EVENT_CAP)
      listEvent(s, { type: 'birth', frame: d.frame, id, kind, keV, event });
  }
  const [R, nr] = [d.photonRays, d.nPhotonRays ?? 0];
  for (let i = 0; R && i < nr; i++) {
    const o = i * RAY_STRIDE;
    if ((R[o + RAY_F.FLAGS] & RAY_FLAG.ABSORBED) === 0) continue;
    ringRecord(s.absorbed, d.frame, 0, R[o + RAY_F.E_EV] * 1e-3, -1, [R[o + RAY_F.X1], R[o + RAY_F.X1 + 1], R[o + RAY_F.X1 + 2]]); // prettier-ignore
  }
  indexVertices(s.index, d.trackVerts, d.nTrackVerts ?? 0, d.frame, now);
  return n;
}
