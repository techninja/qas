/**
 * Löwdin Wiberg bond indices for the EHT_Solver (Req 16.4).
 * W_AB = Σ_{μ∈A, ν∈B} (S^{1/2} · P · S^{1/2})²_{μν}, with S^{1/2} built from a
 * Jacobi eigendecomposition of the overlap matrix S. Pure functions over flat
 * row-major n×n Float64Arrays.
 * @module sim/ehtLowdin
 */
import { jacobi, matMul } from '../utils/matrixMath.js';
/**
 * S^{1/2} = U · diag(√λ) · Uᵀ for symmetric S. Negative round-off eigenvalues clamp to 0.
 * @param {Float64Array} S @param {number} n @returns {Float64Array}
 */
export function sqrtSym(S, n) {
  const { values, vectors } = jacobi(S, n);
  const out = new Float64Array(n * n);
  for (let k = 0; k < n; k++) {
    const r = Math.sqrt(Math.max(0, values[k]));
    for (let i = 0; i < n; i++) {
      const u = vectors[i * n + k] * r;
      for (let j = 0; j < n; j++) out[i * n + j] += u * vectors[j * n + k];
    }
  }
  return out;
}
/**
 * Löwdin-basis density P' = S^{1/2} · P · S^{1/2}.
 * @param {Float64Array} S overlap @param {Float64Array} P AO density @param {number} n
 * @returns {Float64Array}
 */
export function lowdinDensity(S, P, n) {
  const sh = sqrtSym(S, n);
  return matMul(matMul(sh, P, n), sh, n);
}
/**
 * Wiberg indices from a Löwdin density. `orbAtom[μ]` is the atom index owning
 * orbital μ (default: one orbital per atom). Returns a symmetric nAtoms×nAtoms
 * matrix with W_AB for A ≠ B and a zero diagonal.
 * @param {Float64Array} Pp @param {number} n @param {ArrayLike<number>} [orbAtom]
 * @returns {{ W: Float64Array, nAtoms: number }}
 */
export function wibergFromLowdin(Pp, n, orbAtom) {
  const own = orbAtom ?? Array.from({ length: n }, (_, i) => i);
  let nAtoms = 0;
  for (let i = 0; i < n; i++) nAtoms = Math.max(nAtoms, own[i] + 1);
  const W = new Float64Array(nAtoms * nAtoms);
  for (let mu = 0; mu < n; mu++)
    for (let nu = 0; nu < n; nu++) {
      const a = own[mu],
        b = own[nu];
      if (a !== b) W[a * nAtoms + b] += Pp[mu * n + nu] ** 2;
    }
  return { W, nAtoms };
}
/**
 * W_AB from S and AO density P.
 * @param {Float64Array} S @param {Float64Array} P @param {number} n @param {ArrayLike<number>} [orbAtom]
 * @returns {{ W: Float64Array, nAtoms: number, Pp: Float64Array }}
 */
export function wibergIndices(S, P, n, orbAtom) {
  const Pp = lowdinDensity(S, P, n);
  return { ...wibergFromLowdin(Pp, n, orbAtom), Pp };
}
