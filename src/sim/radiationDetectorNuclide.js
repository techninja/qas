/**
 * The Detector_Plot's nuclide and its label (subatomic-expansion task 13.20;
 * Req 46.2, 46.4, 46.6; design Component 26 "Nuclide"). Pure but for the
 * tables it reads:
 * - Decays since t₀: the Parent_Table's decay entries (radiationLinks.js)
 *   summed by parent (Z, N), less the counts taken at t₀ (`decayBase`); a
 *   base of another store epoch counts as none.
 * - Present: the radioactive atoms of the mirrored Snapshot (`atom.comp`,
 *   `COMP_FLAG.RADIOACTIVE`) whose nuclide decays here (`willDecay`: not
 *   ¹²⁸Te, whose 2β⁻ is not modelled, and which would otherwise outnumber
 *   the ¹²⁸I left in neutron_activation once a re-anchor finds no decays).
 * - Choices: every nuclide that decayed since t₀ or is present, most
 *   decays first, then most atoms; the default is the first (Req 46.4). A
 *   free neutron's decays count as ¹n's.
 * - Half-life: the Detailed_Tier row's NUBASE2020 text, else the
 *   Full_Tier's once the page data is loaded (¹n 609.8 s).
 * - Label (Req 46.6): the nuclide, its table t½, the Decay_Clock factor,
 *   T_shown = t½ / (s · 90 fs), R₀ with its 5 s mean, and what the plot
 *   counts (task 15.6, Req 53.1: `countsText`, `countsName`); `detectorWhy`:
 *   the marker's reasons (the ideal counter, the clock, a Full_Tier nuclide).
 * @module sim/radiationDetectorNuclide
 */
import { COL } from '#data/nuclides.js';
import { COMP_FLAG } from '#sim/simProtocolLayout.js';
import { DECAY_COLUMNS } from '#sim/simCoreDecayCmds.js';
import { decayText, halfLifeSeconds, nuclideRow, nuclideText } from '#sim/nuclideFormat.js';
import { FULL_FLAG, fullTierEntry } from '#sim/nuclideFull.js';
import { halfLifeOf } from '#sim/inspectorCompFullText.js';
import { detailedNoDecay } from '#sim/inspectorCompNoDecay.js';
import { clockWhy, durationText, shownSeconds } from '#sim/decayClock.js';
import { factorText } from '#sim/decaySpeed.js';

const [Z0, N0] = ['z0', 'n0'].map((k) => DECAY_COLUMNS.indexOf(k));
/** A nuclide's key. @param {number} z @param {number} n */
export const keyOf = (z, n) => `${z}:${n}`;

/**
 * @typedef {{ key: string, z: number, n: number, decays: number, atoms: number }} NuclideChoice
 * @typedef {{ epoch: number, counts: Map<string, number> }} DecayBase
 */

/** Decays by parent nuclide in a Parent_Table. @param {{ type: string, row: ArrayLike<number>, count: number }[]} [parents] */
export function decayCounts(parents = []) {
  const out = new Map();
  for (const p of parents) {
    if (p.type !== 'decay') continue;
    const k = keyOf(p.row[Z0], p.row[N0]);
    out.set(k, (out.get(k) ?? 0) + p.count);
  }
  return out;
}

/** The counts at t₀. @param {any} store @returns {DecayBase} */
export const decayBase = (store) => ({ epoch: store?.epoch ?? NaN, counts: decayCounts(store?.parents) }); // prettier-ignore

/** Decays since t₀ by nuclide. @param {any} store @param {DecayBase | null} base */
export function decaysSince(store, base) {
  const b = store && base && Object.is(base.epoch, store.epoch) ? base.counts : new Map();
  const out = new Map();
  for (const [k, n] of decayCounts(store?.parents)) if (n > (b.get(k) ?? 0)) out.set(k, n - (b.get(k) ?? 0)); // prettier-ignore
  return out;
}

/**
 * False for a nuclide the Decay_Engine will not decay, as the Inspector says (task 13.7): ¹²⁸Te's
 * 2β⁻, a Full_Tier row with no modelled channel or no half-life. True until the page data loads.
 * @param {number} z @param {number} n
 */
export function willDecay(z, n) {
  const row = nuclideRow(z, n);
  if (row) return Boolean(row[COL.HALF_LIFE]) && !detailedNoDecay(row, '', '');
  const e = fullTierEntry(z, n);
  return e === undefined || (Boolean(e?.halfLife) && !(e.flags & (FULL_FLAG.NO_CHANNEL | FULL_FLAG.HL_NONE))); // prettier-ignore
}

