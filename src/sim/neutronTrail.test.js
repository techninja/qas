/**
 * The neutron trail (subatomic-expansion task 15.12; Req 55.1, 55.3): one
 * ring of recent mirrored positions per neutron id, a point per new frame
 * and none for other kinds; a band by age; a held frame (a pause) adds
 * nothing; a jump through a periodic face draws no segment; a vanished id
 * fades out and frees its slot; a new mirror generation or a frame that goes
 * back clears; at most TRAIL_POINTS points and TRAIL_IDS ids, preallocated.
 * The drawing is `rendererParticles.test.js` and the browser test
 * `neutron-trail-layer.test.js`.
 * **Validates: Requirements 55.1, 55.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTICLE_KINDS, PARTICLE_STRIDE } from './simProtocolLayout.js';
import * as T from './neutronTrail.js';

const BOX = [2000, 1200, 0];
const [N, E] = [PARTICLE_KINDS.indexOf('neutron'), PARTICLE_KINDS.indexOf('electron')];
/** A mirror (`particleMirror.js` shape) of records `[id, kind, x, y, z]` at `frame`. */
function mirror(rows, frame, gen = 1) {
  const buf = new Float64Array(rows.length * PARTICLE_STRIDE);
  rows.forEach((r, i) => buf.set([...r, 2.5e-5], i * PARTICLE_STRIDE));
  return { buf, n: rows.length, frame, gen };
}
/** Every emitted segment as [x0, y0, x1, y1, band], rounded to 0.01 pm. */
function segments(/** @type {import('./neutronTrail.js').Trail} */ t) {
  const out = [];
  T.trailSegments(t, (s, band) => out.push([s[0], s[1], s[3], s[4]].map((v) => Math.round(v * 100) / 100).concat(band))); // prettier-ignore
  return out;
}
/** Record neutron `id` drifting +x by 3.3 pm a frame over `frames`, with an electron beside it. */
function drift(t, id, frames, x0 = 100) {
  for (const f of frames) T.recordTrail(t, mirror([[id, N, x0 + 3.3 * f, 600, 0], [99, E, 50, 50, 0]], f), BOX); // prettier-ignore
}

test('one ring per neutron id, a point per new frame, the newest first; other kinds take none', () => {
  const t = T.createTrail(4, 5);
  drift(t, 7, [1, 2, 3]);
  T.recordTrail(
    t,
    mirror(
      [
        [7, N, 100 + 3.3 * 4, 600, 0],
        [9, N, 500, 300, 0],
      ],
      4,
    ),
    BOX,
  );
  assert.deepEqual([...t.slots.keys()], [7, 9], 'two neutrons, no electron');
  assert.deepEqual(segments(t), [
    [113.2, 600, 109.9, 600, 0],
    [109.9, 600, 106.6, 600, 0],
    [106.6, 600, 103.3, 600, 0],
  ]);
  drift(t, 7, [5, 6, 7, 8, 9]);
  assert.equal(segments(t).length, 4, 'a full ring of 5 points: 4 segments');
  assert.deepEqual(segments(t)[0], [129.7, 600, 126.4, 600, 0]);
  assert.equal(t.slots.has(9), true, 'neutron 9, gone for 5 frames, keeps its slot while it fades');
});

test('a segment is banded by the age of its older end; nothing TRAIL_AGE old is drawn', () => {
  const t = T.createTrail(2, 8);
  for (const f of [0, 12, 24, 36, 48]) T.recordTrail(t, mirror([[1, N, 100 + f, 600, 0]], f), BOX);
  assert.equal(T.TRAIL_AGE, 48);
  assert.deepEqual(segments(t).map((s) => s.at(-1)), [1, 2, 3], 'ages 12, 24, 36; the 48-frame-old point is not drawn'); // prettier-ignore
});

test('a held frame (a pause) adds no point and leaves the trail as it was', () => {
  const t = T.createTrail(2, 8);
  drift(t, 3, [10, 11, 12]);
  const before = segments(t);
  assert.equal(T.recordTrail(t, mirror([[3, N, 900, 900, 0]], 12), BOX), false);
  assert.deepEqual(segments(t), before, 'the same frame mirrored again');
});

