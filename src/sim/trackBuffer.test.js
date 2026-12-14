/**
 * The Track_Buffer (subatomic-expansion task 3.28; Req 34.1, 34.6, 34.8,
 * 34.10): nothing allocated before the first segment; vertices joined by id
 * within and across deliveries, broken at a periodic face, forgotten at an
 * end; neutral kinds never enter; the ring overwrites its oldest segment at
 * capacity; an annihilation keeps a flash, and every Photon_Ray is kept with
 * its energy unless the ray toggle is off (task 3.29); a new epoch empties
 * it. (Property 28's property test is task 3.30.)
 * **Validates: Requirements 34.1, 34.6, 34.8, 34.10, 35.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RAY_FLAG, TRACK_FLAG, TRACK_KIND_SHIFT } from './simProtocolTracks.js';
import { KIND } from './trackStyle.js';
import * as T from './trackBuffer.js';

const { START, END, BREAK, ANNIHILATION } = TRACK_FLAG;
/** A vertex `[id, x, y, z, ke, flags]` of kind `kind`. */
const v = (id, x, y, ke, flags, kind) => [id, x, y, 0, ke, flags | (kind << TRACK_KIND_SHIFT)];
/** A delivery of vertex rows (and rays) in epoch `epoch`. */
const delivery = (rows, rays = [], epoch = 1) => ({
  epoch,
  trackVerts: Float64Array.from(rows.flat()),
  nTrackVerts: rows.length,
  photonRays: Float64Array.from(rays.flat()),
  nPhotonRays: rays.length,
});
/** The segments `[x0, y0, x1, y1, ke, kind]` oldest first. */
function segments(b) {
  const { first, n } = T.ringSpan(b);
  return Array.from({ length: n }, (_, i) => {
    const o = ((first + i) % b.cap) * T.SEG_STRIDE;
    const d = /** @type {Float32Array} */ (b.data);
    return [d[o], d[o + 1], d[o + 3], d[o + 4], d[o + 6], d[o + 8]];
  });
}

test('nothing is allocated until the first segment; an empty delivery adds nothing', () => {
  const b = T.createTrackBuffer();
  assert.deepEqual([b.data, b.flashes, b.rays, b.count], [null, null, null, 0]);
  assert.equal(T.ingestDelivery(b, delivery([]), 0), 0);
  assert.equal(T.ingestDelivery(b, delivery([v(1, 0, 0, 5, START, KIND.ALPHA)]), 0), 0);
  assert.equal(b.data, null, 'a lone birth vertex makes no segment');
  assert.equal(T.tracksVisible(b, 0), false);
  T.ingestDelivery(b, delivery([v(1, 10, 0, 4, END, KIND.ALPHA)]), 0.25);
  assert.equal(b.data?.length, T.TRACK_CAPACITY * T.SEG_STRIDE, '640 KiB on first use');
  assert.ok(T.tracksVisible(b, 2.2) && !T.tracksVisible(b, 2.25), 'until t_max after the newest');
});

test('vertices join by id across deliveries, break at a face, and end; kinds and energies kept', () => {
  const b = T.createTrackBuffer();
  T.ingestDelivery(b, delivery([v(7, 0, 0, 100, START, KIND.ELECTRON), v(7, 10, 0, 90, 0, KIND.ELECTRON), v(9, 5, 5, 5000, START, KIND.ALPHA)]), 0); // prettier-ignore
  // The next Snapshot: electron 7 goes on, wraps (leave at x=20, enter at x=−20), and ends.
  T.ingestDelivery(b, delivery([v(7, 20, 0, 80, 0, KIND.ELECTRON), v(7, -20, 0, 80, BREAK, KIND.ELECTRON), v(7, -10, 0, 70, END, KIND.ELECTRON), v(9, 6, 5, 4000, END, KIND.ALPHA)]), 0.1); // prettier-ignore
  assert.deepEqual(segments(b), [
    [0, 0, 10, 0, 100, KIND.ELECTRON],
    [10, 0, 20, 0, 90, KIND.ELECTRON],
    [-20, 0, -10, 0, 80, KIND.ELECTRON],
    [5, 5, 6, 5, 5000, KIND.ALPHA],
  ]);
  assert.equal(b.joins.size, 0, 'both ended');
  T.ingestDelivery(b, delivery([v(7, 30, 0, 60, 0, KIND.ELECTRON)]), 0.2);
  assert.equal(b.count, 4, 'an id after its end starts afresh');
});

