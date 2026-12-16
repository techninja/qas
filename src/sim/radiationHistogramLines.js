/**
 * The Energy_Histogram's line labels, β endpoint ticks and Illustrative_Markers
 * (subatomic-expansion task 13.18; Req 45.6, 45.7; design Component 26
 * "Labels", "Illustrative"). Pure, over a synced histogram
 * (radiationHistogram.js) and the store's Parent_Table (radiationLinks.js).
 *
 * - Line: a local maximum of a kind with at least `MIN_LINE` counts and
 *   `SHARP` times the median of each side band (bins 3–8 away, so neither
 *   a continuum's bumps nor its edge count), at least half of whose births
 *   (with its two neighbours') share one parent. It takes that parent's
 *   label and their mean energy: "²¹⁰Po α 5.30 MeV", "n + ¹H → ²H γ
 *   2223.2 keV", "e⁺e⁻ annihilation 511.0 keV" (m_ec², no parent event),
 *   "α 5.49 MeV (source or beam)" (no parent event). A decay's own β
 *   particle makes a continuum, never a line.
 * - Endpoint tick: each β⁻ or β⁺ parent with its β particle in the window,
 *   at q_kev − level_kev of its Decay_Events ("³H endpoint 18.59 keV").
 * - Illustrative (Req 45.7): a parent Decay_Event with `DF_ILLUSTRATIVE`
 *   (a Full_Tier-only nuclide, or liquid-drop masses in a breakup), or a
 *   Capture_Event whose photons split E* by illustrative draws (`CXF_SPLIT`).
 *   It marks the line or tick, and each kind's series (`illustrativeKinds`).
 * @module sim/radiationHistogramLines
 */
import { DECAY_COLUMNS, DECAY_FLAGS } from '#sim/simCoreDecayCmds.js';
import { CAPTURE_COLUMNS, CAPTURE_FLAGS } from '#sim/simCoreCaptureCmds.js';
import { INTERACT_COLUMNS, INTERACT_TYPES } from '#sim/simCoreParticleCmds.js';
import { M_E_KEV } from '#sim/radiationSources.js';
import { nuclideText } from '#sim/nuclideFormat.js';
import { energyText } from '#sim/particlePalette.js';
import { KIND_COUNT } from '#sim/radiationIngest.js';
import { N_BINS, binOf } from '#sim/radiationHistogram.js';
import { KIND_STYLES } from '#sim/radiationHistogramKinds.js';

/** A line's fewest counts, its height over the side bands, their bins, and the m_ec² tolerance (keV) of an annihilation line. */
export const [MIN_LINE, SHARP, SIDE_NEAR, SIDE_FAR, ANNIHILATION_KEV] = [5, 3, 3, 8, 0.05];

const col = (/** @type {readonly string[]} */ c, /** @type {string[]} */ k) => Object.fromEntries(k.map((x) => [x, c.indexOf(x)])); // prettier-ignore
const D = col(DECAY_COLUMNS, ['z0', 'n0', 'mode', 'q_kev', 'level_kev']);
const C = col(CAPTURE_COLUMNS, ['kind', 'z0', 'n0', 'z1', 'n1']);
const I = col(INTERACT_COLUMNS, ['type']);
/** Decay mode codes of β⁻ and β⁺, and the kind each emits. */
const BETA = new Map([[1, 1], [2, 2]]); // prettier-ignore

/**
 * @typedef {import('#sim/radiationLinks.js').ParentEntry} ParentEntry
 * @typedef {{ kind: number, bin: number, keV: number, count: number, parent: number,
 *   text: string, illustrative: boolean }} HistogramLine
 * @typedef {{ kind: number, bin: number, keV: number, parent: number, text: string,
 *   illustrative: boolean }} EndpointTick
 */

/** "5.30 MeV" (α, or 10 MeV and up), "1274.5 keV", "18.59 keV", "25.7 meV". */
export function energyLabel(/** @type {number} */ keV, kind = -1) {
  if (keV >= 1e4 || (kind === 3 && keV >= 1e3)) return `${(keV / 1e3).toFixed(2)} MeV`;
  if (keV >= 100) return `${keV.toFixed(1)} keV`;
  if (keV >= 1) return `${keV.toPrecision(4)} keV`;
  return energyText(keV * 1e3);
}

/** True when the energies of `e`'s births are illustrative. @param {ParentEntry | null | undefined} e */
export function illustrativeParent(e) {
  if (!e) return false;
  if (e.type === 'decay') return (e.flags & DECAY_FLAGS.ILLUSTRATIVE) !== 0;
  return e.type === 'capture' && (e.flags & CAPTURE_FLAGS.SPLIT) !== 0;
}

/**
 * The label of a line of `kind` at `keV` from parent `e` (null: no parent event).
 * @param {number} kind @param {ParentEntry | null} e @param {number} keV
 */
