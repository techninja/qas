/**
 * The Explore_Tool in the pointer router (canvas-first-ui task 29.1; Req 9.4,
 * 37.13, 38.12, 38.13; design §31) over the stubbed Camera and Slingshot and
 * the real Trap tool of `sandboxFieldRouteTestKit.js`: a tap on an atom
 * selects it by the Selection model and a tap on empty space empties the
 * Selection; a one-pointer drag that starts on an atom pans the Camera; a
 * long press is no tap and never aims; two fingers are the Camera, whatever
 * they land on and however late the second comes; the secondary button
 * still aims the Slingshot. No gesture sends a Command.
 * **Validates: Requirements 37.13, 38.12, 38.13**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { emptySelection } from '#pages/sandbox/sandboxFieldSelect.js';
import {
  ATOM,
  EMPTY,
  MOL,
  at,
  detach,
  harness,
  route,
} from '#pages/sandbox/sandboxFieldRouteTestKit.js';

afterEach(detach);
const explore = (sel) => harness(sel, { tool: 'explore' });
const names = (calls) => calls.map(([n, pid]) => [n, pid]);

test('a tap on an atom selects it by the Selection model, with no Command (38.12)', () => {
  const { router, traps, posted, calls, state } = explore();
  assert.equal(traps.tool().id, 'explore');
  assert.equal(router.down(1, at(1)), 'camera', 'the Camera holds the press');
  router.up(1);
  assert.deepEqual(state.sel, MOL(), 'the molecule, the tapped atom marked (5.1)');
  router.down(2, at(2));
  router.up(2);
  assert.deepEqual(state.sel, ATOM(2), 'a tap inside the selected molecule narrows (5.2)');
  router.down(3, at(3));
  router.up(3);
  assert.deepEqual(state.sel, ATOM(3), 'a lone atom');
  router.down(4, EMPTY);
  router.up(4);
  assert.deepEqual(state.sel, emptySelection(), 'empty space empties it (5.3)');
  assert.deepEqual(posted, [], 'no Command');
  assert.deepEqual(
    names(calls),
    [1, 2, 3, 4].flatMap((p) => [
      ['camera.begin', p],
      ['camera.end', p],
    ]),
  );
});

test('a one-pointer drag that starts on an atom pans the Camera, with no Command (38.13)', () => {
  const { router, posted, calls, state, drag } = explore(MOL());
  drag(1, at(1), at(1, 4, 0), at(1, 30, 0), at(1, 60, 10));
  assert.equal(router.modeOf(1), 'camera');
  router.up(1);
  drag(2, at(3), at(3, 0, 40)); // a lone atom
  router.up(2);
  assert.deepEqual(posted, [], 'no trap, no impulse');
  assert.deepEqual(state.sel, MOL(), 'a drag is no tap: the Selection stays');
  assert.deepEqual(calls[0], ['camera.begin', 1, at(1)], 'the pan starts at the press');
  assert.deepEqual(names(calls), [
    ['camera.begin', 1],
    ['camera.update', 1],
    ['camera.update', 1],
    ['camera.update', 1],
    ['camera.end', 1],
    ['camera.begin', 2],
    ['camera.update', 2],
    ['camera.end', 2],
  ]);
});

test('a long press on an atom is no tap and never aims, even on a coarse pointer', () => {
  const { router, posted, calls, state, hold } = explore(MOL());
  router.down(1, at(3));
  hold();
  router.up(1);
  assert.deepEqual([posted, state.sel], [[], MOL()]);
  assert.ok(!calls.some(([n]) => n.startsWith('aim.')), 'no Slingshot');
});

test('two fingers are the Camera under the Explore_Tool, early or late, on atoms or not (37.13)', () => {
  const { router, posted, calls, state, drag, tick } = explore(MOL());
  drag(1, at(1));
  tick(50);
  drag(2, at(3), at(3, 30, 0));
  assert.deepEqual([router.modeOf(1), router.modeOf(2)], ['camera', 'camera']);
  router.up(1);
  router.up(2);
  // Past the Gesture_Window a second finger on an atom is no split: Explore holds no atom.
  drag(3, at(2), at(2, 20, 0));
  tick();
  drag(4, at(3), at(3, 0, 20));
  assert.deepEqual([router.modeOf(3), router.modeOf(4)], ['camera', 'camera']);
  router.up(3);
  router.up(4);
  assert.deepEqual([posted, state.sel], [[], MOL()], 'no Command and no tap');
  assert.equal(calls.filter(([n]) => n === 'camera.begin').length, 4);
});

test('the secondary button still aims the Slingshot under the Explore_Tool (Req 8.8)', () => {
  const { router, calls } = explore();
  router.down(1, at(3), route.SECONDARY_BUTTON);
  router.move(1, at(3, -30, 0));
  assert.equal(router.modeOf(1), 'aim');
  assert.deepEqual(calls[0].slice(0, 2), ['aim.begin', 1]);
  router.up(1);
  assert.deepEqual(calls.at(-1), ['aim.release', 1]);
});
