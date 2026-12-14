/**
 * The Radioactive_Source's emitters (subatomic-expansion task 3.13; Req 17.4,
 * 17.8, 11.3; design Component 10). Pure: the source kinds, the emission
 * schedule, and each emission's particle, energy, and direction.
 *
 * A source is a point emitter the page places (`sandboxFieldRadiationSource.js`).
 * It emits through the worker's frame-stamped `particle` Command (task 3.5,
 * `particles::inject`), one Command per particle, so a session replays bit
 * for bit on the CLI, the Wasm_Build, and the Sim_Worker from the command log.
 *
 * Kinds (Illustrative_Marker quantities: the energies are those of the named
 * nuclide's main emission, NNDC NuDat 3 / ENSDF; the rates are chosen to be
 * seen, not an activity):
 * - α: 5485.56 keV, the main ²⁴¹Am line (84.8 %), 1 per second at 1×. Each α
 *   stops in the medium within about 550 pm and becomes a He²⁺ atom (task 3.21);
 * - β⁻: the allowed β shape to the ⁹⁰Sr endpoint Q = 545.9 keV, 4 per second;
 * - β⁺: the allowed shape to the ²²Na endpoint 545.7 keV (its 1274.5 keV γ is
 *   not emitted), 2 per second;
 * - γ: 661.657 keV, the ¹³⁷Cs line (from ¹³⁷ᵐBa), 4 per second.
 * The β spectrum is N(T) ∝ p·E·(Q − T)² without the Fermi function.
 *
 * Schedule: a source placed at frame f₀ owes ⌊(f − f₀)·rate / 60⌋ + 1
 * emissions at frame f (60 frames a second at 1×, `simWorkerLoop.js`
 * BASE_RATE), so it emits at once and then at its rate in simulated time; a
 * paused run emits nothing. At most `BURST_MAX` go per Snapshot and a larger
 * backlog (a hidden tab) is skipped, not caught up.
 * Directions: a tap gives an isotropic source (the unit sphere in a box with
 * depth, the x–y circle in one without); a drag gives a collimated beam along
 * it. Every draw is a fixed function of (source seed, emission index, draw),
 * so a source emits the same particles whenever it is replayed.
 * The Neutron_Source's kinds (task 3.32) are `radiationNucleons.js`'s, on the same schedule.
 * @module sim/radiationSources
 */
import { NUCLEON_KINDS } from '#sim/radiationNucleons.js';

/** Electron rest energy, keV (CODATA 2018). */
export const M_E_KEV = 510.99895;
/** Frames a second at 1× (`simWorkerLoop.js` BASE_RATE). */
export const RATE_FRAMES = 60;
/** Emissions a source sends per Snapshot at most; a larger backlog is skipped. */
export const BURST_MAX = 4;
/** Sources at once; a further one replaces the oldest. */
export const MAX_SOURCES = 4;

/**
 * @typedef {{ key: string, particle: string, glyph: string, name: string, like: string,
 *   keV?: number, qKeV?: number, rate: number, spectrum?: string, tag?: string, mode?: string,
 *   energy?: string }} SourceKind
 *   `particle` a `PARTICLE_KINDS` name; `keV` a line, `qKeV` a β endpoint; `rate` per second at 1×;
 *   a nucleon kind (`radiationNucleons.js`, task 3.32) has the kernel `spectrum`, its toggle's
 *   `tag`, the Mode_Chip's `mode` and, for a spectrum, its `energy` in words
 */
/** @type {SourceKind[]} */
// prettier-ignore
const KINDS = [
  { key: 'alpha', particle: 'alpha', glyph: 'α', name: 'Alpha', like: '²⁴¹Am', keV: 5485.56, rate: 1 },
  { key: 'beta-', particle: 'electron', glyph: 'β⁻', name: 'Beta minus', like: '⁹⁰Sr', qKeV: 545.9, rate: 4 },
  { key: 'beta+', particle: 'positron', glyph: 'β⁺', name: 'Beta plus', like: '²²Na', qKeV: 545.7, rate: 2 },
  { key: 'gamma', particle: 'photon', glyph: 'γ', name: 'Gamma', like: '¹³⁷Cs', keV: 661.657, rate: 4 },
];
/** @type {readonly SourceKind[]} */
export const SOURCE_KINDS = Object.freeze(KINDS.map((k) => Object.freeze(k)));
/** The decay kinds and the Neutron_Source's nucleon kinds (task 3.32). */
const ALL_KINDS = [...SOURCE_KINDS, ...NUCLEON_KINDS];

