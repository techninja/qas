/**
 * Pointer routing (canvas-first-ui task 8.6) over stubbed picking, Camera, Slingshot
 * and long-press timer; the Traps are the real trap tool over a stubbed bridge that
 * records every Command (`sandboxFieldRouteTestKit.js`). The harness is a coarse
 * Primary_Pointer with the tweezer active, so a long press aims; the Slingshot Tool,
 * the secondary button, and the fine-pointer rules are in sandboxFieldRouteEntry.test.js.
 * **Validates: Requirements 5.1, 5.2, 5.3, 6.1, 6.5, 6.8, 8.1, 9.4, 9.5**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { emptySelection } from '#pages/sandbox/sandboxFieldSelect.js';
import {
  ATOM,
  EMPTY,
  MOL,
  at,
  cap,
  clear,
  detach,
  harness,
  k,
  route,
  trap,
} from '#pages/sandbox/sandboxFieldRouteTestKit.js';

afterEach(detach);

test('a drag that starts on an atom traps it and never moves the Camera (6.1, 6.8, 9.4)', () => {
  const { router, posted, calls, state, drag } = harness();
  drag(1, at(3), at(3, route.LONG_PRESS_SLOP_PX, 0)); // within the Long_Press_Slop yet
  assert.deepEqual([router.modeOf(1), posted], ['press', []]);
  router.move(1, at(3, 20, 0));
  assert.equal(router.modeOf(1), 'trap');
  router.move(1, at(3, 40, 10));
  router.up(1);
  assert.deepEqual(posted, [trap(0, 3, 640, 200), trap(0, 3, 680, 220), clear(0)]);
  assert.deepEqual([calls, state.sel], [[], emptySelection()]); // no Camera, and no tap
});

test('a drag on empty space is a Camera gesture and never a Trap (9.5)', () => {
  const { router, posted, calls, state, drag } = harness(MOL());
  drag(5, EMPTY, { x: 90, y: 420 });
  assert.equal(router.modeOf(5), 'camera');
  router.up(5);
  const moved = ['camera.update', 5, { x: 90, y: 420 }];
  assert.deepEqual(calls, [['camera.begin', 5, EMPTY], moved, ['camera.end', 5]]);
  assert.deepEqual([posted, state.sel], [[], MOL()]); // a pan is no tap: the Selection stays
});

test('taps select the molecule, narrow to the atom, and clear on empty space (5.1–5.3)', () => {
  const { router, posted, state, drag } = harness();
  const tap = (pid, p) => (drag(pid, p, { x: p.x + 3, y: p.y - 2 }), router.up(pid)); // jitter
  const after = (pid, p) => (tap(pid, p), state.sel);
  assert.deepEqual(after(1, at(1)), MOL());
  assert.deepEqual(after(2, at(2, 2, 2)), ATOM(2));
  assert.deepEqual(after(3, at(3)), ATOM(3));
  assert.deepEqual(after(4, EMPTY), emptySelection());
  assert.deepEqual(posted, []);
});

test('a long-press aims the Slingshot at the atom, or the Selection holding it (8.1)', () => {
  const { router, posted, calls, state, hold, tick } = harness();
  router.down(1, at(3));
  hold();
  assert.equal(router.modeOf(1), 'aim');
  router.move(1, at(3, -60, 5));
  router.up(1);
  const aimed = [
    ['aim.begin', 1, [3], at(3)],
    ['aim.move', 1, at(3, -60, 5)],
    ['aim.release', 1],
  ];
  assert.deepEqual([calls, posted, state.sel], [aimed, [], emptySelection()]); // no Trap, no tap
  // On the selected molecule it aims the whole Selection; one Slingshot aims at a time.
  state.sel = MOL();
  calls.length = 0;
  router.down(2, at(2));
  tick(); // the second finger past the Gesture_Window: the deliberate split (Req 34.5)
  router.down(3, at(3));
  hold();
  assert.deepEqual([router.modeOf(2), router.modeOf(3)], ['aim', 'press']);
  router.up(3); // held past the long-press: no tap either
  assert.deepEqual([calls, state.sel], [[['aim.begin', 2, [1, 2], at(2)]], MOL()]);
});

test('two pointers on two atoms hold two Traps with distinct trap ids (6.5)', () => {
  const { router, posted, drag, tick } = harness();
  drag('a', at(1));
  tick(); // past the Gesture_Window (Req 34.5)
  drag('b', at(3), at(3, 0, -30));
  router.move('a', at(1, 0, 30));
  router.move('a', at(1, 0, 50));
  router.up('a');
  router.move('b', at(3, 0, -50));
  assert.deepEqual(
    posted.map((m) => [m.trapId, m.id]),
    [
      [0, 3],
      [1, 1],
      [1, 1],
      [1, -1],
      [0, 3],
    ],
  );
  assert.equal(router.modeOf('b'), 'trap');
});

test('pointercancel releases the Trap, cancels the aim, ends the Camera, and never taps', () => {
  const { router, posted, calls, state, hold, timers, drag } = harness();
  // One pointer at a time: two or more down would be the Camera (Req 34.1).
  const cancelled = (pid) => (router.cancel(pid), router.up(pid)); // the up has nothing left to end
  drag(1, at(1), at(1, 30, 0)); // trap
  cancelled(1);
  router.down(2, at(3));
  hold(); // aim
  cancelled(2);
  router.down(3, EMPTY); // camera
  cancelled(3);
  router.down(4, at(2)); // press
  cancelled(4);
  assert.deepEqual(posted, [trap(0, 1, 260, 200), clear(0)]);
  assert.deepEqual(calls, [
    ['aim.begin', 2, [3], at(3)],
    ['aim.cancel', 2],
    ['camera.begin', 3, EMPTY],
    ['camera.end', 3],
  ]);
  assert.deepEqual([timers.size, state.sel], [0, emptySelection()]);
});

test('a drag on the selected molecule is a group Trap; a second finger on it splits it', () => {
  const { router, posted, drag, tick } = harness(MOL());
  drag(1, at(2), at(2, 20, 0));
  tick(); // the deliberate split: past the Gesture_Window (Req 34.5)
  drag(2, at(1), at(1, -20, 0)); // two fingers on one molecule: two single Traps (Req 6.6)
  router.up(1);
  router.up(2);
  assert.deepEqual(posted, [
    { type: 'trap', trapId: 0, ids: [1, 2], k, cap, x: 440, y: 200 },
    trap(1, 1, 160, 200),
    trap(0, 2, 440, 200),
    clear(0),
    clear(1),
  ]);
});
