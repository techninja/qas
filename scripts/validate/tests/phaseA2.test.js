/**
 * Unit tests for T30 (`neutralization_3d`) and the T18 no-water report.
 * **Validates: Requirements 14.1, 14.3, 14.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T30, T30_NEED, checkT30, ohFragments } from './phaseA2.js';
import { EXPERIMENTS } from './experimentsList.js';
const row = (seed, products, extra = {}) => ({
  block: 'run',
  seed,
  status: 'ok',
  overflow: 0,
  products,
  ...extra,
});
/** D9 fixed charges of the `ionRow` atoms (OH⁻ O at −1.33). */
const FIXED_Q = [
  -1.33, 0.33, -1.33, 0.33, -1.33, 0.33, -1.33, 0.33, -0.66, 0.33, 0.33, 0.55, 0.55, 0.55, 0.55,
];
/**
 * Frame-0 positions (pm): OH⁻ k at x = 1000·k with its H 96 pm away, the
 * water at x = 4000 (H at +96 pm in x and y), spare H at x = 5000..8000.
 */
const POS0 = [
  ...[0, 1, 2, 3].flatMap((k) => [1000 * k, 0, 0, 1000 * k + 96, 0, 0]),
  ...[4000, 0, 0, 4096, 0, 0, 4000, 96, 0],
  ...[5, 6, 7, 8].flatMap((k) => [1000 * k, 0, 0]),
];
/**
 * A row with 4 OH⁻ (O slots 0, 2, 4, 6, H at 1, 3, 5, 7), one water (O 8,
 * H 9, 10), and 4 spare H (11–14), placed at frame 0 by `POS0`. `extra`
 * bonds are added to the final `bond_list`; `q` are the frame-0 charges.
 */
const ionRow = (seed, extra, products = {}, more = {}, q = FIXED_Q) => ({
  ...row(seed, products, more),
  traj: {
    stride: 20000,
    frames: [
      {
        frame: 0,
        i: [...Array(15).keys()],
        el: ['O', 'H', 'O', 'H', 'O', 'H', 'O', 'H', 'O', 'H', 'H', 'H', 'H', 'H', 'H'],
        pos: POS0,
        q,
      },
    ],
  },
  bond_list: [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [8, 10], ...extra].map(([i, j]) => ({
    i,
    j,
    pair: 'H-O',
  })),
});
test('T30 needs every OH⁻ oxygen in H2O (ceil(0.9 · 4) = 4) on every seed', () => {
  assert.equal(T30_NEED, 4);
  assert.equal(T30.matrix[0].axes.scene[0], 'neutralization_3d');
  assert.equal(T30.matrix[0].axes.seed.length, 6);
  assert.deepEqual(T30.matrix[0].detail, ['traj:20000', 'bond_list']);
  const all = [
    [0, 11],
    [2, 12],
    [4, 13],
    [6, 14],
  ];
  assert.deepEqual(ohFragments(ionRow('30', all)), ['H2O', 'H2O', 'H2O', 'H2O']);
  const r = checkT30([ionRow('30', all, { H2O: 128 })]);
  assert.equal(r.pass, true);
  assert.equal(r.metrics['seed 30'], 'converted:4/4 H3O:0 HO:0 H2O:128');
  // HO = 0 but two OH⁻ joined as H2O2: not converted.
  const peroxide = ionRow(
    '32',
    [
      [0, 11],
      [2, 12],
      [4, 6],
    ],
    { H2O: 122, H2O2: 1 },
  );
  assert.deepEqual(ohFragments(peroxide), ['H2O', 'H2O', 'H2O2', 'H2O2']);
  const bad = checkT30([peroxide]);
  assert.equal(bad.pass, false);
  assert.match(
    bad.detail,
    /seed 32: FAIL converted 2\/4 < 4 converted:2\/4 H3O:0 HO:0 H2O:122 OH⁻ in H2O2,H2O2/,
  );
  assert.equal(checkT30([ionRow('30', all, {}, { status: 'error', error: 'x' })]).pass, false);
  assert.equal(checkT30([ionRow('30', all, {}, { overflow: 1 })]).pass, false);
  assert.match(checkT30([row('30', { H2O: 128 })]).detail, /no traj\/bond_list detail/);
  assert.equal(checkT30([]).pass, false);
});
test('T30 finds the OH⁻ oxygens by frame-0 topology under Charge_Model charges', () => {
  // A Charge_Model (polar-1) solve at load moves two OH⁻ O above −1 and the
  // water O below it; the frame-0 topology still names O 0, 2, 4, 6.
  const solved = [
    -1.12, 0.21, -0.94, 0.12, -1.05, 0.2, -0.88, 0.1, -1.02, 0.4, 0.41, 0.6, 0.62, 0.55, 0.58,
  ];
  const all = [
    [0, 11],
    [2, 12],
    [4, 13],
    [6, 14],
  ];
  const r = ionRow('31', all, { H2O: 128 }, {}, solved);
  assert.deepEqual(ohFragments(r), ['H2O', 'H2O', 'H2O', 'H2O']);
  assert.equal(checkT30([r]).metrics['seed 31'], 'converted:4/4 H3O:0 HO:0 H2O:128');
  // An OH⁻ that left its H at load is no longer an O–H fragment.
  const far = ionRow('31', all, {}, {}, solved);
  far.traj.frames[0].pos = POS0.map((x, k) => (k === 3 ? x + 500 : x));
  assert.equal(ohFragments(far).length, 3);
  assert.match(checkT30([far]).detail, /3 OH⁻ oxygens at load, expected 4/);
});
test('T18 keeps H2O >= 1 and reports H3O, HO, H2O when no H2O forms', () => {
  const t18 = EXPERIMENTS.find((e) => e.id === 'T18');
  const ok = t18.check({ products: { H2O: 1, Cl: 1 } });
  assert.equal(ok.pass, true);
  assert.equal(ok.detail, undefined);
  const none = t18.check({ products: { HO: 1, HCl: 1, Na: 1 } });
  assert.equal(none.pass, false);
  assert.equal(none.detail, 'no H2O formed; final products H3O:0 HO:1 H2O:0');
});
