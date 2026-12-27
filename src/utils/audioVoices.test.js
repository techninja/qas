/**
 * Voice_Budget and priority stealing (task 17.1): the priority is monotone in
 * energy and proximity, the pool never sounds more than the budget, a full
 * pool steals its lowest-priority (then oldest) voice only for a candidate
 * that outranks it, and a same-instant burst keeps the top-priority voices.
 * The disjoint note and click budgets are in audioVoicesBudget.test.js.
 *
 * **Validates: Requirements 23.10**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  ENERGY_REF,
  VOICE_BUDGET,
  createVoicePool,
  pickVictim,
  voicePriority,
} from './audioVoices.js';

const energy = fc.double({ min: 0, max: 5000, noNaN: true });
const proximity = fc.double({ min: 0, max: 1, noNaN: true });

test('the priority mixes saturating energy and proximity into [0, 1]', () => {
  assert.equal(VOICE_BUDGET, 8);
  assert.equal(voicePriority({}), 0);
  assert.equal(voicePriority({ energy: ENERGY_REF }), 0.3);
  assert.equal(voicePriority({ proximity: 1 }), 0.4);
  assert.equal(voicePriority({ energy: Infinity, proximity: 2 }), 1);
  for (const bad of [NaN, -5, -Infinity]) {
    assert.equal(voicePriority({ energy: bad, proximity: bad }), 0, `${bad}`);
  }
});

test('the priority is non-decreasing in energy and in proximity', () => {
  fc.assert(
    fc.property(energy, energy, proximity, proximity, (e1, e2, p1, p2) => {
      const [elo, ehi] = e1 <= e2 ? [e1, e2] : [e2, e1];
      const [plo, phi] = p1 <= p2 ? [p1, p2] : [p2, p1];
      const lo = voicePriority({ energy: elo, proximity: plo });
      assert.ok(lo <= voicePriority({ energy: ehi, proximity: plo }));
      assert.ok(lo <= voicePriority({ energy: elo, proximity: phi }));
      assert.ok(lo >= 0 && voicePriority({ energy: ehi, proximity: phi }) <= 1);
    }),
  );
});

test('pickVictim takes the lowest priority, the oldest on a tie, and only when outranked', () => {
  const v = (/** @type {number} */ priority, /** @type {number} */ start) => ({
    id: start,
    priority,
    start,
    end: 9,
    bus: 'events',
  });
  const voices = [v(0.5, 0), v(0.2, 2), v(0.2, 1), v(0.9, 3)];
  assert.equal(pickVictim(voices, 0.3), 2);
  assert.equal(pickVictim(voices, 0.2), -1, 'an equal priority does not steal');
  assert.equal(pickVictim(voices, 0.1), -1);
  assert.equal(pickVictim([], 1), -1);
});

test('a full pool steals or drops, and ended voices free their slots', () => {
  const pool = createVoicePool(2);
  const a = pool.admit({ priority: 0.5, end: 1 }, 0);
  const b = pool.admit({ priority: 0.2, end: 1 }, 0);
  assert.deepEqual([a.stolen, b.stolen, pool.count(), pool.count('events')], [null, null, 2, 2]);
  assert.equal(pool.admit({ priority: 0.1, end: 1 }, 0), null, 'a lower priority is dropped');
  const c = pool.admit({ priority: 0.7, end: 2 }, 0.5);
  assert.equal(c.stolen, b.voice, 'the lowest-priority voice is stolen');
  assert.deepEqual(
    pool.voices.map((x) => x.priority),
    [0.5, 0.7],
  );
  // At t = 1 the first voice has ended, so a low-priority event finds a free slot.
  assert.equal(pool.admit({ priority: 0, end: 3 }, 1).stolen, null);
  assert.deepEqual(
    pool.voices.map((x) => x.priority),
    [0.7, 0],
  );
  assert.equal(pool.clear().length, 2);
  assert.equal(pool.count(), 0);
});

/** One arrival: the time step before it, its priority, and how long it sounds. */
const arrival = fc.record({
  dt: fc.double({ min: 0, max: 0.3, noNaN: true }),
  priority: fc.double({ min: 0, max: 1, noNaN: true }),
  dur: fc.double({ min: 0.01, max: 1, noNaN: true }),
});

test('the pool never sounds above the budget, and every steal or drop follows the priority', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 10 }),
      fc.array(arrival, { maxLength: 80 }),
      (budget, seq) => {
        const pool = createVoicePool(budget);
        let now = 0;
        for (const { dt, priority, dur } of seq) {
          now += dt;
          pool.prune(now);
          const before = pool.voices;
          const min = Math.min(...before.map((v) => v.priority));
          const got = pool.admit({ priority, end: now + dur }, now);
          assert.ok(pool.count() <= budget, `${pool.count()} voices > ${budget}`);
          if (before.length < budget) assert.ok(got && !got.stolen, 'a free slot is taken');
          else if (!got)
            assert.ok(priority <= min, 'only a candidate that does not outrank is dropped');
          else
            assert.ok(got.stolen.priority === min && min < priority, 'the lowest voice is stolen');
        }
      },
    ),
  );
});

test('a same-instant burst keeps exactly the top-budget priorities', () => {
  fc.assert(
    fc.property(
      fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { maxLength: 60 }),
      (prios) => {
        const pool = createVoicePool();
        for (const priority of prios) pool.admit({ priority, end: 1 }, 0);
        const kept = pool.voices.map((v) => v.priority).sort((x, y) => y - x);
        const top = [...prios].sort((x, y) => y - x).slice(0, VOICE_BUDGET);
        assert.deepEqual(kept, top);
      },
    ),
  );
});
