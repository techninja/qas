/**
 * Seed-sweep tests of realism.js (split from realism.test.js).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry, runTests, selectTests, parseSeeds } from '../registry.js';
import {
  checkSeeds,
  register,
  seedBlocks,
  seedBaselines,
  seedExperiments,
  WATER_CLUSTER_BOX,
} from './realism.js';
import { APPROVED_540, NO_APPROVALS } from './approvalFixture.js';
const RAD = Math.PI / 180;
/** Minimal Reference_Dataset with the T23 entries and the given bond entries. */
function water(base, o, r, deg) {
  const h = (/** @type {number} */ a) => ({
    x: o.x + r * Math.cos(a),
    y: o.y + r * Math.sin(a),
    z: o.z,
  });
  const [w, hh] = WATER_CLUSTER_BOX;
  const wrapXY = (/** @type {any} */ p) => ({
    ...p,
    x: ((p.x % w) + w) % w,
    y: ((p.y % hh) + hh) % hh,
  });
  const atoms = [
    { i: base, el: 'H', ...wrapXY(h(0)) },
    { i: base + 1, el: 'O', ...wrapXY(o) },
    { i: base + 2, el: 'H', ...wrapXY(h(deg * RAD)) },
  ];
  return {
    atoms,
    bonds: [
      { i: base, j: base + 1, pair: 'H-O' },
      { i: base + 1, j: base + 2, pair: 'H-O' },
    ],
  };
}
const t23Row = (/** @type {{atoms: any[], bonds: any[]}[]} */ ws, extra = {}) => ({
  block: 'run',
  status: 'ok',
  overflow: 0,
  atoms: { init: [], final: ws.flatMap((w) => w.atoms) },
  bond_list: ws.flatMap((w) => w.bonds),
  ...extra,
});
test('seed blocks: one per test on knallgas/h2_f2/methane_burn, seeds +0..+5, output detail (old definitions)', () => {
  const md = NO_APPROVALS;
  assert.deepEqual(
    seedBaselines(md).map((c) => c.id),
    ['T4', 'T5', 'T9'],
  );
  assert.deepEqual(
    seedExperiments(md).map((e) => e.id),
    ['T17', 'T21'],
  );
  const bs = Object.fromEntries(seedBlocks({}, md).map((b) => [b.id, b]));
  assert.deepEqual(Object.keys(bs), ['T4', 'T5', 'T9', 'T17', 'T21']);
  for (const b of Object.values(bs)) {
    assert.deepEqual(b.axes.seed, ['+0', '+1', '+2', '+3', '+4', '+5']);
    assert.ok(!('preset' in b.axes));
  }
  assert.deepEqual(bs.T5.axes, {
    scene: ['knallgas'],
    spark: [10],
    frames: [3010],
    seed: bs.T5.axes.seed,
  });
  assert.deepEqual(bs.T5.output, ['reaction']);
  assert.deepEqual(bs.T5.detail, ['output']);
  assert.deepEqual(bs.T9.axes.spark, [40]);
  assert.deepEqual(bs.T9.axes.frames, [540]);
  assert.deepEqual(bs.T4.axes.frames, [30]);
  assert.deepEqual(seedBlocks({ seeds: parseSeeds('+0..+2') }, md)[0].axes.seed, [
    '+0',
    '+1',
    '+2',
  ]);
  assert.deepEqual(seedBlocks({ seeds: parseSeeds('7,9') }, md)[0].axes.seed, [7, 9]);
});
test('seed blocks with the task 5.40 rows approved: T5, T9 and T21 leave the sweep', () => {
  const md = APPROVED_540;
  assert.deepEqual(
    seedBaselines(md).map((c) => c.id),
    ['T4'],
  );
  assert.deepEqual(
    seedExperiments(md).map((e) => e.id),
    ['T17'],
  );
  assert.deepEqual(
    seedBlocks({}, md).map((b) => b.id),
    ['T4', 'T17'],
  );
});
/** Synthetic seed-sweep rows: T4 passes everywhere, T9 passes only at +0. */
function seedRows(tokens) {
  const rows = [];
  const t4 = 'frame\tbonds\tke_ratio\tbond_log\n30\t12\t1.0\t';
  tokens.forEach((_, k) => {
    rows.push({
      block: 'T4',
      coords: [0, 0, 0, k],
      seed: 11 + k,
      status: 'ok',
      output: { stdout: t4, stderr: '' },
    });
    rows.push({
      block: 'T5',
      coords: [1, 0, 0, k],
      seed: 11 + k,
      status: 'ok',
      output: { stdout: '', stderr: 'bond types = OH:8 OO:0 HH:0' },
    });
    rows.push({
      block: 'T9',
      coords: [2, 0, 0, k],
      seed: 11 + k,
      status: 'ok',
      output: { stdout: '', stderr: `  bonds  FH:${k === 0 ? 4 : 0} FF:0` },
    });
    rows.push({
      block: 'T17',
      coords: [3, 0, 0, k],
      seed: 5 + k,
      status: 'ok',
      overflow: 0,
      formed: { 'C-O': 2 },
    });
    rows.push({
      block: 'T21',
      coords: [4, 0, 0, k],
      seed: 11 + k,
      status: 'ok',
      overflow: 0,
      bonds: { 'H-O': 8 },
    });
  });
  return rows.reverse(); // order must not matter
}
test('checkSeeds: per-seed results per test and seed-dependent tests', () => {
  const r = checkSeeds(seedRows([0, 1, 2]), { seeds: parseSeeds('+0..+2') }, NO_APPROVALS);
  assert.equal(r.metrics.T4, '+0✓ +1✓ +2✓');
  assert.equal(r.metrics.T9, '+0✓ +1✗ +2✗');
  assert.equal(r.pass, false);
  assert.match(r.detail, /seed-dependent: T9/);
  assert.match(r.detail, /T9 seed \+1 \(12\): FAIL HF=0 FF=0/);
  assert.match(r.detail, /T17 seed \+0 \(5\): PASS co_formed=2/);
});
test('checkSeeds: missing rows and error rows fail', () => {
  const rows = seedRows([0, 1, 2, 3, 4, 5]).filter((r) => !(r.block === 'T4' && r.coords[3] === 5));
  const r = checkSeeds(rows, {}, NO_APPROVALS);
  assert.equal(r.pass, false);
  assert.match(r.detail, /missing rows: T4 \(5\/6 rows\)/);
  const err = seedRows([0]).map((x) =>
    x.block === 'T21' ? { ...x, status: 'error', error: 'boom' } : x,
  );
  assert.equal(checkSeeds(err, { seeds: parseSeeds('+0') }, NO_APPROVALS).metrics.T21, '+0✗');
});
test('registry: SEEDS is opt-in; T23 and BOND_AUDIT run by default', () => {
  const reg = createRegistry();
  register(reg);
  const ids = (/** @type {any} */ o) => selectTests(reg.list(), o).tests.map((t) => t.id);
  assert.deepEqual(ids({}), ['T23', 'BOND_AUDIT']);
  assert.deepEqual(ids({ ids: ['SEEDS'] }), ['SEEDS']);
  assert.deepEqual(ids({ seeds: parseSeeds('+0..+5') }), ['SEEDS']);
  assert.deepEqual(ids({ ids: ['T23'], seeds: parseSeeds('+0..+1') }), ['T23', 'SEEDS']);
});
test('registry: SEEDS and T23 share one Matrix_Sweep with --seeds blocks and an exact cell count', async () => {
  const reg = createRegistry();
  register(reg, NO_APPROVALS);
  const calls = [];
  const seeds = parseSeeds('+0..+1');
  const runMatrix = async (/** @type {any} */ spec, /** @type {any} */ opts) => {
    calls.push({ spec, opts });
    const rows = seedRows([0, 1]).map((r) => ({ ...r, block: `SEEDS.${r.block}` }));
    rows.push({ ...t23Row([water(0, { x: 500, y: 600, z: 0 }, 95.78, 104.48)]), block: 'T23.run' });
    return { code: 0, rows };
  };
  const tests = selectTests(reg.list(), { ids: ['T23'], seeds }).tests;
  const res = await runTests(tests, { config: null, seeds }, { runMatrix });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.maxCells, 1 + 5 * 2);
  const seedSpecs = calls[0].spec.blocks.filter((b) => b.id.startsWith('SEEDS.'));
  assert.deepEqual(
    seedSpecs.map((b) => b.id),
    ['SEEDS.T4', 'SEEDS.T5', 'SEEDS.T9', 'SEEDS.T17', 'SEEDS.T21'],
  );
  assert.ok(seedSpecs.every((b) => b.axes.seed.join() === '+0,+1'));
  const by = Object.fromEntries(res.map((r) => [r.id, r]));
  assert.equal(by.T23.pass, true);
  assert.equal(by.SEEDS.metrics.T9, '+0✓ +1✗');
});
