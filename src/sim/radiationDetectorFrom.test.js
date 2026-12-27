/**
 * The Detector_Plot's source attribution (subatomic-expansion task 15.6; Req 53.1–53.3; design
 * Component 28, OD31): radiationDetectorFrom.js and radiationDetectorCounts.js on a real
 * Radiation_Store fed synthetic Radiation_Deliveries in the worker's layout, the hits counted by
 * the Geiger_Counter's own rule (`createGeigerCount`) in the page's order (the counter takes a
 * delivery before the store does):
 * - a charged hit's source is its Decay_Event's parent nuclide ("0:1" for a free neutron), ''
 *   for a capture's, an interaction's or a photon's, null while unlinked; `attributedHit` (also
 *   re-exported by radiationDetector.js) says whether it counts under a nuclide;
 * - late links: a hit waits for its link, decided when the link arrives a delivery later, or as
 *   '' once the store has passed it by LATE_FRAMES; a hit of another epoch waits;
 * - evicted links: a link pushed out of `links` is read from the Track_Index record; with
 *   neither, the hit is not attributed;
 * - counts by source: every hit under all hits at once, each under its source once decided; a
 *   source follows the all-hits t₀ and keeps its own R₀; Freeze copies every source.
 * Property 42 is task 15.7's (radiationDetector.test.js).
 * **Validates: Requirements 53.1, 53.2, 53.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECAY_COLUMNS, DECAY_STRIDE } from './simCoreDecayCmds.js';
import { CAPTURE_COLUMNS, CAPTURE_STRIDE } from './simCoreCaptureCmds.js';
import { INTERACT_COLUMNS, INTERACT_STRIDE } from './simCoreParticleCmds.js';
import { TRACK_FLAG, TRACK_KIND_SHIFT } from './simProtocolTracks.js';
import { createGeigerCount } from './geigerCount.js';
import { LINK_CAP, createRadiationStore, ingestRadiation, radiationStore } from './radiationStore.js'; // prettier-ignore
import * as D from './radiationDetector.js';
import * as F from './radiationDetectorFrom.js';
import * as C from './radiationDetectorCounts.js';

const row = (/** @type {readonly string[]} */ cols, /** @type {number} */ n, v) => {
  const r = new Array(n).fill(0);
  for (const [k, x] of Object.entries(v)) r[cols.indexOf(k)] = x;
  return r;
};
/** A Decay_Event of (z0, n0) emitting `n` particles from id `first`. */
const decay = (z0, n0, first, n = 1) => row(DECAY_COLUMNS, DECAY_STRIDE, { z0, n0, mode: 1, first_particle: first, n_particles: n, parent_particle: -1 }); // prettier-ignore
const capture = (first, n = 1) => row(CAPTURE_COLUMNS, CAPTURE_STRIDE, { kind: 4, z0: 53, n0: 74, first_photon: first, n_gamma: n }); // prettier-ignore
const interact = (secondary) => row(INTERACT_COLUMNS, INTERACT_STRIDE, { type: 1, kind: 1, secondary }); // prettier-ignore
const E = 1 << TRACK_KIND_SHIFT; // an electron's vertex
const BOX = [1000, 1000, 400];
/** A delivery at `frame`: electron births `ids`, each with a straight track across y (500 crosses the disc), and event rows. */
function delivery(
  frame,
  ids = [],
  { epoch = 1, y = 500, decays = [], captures = [], interacts = [], births = ids } = {},
) {
  const verts = ids.flatMap((id) => [[id, 0, y, 0, 300, E | TRACK_FLAG.START], [id, 1000, y, 0, 300, E | TRACK_FLAG.END]]); // prettier-ignore
  return {
    epoch, frame, n: 0,
    births: Float64Array.from(births.flatMap((id) => [id, 1, 300, 0, 0, 0])), nBirths: births.length,
    decayEvents: Float64Array.from(decays.flat()), nDecay: decays.length,
    captureEvents: Float64Array.from(captures.flat()), nCapture: captures.length,
    interactEvents: Float64Array.from(interacts.flat()), nInteract: interacts.length,
    trackVerts: Float64Array.from(verts.flat()), nTrackVerts: verts.length,
    photonRays: new Float64Array(0), nPhotonRays: 0,
  }; // prettier-ignore
}
/** The page's order: the counter's hits (stamped as `countGeiger` stamps them), then the store takes `d`. */
function page() {
  const [s, g] = [createRadiationStore(), createGeigerCount({ x: 500, y: 500, r: 100 }, BOX)];
  return {
    s,
    deliver(/** @type {any} */ d) {
      const hits = g.take({ ...d, particles: null, nParticles: 0 }).map((h) => ({ ...h, frame: d.frame, epoch: d.epoch })); // prettier-ignore
      return { hits, after: () => ingestRadiation(s, d) };
    },
  };
}
const I128 = { z: 53, n: 75 };

