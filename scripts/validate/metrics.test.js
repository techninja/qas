/**
 * Smoke tests for `metrics.js` on hand-built inputs (property tests are in
 * metrics.*.test.js).
 * **Validates: Requirements 19.4, 19.5, 19.10, 21.1, 21.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from './metrics.js';
const at = (i, el, x, y = 0, z = 0) => ({ i, el, x, y, z });
const close = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} ± ${tol}`);

test('minimum image wraps across the box; nearest-neighbour means', () => {
  const box = [1000, 1000, 1000];
  close(M.micDist(at(0, 'Ar', 10), at(1, 'Ar', 990), box), 20, 1e-9);
  close(M.micDist(at(0, 'Ar', 10), at(1, 'Ar', 990)), 980, 1e-9);
  close(M.meanNearest([at(0, 'Ar', 0), at(1, 'Ar', 300), at(2, 'Ar', 700)], 'Ar', box), 300, 1e-9);
  assert.equal(M.meanNearest([at(0, 'Ar', 0)], 'Ar'), null);
});
test('water bond length and H–O–H angle from bond_list', () => {
  const th = (104.5 * Math.PI) / 180,
    r = 95.8;
  const atoms = [at(0, 'O', 0), at(1, 'H', r), at(2, 'H', r * Math.cos(th), r * Math.sin(th))];
  const bonds = [
    { i: 0, j: 1, pair: 'H-O' },
    { i: 2, j: 0, pair: 'H-O' },
  ];
  close(M.stats(M.bondLengths(atoms, bonds, 'O', 'H')).mean, r, 1e-9);
  const ang = M.stats(M.bondAngles(atoms, bonds, 'O', 'H'));
  assert.equal(ang.n, 1);
  close(ang.mean, 104.5, 1e-9);
});
test('RDF of a simple cubic lattice peaks at the lattice spacing', () => {
  const a = 300,
    n = 6,
    box = [a * n, a * n, a * n],
    atoms = [];
  for (let x = 0; x < n; x++)
    for (let y = 0; y < n; y++)
      for (let z = 0; z < n; z++) atoms.push(at(atoms.length, 'Ar', x * a, y * a, z * a - 900));
  const g = M.rdf(atoms, 'Ar', 'Ar', box, { dr: 10 });
  close(M.rdfFirstPeak(g), a, 10);
  assert.equal(
    g.g.slice(0, 29).reduce((s, v) => s + v, 0),
    0,
  );
});
test('unwrap and MSD diffusion recover a known D', () => {
  const box = [1000, 1000, 1000];
  const frames = [0, 1, 2, 3, 4].map((k) => [at(0, 'O', (900 + 200 * k) % 1000)]);
  assert.deepEqual(
    M.unwrap(frames, box).map((f) => f[0].x),
    [900, 1100, 1300, 1500, 1700],
  );
  close(
    M.diffusionInitFinal([at(0, 'O', 950)], [at(0, 'O', 50)], box, 1000, 'O'),
    (100 ** 2 / 6000) * 1e-9,
    1e-24,
  );
  const D = 2.3,
    curve = Array.from({ length: 50 }, (_, k) => 6 * D * k * M.FRAME_FS);
  close(M.diffusionFromMsd(curve, M.FRAME_FS), 2.3e-9, 1e-15);
});
test('KS statistic: identical samples give D = 0, disjoint give D = 1', () => {
  assert.deepEqual(M.ksTwoSample([3, 1, 2, 2], [2, 1, 3, 2]), { D: 0, p: 1 });
  const r = M.ksTwoSample([1, 2, 3], [10, 11, 12, 13]);
  assert.equal(r.D, 1);
  assert.ok(r.p > 0 && r.p < 0.1, `p=${r.p}`);
  assert.equal(M.ksTwoSample([1, 2], [1.5]).D, M.ksTwoSample([1.5], [1, 2]).D);
});
test('harmonic wavenumber matches H₂ and HCl ω_e', () => {
  const mH = 1.008,
    mCl = 35.453;
  close(M.harmonicWavenumber(1.942, 432, mH, mH), 4270, 10, 'H2 BOND_TABLE');
  close(M.harmonicWavenumber(1.942, 458, mH, mH), 4401, 0.01 * 4401, 'H2 D_e');
  // HCl: D_e = 445.6 kJ/mol (4.618 eV), Morse a = 1.868 Å⁻¹ → ω_e = 2990.9 cm⁻¹ (NIST WebBook)
  close(M.harmonicWavenumber(1.868, 445.6, mH, mCl), 2990.9, 0.01 * 2990.9, 'HCl');
  close(M.harmonicOmega(2, 4 * 400, 1, 16) / M.harmonicOmega(2, 400, 1, 16), 2, 1e-12);
});
test('Realism_Gain and the accept/keep verdict', () => {
  assert.equal(M.relError(90, 100), 0.1);
  assert.equal(M.fidelityScore({ a: 0.1, b: 0.3 }), 0.2);
  assert.equal(M.realismGain([0.2, 0.2], [0.2, 0.2]), false, 'tie is no gain');
  assert.equal(M.realismGain([0.5, 0.25], [0.1, 0.3]), true, 'growth of exactly 0.05 allowed');
  assert.equal(M.realismGain([0.5, 0.1], [0.1, 0.2]), false, 'growth > 0.05');
  const gain = { base: [0.5, 0.2], cand: [0.1, 0.2] };
  const pass = [
    { id: 'T1', pass: true },
    { id: 'T2', pass: true },
  ];
  assert.equal(M.fidelityVerdict({ ...gain, tests: pass }).verdict, 'accept');
  const t2 = [
    { id: 'T1', pass: true },
    { id: 'T2', pass: false, passWithUpdate: true },
  ];
  const pending = M.fidelityVerdict({ ...gain, tests: t2 });
  assert.deepEqual(
    [pending.verdict, pending.failing, pending.unapproved],
    ['keep-baseline', ['T2'], ['T2']],
  );
  assert.equal(
    M.fidelityVerdict({ ...gain, tests: t2, approvedUpdates: ['T2'] }).verdict,
    'accept',
  );
  const nw = M.fidelityVerdict({
    ...gain,
    tests: [...pass, { id: 'T6', pass: true }],
    candidate: 'noble-wall',
  });
  assert.deepEqual([nw.verdict, nw.missing], ['keep-baseline', ['T14']]);
  assert.equal(
    M.fidelityVerdict({ base: [0.1], cand: [0.5], tests: pass }).verdict,
    'keep-baseline',
  );
});
test('correction candidate when error exceeds uncertainty plus 5%', () => {
  assert.equal(M.isCorrectionCandidate(4270, 4401, 1), false);
  assert.equal(M.isCorrectionCandidate(4000, 4401, 1), true);
  assert.equal(M.isCorrectionCandidate(106, 100, 2), false);
  assert.equal(M.isCorrectionCandidate(108, 100, 2), true);
});
test('withinRateTolerance: |log10(sim/ref)| <= log10 3 (Req 7, design Test-band rules)', () => {
  assert.equal(M.withinRateTolerance(1.5e-18, 1.5e-18), true);
  assert.equal(M.withinRateTolerance(3 * 2.58e-12, 2.58e-12), true);
  assert.equal(M.withinRateTolerance(2.58e-12 / 3, 2.58e-12), true);
  assert.equal(M.withinRateTolerance(3.01 * 2.58e-12, 2.58e-12), false);
  assert.equal(M.withinRateTolerance(2.58e-12 / 3.01, 2.58e-12), false);
  for (const bad of [0, -1, NaN, Infinity]) {
    assert.equal(M.withinRateTolerance(bad, 1), false, `sim ${bad}`);
    assert.equal(M.withinRateTolerance(1, bad), false, `ref ${bad}`);
  }
});
