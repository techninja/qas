/**
 * Message port over a Sim_Worker (split from simClient.js).
 * Relative imports only, so node tests can drive it over `worker_threads`.
 * @module sim/simClientPort
 */

/**
 * @typedef {object} Port
 * @property {(m: any, transfer?: Transferable[]) => void} post
 * @property {(cb: (m: any) => void) => void} on
 * @property {() => void} [terminate]
 */

/**
 * Port over a browser `Worker` or a node `worker_threads` Worker.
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
    terminate: () => w.terminate(),
  };
}