test("a hit's source is its decay's nuclide; a capture's, an interaction's or a photon's is ''", () => {
  const p = page();
  const d = delivery(100, [10, 11, 13, 14], { decays: [decay(53, 75, 10), decay(0, 1, 11)], interacts: [interact(13)], captures: [capture(12)] }); // prettier-ignore
  const { hits, after } = p.deliver(d);
  assert.deepEqual(hits.map((h) => [h.id, F.hitSource(h, p.s)]), [[10, null], [11, null], [13, null], [14, null]], 'no link before the store takes it'); // prettier-ignore
  after();
  assert.deepEqual(
    hits.map((h) => F.hitSource(h, p.s)),
    ['53:75', '0:1', '', null],
  );
  assert.deepEqual(
    hits.map((h) => F.attributedHit(h, I128, p.s)),
    [true, false, false, null],
  );
  assert.deepEqual([F.hitSource({ id: 12, kind: 'charged', frame: 100, epoch: 1 }, p.s), F.hitSource({ id: -1, kind: 'photon', frame: 100 }, p.s)], ['', ''], 'a capture’s particle; a photon, which has no track id'); // prettier-ignore
  assert.equal(F.attributedHit(hits[1], '0:1', p.s), true, 'a key works as the nuclide');
  assert.equal(D.attributedHit, F.attributedHit, 'radiationDetector.js re-exports it');
  assert.deepEqual([radiationStore(), F.hitSource(hits[0]), F.hitSource({ id: -1, kind: 'photon', frame: 0 })], [null, null, ''], 'the page store, unheld'); // prettier-ignore
});

test('late links: a hit waits for its link; one with none is decided after LATE_FRAMES; another epoch waits', () => {
  const p = page();
  const held = [];
  let x = p.deliver(delivery(200, [20], { decays: [decay(53, 75, 20)] }));
  held.push(...x.hits);
  assert.deepEqual(F.settleHits(held, p.s), [], 'counted before its delivery reached the store');
  x.after();
  assert.deepEqual([F.settleHits(held, p.s), held.length], [[{ frame: 200, key: '53:75' }], 0]);
  // One Snapshot late: the birth and its decay come a delivery after the track.
  x = p.deliver(delivery(260, [30], { births: [] }));
  held.push(...x.hits);
  x.after();
  assert.deepEqual([F.settleHits(held, p.s), held.length], [[], 1]);
  p.deliver(delivery(300, [], { births: [30], decays: [decay(53, 75, 30)] })).after();
  assert.deepEqual(F.settleHits(held, p.s), [{ frame: 260, key: '53:75' }], 'at its own frame');
  // No link: held while the store is under LATE_FRAMES past it, then ''.
  x = p.deliver(delivery(300, [40]));
  held.push(...x.hits);
  x.after();
  p.deliver(delivery(300 + F.LATE_FRAMES - 1, [])).after();
  assert.deepEqual([F.settleHits(held, p.s), held.length], [[], 1]);
  p.deliver(delivery(300 + F.LATE_FRAMES, [])).after();
  assert.deepEqual([F.settleHits(held, p.s), held.length], [[{ frame: 300, key: '' }], 0]);
  // A hit of epoch 2 waits while the store holds epoch 1 (where id 20 is ¹²⁸I's), then reads epoch 2's.
  const h2 = { id: 20, kind: 'charged', frame: 5, epoch: 2 };
  held.push(h2);
  assert.deepEqual([F.hitSource(h2, p.s), F.settleHits(held, p.s), held.length], [null, [], 1]);
  p.deliver(delivery(5, [], { epoch: 2, births: [20], decays: [decay(0, 1, 20)] })).after();
  assert.deepEqual(F.settleHits(held, p.s), [{ frame: 5, key: '0:1' }]);
});

