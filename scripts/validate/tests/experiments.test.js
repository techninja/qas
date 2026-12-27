/**
 * Unit tests for the experiment tests (T6, T12–T14, T17–T21) on synthetic
 * Matrix_Rows. No CLI is spawned.
 * **Validates: Requirements 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 22.29**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../registry.js';
import { buildSpec } from '../matrixTests.js';
import {
  activeExperiments,
  GATES,
  SPARK_D,
  bondsWith,
  maxHPerF,
  meanNearest,
  micDist,
  register,
  toTest,
  T24,
  T24_SEEDS,
  composition,
  parseFormula,
  waterMax,
  waterNeed,
} from './experiments.js';
import { APPROVED_540, NO_APPROVALS } from './approvalFixture.js';
// The old definitions (T21 in force); the approved state is tested separately.
const EXPERIMENTS = activeExperiments(NO_APPROVALS);
const by = Object.fromEntries(EXPERIMENTS.map((e) => [e.id, toTest(e)]));
/** One-row input for `check`. */
const rows = (/** @type {Record<string, any>} */ r) => [
  {
    block: 'run',
    status: 'ok',
    overflow: 0,
    bonds: {},
    formed: {},
    broken: {},
    products: {},
    ...r,
  },
];
const at = (i, el, x, y = 0, z = 0) => ({ i, el, x, y, z });
test('registers T6 as a gate and T12–T14, T17–T21, T24 as targets, one block each', () => {
  const reg = createRegistry();
  register(reg, NO_APPROVALS);
  assert.deepEqual(reg.ids(), [
    'T6',
    'T12',
    'T13',
    'T14',
    'T17',
    'T18',
    'T19',
    'T20',
    'T21',
    'T24',
  ]);
  for (const t of reg.list()) {
    assert.equal(t.kind, t.id === 'T6' ? 'gate' : 'target');
    // T24's matrix depends on its task 5.40 approval row ('' = none).
    const m = typeof t.matrix === 'function' ? t.matrix({}, '') : t.matrix;
    assert.equal(m.length, 1);
  }
  assert.deepEqual(
    GATES.map((g) => g.id),
    ['T6'],
  );
});
test('with the T21 retirement row approved, T21 is not registered', () => {
  const reg = createRegistry();
  register(reg, APPROVED_540);
  assert.ok(!reg.ids().includes('T21'));
  assert.equal(reg.ids().length, 9);
});
test('all experiments fit in one Matrix_Spec; sparked scenes use spark-at D with N + D frames', () => {
  const spec = buildSpec(
    EXPERIMENTS.map((e) => toTest(e)),
    { config: 'baseline' },
  );
  assert.equal(spec.blocks.length, EXPERIMENTS.length);
  const t21 = spec.blocks.find((b) => b.id === 'T21.run');
  assert.deepEqual(t21.axes, {
    scene: ['knallgas'],
    frames: [3000 + SPARK_D],
    spark: [SPARK_D],
    preset: ['baseline'],
  });
  const t6 = spec.blocks.find((b) => b.id === 'T6.run');
  assert.deepEqual(t6.axes, {
    scene: ['argon_water'],
    frames: [300],
    bath: [298],
    preset: ['baseline'],
  });
});
test('T6 fails on any reported bond involving Ar', () => {
  assert.equal(by.T6.check(rows({ bonds: { 'H-O': 30 } })).pass, true);
  const r = by.T6.check(rows({ bonds: { 'H-O': 30, 'Ar-O': 1, 'Ar-Ar': 2 } }));
  assert.deepEqual([r.pass, r.metrics], [false, { ar_bonds: 3 }]);
  assert.equal(bondsWith({ 'Ar-H': 1, 'H-O': 4 }, 'Ar'), 1);
});
test('buffer overflow fails a test that would otherwise pass', () => {
  const r = by.T6.check(rows({ overflow: 2 }));
  assert.equal(r.pass, false);
  assert.match(r.detail, /overflow/);
});
test('count-based targets read broken, formed, bonds, and products', () => {
  assert.equal(by.T12.check(rows({ broken: { 'O-O': 1 } })).pass, true);
  assert.equal(by.T12.check(rows({ broken: { 'H-O': 3 } })).pass, false);
  assert.deepEqual(by.T17.check(rows({ formed: { 'C-O': 2, 'H-O': 5 } })).metrics, {
    co_formed: 2,
    oh_formed: 5,
  });
  assert.equal(by.T17.check(rows({ formed: { 'H-O': 5 } })).pass, false);
  assert.equal(by.T18.check(rows({ products: { H2O: 1, Cl: 1 } })).pass, true);
  assert.equal(by.T19.check(rows({ bonds: { 'Na-O': 1 } })).pass, true);
  assert.equal(by.T21.check(rows({ bonds: { 'H-O': 8 } })).pass, true);
  assert.equal(by.T21.check(rows({ bonds: { 'H-O': 7 } })).pass, false);
});
test('T13 and T14 compare frame-0 and final positions with the minimum image', () => {
  const near = [at(0, 'Na', 100), at(1, 'Cl', 300)],
    far = [at(0, 'Na', 100), at(1, 'Cl', 900)];
  assert.equal(by.T13.check(rows({ atoms: { init: near, final: far } })).pass, true);
  assert.equal(by.T13.check(rows({ atoms: { init: far, final: near } })).pass, false);
  // Across the x boundary of a 3200 pm box, 50 and 3150 are 100 pm apart.
  assert.equal(micDist(at(0, 'Ar', 50), at(1, 'Ar', 3150), [3200, 3200, 3200]), 100);
  const spread = [at(0, 'Ar', 0), at(1, 'Ar', 1000), at(2, 'Ar', 2000)];
  const tight = [at(0, 'Ar', 50), at(1, 'Ar', 3150), at(2, 'Ar', 1600)];
  assert.equal(meanNearest(spread, 'Ar', [3200, 3200, 3200]), 1000);
  const r = by.T14.check(rows({ atoms: { init: spread, final: tight } }));
  assert.equal(r.pass, true);
  assert.equal(by.T14.check(rows({})).pass, false);
});
test('T20 counts H per F from atoms and bond_list, whatever the index order', () => {
  const final = [at(0, 'F', 0), at(1, 'H', 0), at(2, 'H', 0), at(3, 'O', 0)];
  const one = {
    atoms: { init: final, final },
    bonds: { 'F-H': 1, 'H-O': 1 },
    bond_list: [
      { i: 1, j: 0, pair: 'F-H' },
      { i: 2, j: 3, pair: 'H-O' },
    ],
  };
  assert.equal(maxHPerF(one), 1);
  assert.deepEqual(by.T20.check(rows(one)).metrics, { hf_bonds: 1, ho_bonds: 1, max_h_per_f: 1 });
  const two = {
    ...one,
    bond_list: [
      { i: 1, j: 0, pair: 'F-H' },
      { i: 0, j: 2, pair: 'F-H' },
    ],
  };
  assert.equal(by.T20.check(rows(two)).pass, false);
});
// ── T24 (task 24.1) ──
const knallInit = [
  ...Array.from({ length: 16 }, (_, i) => at(i, 'H', i)),
  ...Array.from({ length: 8 }, (_, i) => at(16 + i, 'O', i)),
];
const t24Row = (/** @type {Record<string, any>} */ r) => ({
  block: 'run',
  scene: 'knallgas',
  status: 'ok',
  overflow: 0,
  atoms: { init: knallInit, final: knallInit },
  ...r,
});
test('T24: one block over knallgas and knallgas_3d_ign, seeds +0..+5 listed, spark at D with 3000 + D frames', () => {
  assert.equal(T24.kind, 'target');
  assert.equal(T24.expected_products, 'H2O');
  assert.deepEqual(T24.matrix({}, '')[0].axes, {
    scene: ['knallgas', 'knallgas_3d_ign'],
    frames: [3000 + SPARK_D],
    spark: [SPARK_D],
    seed: ['+0', '+1', '+2', '+3', '+4', '+5'],
  });
  assert.deepEqual(T24.matrix({}, '')[0].detail, ['atoms']);
  const spec = buildSpec([{ ...T24, matrix: T24.matrix({}, '') }], { config: 'baseline' });
  assert.deepEqual(spec.blocks[0].axes.preset, ['baseline']);
});
test('T24: stoichiometric maximum from composition; k = 50%', () => {
  assert.deepEqual(parseFormula('H2O'), { H: 2, O: 1 });
  assert.deepEqual(parseFormula('HO2'), { H: 1, O: 2 });
  assert.deepEqual(composition(t24Row({})), { H: 16, O: 8 });
  // products fallback: baseline knallgas end state
  const base = { H: 12, HO: 4, O: 2, O2: 1 };
  assert.deepEqual(composition({ products: base }), { H: 16, O: 8 });
  assert.equal(waterMax({ H: 16, O: 8 }), 8);
  assert.equal(waterNeed(8), 4);
  assert.equal(waterMax({ H: 128, O: 64 }), 64);
  assert.equal(waterMax({ H: 16, O: 2 }), 2);
});
test('T24: passes only when every seed reaches the threshold', () => {
  const ok = T24_SEEDS.map((_, k) =>
    t24Row({ seed: 11 + k, products: { H2O: 4 + (k % 2), H2: 2, O2: 1 } }),
  );
  const r = T24.check(ok, {}, '');
  assert.equal(r.pass, true, r.detail);
  assert.equal(r.metrics.h2o_min, 4);
  assert.equal(r.metrics.need, 'knallgas:4');
  const bad = [...ok.slice(0, 5), t24Row({ seed: 16, products: { H: 12, HO: 4, O: 2, O2: 1 } })];
  const f = T24.check(bad, {}, '');
  assert.equal(f.pass, false);
  assert.match(f.metrics.h2o, /knallgas@seed=16:0$/);
  assert.match(f.detail, /knallgas@seed=16 \{H:12 HO:4 O:2 O2:1\}/);
  assert.match(f.detail, /H2O 0 < 4/);
  const over = T24.check([t24Row({ seed: 11, overflow: 1, products: { H2O: 8 } })], {}, '');
  assert.equal(over.pass, false);
  assert.equal(T24.check([], {}, '').pass, false);
});
