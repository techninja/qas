/**
 * Readers and rules of the Full_Tier build (subatomic-expansion task 11.1,
 * Req 26.1, 26.2, 27.1): NUBASE2020 decay-mode items and half-life fields,
 * AME2020 rct rows, the mode kinds, the Particle_Unbound_Nuclide rule and
 * the blob's exact mass encoding.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fraction, parseItem, parseItems } from './fullBranch.js';
import { halfLife } from './fullHalfLife.js';
import { kindOf } from './fullKinds.js';
import { isUnbound } from './fullEntry.js';
import { RCT2, parseRct } from './parseRct.js';
import { MODE_FLAG, branchFraction, modeFlags, picoU } from './fullLayout.js';

const item = (/** @type {string} */ s) => {
  const r = /** @type {any} */ (parseItem(s));
  return [r.key, r.op, r.text, r.unc, r.estimated];
};

test('decay-mode items keep the intensity text and read every NUBASE2020 form', () => {
  assert.deepEqual(item('B-=93.1 8'), ['B-', '=', '93.1', '0.8', false]);
  assert.deepEqual(item('IT~100'), ['IT', '~', '100', null, false]);
  assert.deepEqual(item('p ?'), ['p', '?', null, null, false]);
  assert.deepEqual(item('B-n= ?'), ['B-n', '?', null, null, false]);
  assert.deepEqual(item('B-2n<1.5'), ['B-2n', '<', '1.5', null, false]);
  assert.deepEqual(item('B+=8.3#'), ['B+', '=', '8.3', null, true]);
  assert.deepEqual(item('B-A=5.5e-5 2'), ['B-A', '=', '5.5e-5', '0.000002', false]);
  assert.deepEqual(item('B-n=72.2 9.3'), ['B-n', '=', '72.2', '9.3', false]);
  assert.deepEqual(item('B+3p=0.13 +18-8'), ['B+3p', '=', '0.13', '+0.18-0.08', false]);
  assert.deepEqual(item('IT=100[gs=0,m=100]'), ['IT', '=', '100', null, false]);
  assert.equal(parseItem('IS=99.9855 78'), null);
  assert.throws(() => parseItem('B-=='));
  // ⁹⁰Pd lists two unknown items without a separator.
  assert.deepEqual(
    parseItems('B+ ?; B+p ? 2p ?').map((x) => x.key),
    ['B+', 'B+p', '2p'],
  );
  assert.deepEqual([fraction('93.1'), fraction('5.5e-5'), fraction('100')], [0.931, 5.5e-7, 1]);
});

test('half-life fields: measured, estimated, limits, a limit given only in dT, none', () => {
  const hl = (/** @type {string} */ t, /** @type {string} */ unit, /** @type {string} */ dt) => {
    const h = halfLife({ t, unit, dt });
    const f = ['stable', 'estimated', 'limit', 'none', 'measured'].filter((k) => h[k]);
    return [h.text, h.unit, h.unc, h.s, f.join(',')];
  };
  assert.deepEqual(hl('24.99', 'm', '0.02'), ['24.99', 'm', '0.02', 1499.4, 'measured']);
  assert.deepEqual(hl('139', 'ys', '10'), ['139', 'ys', '10', 1.39e-22, 'measured']);
  assert.deepEqual(hl('1.6', 's', ''), ['1.6', 's', null, 1.6, 'measured']);
  assert.deepEqual(hl('2#', 'ms', '>260ns'), ['2#', 'ms', '>260ns', 0.002, 'estimated']);
  assert.deepEqual(hl('>4.6', 'zs', ''), ['>4.6', 'zs', null, 4.6e-21, 'limit']);
  assert.deepEqual(hl('', '', '<26 ns'), ['<26', 'ns', null, 2.6e-8, 'limit']);
  assert.deepEqual(hl('stbl', '', '>45 Py'), ['stbl', null, '>45 Py', null, 'stable']);
  assert.deepEqual(hl('p-unst', '', ''), ['p-unst', null, null, null, 'none']);
  assert.deepEqual(hl('', '', ''), [null, null, null, null, 'none']);
  assert.throws(() => halfLife({ t: '5', unit: 'fortnight', dt: '' }));
});

