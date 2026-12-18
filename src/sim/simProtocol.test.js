/**
 * Snapshot layout and triple buffer (task 24.7): the reader only ever sees
 * complete snapshots, the newest one, and never the slot being written.
 * Layout version 2 (subatomic-expansion task 1.11, Req 2.7, 5.2): the
 * composition and Radiation_Particle blocks follow the events, and a
 * version-1 snapshot still decodes, with no composition fields.
 * Layout version 3 (task 15.23, Req 63.2, 63.3, 63.5): a 25th header float
 * carries the Bath_Target, and a version-2 or version-1 snapshot decodes as
 * before with `bathTemp` NaN.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  H,
  HEADER_LEN,
  HEADER_LEN_V2,
  OBS_LEN,
  ATOM_STRIDE,
  COMP_STRIDE,
  PARTICLE_F,
  PARTICLE_KINDS,
  PARTICLE_STRIDE,
  RAY_STRIDE,
  TRACK_STRIDE,
  VERSION,
  createTripleBuffer,
  tripleWriter,
  tripleReader,
  decodeSnapshot,
  headerLen,
  snapshotLen,
  snapshotLenV1,
} from './simProtocol.js';

/** Fill a snapshot of n atoms whose every value encodes `tag`. */
const filler = (tag, n) => (f) => {
  f.fill(0, 0, snapshotLen(n, 0, 0, 0));
  f[H.FRAME] = tag;
  f[H.N_ATOMS] = n;
  f[H.VERSION] = VERSION;
  for (let k = HEADER_LEN + OBS_LEN; k < HEADER_LEN + OBS_LEN + n * ATOM_STRIDE; k++) f[k] = tag;
};

for (const shared of [true, false]) {
  test(`reader gets the newest complete snapshot (${shared ? 'SharedArrayBuffer' : 'ArrayBuffer'})`, () => {
    const sab = createTripleBuffer(1024, shared);
    const w = tripleWriter(sab);
    const r = tripleReader(sab);
    assert.equal(r.read(), null);
    const s1 = w.write(snapshotLen(3, 0, 0, 0), filler(1, 3));
    const s2 = w.write(snapshotLen(3, 0, 0, 0), filler(2, 3));
    assert.equal(s2, s1 + 1);
    const snap = decodeSnapshot(r.read());
    assert.equal(snap.frame, 2);
    assert.equal(snap.seq, s2);
    assert.ok(snap.atoms.every((v) => v === 2));
  });
}

test('the writer never overwrites the slot the reader holds', () => {
  const sab = createTripleBuffer(256);
  const w = tripleWriter(sab);
  const r = tripleReader(sab);
  w.write(snapshotLen(2, 0, 0, 0), filler(1, 2));
  const held = r.read(); // reader keeps this view
  for (let t = 2; t < 50; t++) w.write(snapshotLen(2, 0, 0, 0), filler(t, 2));
  assert.equal(held[H.FRAME], 1, 'held slot unchanged while the writer published 48 snapshots');
  assert.equal(decodeSnapshot(r.read()).frame, 49);
});

test('a snapshot larger than the capacity is refused', () => {
  const w = tripleWriter(createTripleBuffer(64));
  assert.equal(
    w.write(snapshotLen(100, 0, 0, 0), () => {}),
    -1,
  );
});

test('decode splits header, Observables and records', () => {
  const len = snapshotLenV1(1, 1, 1, 1); // a version-1 snapshot: no version field
  const f = new Float64Array(len);
  f[H.N_ATOMS] = 1;
  f[H.N_BONDS] = 1;
  f[H.N_TRANS] = 1;
  f[H.N_EVENTS] = 1;
  f[H.SPEED] = -1;
  f[H.PAUSED] = 1;
  f.fill(7, HEADER_LEN_V2, HEADER_LEN_V2 + OBS_LEN);
  f[len - 1] = -1; // event kind: broken
  const s = decodeSnapshot(f);
  assert.equal(s.speed, Infinity);
  assert.equal(s.paused, true);
  assert.ok(s.obs.every((v) => v === 7));
  assert.equal(s.atoms.length, ATOM_STRIDE);
  assert.equal(s.bonds.length, 5);
  assert.equal(s.trans.length, 3);
  assert.deepEqual([...s.events], [0, 0, -1]);
});

