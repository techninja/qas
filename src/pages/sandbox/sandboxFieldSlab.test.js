/**
 * Focal_Slab gating through the real pointer binding (canvas-first-ui task
 * 14.1, Req 20.3): in the 3D view a tap on an out-of-slab atom does not
 * select it and a press there grabs nothing, an in-slab atom is selected and
 * trapped as before, and a Trap on an atom that then leaves the slab (the
 * focal plane moves) keeps following the pointer until it is released.
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView, setSlabDepth } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { DRAG_THRESHOLD_PX } from '#pages/sandbox/sandboxFieldRoute.js';
import { bindPointerEvents } from '#pages/sandbox/sandboxFieldPointer.js';

// A tablet (coarse Primary_Pointer): the Tool starts as the Force_Hand, a Trap.
globalThis.matchMedia = /** @type {any} */ (
  (q) => ({ matches: q !== '(pointer: fine)', media: q })
);
// The Inspector refresh on a Selection change finds no panels here.
globalThis.document = /** @type {any} */ ({
  getElementById: () => null,
  querySelectorAll: () => [],
});

/** A canvas stand-in: an EventTarget with a size and a box at the page origin. */
class FakeCanvas extends EventTarget {
  width = 900;
  height = 600;
  style = {};
  getBoundingClientRect = () => ({ left: 0, top: 0, width: this.width, height: this.height });
  setPointerCapture() {}
  hasPointerCapture = () => false;
  releasePointerCapture() {}
}
const fire = (el, type, pointerId, p) =>
  el.dispatchEvent(
    Object.assign(new Event(type, { cancelable: true }), {
      ...{ pointerId, clientX: p.x, clientY: p.y, button: 0 },
    }),
  );
const tap = (el, id, p) => (fire(el, 'pointerdown', id, p), fire(el, 'pointerup', id, p));

/** Atom 1 at the midplane (in the 400 pm slab), atom 2 near the front face (out of it). */
const ATOMS = [
  { id: 1, symbol: 'O', mass: 15.999, x: 900, y: 1000, z: 0 },
  { id: 2, symbol: 'N', mass: 14.007, x: 1600, y: 1500, z: 900 },
];
/** @type {any[]} */
let posted;
/** @type {FakeCanvas} */
let canvas;
const traps = () => posted.filter((m) => m.type === 'trap');
const at = (id) => {
  const v = buildView(canvas).byId.get(id);
  return { x: v._sx, y: v._sy };
};

beforeEach(() => {
  const store = new Map();
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  });
  posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  Object.assign(SimState, { domainW: 2400, domainH: 2400, domainDepth: 2400, pxPerPm: 0.25 });
  Object.assign(SimState, { selectedAtomId: null, selectedMoleculeIds: new Set(), aimState: null });
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
  SimState.bonds = [];
  SimState.view = { mode: 'persp', locality: 1, slabDepth: 0, slabThickness: 400 };
  canvas = new FakeCanvas();
  buildView(canvas);
  bindPointerEvents(/** @type {any} */ (canvas));
  posted.length = 0;
});

afterEach(() => {
  bridge.client = null;
  setLastView(null);
  delete globalThis.localStorage;
});

test('a tap on an out-of-slab atom does not select it; an in-slab atom is selected', () => {
  const [p1, p2] = [at(1), at(2)];
  assert.ok(Math.hypot(p1.x - p2.x, p1.y - p2.y) > 100, 'the two atoms are apart on screen');
  tap(canvas, 1, p2);
  assert.equal(SimState.selectedAtomId, null, 'out of the slab: not selected');
  tap(canvas, 2, p1);
  assert.equal(SimState.selectedAtomId, 1, 'in the slab: selected');
  tap(canvas, 3, p2);
  assert.notEqual(SimState.selectedAtomId, 2, 'a tap there is a tap on empty space');
  setSlabDepth(900); // focus on the front: atom 2 is now in the slab
  tap(canvas, 4, at(2));
  assert.equal(SimState.selectedAtomId, 2);
  assert.deepEqual(traps(), [], 'taps send no Trap');
});

test('a press on an out-of-slab atom grabs nothing; a Trap whose atom leaves the slab keeps working', () => {
  const p2 = at(2);
  fire(canvas, 'pointerdown', 7, p2);
  fire(canvas, 'pointermove', 7, { x: p2.x + 3 * DRAG_THRESHOLD_PX, y: p2.y });
  fire(canvas, 'pointerup', 7, { x: p2.x + 3 * DRAG_THRESHOLD_PX, y: p2.y });
  assert.deepEqual(traps(), [], 'out of the slab: a camera pan, no Trap');

  const p1 = at(1);
  fire(canvas, 'pointerdown', 8, p1);
  fire(canvas, 'pointermove', 8, { x: p1.x + 2 * DRAG_THRESHOLD_PX, y: p1.y });
  const [grab] = traps();
  assert.equal(grab.id, 1, 'in the slab: trapped');
  setSlabDepth(1000); // the focal plane moves away: atom 1 leaves the slab
  assert.equal(buildView(canvas).byId.get(1)._inSlab, false);
  fire(canvas, 'pointermove', 8, { x: p1.x + 40, y: p1.y + 30 });
  const moved = traps().at(-1);
  assert.deepEqual([moved.trapId, moved.id], [grab.trapId, 1], 'the Trap still holds atom 1');
  assert.ok(moved.x > grab.x && moved.y > grab.y, 'and follows the pointer');
  fire(canvas, 'pointerup', 8, { x: p1.x + 40, y: p1.y + 30 });
  assert.deepEqual(traps().at(-1), { type: 'trap', trapId: grab.trapId, id: -1 }, 'released');
});
