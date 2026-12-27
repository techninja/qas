/**
 * Unit tests for T39, T41 (`water_liquid`) and T40 (`water_vapor`).
 * **Validates: Requirements 20.1, 20.3, 20.4, 20.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TESTS } from './phaseA3.js';
import {
  T39,
  T39_EQUIL,
  T39_FRAMES,
  T39_STRIDE,
  checkT39,
  t39Metrics,
  waterDensity,
} from './phaseA3T39.js';
import { T40, T40_FRAMES, T40_STRIDE, checkT40, t40Metrics } from './phaseA3T40.js';
import { T41, T41_FRAMES, T41_STRIDE, checkT41, t41Metrics } from './phaseA3T41.js';
const wrap = (/** @type {number} */ v, /** @type {number} */ L) => ((v % L) + L) % L;
/**
 * One H₂O per O position: H1 96 pm along +x (the donor H of a linear
 * H-bond to an O 280 pm further along x), H2 at 104.5° in the xy plane.
 * @param {number[][]} os @param {number} L
 */
const waters = (os, L) => {
  const atoms = [];
  for (const [x, y, z] of os) {
    atoms.push(['O', x, y, z], ['H', x + 96, y, z], ['H', x - 24.0, y + 92.9, z]);
  }
  return atoms.map(([el, x, y, z]) => ({
    el: String(el),
    p: [x, y, z].map((v) => wrap(Number(v), L)),
  }));
};
const trajFrame = (
  /** @type {number} */ frame,
  /** @type {{ el: string, p: number[] }[]} */ atoms,
) => ({
  frame,
  i: atoms.map((_, k) => k),
  el: atoms.map((a) => a.el),
  pos: atoms.flatMap((a) => a.p),
  vel: Array(3 * atoms.length).fill(0),
  q: Array(atoms.length).fill(0),
});
const traj = (
  /** @type {number} */ stride,
  /** @type {number} */ frames,
  /** @type {any[]} */ atoms,
) => ({
  stride,
  frames: Array.from({ length: frames / stride + 1 }, (_, t) => trajFrame(t * stride, atoms)),
});
/** Header + rows of the `--obs` frame table with P = p(frame). */
const obsOut = (/** @type {number} */ frames, /** @type {(f: number) => number} */ p) =>
  [
    'frame\tke_kj\tke_target\tke_ratio\tbonds\tz_mean_pm\tz_max_pm\tspike\tevents\tbond_log\tT_K\tP_bar\tke_kj\tpe_kj\tetot_kj\tn_trans',
    ...Array.from(
      { length: frames },
      (_, k) => `${k + 1}\t1\t1\t1\t0\t0\t0\t\t0\t\t298.00\t${p(k + 1).toFixed(3)}\t1\t1\t1\t0`,
    ),
  ].join('\n');
