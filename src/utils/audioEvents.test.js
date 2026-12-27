/**
 * Snapshot event extraction (tasks 17.2, 26.4): bond events from the
 * EVENT_STRIDE records with their bond energy and minimum-image midpoint,
 * the formed/broken counters kept exact past the event-record cap, and the
 * potential-energy step. Event_Aggregation and Property 27 moved to
 * audioEventsBin.test.js (task 26.3).
 *
 * **Validates: Requirements 23.3, 23.6, 33.21**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FALLBACK_BOND, PE_NOISE_RATE, createEventReader } from './audioEvents.js';
import { bondWavenumber } from './audioPitch.js';
import { fakeSnapshot } from './audioSnapKit.js';

const pair = [
  { id: 1, x: 0 },
  { id: 2, x: 100, y: 40 },
  { id: 3, x: 500, mass: 16 },
  { id: 4, x: 600 },
];

test('bond events carry the midpoint, the De (newest Snapshot if formed, previous if broken), and the wavenumber', () => {
  const r = createEventReader();
  r.read(fakeSnapshot({ frame: 1, atoms: pair, bonds: [[1, 2, 432, 74, 1.94]] }));
  const events = [
    [1, 2, -1],
    [3, 4, 1],
    [1, 4, 1],
    [1, 99, 1],
  ];
  const got = r.read(fakeSnapshot({ frame: 2, atoms: pair, bonds: [[3, 4, 300, 97, 2]], events }));
  assert.equal(got.bonds.length, 3, 'a record naming an absent atom is skipped');
  const [br, fo, fb] = got.bonds;
  assert.deepEqual([br.kind, br.energy, br.x, br.y, br.ids], ['broken', 432, 50, 20, [1, 2]]);
  assert.equal(br.wn, bondWavenumber(432, 1.94, 1.008, 1.008));
  assert.deepEqual([fo.kind, fo.energy, fo.wn], ['formed', 300, bondWavenumber(300, 2, 16, 1.008)]);
  assert.equal(fb.energy, FALLBACK_BOND[0], 'a bond in neither Snapshot uses the fallback');
  assert.equal(got.heat, 300 + FALLBACK_BOND[0] - 432);
});

test('a bond across the periodic boundary sounds at its minimum-image midpoint', () => {
  const atoms = [
    { id: 1, x: 1980, y: 100 },
    { id: 2, x: 30, y: 1960 },
    { id: 3, x: 900 },
    { id: 4, x: 1000 },
  ];
  const events = [
    [1, 2, 1],
    [3, 4, 1],
  ];
  const at = (/** @type {number[]} */ box) =>
    createEventReader()
      .read(fakeSnapshot({ frame: 1, box, atoms, events }))
      .bonds.map((e) => [e.x, e.y]);
  // 1980 + mic(30 − 1980)/2 = 1980 + 25 and 100 + mic(1860)/2 = 100 − 70: beside both atoms.
  assert.deepEqual(at([2000, 2000, 2000]), [[2005, 30], [950, 0]]); // prettier-ignore
  assert.deepEqual(at([0, 2000, 2000]), [[1005, 30], [950, 0]], 'x does not wrap'); // prettier-ignore
});

test('the formed/broken counters stay exact when the worker drops event records', () => {
  const r = createEventReader();
  /** formed, broken, dFormed, dBroken, dropped @param {object} s */
  const counts = (s) => Object.values(r.read(fakeSnapshot({ atoms: pair, ...s })).counters);
  assert.deepEqual(counts({ frame: 1, formed: 10, broken: 4 }), [10, 4, null, null, 0]);
  const events = [
    [3, 4, 1],
    [1, 2, -1],
  ];
  // 386 bond events since the last Snapshot but 2 records: the header still counts them all.
  assert.deepEqual(
    counts({ frame: 2, formed: 300, broken: 100, events }),
    [300, 100, 290, 96, 384],
  );
});

test('the potential-energy step skips the uncomputed frame-0 Observables and tracks the usual step', () => {
  const r = createEventReader();
  const step = (/** @type {number} */ frame, /** @type {number} */ pe) =>
    r.read(fakeSnapshot({ frame, atoms: pair, pe }));
  step(0, 0);
  assert.deepEqual([step(1, -5000).dPE, step(2, -5600).dPE], [0, -600]);
  const got = step(3, -5000);
  assert.deepEqual([got.dPE, got.noise], [600, 600 * PE_NOISE_RATE]);
});

// Event_Aggregation (Property 27 and its examples) is tested in audioEventsBin.test.js.
