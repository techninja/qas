/**
 * Unit tests for T32 (`caf2_precipitate` vs `caf2_control`).
 * **Validates: Requirements 15.3, 15.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T32, T32_FRAMES, T32_SCENES, checkT32, shellFraction, t32Fraction } from './phaseA2T32.js';
import { TESTS } from './phaseA2.js';
/**
 * Traj frame of two cations at (200,200,0) and (1000,1000,0); cation 0 has
 * `k0` anions at `r` pm, cation 1 has `k1`; spare anions far away.
 */
const frame = (k, cat, an, r, k0, k1, nAn) => {
  const at = [
    [cat, 200, 200, 0],
    [cat, 1000, 1000, 0],
  ];
  const ring = (cx, cy, m) => {
    for (let j = 0; j < m; j++)
      at.push([an, cx + r * Math.cos(j * 2.1), cy + r * Math.sin(j * 2.1), 0]);
  };
  ring(200, 200, k0);
  ring(1000, 1000, k1);
  while (at.length < 2 + nAn) at.push([an, 600, 600, 700]);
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
const row = (id, off, k0, k1, more = {}) => {
  const s = T32_SCENES[id];
  const r = id === 'precip' ? 236 : 282;
  return {
    block: id,
    seed: String(s.layout + off),
    status: 'ok',
    overflow: 0,
    traj: {
      stride: 1000,
      frames: [0, 10000, 20000].map((f) => frame(f, s.cat, s.an, r, k0, k1, 4)),
    },
    ...more,
  };
};
test('T32 is in phaseA2 TESTS with precip and control blocks over six seeds at 20000 frames', () => {
  assert.ok(TESTS.includes(T32));
  assert.deepEqual(
    T32.matrix.map((b) => b.axes.scene[0]),
    ['caf2_precipitate', 'caf2_control'],
  );
  for (const b of T32.matrix) {
    assert.equal(b.axes.frames[0], T32_FRAMES);
    assert.equal(b.axes.seed.length, 6);
    assert.deepEqual(b.detail, ['traj:1000']);
  }
});
test('shellFraction counts cations with enough anions inside the cutoff (minimum image)', () => {
  const ca = { i: 0, el: 'Ca', x: 10, y: 10, z: 0 };
  const f = (x) => ({ i: 1, el: 'F', x, y: 10, z: 0 });
  assert.equal(shellFraction([ca, f(1554), f(250)], T32_SCENES.precip), 1);
  assert.equal(shellFraction([ca, f(1554), f(400)], T32_SCENES.precip), 0);
  assert.equal(
    shellFraction(
      [
        { ...ca, el: 'Na' },
        { ...f(300), el: 'Cl' },
      ],
      T32_SCENES.control,
    ),
    1,
  );
  assert.equal(shellFraction([f(10)], T32_SCENES.precip), null);
});
test('T32 pairs rows by seed offset and passes on a ≥ 0.3 difference', () => {
  const m = t32Fraction(row('precip', 0, 2, 3), T32_SCENES.precip);
  assert.equal(m.mean, 1);
  assert.equal(m.frames, 2);
  // Precip 1.0 vs control 0.5 on +0; precip 0.5 vs control 0.5 on +1.
  const rows = [
    row('precip', 0, 2, 2),
    row('control', 1, 1, 0),
    row('control', 0, 1, 0),
    row('precip', 1, 2, 1),
  ];
  const res = checkT32(rows);
  assert.equal(res.pass, false);
  assert.match(res.detail, /seed \+0: PASS f_CaF:1\.000 .* f_NaCl:0\.500 .* diff:0\.500/);
  assert.match(res.detail, /seed \+1: FAIL diff 0\.000 < 0\.3/);
  assert.equal(res.metrics.seeds, '1/2');
  assert.equal(checkT32([rows[0], rows[2]]).pass, true);
  assert.match(checkT32([row('precip', 0, 2, 2)]).detail, /control missing row/);
  assert.match(
    checkT32([row('precip', 0, 2, 2), row('control', 0, 0, 0, { status: 'error', error: 'x' })])
      .detail,
    /control status error \(x\)/,
  );
  assert.equal(checkT32([]).pass, false);
});
