/**
 * Matrix math — Jacobi diagonalization + Löwdin orthogonalization for EHT.
 * All matrices are flat Float64Array in row-major order, size n×n.
 * @module utils/matrixMath
 */

/** @param {number} n @returns {Float64Array} identity */
function eye(n) {
  const m = new Float64Array(n * n);
  for (let i = 0; i < n; i++) m[i * n + i] = 1;
  return m;
}

/** Clone a flat matrix */
function clone(m) {
  return new Float64Array(m);
}

/**
 * Jacobi eigendecomposition of a real symmetric n×n matrix.
 * Returns { values: Float64Array(n), vectors: Float64Array(n*n) } column-major eigenvectors.
 * @param {Float64Array} A  symmetric n×n (modified in place)
 * @param {number} n
 */
export function jacobi(A, n) {
  A = clone(A);
  const V = eye(n);
  for (let sweep = 0; sweep < 50 * n * n; sweep++) {
    // find largest off-diagonal
    let p = 0,
      q = 1,
      max = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const v = Math.abs(A[i * n + j]);
        if (v > max) {
          max = v;
          p = i;
          q = j;
        }
      }
    if (max < 1e-10) break;
    const app = A[p * n + p],
      aqq = A[q * n + q],
      apq = A[p * n + q];
    const tau = (aqq - app) / (2 * apq);
    const t =
      tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : 1 / (tau - Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t),
      s = t * c;
    // update A
    A[p * n + p] = app - t * apq;
    A[q * n + q] = aqq + t * apq;
    A[p * n + q] = A[q * n + p] = 0;
    for (let r = 0; r < n; r++) {
      if (r === p || r === q) continue;
      const arp = A[r * n + p],
        arq = A[r * n + q];
      A[r * n + p] = A[p * n + r] = c * arp - s * arq;
      A[r * n + q] = A[q * n + r] = s * arp + c * arq;
    }
    // update V
    for (let r = 0; r < n; r++) {
      const vrp = V[r * n + p],
        vrq = V[r * n + q];
      V[r * n + p] = c * vrp - s * vrq;
      V[r * n + q] = s * vrp + c * vrq;
    }
  }
  const values = new Float64Array(n);
  for (let i = 0; i < n; i++) values[i] = A[i * n + i];
  return { values, vectors: V };
}

/**
 * Compute S^{-1/2} via eigendecomposition of symmetric overlap matrix S.
 * @param {Float64Array} S  n×n overlap matrix
 * @param {number} n
 * @returns {Float64Array} S^{-1/2} n×n
 */
export function loewdinInvSqrt(S, n) {
  const { values, vectors } = jacobi(S, n);
  const result = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    const scale = values[i] > 1e-6 ? 1 / Math.sqrt(values[i]) : 0; // tighter floor
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        result[r * n + c] += vectors[r * n + i] * scale * vectors[c * n + i];
  }
  return result;
}

/**
 * Multiply two n×n flat matrices: C = A · B
 * @param {Float64Array} A @param {Float64Array} B @param {number} n
 * @returns {Float64Array}
 */
export function matMul(A, B, n) {
  const C = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++) {
      const aik = A[i * n + k];
      for (let j = 0; j < n; j++) C[i * n + j] += aik * B[k * n + j];
    }
  return C;
}
