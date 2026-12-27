/**
 * Sim-canvas pointer binding (canvas-first-ui tasks 11.1, 19.5; Req 6.1, 6.8,
 * 8.2, 8.6, 8.8, 9.4, 28.2, 28.5): real pointer events on a canvas stand-in,
 * through the real router, Trap tool, Slingshot and Camera view, to a
 * simClient whose port records every Command. The page's matchMedia reports a
 * coarse Primary_Pointer (a tablet), so the Tool starts as the Force_Hand and
 * a long press aims. After a zoom and pan a grab traps the atom under the
 * finger at the world point under the finger; no position-pin `drag` is ever
 * sent; a pointercancel during a Slingshot aim cancels it, so the run state
 * is restored and nothing is fired; and a secondary-button drag aims and fires
 * with the context menu suppressed.
 */
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { aimCancel } from '#pages/sandbox/sandboxFieldAim.js';
import { DRAG_THRESHOLD_PX, LONG_PRESS_MS } from '#pages/sandbox/sandboxFieldRoute.js';
import { bindPointerEvents, pointerTrapTool } from '#pages/sandbox/sandboxFieldPointer.js';

// A tablet: `(pointer: fine)` does not match. Read once, at the first bind.
globalThis.matchMedia = /** @type {any} */ (
  (q) => ({ matches: q !== '(pointer: fine)', media: q })
);

/** A canvas stand-in: an EventTarget with a size and a box at the page origin. */
class FakeCanvas extends EventTarget {
  width = 800;
  height = 500;
  style = {};
  getBoundingClientRect = () => ({ left: 0, top: 0, width: this.width, height: this.height });
  setPointerCapture() {}
  hasPointerCapture = () => false;
  releasePointerCapture() {}
}
const fire = (el, type, pointerId, x = 0, y = 0, button = 0) => {
  const e = new Event(type, { cancelable: true });
  el.dispatchEvent(Object.assign(e, { pointerId, clientX: x, clientY: y, button }));
  return e;
};

/** Atom 1 is drawn at (400, 170) px and atom 2 at (720, 250) px under CAMERA (k = 0.8 px/pm). */
const CAMERA = { zoom: 2, panX: -200, panY: 100 };
const ATOMS = [
  { id: 1, symbol: 'H', mass: 1.008, x: 800, y: 600, z: 0 },
  { id: 2, symbol: 'O', mass: 15.999, x: 1200, y: 700, z: 0 },
];
/** @type {any[]} */
let posted;
let canvas;
const of = (type) => posted.filter((m) => m.type === type);
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} ≉ ${b}`);

beforeEach(() => {
  const store = new Map();
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  });
  posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  posted.length = 0;
  bridge.sentPaused = false;
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 0, pxPerPm: 0.4 });
  Object.assign(SimState, { simSpeed: 4, timeScale: 1, launchMaxSpeedPmFs: 62, aimState: null });
  SimState.paused = false;
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
  SimState.bonds = [];
  SimState.view = { mode: 'ortho', locality: 1, ...CAMERA };
  canvas = new FakeCanvas();
  buildView(canvas);
  bindPointerEvents(/** @type {any} */ (canvas));
});

afterEach(() => {
  mock.timers.reset();
  aimCancel();
  bridge.client = null;
  setLastView(null);
  delete globalThis.localStorage;
});

test('after a zoom and pan a drag traps the atom under the finger at the world point under it', () => {
  const [x, y] = [400 + 40, 170 + 24]; // past the drag threshold from atom 1
  fire(canvas, 'pointerdown', 5, 400, 170);
  fire(canvas, 'pointermove', 5, x, y);
  const [grab] = of('trap');
  assert.equal(grab.id, 1);
  // world = focus + pan + (p − c) / (ppm · zoom)
  close(grab.x, 1000 - 200 + (x - 400) / 0.8, 'trap target x');
  close(grab.y, 600 + 100 + (y - 250) / 0.8, 'trap target y');
  fire(canvas, 'pointerup', 5, x, y);
  assert.deepEqual(of('trap').at(-1), { type: 'trap', trapId: grab.trapId, id: -1 });
  // Picking follows the Camera too: atom 2 is grabbed where it is drawn.
  fire(canvas, 'pointerdown', 6, 720, 250);
  fire(canvas, 'pointermove', 6, 720 + 2 * DRAG_THRESHOLD_PX, 250);
  assert.equal(of('trap').at(-1).id, 2);
  fire(canvas, 'pointercancel', 6);
  assert.equal(of('trap').at(-1).id, -1, 'pointercancel releases the Trap');
  assert.deepEqual(of('drag'), [], 'no position-pin drag Command');
});

test('pointercancel during a Slingshot aim cancels it: run state restored, no impulse', () => {
  assert.equal(pointerTrapTool().tool().id, 'hand', 'a coarse pointer starts on the Force_Hand');
  mock.timers.enable({ apis: ['setTimeout'] });
  SimState.timeScale = 0.7;
  fire(canvas, 'pointerdown', 9, 400, 170);
  mock.timers.tick(LONG_PRESS_MS);
  assert.ok(SimState.aimState, 'a long press on the atom aims the Slingshot');
  assert.deepEqual([...SimState.aimState.ids], [1]);
  assert.equal(SimState.paused, true, 'the sim pauses while aiming');
  fire(canvas, 'pointermove', 9, 400 - 90, 170); // pull back
  assert.ok(SimState.aimState.frac > 0);
  fire(canvas, 'pointercancel', 9);
  fire(canvas, 'lostpointercapture', 9); // follows a cancel; nothing left to end
  assert.equal(SimState.aimState, null, 'aim mode left');
  assert.deepEqual([SimState.paused, SimState.timeScale], [false, 0.7], 'run state restored');
  assert.deepEqual(posted, [
    { type: 'pause', on: true },
    { type: 'speed', value: 4 },
    { type: 'pause', on: false },
  ]);
});

test('a secondary-button drag aims under the grab Tool and fires; the context menu is suppressed', () => {
  const menu = fire(canvas, 'contextmenu', 0, 400, 170);
  assert.equal(menu.defaultPrevented, true, 'no context menu over the canvas');
  fire(canvas, 'pointerdown', 3, 400, 170, 2);
  fire(canvas, 'pointermove', 3, 400 - 60, 170 + 20);
  assert.ok(SimState.aimState, 'aiming without a long press');
  fire(canvas, 'pointerup', 3, 400 - 60, 170 + 20, 2);
  const [kick] = of('impulse');
  assert.ok(kick.id === 1 && kick.dvx > 0 && kick.dvy < 0, 'fired away from the pull');
  assert.deepEqual(
    posted.map((m) => m.type),
    ['pause', 'impulse', 'speed', 'pause'],
  );
  assert.deepEqual(of('trap'), [], 'no Trap');
});
