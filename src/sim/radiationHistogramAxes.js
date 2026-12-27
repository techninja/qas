/**
 * The Energy_Histogram's axes (subatomic-expansion task 13.18; Req 45.5;
 * design Component 26 "Draw"). Pure layout, so node tests check it:
 * - Energy: log₁₀ E, fitted to the whole decades that hold the shown
 *   kinds' counts and endpoint ticks, at least `MIN_DECADES` of them inside
 *   1 meV – 100 MeV (1 keV – 10 MeV with nothing to show).
 * - Steps: adjacent bins merged so that a drawn step is at least
 *   `MIN_STEP_PX` wide; a merged step holds the sum of its bins.
 * - Counts: linear from 0 to a 1-2-5 top, or logarithmic from ½ (so a
 *   single count shows) to the next power of ten.
 * - Labels: placed in up to `LABEL_ROWS` rows over their energies.
 * @module sim/radiationHistogramAxes
 */
import { BINS_PER_DECADE, N_BINS } from '#sim/radiationHistogram.js';
import { KIND_COUNT } from '#sim/radiationIngest.js';
import { energyText } from '#sim/particlePalette.js';

/** The fewest decades shown, the range ends (log₁₀ keV), the narrowest step (CSS px). */
export const [MIN_DECADES, LOG_LO, LOG_HI, MIN_STEP_PX] = [3, -6, 5, 2];
/** The decades shown when nothing is counted: 1 keV to 10 MeV. */
export const EMPTY_DECADES = Object.freeze([0, 4]);
/** The log axis's bottom: half a count. */
export const LOG_FLOOR = 0.5;

/**
 * `[d0, d1]`, the whole decades (log₁₀ keV) holding the counts of the
 * shown kinds and their endpoint ticks, widened to MIN_DECADES.
 * @param {import('#sim/radiationHistogram.js').Histogram} h @param {boolean[]} shown
 * @param {{ kind: number, bin: number }[]} [ticks]
 * @returns {[number, number]}
 */
export function decadeRange(h, shown, ticks = []) {
  const bins = ticks.filter((t) => shown[t.kind] && t.bin >= 0 && t.bin < N_BINS).map((t) => t.bin);
  for (let k = 0; k < KIND_COUNT; k++) {
    const row = h.counts.subarray(k * N_BINS, (k + 1) * N_BINS);
    if (shown[k])
      bins.push(
        row.findIndex((n) => n > 0),
        row.findLastIndex((n) => n > 0),
      );
  }
  const [lo, hi] = [Math.min(...bins.filter((x) => x >= 0)), Math.max(...bins)];
  if (!(lo <= hi)) return [...EMPTY_DECADES];
  let [d0, d1] = [LOG_LO + Math.floor(lo / BINS_PER_DECADE), LOG_LO + Math.floor(hi / BINS_PER_DECADE) + 1]; // prettier-ignore
  while (d1 - d0 < MIN_DECADES) {
    const up = d0 <= LOG_LO || (d1 < LOG_HI && (d1 - d0) % 2 === 1);
    if (up) d1++;
    else d0--;
  }
  return [d0, d1];
}

/** Bins merged into one drawn step over `nb` bins on `px` CSS px. */
export const mergeFactor = (/** @type {number} */ nb, /** @type {number} */ px) =>
  Math.max(1, Math.ceil((MIN_STEP_PX * nb) / Math.max(1, px)));

/**
 * The steps of `kind` from bin `b0` over `nb` bins, `m` bins each: their summed counts.
 * @param {import('#sim/radiationHistogram.js').Histogram} h
 * @param {number} kind @param {number} b0 @param {number} nb @param {number} m
 */
export function steps(h, kind, b0, nb, m) {
  const out = new Float64Array(Math.ceil(nb / m));
  for (let i = 0; i < nb; i++) out[Math.floor(i / m)] += h.counts[kind * N_BINS + b0 + i];
  return out;
}

/** 1, 2 or 5 × 10ⁿ at or above `v` (at least 1). @param {number} v */
export function niceTop(v) {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
  return [1, 2, 5, 10].map((f) => f * p).find((t) => t >= v) ?? 10 * p;
}

/**
 * The count axis up to `max`: its top, the height fraction of a count, and
 * the counts to label.
 * @param {number} max @param {boolean} log
 * @returns {{ top: number, y: (c: number) => number, ticks: number[] }}
 */
export function countScale(max, log) {
  if (!log) {
    const top = niceTop(max);
    return { top, y: (c) => c / top, ticks: [0, top / 2, top] };
  }
  const top = 10 ** Math.max(1, Math.ceil(Math.log10(Math.max(1, max))));
  const span = Math.log10(top / LOG_FLOOR);
  const ticks = [];
  for (let c = 1; c <= top; c *= 10) ticks.push(c);
  const y = (/** @type {number} */ c) => (c > 0 ? Math.log10(Math.max(c, LOG_FLOOR) / LOG_FLOOR) / span : 0); // prettier-ignore
  return { top, y, ticks };
}

/** A decade's axis label: "1 meV", "10 keV", "100 MeV". @param {number} d  log₁₀ keV */
export const decadeText = (d) => energyText(10 ** d * 1e3);

/** The label rows above the plot. */
export const LABEL_ROWS = 3;
/**
 * Place labels `{ x, w }` (centre and width, CSS px), left to right, on a
 * canvas `width` wide: each gets its left edge and the first row where it
 * clears the last label by 4 px, or −1 when no row has room.
 * @param {{ x: number, w: number }[]} items @param {number} width
 */
export function labelRows(items, width) {
  const ends = Array(LABEL_ROWS).fill(-Infinity);
  return items.map(({ x, w }) => {
    const left = Math.min(Math.max(0, x - w / 2), Math.max(0, width - w));
    const row = ends.findIndex((e) => e + 4 <= left);
    if (row >= 0) ends[row] = left + w;
    return { left, row };
  });
}
