/**
 * Lobe grouping of the Orbitals_Mode lobe pass (split from splatLobes.js;
 * canvas-first-ui task 21.5, design §23; full mixtures since task 23.1,
 * design §24), pure: an atom's mixture parts grouped into lobes, a lobe
 * being one hybrid lobe (the part's `lobe` key, the same in both charge
 * states, splatOrbitals.js `lobeParts`) or one plain valence orbital or
 * noble shell (the mixture's per-Gaussian orbital key, splatMixtures.js).
 * Each lobe keeps, per contributing part, its mixture, weight, rotation and
 * the Gaussians of that lobe per phase (`keyIndex`, cached per mixture), so
 * the lobe draws its full fitted mixture rather than a moment match.
 * @module sim/splat/splatLobeMerge
 */
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { PHASE_TINT_MAX } from '#sim/splat/splatCharge.js';

/** Gaussians of fewer electrons than this are not drawn. */
export const W_MIN = 1e-5;

/** Tint shares (toward RICH, toward POOR) of the phase colours at partial charge q. @param {number} q */
export function tintOf(q) {
  const v = Number.isFinite(q) ? q : 0;
  const t = PHASE_TINT_MAX * Math.min(1, Math.abs(v));
  return [v < 0 ? t : 0, v > 0 ? t : 0];
}

/**
 * @typedef {{ key: string, phases: [Int32Array, Int32Array], radial: boolean }} KeySet  one
 *   orbital's Gaussians of a mixture, per phase (+, −), and whether all are radial
 */
/** @type {WeakMap<object, Map<string, KeySet>>} */
const index = new WeakMap();

/**
 * A mixture's Gaussians per orbital key (`keys`, or 'atom' for a lobe mixture) and phase.
 * @param {import('#sim/splat/splatCompact.js').AtomMixture} mix
 * @returns {Map<string, KeySet>}
 */
export function keyIndex(mix) {
  let out = index.get(mix);
  if (out) return out;
  /** @type {Map<string, { p: number[], m: number[], radial: boolean }>} */
  const by = new Map();
  for (let i = 0, o = 0; i < mix.n; i++, o += GAUSS_STRIDE) {
    const key = mix.keys?.[i] ?? 'atom';
    const s = by.get(key) ?? { p: [], m: [], radial: true };
    (mix.g[o + 10] < 0 ? s.m : s.p).push(i);
    s.radial &&= Boolean(mix.radial[i]);
    by.set(key, s);
  }
  out = new Map();
  for (const [key, s] of by)
    out.set(key, { key, phases: [Int32Array.from(s.p), Int32Array.from(s.m)], radial: s.radial });
  index.set(mix, out);
  return out;
}

/**
 * @typedef {{ mix: import('#sim/splat/splatCompact.js').AtomMixture, w: number, R: number[],
 *   set: KeySet }} LobeItem  one part's share of a lobe
 */
/**
 * The atom's lobes: per lobe key its items (both charge states together), each with its
 * rotation (the part's own `R`, or `R0`, the atom frame).
 * @param {import('#sim/splat/splatMixtures.js').MixturePart[]} parts @param {number[]} R0
 * @returns {Map<string, LobeItem[]>}
 */
export function lobeGroups(parts, R0) {
  /** @type {Map<string, LobeItem[]>} */
  const lobes = new Map();
  for (const { mix, w, R = R0, lobe } of parts)
    for (const [key, set] of keyIndex(mix)) {
      const k = lobe ?? key;
      const items = lobes.get(k);
      const item = { mix, w, R, set };
      if (items) items.push(item);
      else lobes.set(k, [item]);
    }
  return lobes;
}

/** Electrons of a lobe's items, per phase (+, −). @param {LobeItem[]} items */
export function lobeElectronsOf(items) {
  const e = [0, 0];
  for (const { mix, w, set } of items)
    for (let ph = 0; ph < 2; ph++)
      for (const i of set.phases[ph]) e[ph] += w * mix.g[i * GAUSS_STRIDE];
  return e;
}
