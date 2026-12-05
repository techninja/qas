/**
 * Collision events from Snapshot velocity changes (task 17.2): a lone atom
 * that bounces clicks with its impact speed, a vibrating bonded pair whose
 * centre of mass is steady does not, small changes and fragments in a bond
 * event are skipped, and nothing is derived without a previous Snapshot of
 * the same epoch at an earlier frame.
 *
 * **Validates: Requirements 23.4, 23.6, 23.8**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLLISION_DV, createEventReader } from './audioEvents.js';
import { speciesWavenumber } from './audioPitch.js';
import { fakeSnapshot } from './audioSnapKit.js';

/** Atoms 5 (lone), 6–7 (bonded), 8 (lone, slow change), 3–4 (bonded this frame), at velocity sign `s`. */
const scene = (/** @type {number} */ s, extra = {}) =>
  fakeSnapshot({
    atoms: [
      { id: 5, mass: 16, x: 300, y: 200, vx: 2 * s },
      { id: 6, x: 900, vx: 3 * s },
      { id: 7, x: 974, vx: -3 * s },
      { id: 8, x: 1500, vy: 0.2 * s },
      { id: 3, x: 1800, vx: 4 * s },
      { id: 4, x: 1900, vx: -4 * s + 1 },
    ],
    bonds: [[6, 7]],
    ...extra,
  });

test('a bounce clicks at its impact speed; a vibrating molecule and small changes do not', () => {
  const r = createEventReader();
  assert.deepEqual(r.read(scene(1, { frame: 1 })).collisions, [], 'no previous Snapshot');
  const got = r.read(
    scene(-1, {
      frame: 2,
      bonds: [
        [6, 7],
        [3, 4],
      ],
      events: [[3, 4, 1]],
    }),
  );
  assert.equal(got.collisions.length, 1);
  const [hit] = got.collisions;
  assert.deepEqual([hit.kind, hit.ids, hit.x, hit.y, hit.speed], ['collision', [5], 300, 200, 4]);
  assert.equal(hit.energy, 0.5 * 16 * 16, '½·M·Δv² in kJ/mol');
  assert.equal(hit.wn, speciesWavenumber(16));
  assert.ok(0.4 < COLLISION_DV, 'atom 8 changed by 0.4 pm/fs: below the threshold');
});

test('a fragment is judged by its centre of mass, as a whole', () => {
  const r = createEventReader();
  r.read(
    scene(1, {
      frame: 1,
      bonds: [
        [6, 7],
        [5, 6],
      ],
    }),
  );
  const got = r.read(
    scene(1, {
      frame: 2,
      bonds: [
        [6, 7],
        [5, 6],
      ],
    }),
  );
  assert.deepEqual(got.collisions, [], 'nothing changed');
  const moved = fakeSnapshot({
    frame: 3,
    atoms: [
      { id: 5, mass: 16, vx: 2 },
      { id: 6, vx: 3 + 17 },
      { id: 7, vx: -3 + 17 },
    ],
    bonds: [
      [6, 7],
      [5, 6],
    ],
  });
  const [hit] = r.read(moved).collisions;
  assert.ok(Math.abs(hit.speed - (2 * 1.008 * 17) / (16 + 2 * 1.008)) < 1e-12);
});

test('no collisions across a new epoch, a repeated frame, or for an atom new to this Snapshot', () => {
  const r = createEventReader();
  r.read(scene(1, { frame: 4 }));
  assert.deepEqual(r.read(scene(-1, { frame: 4 })).collisions, [], 'the same frame again');
  assert.deepEqual(r.read(scene(1, { epoch: 2, frame: 5 })).collisions, [], 'a new epoch');
  const grown = scene(-1, { epoch: 2, frame: 6 });
  const r2 = createEventReader();
  r2.read(
    fakeSnapshot({
      epoch: 2,
      frame: 5,
      atoms: [
        { id: 6, vx: 3 },
        { id: 7, vx: -3 },
      ],
      bonds: [[6, 7]],
    }),
  );
  assert.deepEqual(r2.read(grown).collisions, [], 'atom 5 is new: its fragment is skipped');
  r.reset();
  assert.deepEqual(r.read(scene(-1, { epoch: 2, frame: 9 })).collisions, [], 'after a reset');
});
