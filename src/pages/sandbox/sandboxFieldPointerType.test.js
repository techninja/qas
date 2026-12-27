/**
 * Pointer-type invariance of the grab (canvas-first-ui task 19.3; Req 6.9,
 * 6.10). The same drag path on a water molecule, fired as mouse, pen, and
 * touch Pointer Events on a canvas stand-in through the real binding, router,
 * and Trap tool, posts the same `trap` Commands; replayed into the real
 * kernel at the same frames they give the same trajectory, and the AFM_Tip
 * Trap really moves the molecule toward the pointer. The binding listens only
 * to Pointer Events and the wheel and sets `touch-action: none` on the canvas.
 * **Validates: Requirements 6.9, 6.10**
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as kernel from '../../vendor/wasm-kernel/wasm_kernel.js';
import SimState from '#store/SimState.js';
import { createSimCore } from '#sim/simCore.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { decodeSnapshot, ATOM_STRIDE, ATOM_F } from '#sim/simProtocol.js';
import { bindPointerEvents, pointerTrapTool } from '#pages/sandbox/sandboxFieldPointer.js';

const WASM = new URL('../../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url);
const out = kernel.initSync({ module: readFileSync(WASM) });
const ID0 = 1;
/** A frame per pointer move at about 40 moves/s; then the coast after release. */
const [FRAMES_PER_MOVE, COAST] = [2, 30];

/** A kernel core with mol_h2o loaded at id base ID0. */
function loadWater() {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'mol_h2o', idBase: ID0 });
  return core;
}
/** The core's atoms (id, mass, x, y, z) and box from its snapshot. */
function atomsOf(core) {
  const { len, fill } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  const s = decodeSnapshot(buf);
  const atoms = Array.from({ length: s.nAtoms }, (_, k) => {
    const [o, X] = [k * ATOM_STRIDE, k * ATOM_STRIDE + ATOM_F.X];
    return {
      id: s.atoms[o],
      mass: s.atoms[o + ATOM_F.MASS],
      x: s.atoms[X],
      y: s.atoms[X + 1],
      z: s.atoms[X + 2],
    };
  });
  return { atoms, box: s.box };
}
const comX = (atoms) =>
  atoms.reduce((a, q) => a + q.mass * q.x, 0) / atoms.reduce((a, q) => a + q.mass, 0);

/** A canvas stand-in that records the event types bound on it. */
class FakeCanvas extends EventTarget {
  width = 800;
  height = 500;
  style = {};
  bound = new Set();
  getBoundingClientRect = () => ({ left: 0, top: 0, width: this.width, height: this.height });
  setPointerCapture() {}
  hasPointerCapture = () => true;
  releasePointerCapture() {}
  addEventListener(type, fn, o) {
    this.bound.add(type);
    super.addEventListener(type, fn, o);
  }
}

/**
 * Fire a press at `p0`, `n` moves of `step` px along x, and a release, as
 * `pointerType` with its own pointer id; return the posted trap Commands.
 */
function dragAs(pointerType, pointerId, p0, { n = 12, step = 15 } = {}) {
  /** @type {any[]} */
  const posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  const canvas = new FakeCanvas();
  buildView(canvas);
  bindPointerEvents(/** @type {any} */ (canvas));
  const fire = (type, x, buttons) =>
    canvas.dispatchEvent(
      Object.assign(new Event(type, { cancelable: true }), {
        ...{ pointerId, pointerType, isPrimary: true, button: type === 'pointermove' ? -1 : 0 },
        ...{ buttons, clientX: x, clientY: p0.y, width: pointerType === 'touch' ? 24 : 1 },
      }),
    );
  fire('pointerdown', p0.x, 1);
  for (let i = 1; i <= n; i++) fire('pointermove', p0.x + i * step, 1);
  fire('pointerup', p0.x + n * step, 0);
  return { trap: posted.filter((m) => m.type === 'trap'), canvas };
}

/**
 * Replay `cmds` into a fresh water, FRAMES_PER_MOVE frames apart (a null
 * sends nothing); the state hash and the CoM x.
 */
function replay(cmds) {
  const core = loadWater();
  for (const cmd of cmds) {
    if (cmd) core.submit(cmd);
    core.submit({ type: 'step', n: FRAMES_PER_MOVE });
  }
  core.submit({ type: 'step', n: COAST });
  return { hash: core.stateHash(), x: comX(atomsOf(core).atoms) };
}

after(() => {
  bridge.client = null;
  setLastView(null);
  delete globalThis.localStorage;
});

test('a mouse, pen, and touch drag send the same trap Commands and move the atoms alike', (t) => {
  const store = new Map();
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  });
  const { atoms, box } = atomsOf(loadWater());
  Object.assign(SimState, { domainW: box[0], domainH: box[1], domainDepth: 0, pxPerPm: 0.4 });
  SimState.atoms = atoms;
  SimState.bonds = [];
  SimState.view = { mode: 'ortho', locality: 1 };
  // The water is the Selection, so the drag is a group Trap on its centre of mass (Req 6.7).
  SimState.selectedMoleculeIds = new Set(atoms.map((a) => a.id));
  SimState.selectedAtomId = null;
  assert.equal(pointerTrapTool().selectTool('afm'), true);
  const o = buildView({ width: 800, height: 500 }).byId.get(atoms[0].id);
  const p0 = { x: o._sx, y: o._sy };

  const ids = { mouse: 1, pen: 2, touch: 17 };
  const runs = Object.entries(ids).map(([type, id]) => ({ type, ...dragAs(type, id, p0) }));
  const [mouse, ...others] = runs;
  assert.ok(mouse.trap.length > 2, 'a grab, its moves, and a clear');
  assert.deepEqual(mouse.trap.at(-1), { type: 'trap', trapId: mouse.trap[0].trapId, id: -1 });
  assert.deepEqual(mouse.trap[0].ids, [...SimState.selectedMoleculeIds]);
  for (const r of others) assert.deepEqual(r.trap, mouse.trap, `${r.type} = mouse`);
  for (const r of runs) {
    assert.equal(r.canvas.style.touchAction, 'none', `${r.type}: touch-action`);
    const extra = [...r.canvas.bound].filter(
      (t) => !/^(pointer|lostpointercapture$|wheel$|contextmenu$)/.test(t),
    );
    assert.deepEqual(extra, [], `${r.type}: only Pointer Events, wheel, and contextmenu are bound`);
  }

  const moved = runs.map((r) => replay(r.trap));
  for (const m of moved.slice(1)) assert.equal(m.hash, moved[0].hash, 'same trajectory');
  const still = replay(mouse.trap.map(() => null));
  const [pull, pointerPm] = [moved[0].x - still.x, (12 * 15) / 0.4];
  t.diagnostic(`AFM pull ${pull.toFixed(1)} pm of the pointer's ${pointerPm} pm`);
  assert.ok(
    pull > 40 && pull < pointerPm,
    `the AFM Trap pulls the water ${pull.toFixed(1)} pm toward the pointer`,
  );
});
