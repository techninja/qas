/**
 * Unit tests for T31 (`nacl_dissolve_3d`).
 * **Validates: Requirements 15.1, 15.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T31, T31_FRAMES, checkT31, naLeft, t31Metrics } from './phaseA2T31.js';
import { TESTS } from './phaseA2.js';
/**
 * Traj frame with one Na at the box centre ringed by six O at `rNaO` (±x,
 * ±y, ±z), one Cl at `rCl` along a diagonal, and a far O at 600 pm.
 */
const frame = (k, rNaO, rCl) => {
  const c = 800;
  const at = [
    ['Na', c, c, 0],
    ['O', c + rNaO, c, 0],
    ['O', c - rNaO, c, 0],
    ['O', c, c + rNaO, 0],
    ['O', c, c - rNaO, 0],
    ['O', c, c, rNaO],
    ['O', c, c, -rNaO],
    ['O', c + 600, c, 0],
    ['Cl', c + rCl / Math.SQRT2, c + rCl / Math.SQRT2, 0],
  ];
  return {
    frame: k,
    i: at.map((_, j) => j),
    el: at.map((a) => a[0]),
    pos: at.flatMap((a) => a.slice(1)),
    vel: at.flatMap(() => [0, 0, 0]),
    q: at.map(() => 0),
    comp: null,
  };
};
const row = (seed, rNaO, rCl, more = {}) => ({
  block: 'run',
  seed,
  status: 'ok',
  overflow: 0,
  traj: { stride: 1000, frames: [0, 20000, 30000, 40000].map((k) => frame(k, rNaO, rCl)) },
  ...more,
});
test('T31 is in phaseA2 TESTS and runs nacl_dissolve_3d for 40000 frames over six seeds', () => {
  assert.ok(TESTS.includes(T31));
  assert.equal(T31.matrix[0].axes.scene[0], 'nacl_dissolve_3d');
  assert.equal(T31.matrix[0].axes.frames[0], T31_FRAMES);
  assert.equal(T31.matrix[0].axes.seed.length, 6);
  assert.deepEqual(T31.matrix[0].detail, ['traj:1000']);
});
test('naLeft counts Na with no Cl within 350 pm (minimum image)', () => {
  const na = { i: 0, el: 'Na', x: 10, y: 10, z: 0 };
  assert.equal(naLeft([na, { i: 1, el: 'Cl', x: 1590, y: 10, z: 282 }]), 0);
  assert.equal(naLeft([na, { i: 1, el: 'Cl', x: 400, y: 10, z: 0 }]), 1);
});
test('T31 passes with six O at 243 pm and fails a shell at 300 pm', () => {
  const m = t31Metrics(row('31', 243, 800));
  assert.equal(m.left, 1);
  assert.equal(m.frames, 3);
  assert.ok(Math.abs(m.r - 243) <= 2.5, `peak ${m.r}`);
  assert.ok(Math.abs(m.cn - 6) < 1e-9, `cn ${m.cn}`);
  const ok = checkT31([row('31', 243, 800), row('32', 243, 282)]);
  assert.equal(ok.pass, true, ok.detail);
  assert.match(ok.metrics['seed 32'], /^left:0\/1 r_NaO:24\d\.\d n_hyd:6\.00/);
  const bad = checkT31([row('31', 300, 800)]);
  assert.equal(bad.pass, false);
  assert.match(bad.detail, /seed 31: FAIL r_NaO 30\d\.\d outside 243 ± 14.15 pm/);
  assert.equal(checkT31([row('31', 243, 800, { status: 'error', error: 'x' })]).pass, false);
  assert.match(
    checkT31([{ block: 'run', seed: '31', status: 'ok', overflow: 0 }]).detail,
    /no traj detail/,
  );
  assert.equal(checkT31([]).pass, false);
});
