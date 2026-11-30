/**
 * Unit tests for `metricsHbond.js`, `metricsDipole.js`, `metricsFits.js`, and
 * the pressure block average in `metricsStats.js`.
 * **Validates: Requirements 8.3, 20.4, 20.5, 24.1, 24.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from './metricsHbond.js';
import * as D from './metricsDipole.js';
import * as F from './metricsFits.js';
import { blockAverage } from './metrics.js';
import { largestClusterFraction } from './metricsClusters.js';
const close = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} ± ${tol}`);
const R_OH = 95.8,
  TH = (104.5 * Math.PI) / 180;
/** Water with O at o, first H along unit u, second H rotated by θ in the plane of u and v. */
const water = (i0, o, u, v, q = {}) => {
  const h = (c, s) => ({
    x: o[0] + R_OH * (c * u[0] + s * v[0]),
    y: o[1] + R_OH * (c * u[1] + s * v[1]),
    z: o[2] + R_OH * (c * u[2] + s * v[2]),
  });
  return [
    { i: i0, el: 'O', x: o[0], y: o[1], z: o[2], q: q.O },
    { i: i0 + 1, el: 'H', ...h(1, 0), q: q.H },
    { i: i0 + 2, el: 'H', ...h(Math.cos(TH), Math.sin(TH)), q: q.H },
  ];
};
/** Ideal linear dimer: donor H1 points at the acceptor O along +x; the acceptor's Hs point away. */
const dimer = (roo = 291) => {
  const c = Math.cos(TH / 2),
    s = Math.sin(TH / 2);
  return [
    ...water(0, [0, 0, 0], [1, 0, 0], [0, 1, 0]),
    ...water(3, [roo, 0, 0], [c, 0, s], [s, 0, -c]),
  ];
};
const shift = (atoms, d, box) =>
  atoms.map((a) => ({
    ...a,
    x: (((a.x + d[0]) % box[0]) + box[0]) % box[0],
    y: (((a.y + d[1]) % box[1]) + box[1]) % box[1],
    z: a.z + d[2],
  }));
