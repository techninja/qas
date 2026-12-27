/**
 * Property 2: Edited marker tracks edits and loads.
 *
 * For any sequence of load, reset, clear and edit events, the Edited_Marker
 * is set exactly when at least one edit followed the most recent load/clear.
 *
 * Feature: guided-labs, Property 2: Edited marker tracks edits and loads
 * @module sim/experimentState.test
 */

import { describe, it, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

// ── Minimal document stub so the module can run in Node ──────────────────────
if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    _listeners: {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
  };
}

const {
  currentEntry,
  noteLoadStart,
  noteLoadDone,
  noteEdit,
  noteClear,
  noteVerdict,
  noteLab,
} = await import('#sim/experimentState.js');

// ── Helpers ───────────────────────────────────────────────────────────────────

const LOAD = 'load';
const EDIT = 'edit';
const CLEAR = 'clear';

/** Apply a sequence of events and return the final edited flag. */
function applyEvents(events) {
  for (const ev of events) {
    if (ev === LOAD) {
      noteLoadStart({ id: 'test', title: 'Test', kind: 'scene' });
      noteLoadDone(1);
    } else if (ev === EDIT) {
      noteEdit();
    } else {
      noteClear();
    }
  }
  return currentEntry().edited;
}

/** Reference: edited iff at least one EDIT follows the last LOAD or CLEAR. */
function referenceEdited(events) {
  let edited = false;
  for (const ev of events) {
    if (ev === LOAD || ev === CLEAR) edited = false;
    else if (ev === EDIT) edited = true;
  }
  return edited;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('experimentState — Property 2: Edited marker tracks edits and loads', () => {
  it('edited is false after a fresh load', () => {
    noteLoadStart({ id: 'x', title: 'X', kind: 'scene' });
    noteLoadDone(2);
    assert.equal(currentEntry().edited, false);
  });

  it('edited is true after a Place following a load', () => {
    noteLoadStart({ id: 'x', title: 'X', kind: 'scene' });
    noteLoadDone(3);
    noteEdit();
    assert.equal(currentEntry().edited, true);
  });

  it('edited resets after a second load', () => {
    noteLoadStart({ id: 'x', title: 'X', kind: 'scene' });
    noteLoadDone(4);
    noteEdit();
    noteLoadStart({ id: 'y', title: 'Y', kind: 'scene' });
    noteLoadDone(5);
    assert.equal(currentEntry().edited, false);
  });

  it('edited resets after clear', () => {
    noteLoadStart({ id: 'x', title: 'X', kind: 'scene' });
    noteLoadDone(6);
    noteEdit();
    noteClear();
    assert.equal(currentEntry().edited, false);
  });

  it('property: edited matches reference over 100 random event sequences', () => {
    const eventArb = fc.array(fc.constantFrom(LOAD, EDIT, CLEAR), { minLength: 1, maxLength: 20 });
    fc.assert(
      fc.property(eventArb, (events) => {
        // Reset to a known state before each run
        noteClear();
        const actual = applyEvents(events);
        const expected = referenceEdited(events);
        return actual === expected;
      }),
      { numRuns: 100 },
    );
  });
});
