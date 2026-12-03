/**
 * Bond-density templates (pure, deterministic): the density two bonded atoms
 * share across the bond (Req 21.4), in pm, z from atom A to atom B, the
 * origin at the bond midpoint.
 *
 * The shared density is the LCAO overlap term 2φ_Aφ_B/(1 + S) of a bonding
 * orbital (φ_A + φ_B)/√(2 + 2S), with φ the 1s-like Slater exponential of
 * each atom's outermost valence subshell (ζ = Z_eff/n*). In prolate spheroidal
 * coordinates about the nuclei, λ = (r_A + r_B)/L ≥ 1 and
 * μ = (r_A − r_B)/L ∈ [−1, 1], φ_Aφ_B = e^(−aλ − bμ) with a = L(ζ_A + ζ_B)/2
 * and b = L(ζ_A − ζ_B)/2, and dV ∝ (λ² − μ²) dλ dμ dφ; it is sampled exactly
 * (λ from a truncated Gamma(3, a), μ from e^(−bμ), accepted with
 * 1 − μ²/λ²). b ≠ 0 moves the shared density toward the more compact atom.
 *
 * The overlap integral is the equal-exponent 1s formula
 * S = e^(−p)(1 + p + p²/3), p = ζ̄L (ζ̄ the mean exponent; R. S. Mulliken,
 * C. A. Rieke, D. Orloff and H. Orloff, J. Chem. Phys. 17, 1248 (1949),
 * https://doi.org/10.1063/1.1747150). The bond draws 2S/(1 + S) electrons
 * and each atom gives S/(1 + S) of its own (0.86 shared electrons for H₂).
 * @module sim/splat/splatBondTemplate
 */
import { A0_PM, valenceShell } from '#sim/splat/slaterRules.js';
import { gamma, hashSeed, rng } from '#sim/splat/orbitalSampling.js';
import { DEFAULT_POINTS, shufflePoints, splatSigma } from '#sim/splat/splatTemplates.js';

/**
 * Slater exponent ζ (1/a₀) of the outermost valence subshell (highest n,
 * then highest l) of `Z` in charge state `q`; 0 when it has no electrons.
 * @param {number} Z @param {number} [q]
 */
export function valenceZeta(Z, q = 0) {
  const shell = valenceShell(Z, q);
  const top = shell.reduce((b, s) => (!b || s.n > b.n || (s.n === b.n && s.l > b.l) ? s : b), null);
  return top ? top.zeff / top.nStar : 0;
}

/** Equal-exponent 1s overlap integral at p = ζL (ζ in 1/a₀, L in a₀). @param {number} p */
export const overlap1s = (p) => Math.exp(-p) * (1 + p + (p * p) / 3);

/** μ ∈ [−1, 1] from the density e^(−bμ) (inverse CDF). @param {number} b @param {number} u */
function sampleMu(b, u) {
  if (Math.abs(b) < 1e-6) return 2 * u - 1;
  const hi = Math.exp(b),
    lo = Math.exp(-b);
  return Math.max(-1, Math.min(1, -Math.log(hi - u * (hi - lo)) / b));
}

/**
 * Bond template between atomic numbers `ZA` and `ZB`, `length` pm apart.
 * @param {number} ZA @param {number} ZB @param {number} length  pm
 * @param {number} [n]  points
 * @returns {import('#sim/splat/splatTemplates.js').SplatTemplate}
 */
export function bondTemplate(ZA, ZB, length, n = DEFAULT_POINTS) {
  const key = `bond|${ZA}|${ZB}|${Math.round(length)}|${n}`;
  const zA = valenceZeta(ZA),
    zB = valenceZeta(ZB);
  const L = length / A0_PM;
  const S = zA > 0 && zB > 0 ? overlap1s(((zA + zB) / 2) * L) : 0;
  const share = S / (1 + S);
  const a = (L * (zA + zB)) / 2,
    b = (L * (zA - zB)) / 2;
  const rand = rng(hashSeed(key));
  const points = new Float32Array(4 * n);
  const half = length / 2;
  let sum = 0,
    extent = 0;
  for (let p = 0; p < n && a > 0;) {
    const lam = gamma(rand, 3) / a;
    if (lam < 1) continue;
    const mu = sampleMu(b, rand());
    if (rand() > 1 - (mu * mu) / (lam * lam)) continue;
    const rho = half * Math.sqrt(Math.max(0, (lam * lam - 1) * (1 - mu * mu)));
    const phi = 2 * Math.PI * rand();
    const z = half * lam * mu;
    points.set([rho * Math.cos(phi), rho * Math.sin(phi), z, (2 * share) / n], 4 * p++);
    const r = Math.hypot(rho, z);
    sum += r;
    extent = Math.max(extent, r);
  }
  const meanR = sum / n;
  shufflePoints(points, rand);
  return {
    key,
    points,
    electrons: 2 * share,
    meanR,
    sigma: splatSigma(meanR, n),
    extent,
    share,
    length,
  };
}
