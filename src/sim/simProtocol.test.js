/**
 * Snapshot layout and triple buffer (task 24.7): the reader only ever sees
 * complete snapshots, the newest one, and never the slot being written.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  H,
  HEADER_LEN,
  OBS_LEN,
  ATOM_STRIDE,
  createTripleBuffer,
  tripleWriter,
  tripleReader,
  decodeSnapshot,
  snapshotLen,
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
  const len = snapshotLen(1, 1, 1, 1);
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