export function lineText(kind, e, keV) {
  const [g, en] = [KIND_STYLES[kind].glyph, energyLabel(keV, kind)];
  if (!e) return kind === 0 && Math.abs(keV - M_E_KEV) <= ANNIHILATION_KEV ? `e⁺e⁻ annihilation ${en}` : `${g} ${en} (source or beam)`; // prettier-ignore
  const r = e.row;
  if (e.type === 'decay') return `${nuclideText(r[D.z0], r[D.n0])} ${g} ${en}`;
  const by = r[C.kind] === 5 ? 'p' : 'n';
  if (e.type === 'capture') return `${by} + ${nuclideText(r[C.z0], r[C.n0])} → ${nuclideText(r[C.z1], r[C.n1])} ${g} ${en}`; // prettier-ignore
  return `${INTERACT_TYPES[r[I.type]] ?? 'interaction'} ${g} ${en}`;
}

/** The higher of the medians of the two side bands of bin `b` in `row` (a kind's counts). */
function sideLevel(/** @type {Int32Array} */ row, /** @type {number} */ b) {
  const n = SIDE_FAR - SIDE_NEAR + 1;
  const median = (/** @type {number} */ dir) => {
    const v = Array.from({ length: n }, (_, i) => row[b + dir * (SIDE_NEAR + i)] ?? 0).sort((x, y) => x - y); // prettier-ignore
    return (v[n / 2 - 1] + v[n / 2]) / 2;
  };
  return Math.max(median(-1), median(1));
}

/**
 * Over bin `b` of `kind` and its neighbours: the parent with the most
 * births, its births, all their births and their summed energy.
 * @param {import('#sim/radiationHistogram.js').Histogram} h @param {number} kind @param {number} b
 */
function dominant(h, kind, b) {
  const by = new Map();
  let sum = 0;
  for (let k = Math.max(0, b - 1); k <= Math.min(N_BINS - 1, b + 1); k++) {
    sum += h.sums[kind * N_BINS + k];
    for (const [p, n] of h.cells.get(kind * N_BINS + k) ?? []) by.set(p, (by.get(p) ?? 0) + n);
  }
  let [parent, best, total] = [-1, -1, 0];
  for (const [p, n] of by) [parent, best, total] = n > best ? [p, n, total + n] : [parent, best, total + n]; // prettier-ignore
  return { parent, best, total, sum };
}

/**
 * The lines and endpoint ticks of `h` over the Parent_Table `parents`, by
 * energy; filter them by the shown kinds at draw time.
 * @param {import('#sim/radiationHistogram.js').Histogram} h @param {ParentEntry[]} parents
 * @returns {{ lines: HistogramLine[], ticks: EndpointTick[] }}
 */
export function histogramLines(h, parents) {
  const lines = /** @type {HistogramLine[]} */ ([]);
  for (let kind = 0; kind < KIND_COUNT; kind++) {
    const row = h.counts.subarray(kind * N_BINS, (kind + 1) * N_BINS);
    for (let b = 0; b < N_BINS; b++) {
      const c = row[b];
      if (c < MIN_LINE || c < (row[b - 1] ?? 0) || c <= (row[b + 1] ?? 0) || c < SHARP * sideLevel(row, b)) continue; // prettier-ignore
      const { parent, best, total, sum } = dominant(h, kind, b);
      const e = parents[parent] ?? null;
      if (2 * best < total || (e?.type === 'decay' && BETA.get(e.row[D.mode]) === kind)) continue;
      const keV = sum / total;
      lines.push({ kind, bin: b, keV, count: total, parent, text: lineText(kind, e, keV), illustrative: illustrativeParent(e) }); // prettier-ignore
    }
  }
  const ticks = /** @type {EndpointTick[]} */ ([]);
  for (const [p, per] of h.byParent) {
    const e = parents[p];
    const kind = e?.type === 'decay' ? BETA.get(e.row[D.mode]) : undefined;
    if (!e || kind === undefined || !(per[kind] > 0)) continue;
    const keV = e.row[D.q_kev] - e.row[D.level_kev];
    const text = `${nuclideText(e.row[D.z0], e.row[D.n0])} endpoint ${energyLabel(keV)}`;
    ticks.push({ kind, bin: binOf(keV), keV, parent: p, text, illustrative: illustrativeParent(e) }); // prettier-ignore
  }
  return { lines: lines.sort((a, b) => a.keV - b.keV), ticks: ticks.sort((a, b) => a.keV - b.keV) };
}

/**
 * Per kind, whether a birth in the window has an illustrative parent (Req 45.7).
 * @param {import('#sim/radiationHistogram.js').Histogram} h @param {ParentEntry[]} parents
 */
export function illustrativeKinds(h, parents) {
  const out = Array(KIND_COUNT).fill(false);
  for (const [p, per] of h.byParent)
    if (illustrativeParent(parents[p])) per.forEach((n, k) => (out[k] ||= n > 0));
  return out;
}
