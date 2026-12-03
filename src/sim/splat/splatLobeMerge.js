/**
 * Lobe merging of the Orbitals_Mode lobe pass (split from splatLobes.js;
 * canvas-first-ui task 21.5, design §23), pure: an atom's mixture parts
 * grouped into lobes, a lobe being one hybrid lobe (the part's `lobe` key,
 * the same in both charge states, splatOrbitals.js `lobeParts`) or one
 * plain valence orbital or noble shell (the mixture's per-Gaussian orbital
 * key, splatMixtures.js), and per lobe and phase the moments that make one
 * Gaussian of the same electrons, centroid and second moment.
 * @module sim/splat/splatLobeMerge
 */
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { PHASE_TINT_MAX } from '#sim/splat/splatCharge.js';
import { LOBE_STYLE } from '#sim/splat/splatLobeStyle.js';

/** Merged phases of fewer electrons than this are not drawn. */
export const W_MIN = 1e-4;

/** Tint shares (toward RICH, toward POOR) of the phase colours at partial charge q. @param {number} q */
export function tintOf(q) {
  const v = Number.isFinite(q) ? q : 0;
  const t = PHASE_TINT_MAX * Math.min(1, Math.abs(v));
  return [v < 0 ? t : 0, v > 0 ? t : 0];
}

/**
 * The atom's lobes: per key its rotation and, per phase (+, −), the merged
 * moments [W, Σwμ (3), Σw(Σ + μμᵀ) (6)] in the lobe's frame.
 * @param {import('#sim/splat/splatMixtures.js').MixturePart[]} parts @param {number[]} R0
 * @returns {Map<string, { R: number[], acc: Float64Array[] }>}
 */
export function mergeLobes(parts, R0) {
  /** @type {Map<string, { R: number[], acc: Float64Array[] }>} */
  const lobes = new Map();
  /** @param {string} key @param {number[]} R @param {number} ph */
  const accOf = (key, R, ph) => {
    let L = lobes.get(key);
    if (!L) lobes.set(key, (L = { R, acc: [new Float64Array(10), new Float64Array(10)] }));
    return L.acc[ph];
  };
  for (const { mix, w, R = R0, lobe } of parts) {
    for (let i = 0, o = 0; i < mix.n; i++, o += GAUSS_STRIDE) {
      if (mix.radial[i]) continue; // merged below, by its iso radius
      const a = accOf(lobe ?? mix.keys?.[i] ?? 'atom', R, mix.g[o + 10] < 0 ? 1 : 0);
      const W = mix.g[o] * w;
      const [x, y, z] = [mix.g[o + 1], mix.g[o + 2], mix.g[o + 3]];
      a[0] += W;
      a[1] += W * x;
      a[2] += W * y;
      a[3] += W * z;
      const mm = [x * x, x * y, x * z, y * y, y * z, z * z];
      for (let n = 0; n < 6; n++) a[4 + n] += W * (mix.g[o + 4 + n] + mm[n]);
    }
    for (const [key, s] of radialGroups(mix)) {
      const a = accOf(lobe ?? key, R, s.ph);
      a[0] += s.W * w;
      for (const d of [4, 7, 9]) a[d] += s.W * w * s.v;
    }
  }
  return lobes;
}

/** @type {WeakMap<object, Map<string, { W: number, v: number, ph: number }>>} */
const radialCache = new WeakMap();
/**
 * A mixture's radial Gaussians (concentric, isotropic: the s shells and noble
 * shells) per orbital key as one isotropic Gaussian of their electrons whose
 * column density crosses the iso level where theirs does: moment matching
 * would widen the cusped H 1s 1.9 times (σ 53 pm against 28 pm), and a lobe
 * is drawn by its iso line.
 * @param {import('#sim/splat/splatCompact.js').AtomMixture} mix
 */
export function radialGroups(mix) {
  let out = radialCache.get(mix);
  if (out) return out;
  /** @type {Map<string, { ws: number[], vs: number[], ph: number }>} */
  const by = new Map();
  for (let i = 0, o = 0; i < mix.n; i++, o += GAUSS_STRIDE) {
    if (!mix.radial[i]) continue;
    const key = mix.keys?.[i] ?? 'atom';
    const s = by.get(key) ?? { ws: [], vs: [], ph: mix.g[o + 10] < 0 ? 1 : 0 };
    s.ws.push(mix.g[o]);
    s.vs.push(mix.g[o + 4]);
    by.set(key, s);
  }
  out = new Map();
  for (const [key, { ws, vs, ph }] of by) {
    const W = ws.reduce((t, x) => t + x, 0);
    if (!(W > W_MIN)) continue;
    const D = (/** @type {number} */ r) =>
      ws.reduce((t, w, m) => t + (w / vs[m]) * Math.exp((-0.5 * r * r) / vs[m]), 0);
    const top = 4 * Math.sqrt(Math.max(...vs));
    let peak = 0;
    for (let k = 0; k <= 64; k++) peak = Math.max(peak, D((top * k) / 64));
    // The outermost radius where the column is at the iso level of its peak.
    let r = top;
    while (r > 0 && D(r) < LOBE_STYLE.iso * peak) r -= top / 256;
    out.set(key, { W, v: Math.max(1, (r * r) / (2 * Math.log(1 / LOBE_STYLE.iso))), ph });
  }
  radialCache.set(mix, out);
  return out;
}

/**
 * Moments → one Gaussian (GAUSS_STRIDE layout) in `g`; false when it holds too few electrons.
 * @param {Float64Array} a @param {Float64Array} g
 */
export function momentGaussian(a, g) {
  const W = a[0];
  if (!(W > W_MIN)) return false;
  const [x, y, z] = [a[1] / W, a[2] / W, a[3] / W];
  const mm = [x * x, x * y, x * z, y * y, y * z, z * z];
  g[0] = W;
  [g[1], g[2], g[3]] = [x, y, z];
  for (let n = 0; n < 6; n++) g[4 + n] = a[4 + n] / W - mm[n];
  for (const d of [4, 7, 9]) g[d] = Math.max(g[d], 1); // ≥ 1 pm², a positive-definite floor
  return true;
}
