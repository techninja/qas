/**
 * The lamp rays' ring and geometry (subatomic-expansion task 15.13; Req
 * 56.3; design Component 29), pure: each photolysis hit of a delivery kept
 * with its photon energy in eV, source and firing frame; placed at its
 * pair's midpoint from the atoms by page id, j by the minimum image of i,
 * one atom alone when the other has no id; an unplaced pair placed later;
 * a new epoch empties the ring; the fade; the lamp end never wrapped and
 * the pair's end wrapped about the view centre as the atoms are drawn. The
 * pass and its gates are `rendererTracksLamp.test.js`.
 * **Validates: Requirements 56.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAMP, LAMP_MAX_S, LAMP_STRIDE, LAMP_TAU_S, createLampRays } from './photolysisRays.js';
import { ingestPhotolysis, lampRayPoints, lampWeight, resolveLampRays } from './photolysisRays.js';
import { cullAtoms } from './renderCull.js';
import { KJ_PER_EV, lightSourceAt } from './emitterMarker.js';

const BOX = [2000, 1200, 0];
/** A delivery of epoch `epoch` with the hits `[i, j, e_kj, source, frame]`. */
const delivery = (epoch, hits) => ({
  epoch,
  photolysis: Float64Array.from(hits.flat()),
  nPhotolysis: hits.length,
});
/** Pair `k`'s stored fields. */
const pair = (b, k) => {
  const p = k * LAMP_STRIDE;
  return { mid: [...b.data.subarray(p + LAMP.MX, p + LAMP.MX + 3)], half: [...b.data.subarray(p + LAMP.HX, p + LAMP.HX + 3)] }; // prettier-ignore
};
const ATOMS = [
  { id: 11, x: 400, y: 300, z: 0 },
  { id: 12, x: 520, y: 300, z: 0 },
  { id: 21, x: 1980, y: 900 }, // across the right face from 22
  { id: 22, x: 30, y: 900 },
  { id: 31, x: 700, y: 100, z: 0 },
];

test('each hit kept with its eV, source and firing frame, and placed at its pair’s midpoint', () => {
  const b = createLampRays();
  const hits = [[11, 12, 984, 1, 10], [21, 22, 984, 1, 10], [31, -1, 600, 2, 21], [77, 78, 600, 2, 21]]; // prettier-ignore
  assert.equal(ingestPhotolysis(b, delivery(5, hits), 2.5, ATOMS, BOX), 4);
  assert.deepEqual([b.n, b.epoch, b.newest, b.live, b.pending], [4, 5, 2.5, true, 1], 'one pair unplaced'); // prettier-ignore
  const D = b.data;
  assert.equal(D[LAMP.EV], 984 / KJ_PER_EV);
  assert.ok(Math.abs(1239.841984 / D[LAMP.EV] - 121.6) < 0.05, 'ozone’s 121.6 nm');
  assert.deepEqual([D[LAMP.SOURCE], D[LAMP.FRAME], D[LAMP.BIRTH]], [1, 10, 2.5]);
  assert.deepEqual(pair(b, 0), { mid: [460, 300, 0], half: [60, 0, 0] });
  assert.deepEqual(pair(b, 1), { mid: [2005, 900, 0], half: [25, 0, 0] }, 'j by the minimum image');
  assert.deepEqual(pair(b, 2), { mid: [700, 100, 0], half: [0, 0, 0] }, 'no page id: the atom alone'); // prettier-ignore
  assert.ok(Number.isNaN(pair(b, 3).mid[0]), 'neither atom mirrored');
  assert.equal(resolveLampRays(b, new Map([[78, { x: 900, y: 600, z: 0 }]]), BOX, 3), 1);
  assert.deepEqual([pair(b, 3), b.pending], [{ mid: [900, 600, 0], half: [0, 0, 0] }, 0], 'placed from the drawn Snapshot'); // prettier-ignore
});

test('a pair past t_max is not placed; a delivery of another epoch empties the ring', () => {
  const b = createLampRays();
  ingestPhotolysis(b, delivery(7, [[90, 91, 360, 1, 10]]), 10);
  assert.equal(b.pending, 1);
  const late = new Map([[90, ATOMS[0]]]);
  assert.equal(resolveLampRays(b, late, BOX, 10.01 + LAMP_MAX_S), 0, 'too late to draw');
  ingestPhotolysis(b, delivery(7, []), 11);
  assert.equal(b.n, 1, 'no hits: kept as it was');
  ingestPhotolysis(b, delivery(8, [[11, 12, 250, 2, 4]]), 12, ATOMS, BOX);
  assert.deepEqual([b.n, b.epoch, b.pending], [1, 8, 0], 'the new epoch’s pair alone');
  assert.equal(b.data[LAMP.EV], 250 / KJ_PER_EV);
});

test('the fade: exp(−age/τ), never rising, gone at t_max = 1.2 s', () => {
  assert.deepEqual([LAMP_TAU_S, LAMP_MAX_S], [0.3, 1.2]);
  assert.equal(lampWeight(0), 1);
  assert.equal(lampWeight(-1e-7), 1, 'a Float32 birth past the clock is age 0');
  assert.ok(Math.abs(lampWeight(LAMP_TAU_S) - Math.exp(-1)) < 1e-12);
  let last = Infinity;
  for (let t = 0; t < LAMP_MAX_S; t += 0.05) {
    assert.ok(lampWeight(t) > 0 && lampWeight(t) <= last, `${t}`);
    last = lampWeight(t);
  }
  assert.equal(lampWeight(LAMP_MAX_S), 0);
});

test('the lamp end is never wrapped; the pair’s end is wrapped about the view centre as its atoms are', () => {
  const b = createLampRays();
  ingestPhotolysis(
    b,
    delivery(9, [
      [11, 12, 984, 1, 10],
      [21, 22, 984, 1, 10],
    ]),
    0,
    ATOMS,
    BOX,
  );
  const out = new Float32Array(8);
  for (const centre of [
    [1000, 600, 0],
    [1300, 500, 0],
    [700, 600, 0],
  ]) {
    // A 2D view at 0.5 px/pm: world (x, y) to (x / 2, y / 2) px.
    const view = { box: BOX, center: centre, focus: [1000, 600, 0], project: (x, y) => [x / 2, y / 2, 1] }; // prettier-ignore
    const lamp = lightSourceAt(BOX);
    const pos = Float64Array.from([2005, 900, 0]);
    const at = cullAtoms(pos, 1, { center: centre, box: BOX }).wrapped;
    assert.ok(lampRayPoints(b, 1, view, out, 0));
    assert.deepEqual([...out.subarray(0, 2)], [lamp.x / 2, lamp.y / 2], `${centre}: the lamp as it is`); // prettier-ignore
    assert.deepEqual([...out.subarray(2, 4)], [at[0] / 2, at[1] / 2], `${centre}: the midpoint as an atom there is drawn`); // prettier-ignore
    assert.deepEqual([...out.subarray(4, 8)], [(at[0] - 25) / 2, at[1] / 2, (at[0] + 25) / 2, at[1] / 2], 'the bar: i to j'); // prettier-ignore
  }
  assert.equal(lampRayPoints(createLampRays(), 0, /** @type {any} */ ({}), out, 0) || 'none', 'none'); // prettier-ignore
});
