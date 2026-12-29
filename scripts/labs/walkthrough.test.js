/**
 * Lab_Walkthrough_Test: solve every Built_in_Package by its own Show_Me
 * against the vendored Wasm_Build through createSimCore, on 4 seeds, each
 * step within 3,600 frames, each lab under 18,000 frames.
 * Design Component 21 / guided-labs task 3.27.
 * Requirements: 23.1, 23.2, 23.3, 23.4, 23.5, 21.5
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimCore } from '../../src/sim/simCore.js';
import { observe } from '../../src/sim/labObserve.js';
import { evalCondition } from '../../src/sim/labConditionEval.js';
import {
  initKernel,
  loadPackage,
  applyLayers,
  snap,
  pageState,
  applyAction,
  createGeigerShim,
} from './walkthroughKit.js';
import { LAB_LIST } from '../../src/data/labs/labList.js';

const MAX_STEP_FRAMES = 3600;
const MAX_LAB_FRAMES = 18000;
const SEEDS = [0, 1, 2, 3];

/** Emit one particle from the source toward its aim direction. */
function emitParticle(core, source, nextId) {
  const kindMap = { 'beta-': 'electron', 'beta+': 'positron', alpha: 'alpha', gamma: 'photon' };
  const kind = kindMap[source.kind] ?? 'electron';
  const ke = kind === 'electron' ? 546 : kind === 'alpha' ? 5000 : 100; // keV
  core.submit({
    type: 'particle',
    kind,
    x: source.x,
    y: source.y,
    z: 0,
    dx: source.dx,
    dy: source.dy,
    dz: 0,
    ke,
    id: nextId,
  });
}

/**
 * Step one frame, emit a particle if a source is active (every 10 frames),
 * tick the geiger counter, and update shimState.geigerTotal.
 */
function stepFrame(core, shimState, geigerShim, particleIdRef) {
  core.stepOnce();
  const decoded = snap(core);
  if (shimState.source && decoded.frame % 10 === 0) {
    emitParticle(core, shimState.source, particleIdRef.id++);
  }
  if (geigerShim) {
    geigerShim.tick(decoded);
    shimState.geigerTotal = geigerShim.total;
  }
  return decoded;
}

/**
 * Run one step's Show_Me actions, then poll until the condition is true
 * or the frame limit is exhausted. Returns { frames, done }.
 */
function runStep(core, step, baseline, shimState, geigerShim, particleIdRef) {
  let totalFrames = 0;
  let pendingWait = 0;
  let pendingWaitSuccess = false;
  let pendingWaitSuccessMax = 600;

  for (const action of step.showMe ?? []) {
    const decoded = snap(core);
    const result = applyAction(action, core, decoded, shimState);

    if (result?.dragTrap) {
      const { id, toX, toY, frames } = result.dragTrap;
      core.submit({ type: 'trap', trapId: 0, id, x: toX, y: toY, k: 80, cap: 2e6 });
      for (let f = 0; f < frames; f++) {
        stepFrame(core, shimState, geigerShim, particleIdRef);
        totalFrames++;
      }
      core.submit({ type: 'trap', trapId: 0, id: -1, x: 0, y: 0, k: 0, cap: 0 });
    } else if (result?.wait) {
      pendingWait = result.wait;
    } else if (result?.waitSuccess) {
      pendingWaitSuccess = true;
      pendingWaitSuccessMax = result.max ?? 600;
    }
  }

  if (pendingWait > 0) {
    for (let f = 0; f < pendingWait; f++) {
      stepFrame(core, shimState, geigerShim, particleIdRef);
      totalFrames++;
    }
  }

  const pollLimit = pendingWaitSuccess
    ? Math.min(pendingWaitSuccessMax, MAX_STEP_FRAMES - totalFrames)
    : MAX_STEP_FRAMES - totalFrames;

  for (let f = 0; f < pollLimit; f++) {
    stepFrame(core, shimState, geigerShim, particleIdRef);
    totalFrames++;
    const obs = observe(snap(core), pageState(shimState));
    if (evalCondition(step.success, baseline, obs)) return { frames: totalFrames, done: true };
  }

  const obs = observe(snap(core), pageState(shimState));
  if (evalCondition(step.success, baseline, obs)) return { frames: totalFrames, done: true };

  return { frames: totalFrames, done: false };
}

test('Lab_Walkthrough_Test: all built-in labs complete by Show_Me on 4 seeds', async (t) => {
  const { kernel, memory } = await initKernel();

  for (const labId of LAB_LIST) {
    const pkg = loadPackage(labId);
    const lab = pkg.lab;
    const scene = pkg.scene;
    const layers = pkg.layers ?? {};

    for (const seedOffset of SEEDS) {
      await t.test(`${labId} seed +${seedOffset}`, () => {
        const core = createSimCore(kernel, memory);
        const shimState = {
          tool: 'explore',
          selection: null,
          geigerDet: false,
          geigerTotal: 0,
          actions: new Map(),
          armedElement: 'H',
          armedCharge: 0,
          nextId: 10000,
          source: null,
        };
        const particleIdRef = { id: 50000 };

        applyLayers(core, scene, layers, seedOffset > 0 ? seedOffset : undefined);
        for (let i = 0; i < 5; i++) core.stepOnce();

        // Create geiger shim once the scene box is known
        const s0 = snap(core);
        let geigerShim = null;

        let totalFrames = 0;

        for (const step of lab.steps) {
          // Create geiger shim when detector is placed
          if (step.id === 'detector' || (shimState.geigerDet && !geigerShim)) {
            geigerShim = createGeigerShim(s0.box[0] / 2, s0.box[1] / 2, s0.box);
          }

          const baseline = observe(snap(core), pageState(shimState));

          if (evalCondition(step.success, baseline, baseline)) continue;

          const { frames, done } = runStep(
            core,
            step,
            baseline,
            shimState,
            geigerShim,
            particleIdRef,
          );
          totalFrames += frames;

          // Create geiger shim after detector step completes
          if (step.id === 'detector' && done && !geigerShim) {
            geigerShim = createGeigerShim(s0.box[0] / 2, s0.box[1] / 2, s0.box);
          }

          assert.ok(
            done,
            `${labId} seed +${seedOffset} step "${step.id}": not done after ${frames} frames`,
          );
          assert.ok(
            frames <= MAX_STEP_FRAMES,
            `${labId} seed +${seedOffset} step "${step.id}": exceeded ${MAX_STEP_FRAMES} frames`,
          );
          assert.ok(
            totalFrames <= MAX_LAB_FRAMES,
            `${labId} seed +${seedOffset}: exceeded ${MAX_LAB_FRAMES} total frames at step "${step.id}"`,
          );
        }
      });
    }
  }
});
