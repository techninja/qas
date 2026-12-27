/**
 * Unit tests for T34 (`ozone`).
 * **Validates: Requirements 17.2, 17.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T34, T34_FRAMES, checkT34, o3Fragments, t34Metrics } from './phaseA2T34.js';
import { TESTS } from './phaseA2.js';
const DEG = Math.PI / 180;
/** Bent O₃ with arms `r` pm and apex angle `th` degrees, centre at (x0, 0, 0). */
const bent = (r, th, x0 = 0) => [
  [x0 + r * Math.cos((th / 2) * DEG), r * Math.sin((th / 2) * DEG), 0],
  [x0, 0, 0],
  [x0 + r * Math.cos((th / 2) * DEG), -r * Math.sin((th / 2) * DEG), 0],
];
/**
 * Row with one bent O₃ (slots 0–2, bonds 0–1, 1–2), one O₂ (3–4), and an
 * O₄ chain (5–8). `ozone` sets the O₃ shape; the O₃ sits near the box edge
 * at x0 = 2390 so that the minimum image matters.
 */
const ozRow = (seed, products, { r = 127.2, th = 116.8, more = {} } = {}) => {
  const pos = [
    ...bent(r, th, 2390),
    [500, 500, 500],
    [620, 500, 500],
    [1000, 1000, 1000],
    [1130, 1000, 1000],
    [1260, 1000, 1000],
    [1390, 1000, 1000],
  ].map((p) => p.map((v) => ((v % 2400) + 2400) % 2400));
  const bonds = [
    [0, 1],
    [1, 2],
    [3, 4],
    [5, 6],
    [6, 7],
    [7, 8],
  ];
  return {
    block: 'run',
    seed,
    status: 'ok',
    overflow: 0,
    products,
    traj: {
      stride: T34_FRAMES,
      frames: [
        {
          frame: T34_FRAMES,
          i: [...Array(9).keys()],
          el: Array(9).fill('O'),
          pos: pos.flat(),
          vel: Array(27).fill(0),
          q: Array(9).fill(0),
        },
      ],
    },
    bond_list: bonds.map(([i, j]) => ({ i, j, pair: 'O-O' })),
    ...more,
  };
};
test('T34 is in phaseA2 TESTS with one run block over six seeds at 6000 frames, photolysis at frame 10, traj and bond_list', () => {
  assert.ok(TESTS.includes(T34));
  assert.equal(T34.kind, 'target');
  const [b] = T34.matrix;
  assert.deepEqual(b.axes.scene, ['ozone']);
  assert.deepEqual(b.axes.frames, [T34_FRAMES]);
  assert.deepEqual(b.axes.spark, [10]);
  assert.equal(b.axes.seed.length, 6);
  assert.deepEqual(b.detail, [`traj:${T34_FRAMES}`, 'bond_list']);
});
test('o3Fragments keeps only three-O components', () => {
  const atoms = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ i, el: 'O', x: 0, y: 0, z: 0 }));
  const f = o3Fragments(atoms, [
    { i: 0, j: 1 },
    { i: 1, j: 2 },
    { i: 3, j: 4 },
    { i: 4, j: 5 },
    { i: 5, j: 6 },
  ]);
  assert.equal(f.frags.length, 1);
  assert.deepEqual(
    f.atoms.map((a) => a.i),
    [0, 1, 2],
  );
  assert.equal(f.bonds.length, 2);
});
test('t34Metrics: mean O–O and O–O–O of the final O₃ across the periodic boundary; others reported', () => {
  const m = t34Metrics(ozRow('35', { O3: 1, O2: 1, O4: 1 }));
  assert.equal(m.O3, 1);
  assert.equal(m.frags, 1);
  assert.ok(Math.abs(/** @type {number} */ (m.r) - 127.2) < 1e-6, `${m.r}`);
  assert.ok(Math.abs(/** @type {number} */ (m.theta) - 116.8) < 1e-6, `${m.theta}`);
  assert.deepEqual(m.others, ['O4:1']);
  assert.equal(t34Metrics({ block: 'run', products: {} }).error, 'no traj/bond_list detail');
});
test('checkT34 passes on O₃ ≥ 1 with reference geometry on every seed', () => {
  const ok = checkT34([
    ozRow('35', { O3: 1, O2: 1, O4: 1 }),
    ozRow('36', { O3: 1, O2: 1, O4: 1 }, { r: 130, th: 118 }),
  ]);
  assert.equal(ok.pass, true, ok.detail);
  assert.equal(ok.metrics.seeds, '2/2');
  assert.match(ok.metrics['seed 35'], /other:O4:1/);
});
test('checkT34 fails on no O₃, geometry outside the band, and a bad row', () => {
  const none = checkT34([ozRow('35', { O2: 1, O4: 1 })]);
  assert.equal(none.pass, false);
  assert.match(none.detail, /O3 0 < 1/);
  const longR = checkT34([ozRow('35', { O3: 1 }, { r: 145 })]);
  assert.equal(longR.pass, false);
  assert.match(longR.detail, /r_OO 145\.0 outside/);
  const wide = checkT34([ozRow('35', { O3: 1 }, { th: 150 })]);
  assert.equal(wide.pass, false);
  assert.match(wide.detail, /θ_OOO 150\.0 outside/);
  const err = checkT34([{ block: 'run', seed: '35', status: 'error', error: 'boom', overflow: 0 }]);
  assert.equal(err.pass, false);
  assert.match(err.detail, /boom/);
  assert.equal(checkT34([]).pass, false);
});
