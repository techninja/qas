/**
 * Fixed-capacity Float64 ring buffer for per-frame plot series (T, E_tot).
 * Allocation-free after creation: push and ordered reads reuse storage.
 * @module sim/ringBuffer
 */

/**
 * @typedef {object} RingBuffer
 * @property {number} capacity Maximum number of retained values.
 * @property {number} length Number of values currently held (≤ capacity).
 * @property {(x: number) => void} push Append a value, evicting the oldest when full.
 * @property {(i: number) => number} at Value at index i, oldest = 0; NaN if out of range.
 * @property {(out?: Float64Array) => Float64Array} toArray Copy values oldest → newest into `out`.
 * @property {() => void} clear Drop all values.
 */

/**
 * Create a ring buffer backed by a `Float64Array(capacity)`.
 * @param {number} [capacity=300]
 * @returns {RingBuffer}
 */
export function createRingBuffer(capacity = 300) {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError(`ring buffer capacity must be a positive integer, got ${capacity}`);
  }
  const data = new Float64Array(capacity);
  let head = 0; // next write slot
  let count = 0;

  return {
    capacity,
    get length() {
      return count;
    },
    push(x) {
      data[head] = x;
      head = (head + 1) % capacity;
      if (count < capacity) count++;
    },
    at(i) {
      if (!Number.isInteger(i) || i < 0 || i >= count) return NaN;
      return data[(head - count + i + capacity) % capacity];
    },
    toArray(out = new Float64Array(count)) {
      const n = Math.min(count, out.length);
      const start = (head - count + capacity) % capacity;
      for (let i = 0; i < n; i++) out[i] = data[(start + i) % capacity];
      return out;
    },
    clear() {
      head = 0;
      count = 0;
    },
  };
}
