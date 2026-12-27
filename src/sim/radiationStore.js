/**
 * The Radiation_Analysis store (subatomic-expansion task 13.17; Req 44.6,
 * 44.7; design Component 26 "Page store", D27, OD26): what the panel's
 * modes read, built from the Radiation_Deliveries (`onTrackDelivery`).
 *
 * - Hold rule (OD26): it subscribes only while a reason holds it, `'panel'`
 *   while the Radiation_Analysis is open, `'chamber'` while the
 *   Cloud_Chamber_View toggle is on (`sandboxCloudChamber.js`). The store is
 *   made on the first delivery after that. The last release unsubscribes
 *   and drops it, so a closed panel with the chamber view off keeps no
 *   buffer and does no per-delivery work, and the next open starts empty.
 * - What it keeps: the birth ring (radiationIngest.js), `links`, the
 *   Parent_Table and the event list (radiationLinks.js), and the
 *   Track_Index (trackIndex.js), all re-exported here.
 * Display data only: it reads the deliveries and sends nothing.
 * @module sim/radiationStore
 */
import { onTrackDelivery } from '#sim/snapshotTick.js';
import { createRadiationStore, ingestRadiation } from '#sim/radiationIngest.js';
import { trackClock } from '#sim/rendererTracks.js';

export * from '#sim/radiationIngest.js';
export { EVENT_CAP, LINK_CAP, PARENT_CAP, eventList } from '#sim/radiationLinks.js';
export { trackOf } from '#sim/trackIndex.js';

/** @typedef {import('#sim/radiationIngest.js').RadiationStore} RadiationStore */

/** The reasons holding the store, the delivery unsubscribe, the store, and its listeners. */
const reasons = new Set();
let off = /** @type {(() => void) | null} */ (null);
let store = /** @type {RadiationStore | null} */ (null);
/** @type {Set<(s: RadiationStore) => void>} */
const listeners = new Set();

/**
 * The delivery listener: ingest at the Track_Renderer's fade clock (which
 * holds while paused, so a track's record is visible for track picking
 * exactly while it is drawn, task 13.22), then tell the listeners.
 * @param {any} d
 */
function onDelivery(d) {
  store ??= createRadiationStore();
  ingestRadiation(store, d, trackClock());
  for (const fn of listeners) fn(store);
}

/** Hold the store for `reason`: the first hold subscribes. @param {string} reason */
export function holdRadiationStore(reason) {
  reasons.add(reason);
  off ??= onTrackDelivery(onDelivery);
}

/** Release `reason`: the last release unsubscribes and drops the store. @param {string} reason */
export function releaseRadiationStore(reason) {
  reasons.delete(reason);
  if (reasons.size) return;
  off?.();
  [off, store] = [null, null];
}

/** The store while held and fed, else null. */
export const radiationStore = () => store;

/** Run `fn` after each delivery taken; returns the unsubscribe. @param {(s: RadiationStore) => void} fn */
export function onRadiationStore(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Subscribed, a store made, its ring made, the holders, and what it took (tests, live checks). */
export const radiationStoreStatus = () => ({
  subscribed: off !== null,
  allocated: store !== null,
  ring: Boolean(store?.ring),
  reasons: [...reasons],
  deliveries: store?.deliveries ?? 0,
  births: store?.total ?? 0,
});
