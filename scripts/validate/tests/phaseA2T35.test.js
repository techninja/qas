/**
 * Unit tests for T35 (`ammonia_gas`) and T36 (`n2_h2`).
 * **Validates: Requirements 18.2, 18.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T35, T35_FRAMES, T35_STRIDE, checkT35, nh3Fragments, t35Metrics } from './phaseA2T35.js';
import { T36, T36_FRAMES, checkT36 } from './phaseA2T36.js';
import { TESTS } from './phaseA2.js';
const DEG = Math.PI / 180;
/**
 * Pyramidal NH₃ (N at `c`, three H at length `r` and H–N–H angle `th`):
 * H directions at polar angle β from the C₃ axis with cos θ = (3cos²β − 1)/2.
 */
const nh3 = (c, r, th) => {
  const beta = Math.acos(Math.sqrt((2 * Math.cos(th * DEG) + 1) / 3));
  const hs = [0, 120, 240].map((p) => [
    c[0] + r * Math.sin(beta) * Math.cos(p * DEG),
    c[1] + r * Math.sin(beta) * Math.sin(p * DEG),
    c[2] + r * Math.cos(beta),
  ]);
  return [c, ...hs];
};
const wrap = (/** @type {number[]} */ p) => p.map((v) => ((v % 2400) + 2400) % 2400);
/** Row with two NH₃ (slots 0–3 across the x boundary, 4–7) and an NH₂ + H (8–11). */
const amRow = (seed, { r = 101.2, th = 106.67, more = {} } = {}) => {
  const pos = [
    ...nh3([2395, 100, 100], r, th),
    ...nh3([800, 800, 800], r, th),
    [1500, 1500, 1500],
    [1601, 1500, 1500],
    [1500, 1601, 1500],
    [1800, 1800, 1800],
  ].map(wrap);
  const el = ['N', 'H', 'H', 'H', 'N', 'H', 'H', 'H', 'N', 'H', 'H', 'H'];
  const frame = (f) => ({
    frame: f,
    i: [...Array(12).keys()],
    el,
    pos: pos.flat(),
    vel: Array(36).fill(0),
    q: Array(12).fill(0),
  });
  const bonds = [
    [0, 1],
    [0, 2],
    [0, 3],
    [4, 5],
    [4, 6],
    [4, 7],
    [8, 9],
    [8, 10],
  ];
  return {
    block: 'run',
    seed,
    status: 'ok',
    overflow: 0,
    products: { H3N: 2, H2N: 1, H: 1 },
    broken: {},
    formed: {},
    traj: { stride: T35_STRIDE, frames: [frame(0), frame(T35_STRIDE), frame(T35_FRAMES)] },
    bond_list: bonds.map(([i, j]) => ({ i, j, pair: 'H-N' })),
    ...more,
  };
};
test('T35 and T36 are in phaseA2 TESTS with one run block over six seeds', () => {
  assert.ok(TESTS.includes(T35) && TESTS.includes(T36));
  const [a] = T35.matrix;
  assert.deepEqual(a.axes.scene, ['ammonia_gas']);
  assert.deepEqual(a.axes.frames, [T35_FRAMES]);
  assert.equal(a.axes.seed.length, 6);
  assert.deepEqual(a.detail, [`traj:${T35_STRIDE}`, 'bond_list']);
  const [b] = T36.matrix;
  assert.deepEqual(b.axes.scene, ['n2_h2']);
  assert.deepEqual(b.axes.frames, [T36_FRAMES]);
  assert.equal(b.axes.seed.length, 6);
});
test('nh3Fragments keeps only one-N three-H components', () => {
  const atoms = ['N', 'H', 'H', 'H', 'N', 'H', 'H', 'N', 'N'].map((el, i) => ({ i, el }));
  const f = nh3Fragments(atoms, [
    { i: 0, j: 1 },
    { i: 0, j: 2 },
    { i: 0, j: 3 },
    { i: 4, j: 5 },
    { i: 4, j: 6 },
    { i: 7, j: 8 },
  ]);
  assert.equal(f.count, 1);
  assert.deepEqual([...f.ids].sort(), [0, 1, 2, 3]);
  assert.equal(f.bonds.length, 3);
});
test('t35Metrics: mean N–H and H–N–H over the frames after 0, across the periodic boundary', () => {
  const m = t35Metrics(amRow('36'));
  assert.equal(m.nh3, 2);
  assert.equal(m.frames, 2);
  assert.equal(m.nR, 12);
  assert.equal(m.nTheta, 12);
  assert.ok(Math.abs(/** @type {number} */ (m.r) - 101.2) < 1e-6, `${m.r}`);
  assert.ok(Math.abs(/** @type {number} */ (m.theta) - 106.67) < 1e-6, `${m.theta}`);
  assert.equal(t35Metrics({ block: 'run', products: {} }).error, 'no traj/bond_list detail');
});
test('checkT35 needs 32 intact NH₃, no H–N break, and reference geometry', () => {
  // Fixture has 2 NH₃, so every seed fails on intactness but geometry passes.
  const few = checkT35([amRow('36')]);
  assert.equal(few.pass, false);
  assert.match(few.detail, /NH₃ 2\/32 intact/);
  assert.doesNotMatch(few.detail, /r_NH .* outside|θ_HNH .* outside/);
  const bad = checkT35([amRow('36', { r: 115, th: 120, more: { broken: { 'H-N': 3 } } })]);
  assert.match(bad.detail, /broken H-N 3/);
  assert.match(bad.detail, /r_NH 115\.00 outside/);
  assert.match(bad.detail, /θ_HNH 120\.00 outside/);
  assert.match(
    checkT35([{ block: 'run', seed: '36', status: 'error', error: 'boom', overflow: 0 }]).detail,
    /boom/,
  );
  assert.equal(checkT35([]).pass, false);
});
test('checkT36 passes on no N–N broken and no N–H formed on every seed', () => {
  const row = (seed, broken = {}, formed = {}) => ({
    block: 'run',
    seed,
    status: 'ok',
    overflow: 0,
    broken,
    formed,
    products: { N2: 16, H2: 48 },
  });
  const ok = checkT36([row('37'), row('38', { 'H-H': 1 }, { 'N-N': 2 })]);
  assert.equal(ok.pass, true, ok.detail);
  assert.equal(ok.metrics.seeds, '2/2');
  assert.match(ok.metrics['seed 38'], /formed\.N-N:2 broken\.H-H:1 N2:16 H2:48 other:none/);
  const nn = checkT36([row('37', { 'N-N': 1 })]);
  assert.equal(nn.pass, false);
  assert.match(nn.detail, /broken N-N 1/);
  const nh = checkT36([row('37', {}, { 'H-N': 2 })]);
  assert.match(nh.detail, /formed H-N 2/);
  assert.equal(checkT36([{ ...row('37'), status: 'error' }]).pass, false);
  assert.equal(checkT36([]).pass, false);
});
