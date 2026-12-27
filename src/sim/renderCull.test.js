/**
 * renderCull: locality sphere, minimum-image wrapping and LOD bands (task 24.7).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cullAtoms, mic, LOD } from './renderCull.js';

const box = [1000, 1000, 1000];
const center = [500, 500, 0];

test('mic wraps to the nearest image and leaves non-periodic axes alone', () => {
  assert.equal(mic(900, 1000), -100);
  assert.equal(mic(-600, 1000), 400);
  assert.equal(mic(120, 1000), 120);
  assert.equal(mic(5000, 0), 5000);
});

test('inside the sphere is drawn, outside is skipped', () => {
  const pos = [500, 500, 0, 500, 900, 0];
  const r = cullAtoms(pos, 2, { center, box, radius: 300 });
  assert.equal(r.lod[0], LOD.FULL);
  assert.equal(r.lod[1], LOD.SKIP);
  assert.deepEqual(r.counts, [1, 0, 0, 1]);
});

test('an atom across the periodic boundary is wrapped next to the focus', () => {
  // Focus near x = 0; an atom at x = 980 is 40 pm away through the boundary.
  const r = cullAtoms([980, 500, 0], 1, { center: [20, 500, 0], box, radius: 100 });
  assert.equal(r.lod[0], LOD.FULL);
  assert.ok(Math.abs(r.wrapped[0] - -20) < 1e-9);
  assert.ok(Math.abs(r.dist[0] - 40) < 1e-9);
});

test('LOD bands: full, mid, far, skipped by distance / R', () => {
  const R = 100;
  const xs = [40, 70, 95, 120];
  const pos = xs.flatMap((dx) => [500 + dx, 500, 0]);
  const r = cullAtoms(pos, 4, { center, box, radius: R, bands: [0.5, 0.8] });
  assert.deepEqual([...r.lod], [LOD.FULL, LOD.MID, LOD.FAR, LOD.SKIP]);
});

test('R = Infinity keeps every atom at full detail', () => {
  const r = cullAtoms([0, 0, 0, 999, 999, 400], 2, { center, box });
  assert.deepEqual([...r.lod], [LOD.FULL, LOD.FULL]);
});