/** The kind `key` (a decay or a nucleon kind), or null. @param {unknown} key @returns {SourceKind | null} */
export const sourceKind = (key) => ALL_KINDS.find((k) => k.key === key) ?? null;

/**
 * @typedef {{ id: number, seed: number, kind: string, x: number, y: number, z: number,
 *   dir: [number, number, number] | null, f0: number, n: number }} Source
 *   box pm; `dir` a unit beam direction, or null (isotropic); `n` emissions sent or skipped
 */

/** A uniform draw in (0, 1) keyed by (seed, n, k): a 32-bit integer hash. */
export function u01(/** @type {number} */ seed, /** @type {number} */ n, /** @type {number} */ k) {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(n | 0, 0x85ebca77) ^ Math.imul(k, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (((h ^ (h >>> 16)) >>> 0) + 0.5) / 4294967296;
}

/** @type {Map<number, Float64Array>} the allowed-shape CDF on BETA_BINS + 1 points, by Q */
const cdfs = new Map();
const BETA_BINS = 64;

/** The allowed β shape's cumulative distribution on [0, Q], normalised. @param {number} q */
function betaCdf(q) {
  let c = cdfs.get(q);
  if (c) return c;
  c = new Float64Array(BETA_BINS + 1);
  /** p·E·(Q − T)² at kinetic energy t. @param {number} t */
  const f = (t) => Math.sqrt(t * (t + 2 * M_E_KEV)) * (t + M_E_KEV) * (q - t) ** 2;
  for (let i = 1; i <= BETA_BINS; i++) {
    const [a, b] = [((i - 1) * q) / BETA_BINS, (i * q) / BETA_BINS];
    c[i] = c[i - 1] + 0.5 * (f(a) + f(b));
  }
  for (let i = 1; i <= BETA_BINS; i++) c[i] /= c[BETA_BINS];
  cdfs.set(q, c);
  return c;
}

/**
 * The β kinetic energy (keV) at the quantile `u` of the allowed shape to the endpoint `q`.
 * @param {number} q @param {number} u  in (0, 1)
 */
export function betaKeV(q, u) {
  const c = betaCdf(q);
  let i = 1;
  while (i < BETA_BINS && c[i] < u) i++;
  const w = c[i] > c[i - 1] ? (u - c[i - 1]) / (c[i] - c[i - 1]) : 0;
  return (q * (i - 1 + Math.min(1, Math.max(0, w)))) / BETA_BINS;
}

/**
 * The `particle` Command arguments of emission `n` of source `s` in a box of
 * depth `depth` (pm; 0: no depth): kind, position, direction, and keV.
 * @param {Source} s @param {number} n @param {number} depth
 */
export function emission(s, n, depth) {
  const kind = /** @type {SourceKind} */ (sourceKind(s.kind));
  const ke = kind.qKeV ? betaKeV(kind.qKeV, u01(s.seed, n, 2)) : /** @type {number} */ (kind.keV);
  let [dx, dy, dz] = s.dir ?? [0, 0, 0];
  if (!s.dir) {
    const phi = 2 * Math.PI * u01(s.seed, n, 1);
    const cz = depth > 0 ? 2 * u01(s.seed, n, 0) - 1 : 0;
    const sz = Math.sqrt(1 - cz * cz);
    [dx, dy, dz] = [sz * Math.cos(phi), sz * Math.sin(phi), cz];
  }
  return { kind: kind.particle, x: s.x, y: s.y, z: s.z, dx, dy, dz, ke: Math.max(ke, 1e-3) };
}

/**
 * The emissions source `s` sends at frame `frame`, and the backlog it skips.
 * @param {Source} s @param {number} frame
 * @returns {{ emit: number, skip: number }}
 */
export function dueEmissions(s, frame) {
  const kind = sourceKind(s.kind);
  if (!kind || !(frame >= s.f0)) return { emit: 0, skip: 0 };
  const owed = Math.floor(((frame - s.f0) * kind.rate) / RATE_FRAMES) + 1 - s.n;
  if (owed <= 0) return { emit: 0, skip: 0 };
  return { emit: Math.min(owed, BURST_MAX), skip: Math.max(0, owed - BURST_MAX) };
}
