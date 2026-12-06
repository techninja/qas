/**
 * The note and collision Voice_Budgets are disjoint (task 26.4): 8 note
 * voices and 4 click voices sound at once, a click steals only a click and a
 * note only a note, so a flood of clicks never steals a note's voice nor a
 * flood of notes a click's; a number given as the budget is the note budget.
 *
 * **Validates: Requirements 33.20**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLISION_BUDGET,
  VOICE_BUDGET,
  VOICE_BUDGETS,
  budgetsOf,
  createVoicePool,
} from './audioVoices.js';

test('the note and click budgets are disjoint: 8 notes and 4 clicks at once, no cross-stealing', () => {
  assert.deepEqual(VOICE_BUDGETS, { events: VOICE_BUDGET, collisions: COLLISION_BUDGET });
  assert.deepEqual([VOICE_BUDGET, COLLISION_BUDGET], [8, 4]);
  const pool = createVoicePool();
  assert.deepEqual([pool.budget, pool.budgets], [8, VOICE_BUDGETS]);
  for (let i = 0; i < 8; i++) assert.ok(pool.admit({ priority: 0.1, end: 9 }, 0));
  for (let i = 0; i < 4; i++)
    assert.ok(pool.admit({ priority: 0.1, end: 9, bus: 'collisions' }, 0));
  assert.deepEqual([pool.count('events'), pool.count('collisions')], [8, 4]);
  const notes = pool.voices.filter((v) => v.bus === 'events');
  for (let i = 0; i < 40; i++) {
    const got = pool.admit({ priority: 0.2 + i / 100, end: 9, bus: 'collisions' }, 0);
    assert.equal(got?.stolen?.bus, 'collisions', 'a louder click steals only a click');
  }
  assert.deepEqual(
    pool.voices.filter((v) => v.bus === 'events'),
    notes,
    'a flood of clicks never steals a note',
  );
  const clicks = pool.voices.filter((v) => v.bus === 'collisions');
  for (let i = 0; i < 40; i++) {
    const got = pool.admit({ priority: 0.2 + i / 100, end: 9 }, 0);
    assert.equal(got?.stolen?.bus, 'events', 'a louder note steals only a note');
  }
  assert.deepEqual(
    pool.voices.filter((v) => v.bus === 'collisions'),
    clicks,
    'nor notes a click',
  );
  assert.deepEqual([pool.count('events'), pool.count('collisions')], [8, 4]);
});

test('budgetsOf: a number is the note budget, a record sets each submix, bad entries default', () => {
  assert.deepEqual(budgetsOf(), VOICE_BUDGETS);
  assert.deepEqual(budgetsOf(3), { events: 3, collisions: COLLISION_BUDGET });
  assert.deepEqual(budgetsOf({ collisions: 2.7 }), { events: VOICE_BUDGET, collisions: 2 });
  assert.deepEqual(budgetsOf({ events: -1, collisions: NaN }), VOICE_BUDGETS);
  assert.deepEqual(budgetsOf({ events: Infinity, collisions: 0 }), { events: Infinity, collisions: 0 }); // prettier-ignore
  const pool = createVoicePool({ events: 1, collisions: 1 });
  assert.ok(pool.admit({ priority: 0.5, end: 9 }, 0) && pool.admit({ priority: 0.5, end: 9, bus: 'collisions' }, 0)); // prettier-ignore
  assert.equal(
    pool.admit({ priority: 0.4, end: 9, bus: 'collisions' }, 0),
    null,
    'its own slot is full',
  );
});
