/**
 * Snapshot layout and triple buffer (task 24.7): the reader only ever sees
 * complete snapshots, the newest one, and never the slot being written.
 * Layout version 2 (subatomic-expansion task 1.11, Req 2.7, 5.2): the
 * composition and Radiation_Particle blocks follow the events, and a
 * version-1 snapshot still decodes, with no composition fields.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  H,
  HEADER_LEN,
  OBS_LEN,
  ATOM_STRIDE,
  COMP_STRIDE,
  PARTICLE_F,
  PARTICLE_KINDS,
  PARTICLE_STRIDE,
  VERSION,
  createTripleBuffer,
  tripleWriter,
  tripleReader,
  decodeSnapshot,
  snapshotLen,
  snapshotLenV1,
} from './simProtocol.js';

/** Fill a snapshot of n atoms whose every value encodes `tag`. */
const filler = (tag, n) => (f) => {
  f.fill(0, 0, snapshotLen(n, 0, 0, 0));
  f[H.FRAME] = tag;
  f[H.N_ATOMS] = n;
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
  f.fill(7, HEADER_LEN, HEADER_LEN + OBS_LEN);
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

/** A version-2 snapshot of 2 atoms, 1 bond, 1 event, `np` particles; every value its index. */
function v2(np) {
  const f = new Float64Array(snapshotLen(2, 1, 0, 1, np)).map((_, i) => i);
  Object.assign(f, { [H.N_ATOMS]: 2, [H.N_BONDS]: 1, [H.N_TRANS]: 0, [H.N_EVENTS]: 1 });
  Object.assign(f, { [H.SPEED]: 1, [H.VERSION]: VERSION, [H.N_PARTICLES]: np });
  return f;
}

test('version 2: one composition record per atom, then the particles, after the events', () => {
  assert.equal(VERSION, 2);
  // Task 3.5: the particle record is [id, kind, x, y, z, ke] (task 1.11 left 5 with no id).
  assert.equal(PARTICLE_STRIDE, 6);
  assert.deepEqual(PARTICLE_F, { ID: 0, KIND: 1, X: 2, KE: 5 });
  assert.equal(PARTICLE_KINDS.length, 6);
  assert.equal(snapshotLen(2, 1, 0, 1, 3) - snapshotLenV1(2, 1, 0, 1), 2 * COMP_STRIDE + 18);
  const f = v2(3);
  const s = decodeSnapshot(f);
  const at = snapshotLenV1(2, 1, 0, 1);
  assert.deepEqual([s.version, s.nAtoms, s.nParticles], [2, 2, 3]);
  assert.deepEqual([...s.comp], [...f.subarray(at, at + 2 * COMP_STRIDE)]);
  assert.deepEqual([...s.particles], [...f.subarray(at + 2 * COMP_STRIDE, f.length)]);
  assert.equal(s.particles.length, 3 * PARTICLE_STRIDE);
  assert.deepEqual([...s.events], [...f.subarray(at - 3, at)], 'the events end where v1 ends');
});

test('a version-1 snapshot decodes as before, with no composition or particles (Req 5.2)', () => {
  const full = decodeSnapshot(v2(0));
  for (const version of [0, 1]) {
    const f = v2(0).slice(0, snapshotLenV1(2, 1, 0, 1)); // the v1 prefix, as a v1 writer left it
    f[H.VERSION] = version;
    f[H.N_PARTICLES] = 0;
    const s = decodeSnapshot(f);
    assert.deepEqual([s.version, s.comp, s.particles, s.nParticles], [1, null, null, 0]);
    for (const [k, v] of Object.entries(s)) {
      if (['version', 'comp', 'particles', 'nParticles'].includes(k)) continue;
      const want = full[k];
      assert.deepEqual(ArrayBuffer.isView(v) ? [...v] : v, ArrayBuffer.isView(want) ? [...want] : want, k); // prettier-ignore
    }
  }
});
