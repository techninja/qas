/**
 * Deterministic sampling of the illustrative orbital densities (pure, no
 * DOM): a seeded PRNG, Slater-type radial distributions, the real s, p and d
 * angular parts, and Hund's-rule occupation.
 *
 * - Radial: r²|R(r)|² ∝ r^(2n*) e^(−2ζr) is the Gamma distribution of shape
 *   2n* + 1 and rate 2ζ, sampled exactly with G. Marsaglia and W. W. Tsang,
 *   "A simple method for generating gamma variables", ACM Trans. Math.
 *   Softw. 26, 363–372 (2000), https://doi.org/10.1145/358407.358414.
 * - Angular: |Y|² of the real spherical harmonics, the hydrogen-like orbital
 *   shapes (L. Pauling and E. B. Wilson, Introduction to Quantum Mechanics,
 *   1935, ch. V; D. J. Griffiths, Introduction to Quantum Mechanics, Table
 *   4.3), written as polynomials of the unit direction scaled to a maximum
 *   of 1 and sampled by rejection from the uniform sphere.
 * - Occupation: Hund's rule, one electron per orbital before any pairs. p_z
 *   fills first and pairs last, so a singly occupied p lobe lies on the
 *   template z axis, which the renderer turns onto the atom's first bond (the
 *   σ bond of HF, HCl or H₂O).
 * @module sim/splat/orbitalSampling
 */

/** @typedef {() => number} Rand  uniform [0, 1) */

/** mulberry32 PRNG from a 32-bit seed. @param {number} seed @returns {Rand} */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string: the seed of a template key. @param {string} s */
export function hashSeed(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Standard normal variate (Box–Muller). @param {Rand} rand */
export function normal(rand) {
  const u = 1 - rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Gamma(shape k ≥ 1, rate 1) variate (Marsaglia and Tsang 2000). @param {Rand} rand @param {number} k */
export function gamma(rand, k) {
  const d = k - 1 / 3,
    c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(rand);
    const v = (1 + c * x) ** 3;
    if (v <= 0) continue;
    if (Math.log(1 - rand()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

/**
 * Radius (a₀) from the Slater radial density r^(2n*) e^(−2ζr), ζ = Z_eff/n*.
 * @param {Rand} rand @param {number} ns  n* @param {number} zeff
 */
export const sampleRadius = (rand, ns, zeff) => gamma(rand, 2 * ns + 1) / ((2 * zeff) / ns);

/** |Y|² of the real harmonics of a unit direction (x, y, z), each with maximum 1. */
export const ANGULAR = Object.freeze({
  s: () => 1,
  pz: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => z * z,
  px: (/** @type {number} */ x) => x * x,
  py: (/** @type {number} */ x, /** @type {number} */ y) => y * y,
  dz2: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    ((3 * z * z - 1) / 2) ** 2,
  dxz: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    4 * x * x * z * z,
  dyz: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    4 * y * y * z * z,
  dxy: (/** @type {number} */ x, /** @type {number} */ y) => 4 * x * x * y * y,
  dx2y2: (/** @type {number} */ x, /** @type {number} */ y) => (x * x - y * y) ** 2,
});

/**
 * Unit direction drawn from the angular density `form` (an ANGULAR key).
 * @param {Rand} rand @param {keyof typeof ANGULAR} form @returns {[number, number, number]}
 */
export function sampleDirection(rand, form) {
  const f = ANGULAR[form];
  for (;;) {
    const z = 2 * rand() - 1,
      phi = 2 * Math.PI * rand();
    const s = Math.sqrt(1 - z * z);
    const x = s * Math.cos(phi),
      y = s * Math.sin(phi);
    if (rand() <= f(x, y, z)) return [x, y, z];
  }
}

/** Real orbitals of each l in Hund's filling order; f is drawn spherically averaged. */
const ORBITALS = /** @type {Record<number, (keyof typeof ANGULAR)[]>} */ ({
  0: ['s'],
  1: ['pz', 'px', 'py'],
  2: ['dz2', 'dxz', 'dyz', 'dxy', 'dx2y2'],
  3: ['s'],
});

/**
 * Electrons per real orbital of a subshell (l, e) by Hund's rule: one per
 * orbital in filling order, then pairs in the reverse order.
 * p⁴ → pz¹ px¹ py², p⁵ → pz¹ px² py².
 * @param {number} l @param {number} e
 * @returns {{ form: keyof typeof ANGULAR, e: number }[]}
 */
export function occupancy(l, e) {
  const orbs = ORBITALS[l] ?? ORBITALS[0];
  const m = orbs.length;
  const occ = orbs.map((form) => ({ form, e: 0 }));
  for (let k = 0; k < e; k++) occ[k < m ? k : m - 1 - ((k - m) % m)].e++;
  return occ.filter((o) => o.e > 0);
}
