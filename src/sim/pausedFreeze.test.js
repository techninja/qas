/**
 * Paused display freeze (canvas-first-ui task 19.13): while the Sim_Worker
 * is paused, the published frame and every readout drawn from the mirrored
 * Snapshot (molecule labels, Observables, External_Work, per-atom values)
 * stay the same across render frames; a step advances the frame by exactly
 * one and changes the readouts once; a Camera move changes where labels are
 * drawn, not their values. Runs the real worker over `worker_threads`.
 * **Validates: Requirements 26.1, 26.2, 26.3, 26.4**
 */
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import SimState from '#store/SimState.js';
import { createSimClient, workerPort } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { stepPhysicsWasm } from '#sim/wasmBridgeMirror.js';
import { wasmObs, wasmExtWork } from '#sim/wasmBridgeStatus.js';
import { buildView } from '#sim/renderView.js';
import { drawMoleculeLabels } from '#sim/rendererLabels.js';
import { clusterLabel, resetLabelModel, TEMP_ALPHA } from '#sim/rendererLabelModel.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const WORKER = fileURLToPath(new URL('./simWorker.js', import.meta.url));
/** Tall enough that no label meets the bottom clamp, so a pan moves every label alike. */
const CANVAS = { width: 1200, height: 3000 };
/** Render frames drawn while paused (Property 15: N ≥ 30). */
const N = 40;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A 2D context stub that records the text drawn, at full precision. */
function textCtx(texts) {
  const noop = () => {};
  return {
    ...{ save: noop, restore: noop, beginPath: noop, roundRect: noop, fill: noop, stroke: noop },
    measureText: (t) => ({ width: 6 * String(t).length }),
    fillText: (t, x, y) => texts.push({ t, x, y }),
  };
}

/** One page render frame: mirror the newest Snapshot, draw the labels in the Camera's view, read the readouts. */
function renderFrame() {
  stepPhysicsWasm();
  const world = SimState.atoms;
  const view = buildView(CANVAS);
  const labels = [];
  SimState.atoms = view.atoms;
  try {
    const sx = (pm) => pm * view.scale + view.offX;
    const sy = (pm) => pm * view.scale + view.offY;
    drawMoleculeLabels(textCtx(labels), CANVAS.height, sx, sy);
  } finally {
    SimState.atoms = world;
  }
  return {
    frame: SimState.simFrame,
    labels,
    obs: [...(wasmObs() ?? [])],
    extWork: wasmExtWork(),
    atoms: world.map((a) => [a.id, a.x, a.y, a.z, a.vx, a.vy, a.qPartial]),
  };
}
const valuesOf = (r) => r.labels.map((l) => l.t);

beforeEach(() => {
  resetLabelModel();
  Object.assign(SimState, { pxPerPm: 0.4, bathTemp: 298, showMolLabels: true, paused: false });
  SimState.view = { mode: 'ortho', locality: 1 };
});

test(
  'paused: frame and readouts constant over N render frames; a step changes them once',
  { timeout: 30000 },
  async () => {
    const w = new Worker(WORKER, { workerData: { wasmPath: WASM } });
    const c = createSimClient(workerPort(w), { onError: () => {} });
    try {
      await c.ready;
      c.pause(true);
      await c.request('loadScene', { id: 'knallgas', idBase: 1 });
      Object.assign(bridge, {
        client: c,
        ready: true,
        lastSeq: -1,
        lastEpoch: -1,
        sentPaused: true,
      });
      SimState.atoms = [];
      SimState.paused = false; // running: the mirror sends the resume
      for (let k = 0; k < 20; k++, await sleep(16)) renderFrame();
      SimState.paused = true; // the toolbar pause (wasmSetPaused)
      renderFrame();
      await sleep(150); // the pause reaches the worker and its last Snapshot lands
      const r0 = renderFrame();
      assert.ok(r0.frame > 0, 'the scene ran before the pause');
      assert.ok(r0.labels.length > 0, 'molecule labels are drawn');
      for (let k = 0; k < N; k++) {
        await sleep(16);
        assert.deepEqual(renderFrame(), r0, `render frame ${k + 1} while paused`);
      }
      assert.equal(c.latest().frame, r0.frame, 'the worker published no new frame');

      // Camera pan while paused: labels move with the view, their values do not change.
      SimState.view = { mode: 'ortho', locality: 1, panX: 120, panY: -80 };
      const moved = renderFrame();
      SimState.view = { mode: 'ortho', locality: 1 };
      assert.deepEqual(valuesOf(moved), valuesOf(r0));
      assert.notDeepEqual(moved.labels, r0.labels);
      assert.deepEqual(renderFrame(), r0, 'back to the first view');

      assert.equal(await c.step(1), r0.frame + 1);
      const r1 = renderFrame();
      assert.equal(r1.frame, r0.frame + 1, 'a step advances exactly one frame');
      assert.notDeepEqual(r1.labels, r0.labels, 'the labels follow the stepped Snapshot');
      for (let k = 0; k < N; k++) {
        await sleep(16);
        assert.deepEqual(renderFrame(), r1, `render frame ${k + 1} after the step`);
      }
    } finally {
      c.terminate();
    }
  },
);

test('the label model advances its average once per Snapshot frame', () => {
  const cl = (vx) => ({
    atoms: [
      { id: 2, mass: 1, vx, vy: 0 },
      { id: 1, mass: 1, vx: -vx, vy: 0 },
    ],
    cx: 500,
    bottomY: 300,
  });
  const a = clusterLabel(cl(3), '1:10', 298);
  for (let k = 0; k < N; k++) assert.deepEqual(clusterLabel(cl(3), '1:10', 298), a);
  // Same frame, other velocities (a republished Snapshot): the kept value stays.
  assert.deepEqual(clusterLabel(cl(5), '1:10', 298), a);
  // One new frame: one step of the average from the kept value.
  const tInst = (2 * 25) / (1 * 0.0083144626);
  const b = clusterLabel(cl(5), '1:11', 298);
  assert.ok(Math.abs(b.t - (a.t + TEMP_ALPHA * (tInst - a.t))) < 1e-9);
  // The anchor is an offset from the cluster's current position (a Camera move shifts it).
  const shifted = clusterLabel({ ...cl(5), cx: 640 }, '1:11', 298);
  assert.equal(shifted.t, b.t);
  assert.ok(Math.abs(shifted.cx - b.cx - 140) < 1e-9);
});

after(() => {
  Object.assign(bridge, { client: null, ready: false, obs: null, lastSeq: -1, lastEpoch: -1 });
  Object.assign(bridge, { sentPaused: false });
  SimState.atoms = [];
  SimState.bonds = [];
});
