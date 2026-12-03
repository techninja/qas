/**
 * Ground-state electron configurations and Slater's screening rules for the
 * illustrative orbital clouds of the Splat_Renderer (pure, no DOM).
 *
 * Sources:
 * - J. C. Slater, "Atomic Shielding Constants", Phys. Rev. 36, 57–64 (1930),
 *   https://doi.org/10.1103/PhysRev.36.57: the screening groups
 *   (1s)(2s,2p)(3s,3p)(3d)(4s,4p)(4d)(4f)(5s,5p)…, the constants 0.35 (0.30
 *   inside 1s), 0.85 and 1.00, and the effective principal quantum numbers
 *   n* = 1, 2, 3, 3.7, 4.0, 4.2 for n = 1…6.
 * - The Madelung (n + l, then n) filling order. It gives the ground state of
 *   every kernel element (H … I); cations lose their highest-n electrons
 *   first, so Fe²⁺ is [Ar] 3d⁶.
 *
 * A subshell's radial function is Slater's nodeless orbital
 * R(r) ∝ r^(n*−1) e^(−ζr), ζ = Z_eff / n* (1/a₀). Its radial probability
 * r²R² peaks at n*²/Z_eff and has the mean ⟨r⟩ = n*(2n* + 1)/(2 Z_eff):
 * 1 a₀ and 1.5 a₀ for H 1s, the exact hydrogen orbital.
 * @module sim/splat/slaterRules
 */

/** Bohr radius a₀, pm (CODATA 2018). */
export const A0_PM = 52.91772109;

/** Floor of a drawn Z_eff: Slater's rules go to 0 or below for unbound anions (H²⁻). */
export const Z_EFF_MIN = 0.3;

/** Electrons a subshell of angular momentum l holds (s, p, d, f). */
export const L_CAP = [2, 6, 10, 14];

/** @typedef {{ n: number, l: number, e: number }} Subshell */
/** @typedef {Subshell & { zeff: number, nStar: number, meanA0: number }} ValenceSubshell */

/** Subshells [n, l] in Madelung order (n + l, then n), through 7p. */
export const AUFBAU = (() => {
  /** @type {[number, number][]} */
  const out = [];
  for (let n = 1; n <= 7; n++) for (let l = 0; l < Math.min(n, 4); l++) out.push([n, l]);
  return out.sort((a, b) => a[0] + a[1] - (b[0] + b[1]) || a[0] - b[0]);
})();

/** Effective principal quantum number n* (Slater 1930). @param {number} n */
export const nStar = (n) => [1, 1, 2, 3, 3.7, 4.0, 4.2][Math.min(Math.max(n, 1), 6)];

/** Mean radius ⟨r⟩ of a Slater orbital, a₀. @param {number} ns  n* @param {number} zeff */
export const meanRadius = (ns, zeff) => (ns * (2 * ns + 1)) / (2 * zeff);

/** Peak of the radial probability r²R², a₀. @param {number} ns  n* @param {number} zeff */
export const peakRadius = (ns, zeff) => (ns * ns) / zeff;

/** @param {number} count  electrons to place @returns {Subshell[]} */
function fill(count) {
  const out = [];
  let left = count;
  for (const [n, l] of AUFBAU) {
    if (left <= 0) break;
    const e = Math.min(L_CAP[l], left);
    out.push({ n, l, e });
    left -= e;
  }
  return out;
}

/**
 * Ground-state configuration of atomic number `Z` carrying the integer charge
 * `q` (rounded): anions continue the filling order, cations remove electrons
 * from the highest n, then the highest l.
 * @param {number} Z @param {number} [q]
 * @returns {Subshell[]} occupied subshells in filling order
 */
export function configuration(Z, q = 0) {
  const nElec = Math.max(0, Z - Math.round(q));
  if (nElec >= Z) return fill(nElec);
  const cfg = fill(Z);
  let take = Z - nElec;
  for (const s of [...cfg].sort((a, b) => b.n - a.n || b.l - a.l)) {
    const k = Math.min(s.e, take);
    s.e -= k;
    take -= k;
    if (!take) break;
  }
  return cfg.filter((s) => s.e > 0);
}

/** Slater screening group: (ns, np) share one; nd and nf each have their own. */
const group = (/** @type {number} */ n, /** @type {number} */ l) => n * 4 + (l < 2 ? 0 : l - 1);

/**
 * Slater effective nuclear charge Z_eff = Z − S of an electron in subshell
 * (n, l) of configuration `cfg` (Slater 1930).
 * @param {number} Z @param {Subshell[]} cfg @param {number} n @param {number} l
 */
export function slaterZeff(Z, cfg, n, l) {
  const g = group(n, l);
  let same = -1; // the other electrons of the group: the electron itself does not screen
  let S = 0;
  for (const s of cfg) {
    const gs = group(s.n, s.l);
    if (gs === g) same += s.e;
    else if (gs > g)
      continue; // electrons to the right do not screen
    else if (l >= 2 || s.n < n - 1)
      S += s.e; // d, f: all to the left; s, p: shells ≤ n − 2
    else if (s.n === n - 1) S += 0.85 * s.e;
  }
  return Z - S - Math.max(0, same) * (n === 1 ? 0.3 : 0.35);
}

/**
 * The valence shell drawn as the cloud: every subshell of the highest n, and a
 * partly filled (n − 1)d or (n − 2)f, each with its Slater Z_eff, n* and ⟨r⟩.
 * Na⁺ gives 2s² 2p⁶, Fe gives 3d⁶ 4s², Br gives 4s² 4p⁵.
 * @param {number} Z @param {number} [q]  integer charge state
 * @returns {ValenceSubshell[]}
 */
export function valenceShell(Z, q = 0) {
  const cfg = configuration(Z, q);
  if (!cfg.length) return [];
  const top = Math.max(...cfg.map((s) => s.n));
  const open = (/** @type {Subshell} */ s) => s.e < L_CAP[s.l];
  return cfg
    .filter(
      (s) =>
        s.n === top ||
        (s.l === 2 && s.n === top - 1 && open(s)) ||
        (s.l === 3 && s.n === top - 2 && open(s)),
    )
    .map((s) => {
      const zeff = Math.max(Z_EFF_MIN, slaterZeff(Z, cfg, s.n, s.l));
      const ns = nStar(s.n);
      return { ...s, zeff, nStar: ns, meanA0: meanRadius(ns, zeff) };
    });
}
