/**
 * Focal_Slab and locality attenuation (task 17.4) against the renderer's own
 * `buildView`: an out-of-slab event is quieter by exactly the alpha the
 * renderer removes from an atom there, the 2D view has no depth fade, an
 * event outside the locality region (an atom there is not drawn) is muted
 * and steals no voice from the Voice_Budget, and a textured bin sounds at
 * the centroid of its events.
 *
 * **Validates: Requirements 23.9, 23.10, 23.17**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView } from '#sim/renderView.js';
import { aggregate } from './audioEventsBin.js';
import { placeEvents, spotOf } from './audioPan.js';
import { CANVAS, atomsAt, close, ev, monotone, resetScene } from './audioPanKit.js';

beforeEach(resetScene);

test('out of the Focal_Slab an event is quieter by the renderer’s dim; 2D has no depth fade', () => {
  SimState.view = { mode: 'persp', locality: 1, slabDepth: 200, slabThickness: 400 };
  // At the Camera focus x, y, so only the depth changes the gain.
  const column = [200, 0, 400, 450, 700, 950, -100, -400, -950].map((z) => ev(1200, 800, z));
  SimState.atoms = atomsAt(column);
  const view = buildView(CANVAS);
  const { spots } = placeEvents(column, view);
  column.forEach((e, i) => {
    const drawn = view.byId.get(i + 1);
    close(spots.get(e).gain, 1 - drawn._dim);
    assert.equal(spots.get(e).gain === 1, drawn._inSlab, `z ${e.z}: in the slab iff unattenuated`);
  });
  const gainAt = (z) => spots.get(column.find((e) => e.z === z)).gain;
  monotone([400, 450, 700, 950].map(gainAt), -1, 'in front of the slab');
  monotone([0, -100, -400, -950].map(gainAt), -1, 'behind the slab');
  SimState.view.mode = 'ortho';
  const flat = placeEvents(column, buildView(CANVAS)).spots;
  assert.ok(column.every((e) => flat.get(e).gain === 1));
});

test('outside the locality region an event is muted and steals no voice', () => {
  SimState.view = { mode: 'ortho', locality: 0.2, panX: 200, panY: 0 };
  const [cx, cy] = buildView(CANVAS).center;
  const near = Array.from({ length: 8 }, (_, i) => ev(cx - 280 + i * 70, cy + 40, 0, [i], 50));
  const far = ev(cx + 600, cy, 0, [99], 5000); // far louder than any near event
  const events = [...near, far];
  SimState.atoms = atomsAt(events);
  const view = buildView(CANVAS);
  const { audible, spots, muted } = placeEvents(events, view);
  assert.deepEqual([muted, audible.includes(far), spots.has(far)], [1, false, false]);
  events.forEach((e, i) =>
    assert.equal(audible.includes(e), view.byId.has(i + 1), 'drawn = heard'),
  );
  const proximity = (e) => spots.get(e)?.proximity ?? 0;
  const { plays } = aggregate(audible, { cell: 1, budget: 8, proximity });
  assert.deepEqual([plays.length, plays.some((p) => p.event === far)], [8, false]);
  const control = aggregate(events, { cell: 1, budget: 8 }).plays;
  assert.ok(
    control.some((p) => p.event === far),
    'unculled, the loud event takes a voice',
  );
});

test('a textured bin sounds at the centroid of its events', () => {
  const burst = Array.from({ length: 6 }, (_, i) => ev(700 + i * 120, 800 + i * 30));
  const { spots } = placeEvents(burst, buildView(CANVAS));
  const [play] = aggregate(burst, { cell: 2400, threshold: 1 }).plays;
  assert.equal(play.kind, 'texture');
  const s = spotOf(play, spots);
  const each = burst.map((e) => spots.get(e));
  const mean = (/** @type {number[]} */ xs) => xs.reduce((t, v) => t + v, 0) / xs.length;
  close(s.pan, mean(each.map((q) => q.pan)));
  close(s.gain, mean(each.map((q) => q.gain)));
  assert.equal(s.proximity, Math.max(...each.map((q) => q.proximity)));
  assert.ok(s.placed && s.pan > each[0].pan && s.pan < each.at(-1).pan, 'between its ends');
});