test('evicted links: read from the Track_Index record; with neither, not attributed', () => {
  const p = page();
  const x = p.deliver(delivery(100, [1, 2], { births: [1], decays: [decay(53, 75, 1), decay(53, 75, 2)] })); // prettier-ignore
  x.after();
  p.deliver(delivery(110, [], { births: [], captures: [capture(1000, LINK_CAP)] })).after();
  assert.deepEqual([p.s.links.has(1), p.s.links.has(2), p.s.links.size], [false, false, LINK_CAP]);
  assert.deepEqual(x.hits.map((h) => F.hitSource(h, p.s)), ['53:75', null], 'id 2 had no birth, so its record has no parent'); // prettier-ignore
  const held = [...x.hits];
  p.deliver(delivery(100 + F.LATE_FRAMES, [])).after();
  assert.deepEqual(F.settleHits(held, p.s), [{ frame: 100, key: '53:75' }, { frame: 100, key: '' }]); // prettier-ignore
});

test('counts by source: all at once, each source once decided, its own R₀ on the shared t₀; Freeze copies', () => {
  const p = page();
  const c = C.createCounts(D.createDetector(0, 1));
  /** Second k: ¹²⁸I ids, ¹n ids and unlinked ids, delivered in the page's order. */
  let id = 100;
  const second = (
    /** @type {number} */ k,
    /** @type {number} */ nI,
    /** @type {number} */ nN,
    /** @type {number} */ nU,
  ) => {
    const [i, n, u] = [nI, nN, nU].map((m) => Array.from({ length: m }, () => id++));
    const decays = [...i.map((j) => decay(53, 75, j)), ...n.map((j) => decay(0, 1, j))];
    const x = p.deliver(delivery(60 * k + 30, [...i, ...n, ...u], { decays }));
    for (const h of x.hits) C.takeHit(c, h, p.s);
    x.after();
    C.settleCounts(c, p.s); // the next tick
  };
  for (let k = 0; k < 10; k++) second(k, 4 - Math.floor(k / 3), 2, 1);
  D.advance(c.all, 600);
  C.settleCounts(c, p.s);
  const [all, iod, neu] = [C.FROM_ALL, '53:75', '0:1'].map((k) => C.detectorOf(c, k));
  assert.equal(all, c.all);
  assert.deepEqual([0, 3, 9].map((b) => [D.countAt(all, b), D.countAt(iod, b), D.countAt(neu, b)]), [[7, 4, 2], [6, 3, 2], [4, 1, 2]]); // prettier-ignore
  assert.deepEqual([c.other, c.held.length], [9, 1], 'the last second’s unlinked hit still waits');
  // The R₀ windows (bins 0–4): all 7+7+7+6+6, ¹²⁸I 4+4+4+3+3, ¹n 2 a second.
  assert.deepEqual([D.anchorMean(all), D.anchorMean(iod), D.anchorMean(neu)], [6.6, 3.6, 2]);
  const curve = D.expectedCurve(iod, 5);
  assert.ok(
    curve && Math.abs(curve.r0 - D.unbiasedR0(3.6, 5)) < 1e-12,
    'R₀ from ¹²⁸I’s own counts',
  );
  D.anchorAt(all, 300, 'press');
  C.detectorOf(c, '53:75');
  assert.deepEqual([iod.t0, iod.why, D.anchorMean(iod)], [300, 'press', 2], 'it follows the anchor: bins 5–9 hold 3+2+2+2+1'); // prettier-ignore
  const h3 = C.detectorOf(c, '1:2');
  assert.deepEqual([h3.t0, D.countAt(h3, 9), h3.marks === all.marks, D.anchorMean(h3)], [300, 0, true, 0], 'a source with no hit'); // prettier-ignore
  const frozen = C.frozenCounts(c);
  second(10, 3, 0, 0);
  D.advance(c.all, 700);
  C.settleCounts(c, p.s);
  assert.deepEqual([D.countAt(C.detectorOf(c, '53:75'), 10), D.countAt(C.detectorOf(frozen, '53:75'), 10)], [3, 0]); // prettier-ignore
  C.clearCounts(c);
  assert.deepEqual([c.by.size, c.held.length, c.other], [0, 0, 0]);
});
