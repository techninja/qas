/**
 * Snapshot tick: listeners that run once per new Snapshot the page mirrors
 * (`stepPhysicsWasm` in wasmBridgeMirror.js calls `notifySnapshot` after it
 * copies a fresh Snapshot into SimState and the Observables cache). Readouts
 * such as the Energy_Readout subscribe here instead of polling on a timer of
 * their own; with the sim paused no Snapshot arrives and nothing runs.
 * @module sim/snapshotTick
 */

/** @type {Set<() => void>} */
const listeners = new Set();

/**
 * Run `fn` after every new Snapshot.
 * @param {() => void} fn
 * @returns {() => void} unsubscribe
 */
export function onSnapshot(fn) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Run the listeners (the Snapshot mirror, once per fresh Snapshot). A throwing listener is logged and skipped. */
export function notifySnapshot() {
  for (const fn of listeners) {
    try {
      fn();
    } catch (e) {
      console.warn('[qas] snapshot listener failed:', e);
    }
  }
}

/** Number of listeners (tests). */
export const snapshotListenerCount = () => listeners.size;
