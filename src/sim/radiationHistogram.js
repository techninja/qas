/**
 * The Energy_Histogram's accumulator (subatomic-expansion task 13.18; Req
 * 45.1–45.4, 45.9; design Component 26 "Energy_Histogram"). Pure: it reads
 * the Radiation_Analysis store's birth ring (`radiationIngest.js`) and
 * keeps the counts of the births in the Analysis_Window.
 *
 * - Bins: k = ⌊100·log₁₀(E / 1 meV)⌋ for E in [1 meV, 100 MeV), bins
 *   0–1099 per kind, each [`binLow(k)`, `binHigh(k)`), with an underflow
 *   and an overflow count per kind. `binOf` agrees with those edges exactly,
 *   so the index is non-decreasing in energy.
 * - Window: the births whose frame is above `windowFloor`: now − 600 or
 *   now − 3600 frames (10 s or 60 s at 1×), or the frame the panel opened
 *   at (the whole store once it holds a later epoch). It is kept
 *   incrementally over the ring's absolute indices: `head` the next birth
 *   to add, `tail` the oldest counted. When the ring overwrote a counted
 *   birth the window is rebuilt from what the ring holds and `shortened`
 *   says that births beyond 65 536 were lost from it.
 * - Freeze: a frozen sync changes nothing. A pause steps no frame, so `now`
 *   and the ring hold and so do the counts.
 * - Per cell (kind, bin) it keeps the births of each Parent_Table entry and
 *   their summed energy; per parent, the births of each kind. The line
 *   labels and endpoint ticks read them (radiationHistogramLines.js).
 * @module sim/radiationHistogram
 */
import { BIRTH_CAP, BIRTH_FIELDS, KIND_COUNT, RING_F } from '#sim/radiationIngest.js';

/** Bins per decade, the range (keV) and the bins per kind. */
export const BINS_PER_DECADE = 100;
export const [E_MIN_KEV, E_MAX_KEV] = [1e-6, 1e5];
export const N_BINS = 1100;

/** The lower edge of bin `k`, keV. @param {number} k */
export const binLow = (k) => E_MIN_KEV * 10 ** (k / BINS_PER_DECADE);
/** The upper edge of bin `k` (exclusive), keV. @param {number} k */
export const binHigh = (k) => (k + 1 >= N_BINS ? E_MAX_KEV : binLow(k + 1));

/** The bin of `keV`: 0 … N_BINS − 1, −1 below 1 meV (or not a number), N_BINS from 100 MeV. */
export function binOf(/** @type {number} */ keV) {
  if (!(keV >= E_MIN_KEV)) return -1;
  if (keV >= E_MAX_KEV) return N_BINS;
  let k = Math.min(N_BINS - 1, Math.max(0, Math.floor(BINS_PER_DECADE * (Math.log10(keV) + 6))));
  if (keV < binLow(k)) k--;
  else if (keV >= binHigh(k)) k++;
  return k;
}

/**
 * @typedef {{ counts: Int32Array, sums: Float64Array, under: Int32Array, over: Int32Array,
 *   totals: Int32Array, cells: Map<number, Map<number, number>>, byParent: Map<number, Int32Array>,
 *   store: any, epoch: number, key: string, head: number, tail: number, floor: number,
 *   shortened: boolean }} Histogram
 * @typedef {{ frames: number, since: { epoch: number, frame: number }, now: number,
 *   frozen?: boolean }} HistogramWindow
 */

/** An empty histogram. @returns {Histogram} */
export function createHistogram() {
  const [n, k] = [KIND_COUNT * N_BINS, KIND_COUNT];
  const [counts, sums, under, over, totals] = [new Int32Array(n), new Float64Array(n), new Int32Array(k), new Int32Array(k), new Int32Array(k)]; // prettier-ignore
  const at = { store: null, epoch: NaN, key: '', head: 0, tail: 0, floor: -Infinity };
  return { counts, sums, under, over, totals, cells: new Map(), byParent: new Map(), ...at, shortened: false }; // prettier-ignore
}

/** Forget every count and start over store `s` at its absolute birth `a`. @param {Histogram} h */
function reset(h, /** @type {any} */ s, key = '', a = 0) {
  for (const x of [h.counts, h.sums, h.under, h.over, h.totals]) x.fill(0);
  [h.cells, h.byParent].forEach((m) => m.clear());
  Object.assign(h, { store: s, epoch: s ? s.epoch : NaN, key, head: a, tail: a, shortened: false });
}

