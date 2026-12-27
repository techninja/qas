/**
 * Bitwise row helpers of the parity scripts (moved out of `composition.js`
 * in subatomic-expansion task 3.2; `composition.js` re-exports them). A row
 * is an array of f64 values: a Composition_Event, an Energy-ledger row, a
 * Decay_Event. Rows compare on their bits, so NaN equals NaN and −0 differs
 * from 0, and they cross a JSON hand-off as hex bit strings.
 * @module scripts/parity/rows
 */

/** The 64 bits of a number as hex, so NaN equals NaN and −0 differs from 0. */
const bits = (/** @type {number} */ x) =>
  new BigUint64Array(new Float64Array([x]).buffer)[0].toString(16);
/** Canonical NaN: a NaN read back from text and the kernel's NaN compare equal. */
const key = (/** @type {number[][]} */ rows) =>
  JSON.stringify(rows.map((r) => r.map((x) => (Number.isNaN(x) ? 'NaN' : bits(x)))));
/** True when two row lists are bitwise equal (NaN = NaN). */
export const sameRows = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) =>
  key(a) === key(b);
/** Rows as hex bit strings, for a JSON hand-off that keeps NaN and −0. @param {number[][]} rows */
export const encodeRows = (rows) => rows.map((r) => r.map(bits));
/** The rows `encodeRows` wrote. @param {string[][]} rows */
export const decodeRows = (rows) =>
  rows.map((r) => r.map((h) => new Float64Array(new BigUint64Array([BigInt(`0x${h}`)]).buffer)[0]));
/**
 * Rows of `stride` values from a flat kernel array (`wasm_comp_events`,
 * `wasm_decay_log`). @param {ArrayLike<number>} flat @param {number} stride
 */
export const chunkRows = (flat, stride) =>
  Array.from({ length: Math.floor(flat.length / stride) }, (_, k) =>
    Array.from(flat).slice(k * stride, (k + 1) * stride),
  );