test('the unbound rule: p-unst, or no measured half-life or one below 1 ns, and only n/p emission', () => {
  const h = (/** @type {string} */ t, /** @type {string} */ unit, dt = '') =>
    halfLife({ t, unit, dt });
  assert.ok(isUnbound(h('139', 'ys'), ['n'])); // ⁴H
  assert.ok(isUnbound(h('', '', '<26 ns'), ['n'])); // ¹⁸B, a limit is not a measurement
  assert.ok(isUnbound(h('p-unst', ''), ['p'])); // ³Li
  assert.ok(isUnbound(h('294', 'ys'), ['n', '3n'])); // ⁶H, unknown branches count
  assert.ok(!isUnbound(h('81.9', 'as'), ['A'])); // ⁸Be decays to two α
  assert.ok(!isUnbound(h('1.12', 's'), ['B+', 'p', 'A'])); // ¹⁰⁵Sb, a long-lived p emitter
  assert.ok(!isUnbound(h('2', 'ns'), ['n'])); // measured and not below 1 ns
  assert.ok(!isUnbound(h('', ''), [])); // nothing listed
});

test('mode kinds: daughter shifts, aliases and clusters', () => {
  const zOfSym = new Map([
    ['C', 6],
    ['Ne', 10],
    ['He', 2],
  ]);
  const k = (/** @type {string} */ key) => {
    const r = kindOf(key, zOfSym);
    return [r.key, r.dz, r.da];
  };
  assert.deepEqual(k('B-n'), ['B-n', 1, -1]);
  assert.deepEqual(k('B+pA'), ['B+pA', -4, -5]);
  assert.deepEqual(k('B'), ['B-', 1, 0]);
  assert.deepEqual(k('EC+B+'), ['B+', -1, 0]);
  assert.deepEqual(k('14C'), ['14C', -6, -14]);
  assert.deepEqual(k('24Ne+26Ne'), ['24Ne+26Ne', -10, -24]);
  assert.deepEqual(k('SF'), ['SF', null, null]);
  assert.throws(() => kindOf('3He2', zOfSym));
});

test('AME2020 rct2_1 rows give S(n) and S(p) with their uncertainties', () => {
  const row =
    ' 128 I   53    6826.1315    0.0471   6746.5044    3.5654  -9112.5913   54.5681  13036.9445    3.5632   6147.8189    3.5635   6163.4659    4.1471';
  const r = /** @type {any} */ (parseRct(row, RCT2).get('53-128'));
  assert.deepEqual(
    [r.sn.value, r.sn.unc, r.sp.value, r.sp.unc],
    [6826.1315, 0.0471, 6746.5044, 3.5654],
  );
  const est = parseRct('   3 Li   3       *                 -6800#     2000#', RCT2).get('3-3');
  assert.deepEqual([est?.sn, est?.sp?.value, est?.sp?.estimated], [null, -6800, true]);
});

test('blob encodings: exact pico-u masses, branch fractions and mode flags', () => {
  assert.equal(picoU(127.905809355), 127905809355000n);
  assert.equal(Number(picoU(3.01604928132)) / 1e12, 3.01604928132);
  assert.throws(() => picoU(1.0000000000001));
  assert.deepEqual(
    ['93.1', '~100', '<1.5', '8.3#', '?', '5.5e-5'].map(branchFraction),
    [0.931, 1, 0.015, 0.083, 0, 5.5e-7],
  );
  const f = (/** @type {any[]} */ m, parts = false) => modeFlags(m, parts);
  assert.equal(f(['p', '?', null, 1, 1, null]), MODE_FLAG.UNKNOWN | MODE_FLAG.NO_Q);
  assert.equal(f(['IT', '~100', null, 11, 13, 472.2]), MODE_FLAG.APPROX);
  assert.equal(f(['B+', '100', null, 10, 12, 2843.3], true), MODE_FLAG.TOTAL);
  assert.equal(f(['SF', '<1', null, null, null, null]), MODE_FLAG.UPPER_LIMIT | MODE_FLAG.NO_Q);
});