/** The ring offset of the store's absolute birth index `a`. @param {any} s @param {number} a */
const offset = (s, a) => ((((a - s.total + s.head) % BIRTH_CAP) + BIRTH_CAP) % BIRTH_CAP) * BIRTH_FIELDS; // prettier-ignore
/** The frame of absolute birth `a`. @param {any} s @param {number} a */
const frameAt = (s, a) => s.ring[offset(s, a) + RING_F.FRAME];

/** Count (`sign` 1) or uncount (−1) absolute birth `a` of store `s`. @param {Histogram} h */
function tally(h, s, /** @type {number} */ a, /** @type {number} */ sign) {
  const o = offset(s, a);
  const [kind, keV, parent] = [s.ring[o + RING_F.KIND], s.ring[o + RING_F.KEV], s.ring[o + RING_F.PARENT]]; // prettier-ignore
  if (!(Number.isInteger(kind) && kind >= 0 && kind < KIND_COUNT)) return;
  h.totals[kind] += sign;
  let per = h.byParent.get(parent);
  if (!per) h.byParent.set(parent, (per = new Int32Array(KIND_COUNT)));
  per[kind] += sign;
  const b = binOf(keV);
  if (b < 0 || b >= N_BINS) return void ((b < 0 ? h.under : h.over)[kind] += sign);
  const cell = kind * N_BINS + b;
  h.counts[cell] += sign;
  h.sums[cell] = h.counts[cell] ? h.sums[cell] + sign * keV : 0; // no rounding left in an empty cell
  let m = h.cells.get(cell);
  if (!m) h.cells.set(cell, (m = new Map()));
  const n = (m.get(parent) ?? 0) + sign;
  if (n) m.set(parent, n);
  else if (m.delete(parent) && !m.size) h.cells.delete(cell);
}

/**
 * The frame the window starts after: births at or below it are outside.
 * @param {HistogramWindow} w @param {any} s  the store
 */
export function windowFloor(w, s) {
  if (Number.isFinite(w.frames)) return w.now - w.frames;
  return s && s.epoch === w.since.epoch ? w.since.frame : -Infinity;
}

/** The key of the window's definition: a change rebuilds it. @param {HistogramWindow} w */
const keyOf = (w) => `${w.frames}:${w.since.epoch}:${w.since.frame}`;

/**
 * Bring `h` to the window `w` over store `s` (null: no data). Returns true
 * when the counts changed. A frozen window changes nothing (Req 45.3).
 * @param {Histogram} h @param {any} s @param {HistogramWindow} w
 */
export function syncHistogram(h, s, w) {
  if (w.frozen) return false;
  if (!s) {
    const had = h.store !== null || h.head > h.tail;
    reset(h, null);
    return had;
  }
  const [first, floor, key] = [s.total - s.count, windowFloor(w, s), keyOf(w)];
  let changed = false;
  if (h.store !== s || h.epoch !== s.epoch || h.key !== key || s.total < h.head || h.tail < first) {
    changed = h.head > h.tail || h.store !== s;
    let a = first;
    while (a < s.total && frameAt(s, a) <= floor) a++;
    reset(h, s, key, a);
  }
  for (; h.head < s.total; h.head++, changed = true) tally(h, s, h.head, 1);
  for (; h.tail < h.head && frameAt(s, h.tail) <= floor; h.tail++, changed = true) tally(h, s, h.tail, -1); // prettier-ignore
  h.floor = floor;
  h.shortened = s.total > s.count && h.tail === first && h.tail < h.head;
  return changed;
}

/**
 * True when a sync would change the counts: births not yet added, a
 * counted birth that left the window, or another store or epoch. Cheap, so
 * it can run on every Snapshot.
 * @param {Histogram} h @param {any} s @param {HistogramWindow} w
 */
export function histogramStale(h, s, w) {
  if (w.frozen) return false;
  if (!s) return h.store !== null;
  if (h.store !== s || h.epoch !== s.epoch || h.key !== keyOf(w) || h.head !== s.total) return true;
  return h.tail < h.head && frameAt(s, h.tail) <= windowFloor(w, s);
}

/** The births in the window: all kinds, binned or not. @param {Histogram} h */
export const windowTotal = (h) => h.totals.reduce((a, n) => a + n, 0);