/**
 * A version-3 snapshot of 2 atoms, 1 bond, 1 event, `np` particles, `nv`
 * track vertices and `nr` Photon_Rays; every other value its index.
 */
function v3(np, nv = 0, nr = 0) {
  const f = new Float64Array(snapshotLen(2, 1, 0, 1, np, nv, nr)).map((_, i) => i);
  Object.assign(f, { [H.N_ATOMS]: 2, [H.N_BONDS]: 1, [H.N_TRANS]: 0, [H.N_EVENTS]: 1 });
  Object.assign(f, { [H.SPEED]: 1, [H.VERSION]: VERSION, [H.N_PARTICLES]: np });
  return Object.assign(f, { [H.N_TRACK_VERTS]: nv, [H.N_PHOTON_RAYS]: nr });
}
/** The version-2 snapshot a writer before task 15.23 left: `f` without `H.BATH_T`. */
function asV2(f) {
  const g = new Float64Array(f.length - 1);
  g.set(f.subarray(0, H.BATH_T));
  g.set(f.subarray(H.BATH_T + 1), H.BATH_T);
  g[H.VERSION] = 2;
  return g;
}
/** Where the events of the `v3()` snapshot end in layout `version` (the v1 length, shifted). */
const eventsEnd = (version) => snapshotLenV1(2, 1, 0, 1) + headerLen(version) - HEADER_LEN_V2;
/** Every field of `s` equals that field of `want`, but the ones named in `skip`. */
function sameFields(s, want, skip) {
  for (const [k, v] of Object.entries(s)) {
    if (skip.includes(k)) continue;
    const w = want[k];
    assert.deepEqual(ArrayBuffer.isView(v) ? [...v] : v, ArrayBuffer.isView(w) ? [...w] : w, k);
  }
}

test('task 3.27: the track vertices and Photon_Rays follow the particles; free header slots', () => {
  // 19 was the unused PAD and 23 the last v2 header slot: neither collides with VERSION,
  // N_PARTICLES or SUBATOMIC, and a writer from before the task left both at 0.
  const used = Object.values(H);
  assert.equal(new Set(used).size, used.length, 'no two header fields share an index');
  assert.ok(Math.max(...used) < HEADER_LEN);
  assert.deepEqual([H.N_TRACK_VERTS, H.N_PHOTON_RAYS, H.VERSION, H.N_PARTICLES, H.SUBATOMIC], [19, 23, 20, 21, 22]); // prettier-ignore
  assert.deepEqual([TRACK_STRIDE, RAY_STRIDE], [6, 8]);
  const f = v3(2, 3, 1);
  const s = decodeSnapshot(f);
  const at = eventsEnd(VERSION) + 2 * COMP_STRIDE + 2 * PARTICLE_STRIDE;
  assert.deepEqual([s.nParticles, s.nTrackVerts, s.nPhotonRays], [2, 3, 1]);
  assert.deepEqual([...s.trackVerts], [...f.subarray(at, at + 3 * TRACK_STRIDE)]);
  assert.deepEqual([...s.photonRays], [...f.subarray(at + 3 * TRACK_STRIDE, f.length)]);
  assert.equal(
    s.particles.length,
    2 * PARTICLE_STRIDE,
    'the particle block ends where the tracks start',
  );
  // A snapshot from before the task: both counts 0, both blocks empty.
  const old = decodeSnapshot(v3(2));
  assert.deepEqual([old.nTrackVerts, old.trackVerts.length, old.nPhotonRays, old.photonRays.length], [0, 0, 0, 0]); // prettier-ignore
});

