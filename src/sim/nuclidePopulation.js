/**
 * The Nuclide_Population time series (subatomic-expansion task 15.16; Req
 * 59.1, 59.2; design Component 31, OD37). Pure: a shown Population mode
 * feeds it mirrored Snapshots. It counts each atom's (Z, N), samples at
 * most four times a second, and keeps a bounded ring. The mode creates the
 * ring on mount and disposes it as soon as the tab is hidden.
 * @module sim/nuclidePopulation
 */
import { COMP_STRIDE } from '#sim/simProtocol.js';

/** Four samples per simulated second at 1×, and about two minutes retained. */
export const SAMPLE_FRAMES = 15;
export const SAMPLE_CAP = 512;

/** A stable map key for one composition. @param {number} z @param {number} n */
export const populationKey = (z, n) => `${z}:${n}`;
/** Read a population key. @param {string} key */
export const populationNuclide = (key) => {
  const [z, n] = key.split(':').map(Number);
  return { z, n };
};

/**
 * Count every composition record in `snap` exactly once.
 * @param {{ nAtoms?: number, comp?: Float64Array | null }} snap
 * @returns {Map<string, number>}
 */
export function countNuclides(snap) {
  const out = new Map();
  const c = snap?.comp;
  const nAtoms = Math.min(Number(snap?.nAtoms) || 0, c ? Math.floor(c.length / COMP_STRIDE) : 0);
  for (let k = 0; k < nAtoms; k++) {
    const o = k * COMP_STRIDE;
    const key = populationKey(c[o], c[o + 1]);
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}

/**
 * @typedef {{ epoch: number, frame: number, total: number, counts: Map<string, number> }} PopulationSample
 * @typedef {{ cap: number, every: number, ring: (PopulationSample | undefined)[] | null,
 *   head: number, size: number, epoch: number, lastFrame: number, shortened: boolean }} NuclidePopulation
 */

/** Allocate an empty bounded population ring. @returns {NuclidePopulation} */
export function createPopulation(cap = SAMPLE_CAP, every = SAMPLE_FRAMES) {
  const n = Math.max(1, Math.floor(cap));
  return { cap: n, every: Math.max(1, Math.floor(every)), ring: Array(n), head: 0, size: 0,
    epoch: NaN, lastFrame: -Infinity, shortened: false }; // prettier-ignore
}

/** Empty `p` for an epoch without replacing its ring. @param {NuclidePopulation} p */
export function resetPopulation(p, epoch = NaN) {
  p.ring?.fill(undefined);
  Object.assign(p, { head: 0, size: 0, epoch, lastFrame: -Infinity, shortened: false });
}

/** Release the mode-owned buffer when its tab hides. @param {NuclidePopulation} p */
export function disposePopulation(p) {
  p.ring = null;
  Object.assign(p, { head: 0, size: 0, lastFrame: -Infinity, shortened: false });
}

/**
 * Sample one mirrored Snapshot. False means no composition or the sampling
 * interval has not elapsed. A new epoch starts a fresh series.
 * @param {NuclidePopulation} p
 * @param {{ epoch?: number, frame?: number, nAtoms?: number, comp?: Float64Array | null }} snap
 */
export function samplePopulation(p, snap) {
  if (!p.ring || !snap?.comp || !Number.isFinite(snap.frame) || !Number.isFinite(snap.epoch))
    return false;
  const [epoch, frame] = [Number(snap.epoch), Number(snap.frame)];
  if (!Object.is(epoch, p.epoch) || frame < p.lastFrame) resetPopulation(p, epoch);
  if (p.size && frame - p.lastFrame < p.every) return false;
  const counts = countNuclides(snap);
  const sample = { epoch, frame, total: [...counts.values()].reduce((a, n) => a + n, 0), counts };
  p.ring[p.head] = sample;
  p.head = (p.head + 1) % p.cap;
  if (p.size < p.cap) p.size++;
  else p.shortened = true;
  p.lastFrame = frame;
  return true;
}

/** Samples in time order. @param {NuclidePopulation} p @returns {PopulationSample[]} */
export function populationSamples(p) {
  if (!p.ring) return [];
  const first = (p.head - p.size + p.cap) % p.cap;
  return Array.from({ length: p.size }, (_, i) => p.ring?.[(first + i) % p.cap]).filter(Boolean);
}

/**
 * Samples in the panel's current Analysis_Window.
 * @param {NuclidePopulation} p
 * @param {{ frames: number, now: number, since: { epoch: number, frame: number } }} w
 */
export function populationWindow(p, w) {
  const samples = populationSamples(p);
  if (Number.isFinite(w.frames)) return samples.filter((s) => s.frame > w.now - w.frames);
  if (!Object.is(p.epoch, w.since.epoch)) return samples;
  return samples.filter((s) => s.frame >= w.since.frame);
}
