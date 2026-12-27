/**
 * Each cloud's own peak column (canvas-first-ui task 23.2, Req 31.7–31.9;
 * design §24), pure: the normaliser and the value of the per-atom display
 * mapping (splatDisplay.js).
 *
 * A Density_Mode mixture (splatMixtures.js) is concentric isotropic
 * Gaussians, so from any side its column at a distance b from the nucleus is
 * Σ wᵢ/(2πσᵢ²) · κ(b²/σᵢ²), κ the windowed kernel both paths draw
 * (splatShaders.js): a function of b alone, the same in 2D and 3D and at any
 * zoom (the anti-aliasing floor and the slab blur only lower it). Its peak,
 * at the nucleus for H 1s and off it for a shell (23 pm for C's 2s2p, 107 pm
 * for Na's 3s), is found once per cached mixture by a scan and a finer scan.
 * An atom at a partial charge draws two charge states of weights w; its peak
 * is taken as Σ w·peak, exact when both peak at one radius and above the
 * true peak otherwise, so its normalised column stays ≤ 1.
 * @module sim/splat/splatPeak
 */
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { cloudValue } from '#sim/splat/splatDisplay.js';
import { IDENTITY } from '#sim/splat/splatFrame.js';
import { buildAtomMixture } from '#sim/splat/splatMixtures.js';
import { kernel } from '#sim/splat/splatShaders.js';

/** Samples of the coarse scan over the mixture's extent, and of the fine scan about its best. */
const STEPS = 256;
const FINE = 32;
/** @type {WeakMap<object, number>} */
const cache = new WeakMap();

/**
 * Column density (electrons per pm²) of a mixture's radial Gaussians (all of a
 * Density_Mode mixture) at `b` pm from its centre.
 * @param {import('#sim/splat/splatCompact.js').AtomMixture} mix @param {number} b
 */
export function columnAt(mix, b) {
  let t = 0;
  for (let i = 0, o = 0; i < mix.n; i++, o += GAUSS_STRIDE) {
    const v = mix.g[o + 4];
    if (mix.radial[i] && v > 0) t += (mix.g[o] / (2 * Math.PI * v)) * kernel((b * b) / v);
  }
  return t;
}

/**
 * Peak column (electrons per pm², ≥ 0) of a mixture, cached per mixture.
 * @param {import('#sim/splat/splatCompact.js').AtomMixture} mix
 */
export function mixturePeak(mix) {
  let p = cache.get(mix);
  if (p !== undefined) return p;
  const h = Math.max(1, mix.extent) / STEPS;
  let best = 0;
  p = columnAt(mix, 0);
  for (let k = 1; k <= STEPS; k++) {
    const v = columnAt(mix, k * h);
    if (v > p) [p, best] = [v, k];
  }
  for (let k = 0; k <= FINE; k++) p = Math.max(p, columnAt(mix, (best - 1 + (2 * k) / FINE) * h));
  cache.set(mix, (p = Math.max(0, p)));
  return p;
}

/**
 * Peak column (electrons per pm²) of an atom's Density_Mode parts: Σ w·peak.
 * @param {{ mix: import('#sim/splat/splatCompact.js').AtomMixture, w: number }[]} parts
 */
export const atomPeak = (parts) => parts.reduce((t, p) => t + p.w * mixturePeak(p.mix), 0);

/**
 * Value (splatDisplay.js `cloudValue`) of an atom's Density_Mode cloud at
 * `exposure` pm² per electron: the brightness Orbitals_Mode gives its lobes.
 * @param {{ Z: number, symbol: string, q: number }} atom @param {number} exposure
 */
export const atomValue = (atom, exposure) =>
  cloudValue(exposure * atomPeak(buildAtomMixture(atom, 'density', IDENTITY).parts));

/** Per-atom normalisers and values of a scene of `n` atoms, for `displayScale`. @param {number} n */
export const displayScales = (n) => ({ inv: new Float64Array(n), val: new Float64Array(n) });

/**
 * Display scale of one Density_Mode source of buildInstances into `out`:
 * `inv` the normaliser 1/P of its exposure-scaled column and `val` its value.
 * Atom k has its own (written to `per`). A bond term between atoms a and b
 * (`of`, splatDensity.js) takes fa/P_a + (1 − fa)/P_b and the values alike,
 * weighted by the electrons each gave (fa from a), so the normalised
 * density it moves still integrates to 0.
 * @param {{ am: { parts: { mix: any, w: number }[] }, of?: number[] }} src
 * @param {number} k @param {number} exposure
 * @param {{ inv: Float64Array, val: Float64Array }} per  per atom
 * @param {{ inv: number, val: number }} out
 */
export function displayScale(src, k, exposure, per, out) {
  if (src.of) {
    const [a, b, fa] = src.of;
    out.inv = fa * per.inv[a] + (1 - fa) * per.inv[b];
    out.val = fa * per.val[a] + (1 - fa) * per.val[b];
    return out;
  }
  const P = exposure * atomPeak(src.am.parts);
  out.inv = per.inv[k] = P > 0 ? 1 / P : 0;
  out.val = per.val[k] = cloudValue(P);
  return out;
}