/** n³ O positions on a simple-cubic lattice of spacing a. */
const cubic = (/** @type {number} */ nn, /** @type {number} */ a) => {
  const out = [];
  for (let x = 0; x < nn; x++)
    for (let y = 0; y < nn; y++) for (let z = 0; z < nn; z++) out.push([x * a, y * a, z * a]);
  return out;
};
test('T39–T41 are in phaseA3 TESTS with the stated blocks', () => {
  assert.deepEqual(TESTS.slice(2), [T39, T40, T41]);
  const [a] = T39.matrix;
  assert.deepEqual(a.axes.scene, ['water_liquid']);
  assert.deepEqual(a.axes.frames, [T39_FRAMES]);
  assert.equal(a.axes.seed.length, 6);
  assert.deepEqual(a.detail, [`traj:${T39_STRIDE}`, 'output']);
  assert.deepEqual(a.obs_window, [T39_EQUIL, T39_FRAMES]);
  assert.deepEqual(T40.matrix[0].axes.scene, ['water_vapor']);
  assert.deepEqual(T40.matrix[0].detail, [`traj:${T40_STRIDE}`]);
  assert.deepEqual(T41.matrix[0].axes.scene, ['water_liquid']);
  assert.deepEqual(T41.matrix[0].detail, [`traj:${T41_STRIDE}`]);
});
test('waterDensity: 128 H₂O in the 1564 pm cube ≈ 1000.9 kg/m³, 64 in 12000 pm ≈ 1.108', () => {
  assert.ok(Math.abs(waterDensity(128, [1564, 1564, 1564]) - 1000.9) < 0.1);
  assert.ok(Math.abs(waterDensity(64, [12000, 12000, 12000]) - 1.108) < 0.001);
});
test('t39Metrics and checkT39: lattice peak, density from intact H₂O, D = 0 when static', () => {
  const L = 1564,
    a = L / 4;
  const atoms = waters(cubic(4, a), L);
  const row = {
    block: 'run',
    seed: '8',
    status: 'ok',
    overflow: 0,
    products: { H2O: 64 },
    traj: traj(T39_STRIDE, T39_FRAMES, atoms),
    output: { stdout: obsOut(T39_FRAMES, (f) => (f <= T39_EQUIL ? 1e5 : 7000)) },
  };
  const m = t39Metrics(row);
  assert.ok(Math.abs(/** @type {number} */ (m.peak) - a) < 3, `${m.peak}`);
  assert.equal(m.snaps, 51);
  assert.ok(Math.abs(/** @type {number} */ (m.p) - 7000) < 1e-6);
  assert.ok(Math.abs(/** @type {number} */ (m.d)) < 1e-15);
  assert.ok(Math.abs(/** @type {number} */ (m.rho) - waterDensity(64, [L, L, L])) < 1e-9);
  const r = checkT39([row]);
  assert.equal(r.pass, false);
  assert.match(r.detail, /r_peak 39\d\.\d outside/);
  assert.match(r.detail, /rho 500\.\d outside/);
  assert.match(r.detail, /P:7000/);
  assert.match(
    checkT39([{ block: 'run', seed: '8', status: 'ok', overflow: 0 }]).detail,
    /no traj\/output detail/,
  );
  assert.equal(checkT39([]).pass, false);
});
test('t41Metrics and checkT41: an H-bonded chain is one cluster, a sparse lattice is not', () => {
  const L = 1564;
  // Five molecules in a line 280 pm apart: four linear H-bonds, one cluster of 5.
  const chain = waters(
    [0, 1, 2, 3, 4].map((k) => [100 + 280 * k, 700, 700]),
    L,
  );
  const m = t41Metrics({ traj: traj(T41_STRIDE, T41_FRAMES, chain) });
  assert.equal(m.frac, 1);
  assert.equal(m.snaps, 11);
  assert.ok(Math.abs(/** @type {number} */ (m.hb) - (2 * 4) / 5) < 1e-12);
  assert.equal(
    checkT41([
      {
        block: 'run',
        seed: '8',
        status: 'ok',
        overflow: 0,
        traj: traj(T41_STRIDE, T41_FRAMES, chain),
      },
    ]).pass,
    true,
  );
  const sparse = waters(cubic(4, L / 4), L);
  const r = checkT41([
    {
      block: 'run',
      seed: '8',
      status: 'ok',
      overflow: 0,
      traj: traj(T41_STRIDE, T41_FRAMES, sparse),
    },
  ]);
  assert.equal(r.pass, false);
  assert.match(r.detail, /FAIL largest 0\.016 <= 0\.9/);
  assert.match(
    checkT41([{ block: 'run', seed: '8', status: 'error', overflow: 0 }]).detail,
    /FAIL status error/,
  );
});
test('t40Metrics and checkT40: isolated vapour passes, a trimer among 10 molecules fails', () => {
  const L = 12000;
  const gas = waters(cubic(2, 6000), L);
  const g = t40Metrics({ traj: traj(T40_STRIDE, T40_FRAMES, gas) });
  assert.equal(g.max, 0);
  assert.equal(g.snaps, 13);
  assert.equal(
    checkT40([
      {
        block: 'run',
        seed: '40',
        status: 'ok',
        overflow: 0,
        traj: traj(T40_STRIDE, T40_FRAMES, gas),
      },
    ]).pass,
    true,
  );
  // 3 H-bonded in a chain + 7 isolated: 0.3 in clusters ≥ 3.
  const os = [
    [1000, 1000, 1000],
    [1280, 1000, 1000],
    [1560, 1000, 1000],
    ...Array.from({ length: 7 }, (_, k) => [4000 + 1000 * k, 6000, 6000]),
  ];
  const tri = waters(os, L);
  const t = t40Metrics({ traj: traj(T40_STRIDE, T40_FRAMES, tri) });
  assert.ok(Math.abs(/** @type {number} */ (t.max) - 0.3) < 1e-12);
  assert.equal(t.largest, 3);
  const r = checkT40([
    {
      block: 'run',
      seed: '40',
      status: 'ok',
      overflow: 0,
      traj: traj(T40_STRIDE, T40_FRAMES, tri),
    },
  ]);
  assert.equal(r.pass, false);
  assert.match(r.detail, /FAIL max 0\.300 >= 0\.2/);
  assert.equal(checkT40([]).pass, false);
});
