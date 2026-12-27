/** Unit tests for the `traj` detail parser. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTraj, trajAtoms } from './parseDumps.js';

const line = JSON.stringify({
  block: 'b',
  status: 'ok',
  traj: {
    stride: 5,
    frames: [
      {
        frame: 0,
        i: [0, 3],
        el: ['H', 'O'],
        pos: [1, 2, 3, 4, 5, 6],
        vel: [0.1, 0, 0, 0, null, 0],
        q: [0.41, -0.82],
        comp: null,
      },
      {
        frame: 5,
        i: [3],
        el: ['O'],
        pos: [7, 8, 9],
        vel: [0, 0, 0],
        q: [0],
        comp: { z: [8], n: [-1], ne: [9], formal: [-1] },
      },
    ],
  },
});

test('parseTraj reads frames into typed arrays', () => {
  const t = parseTraj(line);
  assert.ok(t);
  assert.equal(t.stride, 5);
  assert.deepEqual(
    t.frames.map((f) => f.frame),
    [0, 5],
  );
  const [f0, f1] = t.frames;
  assert.ok(
    f0.i instanceof Int32Array && f0.pos instanceof Float64Array && f0.q instanceof Float64Array,
  );
  assert.deepEqual([...f0.i], [0, 3]);
  assert.deepEqual(f0.el, ['H', 'O']);
  assert.deepEqual([...f0.q], [0.41, -0.82]);
  assert.ok(Number.isNaN(f0.vel[4]), 'null velocity reads as NaN');
  assert.equal(f0.comp, null);
  assert.ok(f1.comp && f1.comp.n instanceof Int16Array);
  assert.deepEqual([f1.comp.z[0], f1.comp.n[0], f1.comp.ne[0], f1.comp.formal[0]], [8, -1, 9, -1]);
  assert.deepEqual(parseTraj(JSON.parse(line)), t);
  assert.deepEqual(parseTraj(JSON.parse(line).traj), t);
});

test('parseTraj returns null without traj and rejects mismatched lists', () => {
  assert.equal(parseTraj({ block: 'b' }), null);
  const bad = {
    stride: 1,
    frames: [{ frame: 0, i: [0], el: ['H'], pos: [1, 2], vel: [0, 0, 0], q: [0], comp: null }],
  };
  assert.throws(() => parseTraj(bad), /per-atom lists/);
});

test('trajAtoms gives Atom snapshots per frame', () => {
  const t = parseTraj(line);
  assert.ok(t);
  assert.deepEqual(trajAtoms(t), [
    [
      { i: 0, el: 'H', x: 1, y: 2, z: 3 },
      { i: 3, el: 'O', x: 4, y: 5, z: 6 },
    ],
    [{ i: 3, el: 'O', x: 7, y: 8, z: 9 }],
  ]);
});
