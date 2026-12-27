/**
 * Slingshot entry and the device rules of the pointer router (canvas-first-ui
 * task 19.5): a drag aims at once under the Slingshot Tool and traps under the
 * Force_Hand; the secondary button aims under any Tool; on a coarse
 * Primary_Pointer a long press within the Long_Press_Slop aims and a press past
 * it traps and is never promoted; on a fine one a press held past the
 * long-press time and then dragged is a Trap, not an aim (the task 19.3
 * accident); under the Slingshot a second finger is the Camera (Req 34.1).
 * Harness: `sandboxFieldRouteTestKit.js`.
 * **Validates: Requirements 8.1, 8.7, 8.8, 8.9, 28.3, 28.4, 28.5, 28.7, 34.1**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from '#sim/trapTool.js';
import { MIN_WINDOW_MS, dampingFor } from '#sim/trapToolHand.js';
import { emptySelection } from '#pages/sandbox/sandboxFieldSelect.js';
import {
  ATOM,
  EMPTY,
  MOL,
  at,
  clear,
  detach,
  harness,
  route,
  trap,
} from '#pages/sandbox/sandboxFieldRouteTestKit.js';

const FINE = { longPressAim: false };
const SLING = { ...FINE, tool: 'slingshot' };
afterEach(detach);

test('Slingshot active: a drag on an atom aims at once from the press, release fires, no Trap (8.7, 28.3)', () => {
  const { router, posted, calls, state, drag } = harness(emptySelection(), SLING);
  drag(1, at(3), at(3, route.DRAG_THRESHOLD_PX, 0)); // not past the drag threshold yet
  assert.deepEqual([router.modeOf(1), calls], ['press', []]);
  router.move(1, at(3, -20, 0));
  router.move(1, at(3, -60, 5));
  router.up(1);
  assert.deepEqual(calls, [
    ['aim.begin', 1, [3], at(3)],
    ['aim.move', 1, at(3, -20, 0)],
    ['aim.move', 1, at(3, -60, 5)],
    ['aim.release', 1],
  ]);
  assert.deepEqual([posted, state.sel], [[], emptySelection()]);
  // On the selected molecule it aims the whole Selection; a tap still selects.
  state.sel = MOL();
  calls.length = 0;
  drag(2, at(2), at(2, 0, 30));
  assert.deepEqual(calls[0], ['aim.begin', 2, [1, 2], at(2)]);
  router.up(2);
  drag(3, at(3), at(3, 2, 2));
  router.up(3);
  assert.deepEqual(state.sel, ATOM(3));
});

test('Force_Hand active: a drag on an atom traps it with the Force_Hand spring and damping (28.4, 27.2)', () => {
  const { router, posted, drag } = harness(emptySelection(), { tool: 'hand' });
  drag(1, at(3), at(3, 20, 0), at(3, 40, 0));
  router.up(1);
  const H = TOOLS.hand;
  const c = dampingFor(H.k, H.zeta, 1.008);
  // The move: 40 pm (toWorld doubles px) over the shortest window, wall → sim time at 1×.
  const vx = 40 / (MIN_WINDOW_MS / 1000) / 90;
  assert.equal(posted.length, 3);
  assert.deepEqual(posted[0], { ...trap(0, 3, 640, 200, H), c, vx: 0, vy: 0 });
  assert.deepEqual({ ...posted[1], vx: 0 }, { ...trap(0, 3, 680, 200, H), c, vx: 0, vy: 0 });
  assert.ok(Math.abs(posted[1].vx - vx) < 1e-9, `vx ${posted[1].vx}`);
  assert.deepEqual(posted[2], clear(0));
});

test('the secondary button aims under a grab Tool; on empty space it is still the Camera (8.8)', () => {
  const { router, posted, calls, drag } = harness(emptySelection(), FINE);
  router.down(1, at(3), route.SECONDARY_BUTTON);
  router.move(1, at(3, 30, 0));
  router.up(1);
  assert.deepEqual(calls, [
    ['aim.begin', 1, [3], at(3)],
    ['aim.move', 1, at(3, 30, 0)],
    ['aim.release', 1],
  ]);
  calls.length = 0;
  router.down(2, EMPTY, route.SECONDARY_BUTTON);
  assert.deepEqual([router.modeOf(2), calls[0]], ['camera', ['camera.begin', 2, EMPTY]]);
  router.up(2); // a mouse is one pointer
  drag(3, at(1), at(1, 20, 0)); // the primary button still traps
  assert.deepEqual(
    posted.map((m) => m.id),
    [1],
  );
});

test('coarse pointer: a long press within the slop aims; a press past it traps and is never promoted (8.9, 28.5)', () => {
  const { router, posted, calls, hold, timers, drag } = harness();
  const slop = route.LONG_PRESS_SLOP_PX;
  assert.ok(slop >= route.DRAG_THRESHOLD_PX, 'the slop is at least the drag threshold');
  drag(1, at(3), at(3, slop - 2, 0)); // past the 8 px drag threshold, within the slop
  assert.deepEqual([router.modeOf(1), posted], ['press', []]);
  hold();
  assert.deepEqual([router.modeOf(1), calls], ['aim', [['aim.begin', 1, [3], at(3, slop - 2, 0)]]]);
  router.up(1);
  drag(2, at(1), at(1, slop + 1, 0)); // past the slop before the long-press time
  assert.equal(router.modeOf(2), 'trap');
  assert.equal(timers.size, 0, 'the resolved press has no long press left');
  hold();
  router.move(2, at(1, slop + 40, 0)); // held past the long-press time, still a Trap
  assert.deepEqual([router.modeOf(2), calls.length, posted.length], ['trap', 2, 2]);
});

test('fine pointer: a press held past the long-press time, then dragged, is a Trap, not an aim (19.3 accident)', () => {
  const { router, posted, calls, state, hold, timers, drag } = harness(emptySelection(), FINE);
  router.down(1, at(3));
  assert.equal(timers.size, 0, 'no long press under a grab Tool on a fine pointer');
  hold();
  router.move(1, at(3, route.DRAG_THRESHOLD_PX + 1, 0));
  router.move(1, at(3, 150, 0));
  router.up(1);
  assert.deepEqual(posted, [trap(0, 3, 618, 200), trap(0, 3, 900, 200), clear(0)]);
  assert.deepEqual(calls, [], 'no Slingshot aim');
  drag(2, at(1)); // a slow click is still a tap
  hold();
  router.up(2);
  assert.deepEqual(state.sel, MOL());
});

test('Slingshot active: a second finger cancels the aim with no fire and is the Camera, no tap (34.1)', () => {
  const { router, posted, calls, state, drag, tick } = harness(emptySelection(), SLING);
  drag(1, at(3), at(3, 20, 0));
  tick(); // even past the Gesture_Window: an aim holds no atom to split
  drag(2, at(1), at(1, 20, 0), at(1, 40, 0));
  assert.deepEqual([router.modeOf(1), router.modeOf(2)], ['camera', 'camera']);
  router.up(2);
  router.up(1);
  assert.deepEqual([posted, state.sel], [[], emptySelection()]);
  const names = calls.map((c) => c[0]).slice(0, 4);
  assert.deepEqual(names, ['aim.begin', 'aim.move', 'aim.cancel', 'camera.begin']);
  assert.deepEqual(calls[3], ['camera.begin', 1, at(3, 20, 0)], 'joins where it is');
});
