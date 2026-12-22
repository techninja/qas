/**
 * Unit tests for T37 (`argon_liquid`) and T38 (`argon_phase`).
 * **Validates: Requirements 19.3, 19.5, 19.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TESTS } from './phaseA3.js';
import {
  T37,
  T37_EQUIL,
  T37_FRAMES,
  T37_STRIDE,
  checkT37,
  obsPressure,
  t37Metrics,
} from './phaseA3T37.js';
import { T38, T38_FRAMES, T38_STRIDE, checkT38, t38Metrics } from './phaseA3T38.js';
const L = 2292.4;
/** Simple-cubic lattice of n³ Ar at spacing a, shifted by `dx` per atom index for drift. */
const lattice = (n, a, shift = () => [0, 0, 0]) => {
  const out = [];
  for (let x = 0; x < n; x++)
    for (let y = 0; y < n; y++)
      for (let z = 0; z < n; z++) {
        const k = out.length,
          [sx, sy, sz] = shift(k);
        out.push([x * a + sx, y * a + sy, z * a + sz].map((v) => ((v % L) + L) % L));
      }
  return out;
};
const trajFrame = (frame, pos) => ({
  frame,
  i: pos.map((_, k) => k),
  el: pos.map(() => 'Ar'),
  pos: pos.flat(),
  vel: Array(3 * pos.length).fill(0),
  q: Array(pos.length).fill(0),
});
/** Header + rows of the `--obs` frame table with P = p(frame). */
const obsOut = (frames, p) =>
  [
    'frame\tke_kj\tke_target\tke_ratio\tbonds\tz_mean_pm\tz_max_pm\tspike\tevents\tbond_log\tT_K\tP_bar\tke_kj\tpe_kj\tetot_kj\tn_trans',
    ...Array.from(
      { length: frames },
      (_, k) => `${k + 1}\t1\t1\t1\t0\t0\t0\t\t0\t\t85.00\t${p(k + 1).toFixed(3)}\t1\t1\t1\t0`,
    ),
  ].join('\n');
