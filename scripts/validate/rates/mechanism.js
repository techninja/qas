// Expected product counts of a small gas-phase mechanism in a simulation box
// (task 5.40, Req 37.3; design D5). Rate constants are modified Arrhenius
// forms k(T) = A·(T/T_ref)^n·exp(−E_a/RT) in cm³ molecule⁻¹ s⁻¹ (bimolecular)
// or cm⁶ molecule⁻² s⁻¹ (termolecular, third body = every molecule in the
// box). `integrate` solves the mass-action rate equations for molecule
// counts with classical RK4, and `poissonFloor` turns an expected count into
// a per-seed pass floor. Pure functions, no dependencies.

/** Gas constant, J mol⁻¹ K⁻¹. */
export const R_J = 8.314462618;
/** cm³ per pm³. */
const CM3_PER_PM3 = 1e-30;

/**
 * k(T) of a modified Arrhenius form.
 * @param {{ A: number, n?: number, Ea_J?: number, T_ref?: number }} f
 *   A in cm³ s⁻¹ (or cm⁶ s⁻¹), n dimensionless, E_a in J/mol, T_ref in K
 *   (default 298, the NIST Chemical Kinetics Database convention).
 * @param {number} T - Temperature, K.
 */
export function arrhenius(f, T) {
  if (!(T > 0)) throw new RangeError(`T must be > 0, got ${T}`);
  const { A, n = 0, Ea_J = 0, T_ref = 298 } = f;
  return A * (T / T_ref) ** n * Math.exp(-Ea_J / (R_J * T));
}

/**
 * @typedef {object} Step
 * @property {string} id
 * @property {string[]} reactants - Species ids (2 entries, or 3 with 'M' for a third body).
 * @property {string[]} products
 * @property {{ A: number, n?: number, Ea_J?: number, T_ref?: number }} k
 */

/**
 * Integrate the mass-action rate equations of `steps` for molecule counts in
 * a box of `volumePm3`, from `counts` over `timePs` at temperature `T`.
 * The third body 'M' is the total molecule count. Returns the final counts
 * and the number of times each step fired (expected, not rounded).
 * @param {{ steps: Step[], counts: Record<string, number>, T: number,
 *           volumePm3: number, timePs: number, dtPs?: number }} p
 */
export function integrate({ steps, counts, T, volumePm3, timePs, dtPs = 0.005 }) {
  const V = volumePm3 * CM3_PER_PM3;
  const species = new Set(Object.keys(counts));
  for (const s of steps)
    for (const x of [...s.reactants, ...s.products]) if (x !== 'M') species.add(x);
  const ids = [...species];
  const idx = Object.fromEntries(ids.map((x, i) => [x, i]));
  // Rate of a step in molecules/s from counts c: k · Π c_i / V^(order−1).
  const ks = steps.map((s) => arrhenius(s.k, T) / V ** (s.reactants.length - 1));
  const rates = (/** @type {number[]} */ c) => {
    const m = c.reduce((a, b) => a + b, 0);
    return steps.map((s, j) =>
      s.reactants.reduce((r, x) => r * (x === 'M' ? m : Math.max(c[idx[x]], 0)), ks[j]),
    );
  };
  const deriv = (/** @type {number[]} */ c) => {
    const r = rates(c);
    const d = new Array(ids.length).fill(0);
    steps.forEach((s, j) => {
      for (const x of s.reactants) if (x !== 'M') d[idx[x]] -= r[j];
      for (const x of s.products) if (x !== 'M') d[idx[x]] += r[j];
    });
    return [d, r];
  };
  let c = ids.map((x) => counts[x] ?? 0);
  const fired = new Array(steps.length).fill(0);
  const n = Math.max(1, Math.ceil(timePs / dtPs));
  const h = (timePs / n) * 1e-12;
  const add = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ s) =>
    a.map((v, i) => v + s * b[i]);
  for (let i = 0; i < n; i++) {
    const [k1, r1] = deriv(c);
    const [k2, r2] = deriv(add(c, k1, h / 2));
    const [k3, r3] = deriv(add(c, k2, h / 2));
    const [k4, r4] = deriv(add(c, k3, h));
    c = c.map((v, q) => v + (h / 6) * (k1[q] + 2 * k2[q] + 2 * k3[q] + k4[q]));
    for (let j = 0; j < steps.length; j++)
      fired[j] += (h / 6) * (r1[j] + 2 * r2[j] + 2 * r3[j] + r4[j]);
  }
  return {
    counts: Object.fromEntries(ids.map((x, i) => [x, c[i]])),
    fired: Object.fromEntries(steps.map((s, j) => [s.id, fired[j]])),
  };
}

/** Poisson P(N ≤ n | λ). @param {number} n @param {number} lambda */
export function poissonCdf(n, lambda) {
  if (n < 0) return 0;
  let term = Math.exp(-lambda);
  let sum = term;
  for (let i = 1; i <= n; i++) {
    term *= lambda / i;
    sum += term;
  }
  return Math.min(1, sum);
}

/**
 * Largest count floor f with P(N < f | λ) ≤ alpha for a Poisson count of
 * mean λ: a run of a kernel that matches the expectation fails the floor
 * with probability at most alpha.
 * @param {number} lambda @param {number} [alpha]
 */
export function poissonFloor(lambda, alpha = 0.01) {
  let f = 0;
  while (poissonCdf(f, lambda) <= alpha) f++;
  return f;
}

/** Central 95 % range [lo, hi] of a Poisson count of mean λ. @param {number} lambda */
export function poissonRange(lambda) {
  let lo = 0;
  while (poissonCdf(lo, lambda) < 0.025) lo++;
  let hi = lo;
  while (poissonCdf(hi, lambda) < 0.975) hi++;
  return [lo, hi];
}
