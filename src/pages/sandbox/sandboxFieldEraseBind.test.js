/**
 * Erasing and Edit_Undo through the real sim-canvas binding and the page's
 * Edit_Undo (task 30.2; Req 37.5, 37.6, 37.9, 37.13; design §30), to a
 * simClient whose port records every Command. With the Erase_Tool active, a
 * tap on a drawn atom sends one removeAtom and leaves a warning-red ring; a
 * second tap on its molecule within the Erase_Window sends one removeAtom per
 * remaining atom (the molecule from the drawn bond graph); Undo then re-adds
 * the whole molecule through addAtom where it was, with its velocities, and
 * the toolbar's Undo is enabled exactly while there is something to undo; the
 * undo of a Place_Tool add removes it; a two-finger pinch zooms the Camera and
 * sends no removeAtom.
 * **Validates: Requirements 37.5, 37.6, 37.9, 37.13**
 */
import { test, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView, lastView } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { bindPointerEvents, pointerTrapTool } from '#pages/sandbox/sandboxFieldPointer.js';
import { chooseElement } from '#pages/sandbox/sandboxPalette.js';
import { bindEdit, syncUndo, undoLastEdit } from '#pages/sandbox/sandboxEdit.js';

globalThis.matchMedia = /** @type {any} */ (
  (q) => ({ matches: q === '(pointer: fine)', media: q })
);

class FakeCanvas extends EventTarget {
  width = 800;
  height = 500;
  style = {};
  getBoundingClientRect = () => ({ left: 0, top: 0, width: this.width, height: this.height });
  setPointerCapture() {}
  hasPointerCapture = () => false;
  releasePointerCapture() {}
}
const fire = (el, type, pointerId, p, t) => {
  const e = Object.assign(new Event(type, { cancelable: true }), {
    ...{ pointerId, clientX: p.x, clientY: p.y, button: 0 },
  });
  Object.defineProperty(e, 'timeStamp', { value: t });
  el.dispatchEvent(e);
};
const tap = (pid, p, t) => (
  fire(canvas, 'pointerdown', pid, p, t),
  fire(canvas, 'pointerup', pid, p, t + 60)
);
/** A water (O 1, H 2, H 3, bonded 1–2 and 1–3) and a lone Ar (4), each with a velocity. */
const SCENE = [
  { id: 1, symbol: 'O', mass: 15.999, charge: 0, x: 700, y: 600, z: 0, vx: 0.1, vy: 0, vz: 0 },
  { id: 2, symbol: 'H', mass: 1.008, charge: 0, x: 900, y: 600, z: 0, vx: 0, vy: -0.2, vz: 0 },
  { id: 3, symbol: 'H', mass: 1.008, charge: 0, x: 700, y: 800, z: 0, vx: 0.3, vy: 0.1, vz: 0 },
  { id: 4, symbol: 'Ar', mass: 39.95, charge: 0, x: 1300, y: 600, z: 0, vx: 0, vy: 0, vz: 0 },
];
/** @type {any} */
let posted, canvas;
const toolbar = /** @type {any} */ ({ canUndo: false });
const sent = (type) => posted.filter((m) => m.type === type);
/** The canvas px atom `id` is drawn at. */
const drawn = (id) => {
  const a = lastView().atoms.find((/** @type {any} */ v) => v.id === id);
  return { x: a._sx, y: a._sy };
};

before(() => bindEdit(toolbar));
beforeEach(() => {
  const store = new Map();
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  });
  posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 0, pxPerPm: 0.4 });
  Object.assign(SimState, { paused: false, selectedAtomId: null, selectedMoleculeIds: new Set() });
  SimState.atoms = SCENE.map((a) => ({ ...a }));
  SimState.bonds = [
    { a: 1, b: 2 },
    { a: 1, b: 3 },
  ];
  SimState.waves = [];
  SimState.view = { mode: 'ortho', locality: 1, zoom: 1, panX: 0, panY: 0 };
  canvas = new FakeCanvas();
  buildView(canvas);
  bindPointerEvents(/** @type {any} */ (canvas));
  pointerTrapTool().selectTool('erase');
});
afterEach(() => {
  undoLastEdit(); // leave no record for the next test
  bridge.client = null;
  bridge.pendingAdd.clear();
  bridge.pendingRemove.clear();
  setLastView(null);
  delete globalThis.localStorage;
});