test('a jump through a periodic face draws no segment across the box', () => {
  const t = T.createTrail(2, 8);
  const xs = [1990, 1993.3, 1996.6, 0.1, 3.4];
  xs.forEach((x, f) => T.recordTrail(t, mirror([[5, N, x, 600, 0]], f + 1), BOX));
  assert.deepEqual(
    segments(t).map((s) => s.slice(0, 4)),
    [
      [3.4, 600, 0.1, 600],
      [1996.6, 600, 1993.3, 600],
      [1993.3, 600, 1990, 600],
    ],
  );
  // In y, and in z only when the box has a depth.
  const u = T.createTrail(2, 8);
  [[500, 1198, 10], [500, 2, 10], [500, 6, 390]].forEach((p, f) => T.recordTrail(u, mirror([[6, N, ...p]], f + 1), [2000, 1200, 400])); // prettier-ignore
  assert.deepEqual(segments(u), [], 'a y face, then a z face');
  const flat = T.createTrail(2, 8);
  [[500, 600, 0], [500, 603, 300]].forEach((p, f) => T.recordTrail(flat, mirror([[6, N, ...p]], f + 1), BOX)); // prettier-ignore
  assert.equal(segments(flat).length, 1, 'no depth: z is not periodic');
});

test('a vanished neutron adds no point, fades band by band, and frees its slot after TRAIL_AGE frames', () => {
  const t = T.createTrail(2, 8);
  drift(t, 4, [1, 2, 3, 4, 5]);
  const free = t.free.length;
  const bands = [];
  for (let f = 6; f <= 5 + T.TRAIL_AGE; f++) {
    T.recordTrail(t, mirror([[99, E, 50, 50, 0]], f), BOX);
    bands.push(segments(t).map((s) => s.at(-1)));
  }
  // bands[k] is frame 6 + k; the points are frames 1–5, a segment's band floor(age / 12).
  assert.deepEqual(bands[0], [0, 0, 0, 0], 'just gone: all four segments, newest band');
  assert.deepEqual(bands[20], [1, 1, 2, 2], 'frame 26: fainter');
  assert.deepEqual(bands[45], [3], 'frame 51: the newest segment is the last');
  assert.deepEqual(
    [bands[46], t.slots.size],
    [[], 0],
    'frame 52: none drawn; frame 53: slot freed',
  );
  assert.equal(t.free.length, free + 1, 'its slot is free again');
});

test('a new mirror generation (a load, reset or clear) or a frame that goes back clears', () => {
  const t = T.createTrail(2, 8);
  drift(t, 1, [1, 2, 3]);
  assert.equal(segments(t).length, 2);
  T.recordTrail(t, mirror([[1, N, 120, 600, 0]], 4, 2), BOX);
  assert.deepEqual([t.slots.size, segments(t).length], [1, 0], 'generation 2: a first point only');
  T.recordTrail(t, mirror([[1, N, 123, 600, 0]], 5, 2), BOX);
  assert.equal(segments(t).length, 1);
  T.recordTrail(t, mirror([[1, N, 100, 600, 0]], 2, 2), BOX);
  assert.deepEqual([t.slots.size, segments(t).length], [1, 0], 'the frame went back');
  T.recordTrail(t, mirror([[1, N, 100, 600, 0]], NaN, 2), BOX);
  assert.equal(t.slots.size, 0, 'a Snapshot with no frame: no trail');
});

test('memory is bounded: TRAIL_POINTS points, TRAIL_IDS ids; past the cap an id takes a vanished slot or none', () => {
  const d = T.createTrail();
  assert.deepEqual([T.TRAIL_POINTS, T.TRAIL_IDS, T.TRAIL_BANDS], [48, 256, 4]);
  assert.deepEqual([d.pos.length, d.at.length, d.gap.length, d.free.length], [256 * 48 * 3, 256 * 48, 256 * 48, 256]); // prettier-ignore
  const t = T.createTrail(2, 4);
  const at = (/** @type {number} */ f, /** @type {number[]} */ ids) =>
    T.recordTrail(
      t,
      mirror(
        ids.map((id) => [id, N, 100 + id * 50 + f, 600, 0]),
        f,
      ),
      BOX,
    );
  for (let f = 1; f <= 10; f++) at(f, [1, 2]);
  assert.deepEqual([t.slots.size, segments(t).length], [2, 6], 'two rings of 4 points');
  at(11, [1, 2, 3]);
  assert.deepEqual([[...t.slots.keys()], t.dropped], [[1, 2], 1], 'both live: neutron 3 has none');
  at(12, [2, 3]);
  assert.deepEqual([[...t.slots.keys()].sort(), t.dropped], [[2, 3], 1], 'neutron 1 gone: 3 takes its slot'); // prettier-ignore
  at(13, [2, 3]);
  assert.equal(segments(t).length, 3 + 1, 'neutron 3 starts a ring of its own');
  assert.equal(t.pos.length, 2 * 4 * 3, 'nothing grows');
});
