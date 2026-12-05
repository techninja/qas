/**
 * Snapshot event extraction and Event_Aggregation (task 17.2): bond events
 * from the EVENT_STRIDE records with their bond energy, the formed/broken
 * counters kept exact past the event-record cap, and Property 27 — a frame
 * never asks for more than the Voice_Budget, keeps the highest-priority
 * voices, and a bin at or above the rate threshold plays one texture.
 *
 * **Validates: Requirements 23.3, 23.6, 23.8, 23.9, 23.10**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  AGG_RATE,
  FALLBACK_BOND,
  PE_NOISE_RATE,
  aggregate,
  createEventReader,
} from './audioEvents.js';
import { bondWavenumber } from './audioPitch.js';
import { VOICE_BUDGET } from './audioVoices.js';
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

const base = { kind: 'formed', ids: [], y: 10, z: 0, wn: 3000 };
const ev = (/** @type {number} */ x, energy = 300) => ({ ...base, x, energy });
/** @param {{ plays: { kind: string }[] }} r */
const kinds = (r) => r.plays.map((p) => p.kind);
const many = (/** @type {number} */ n, /** @type {(i: number) => any} */ f) =>
  Array.from({ length: n }, (_, i) => f(i));

test('aggregation: a bin below the threshold plays each event, one at or above it one texture', () => {
  const opts = { cell: 500, dt: 1 / 60 };
  assert.deepEqual(kinds(aggregate([ev(10), ev(20)], opts)), ['note', 'note']);
  assert.equal(3 / opts.dt, AGG_RATE);
  assert.deepEqual(
    kinds(aggregate([ev(10), ev(20), ev(30)], opts)),
    ['texture'],
    'at the threshold',
  );
  const burst = aggregate(many(200, ev), opts);
  assert.deepEqual([burst.plays.length, burst.bins[0].count], [1, 200]);
  const spread = aggregate(
    many(60, (i) => ev(i * 250, i)),
    opts,
  );
  assert.equal(spread.plays.length, VOICE_BUDGET, 'two per cell, then cut to the budget');
  assert.deepEqual(
    spread.plays.map((p) => p.energy),
    [59, 58, 57, 56, 55, 54, 53, 52],
  );
});

const num = (/** @type {number} */ max) => fc.double({ min: 0, max, noNaN: true });
const event = fc.record({
  kind: fc.constantFrom('formed', 'broken', 'collision'),
  x: num(2000),
  y: num(2000),
  energy: num(1000),
  near: num(1),
});

test('Property 27: event aggregation stays within the voice budget', () => {
  fc.assert(
    fc.property(
      fc.array(event, { maxLength: 120 }),
      fc.double({ min: 1 / 240, max: 1 / 10, noNaN: true }),
      fc.integer({ min: 1, max: 16 }),
      (raw, dt, budget) => {
        const events = raw.map((e) => ({ ...e, ids: [], z: 0, wn: 1000 }));
        const opts = { cell: 500, dt, proximity: (/** @type {any} */ e) => e.near };
        const { plays } = aggregate(events, { ...opts, budget });
        const { bins, plays: all } = aggregate(events, { ...opts, budget: Infinity });
        assert.ok(plays.length <= budget);
        assert.equal(
          bins.reduce((s, b) => s + b.count, 0),
          events.length,
          'each event in a bin',
        );
        const cut = all[plays.length]?.priority ?? -Infinity;
        assert.ok(
          plays.every((p) => p.priority >= cut),
          'the kept outrank the dropped',
        );
        for (const bin of bins) {
          const mine = all.filter((p) => p.bin === bin).map((p) => p.kind);
          const want = bin.rate >= AGG_RATE ? ['texture'] : Array(bin.count).fill('note');
          assert.deepEqual(mine, want);
        }
      },
    ),
  );
});
