/**
 * Snapshot tick: listeners that run once per new Snapshot the page mirrors
 * (`stepPhysicsWasm` in wasmBridgeMirror.js calls `notifySnapshot` after it
 * copies a fresh Snapshot into SimState and the Observables cache). Readouts
 * such as the Energy_Readout subscribe here instead of polling on a timer of
 * their own; with the sim paused no Snapshot arrives and nothing runs.
 * @module sim/snapshotTick
 */

/** @typedef {(snap?: import('#sim/simProtocolDecode.js').Snapshot) => void} SnapshotListener */

/** @type {Set<SnapshotListener>} */
const listeners = new Set();

/**
 * Run `fn` after every new Snapshot; it receives that Snapshot (read it
 * synchronously: its arrays are views into the shared buffer).
 * @param {SnapshotListener} fn
 * @returns {() => void} unsubscribe
 */
export function onSnapshot(fn) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Run the listeners (the Snapshot mirror, once per fresh Snapshot, passing
 * it). A throwing listener is logged and skipped.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} [snap]
 */
export function notifySnapshot(snap) {
  for (const fn of listeners) {
    try {
      fn(snap);
    } catch (e) {
      console.warn('[qas] snapshot listener failed:', e);
    }
  }
}

/** Number of listeners (tests). */
export const snapshotListenerCount = () => listeners.size;

/** @typedef {(d: import('#sim/simCoreTracks.js').TrackDelivery) => void} TrackListener */
/** @type {Set<TrackListener>} */
const trackListeners = new Set();

/**
 * Run `fn` for every Track_Delivery (subatomic task 3.28): the track
 * vertices and Photon_Rays of each Snapshot the worker published, every one
 * in order, including a Snapshot the newest-only mirror above never read.
 * The Track_Buffer and the Geiger_Counter read their vertices here, so none
 * is lost. While the Subatomic_Layer is off only a firing frame's
 * photolysis hits arrive (task 15.8), with every other block empty.
 * @param {TrackListener} fn
 * @returns {() => void} unsubscribe
 */
export function onTrackDelivery(fn) {
  trackListeners.add(fn);
  return () => void trackListeners.delete(fn);
}

/** Number of Track_Delivery listeners (tests: the Radiation_Analysis store's hold rule). */
export const trackListenerCount = () => trackListeners.size;

/**
 * Run the Track_Delivery listeners (the client's `onTracks`, wired at boot
 * in wasmBridge.js); a throwing listener is logged and skipped.
 * @param {import('#sim/simCoreTracks.js').TrackDelivery} d
 */
export function notifyTrackDelivery(d) {
  for (const fn of trackListeners) {
    try {
      fn(d);
    } catch (e) {
      console.warn('[qas] track delivery listener failed:', e);
    }
  }
}