const box = [1000, 1000, 1000];
test('ideal water dimer has one Luzar–Chandler H-bond, counted for donor and acceptor', () => {
  const hb = H.hbonds(dimer(), box);
  assert.equal(hb.length, 1);
  assert.deepEqual([hb[0].d, hb[0].h, hb[0].a], [0, 1, 3]);
  close(hb[0].beta, 0, 1e-6);
  const c = H.hbondCount(dimer(), box);
  assert.deepEqual([c.nHb, c.nMol, c.mean], [1, 2, 1]);
  assert.deepEqual(
    [...c.perMolecule],
    [
      [0, 1],
      [3, 1],
    ],
  );
  const bonds = [0, 1, 2, 3, 4, 5].filter((k) => k % 3).map((k) => ({ i: k - (k % 3), j: k }));
  assert.equal(H.hbondCount(dimer(), box, { bonds }).nHb, 1, 'same with reported bonds');
});
test('H-bond uses the minimum image across the box boundary', () => {
  const wrapped = shift(dimer(), [850, 990, 0], box);
  assert.ok(
    wrapped.some((a) => a.x < 200) && wrapped.some((a) => a.x > 800),
    'dimer straddles x = 0',
  );
  assert.equal(H.hbondCount(wrapped, box).nHb, 1);
});
test('H-bond cutoffs: R(O···O) ≥ 350 pm or β ≥ 30° gives none', () => {
  assert.equal(H.hbonds(dimer(349), box).length, 1);
  assert.equal(H.hbonds(dimer(351), box).length, 0);
  // Rotate the acceptor molecule (atoms 3–5) about the donor O in xy by deg, so β = |deg|.
  const tilt = (
    deg,
    [c, s] = [Math.cos(deg / 57.29577951308232), Math.sin(deg / 57.29577951308232)],
  ) => dimer().map((a) => (a.i < 3 ? a : { ...a, x: a.x * c - a.y * s, y: a.x * s + a.y * c }));
  assert.equal(H.hbonds(tilt(-29), box).length, 1);
  assert.equal(H.hbonds(tilt(-31), box).length, 0);
});
test('H-bonded clusters in molecules', () => {
  const lone = water(6, [600, 600, 600], [1, 0, 0], [0, 1, 0]);
  const sizes = H.hbondClusters([...dimer(), ...lone], box);
  assert.deepEqual(sizes, [2, 1]);
  close(largestClusterFraction(sizes), 2 / 3, 1e-12);
});
test('water dipole from charges, in debye, wrapped or not', () => {
  const q = { O: -0.82, H: 0.41 };
  const w = water(0, [10, 500, 500], [-1, 0, 0], [0, 1, 0], q);
  const expect = (2 * 0.41 * R_OH * Math.cos(TH / 2)) / D.E_PM_PER_DEBYE;
  const bonds = [
    { i: 0, j: 1 },
    { i: 0, j: 2 },
  ];
  const [m] = D.dipoles(w, box, { bonds });
  close(m.debye, expect, 1e-9);
  assert.equal(m.formula, 'H2O');
  close(m.q, 0, 1e-12);
  const wrapped = w.map((a) => ({ ...a, x: ((a.x % 1000) + 1000) % 1000 }));
  assert.ok(
    wrapped.some((a) => a.x > 900),
    'one H wrapped to the far side',
  );
  close(D.dipoles(wrapped, box, { bonds })[0].debye, expect, 1e-9, 'bond unwrap');
  close(D.dipoles(wrapped, box)[0].debye, expect, 1e-9, 'H attachment unwrap');
  close(D.ePmToDebye(20.819434), 1, 1e-15);
});
test('exponential survival fit recovers k; weights tolerate p = 1 and N = 0', () => {
  const t = [0, 10, 20, 40, 80, 160],
    n = t.map((x) => 1000 * Math.exp(-0.01 * x));
  const f = F.survivalFit(t, n);
  close(f.k, 0.01, 1e-12);
  assert.equal(f.points, 5);
  const rounded = F.survivalFit([0, 5, 10, 50, 100, 400], [100, 95, 90, 61, 37, 0]);
  close(rounded.k, 0.01, 0.0015);
  assert.ok(rounded.se > 0);
  assert.ok(
    Number.isFinite(F.survivalFit([0, 1, 10], [100, 100, 90]).k),
    'p = 1 has a finite weight',
  );
  assert.deepEqual(F.survivalFit([0], [10]), { k: null, se: null, points: 0 });
});
test('Arrhenius fit and two-point activation energy', () => {
  const T = [300, 500, 800, 1200],
    k = T.map((x) => F.arrheniusRate(1e13, 50000, x));
  const fit = F.arrheniusFit(T, k);
  close(fit.ea, 50000, 1e-6);
  close(fit.A / 1e13, 1, 1e-9);
  close(fit.r2, 1, 1e-12);
  close(F.activationEnergy(300, k[0], 1200, k[3]), 50000, 1e-6);
  assert.equal(F.arrheniusFit([300], [1]), null);
});
test('pressure block average: 10 blocks, leading remainder dropped, standard error', () => {
  const xs = Array.from({ length: 100 }, (_, k) => k);
  const b = blockAverage(xs);
  close(b.mean, 49.5, 1e-12);
  const sdBlocks = 10 * Math.sqrt(xs.slice(0, 10).reduce((s, x) => s + (x - 4.5) ** 2, 0) / 9);
  close(b.se, sdBlocks / Math.sqrt(10), 1e-12);
  const b2 = blockAverage([1e6, 1e6, 1e6, 1e6, 1e6, ...xs]);
  close(b2.mean, 49.5, 1e-12, 'first 5 samples dropped');
  assert.equal(b2.used, 100);
  assert.equal(blockAverage([1, 2, 3]).se, null);
});
