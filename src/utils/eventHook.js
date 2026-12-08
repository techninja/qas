/**
 * A listener set for one UI event, in the style of `onAtomPlaced` and
 * `onAtomErased` (task 30): `on(fn)` adds a listener and returns its
 * unsubscribe; `emit(v)` calls each listener in the order added. A listener
 * that throws is logged and skipped, so one failure stops neither the
 * action that emitted nor the other listeners. The Tool hooks of task 32.2
 * (`onTrapGrab`, `onTrapRelease`, `trapToolPointers.js`; `onLaunch`,
 * `sandboxFieldAim.js`) are built on it, so those modules tell what
 * happened without importing who listens (the Tool_Channel's sounds).
 * @module utils/eventHook
 */

/**
 * @template T
 * @param {string} what  the warning a failing listener logs, e.g. '[aim] an onLaunch listener failed:'
 */
export function createHook(what) {
  /** @type {Set<(v: T) => void>} */
  const listeners = new Set();
  return {
    /**
     * Call `fn` on every emit.
     * @param {(v: T) => void} fn
     * @returns {() => void} unsubscribe
     */
    on(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    /** Tell every listener. @param {T} v */
    emit(v) {
      for (const fn of listeners) {
        try {
          fn(v);
        } catch (e) {
          console.warn(what, e);
        }
      }
    },
  };
}
