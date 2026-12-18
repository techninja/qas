/**
 * Where a Geiger hit came from, for the Detector_Plot's counts-from choice
 * (subatomic-expansion task 15.6; Req 53.1, 53.3, 53.5; design Component 28
 * "Detector_Plot source attribution", OD31). Pure over a Radiation_Store;
 * radiationDetector.js re-exports `attributedHit`, and
 * radiationDetectorCounts.js keeps the bins of each source.
 *
 * - Source: a charged hit carries its particle's id (`geigerCount.js`
 *   GeigerHit). The store's `links` take the id to the event that emitted
 *   it. A Decay_Event's hit has the source "z:n", its parent nuclide (a free
 *   neutron's is ¹n, "0:1"); a capture's, an interaction's, a source's or a
 *   beam's has ''. A link evicted from `links` (8192 newer ids) is read from
 *   the particle's Track_Index record, which keeps the event from its birth
 *   (4096 charged records). A photon hit (id −1) has no track id, so its
 *   source is '' and it counts only under every hit.
 * - Late links: the page's Geiger_Counter counts a delivery before the
 *   store takes it, and a birth may reach the store a Snapshot late, so a
 *   charged hit with no link yet is held (source null). It is decided when
 *   its link arrives, or as '' once the store has taken a delivery
 *   `LATE_FRAMES` (1 s at 1×) or more past the hit's frame with still no
 *   link. A hit stamped with an epoch waits while the store holds another.
 * @module sim/radiationDetectorFrom
 */
import { radiationStore, trackOf } from '#sim/radiationStore.js';
import { DECAY_COLUMNS } from '#sim/simCoreDecayCmds.js';

const [Z0, N0] = ['z0', 'n0'].map((k) => DECAY_COLUMNS.indexOf(k));
/** Frames past a held hit's frame after which a delivery with no link decides it as ''. */
export const LATE_FRAMES = 60;

/**
 * @typedef {{ id: number, kind?: string, frame: number, epoch?: number }} SourcedHit  a GeigerEvent
 * @typedef {{ frame: number, key: string }} DecidedHit  `key`: the source, '' for none
 */

/** The source key of `nuclide`: "z:n" from `{ z, n }`, or the key itself. @param {{ z: number, n: number } | string} nuclide */
export const sourceKey = (nuclide) =>
  typeof nuclide === 'string' ? nuclide : `${nuclide.z}:${nuclide.n}`;

/**
 * The source of `hit`: "z:n" for a Decay_Event's particle, '' for a photon or any other
 * event's particle, null while the store has no link for it (or holds another epoch).
 * @param {SourcedHit} hit @param {any} [store]  a Radiation_Store; default the page's
 * @returns {string | null}
 */
export function hitSource(hit, store = radiationStore()) {
  if (hit.kind === 'photon' || !(hit.id >= 0)) return '';
  if (!store || (hit.epoch !== undefined && !Object.is(hit.epoch, store.epoch))) return null;
  const ev = store.links.get(hit.id) ?? trackOf(store.index, hit.id)?.parent ?? null;
  if (!ev) return null;
  return ev.type === 'decay' ? `${ev.row[Z0]}:${ev.row[N0]}` : '';
}

/**
 * True when `hit` counts under `nuclide` (Req 53.3): its particle links to a Decay_Event of
 * that nuclide; false when it does not; null while its link has not arrived.
 * @param {SourcedHit} hit @param {{ z: number, n: number } | string} nuclide @param {any} [store]
 * @returns {boolean | null}
 */
export function attributedHit(hit, nuclide, store = radiationStore()) {
  const k = hitSource(hit, store);
  return k === null ? null : k === sourceKey(nuclide);
}

/**
 * Decide the held hits against `store`, in place: each one with a source now, and each one
 * the store has passed by `LATE_FRAMES` with no link (as ''). Returns them, oldest first;
 * the rest stay held in order.
 * @param {SourcedHit[]} held @param {any} [store] @returns {DecidedHit[]}
 */
export function settleHits(held, store = radiationStore()) {
  const out = [];
  let k = 0;
  for (const h of held) {
    const key = hitSource(h, store);
    const same = store && (h.epoch === undefined || Object.is(h.epoch, store.epoch));
    if (key !== null) out.push({ frame: h.frame, key });
    else if (same && store.frame - h.frame >= LATE_FRAMES) out.push({ frame: h.frame, key: '' });
    else held[k++] = h;
  }
  held.length = k;
  return out;
}
