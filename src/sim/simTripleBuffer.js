/**
 * Triple buffer that carries Sim_Worker snapshots (split from simProtocol.js).
 * See simProtocol.js for the protocol. Relative imports only (worker scope).
 * @module sim/simTripleBuffer
 */
import { H } from './simProtocolLayout.js';

/** Byte size of the Int32 control block (padded to 64 bytes). */
const CTRL_BYTES = 64;
const C_SEQ = 0;
const C_LATEST = 1;
const C_HELD = 2;
const C_CAP = 3;

/**
 * Create a triple buffer over a new SharedArrayBuffer (or ArrayBuffer when
 * `shared` is false or SAB is unavailable).
 * @param {number} cap  Float64 capacity of each slot.
 * @param {boolean} [shared]
 */
export function createTripleBuffer(cap, shared = typeof SharedArrayBuffer !== 'undefined') {
  const bytes = CTRL_BYTES + 3 * cap * 8;
  const sab = shared ? new SharedArrayBuffer(bytes) : new ArrayBuffer(bytes);
  const ctrl = new Int32Array(sab, 0, CTRL_BYTES / 4);
  ctrl[C_LATEST] = -1;
  ctrl[C_HELD] = -1;
  ctrl[C_CAP] = cap;
  return sab;
}

/** @param {ArrayBufferLike} sab */
function views(sab) {
  const ctrl = new Int32Array(sab, 0, CTRL_BYTES / 4);
  const cap = ctrl[C_CAP];
  const slots = [0, 1, 2].map((k) => new Float64Array(sab, CTRL_BYTES + k * cap * 8, cap));
  const atomic = typeof SharedArrayBuffer !== 'undefined' && sab instanceof SharedArrayBuffer;
  const load = atomic ? (i) => Atomics.load(ctrl, i) : (i) => ctrl[i];
  const store = atomic ? (i, v) => Atomics.store(ctrl, i, v) : (i, v) => (ctrl[i] = v);
  return { ctrl, cap, slots, load, store };
}

/**
 * Writer side (worker). `write(len, fill)` gets a slot free of the reader,
 * lets `fill(f64)` write `len` values into it, and publishes it. Returns the
 * new sequence number, or -1 when `len` exceeds the capacity.
 * @param {ArrayBufferLike} sab
 */
export function tripleWriter(sab) {
  const v = views(sab);
  return {
    cap: v.cap,
    /** @param {number} len @param {(f64: Float64Array) => void} fill */
    write(len, fill) {
      if (len > v.cap) return -1;
      const latest = v.load(C_LATEST);
      const held = v.load(C_HELD);
      let k = 0;
      while (k === latest || k === held) k++;
      fill(v.slots[k]);
      const seq = v.load(C_SEQ) + 1;
      v.slots[k][H.SEQ] = seq;
      v.store(C_LATEST, k);
      v.store(C_SEQ, seq);
      return seq;
    },
  };
}

/**
 * Reader side (main thread). `read()` returns the latest complete snapshot
 * slot as a Float64Array view that stays valid until the next `read()`, or
 * null before the first publish.
 * @param {ArrayBufferLike} sab
 */
export function tripleReader(sab) {
  const v = views(sab);
  return {
    seq: () => v.load(C_SEQ),
    read() {
      for (;;) {
        const k = v.load(C_LATEST);
        if (k < 0) return null;
        v.store(C_HELD, k);
        if (v.load(C_LATEST) === k) return v.slots[k];
      }
    },
  };
}
