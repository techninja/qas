import { test } from 'node:test';
import assert from 'node:assert/strict';
import { argvToBlock, checkRows, directResults, foldSpec, verdict } from './fold.js';
import { CASES } from './tests/baseline.js';
import { GATES } from './tests/experiments.js';

const presets = ['baseline', 'x'];
const sparkFrame = () => 10;

test('argvToBlock maps flags to axes and output items', () => {
  const b = argvToBlock('r0', ['water_cluster', '300', '--bath', '600', '--atoms'], { presets });
  assert.deepEqual(b.axes, {
    scene: ['water_cluster'],
    preset: presets,
    bath: [600],
    frames: [300],
  });
  assert.deepEqual(b.output, ['atoms']);
  assert.deepEqual(b.detail, ['output']);
});

test('legacy --spark becomes spark-at D with D extra frames', () => {
  const b = argvToBlock('r0', ['knallgas', '3000', '--spark', '--reaction'], {
    presets,
    sparkFrame,
  });
  assert.deepEqual(b.axes.spark, [10]);
  assert.deepEqual(b.axes.frames, [3010]);
  assert.deepEqual(b.output, ['reaction']);
  assert.throws(() => argvToBlock('r0', ['knallgas', '30', '--spark'], { presets }), /spark frame/);
  assert.throws(
    () => argvToBlock('r0', ['knallgas', '30', '--sweep'], { presets }),
    /no matrix equivalent/,
  );
});

test('foldSpec gives one block per run; direct T3 has none', () => {
  const spec = foldSpec(CASES, presets, { knallgas: 10, h2_f2: 10 });
  const ids = spec.blocks.map((b) => b.id);
  assert.ok(ids.includes('T1.r0') && !ids.some((id) => id.startsWith('T3.')));
  assert.equal(new Set(ids).size, ids.length);
});

test('direct T3 runs once per preset and is merged into checkRows in case order', async () => {
  const t3 = CASES.find((c) => c.id === 'T3');
  const seen = [];
  const run = async (/** @type {string[]} */ argv) => (seen.push(argv), { stdout: '', stderr: '' });
  const direct = await directResults(CASES, presets, run);
  assert.deepEqual(seen, [
    ['--pair-profile', 'H,O', '--config', 'baseline'],
    ['--pair-profile', 'H,O', '--config', 'x'],
  ]);
  assert.equal(direct.x.T3.metric, 'no profile');
  const r = checkRows(CASES, presets, [], [], direct);
  assert.equal(Object.keys(r.x)[2], 'T3');
  assert.equal(r.x.T3.metric, 'no profile');
  assert.equal(checkRows([t3], presets, []).x.T3.metric, 'not run');
});

test('checkRows applies check per preset and fails error rows', () => {
  const t4 = CASES.find((c) => c.id === 'T4');
  const tsv =
    'frame\tke\tke_target\tke_ratio\tbonds\tz\tz_max\tspike\tevents\tbond_log\n30\t1\t1\t1\t12\t0\t0\t0\t0\t\n';
  const rows = [
    { block: 'T4.r0', preset: 'baseline', status: 'ok', output: { stdout: tsv, stderr: '' } },
    {
      block: 'T4.r0',
      preset: 'x',
      status: 'error',
      error: 'boom',
      output: { stdout: '', stderr: '' },
    },
  ];
  const r = checkRows([t4], presets, rows);
  assert.equal(r.baseline.T4.pass, t4.check(tsv, '').pass);
  assert.equal(r.x.T4.pass, false);
  assert.match(r.x.T4.metric, /boom/);
});

test('verdict: reference passes must hold; T5 known failure must not get worse', () => {
  const bt = (oh, oo) => `  bond types = OH:${oh} OO:${oo} HH:0`;
  const res = (pass, stderr = '') => ({
    pass,
    metric: '',
    expected: '',
    stdout: [],
    stderr: [stderr],
  });
  const ref = { T1: res(true), T5: res(false, bt(3, 3)) };
  assert.deepEqual(verdict(ref, { T1: res(true), T5: res(false, bt(3, 3)) }), {
    fold: true,
    regressions: [],
  });
  assert.deepEqual(verdict(ref, { T1: res(false), T5: res(false, bt(4, 2)) }), {
    fold: false,
    regressions: ['T1'],
  });
  assert.deepEqual(verdict(ref, { T1: res(true), T5: res(false, bt(0, 5)) }), {
    fold: false,
    regressions: ['T5'],
  });
});
test('matrix-backed T6 joins the fold sweep per preset and is checked on its rows', () => {
  const spec = foldSpec([], presets, {}, GATES);
  assert.deepEqual(
    spec.blocks.map((b) => b.id),
    ['T6.run'],
  );
  assert.deepEqual(spec.blocks[0].axes.preset, presets);
  const row = (preset, bonds) => ({ block: 'T6.run', preset, status: 'ok', overflow: 0, bonds });
  const r = checkRows(
    [],
    presets,
    [row('baseline', { 'H-O': 30 }), row('x', { 'Ar-O': 1 })],
    GATES,
  );
  assert.deepEqual([r.baseline.T6.pass, r.x.T6.pass], [true, false]);
  assert.equal(r.x.T6.metric, 'ar_bonds=1');
  assert.deepEqual(verdict(r.baseline, r.x), { fold: false, regressions: ['T6'] });
});