test('T37 and T38 are in phaseA3 TESTS with the stated blocks', () => {
  assert.deepEqual(TESTS.slice(0, 2), [T37, T38]);
  const [a] = T37.matrix;
  assert.deepEqual(a.axes.scene, ['argon_liquid']);
  assert.deepEqual(a.axes.frames, [T37_FRAMES]);
  assert.equal(a.axes.seed.length, 6);
  assert.deepEqual(a.output, ['obs']);
  assert.deepEqual(a.detail, [`traj:${T37_STRIDE}`, 'output']);
  assert.deepEqual(a.obs_window, [T37_EQUIL, T37_FRAMES]);
  const [b] = T38.matrix;
  assert.deepEqual(b.axes.scene, ['argon_phase']);
  assert.deepEqual(b.axes.frames, [T38_FRAMES]);
  assert.deepEqual(b.axes.bath, [60, 150]);
  assert.equal(b.axes.seed.length, 6);
  assert.deepEqual(b.detail, [`traj:${T38_STRIDE}`]);
});
test('obsPressure reads P_bar per frame, with an empty bond_log column', () => {
  const ps = obsPressure(obsOut(3, (f) => f * 0.5));
  assert.deepEqual(ps, [
    { frame: 1, p: 0.5 },
    { frame: 2, p: 1 },
    { frame: 3, p: 1.5 },
  ]);
  assert.deepEqual(obsPressure('frame\tke_kj\n1\t2'), []);
});
test('t37Metrics: lattice peak, window-only pressure, D = 0 when static and > 0 under drift', () => {
  // Static 8³ lattice at a = L/8 (286.55 pm), snapshots at frames 0–8000.
  const a = L / 8;
  const frames = [];
  for (let t = 0; t <= T37_FRAMES / T37_STRIDE; t++)
    frames.push(trajFrame(t * T37_STRIDE, lattice(8, a)));
  const row = {
    traj: { stride: T37_STRIDE, frames },
    output: { stdout: obsOut(T37_FRAMES, (f) => (f <= T37_EQUIL ? 999 : 0.8)) },
  };
  const m = t37Metrics(row);
  assert.ok(Math.abs(/** @type {number} */ (m.peak) - a) < 2, `${m.peak}`);
  assert.ok(Math.abs(/** @type {number} */ (m.p) - 0.8) < 1e-9, `${m.p}`);
  assert.equal(m.nP, T37_FRAMES - T37_EQUIL);
  assert.equal(m.snaps, 61);
  assert.ok(Math.abs(/** @type {number} */ (m.d)) < 1e-15, `${m.d}`);
  // Ballistic drift of 6 pm per 150 fs on x for every atom: MSD = (v t)², slope fit gives D > 0.
  const drift = [];
  for (let t = 0; t <= 60; t++)
    drift.push(
      trajFrame(
        T37_EQUIL + t * T37_STRIDE,
        lattice(8, a, () => [6 * t, 0, 0]),
      ),
    );
  const md = t37Metrics({
    traj: { stride: T37_STRIDE, frames: drift },
    output: { stdout: obsOut(10, () => 1) },
  });
  assert.ok(/** @type {number} */ (md.d) > 0);
  assert.equal(t37Metrics({ traj: { stride: 1, frames: [] } }).error, 'no traj/output detail');
});
test('checkT37 fails on out-of-band P and missing detail', () => {
  const a = L / 8;
  const frames = Array.from({ length: 61 }, (_, t) =>
    trajFrame(T37_EQUIL + t * T37_STRIDE, lattice(8, a)),
  );
  const row = {
    block: 'run',
    seed: '38',
    status: 'ok',
    overflow: 0,
    traj: { stride: T37_STRIDE, frames },
    output: { stdout: obsOut(T37_FRAMES, () => 450) },
  };
  const r = checkT37([row]);
  assert.equal(r.pass, false);
  assert.match(r.detail, /P 450\.00 outside/);
  assert.match(r.detail, /r_peak 28\d\.\d outside/);
  assert.match(
    checkT37([{ block: 'run', seed: '38', status: 'ok', overflow: 0 }]).detail,
    /no traj\/output detail/,
  );
  assert.equal(checkT37([]).pass, false);
});
test('t38Metrics and checkT38: clusters of ≥ 10 within the σ cutoff, halves by bath', () => {
  const B = 6400;
  // 20 Ar in a tight 5×2×2 block at 200 pm (one cluster) and 236 isolated Ar on a 1000 pm grid offset.
  const tight = [];
  for (let x = 0; x < 5; x++)
    for (let y = 0; y < 2; y++)
      for (let z = 0; z < 2; z++) tight.push([100 + 200 * x, 100 + 200 * y, 100 + 200 * z]);
  const iso = [];
  for (let x = 0; x < 6 && iso.length < 236; x++)
    for (let y = 0; y < 6; y++)
      for (let z = 0; z < 7 && iso.length < 236; z++)
        if (x + y + z > 0) iso.push([2000 + 700 * (x % 6), 700 * y + 2000, (700 * z + 2000) % B]);
  const cond = [...tight, ...iso.slice(0, 236)];
  const gas = [...tight.map(([x, y, z], k) => [x + 600 * k, y, z]), ...iso.slice(0, 236)].map((p) =>
    p.map((v) => v % B),
  );
  const traj = (pos) => ({
    stride: T38_STRIDE,
    frames: [0, 50000, 100000].map((f) => trajFrame(f, pos)),
  });
  const m = t38Metrics({ traj: traj(cond) });
  assert.ok(Math.abs(/** @type {number} */ (m.frac) - 20 / 256) < 1e-12, `${m.frac}`);
  assert.equal(m.snaps, 2);
  assert.equal(m.largest, 20);
  const row = (bath, seed, pos) => ({
    block: 'run',
    bath,
    seed,
    status: 'ok',
    overflow: 0,
    traj: traj(pos),
  });
  const r = checkT38([row(60, '39', cond), row(150, '39', gas)]);
  assert.equal(r.pass, false);
  assert.match(r.detail, /60 K seed 39: FAIL frac 0\.078 <= 0\.5/);
  assert.match(r.detail, /150 K seed 39: PASS frac:0\.000/);
  assert.equal(r.metrics.hot, '1/1');
  assert.equal(r.metrics.cold, '0/1');
  const onlyHot = checkT38([row(150, '39', gas)]);
  assert.equal(onlyHot.pass, false);
  assert.match(onlyHot.detail, /no Matrix_Row at 60 K/);
});