/** Radioactive atoms that decay here, by nuclide. @param {{ comp?: { z: number, n: number, flags: number } | null }[]} [atoms] */
export function presentNuclides(atoms = []) {
  const out = new Map();
  const ok = new Map();
  for (const a of atoms) {
    const c = a?.comp;
    if (!c || !(c.flags & COMP_FLAG.RADIOACTIVE)) continue;
    const k = keyOf(c.z, c.n);
    if (!ok.has(k)) ok.set(k, willDecay(c.z, c.n));
    if (ok.get(k)) out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

/**
 * The picker's nuclides, the default first, with `keep` (the user's pick) kept.
 * @param {Map<string, number>} since @param {Map<string, number>} present @param {string} [keep]
 * @returns {NuclideChoice[]}
 */
export function nuclideChoices(since, present, keep = '') {
  const keys = new Set([...since.keys(), ...present.keys()]);
  if (/^\d+:\d+$/.test(keep)) keys.add(keep);
  return [...keys]
    .map((key) => {
      const [z, n] = key.split(':').map(Number);
      return { key, z, n, decays: since.get(key) ?? 0, atoms: present.get(key) ?? 0 };
    })
    .sort((a, b) => b.decays - a.decays || b.atoms - a.atoms || a.z - b.z || a.n - b.n);
}

/** The table half-life of (z, n): seconds, text, and Full_Tier-only. @param {number} z @param {number} n */
export function tableHalfLife(z, n) {
  const row = nuclideRow(z, n);
  if (row?.[COL.HALF_LIFE]) return { s: halfLifeSeconds(row[COL.HALF_LIFE]), text: decayText(row).halfLife, full: false }; // prettier-ignore
  const e = fullTierEntry(z, n);
  if (e?.halfLife) return { s: halfLifeSeconds(e.halfLife), text: halfLifeOf(e).text, full: true };
  return { s: NaN, text: e === undefined ? 'loading' : 'none', full: true };
}

/** A shown half-life: "5.0 s", "0.70 s", "12 s", "4.2 min". @param {number} sec */
export const shownText = (sec) =>
  sec > 0 && sec < 10 ? `${sec.toPrecision(2)} s` : durationText(sec);
/** A rate per second: "0.84", "12.3". @param {number} r */
export const rateText = (r) => (r < 10 ? r.toFixed(2) : r.toPrecision(3));

/**
 * The Expected_Curve's label for `c` under the factor `s` (null before the
 * first read), with `curve` (null while R₀ is measured).
 * @param {NuclideChoice | null} c @param {number | null} s @param {import('#sim/radiationDetector.js').ExpectedCurve | null} curve
 * @param {boolean} [waiting]  t₀ waits for the free neutrons (task 15.6, radiationDetectorWait.js)
 */
export function curveLabel(c, s, curve, waiting = false) {
  if (!c) return 'Expected curve: no radioactive nuclide here yet.';
  const hl = tableHalfLife(c.z, c.n);
  const parts = [`Expected curve: ${nuclideText(c.z, c.n)}`, `t½ ${hl.text} (NUBASE2020)`];
  if (s === null) parts.push('decay clock not read yet');
  else if (s === 0) parts.push('decay clock ×0: no decays');
  else parts.push(`decay clock ${factorText(s)}`, `shown half-life ${shownText(shownSeconds(hl.s, s))}`); // prettier-ignore
  parts.push(curve ? `R₀ ${rateText(curve.r0)} /s at t₀ (5 s mean ${rateText(curve.mean)} /s)` : waiting ? 'R₀: measured over the 5 s after the free neutrons clear' : 'R₀: measuring the 5 s after t₀'); // prettier-ignore
  return `${parts.join(' · ')}.`;
}

/** What the plot counts, short: "¹²⁸I decays", or "all hits" for null. @param {NuclideChoice | null} c */
export const countsName = (c) => (c ? `${nuclideText(c.z, c.n)} decays` : 'all hits');
/** What the plot counts, for the label (Req 53.1, 53.3). @param {NuclideChoice | null} c */
export const countsText = (c) =>
  c ? `Counting ${countsName(c)} only: a hit counts when its particle came from a ${nuclideText(c.z, c.n)} decay; γ rays have no track and count only under All hits.` : 'Counting every hit.'; // prettier-ignore

/** Why the plot carries the Illustrative_Marker. @param {number | null} s @param {boolean} full */
export function detectorWhy(s, full) {
  const parts = ['An ideal counter: it counts every charged particle and γ ray that crosses it, where a real tube sees about 1 % of γ rays.']; // prettier-ignore
  if (s !== null && s !== 1) parts.push(clockWhy(s));
  if (full) parts.push('The nuclide is known only from the full tables, so its decay energies are illustrative.'); // prettier-ignore
  return parts.join(' ');
}
