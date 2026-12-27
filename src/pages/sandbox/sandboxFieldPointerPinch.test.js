/**
 * A pinch that starts over atoms (canvas-first-ui task 28.1; Req 34.1, 34.4;
 * design §27): real pointer events on a canvas stand-in, through the real
 * binding, router, Trap tool, and Camera (`sandboxFieldCamera.js`). The page's
 * matchMedia reports a coarse Primary_Pointer, so the Tool is the Force_Hand.
 * Two fingers landing on two atoms within the Gesture_Window drive the
 * Camera's pinch: the view does not jump when the second finger lands, then
 * zooms by the spread ratio and holds the world under the midpoint; a Trap
 * the first finger began is cleared with no impulse, and nothing else is sent.
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { cameraFrame, cameraOf, worldAt } from '#pages/sandbox/sandboxFieldCamera.js';
import { GESTURE_WINDOW_MS } from '#pages/sandbox/sandboxFieldRoute.js';
import { bindPointerEvents } from '#pages/sandbox/sandboxFieldPointer.js';

globalThis.matchMedia = /** @type {any} */ (
  (q) => ({ matches: q !== '(pointer: fine)', media: q })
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
/** Fire a pointer event at canvas px `p`, at event time `t` ms. */
const fire = (el, type, pointerId, p, t = 0) => {
  const e = Object.assign(new Event(type, { cancelable: true }), {
    ...{ pointerId, clientX: p.x, clientY: p.y, button: 0 },
  });
  Object.defineProperty(e, 'timeStamp', { value: t });
  el.dispatchEvent(e);
};

/** Atom 1 is drawn at (400, 170) px and atom 2 at (720, 250) px (sandboxFieldPointer.test.js). */
const [A, B] = [
  { x: 400, y: 170 },
  { x: 720, y: 250 },
];
const VIEW = { mode: 'ortho', locality: 1, zoom: 2, panX: -200, panY: 100 };
/** @type {any[]} */
let posted;
let canvas;
const cam = () => cameraOf(SimState.view);
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≉ ${b}`);
/** The Selection, which a tap would change. */
const sel = () => [[...SimState.selectedMoleculeIds], SimState.selectedAtomId];

beforeEach(() => {
  const store = new Map();
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  });
  posted = [];
  bridge.client = createSimClient(
    { post: ({ seq, ...m }) => posted.push(m), on: () => {} },
    { shared: false },
  );
  Object.assign(SimState, {
    domainW: 2000,
    domainH: 1200,
    domainDepth: 0,
    pxPerPm: 0.4,
    aimState: null,
  });
  Object.assign(SimState, { simSpeed: 4, timeScale: 1, launchMaxSpeedPmFs: 62, paused: false });
  Object.assign(SimState, { selectedMoleculeIds: new Set([2]), selectedAtomId: 2 });
  SimState.atoms = [
    { id: 1, symbol: 'H', mass: 1.008, x: 800, y: 600, z: 0 },
    { id: 2, symbol: 'O', mass: 15.999, x: 1200, y: 700, z: 0 },
  ];
  SimState.bonds = [];
  SimState.view = { ...VIEW };
  canvas = new FakeCanvas();
  buildView(canvas);
  bindPointerEvents(/** @type {any} */ (canvas));
});

afterEach(() => {
  bridge.client = null;
  setLastView(null);
  delete globalThis.localStorage;
});

/** Finger 1 is down at `a`; finger 2 lands at `b` at `t` ms and spreads away from `a` by 1.25×. */
function pinchFrom(a, b, t) {
  fire(canvas, 'pointerdown', 2, b, t);
  assert.deepEqual(cam(), cameraOf(VIEW), 'no jump when the second finger lands');
  const g0 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const under = worldAt(cam(), g0.x, g0.y, cameraFrame(canvas));
  fire(canvas, 'pointermove', 2, { x: b.x + 0.5, y: b.y }, t + 8); // half a pixel: a tiny zoom
  assert.ok(Math.abs(cam().zoom - 2) < 0.01, `continuous: zoom ${cam().zoom}`);
  const b1 = { x: a.x + 1.25 * (b.x - a.x), y: a.y + 1.25 * (b.y - a.y) };
  fire(canvas, 'pointermove', 2, b1, t + 16);
  close(cam().zoom, 2 * 1.25, 'zoom by the spread ratio');
  const g1 = { x: (a.x + b1.x) / 2, y: (a.y + b1.y) / 2 };
  const now = worldAt(cam(), g1.x, g1.y, cameraFrame(canvas));
  close(now[0], under[0], 'world x under the midpoint');
  close(now[1], under[1], 'world y under the midpoint');
  fire(canvas, 'pointerup', 2, b1, t + 24);
  fire(canvas, 'pointerup', 1, a, t + 24);
}

test('two fingers landing on two atoms pinch-zoom the Camera with no jump and no Command', () => {
  fire(canvas, 'pointerdown', 1, A, 1000);
  pinchFrom(A, B, 1000 + GESTURE_WINDOW_MS / 2);
  assert.deepEqual(posted, [], 'no trap, no impulse');
  assert.deepEqual(sel(), [[2], 2], 'no tap: the Selection stays');
});

test('a Trap the first finger began is cleared with no impulse and the pinch starts where it is', () => {
  const a = { x: A.x + 20, y: A.y }; // past the Long_Press_Slop: a Force_Hand Trap on atom 1
  fire(canvas, 'pointerdown', 1, A, 1000);
  fire(canvas, 'pointermove', 1, a, 1040);
  const [grab] = posted;
  assert.deepEqual([grab.type, grab.id], ['trap', 1]);
  pinchFrom(a, B, 1080);
  const after = posted.slice(posted.findIndex((m) => m.type === 'trap' && m.id === -1));
  assert.deepEqual(
    after,
    [{ type: 'trap', trapId: grab.trapId, id: -1 }],
    'one clear, then nothing',
  );
  assert.deepEqual(
    posted.filter((m) => m.type === 'impulse'),
    [],
    'no impulse',
  );
  assert.deepEqual(sel(), [[2], 2], 'no tap: the Selection stays');
});
