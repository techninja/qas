/**
 * Placement through the real sim-canvas binding (task 30.1; Req 37.3, 37.8, 37.13; design §30),
 * on a fine Primary_Pointer, to a simClient whose port records every Command. With the
 * Place_Tool active, after a zoom and pan, an empty-space tap sends one addAtom at the world
 * point drawn under it: on the midplane in 2D, on the Focal_Slab in 3D; Shift+click places the
 * same way under a grab Tool; a two-finger pinch zooms the Camera and sends no addAtom.
 * **Validates: Requirements 37.3, 37.8, 37.13**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView, lastView } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { screenToWorld } from '#sim/renderTransform.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { bindPointerEvents, pointerTrapTool } from '#pages/sandbox/sandboxFieldPointer.js';
import { chooseCharge, chooseElement } from '#pages/sandbox/sandboxPalette.js';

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
/** Fire a pointer event at canvas px `p` at `t` ms, with Shift held when `shiftKey`. */
const fire = (el, type, pointerId, p, t = 0, shiftKey = false) => {
  const e = Object.assign(new Event(type, { cancelable: true }), {
    ...{ pointerId, clientX: p.x, clientY: p.y, button: 0, shiftKey },
  });
  Object.defineProperty(e, 'timeStamp', { value: t });
  el.dispatchEvent(e);
};
const tap = (pid, p, t = 1000) => (
  fire(canvas, 'pointerdown', pid, p, t),
  fire(canvas, 'pointerup', pid, p, t + 60)
);

/** Atom 1 is drawn at (400, 170) px under this Camera (sandboxFieldPointer.test.js). */
const VIEW = { mode: 'ortho', locality: 1, zoom: 2, panX: -200, panY: 100 };
/** @type {any} */
let posted, canvas;
const adds = () => posted.filter((m) => m.type === 'addAtom');
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} ≉ ${b}`);
/** The world point drawn under canvas px `p` at depth `z`, by the drawn view's transform. */
const under = (p, z) => screenToWorld(lastView().xf, p.x, p.y, z);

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
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 0, pxPerPm: 0.4 });
  Object.assign(SimState, { simSpeed: 4, timeScale: 1, launchMaxSpeedPmFs: 62, aimState: null });
  SimState.paused = false;
  SimState.atoms = [{ id: 1, symbol: 'H', mass: 1.008, x: 800, y: 600, z: 0 }];
  SimState.bonds = [];
  SimState.view = { ...VIEW };
  canvas = new FakeCanvas();
  buildView(canvas);
  bindPointerEvents(/** @type {any} */ (canvas));
  pointerTrapTool().selectTool('place');
  chooseElement('O');
  chooseCharge(0);
});

afterEach(() => {
  bridge.client = null;
  setLastView(null);
  delete globalThis.localStorage;
});

test('in 2D an empty-space tap sends one addAtom at the world point under it, on the midplane', () => {
  const p = { x: 250, y: 380 };
  tap(4, p);
  const [add, ...more] = adds();
  assert.equal(more.length, 0, 'one addAtom');
  const [x, y] = under(p, 0);
  close(add.x, x, 'x');
  close(add.y, y, 'y');
  assert.deepEqual([add.z, add.el, add.charge], [0, EL_SYMBOLS.indexOf('O'), 0]);
  assert.ok(Math.abs(add.vx) <= 0.2 && Math.abs(add.vy) <= 0.2 && add.vz === 0, 'spawn jitter');
  assert.equal(add.mass, 16, 'the default isotope');
  assert.equal(posted.length, 1, 'nothing else');
  chooseCharge(1);
  tap(5, { x: 600, y: 420 });
  assert.equal(adds()[1].charge, 1, 'the armed charge');
});

test('in 3D the addAtom lands on the Focal_Slab depth under the tap', () => {
  Object.assign(SimState, { domainDepth: 600 });
  SimState.view = { ...VIEW, mode: 'persp', slabDepth: 150, slabThickness: 200 };
  buildView(canvas);
  const p = { x: 230, y: 400 };
  tap(4, p);
  const [add] = adds();
  const [x, y] = under(p, 150);
  close(add.x, x, 'x on the slab plane');
  close(add.y, y, 'y on the slab plane');
  assert.equal(add.z, 150, 'at the slab depth');
  const [x0] = under(p, 0);
  assert.ok(Math.abs(x0 - x) > 1, 'the depth changes the world point in perspective');
});

test('Shift+click places at the cursor under a grab Tool on a fine pointer (37.8)', () => {
  pointerTrapTool().selectTool('tweezer');
  const p = { x: 520, y: 90 };
  fire(canvas, 'pointerdown', 6, p, 1000, true);
  fire(canvas, 'pointerup', 6, p, 1050, true);
  const [add, ...more] = adds();
  assert.equal(more.length, 0);
  const [x, y] = under(p, 0);
  close(add.x, x, 'x');
  close(add.y, y, 'y');
  assert.equal(posted.length, 1, 'the addAtom only: no Trap');
});

test('a two-finger pinch with the Place_Tool zooms the Camera and sends no addAtom (37.13)', () => {
  const a = { x: 200, y: 380 };
  const b = { x: 320, y: 420 };
  fire(canvas, 'pointerdown', 1, a, 1000);
  fire(canvas, 'pointerdown', 2, b, 1050);
  fire(canvas, 'pointermove', 2, { x: 380, y: 440 }, 1066);
  fire(canvas, 'pointerup', 2, { x: 380, y: 440 }, 1080);
  fire(canvas, 'pointerup', 1, a, 1080);
  assert.deepEqual(adds(), [], 'no addAtom');
  assert.ok(SimState.view.zoom > VIEW.zoom, `the Camera zoomed: ${SimState.view.zoom}`);
});
