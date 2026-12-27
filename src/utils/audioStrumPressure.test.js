/**
 * The budget-pressure rule (task 26.3): when a frame's note plays would
 * exceed the free note voices, the densest bins become strums first (a
 * cell's recent events count toward its density), a lone event in a quiet
 * cell is never promoted, clicks are relieved on their own budget, and
 * through the Snapshot reader the voices sounding never exceed a budget.
 *
 * **Validates: Requirements 33.8, 33.9, 33.20**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { aggregate } from './audioEventsBin.js';
import { demandOf } from './audioStrumPressure.js';
import { createAudioEngine } from './audioEngine.js';
import { createSnapshotAudio } from './audioSnapshot.js';
import { COLLISION_BUDGET, VOICE_BUDGET } from './audioVoices.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

const ev = (/** @type {number} */ x, kind = 'formed') => ({
  kind,
  ids: [],
  x,
  y: 10,
  z: 0,
  energy: 300,
  wn: 3000,
});
/** `n` events in grid cell `k` (500 pm cells). @param {number} k @param {number} n */
const cellOf = (k, n, kind = 'formed') =>
  Array.from({ length: n }, (_, i) => ev(k * 500 + i, kind));
// At 10 frames/s the rate test needs 6 events in a cell, so every bin here starts as notes.
const slow = { cell: 500, dt: 1 / 10 };
const events = [
  ...cellOf(0, 2),
  ...cellOf(1, 5),
  ...cellOf(2, 3),
  ...cellOf(3, 1),
  ...cellOf(4, 1),
];

test('under budget pressure the densest bins become strums first', () => {
  const run = (/** @type {number} */ free, /** @type {any} */ more = {}) => {
    const all = { ...slow, budget: 16, free: { events: free }, ...more };
    const { bins, plays } = aggregate(events, all);
    return {
      modes: bins.map((b) => b.mode),
      demand: bins.reduce((s, b) => s + demandOf(b), 0),
      plays,
    };
  };
  const N = 'notes';
  const P = 'pressure';
  assert.deepEqual(run(12).modes, [N, N, N, N, N], 'room for all 12: every note plays');
  assert.deepEqual(run(12, { budget: 8 }).modes, run(8).modes, 'the room is at most the budget');
  assert.deepEqual(run(8).modes, [N, P, N, N, N], 'the 5-event cell first: 12 → 8');
  assert.deepEqual(run(6).modes, [N, P, P, N, N], 'then the 3-event cell: 8 → 6');
  const tight = run(1);
  assert.deepEqual(tight.modes, [P, P, P, N, N], 'a lone event in a quiet cell keeps its note');
  assert.deepEqual([tight.demand, tight.plays.length], [5, 5]);
  const recent = (/** @type {string} */ key) => (key === 'events:3,0' ? 4 : 0);
  const warm = run(7, { recent });
  assert.deepEqual(warm.modes, [N, P, P, P, N], 'a lone event in a busy cell (1 + 4) before 3');
  assert.equal(warm.demand, 6);
});

test('clicks are relieved on their own budget, notes on theirs', () => {
  const mixed = [...cellOf(0, 3, 'collision'), ...cellOf(1, 3, 'collision'), ...cellOf(2, 3)];
  const { bins } = aggregate(mixed, { ...slow, free: { events: 8, collisions: 4 } });
  assert.deepEqual(
    bins.map((b) => [b.bus, b.mode]),
    [['collisions', 'pressure'], ['collisions', 'notes'], ['events', 'notes']], // prettier-ignore
    '6 clicks for 4 voices: one click cell strums; the 3 notes fit their 8',
  );
});

test('through the Snapshot reader, no frame takes more voices than a budget', () => {
  const atoms = Array.from({ length: 80 }, (_, i) => ({
    id: i + 1,
    x: (i % 20) * 100,
    y: Math.floor(i / 20) * 500,
  }));
  const frame = fc.array(fc.tuple(fc.nat({ max: 39 }), fc.boolean()), { maxLength: 24 });
  fc.assert(
    fc.property(fc.array(frame, { minLength: 1, maxLength: 30 }), (frames) => {
      const ctx = fakeAudioContext();
      const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx) });
      engine.enable();
      const audio = createSnapshotAudio(engine);
      audio.frame(fakeSnapshot({ frame: 1, atoms }));
      frames.forEach((pairs, f) => {
        ctx.currentTime = (f + 1) / 60;
        const ev = pairs.map(([i, up]) => [2 * i + 1, 2 * i + 2, up ? 1 : -1]);
        const r = audio.frame(fakeSnapshot({ frame: f + 2, atoms, events: ev }));
        const count = (/** @type {string} */ bus) => r.plays.filter((p) => p.bus === bus).length;
        assert.ok(count('events') <= VOICE_BUDGET && count('collisions') <= COLLISION_BUDGET);
        assert.ok(engine.pool.count('events') <= VOICE_BUDGET);
        assert.ok(engine.pool.count('collisions') <= COLLISION_BUDGET);
      });
      assert.equal(nodesOf(ctx, 'buffersource').length, 0, 'no noise source is built');
    }),
    { numRuns: 40 },
  );
});
