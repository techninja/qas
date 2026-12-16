/**
 * The Radiation_Analysis store (subatomic-expansion task 13.17; Req 44.6,
 * 44.7; design Component 26 "Page store", OD26), on synthetic
 * Radiation_Deliveries in the worker's layout:
 * - a decay's, a capture's and an interaction's emitted ids link to their
 *   event; each birth enters the ring as [frame, kind, keV, parent] with its
 *   Parent_Table index, or −1 without a parent; the charged ones and their
 *   vertices enter the Track_Index with their parent;
 * - the event list keeps the 50 newest births, decays and captures, newest
 *   first; the ring wraps at 65 536 and `links` keeps 8192 ids;
 * - a new epoch empties it;
 * - the hold rule: subscribed only while a reason holds it, nothing made
 *   before the first delivery, and dropped with the last release.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECAY_COLUMNS, DECAY_STRIDE } from './simCoreDecayCmds.js';
import { CAPTURE_COLUMNS, CAPTURE_STRIDE } from './simCoreCaptureCmds.js';
import { INTERACT_COLUMNS, INTERACT_STRIDE } from './simCoreParticleCmds.js';
import { TRACK_FLAG, TRACK_KIND_SHIFT } from './simProtocolTracks.js';
import { notifyTrackDelivery, trackListenerCount } from './snapshotTick.js';
import * as rs from './radiationStore.js';

/** One event row of `cols` (stride `n`) from named values, the rest 0. */
function row(/** @type {readonly string[]} */ cols, /** @type {number} */ n, v) {
  const r = new Array(n).fill(0);
  for (const [k, x] of Object.entries(v)) r[cols.indexOf(k)] = x;
  return r;
}
const decay = (v) => row(DECAY_COLUMNS, DECAY_STRIDE, { parent_particle: -1, ...v });
const capture = (v) => row(CAPTURE_COLUMNS, CAPTURE_STRIDE, v);
const interact = (v) => row(INTERACT_COLUMNS, INTERACT_STRIDE, { secondary: -1, ...v });
/** A Radiation_Delivery of `births` `[id, kind, keV]` and event rows. */
function delivery({
  epoch = 1,
  frame = 100,
  births = [],
  decays = [],
  captures = [],
  interacts = [],
  verts = [],
}) {
  // prettier-ignore
  return {
    epoch, frame, n: 0,
    births: Float64Array.from(births.flatMap(([id, kind, keV]) => [id, kind, keV, 0, 0, 0])),
    nBirths: births.length,
    decayEvents: Float64Array.from(decays.flat()), nDecay: decays.length,
    captureEvents: Float64Array.from(captures.flat()), nCapture: captures.length,
    interactEvents: Float64Array.from(interacts.flat()), nInteract: interacts.length,
    trackVerts: Float64Array.from(verts.flat()), nTrackVerts: verts.length,
    photonRays: new Float64Array(0), nPhotonRays: 0,
  }; // prettier-ignore
}

test('births link to their decay, capture or interaction and enter the ring and the index', () => {
  const s = rs.createRadiationStore();
  assert.equal(s.ring, null, 'nothing large before the first birth');
  const po = decay({ frame: 99, parent: 30, mode: 0, q_kev: 5407.45, flags: 4, first_particle: 10, n_particles: 2 }); // prettier-ignore
  const nh = capture({ frame: 100, kind: 4, z0: 1, n0: 0, n_gamma: 1, first_photon: 13 });
  const ion = interact({ frame: 100, type: 1, kind: 3, secondary: 14 });
  const alpha = 3 << TRACK_KIND_SHIFT;
  const d = delivery({
    births: [[10, 3, 5304.3], [11, 0, 803.1], [12, 1, 20], [13, 0, 2224.6], [14, 1, 0.05]],
    decays: [po], captures: [nh], interacts: [ion],
    verts: [[10, 0, 0, 0, 5304.3, alpha | TRACK_FLAG.START], [10, 0, 0, 30, 0, alpha | TRACK_FLAG.END]],
  }); // prettier-ignore
  assert.equal(rs.ingestRadiation(s, d, 3), 5);
  const ev = (/** @type {number} */ id) => s.links.get(id);
  assert.deepEqual([ev(10)?.type, ev(10) === ev(11), ev(13)?.type, ev(14)?.type, ev(12)], ['decay', true, 'capture', 'interaction', undefined]); // prettier-ignore
  assert.deepEqual(s.parents.map((p) => [p.index, p.type, p.count, p.flags]), [[0, 'decay', 1, 4], [1, 'capture', 1, 0], [2, 'interaction', 1, 0]]); // prettier-ignore
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => rs.ringAt(s, i)), [[100, 3, 5304.3, 0], [100, 0, 803.1, 0], [100, 1, 20, -1], [100, 0, 2224.6, 1], [100, 1, 0.05, 2]]); // prettier-ignore
  assert.deepEqual([rs.ringAt(s, 5), s.total, s.kinds], [null, 5, [2, 2, 0, 1, 0, 0]]);
  const t = rs.trackOf(s.index, 10);
  assert.deepEqual([t?.kind, t?.keV, t?.parent, t?.pathPm, t?.end], [3, 5304.3, ev(10), 30, 'stopped']); // prettier-ignore
  assert.deepEqual(
    [s.index.map.size, rs.trackOf(s.index, 11)],
    [3, null],
    'the α and two electrons',
  );
  const list = rs.eventList(s);
  assert.deepEqual(list.map((e) => [e.type, 'id' in e ? e.id : e.frame]), [['birth', 14], ['birth', 13], ['birth', 12], ['birth', 11], ['birth', 10], ['capture', 100], ['decay', 99]]); // prettier-ignore
  assert.equal(/** @type {any} */ (list[4]).event, ev(10));
});

