/**
 * Handles messages from the Sim_Worker on the main thread (split from simClient.js).
 * Relative imports only, so node tests can drive it over `worker_threads`.
 * @module sim/simClientInbox
 */
import { tripleReader } from './simProtocol.js';

/**
 * Apply one worker message to the client state `s`.
 * @param {any} s  Client state: pending, reader, posted, postedCount, stats,
 *   statsListeners, trackListeners, local, readyResolve, readyReject, isReady, onStage, shared.
 * @param {{ post: (m: any) => void }} port
 * @param {(msg: string) => void} onError
 * @param {any} m
 */
export function onWorkerMessage(s, port, onError, m) {
  switch (m?.type) {
    case 'booting': // the worker's modules loaded; the Wasm_Build is next (task 36.1)
      s.onStage?.('worker');
      break;
    case 'ready':
      s.isReady = true;
      s.local.config = m.status.config;
      s.local.configs = m.status.configs;
      s.local.align = m.status.align;
      s.stats = { status: m.status, products: {} };
      port.post({ type: 'transport', shared: s.shared });
      s.readyResolve(m.status);
      break;
    case 'reply': {
      const p = s.pending.get(m.rid);
      if (!p) break;
      s.pending.delete(m.rid);
      if (m.error !== undefined) p.reject(new Error(m.error));
      else p.resolve(m.value);
      break;
    }
    case 'sab':
      s.reader = tripleReader(m.sab);
      break;
    case 'snap':
      s.posted = new Float64Array(m.buf);
      s.postedCount++;
      port.post({ type: 'snapAck' });
      break;
    case 'tracks': // a snapshot's track blocks, every one in order (subatomic task 3.28)
      if (m.epoch !== s.epoch) break;
      for (const cb of s.trackListeners) cb(m);
      break;
    case 'stats':
      s.stats = { status: m.status, products: m.products };
      if (!s.local.configPending) {
        s.local.config = m.status.config;
        s.local.align = m.status.align;
      }
      for (const cb of s.statsListeners) cb(s.stats);
      break;
    case 'error':
      // Before `ready` the kernel did not start (task 36.1); a state without the flag keeps onError.
      if (s.isReady === false) s.readyReject?.(new Error(m.message));
      else onError(m.message);
      break;
    default:
  }
}