test('version 2 blocks: one composition record per atom, then the particles, after the events', () => {
  // Task 3.5: the particle record is [id, kind, x, y, z, ke] (task 1.11 left 5 with no id).
  assert.equal(PARTICLE_STRIDE, 6);
  assert.deepEqual(PARTICLE_F, { ID: 0, KIND: 1, X: 2, KE: 5 });
  assert.equal(PARTICLE_KINDS.length, 6);
  assert.equal(snapshotLen(2, 1, 0, 1, 3) - eventsEnd(VERSION), 2 * COMP_STRIDE + 18);
  const f = v3(3);
  const s = decodeSnapshot(f);
  const at = eventsEnd(VERSION);
  assert.deepEqual([s.version, s.nAtoms, s.nParticles], [3, 2, 3]);
  assert.deepEqual([...s.comp], [...f.subarray(at, at + 2 * COMP_STRIDE)]);
  assert.deepEqual([...s.particles], [...f.subarray(at + 2 * COMP_STRIDE, f.length)]);
  assert.equal(s.particles.length, 3 * PARTICLE_STRIDE);
  assert.deepEqual([...s.events], [...f.subarray(at - 3, at)], 'the events end where v1 ends');
});

test('version 3: the 25th header float carries the Bath_Target, and every block follows it (task 15.23)', () => {
  assert.deepEqual([VERSION, HEADER_LEN, HEADER_LEN_V2, H.BATH_T], [3, 25, 24, 24]);
  assert.deepEqual([0, 1, 2, 3, 4].map(headerLen), [24, 24, 24, 25, 25]);
  assert.equal(snapshotLen(2, 1, 0, 1), snapshotLenV1(2, 1, 0, 1) + 1 + 2 * COMP_STRIDE);
  const f = v3(2, 3, 1);
  f[H.BATH_T] = 3000;
  const s = decodeSnapshot(f);
  assert.deepEqual([s.version, s.bathTemp], [3, 3000]);
  assert.deepEqual([...s.obs], [...f.subarray(HEADER_LEN, HEADER_LEN + OBS_LEN)], 'the Observables start at 25'); // prettier-ignore
  f[H.BATH_T] = NaN; // a Wasm_Build without `wasm_get_bath_temp`
  assert.ok(Number.isNaN(decodeSnapshot(f).bathTemp));
});

test('a version-2 snapshot decodes as before, with bathTemp NaN (Req 63.3, 63.5)', () => {
  const f = v3(2, 3, 1);
  f[H.BATH_T] = 1500;
  const full = decodeSnapshot(f);
  const s = decodeSnapshot(asV2(f));
  assert.equal(s.version, 2);
  assert.ok(Number.isNaN(s.bathTemp));
  assert.deepEqual([s.nAtoms, s.comp.length, s.nParticles, s.nTrackVerts, s.nPhotonRays], [2, 2 * COMP_STRIDE, 2, 3, 1]); // prettier-ignore
  sameFields(s, full, ['version', 'bathTemp']);
});

test('a version-1 snapshot decodes as before, with no composition or particles (Req 5.2)', () => {
  const full = decodeSnapshot(v3(0));
  for (const version of [0, 1]) {
    const f = asV2(v3(0)).slice(0, snapshotLenV1(2, 1, 0, 1)); // the v1 prefix, as a v1 writer left it
    f[H.VERSION] = version;
    f[H.N_PARTICLES] = 0;
    const s = decodeSnapshot(f);
    assert.deepEqual([s.version, s.comp, s.particles, s.nParticles], [1, null, null, 0]);
    assert.deepEqual(
      [s.trackVerts, s.photonRays, s.nTrackVerts, s.nPhotonRays],
      [null, null, 0, 0],
    );
    assert.ok(Number.isNaN(s.bathTemp), 'no Bath_Target before version 3');
    const later = ['version', 'comp', 'particles', 'nParticles', 'trackVerts', 'photonRays', 'bathTemp']; // prettier-ignore
    sameFields(s, full, later);
  }
});
