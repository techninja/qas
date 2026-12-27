/**
 * Message port over a Sim_Worker (split from simClient.js).
 * Relative imports only, so node tests can drive it over `worker_threads`.
 * @module sim/simClientPort
 */

/**
 * @typedef {object} Port
 * @property {(m: any, transfer?: Transferable[]) => void} post
 * @property {(cb: (m: any) => void) => void} on
 * @property {(cb: (e: Error) => void) => void} [fail]  the Worker failed: a script that did
 *   not load or threw, or a message that could not be read
 * @property {() => void} [terminate]
 */

/**
 * Port over a browser `Worker` or a node `worker_threads` Worker. Only the browser port
 * forwards the Worker's `error` and `messageerror` (canvas-first-ui task 36.1); the node port
 * is unchanged, so an uncaught worker error still ends a node run.
 * @param {any} w
 * @returns {Port}
 */
export function workerPort(w) {
  if (typeof w.on === 'function') {
    return {
      post: (m, t) => w.postMessage(m, t),
      on: (cb) => w.on('message', cb),
      terminate: () => w.terminate(),
    };
  }
  return {
    post: (m, t) => w.postMessage(m, t ?? []),
    on: (cb) => w.addEventListener('message', (e) => cb(e.data)),
    fail: (cb) => {
      const why = (/** @type {any} */ e) => e?.message || 'the simulation worker did not load';
      w.addEventListener('error', (e) => cb(new Error(why(e))));
      w.addEventListener('messageerror', () => cb(new Error('a worker message could not be read')));
    },
    terminate: () => w.terminate(),
  };
}