test('a tap erases the atom; a second tap within the window the rest; Undo restores all (37.5, 37.6, 37.9)', () => {
  const [o, h] = [drawn(1), drawn(2)];
  assert.ok(Math.hypot(o.x - h.x, o.y - h.y) > 64, 'the atoms are drawn apart');
  assert.equal(toolbar.canUndo, false, 'Undo starts disabled');
  tap(5, o, 1000);
  assert.deepEqual(sent('removeAtom'), [{ type: 'removeAtom', id: 1 }]);
  assert.deepEqual([toolbar.canUndo, SimState.waves.map((w) => w.color)], [true, ['#f87171']]);
  buildView(canvas); // the next frame: the O is no longer drawn
  tap(6, h, 1300);
  assert.deepEqual(
    sent('removeAtom').map((m) => m.id),
    [1, 2, 3],
    'one removeAtom per atom of the molecule',
  );
  assert.deepEqual(
    SimState.atoms.map((a) => a.id),
    [4],
  );
  posted = [];
  assert.equal(undoLastEdit()?.kind, 'erase');
  const adds = sent('addAtom');
  assert.deepEqual(
    adds.map((m) => [m.el, m.x, m.y, m.vx, m.vy, m.mass]),
    SCENE.slice(0, 3).map((a) => [EL_SYMBOLS.indexOf(a.symbol), a.x, a.y, a.vx, a.vy, a.mass]),
    'the whole water, where it was, with its velocities',
  );
  assert.equal(posted.length, 3, 'no other Command');
  assert.equal(toolbar.canUndo, false, 'one level: Undo is disabled again');
});

test('after the Erase_Window a second tap erases one atom only', () => {
  tap(5, drawn(2), 1000);
  buildView(canvas);
  tap(6, drawn(3), 1000 + 560 + 60);
  assert.deepEqual(
    sent('removeAtom').map((m) => m.id),
    [2, 3],
  );
  assert.ok(
    SimState.atoms.some((a) => a.id === 1),
    'the O stays',
  );
});

test('the undo of a Place_Tool add removes the added id', () => {
  pointerTrapTool().selectTool('place');
  chooseElement('C');
  tap(5, { x: 120, y: 450 }, 1000);
  const [add] = sent('addAtom');
  assert.equal(add?.el, EL_SYMBOLS.indexOf('C'));
  assert.equal(toolbar.canUndo, true);
  posted = [];
  assert.deepEqual(undoLastEdit(), { kind: 'add', ids: [add.id] });
  assert.deepEqual(posted, [{ type: 'removeAtom', id: add.id }]);
  assert.equal(toolbar.canUndo, false);
});

test('a new Snapshot epoch (a load, reset, or clear) leaves nothing to undo', () => {
  tap(5, drawn(4), 1000);
  assert.equal(toolbar.canUndo, true);
  const epoch = bridge.lastEpoch;
  bridge.lastEpoch = epoch + 1;
  syncUndo();
  assert.equal(toolbar.canUndo, false);
  posted = [];
  assert.equal(undoLastEdit(), null);
  assert.deepEqual(posted, []);
  bridge.lastEpoch = epoch;
});

test('a two-finger pinch with the Erase_Tool zooms the Camera and sends no removeAtom (37.13)', () => {
  const [a, b] = [drawn(1), drawn(4)];
  fire(canvas, 'pointerdown', 1, a, 1000);
  fire(canvas, 'pointerdown', 2, b, 1050);
  fire(canvas, 'pointermove', 2, { x: b.x + 80, y: b.y + 30 }, 1066);
  fire(canvas, 'pointerup', 2, { x: b.x + 80, y: b.y + 30 }, 1080);
  fire(canvas, 'pointerup', 1, a, 1080);
  assert.deepEqual(sent('removeAtom'), [], 'no removeAtom');
  assert.equal(SimState.atoms.length, 4);
  assert.ok(SimState.view.zoom > 1, `the Camera zoomed: ${SimState.view.zoom}`);
});
