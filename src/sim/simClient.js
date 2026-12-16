/**
 * Main-thread API of the Sim_Worker. Every user interaction becomes a
 * message; the worker applies it at the next frame boundary (or at
 * `atFrame`). The renderer reads only `latest()`, the newest complete
 * snapshot, so it never calls the kernel and never waits for the sim.
 *
 * Transport: when the page is cross-origin isolated, snapshots arrive in a
 * SharedArrayBuffer triple buffer (`simProtocol.js`); otherwise the worker
 * posts one transferable ArrayBuffer at a time and this client acks it.
 *
 * Worker messages are handled in `simClientInbox.js`, the controls facade
 * is `simClientProxy.js`, the port adapter `simClientPort.js`.
 * Relative imports only, so node tests can drive it over `worker_threads`.
 * @module sim/simClient
 */
import { decodeSnapshot } from './simProtocol.js';
import { onWorkerMessage } from './simClientInbox.js';
import { createKernelProxy } from './simClientProxy.js';
export { workerPort } from './simClientPort.js';

/** @typedef {import('./simClientPort.js').Port} Port */

/** Commands that start a new epoch in the worker (snapshots of older epochs are stale). */
const EPOCH_CMDS = new Set(['init', 'loadScene', 'clear']);

/**
 * @param {Port} port
 * @param {{ shared?: boolean, onError?: (msg: string) => void, onStage?: (key: string) => void }} [opts]
 *   `shared`: use the SharedArrayBuffer transport (default: `crossOriginIsolated`).
 *   `onStage`: Boot_Stage report, `worker` on the worker's `booting` (canvas-first-ui task 36.1).
 *   `ready` rejects when the port's Worker fails (`error`, `messageerror`) or the worker posts
 *   an `error` before `ready`; after `ready` those go to `onError`.
 */
export function createSimClient(port, opts = {}) {
  const onError = opts.onError ?? ((m) => console.warn('[simClient]', m));
  const s = {
    shared:
      opts.shared ??
      (typeof SharedArrayBuffer !== 'undefined' && Boolean(globalThis.crossOriginIsolated)),
    seq: 0,
    reqId: 0,
    epoch: 0,
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
    pending: new Map(),
    /** @type {ReturnType<typeof import('./simProtocol.js').tripleReader> | null} */
    reader: null,
    /** @type {Float64Array | null} */
    posted: null,
    postedCount: 0,
    /** Last stats message from the worker. */
    stats: {
      status: /** @type {any} */ (null),
      products: /** @type {Record<string, number>} */ ({}),
    },
    /** @type {Set<(s: any) => void>} */
    statsListeners: new Set(),
    /** @type {Set<(d: import('./simCoreTracks.js').TrackDelivery) => void>} */
    trackListeners: new Set(),
    local: { config: '', configs: /** @type {string[]} */ ([]), align: false, configPending: 0 },
    /** @type {(s: any) => void} */
    readyResolve: () => {},
    /** @type {(e: Error) => void} */
    readyReject: () => {},
    /** Whether the worker has posted `ready`. */
    isReady: false,
    onStage: opts.onStage,
  };
  const ready = new Promise((res, rej) =>
    Object.assign(s, { readyResolve: res, readyReject: rej }),
  );
  port.on((m) => onWorkerMessage(s, port, onError, m));
  port.fail?.((e) => (s.isReady ? onError(e.message) : s.readyReject(e)));

  /**
   * Fire-and-forget command. Returns its sequence number.
   * @param {string} type @param {Record<string, any>} [args] @param {{ atFrame?: number }} [o]
   */
  function send(type, args = {}, o = {}) {
    const m = { ...args, type, seq: ++s.seq };
    if (o.atFrame !== undefined) m.atFrame = o.atFrame;
    if (EPOCH_CMDS.has(type)) s.epoch++;
    port.post(m);
    return m.seq;
  }

  /**
   * Command with a reply.
   * @param {string} type @param {Record<string, any>} [args] @param {{ atFrame?: number }} [o]
   * @returns {Promise<any>}
   */
  function request(type, args = {}, o = {}) {
    const rid = ++s.reqId;
    return new Promise((resolve, reject) => {
      s.pending.set(rid, { resolve, reject });
      send(type, { ...args, rid }, o);
    });
  }

  /**
   * Newest complete snapshot of the current epoch, or null. Typed arrays in
   * the result are views valid until the next `latest()` call.
   */
  function latest() {
    const f = s.reader ? s.reader.read() : s.posted;
    if (!f) return null;
    const snap = decodeSnapshot(f);
    return snap.epoch === s.epoch ? snap : null;
  }

  const local = s.local;
  return {
    ready,
    send,
    request,
    latest,
    /** Controls-shaped facade over the client, for `createControls` (wasmBridgeControls.js). */
    kernelProxy: () => createKernelProxy({ send, request, onError, local }),
    /** Transport in use. */
    shared: () => Boolean(s.reader),
    /** Posted snapshots received (fallback transport). */
    postedCount: () => s.postedCount,
    /** Epoch the next accepted snapshot must carry. */
    epoch: () => s.epoch,
    /** Last `{status, products}` stats message. */
    stats: () => s.stats,
    /** @param {(s: any) => void} cb */
    onStats: (cb) => (s.statsListeners.add(cb), () => s.statsListeners.delete(cb)),
    /** Every Track_Delivery of the current epoch, in order (task 3.28). @param {(d: any) => void} cb */
    onTracks: (cb) => (s.trackListeners.add(cb), () => s.trackListeners.delete(cb)),
    configs: () => local.configs.slice(),
    config: () => local.config,
    align: () => local.align,
    pause: (on) => send('pause', { on: Boolean(on) }),
    step: (n = 1) => request('step', { n }),
    /**
     * Queue Composition_API op `op` (`+e -e +p -p +n -n`) on atom `id`; resolves `'ok'` or the
     * reason, or with `why` `{ result, hint }` (simCoreCompCmds.js `tickle`).
     */
    tickle: (id, op, why = false) => request('tickle', why ? { id, op, why: true } : { id, op }),
    /** Z_Placement (simCoreAddAtomZ.js): `{ seq, reply }`, the Command's seq and its `{ slot, code }`. */
    addAtomZ: (cmd, o = {}) => ({ reply: request('addAtomZ', cmd, o), seq: s.seq }),
    /** Turn the Subatomic_Layer on or off until the next load; returns the command's seq. */
    setSubatomic: (on) => send('subatomic', { on: Boolean(on) }),
    /** @param {number} value  Speed multiplier of 60 steps/s; Infinity = unlimited. */
    setSpeed: (value) => send('speed', { value: Number.isFinite(value) ? value : null }),
    terminate: () => port.terminate?.(),
  };
}
