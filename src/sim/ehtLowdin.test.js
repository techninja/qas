/**
 * Smoke checks for Löwdin Wiberg indices and EHT clusters over reported ∪ transition edges.
 * **Validates: Requirements 16.3, 16.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqrtSym, wibergIndices } from './ehtLowdin.js';
import { solveEHT, ehtClusters, transitionEdges } from './ehtSolver.js';
import { matMul, loewdinInvSqrt } from '../utils/matrixMath.js';
import fc from 'fast-check';

test('sqrtSym squares back to S', () => {
  const S = Float64Array.from([1, 0.4, 0.1, 0.4, 1, 0.3, 0.1, 0.3, 1]);
  const R = matMul(sqrtSym(S, 3), sqrtSym(S, 3), 3);
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(R[i] - S[i]) < 1e-8);
});

test('H₂ Wiberg index is 1', () => {
  const { bondOrders } = solveEHT([
    { id: 1, symbol: 'H', x: 0, y: 0 },
    { id: 2, symbol: 'H', x: 74, y: 0 },
  ]);
  assert.ok(Math.abs(bondOrders.get('1-2') - 1) < 1e-6);
});

test('wibergIndices on a 2×2 closed shell with overlap gives W = 1', () => {
  const s = 0.5;
  const S = Float64Array.from([1, s, s, 1]);
  const c = 1 / Math.sqrt(2 * (1 + s)); // normalised bonding MO in AO basis
  const P = Float64Array.from([2 * c * c, 2 * c * c, 2 * c * c, 2 * c * c]);
  const { W } = wibergIndices(S, P, 2);
  assert.ok(Math.abs(W[1] - 1) < 1e-8);
  assert.equal(W[0], 0);
});

test('H₄ chain gives Hückel-like indices: terminal ≈ 0.8, central ≈ 0.2', () => {
  const atoms = [0, 1, 2, 3].map((i) => ({ id: i + 1, symbol: 'H', x: i * 80, y: 0 }));
  const { bondOrders } = solveEHT(atoms);
  for (const w of bondOrders.values()) assert.ok(Number.isFinite(w) && w >= 0);
  assert.ok(Math.abs(bondOrders.get('1-2') - 0.8) < 0.05);
  assert.ok(Math.abs(bondOrders.get('2-3') - 0.2) < 0.05);
  assert.ok(Math.abs(bondOrders.get('1-2') - bondOrders.get('3-4')) < 1e-9);
});

test('clusters join reported and transition edges', () => {
  const reported = [
    { a: 1, b: 2 },
    { a: 3, b: 4 },
  ];
  assert.equal(ehtClusters(reported).length, 2);
  const frame = { view: Float64Array.from([10, 30, 0.4]), count: 1 };
  const trans = transitionEdges(frame, (slot) => slot / 10);
  const clusters = ehtClusters(reported, trans);
  assert.equal(clusters.length, 1);
  assert.deepEqual([...clusters[0]].sort(), [1, 2, 3, 4]);
});
// Feature: physics-platform-buildout, Property 33: Löwdin Wiberg bond indices are non-negative
// **Validates: Requirements 16.4**
const RUNS = { numRuns: 200 };
const num = fc.double({ min: -1, max: 1, noNaN: true });
/** SPD S = AᵀA + εI scaled to a unit diagonal. */
const arbS = (n) =>
  fc.array(num, { minLength: n * n, maxLength: n * n }).map((a) => {
    const S = new Float64Array(n * n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        let s = i === j ? 0.5 : 0;
        for (let k = 0; k < n; k++) s += a[k * n + i] * a[k * n + j];
        S[i * n + j] = s;
      }
    const d = Array.from({ length: n }, (_, i) => Math.sqrt(S[i * n + i]));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) S[i * n + j] /= d[i] * d[j];
    return S;
  });
const arbSym = (n) =>
  fc
    .array(fc.double({ min: -3, max: 3, noNaN: true }), { minLength: n * n, maxLength: n * n })
    .map((a) => {
      const P = new Float64Array(n * n);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) P[i * n + j] = (a[i * n + j] + a[j * n + i]) / 2;
      return P;
    });
