/**
 * Track picking (subatomic-expansion task 13.22; Req 47.1; design Component
 * 26 "Track inspection") over a real Track_Index and the Track_Renderer's
 * own projection (`trackFrame`): an atom under the tap comes first; else
 * the nearest kept segment within 24 canvas px of the tap as drawn, at any
 * zoom; a tap farther off, on the jump across a periodic face, or near a
 * faded track misses, unless that track is the held pick; a record of one
 * vertex is a point.
 * **Validates: Requirements 47.1**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_FLAG, TRACK_KIND_SHIFT } from './simProtocolTracks.js';
import { createTrackIndex, indexBirth, indexVertices, trackOf } from './trackIndex.js';
import { trackFrame } from './rendererTracksView.js';
import { TRACK_PICK_PX, drawnSegments, pickTrack, segmentDistance } from './trackPick.js';

const { START, END, BREAK } = TRACK_FLAG;
/** A 2D view of a 2000 × 1200 box on a 1000 × 600 canvas at 0.5 px/pm × `zoom`: box (x, y) → (500 + (x − 1000)·k, 300 + (y − 600)·k). */
const view = (zoom = 1) => ({
  box: [2000, 1200, 0],
  focus: [1000, 600, 0],
  xf: { cx: 500, cy: 300, ppm: 0.5, zoom, persp: false, camDist: 1, focus: [1000, 600, 0], panX: 0, panY: 0 }, // prettier-ignore
});
const frame = (zoom = 1) => trackFrame(view(zoom), 1000, 600);
/** Index a track of kind `kind`, id `id`, through box points `pts` ([x, y, flags]) at fade-clock `now`. */
function add(ix, id, kind, pts, now = 10) {
  indexBirth(ix, id, kind, 1000, 1, null, now);
  const rows = pts.map(([x, y, f], i) => [id, x, y, 0, 1000 - i, f | (kind << TRACK_KIND_SHIFT)]);
  indexVertices(ix, Float64Array.from(rows.flat()), rows.length, 1, now);
}
/** An α from (200, 300) to (400, 300) on the canvas, an electron 50 px below it. */
function scene() {
  const ix = createTrackIndex();
  add(ix, 1, 3, [[400, 600, START], [600, 600, 0], [800, 600, END]]); // prettier-ignore
  add(ix, 2, 1, [[400, 700, START], [800, 700, END]]); // prettier-ignore
  return ix;
}
const pick = (ix, x, y, more = {}) =>
  pickTrack({ index: ix, f: frame(), p: { x, y }, radius: TRACK_PICK_PX, now: 10.5, ...more })?.rec.id ?? null; // prettier-ignore

test('the atom first; then the nearest drawn segment within 24 px', () => {
  const ix = scene();
  assert.equal(pick(ix, 300, 300, { atomId: 7 }), null, 'an atom under the tap: no track');
  assert.deepEqual([pick(ix, 300, 300), pick(ix, 300, 320), pick(ix, 300, 330), pick(ix, 300, 326)], [1, 1, 2, 2]); // prettier-ignore
  assert.deepEqual([pick(ix, 420, 300), pick(ix, 190, 300)], [1, 1], 'past an end, by the distance to it'); // prettier-ignore
  const hit = pickTrack({ index: ix, f: frame(), p: { x: 300, y: 318 }, radius: TRACK_PICK_PX, now: 10.5 }); // prettier-ignore
  assert.deepEqual([hit?.rec, hit?.d], [trackOf(ix, 1), 18]);
  assert.equal(segmentDistance(0, 5, -3, 0, 3, 0), 5);
});

test('misses: too far, the jump across a periodic face, a faded track unless held', () => {
  const ix = scene();
  assert.deepEqual([pick(ix, 300, 400), pick(ix, 300, 275), pick(ix, 430, 300)], [null, null, null]); // prettier-ignore
  // Leaves at x 1990 and enters at x 10 (BREAK): canvas 900–995 and 5–50 at y 100, not the jump.
  add(ix, 3, 1, [[1800, 200, START], [1990, 200, 0], [10, 200, BREAK], [100, 200, END]]); // prettier-ignore
  assert.deepEqual([pick(ix, 500, 100), pick(ix, 950, 100), pick(ix, 30, 110)], [null, 3, 3]);
  assert.equal(
    drawnSegments(/** @type {any} */ (trackOf(ix, 3)), frame(), () => {}),
    2,
  );
  // t_max (2 s) after its last vertex the α is not drawn: no pick, but the held pick still is.
  assert.equal(pick(ix, 300, 300, { now: 12 }), null);
  assert.equal(pick(ix, 300, 300, { now: 12, held: trackOf(ix, 1) }), 1);
});

test('the distance is in canvas px of the drawn track, at any zoom; a lone vertex is a point', () => {
  const ix = scene();
  // 40 pm below the α's middle (box 600, 640): 10, 20 and 40 px off at zoom 0.5, 1 and 2.
  const at = (z) => {
    const f = frame(z);
    const k = 0.5 * z;
    return pickTrack({ index: ix, f, p: { x: 500 + (600 - 1000) * k, y: 300 + 40 * k }, radius: TRACK_PICK_PX, now: 10.5 })?.rec.id ?? null; // prettier-ignore
  };
  assert.deepEqual([at(0.5), at(1), at(2)], [1, 1, null]);
  add(ix, 4, 5, [[1000, 1000, START]]);
  assert.deepEqual([pick(ix, 510, 500), pick(ix, 530, 500)], [4, null]);
});