test('the event list keeps the 50 newest; the ring wraps; links keep 8192 ids', () => {
  const s = rs.createRadiationStore();
  const many = Array.from({ length: rs.BIRTH_CAP + 5 }, (_, i) => [i, 1, i]);
  const d = delivery({ births: many, decays: [decay({ first_particle: 0, n_particles: rs.LINK_CAP + 10 })] }); // prettier-ignore
  rs.ingestRadiation(s, d);
  assert.deepEqual([s.count, rs.ringAt(s, 0)?.[2], rs.ringAt(s, rs.BIRTH_CAP - 1)?.[2]], [rs.BIRTH_CAP, 5, rs.BIRTH_CAP + 4]); // prettier-ignore
  assert.deepEqual([s.links.size, s.links.has(9), s.links.has(10)], [rs.LINK_CAP, false, true]);
  const list = rs.eventList(s);
  assert.deepEqual([list.length, list[0].type, /** @type {any} */ (list[0]).id, /** @type {any} */ (list.at(-1)).id], [rs.EVENT_CAP, 'birth', rs.BIRTH_CAP + 4, rs.BIRTH_CAP - 45]); // prettier-ignore
  // Ring birth i is id i + 5: ids 0–9 left `links` and ids past 8201 had no link, so −1.
  assert.deepEqual(
    [4, 5, rs.BIRTH_CAP - 1].map((i) => rs.ringAt(s, i)?.[3]),
    [-1, 0, -1],
  );
});

test('a new epoch empties the store; a delivery before task 13.1 adds only its vertices', () => {
  const s = rs.createRadiationStore();
  rs.ingestRadiation(s, delivery({ births: [[1, 3, 10]], decays: [decay({ first_particle: 1, n_particles: 1 })] })); // prettier-ignore
  assert.deepEqual([s.total, s.links.size, s.index.map.size, s.events.length], [1, 1, 1, 2]);
  const ring = s.ring;
  const old = { epoch: 2, frame: 5, n: 0, trackVerts: Float64Array.from([7, 0, 0, 0, 9, TRACK_FLAG.START | (1 << TRACK_KIND_SHIFT)]), nTrackVerts: 1, photonRays: new Float64Array(0), nPhotonRays: 0 }; // prettier-ignore
  assert.equal(rs.ingestRadiation(s, old), 0);
  assert.deepEqual([s.epoch, s.total, s.count, s.links.size, s.parents.length, s.events.length], [2, 0, 0, 0, 0, 0]); // prettier-ignore
  assert.deepEqual([[...s.index.map.keys()], s.ring === ring, s.deliveries], [[7], true, 1]);
});

test('the hold rule: subscribed only while held, made on the first delivery, dropped on the last release', () => {
  const before = trackListenerCount();
  assert.deepEqual(rs.radiationStoreStatus(), { subscribed: false, allocated: false, ring: false, reasons: [], deliveries: 0, births: 0 }); // prettier-ignore
  notifyTrackDelivery(/** @type {any} */ (delivery({ births: [[1, 0, 511]] })));
  assert.equal(rs.radiationStore(), null, 'no work while nothing holds it');
  rs.holdRadiationStore('panel');
  rs.holdRadiationStore('chamber');
  assert.deepEqual(
    [trackListenerCount(), rs.radiationStoreStatus().allocated],
    [before + 1, false],
  );
  const seen = [];
  const off = rs.onRadiationStore((s) => seen.push(s.total));
  notifyTrackDelivery(
    /** @type {any} */ (
      delivery({
        births: [
          [1, 0, 511],
          [2, 0, 511],
        ],
      })
    ),
  );
  assert.deepEqual([seen, rs.radiationStoreStatus().ring, rs.radiationStoreStatus().births], [[2], true, 2]); // prettier-ignore
  rs.releaseRadiationStore('panel');
  assert.deepEqual([rs.radiationStoreStatus().subscribed, rs.radiationStoreStatus().reasons], [true, ['chamber']]); // prettier-ignore
  rs.releaseRadiationStore('chamber');
  assert.deepEqual([trackListenerCount(), rs.radiationStore()], [before, null]);
  notifyTrackDelivery(/** @type {any} */ (delivery({ births: [[3, 0, 511]] })));
  assert.deepEqual([seen, rs.radiationStoreStatus().allocated], [[2], false]);
  rs.holdRadiationStore('panel');
  notifyTrackDelivery(/** @type {any} */ (delivery({ births: [[4, 1, 5]] })));
  assert.deepEqual([seen, rs.radiationStore()?.total], [[2, 1], 1], 'the next hold starts empty');
  off();
  rs.releaseRadiationStore('panel');
});