/** Closed-shell P = 2 Σ_occ c cᵀ with c = S^{-1/2} q, q orthonormal (Gram–Schmidt). */
function closedShell(S, n, raw, nOcc) {
  const X = loewdinInvSqrt(S, n);
  const qs = [];
  for (let k = 0; k < n && qs.length < nOcc; k++) {
    const q = raw.slice(k * n, k * n + n);
    for (const p of qs) {
      const dot = q.reduce((s, v, i) => s + v * p[i], 0);
      for (let i = 0; i < n; i++) q[i] -= dot * p[i];
    }
    const nrm = Math.hypot(...q);
    if (nrm > 1e-3) qs.push(q.map((v) => v / nrm));
  }
  const P = new Float64Array(n * n);
  for (const q of qs) {
    const c = Array.from({ length: n }, (_, i) => q.reduce((s, v, k) => s + X[i * n + k] * v, 0));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) P[i * n + j] += 2 * c[i] * c[j];
  }
  return P;
}
function assertWiberg(W, m) {
  for (let a = 0; a < m; a++) {
    assert.equal(W[a * m + a], 0);
    for (let b = 0; b < m; b++) {
      const w = W[a * m + b];
      assert.ok(Number.isFinite(w) && w >= 0, `W[${a},${b}] = ${w}`);
      assert.ok(Math.abs(w - W[b * m + a]) <= 1e-9 * (1 + Math.abs(w)));
    }
  }
}
const arbCase = fc.integer({ min: 1, max: 8 }).chain((n) =>
  fc.record({
    n: fc.constant(n),
    S: arbS(n),
    P: arbSym(n),
    raw: fc.array(num, { minLength: n * n, maxLength: n * n }),
    nOcc: fc.integer({ min: 1, max: n }),
    orbAtom: fc.array(fc.integer({ min: 0, max: n - 1 }), { minLength: n, maxLength: n }),
  }),
);
test('P33: sqrtSym(S)² ≈ S for random SPD S', () => {
  fc.assert(
    fc.property(arbCase, ({ n, S }) => {
      const R = matMul(sqrtSym(S, n), sqrtSym(S, n), n);
      for (let i = 0; i < n * n; i++)
        assert.ok(Math.abs(R[i] - S[i]) <= 1e-8 * (1 + Math.abs(S[i])));
    }),
    RUNS,
  );
});
test('P33: W_AB ≥ 0, finite, symmetric, zero diagonal (arbitrary and closed-shell P)', () => {
  fc.assert(
    fc.property(arbCase, ({ n, S, P, raw, nOcc }) => {
      assertWiberg(wibergIndices(S, P, n).W, n);
      const Pc = closedShell(S, n, Float64Array.from(raw), nOcc);
      const { W, Pp } = wibergIndices(S, Pc, n);
      assertWiberg(W, n);
      // Idempotency in the Löwdin basis: P'² = 2P' for P·S·P = 2P.
      const P2 = matMul(Pp, Pp, n);
      for (let i = 0; i < n * n; i++) assert.ok(Math.abs(P2[i] - 2 * Pp[i]) < 1e-7);
    }),
    RUNS,
  );
});
test('P33: atom-grouped W_AB ≥ 0 and equals the block sum of squares', () => {
  fc.assert(
    fc.property(arbCase, ({ n, S, P, orbAtom }) => {
      const { W, nAtoms, Pp } = wibergIndices(S, P, n, orbAtom);
      assertWiberg(W, nAtoms);
      for (let a = 0; a < nAtoms; a++)
        for (let b = 0; b < nAtoms; b++) {
          if (a === b) continue;
          let s = 0;
          for (let mu = 0; mu < n; mu++)
            for (let nu = 0; nu < n; nu++)
              if (orbAtom[mu] === a && orbAtom[nu] === b) s += Pp[mu * n + nu] ** 2;
          assert.ok(Math.abs(W[a * nAtoms + b] - s) <= 1e-12 * (1 + s));
        }
      assert.ok(
        Pp.every(
          (v, i) => Math.abs(v - Pp[(i % n) * n + Math.floor(i / n)]) < 1e-9 * (1 + Math.abs(v)),
        ),
      );
    }),
    RUNS,
  );
});
