/**
 * Touch gesture arbitration in the pointer router (canvas-first-ui task 28.1;
 * Req 34; design §27) over the stubbed Camera and Slingshot and the real Trap
 * tool of `sandboxFieldRouteTestKit.js`, whose clock the tests advance: a
 * second finger within the Gesture_Window is the Camera and clears the first
 * finger's Trap with no Impulse; past it, a second finger on an atom keeps
 * two Traps (the deliberate split) and anywhere else is the Camera; three
 * fingers are the Camera; a Camera gesture sends no Command and is no tap.
 * **Validates: Requirements 34.1, 34.2, 34.3, 34.4, 34.5, 34.6, 34.7**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { emptySelection } from '#pages/sandbox/sandboxFieldSelect.js';
import {
  EMPTY,
  MOL,
  at,
  clear,
  detach,
  harness,
  trap,
} from '#pages/sandbox/sandboxFieldRouteTestKit.js';

afterEach(detach);
const modes = (router, ...pids) => pids.map((pid) => router.modeOf(pid));
const camera = (calls) => calls.filter(([name]) => name.startsWith('camera.'));

test('a second finger within the window over atoms is the Camera: the first Trap cleared, no impulse (34.1, 34.4)', () => {
  const { router, posted, calls, state, drag, tick } = harness(MOL());
  drag(1, at(3), at(3, 20, 0)); // a quick grab past the slop: a Trap
  tick(50);
  router.down(2, at(1)); // 50 ms later, on another atom
  assert.deepEqual(modes(router, 1, 2), ['camera', 'camera']);
  assert.deepEqual(posted, [trap(0, 3, 640, 200), clear(0)], 'the clearing trap Command only');
  // The first finger joins the Camera where it is now, so the pinch starts there (no jump).
  assert.deepEqual(calls, [
    ['camera.begin', 1, at(3, 20, 0)],
    ['camera.begin', 2, at(1)],
  ]);
  router.move(1, at(3, 40, 0));
  router.move(2, at(1, -30, 0));
  router.up(2);
  router.move(1, at(3, 60, 0)); // the finger left carries on as a pan
  router.up(1);
  assert.equal(posted.length, 2, 'the Camera gesture sends no Command');
  assert.deepEqual(
    camera(calls)
      .map(([n, pid]) => [n, pid])
      .slice(2),
    [
      ['camera.update', 1],
      ['camera.update', 2],
      ['camera.end', 2],
      ['camera.update', 1],
      ['camera.end', 1],
    ],
  );
  assert.deepEqual(state.sel, MOL(), 'no tap: the Selection stays');
  // A still press that a quick second finger joins sends nothing at all.
  drag(3, at(1));
  tick(120);
  drag(4, at(2), at(2, 30, 0));
  router.up(3);
  router.up(4);
  assert.deepEqual([posted.length, state.sel], [2, MOL()]);
  // With every finger up, a lone finger on an atom runs the Tool again (34.2).
  drag(5, at(3), at(3, 20, 0));
  assert.deepEqual([router.modeOf(5), posted.at(-1)], ['trap', trap(0, 3, 640, 200)]);
});

test('past the window a second finger on an atom keeps two Traps; on empty space it is the Camera (34.5, 34.1)', () => {
  const { router, posted, calls, drag, tick } = harness();
  drag(1, at(1), at(1, 20, 0));
  tick();
  drag(2, at(3), at(3, 20, 0)); // the deliberate split: two fingers pull apart
  assert.deepEqual(modes(router, 1, 2), ['trap', 'trap']);
  assert.deepEqual(
    posted.map((m) => [m.trapId, m.id]),
    [
      [0, 1],
      [1, 3],
    ],
  );
  router.up(2);
  tick();
  router.down(3, EMPTY); // the first finger still holds its atom, the second lands on empty space
  assert.deepEqual(modes(router, 1, 3), ['camera', 'camera']);
  assert.deepEqual(posted.slice(-2), [clear(1), clear(0)]);
  assert.deepEqual(calls, [
    ['camera.begin', 1, at(1, 20, 0)],
    ['camera.begin', 3, EMPTY],
  ]);
});

test('a first finger on empty space and a second on an atom is the Camera, never a Trap (34.6)', () => {
  const { router, posted, calls, state, drag, tick } = harness(MOL());
  drag(1, EMPTY, { x: 60, y: 400 });
  tick(1000);
  drag(2, at(3), at(3, 40, 0));
  router.up(1);
  router.up(2);
  assert.deepEqual([posted, state.sel], [[], MOL()]);
  assert.deepEqual(
    calls.map(([n, pid]) => [n, pid]),
    [
      ['camera.begin', 1],
      ['camera.update', 1],
      ['camera.begin', 2],
      ['camera.update', 2],
      ['camera.end', 1],
      ['camera.end', 2],
    ],
  );
});

test('a third finger is the Camera: the split Traps are cleared and every finger joins (34.1)', () => {
  const { router, posted, calls, state, drag, tick } = harness();
  drag(1, at(1), at(1, 20, 0));
  tick();
  drag(2, at(3), at(3, 0, 20));
  tick(5000);
  router.down(5, at(2));
  assert.deepEqual(modes(router, 1, 2, 5), ['camera', 'camera', 'camera']);
  assert.deepEqual(posted.slice(-2), [clear(0), clear(1)]);
  assert.deepEqual(calls, [
    ['camera.begin', 1, at(1, 20, 0)],
    ['camera.begin', 2, at(3, 0, 20)],
    ['camera.begin', 5, at(2)],
  ]);
  const sent = posted.length;
  for (const pid of [1, 2, 5]) router.move(pid, at(2, 0, 50));
  for (const pid of [1, 2, 5]) router.up(pid);
  assert.deepEqual([posted.length, state.sel], [sent, emptySelection()]);
});
