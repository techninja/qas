/**
 * The Erase_Tool's target and its path in the pointer router (canvas-first-ui
 * task 30.2; Req 37.5, 37.6, 37.13; design §30). `eraseTarget`: a first tap
 * targets the atom, a second tap within the Erase_Window on the rest of its
 * molecule targets that rest, a tap after the window or on another molecule
 * one atom again. In the router (the stubbed Camera and real Trap tool of
 * `sandboxFieldRouteTestKit.js`) with the real eraser over the real
 * `removeAtom`: a tap sends one removeAtom, the molecule's second tap one per
 * remaining atom; a drag pans and a long press is no tap; two fingers are the
 * Camera and erase nothing; other Tools never erase. (The full Property 44
 * run is task 30.3.)
 * **Validates: Requirements 37.5, 37.6, 37.13**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { removeAtom } from '#sim/atomManager.js';
import { emptySelection } from '#pages/sandbox/sandboxFieldSelect.js';
import { EMPTY, MOL, at, detach, harness } from '#pages/sandbox/sandboxFieldRouteTestKit.js';
import {
  ERASE_WINDOW_MS,
  createEraser,
  eraseTap,
  eraseTarget,
  onAtomErased,
} from '#pages/sandbox/sandboxFieldErase.js';

afterEach(() => {
  detach();
  bridge.pendingRemove.clear();
  SimState.atoms = [];
});

/** A water: atom 1 is the O, 2 and 3 its H; 4 is a lone Ar. */
const MOLECULE = (/** @type {number} */ id) => (id <= 3 ? [1, 2, 3] : [id]);

test('eraseTarget: the atom, then the rest of its molecule within the window', () => {
  const first = eraseTarget(null, 2, MOLECULE, 1000);
  assert.deepEqual([first.kind, first.ids], ['atom', [2]]);
  assert.deepEqual([first.window?.at, [...(first.window?.rest ?? [])]], [1000, [1, 3]]);
  const second = eraseTarget(first.window, 3, MOLECULE, 1000 + ERASE_WINDOW_MS);
  assert.deepEqual([second.kind, second.ids, second.window], ['molecule', [1, 3], null]);
  const third = eraseTarget(second.window, 1, MOLECULE, 1100);
  assert.deepEqual([third.kind, third.ids], ['atom', [1]], 'the window closed: one atom again');
});

test('eraseTarget: one atom after the window, on another molecule, or for a lone atom', () => {
  const { window: w } = eraseTarget(null, 1, MOLECULE, 1000);
  const late = eraseTarget(w, 2, MOLECULE, 1000 + ERASE_WINDOW_MS + 1);
  assert.deepEqual([late.kind, late.ids], ['atom', [2]], 'after the Erase_Window');
  const other = eraseTarget(w, 4, MOLECULE, 1100);
  assert.deepEqual([other.kind, other.ids, other.window], ['atom', [4], null], 'a lone atom');
  const before = eraseTarget(w, 2, MOLECULE, 900);
  assert.equal(before.kind, 'atom', 'a time before the window opened');
  const empty = eraseTarget(w, -1, MOLECULE, 1100);
  assert.deepEqual([empty.kind, empty.ids, empty.window], ['none', [], w], 'empty space');
  assert.equal(ERASE_WINDOW_MS, 500);
});

/** A router under the Erase_Tool whose eraser removes through the real `removeAtom`. */
function erasing(sel = emptySelection()) {
  SimState.atoms = [1, 2, 3, 4].map((id) => ({ id, symbol: id === 1 ? 'O' : 'H', x: id, y: 0 }));
  const ref = { sel };
  const selection = { get: () => ref.h.state.sel, set: (s) => (ref.h.state.sel = s) };
  const atomOf = (id) => SimState.atoms.find((a) => a.id === id) ?? null;
  const erase = createEraser({ moleculeOf: MOLECULE, atomOf, remove: removeAtom, selection });
  ref.h = harness(sel, { tool: 'erase', erase });
  const removed = () => ref.h.posted.filter((m) => m.type === 'removeAtom').map((m) => m.id);
  return { ...ref.h, removed };
}
const tapAt = (h, id, p) => (h.router.down(id, p), h.router.up(id));

test('an Erase tap sends one removeAtom; the second tap one per remaining atom (37.5, 37.6)', () => {
  const h = erasing(MOL());
  const seen = [];
  const off = onAtomErased((e) => seen.push([e.kind, e.ids, e.atoms.map((a) => a.symbol)]));
  tapAt(h, 1, at(1));
  assert.deepEqual(h.removed(), [1], 'the tapped atom');
  assert.deepEqual(h.state.sel, emptySelection(), 'the Selection that held it is emptied');
  h.tick(ERASE_WINDOW_MS - 100);
  tapAt(h, 2, at(2));
  off();
  assert.deepEqual(h.removed(), [1, 2, 3], 'then the rest of the molecule, one Command per atom');
  assert.deepEqual(seen, [
    ['atom', [1], ['O']],
    ['molecule', [2, 3], ['H', 'H']],
  ]);
  assert.deepEqual(
    SimState.atoms.map((a) => a.id),
    [4],
  );
  assert.equal(
    h.posted.every((m) => m.type === 'removeAtom'),
    true,
    'no Trap, no other Command',
  );
});

test('after the Erase_Window the second tap erases one atom; a drag pans; a long press erases nothing', () => {
  const h = erasing();
  tapAt(h, 1, at(2));
  h.tick(ERASE_WINDOW_MS + 1);
  tapAt(h, 2, at(3));
  assert.deepEqual(h.removed(), [2, 3]);
  h.drag(3, at(1), at(1, 0, 40));
  assert.equal(h.router.modeOf(3), 'camera', 'a drag from an atom pans, as under Explore');
  h.router.up(3);
  h.router.down(4, at(1));
  h.hold();
  h.router.up(4);
  tapAt(h, 5, EMPTY);
  assert.deepEqual(h.removed(), [2, 3], 'nothing more erased');
});

test('a two-finger pinch with the Erase_Tool moves the Camera and sends no removeAtom (37.13)', () => {
  const h = erasing(MOL());
  h.drag(1, at(1));
  h.tick(40); // inside the Gesture_Window
  h.drag(2, at(2), { x: 260, y: 140 });
  assert.deepEqual([h.router.modeOf(1), h.router.modeOf(2)], ['camera', 'camera']);
  h.router.up(2);
  h.router.up(1);
  h.drag(3, at(3));
  h.tick(); // past the window: still the Camera, and still no tap
  h.drag(4, at(1), { x: 140, y: 160 });
  h.router.up(3);
  h.router.up(4);
  const names = h.calls.map(([n]) => n);
  assert.deepEqual(h.removed(), [], 'no removeAtom');
  assert.equal(names.filter((n) => n === 'camera.begin').length, 4);
  assert.ok(names.includes('camera.update'), 'the Camera moved');
  assert.deepEqual(h.state.sel, MOL(), 'nor any Selection change');
});

test('no other Tool erases: a tap on an atom selects it there', () => {
  for (const tool of ['explore', 'place', 'tweezer', 'hand', 'slingshot']) {
    const erased = [];
    const h = harness(emptySelection(), { tool, erase: (id) => erased.push(id) });
    tapAt(h, 1, at(1));
    assert.deepEqual([erased, h.state.sel], [[], MOL()], tool);
  }
  const g = /** @type {any} */ ({ atomId: 1, t0: 0 });
  assert.equal(eraseTap(undefined, 'erase', g), false, 'no eraser');
});
