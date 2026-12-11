/**
 * Source parsers and the β spectrum of the Nuclide_Table build
 * (subatomic-expansion task 1.4, Req 7.1).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { YEAR_S, parseBranch, parseNubase, toSeconds } from './parseAmdc.js';
import { cascade, parseCsv } from './parseLivechart.js';
import { CDF_POINTS, betaCdf, density } from './betaSpectrum.js';
import { f64 } from './emitRust.js';
import { canonicalCsv } from './sources.js';
test('NUBASE branch items keep value and uncertainty as decimal strings', () => {
  assert.deepEqual(parseBranch('IS=99.9855 78'), {
    key: 'IS',
    op: '=',
    text: '99.9855',
    uncText: '0.0078',
    value: 99.9855,
  });
  assert.equal(parseBranch('e+=90.57 8').uncText, '0.08');
  assert.equal(parseBranch('B-=89.28 13').uncText, '0.13');
  assert.equal(parseBranch('IS=0.0117 1').uncText, '0.0001');
  assert.deepEqual(
    [parseBranch('IT~100').op, parseBranch('B-=100').uncText, parseBranch('2B+ ?').op],
    ['~', null, '?'],
  );
});
test('half-lives convert by decimal shift (SI) or one product (minutes to Py)', () => {
  assert.equal(toSeconds('81.9', 'as'), 8.19e-17);
  assert.equal(toSeconds('20.18', 'ms'), 0.02018);
  assert.equal(toSeconds('12.32', 'y'), 12.32 * YEAR_S);
  assert.equal(toSeconds('5.70', 'ky'), 5700 * YEAR_S);
  assert.equal(YEAR_S, 365.24219878 * 86400);
});
test('a NUBASE row parses by its column ranges', () => {
  const row =
    '024 0111   24Na m  -7945.694      0.017     472.2074     0.0008        20.18  ms 0.10   1+            07          1961 IT~100;B-=0.05';
  const r = parseNubase(row).get('11-24-1');
  assert.equal(r.name, '24Na');
  assert.equal(r.exc.value, 472.2074);
  assert.equal(r.excUnc.value, 0.0008);
  assert.deepEqual(
    [r.half.value, r.half.unit, r.half.unc, r.half.s],
    ['20.18', 'ms', '0.10', 0.02018],
  );
  assert.deepEqual(
    r.branches.map((b) => b.key),
    ['IT', 'B-'],
  );
});
test('LiveChart CSV: repeated column names by occurrence, empty body', () => {
  const csv = 'mean_energy,unc_me,max_energy,unc_me\n5.68,0.0012,18.587,0.003\n';
  const [r] = parseCsv(csv);
  assert.deepEqual(
    [r.num('unc_me'), r.num('unc_me', 1), r.num('max_energy')],
    [0.0012, 0.003, 18.587],
  );
  assert.deepEqual(parseCsv('0\n'), []);
  // The cache stores data rows sorted (the API's row order varies).
  assert.equal(canonicalCsv('a,b\r\n2,x\r\n1,y\r\n\r\n'), 'a,b\n1,y\n2,x\n');
  assert.equal(canonicalCsv('0\n'), '0\n');
});
test('the γ cascade follows the strongest line out of each level', () => {
  const g = [
    { energy: 3866.15, i: 0.068, from: 5235.21, to: 1368.667 },
    { energy: 996.83, i: 0.0021, from: 5235.21, to: 4238.38 },
    { energy: 1368.625, i: 99.99, from: 1368.667, to: 0 },
  ];
  assert.deepEqual(cascade(g, 5235.21), [3866.15, 1368.625]);
  assert.deepEqual(cascade(g, 0), []);
});
test('allowed-shape β CDF: bounded, monotone, Fermi function sign', () => {
  for (const [t0, z, s] of [
    [18.59202, 2, 1],
    [546.7964, 10, -1],
    [5987.8848, 12, 1],
  ]) {
    const c = betaCdf(t0, z, /** @type {1|-1} */ (s));
    assert.equal(c.length, CDF_POINTS);
    assert.equal(c[0], 0);
    assert.equal(c[CDF_POINTS - 1], 1);
    assert.ok(c.every((v, k) => k === 0 || v >= c[k - 1]));
  }
  // At T = 0 an electron is pulled in (finite density), a positron repelled (0).
  assert.ok(density(0, 18.6, 2, 1) > 0);
  assert.equal(density(0, 546.8, 10, -1), 0);
  // The Coulomb pull shifts the β⁻ spectrum down relative to the β⁺ one.
  const mid = (/** @type {1|-1} */ s) => betaCdf(1000, 20, s)[32];
  assert.ok(mid(1) > mid(-1));
});
test('Rust f64 literals round-trip the JSON number', () => {
  assert.deepEqual(
    [f64(1), f64(0), f64(1e-11), f64(3.01604928132), f64(3.9e16)],
    ['1.0', '0.0', '1e-11', '3.01604928132', '39000000000000000.0'],
  );
  assert.throws(() => f64(Infinity));
});
