/**
 * Canvas_LOD cloud set (canvas-first-ui task 31.3, Req 41.4; design §34): `nearestForClouds`
 * partitions the atoms into a cloud set of at most `max` and a glow set, disjoint and covering;
 * the Selection's atoms come first, then those nearest the Camera focus; equal distances rank
 * by atom id whatever the input order; the 2D view leaves depth out; and the incumbents'
 * hysteresis keeps an atom at the cut from changing sides until another is clearly nearer.
 * `lodFocus` is the Camera focus (anchor + pan, the slab depth in 3D) and `lodAtoms` the
 * minimum image about the view's centre. (Property 47 itself is task 31.4.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOD_SLACK, lodAtoms, lodFocus, nearestForClouds } from '#sim/splat/splatLod.js';

/** Atoms 1…n on the x axis, atom k at x = 10·k pm (so nearer the origin is a lower id). */
const line = (/** @type {number} */ n) =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, x: 10 * (i + 1), y: 0, z: 0 }));
const ORIGIN = [0, 0, 0];

/** The partition's invariants: disjoint, covering, cloud set ≤ max. */
function assertPartition(atoms, { cloud, glow }, max) {
  const ids = atoms.map((a) => a.id);
  assert.ok(cloud.length <= max, `cloud ${cloud.length} ≤ ${max}`);
  assert.equal(cloud.length, Math.min(max, atoms.length));
  assert.equal(new Set([...cloud, ...glow]).size, cloud.length + glow.length, 'disjoint');
  assert.deepEqual(
    [...cloud, ...glow].sort((a, b) => a - b),
    [...ids].sort((a, b) => a - b),
  );
}

test('the cloud set is the max nearest the focus; the glow set the rest, disjoint and covering', () => {
  const atoms = line(10).reverse(); // input order must not matter
  for (const max of [0, 1, 3, 9, 10, 64]) {
    const p = nearestForClouds(atoms, ORIGIN, null, max);
    assertPartition(atoms, p, max);
    assert.deepEqual(
      p.cloud,
      line(Math.min(max, 10)).map((a) => a.id),
      `max ${max}: nearest first`,
    );
  }
  assert.deepEqual(nearestForClouds(atoms, [100, 0, 0], [], 2).cloud, [10, 9], 'follows the focus');
  assert.deepEqual(nearestForClouds(atoms, ORIGIN, [], 2).glow, [10, 9, 8, 7, 6, 5, 4, 3]);
  assert.deepEqual(nearestForClouds([], ORIGIN, [], 64), { cloud: [], glow: [] });
  assert.deepEqual(nearestForClouds(atoms, ORIGIN, [], NaN).cloud, [], 'no limit: no clouds');
});

test('the Selection comes first, then the atoms nearest the focus', () => {
  const atoms = line(10);
  const p = nearestForClouds(atoms, ORIGIN, new Set([9, 7]), 4);
  assertPartition(atoms, p, 4);
  assert.deepEqual(p.cloud, [7, 9, 1, 2], 'the Selection (nearest first), then the focus');
  const big = nearestForClouds(atoms, ORIGIN, [10, 8, 6, 4, 2], 3);
  assert.deepEqual(big.cloud, [2, 4, 6], 'a Selection over the limit: its atoms nearest the focus');
  assert.deepEqual(
    nearestForClouds(atoms, ORIGIN, [99], 2).cloud,
    [1, 2],
    'an unknown id is no atom',
  );
});

test('ties rank by atom id, whatever the input order', () => {
  // Eight atoms exactly 50 pm from the focus (3-4-5 and axis points): all at one distance.
  const at = [
    [50, 0],
    [0, 50],
    [-50, 0],
    [0, -50],
    [30, 40],
    [40, -30],
    [-30, 40],
    [-40, -30],
  ];
  const ids = [5, 3, 8, 1, 7, 2, 6, 4];
  const ring = at.map(([x, y], i) => ({ id: ids[i], x, y, z: 0 }));
  const want = [1, 2, 3, 4];
  for (const order of [ring, [...ring].reverse(), [...ring.slice(3), ...ring.slice(0, 3)]]) {
    const p = nearestForClouds(order, ORIGIN, [], 4, { keep: new Set() });
    assert.deepEqual(p.cloud, want);
    assertPartition(order, p, 4);
  }
  assert.deepEqual(
    nearestForClouds(ring, [0, 0, 0], [], 4).cloud,
    nearestForClouds(ring, [0, 0, 0], [], 4).cloud,
    'the same input gives the same set',
  );
});

test('the 2D view ranks in the screen plane; the 3D view counts depth', () => {
  const atoms = [
    { id: 1, x: 30, y: 0, z: 0 },
    { id: 2, x: 0, y: 0, z: 200 }, // over the focus on screen, far behind it in depth
  ];
  assert.deepEqual(nearestForClouds(atoms, ORIGIN, [], 1, { flat: true }).cloud, [2]);
  assert.deepEqual(nearestForClouds(atoms, ORIGIN, [], 1).cloud, [1]);
});

test('hysteresis: an incumbent keeps its place until another atom is clearly nearer', () => {
  const at = (/** @type {number} */ x) => [
    { id: 1, x: 100, y: 0, z: 0 },
    { id: 2, x, y: 0, z: 0 },
  ];
  const keep = new Set([1]);
  const near = 100 * (1 - LOD_SLACK);
  assert.deepEqual(nearestForClouds(at(95), ORIGIN, [], 1).cloud, [2], 'no hysteresis: the nearer');
  assert.deepEqual(
    nearestForClouds(at(95), ORIGIN, [], 1, { keep }).cloud,
    [1],
    'just nearer: kept',
  );
  assert.deepEqual(nearestForClouds(at(near - 1), ORIGIN, [], 1, { keep }).cloud, [2], 'clearly');
  const p = nearestForClouds(at(95), ORIGIN, [2], 1, { keep });
  assert.deepEqual(p.cloud, [2], 'the Selection still comes first');
  assert.deepEqual(nearestForClouds(at(95), ORIGIN, [], 1, { keep, slack: 0 }).cloud, [2]);
});

test('lodFocus is the anchor moved by the pan, at the slab depth in 3D; lodAtoms wrap about the centre', () => {
  const xf = { focus: [1000, 600, 0], panX: 200, panY: -50, persp: false };
  assert.deepEqual(lodFocus(/** @type {any} */ ({ xf }), [2000, 1200, 600]), {
    focus: [1200, 550, 0],
    flat: true,
  });
  const persp = { xf: { ...xf, persp: true }, slab: { active: true, depth: -120 } };
  assert.deepEqual(lodFocus(/** @type {any} */ (persp), [2000, 1200, 600]), {
    focus: [1200, 550, -120],
    flat: false,
  });
  assert.deepEqual(lodFocus(null, [2000, 1200, 600]), { focus: [1000, 600, 0], flat: true });
  const box = [2000, 1200, 600];
  const view = { center: [100, 600, 0] }; // near the left edge: an atom at x 1950 is 150 pm left of it
  const [a] = lodAtoms([{ id: 7, x: 1950, y: 600, z: 290 }], view, box);
  assert.deepEqual(a, { id: 7, x: -50, y: 600, z: 290 });
  assert.deepEqual(lodAtoms([{ id: 1, x: 10, y: 20 }], null, box)[0], {
    id: 1,
    x: 10,
    y: 20,
    z: 0,
  });
});
