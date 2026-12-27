/**
 * Unit tests for `metricsRdf.js`, `metricsClusters.js`, and `metricsMixing.js`
 * on hand-built frames.
 * **Validates: Requirements 19.3, 19.5, 19.6, 20.1, 24.6, 25.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './metricsRdf.js';
import * as C from './metricsClusters.js';
import { likeNeighbourFraction, mixingChange } from './metricsMixing.js';
import { rdf as rdfFromMetrics } from './metrics.js';
const at = (i, el, x, y = 0, z = 0, extra = {}) => ({
  i,
  el,
  x,
  y,
  z,
  ...extra,
});
const close = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} ± ${tol}`);
/** Simple cubic lattice of n³ atoms with spacing a; element from `el(ix, iy, iz)`. */
const lattice = (n, a, el = () => 'Ar') => {
  const out = [];
  for (let x = 0; x < n; x++)
    for (let y = 0; y < n; y++)
      for (let z = 0; z < n; z++) out.push(at(out.length, el(x, y, z), x * a, y * a, z * a));
  return out;
};
test('lattice RDF: fitted first peak at a, first minimum after it, coordination 6', () => {
  const box = [1000, 1000, 1000];
  const p = R.partialRdf(lattice(5, 200), 'Ar', 'Ar', box);
  close(p.peak.r, 201, 1e-9, 'peak r (bin [200, 202))');
  assert.ok(p.peak.g > 1);
  assert.equal(p.min.k, 101);
  close(p.cn, 6, 1e-9, 'six nearest neighbours');
  close(R.coordinationNumber(p, 300), 18, 1e-9, '6 + 12 within √2·a');
  assert.equal(rdfFromMetrics, R.rdf, 'metrics.js re-exports the same rdf');
});
test('parabolic peak fit recovers the vertex of a sampled parabola', () => {
  const r = [0, 1, 2, 3, 4].map((k) => (k + 0.5) * 2);
  const g = r.map((x) => 3 - 0.1 * (x - 4.6) ** 2);
  const f = R.rdfPeakFit({ r, g });
  close(f.r, 4.6, 1e-9);
  close(f.g, 3, 1e-9);
  assert.equal(R.rdfPeakFit({ r, g: g.map(() => 0.5) }), null);
});
test('intermolecular option drops same-molecule pairs (water dimer, O–H)', () => {
  const box = [2000, 2000, 2000];
  const w = [at(0, 'O', 0), at(1, 'H', 95.8), at(2, 'O', 291), at(3, 'H', 386.8)];
  const bonds = [
    { i: 0, j: 1 },
    { i: 2, j: 3 },
  ];
  const all = R.rdf(w, 'O', 'H', box, { dr: 2 });
  const inter = R.rdf(w, 'O', 'H', box, { dr: 2, intermolecular: true, bonds });
  const bin = Math.floor(95.8 / 2);
  assert.ok(all.g[bin] > 0, 'intramolecular O–H present without the option');
  assert.equal(inter.g[bin], 0, 'intramolecular O–H dropped');
  assert.ok(inter.g[Math.floor(195.2 / 2)] > 0, 'H1···O2 at 195.2 pm kept');
  const wr = R.waterRdfs([w, w], box, { bonds });
  assert.ok(wr.OO.peak && wr.HH.g.every((v, k) => k !== Math.floor(291 / 2) || v > 0));
});
test('moleculeIds from mol fields, bonds, or H attachment', () => {
  const w = [at(5, 'O', 0), at(6, 'H', 95), at(7, 'O', 990), at(8, 'H', 50)];
  const box = [1000, 1000, 1000];
  const byH = C.moleculeIds(w, { box });
  assert.deepEqual(
    [...byH].sort((a, b) => a[0] - b[0]),
    [
      [5, 5],
      [6, 5],
      [7, 7],
      [8, 5],
    ],
  );
  const w2 = [at(5, 'O', 0), at(6, 'H', 95), at(7, 'O', 990), at(8, 'H', 900)];
  assert.equal(C.moleculeIds(w2, { box }).get(8), 7, 'H at 900 joins O at 990');
  const byB = C.moleculeIds(w, { bonds: [{ i: 7, j: 8 }] });
  assert.equal(byB.get(8), 7);
  const byMol = C.moleculeIds(w.map((a) => ({ ...a, mol: 1 })));
  assert.ok([...byMol.values()].every((v) => v === 1));
});
test('distance clusters, minimum image, and cluster fractions', () => {
  const box = [10000, 10000, 10000];
  const cut = C.argonClusterCutoff(340);
  close(cut, 1.2 * 2 ** (1 / 6) * 340, 1e-12);
  const atoms = [
    at(0, 'Ar', 100),
    at(1, 'Ar', 9800),
    at(2, 'Ar', 9500),
    at(3, 'Ar', 5000),
    at(4, 'Ar', 5300),
    at(5, 'Ar', 5600),
    at(6, 'Ar', 2500),
    at(7, 'O', 2600),
  ];
  const sizes = C.distanceClusters(atoms, box, cut, { el: 'Ar' });
  assert.deepEqual(sizes, [3, 3, 1]);
  close(C.largestClusterFraction(sizes), 3 / 7, 1e-12);
  close(C.fractionInClusters(sizes, 3), 6 / 7, 1e-12);
  assert.equal(C.fractionInClusters(sizes, 10), 0);
  assert.deepEqual(C.distanceClusters(atoms, null, cut, { el: 'Ar' }), [3, 2, 1, 1]);
  assert.equal(C.largestClusterFraction([]), 0);
});
test('like-neighbour fraction: separated slabs 5/6, checkerboard 0, T46 change', () => {
  const box = [1200, 1200, 1200];
  const slab = lattice(4, 300, (x) => (x < 2 ? 'C' : 'O'));
  const mixed = lattice(4, 300, (x, y, z) => ((x + y + z) % 2 ? 'C' : 'O'));
  close(likeNeighbourFraction(slab, box), 5 / 6, 1e-12);
  close(likeNeighbourFraction(mixed, box), 0, 1e-12);
  close(mixingChange(mixed, slab, box).delta, 5 / 6, 1e-12);
  assert.equal(likeNeighbourFraction(slab.slice(0, 6), box), null);
  const hydrated = [...slab, at(999, 'H', 10)];
  close(likeNeighbourFraction(hydrated, box), 5 / 6, 1e-12, 'H atoms are ignored');
});
