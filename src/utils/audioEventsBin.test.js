/**
 * Event_Aggregation (tasks 17.2, 26.3, 26.4): Property 27 — a frame never
 * asks a submix for more than its own Voice_Budget (8 notes, 4 clicks) and
 * keeps its highest-priority voices; a bin of at least AGG_MIN events at or
 * above AGG_RATE is one strum; under budget pressure the densest bins
 * become strums first — plus examples: a lone event keeps its own note, and
 * a flood of loud clicks takes none of the 8 note voices.
 *
 * **Validates: Requirements 23.8, 23.10, 33.8, 33.9, 33.20**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { AGG_MIN, AGG_RATE, aggregate } from './audioEventsBin.js';
import { COLLISION_BUDGET, VOICE_BUDGET, voicePriority } from './audioVoices.js';

const base = { kind: 'formed', ids: [], y: 10, z: 0, wn: 3000 };
const ev = (/** @type {number} */ x, energy = 300) => ({ ...base, x, energy });
/** @param {{ plays: { kind: string }[] }} r */
const kinds = (r) => r.plays.map((p) => p.kind);
const many = (/** @type {number} */ n, /** @type {(i: number) => any} */ f) =>
  Array.from({ length: n }, (_, i) => f(i));
const opts = { cell: 500, dt: 1 / 60 };

test('aggregation: two events in one cell in one frame are one strum; a lone event keeps its note', () => {
  assert.deepEqual([AGG_RATE, AGG_MIN], [60, 2]);
  assert.deepEqual(kinds(aggregate([ev(10)], opts)), ['note'], 'a lone event, at 60 ev/s');
  assert.deepEqual(kinds(aggregate([ev(10), ev(20)], opts)), ['strum'], 'two: 120 ev/s');
  const slow = { ...opts, dt: 1 / 10 };
  assert.deepEqual(kinds(aggregate(many(5, ev), slow)), Array(5).fill('note'), '50 ev/s');
  assert.deepEqual(kinds(aggregate(many(6, ev), slow)), ['strum'], 'at the threshold');
  const burst = aggregate(many(200, ev), opts);
  assert.deepEqual([burst.plays.length, burst.bins[0].count, burst.bins[0].mode], [1, 200, 'rate']);
  const spread = aggregate(
    many(60, (i) => ev(i * 500, i)),
    opts,
  );
  assert.equal(spread.plays.length, VOICE_BUDGET, 'one per cell, then cut to the budget');
  assert.deepEqual(
    spread.plays.map((p) => p.energy),
    [59, 58, 57, 56, 55, 54, 53, 52],
  );
  const joined = aggregate([ev(10), ev(20)], { ...opts, busy: () => true });
  assert.deepEqual([joined.plays.length, joined.bins[0].mode], [0, 'joined'], 'a sounding strum');
});

test('notes and clicks are cut to their own budgets: louder clicks take no note voice', () => {
  const loud = many(40, (i) => ({ ...ev(i * 500, 5000), kind: 'collision' }));
  const quiet = many(20, (i) => ev(i * 500, 1));
  const per = (/** @type {any} */ budget) => {
    const { plays } = aggregate([...loud, ...quiet], { ...opts, budget });
    return ['events', 'collisions'].map((bus) => plays.filter((p) => p.bus === bus).length);
  };
  assert.deepEqual(per(undefined), [VOICE_BUDGET, COLLISION_BUDGET]);
  assert.deepEqual(per(5), [5, COLLISION_BUDGET], 'a number is the note budget');
  assert.deepEqual(per({ events: 3, collisions: 0 }), [3, 0]);
});

const num = (/** @type {number} */ max) => fc.double({ min: 0, max, noNaN: true });
const event = fc.record({
  kind: fc.constantFrom('formed', 'broken', 'collision'),
  x: num(2000),
  y: num(2000),
  energy: num(1000),
  near: num(1),
});
const near = (/** @type {number} */ p) => (p > 0 ? Math.min(1, p) : 0);
/** The voice priorities a bin asks for, from its mode. @param {any} b */
const wanted = (b) =>
  b.mode === 'notes'
    ? b.events.map((/** @type {any} */ e) => voicePriority({ ...e, proximity: near(e.near) }))
    : b.mode === 'joined'
      ? []
      : [voicePriority(b)];

test('Property 27: event aggregation stays within each submix voice budget', () => {
  fc.assert(
    fc.property(
      fc.array(event, { maxLength: 120 }),
      fc.double({ min: 1 / 240, max: 1 / 10, noNaN: true }),
      fc.record({ events: fc.integer({ min: 1, max: 16 }), collisions: fc.nat({ max: 8 }) }),
      fc.record({ events: fc.nat({ max: 16 }), collisions: fc.nat({ max: 8 }) }),
      fc.nat({ max: 3 }),
      (raw, dt, budget, free, warm) => {
        const events = raw.map((e) => ({ ...e, ids: [], z: 0, wn: 1000 }));
        const recent = (/** @type {string} */ k) => (k.charCodeAt(k.length - 1) % 2 ? warm : 0);
        const proximity = (/** @type {any} */ e) => e.near;
        const { bins, plays } = aggregate(events, {
          cell: 500,
          dt,
          budget,
          free,
          recent,
          proximity,
        });
        assert.equal(
          bins.reduce((s, b) => s + b.count, 0),
          events.length,
          'each event in a bin',
        );
        const dense = (/** @type {any} */ b) => b.count + recent(b.key);
        for (const bus of /** @type {const} */ (['events', 'collisions'])) {
          const mine = bins.filter((b) => b.bus === bus);
          const every = mine.flatMap(wanted).sort((a, b) => b - a);
          const kept = plays.filter((p) => p.bus === bus).map((p) => p.priority);
          assert.ok(kept.length <= budget[bus], `${bus}: never over its budget`);
          assert.equal(kept.length, Math.min(budget[bus], every.length), `${bus}: cut to its own`);
          assert.deepEqual(kept, every.slice(0, kept.length), 'the kept outrank the dropped');
          const left = mine.filter((b) => b.mode === 'notes' && dense(b) >= AGG_MIN);
          const room = Math.min(free[bus], budget[bus]);
          assert.ok(every.length <= room || !left.length, 'pressure relieved, or nothing left');
          for (const b of mine.filter((m) => m.mode === 'pressure'))
            assert.ok(
              left.every((l) => dense(b) >= dense(l)),
              'the densest bins first',
            );
        }
        for (const bin of bins) {
          const strum = bin.count >= AGG_MIN && bin.rate >= AGG_RATE;
          assert.equal(bin.mode === 'rate', strum, 'a strum by rate');
          if (bin.mode === 'pressure') assert.ok(dense(bin) >= AGG_MIN && !strum);
        }
      },
    ),
  );
});
