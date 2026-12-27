/**
 * The Place_Tool in the pointer router and the placer (canvas-first-ui task
 * 30.1; Req 37.3, 37.13; design §30), over the stubbed Camera and the real
 * Trap tool of `sandboxFieldRouteTestKit.js`: an empty-space tap places once
 * at the down point and leaves the Selection; a tap on an atom selects it by
 * the Selection model and places nothing (the decision recorded in design
 * §30); a drag pans wherever it starts; a long press is no tap; two fingers
 * are the Camera and place nothing, early or late; other Tools never place.
 * The placer puts the armed element on the slab point with the armed
 * charge and tells the `onAtomPlaced` listeners.
 * **Validates: Requirements 37.3, 37.13**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { emptySelection } from '#pages/sandbox/sandboxFieldSelect.js';
import { EMPTY, MOL, at, detach, harness } from '#pages/sandbox/sandboxFieldRouteTestKit.js';
import { createPlacer, onAtomPlaced, placeTap } from '#pages/sandbox/sandboxFieldPlace.js';

afterEach(detach);
/** A router under the Place_Tool whose placer records each point. */
function placing(sel) {
  const placed = [];
  const h = harness(sel, { tool: 'place', place: (p) => placed.push(p) });
  return { ...h, placed };
}
const names = (calls) => calls.map(([n]) => n);

test('an empty-space tap places once at the down point and sends nothing else (37.3)', () => {
  const { router, traps, posted, placed, state, calls } = placing(MOL());
  assert.equal(traps.tool().id, 'place');
  assert.equal(router.down(1, EMPTY), 'camera');
  router.move(1, { x: EMPTY.x + 3, y: EMPTY.y + 2 }); // inside the 8 px tap slop
  router.up(1);
  assert.deepEqual(placed, [EMPTY], 'placed at the down point');
  assert.deepEqual(state.sel, MOL(), 'the Selection is not emptied');
  assert.deepEqual(posted, [], 'the router itself sends no Command');
  assert.deepEqual(names(calls), ['camera.begin', 'camera.update', 'camera.end']);
});

test('a tap on an atom selects it and places nothing; a drag pans and places nothing', () => {
  const { router, posted, placed, state, drag } = placing();
  router.down(1, at(1));
  router.up(1);
  assert.deepEqual([placed, state.sel], [[], MOL()], 'the molecule, by the Selection model');
  router.down(2, at(3));
  router.up(2);
  assert.deepEqual(state.sel.atomId, 3, 'a lone atom');
  drag(3, EMPTY, { x: EMPTY.x + 40, y: EMPTY.y });
  router.up(3);
  drag(4, at(1), at(1, 0, 40));
  assert.equal(router.modeOf(4), 'camera', 'a drag from an atom pans, as under Explore');
  router.up(4);
  assert.deepEqual([placed, posted], [[], []], 'no placement, no trap');
});

test('a long press on empty space is no tap and places nothing', () => {
  const { router, placed, hold } = placing();
  router.down(1, EMPTY);
  hold();
  router.up(1);
  assert.deepEqual(placed, []);
});

test('two fingers are the Camera under the Place_Tool and place nothing (37.13)', () => {
  const { router, placed, posted, calls, drag, tick } = placing(emptySelection());
  drag(1, EMPTY);
  tick(40); // inside the Gesture_Window
  drag(2, { x: 300, y: 420 }, { x: 330, y: 440 });
  assert.deepEqual([router.modeOf(1), router.modeOf(2)], ['camera', 'camera']);
  router.up(2);
  router.up(1);
  drag(3, EMPTY);
  tick(); // past the window: still the Camera, and still no tap
  drag(4, at(3));
  router.up(3);
  router.up(4);
  assert.deepEqual([placed, posted], [[], []]);
  assert.equal(names(calls).filter((n) => n === 'camera.begin').length, 4);
});

test('no other Tool places: an empty-space tap empties the Selection there', () => {
  for (const tool of ['explore', 'tweezer', 'hand', 'slingshot']) {
    const placed = [];
    const { router, state } = harness(MOL(), { tool, place: (p) => placed.push(p) });
    router.down(1, EMPTY);
    router.up(1);
    assert.deepEqual([placed, state.sel], [[], emptySelection()], tool);
  }
  const g = { atomId: -1, p0: EMPTY };
  assert.equal(placeTap(undefined, 'place', /** @type {any} */ (g)), false, 'no placer');
});

test('the placer spawns the armed element and charge at the slab point and tells listeners', () => {
  const spawned = [];
  const seen = [];
  const off = onAtomPlaced((p) => seen.push(p));
  const bad = onAtomPlaced(() => {
    throw new Error('a listener failure does not stop the placement');
  });
  const place = createPlacer({
    toSlab: (p) => ({ x: 2 * p.x, y: 2 * p.y, z: 150 }),
    armed: () => ({ symbol: 'O', charge: -1 }),
    spawn: (symbol, where, charge) => (spawned.push([symbol, where, charge]), { id: 7 }),
  });
  const warn = console.warn;
  console.warn = () => {};
  const atom = place({ x: 10, y: 20 });
  console.warn = warn;
  bad();
  off();
  place({ x: 1, y: 1 });
  assert.deepEqual(atom, { id: 7 });
  assert.deepEqual(spawned[0], ['O', { x: 20, y: 40, z: 150 }, -1]);
  assert.deepEqual(seen, [{ atom: { id: 7 }, symbol: 'O', charge: -1, at: spawned[0][1] }]);
  const none = createPlacer({
    toSlab: () => ({ x: 0, y: 0, z: 0 }),
    armed: () => ({ symbol: '', charge: 0 }),
    spawn: () => assert.fail('nothing armed: nothing spawns'),
  });
  assert.equal(none({ x: 0, y: 0 }), null);
});