test('photon, neutron and neutrino vertices never make a segment (Req 34.8)', () => {
  const b = T.createTrackBuffer();
  const rows = [0, 4, 6].flatMap((k) => [v(k + 1, 0, 0, 1, START, k), v(k + 1, 9, 0, 1, END, k)]);
  T.ingestDelivery(b, delivery(rows), 0);
  assert.deepEqual([b.count, b.ingested, b.data], [0, 0, null]);
});

test('at capacity the ring overwrites its oldest segment', () => {
  const b = T.createTrackBuffer(4);
  const rows = [v(1, 0, 0, 9, START, KIND.PROTON)];
  for (let i = 1; i <= 6; i++) rows.push(v(1, i, 0, 9 - i, 0, KIND.PROTON));
  T.ingestDelivery(b, delivery(rows), 0);
  assert.deepEqual([b.count, b.head], [4, 2]);
  assert.deepEqual(
    segments(b).map((s) => s[0]),
    [2, 3, 4, 5],
    'the four newest, oldest first',
  );
});

test('an annihilation keeps its flash; every Photon_Ray is kept with its energy; a new epoch empties all', () => {
  const b = T.createTrackBuffer();
  const ray = (sx) => [50, 0, 0, 50 + 900 * sx, 0, 0, 510998.95, RAY_FLAG.ANNIHILATION | 1];
  const other = [0, 0, 0, 10, 0, 0, 661657, 1];
  T.ingestDelivery(b, delivery([v(3, 0, 0, 20, START, KIND.POSITRON), v(3, 50, 0, 0, END | ANNIHILATION, KIND.POSITRON)], [ray(1), ray(-1), other]), 1.5); // prettier-ignore
  assert.deepEqual([b.count, b.nFlash, b.nRay], [1, 1, 3]);
  assert.deepEqual(Array.from(/** @type {Float32Array} */ (b.flashes).subarray(0, 4)), [50, 0, 0, 1.5]); // prettier-ignore
  const kept = (i) => Array.from(/** @type {Float32Array} */ (b.rays).subarray(i * T.RAY_KEPT, (i + 1) * T.RAY_KEPT)); // prettier-ignore
  assert.deepEqual(kept(1), [50, 0, 0, -850, 0, 0, Math.fround(510998.95), 1.5], 'path, eV, birth');
  assert.deepEqual(kept(2), [0, 0, 0, 10, 0, 0, 661657, 1.5], 'a γ that escaped');
  assert.equal(b.rays?.length, T.RAY_CAPACITY * T.RAY_KEPT, '64 KiB on the first ray');
  T.ingestDelivery(b, delivery([], [other], 1), 1.55, false);
  assert.equal(b.nRay, 3, 'with the ray toggle off no ray is kept');
  T.ingestDelivery(b, delivery([], [], 2), 1.6);
  assert.deepEqual([b.count, b.nFlash, b.nRay, b.joins.size], [0, 0, 0, 0]);
});

test('an α track keeps E₀ across deliveries, so its Bragg dim falls toward its end', () => {
  const b = T.createTrackBuffer();
  T.ingestDelivery(b, delivery([v(4, 0, 0, 5000, START, KIND.ALPHA), v(4, 100, 0, 4000, 0, KIND.ALPHA)]), 0); // prettier-ignore
  T.ingestDelivery(b, delivery([v(4, 400, 0, 1000, 0, KIND.ALPHA), v(4, 480, 0, 0.1, END, KIND.ALPHA)]), 0); // prettier-ignore
  const d = /** @type {Float32Array} */ (b.data);
  const dims = [0, 1, 2].map((i) => d[i * T.SEG_STRIDE + T.SEG.DIM]);
  assert.ok(dims[0] > dims[1] && dims[1] > dims[2], `${dims}`);
  assert.equal(dims[2], 0, 'full brightness near the Bragg peak');
});
