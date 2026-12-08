/**
 * Touch gesture arbitration, the pure rules (canvas-first-ui task 28.1; Req
 * 34; design §27): the Pointer_Count and the Gesture_Window decide 'tool',
 * 'pan', or 'camera', and nothing else does. Property 39 over random
 * pointer-down sequences is task 28.5.
 * **Validates: Requirements 34.1, 34.2, 34.3, 34.4, 34.5, 34.6, 34.8, 34.9**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GESTURE_WINDOW_MS as W,
  classifyGesture,
  withinWindow,
} from '#pages/sandbox/sandboxFieldArbiter.js';

const T0 = 5000;
/** A pointer-down `dt` ms after the first, with `n` pointers down. */
const down = (n, dt, firstHeldAtom, onAtom) =>
  classifyGesture({ pointerCount: n, firstDownAt: T0, firstHeldAtom, onAtom, now: T0 + dt });

test('the Gesture_Window is 200 ms, inside the 150–250 ms band (34.9)', () => {
  assert.equal(W, 200);
  assert.ok(W >= 150 && W <= 250);
  const dts = [0, 120, W, W + 1, -5];
  assert.deepEqual(
    dts.map((dt) => withinWindow(T0, T0 + dt)),
    [true, true, true, false, true],
  );
  assert.equal(withinWindow(undefined, T0), true, 'an unknown first down never opens the split');
});

test('a lone pointer runs the Tool on an atom and pans on empty space (34.2, 34.3)', () => {
  assert.equal(
    classifyGesture({ pointerCount: 1, firstDownAt: T0, firstHeldAtom: true, now: T0 }),
    'tool',
  );
  assert.equal(
    classifyGesture({ pointerCount: 1, firstDownAt: T0, firstHeldAtom: false, now: T0 }),
    'pan',
  );
  assert.deepEqual([down(1, 0, false, true), down(1, 0, true, false)], ['tool', 'pan']);
});

test('a second pointer within the window is the Camera, whatever lies under the pointers (34.1, 34.4, 34.6)', () => {
  for (const dt of [0, 40, W]) {
    for (const held of [true, false]) {
      for (const onAtom of [true, false])
        assert.equal(down(2, dt, held, onAtom), 'camera', `${dt} ms`);
    }
  }
});

test('past the window only an atom held by the first and an atom under the second keep the Tool (34.5, 34.6)', () => {
  for (const dt of [W + 1, 400, 60_000]) {
    assert.equal(down(2, dt, true, true), 'tool', `${dt} ms: the deliberate split`);
    assert.equal(down(2, dt, true, false), 'camera', 'the second on empty space');
    assert.equal(down(2, dt, false, true), 'camera', 'the first holds no atom');
    assert.equal(down(2, dt, false, false), 'camera');
  }
});

test('three or more pointers are always the Camera (34.1)', () => {
  for (const n of [3, 4, 10]) {
    for (const dt of [0, W + 1, 9000])
      assert.equal(down(n, dt, true, true), 'camera', `${n} pointers`);
  }
});

test('the rules read the count, the times and the atoms only, never the pointer type (34.8)', () => {
  const base = {
    pointerCount: 2,
    firstDownAt: T0,
    firstHeldAtom: true,
    onAtom: true,
    now: T0 + W + 1,
  };
  const kinds = ['mouse', 'pen', 'touch'].map((pointerType) =>
    classifyGesture({ ...base, pointerType }),
  );
  assert.deepEqual(kinds, ['tool', 'tool', 'tool']);
  const url = new URL('./sandboxFieldArbiter.js', import.meta.url);
  const code = readFileSync(url, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(code, /pointerType|tool\(\)|SimState|import\(/);
});
