/**
 * The exponential fit and its band for the Phase B half-life Target_Tests
 * (subatomic-expansion task 3.15, Req 22.1, 33.6; design Property 12's band).
 *
 * The Decay_Engine decides each atom once per frame and decays it when its
 * keyed draw is below p = −expm1(−λ·s·Δt), Δt = 1.5 fs (Component 4). The
 * survival of an atom is then geometric, and with staggered entries and
 * right censoring the maximum-likelihood fit of the exponential is
 * p̂ = D / E: D decays over E atom-boundaries at risk (`subBAccount.js`).
 * Each atom-boundary is one Bernoulli trial of p, so the tolerance is the
 * 3σ binomial band p₀ ± 3·√(p₀(1 − p₀)/E) around the p₀ of the
 * Nuclide_Table half-life, which maps one to one onto a half-life band.
 * The fitted half-life is ln 2 / −ln(1 − p̂) frames, times Δt and divided by
 * the clock (multiplied by s) to give seconds of real time.
 *
 * The reference half-life is read where the kernel reads λ (`decay::lambda`):
 * the Detailed_Tier row (`reference/nuclides.subatomic.v1.json`) when there
 * is one, else the Full_Tier ground state (`reference/nuclides.full.v1.json`,
 * which the kernel holds as an f32).
 * @module scripts/validate/tests/subBFit
 */
import { readFileSync } from 'node:fs';

/** Δt of one frame (`decay::FRAME_S`, N_SUB·DT), s. */
export const FRAME_S = 1.5e-15;
/** Half-width of the band, in binomial standard deviations. */
export const BAND_SIGMA = 3;

/** Half-life in frames of a per-frame decay probability `p`. @param {number} p */
export const framesOf = (p) => Math.LN2 / -Math.log1p(-p);
/** The per-frame decay probability of half-life `t` (s) at clock `s`. */
export const frameP = (/** @type {number} */ t, /** @type {number} */ s) =>
  -Math.expm1((-Math.LN2 * s * FRAME_S) / t);
/** The Decay_Clock that shows half-life `t` (s) as `frames` frames. */
export const clockFor = (/** @type {number} */ t, /** @type {number} */ frames) =>
  t / (frames * FRAME_S);

/**
 * The fit of `D` decays over `E` atom-boundaries against half-life `t` (s)
 * at clock `s`: p̂, p₀, σ, z, the fitted and the band's half-lives (s of
 * real time), the fitted half-life shown in frames, and pass (|z| ≤ 3).
 * @param {{ decays: number, exposure: number }} a @param {number} t @param {number} s
 */
export function fitHalfLife({ decays, exposure }, t, s) {
  const p0 = frameP(t, s);
  const p = decays / exposure;
  const sigma = Math.sqrt((p0 * (1 - p0)) / exposure);
  const z = (p - p0) / sigma;
  const real = (/** @type {number} */ q) => framesOf(q) * FRAME_S * s;
  const band = [
    real(Math.min(1, p0 + BAND_SIGMA * sigma)),
    real(Math.max(0, p0 - BAND_SIGMA * sigma)),
  ];
  const pass = exposure > 0 && Number.isFinite(z) && Math.abs(z) <= BAND_SIGMA;
  return { p, p0, sigma, z, fitS: real(p), band, shownFrames: framesOf(p), pass };
}

/**
 * The share of `mode` among `decays` against the table branch `p`, with its
 * 3σ binomial band (a branch of 1 must take every decay).
 * @param {Record<string, number>} modes @param {number} decays @param {string} mode @param {number} p
 */
export function branchCheck(modes, decays, mode, p) {
  const k = modes[mode] ?? 0;
  const f = k / decays;
  const sigma = Math.sqrt((p * (1 - p)) / decays);
  const z = sigma > 0 ? (f - p) / sigma : f === p ? 0 : Infinity;
  return { mode, k, f, p, sigma, z, pass: decays > 0 && Math.abs(z) <= BAND_SIGMA };
}

/** Full_Tier decay kinds (NUBASE2020 keys) by the kernel's mode names. */
const FULL_KINDS = Object.freeze({ A: 'alpha', 'B-': 'beta-', 'B+': 'beta+', EC: 'EC' });
const read = (/** @type {string} */ f) =>
  JSON.parse(readFileSync(new URL(`../../../reference/${f}`, import.meta.url), 'utf8')).nuclides;
/** @type {any[] | null} */ let detailed = null;
/** @type {any[] | null} */ let full = null;

/**
 * The Nuclide_Table record the kernel's λ comes from for ground state
 * (z, n): `{ id, tier, halfLifeS, text, mode, branch }`, with the largest
 * branch and its mode by the kernel's name; null when it has no half-life.
 * @param {number} z @param {number} n
 */
export function tableEntry(z, n) {
  detailed ??= read('nuclides.subatomic.v1.json');
  const d = detailed.find((e) => e.z === z && e.n === n && e.isomer === 0 && e.half_life_s);
  if (d) {
    const top = [...d.modes].sort((a, b) => b.branch - a.branch)[0];
    const text = `${d.half_life.value} ${d.half_life.unit}`;
    const mode = top?.mode === 'ec' ? 'EC' : top?.mode;
    return {
      id: d.id,
      tier: 'Detailed_Tier',
      halfLifeS: d.half_life_s,
      text,
      mode,
      branch: top?.branch,
    };
  }
  full ??= read('nuclides.full.v1.json');
  const f = full.find((e) => e[0] === z && e[1] === n && e[2] === 0);
  if (!f?.[7]?.[3]) return null;
  const top = f[9]?.[0];
  const text = `${f[7][0]} ${f[7][1]}`;
  const mode = FULL_KINDS[top?.[0]] ?? top?.[0];
  return {
    id: f[3],
    tier: 'Full_Tier',
    halfLifeS: f[7][3],
    text,
    mode,
    branch: Number(top?.[1]) / 100,
  };
}
