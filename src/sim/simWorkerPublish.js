/**
 * Sim_Worker snapshot and stats publishing (split from simWorker.js).
 *
 * Snapshots go into a SharedArrayBuffer triple buffer when the page is
 * cross-origin isolated, or are posted as a transferable ArrayBuffer, one in
 * flight at a time. Either way the page reads only the newest snapshot, so
 * one published between two page frames is never read; a snapshot with
 * track vertices or Photon_Rays is therefore followed by a `tracks` message
 * with the same two blocks (`trackDelivery`, subatomic task 3.28), which the
 * ordered message channel delivers every one of. Since task 13.1 the
 * message is the Radiation_Delivery (`radiationDelivery`): it also carries
 * the Particle_Births and the Decay, Capture and Interaction_Events, and a
 * snapshot with any of them is followed by one. Relative imports only
 * (worker scope has no import map).
 * @module sim/simWorkerPublish
 */
import { H, createTripleBuffer, tripleWriter } from './simProtocol.js';
import { deliveryBuffers } from './simCoreEvents.js';

const PUBLISH_HZ = 60;
const STATS_HZ = 4;

/**
 * @param {ReturnType<typeof import('./simCore.js').createSimCore>} core
 * @param {{ post: (m: any, t?: Transferable[]) => void }} port
 * @param {() => number} now
 */
export function createPublisher(core, port, now) {
  const pub = {
    shared: false,
    /** @type {ReturnType<typeof tripleWriter> | null} */
    writer: null,
    snapInFlight: false,
    postSeq: 0,
    lastPublish: -Infinity,
    lastStats: -Infinity,
    dirty: true,
    /** Publish a snapshot (rate-limited unless forced). */
    publish(force = false) {
      const t = now();
      if (!force && t - pub.lastPublish < 1000 / PUBLISH_HZ) return;
      if (!pub.shared && pub.snapInFlight && !force) return;
      const { len, fill, tracks } = core.snapshot();
      if (pub.shared) {
        if (!pub.writer || len > pub.writer.cap) {
          const sab = createTripleBuffer(Math.max(4096, len * 2), true);
          pub.writer = tripleWriter(sab);
          port.post({ type: 'sab', sab });
        }
        pub.writer.write(len, fill);
      } else {
        const f = new Float64Array(len);
        fill(f);
        f[H.SEQ] = ++pub.postSeq;
        pub.snapInFlight = true;
        port.post({ type: 'snap', buf: f.buffer }, [f.buffer]);
      }
      // Every snapshot's track blocks, births and events, in order, on the message channel (3.28, 13.1).
      if (tracks) port.post({ type: 'tracks', ...tracks }, deliveryBuffers(tracks));
      pub.lastPublish = t;
      pub.dirty = false;
    },
    /** Post status and products (rate-limited unless forced). */
    stats(force = false) {
      const t = now();
      if (!force && t - pub.lastStats < 1000 / STATS_HZ) return;
      pub.lastStats = t;
      port.post({ type: 'stats', status: core.status(), products: core.products() });
    },
    /** The page acknowledged the posted snapshot. */
    ack() {
      pub.snapInFlight = false;
      if (pub.dirty) pub.publish();
    },
    /** Switch transport (SharedArrayBuffer or postMessage) and republish. */
    setTransport(shared) {
      pub.shared = Boolean(shared) && typeof SharedArrayBuffer !== 'undefined';
      pub.writer = null;
      pub.snapInFlight = false;
      pub.publish(true);
    },
  };
  return pub;
}
