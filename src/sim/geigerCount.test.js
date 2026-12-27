/**
 * The Geiger_Counter's counting rule (subatomic-expansion task 3.13; Req
 * 17.5, 18.4), on hand-built Snapshot blocks: a segment crosses the disc or a
 * periodic image of it; a charged particle counts once, the first time its
 * track crosses, across Snapshots, and again only as a new id; a periodic
 * break is not joined; an END forgets the id; a lone birth vertex inside
 * counts; every Photon_Ray that crosses counts; a neutron (no track) never
 * does; and the open joins stay bounded when an END is lost.
 * **Validates: Requirements 17.5, 18.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_FLAG, TRACK_STRIDE, RAY_STRIDE } from './simProtocolTracks.js';
import { PARTICLE_STRIDE } from './simProtocolLayout.js';
import { createGeigerCount, crossesDisc } from './geigerCount.js';

const BOX = [2000, 1200, 0];
const DISC = { x: 1000, y: 600, r: 100 };
const { START, END, BREAK } = TRACK_FLAG;

/** A Snapshot of track vertices `[id, x, y, flags]`, rays `[x0, y0, x1, y1, eV]`, live ids. */
function snap(verts = [], rays = [], live = []) {
  const V = new Float64Array(verts.length * TRACK_STRIDE);
  verts.forEach(([id, x, y, f], k) => V.set([id, x, y, 0, 100, f], k * TRACK_STRIDE));
  const R = new Float64Array(rays.length * RAY_STRIDE);
  rays.forEach(([x0, y0, x1, y1, e], k) => R.set([x0, y0, 0, x1, y1, 0, e, 1], k * RAY_STRIDE));
  const P = new Float64Array(live.length * PARTICLE_STRIDE);
  live.forEach((id, k) => P.set([id, 1, 0, 0, 0, 1], k * PARTICLE_STRIDE));
  return /** @type {any} */ ({
    ...{ trackVerts: V, nTrackVerts: verts.length, photonRays: R, nPhotonRays: rays.length },
    ...{ particles: P, nParticles: live.length },
  });
}

test('a segment crosses the disc, or its periodic image across a box edge', () => {
  const [W, H] = BOX;
  assert.equal(crossesDisc(800, 600, 1200, 600, DISC, W, H), true, 'through the middle');
  assert.equal(crossesDisc(800, 699, 1200, 699, DISC, W, H), true, 'a chord');
  assert.equal(crossesDisc(800, 701, 1200, 701, DISC, W, H), false, 'just outside');
  assert.equal(crossesDisc(1000, 620, 1000, 620, DISC, W, H), true, 'a point inside');
  assert.equal(crossesDisc(700, 600, 850, 600, DISC, W, H), false, 'stops short');
  const edge = { x: 20, y: 600, r: 100 };
  assert.equal(crossesDisc(1950, 500, 1950, 700, edge, W, H), true, 'the wrapped part at x = W');
  assert.equal(crossesDisc(1850, 500, 1850, 700, edge, W, H), false);
});

test('a charged particle counts once, the first time its track crosses, across Snapshots', () => {
  const g = createGeigerCount(DISC, BOX);
  assert.deepEqual(
    g.take(
      snap(
        [
          [1, 500, 600, START],
          [1, 800, 600, 0],
        ],
        [],
        [1],
      ),
    ),
    [],
  );
  const hits = g.take(
    snap(
      [
        [1, 1100, 600, 0],
        [1, 1300, 600, 0],
      ],
      [],
      [1],
    ),
  );
  assert.deepEqual(hits, [{ id: 1, kind: 'charged', keV: 100 }], 'joined to the last vertex');
  assert.deepEqual(g.take(snap([[1, 1000, 620, 0]], [], [1])), [], 'once only');
  assert.deepEqual(g.take(snap([[1, 1600, 600, END]], [], [])), []);
  assert.equal(g.joins(), 0, 'an END forgets it');
  const born = g.take(snap([[2, 1010, 590, START | END]], [], []));
  assert.deepEqual(
    born.map((h) => h.id),
    [2],
    'a lone birth vertex inside',
  );
});

test('a periodic break is not joined; a miss and a neutron count nothing', () => {
  const g = createGeigerCount(DISC, BOX);
  // Leaves at x = 0 and enters at x = W: the jump across the box is no segment.
  const wrap = [
    [5, 100, 600, START],
    [5, 0, 600, 0],
    [5, 2000, 600, BREAK],
    [5, 1950, 600, END],
  ];
  assert.deepEqual(g.take(snap(wrap)), []);
  assert.deepEqual(
    g.take(
      snap([
        [6, 100, 100, START],
        [6, 1900, 100, END],
      ]),
    ),
    [],
    'a miss',
  );
  assert.deepEqual(g.take(snap([], [], [9])), [], 'a live neutron with no track');
});

test('every Photon_Ray that crosses counts, in keV', () => {
  const g = createGeigerCount(DISC, BOX);
  const rays = [
    [0, 600, 2000, 600, 661657],
    [0, 610, 2000, 590, 511000],
    [0, 100, 2000, 100, 661657],
  ];
  assert.deepEqual(g.take(snap([], rays)), [
    { id: -1, kind: 'photon', keV: 661.657 },
    { id: -1, kind: 'photon', keV: 511 },
  ]);
});

test('open joins stay bounded when END vertices are lost', () => {
  const g = createGeigerCount(DISC, BOX);
  const verts = Array.from({ length: 300 }, (_, i) => [100 + i, 10, 10, START]);
  g.take(snap(verts, [], [999]));
  assert.equal(g.joins(), 0, 'none of them live: dropped');
  g.take(snap(verts, [], [399]));
  assert.equal(g.joins(), 1, 'the live one stays');
  g.take(snap([[400, 10, 10, START]], [], [400]));
  assert.equal(g.joins(), 2, 'under the bound nothing is dropped');
});
