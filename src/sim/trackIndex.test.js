/**
 * The Track_Index (subatomic-expansion task 13.17; design Component 26
 * "Page store"): a charged birth's record keeps its kind, birth energy,
 * frame and parent; its vertices, joined across deliveries, give the path
 * length without the jump across a periodic face; the last vertex gives
 * the end (stopped, escaped, annihilated, captured); neutral kinds have no
 * record; past MAX_VERTS the newest vertex overwrites the last slot; past
 * the cap the oldest record goes; a vertex with no birth starts a record
 * with its START energy.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_FLAG, TRACK_KIND_SHIFT, TRACK_STRIDE } from './simProtocolTracks.js';
import { MAX_VERTS, STOP_KEV, VERT_STRIDE, createTrackIndex, indexBirth } from './trackIndex.js';
import { indexVertices, trackEnd, trackOf } from './trackIndex.js';

const { START, END, BREAK, ANNIHILATION, CAPTURE } = TRACK_FLAG;
/** Track vertices `[id, x, y, z, ke, flags]` of kind `code` as one flat block. */
const verts = (/** @type {number} */ code, /** @type {number[][]} */ rows) => ({
  V: Float64Array.from(rows.flatMap(([id, x, y, z, ke, f]) => [id, x, y, z, ke, f | (code << TRACK_KIND_SHIFT)])), // prettier-ignore
  n: rows.length,
});

test('an α birth and its vertices: kind, energy, frame, parent, path and a stop', () => {
  const ix = createTrackIndex();
  const parent = { type: 'decay', frame: 7, row: new Float64Array(19), parent: 0 };
  const r = indexBirth(ix, 42, 3, 5485.56, 7, parent, 1.5);
  assert.ok(r);
  const { V, n } = verts(3, [
    [42, 0, 0, 0, 5485.56, START],
    [42, 3, 4, 0, 4000, 0],
    [42, 3, 4, 12, 1e-5, END],
  ]);
  assert.equal(indexVertices(ix, V, n, 7, 2), 3);
  const t = trackOf(ix, 42);
  assert.deepEqual([t?.kind, t?.keV, t?.frame, t?.parent, t?.nVerts], [3, 5485.56, 7, parent, 3]);
  assert.equal(t?.pathPm, 5 + 12);
  assert.deepEqual([t?.end, t?.endKeV, t?.seen], ['stopped', 1e-5, 2]);
  assert.deepEqual(t?.verts.slice(VERT_STRIDE, 2 * VERT_STRIDE), [3, 4, 0, 3 << TRACK_KIND_SHIFT]);
  assert.equal(trackOf(ix, 41), null);
});

test('vertices join across deliveries but not across a periodic face', () => {
  const ix = createTrackIndex();
  indexBirth(ix, 5, 1, 100, 1);
  const a = verts(1, [[5, 0, 0, 0, 100, START], [5, 10, 0, 0, 90, 0], [5, 20, 0, 0, 80, 0]]); // prettier-ignore
  indexVertices(ix, a.V, a.n, 1);
  assert.equal(trackOf(ix, 5)?.end, null, 'still flying');
  // Next delivery: leaves the face at x = 30, enters at x = -970, then runs 5 pm.
  const b = verts(1, [[5, 30, 0, 0, 70, 0], [5, -970, 0, 0, 70, BREAK], [5, -965, 0, 0, 60, END]]); // prettier-ignore
  indexVertices(ix, b.V, b.n, 2);
  const t = trackOf(ix, 5);
  assert.deepEqual([t?.pathPm, t?.nVerts, t?.end], [30 + 5, 6, 'escaped']);
});

test('the end of a track by its last vertex, and no record for a neutral kind', () => {
  assert.deepEqual(
    [trackEnd(END | ANNIHILATION, 0), trackEnd(END | CAPTURE, 0.001), trackEnd(END, STOP_KEV), trackEnd(END, 3), trackEnd(0, 3)], // prettier-ignore
    ['annihilated', 'captured', 'stopped', 'escaped', null],
  );
  const ix = createTrackIndex();
  assert.equal(indexBirth(ix, 1, 0, 511, 1), null, 'a photon has no track');
  assert.equal(indexBirth(ix, 2, 4, 2000, 1), null, 'nor a neutron');
  const { V, n } = verts(0, [[1, 0, 0, 0, 511, START]]);
  assert.equal(indexVertices(ix, V, n, 1), 0);
  assert.equal(ix.map.size, 0);
  const e = verts(2, [[9, 0, 0, 0, 200, START], [9, 0, 6, 8, 0, END | ANNIHILATION]]); // prettier-ignore
  indexVertices(ix, e.V, e.n, 3, 4);
  const t = trackOf(ix, 9);
  assert.deepEqual([t?.kind, t?.keV, t?.frame, t?.pathPm, t?.end, t?.parent], [2, 200, 3, 10, 'annihilated', null]); // prettier-ignore
});

test('past MAX_VERTS the newest vertex takes the last slot; the path counts every vertex', () => {
  const ix = createTrackIndex();
  indexBirth(ix, 3, 5, 1000, 1);
  const rows = Array.from({ length: 300 }, (_, i) => [3, i, 0, 0, 1000 - i, i === 0 ? START : 0]);
  const { V, n } = verts(5, rows);
  indexVertices(ix, V, n, 1);
  const t = trackOf(ix, 3);
  assert.deepEqual([t?.nVerts, t?.verts.length, t?.pathPm], [MAX_VERTS, MAX_VERTS * VERT_STRIDE, 299]); // prettier-ignore
  assert.equal(t?.verts[(MAX_VERTS - 1) * VERT_STRIDE], 299, 'the last kept vertex is the newest');
  assert.equal(t?.verts[(MAX_VERTS - 2) * VERT_STRIDE], MAX_VERTS - 2);
  assert.equal(V.length, 300 * TRACK_STRIDE);
});

test('past the cap the oldest record goes; a vertex without a birth starts one', () => {
  const ix = createTrackIndex(3);
  for (const id of [1, 2, 3, 4]) indexBirth(ix, id, 1, 10 * id, id);
  assert.deepEqual([...ix.map.keys()], [2, 3, 4]);
  const { V, n } = verts(3, [[77, 0, 0, 0, 4200, START]]);
  indexVertices(ix, V, n, 9);
  assert.deepEqual([...ix.map.keys()], [3, 4, 77]);
  const t = trackOf(ix, 77);
  assert.deepEqual([t?.kind, t?.keV, t?.frame], [3, 4200, 9]);
  indexBirth(ix, 77, 3, 4300, 8);
  assert.deepEqual(
    [trackOf(ix, 77)?.keV, trackOf(ix, 77)?.nVerts],
    [4300, 1],
    'the birth energy wins',
  );
});
