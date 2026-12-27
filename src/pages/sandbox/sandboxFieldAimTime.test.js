/**
 * Slingshot aim pause (canvas-first-ui task 19.5): for every run state before
 * an aim (running or paused, each speed including max) the aim pauses the
 * sim, saves the run state once, and the restore sends the saved speed and
 * then the saved paused flag; and in the real kernel an `impulse` sent while
 * the sim is paused for the aim applies at the frame where the sim resumes,
 * exactly as the same impulse stamped with that frame.
 * **Validates: Requirements 8.2, 8.6, 8.10**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as kernel from '../../vendor/wasm-kernel/wasm_kernel.js';
import SimState from '#store/SimState.js';
import { createSimCore } from '#sim/simCore.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import {
  isAimPaused,
  pauseForAim,
  restoreAfterAim,
  savedRunState,
} from '#pages/sandbox/sandboxFieldAimTime.js';

/** @type {any[]} */
let posted;

/** The bridge stub, in run state `paused` (the worker told so). @param {boolean} paused */
function attach(paused) {
  posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  Object.assign(bridge, { sentPaused: paused });
  SimState.paused = paused;
}

beforeEach(() => attach(false));
afterEach(() => {
  restoreAfterAim();
  bridge.client = null;
  Object.assign(bridge, { sentPaused: false });
  SimState.paused = false;
});

test('pause for the aim, then restore the speed and the paused flag, for every prior run state', () => {
  for (const paused of [false, true]) {
    for (const speed of [0.25, 1, 4, Infinity]) {
      attach(paused);
      Object.assign(SimState, { simSpeed: speed, timeScale: 0.7 });
      assert.equal(pauseForAim(), true);
      assert.deepEqual([isAimPaused(), SimState.paused], [true, true]);
      assert.deepEqual(savedRunState(), { paused, speed, timeScale: 0.7 });
      assert.deepEqual(posted, paused ? [] : [{ type: 'pause', on: true }]);
      SimState.simSpeed = 0; // a later Snapshot while paused: the saved run state is kept
      assert.equal(pauseForAim(), false, 'saved once per aim');
      assert.deepEqual(savedRunState(), { paused, speed, timeScale: 0.7 });
      posted.length = 0;
      SimState.timeScale = 1;
      assert.equal(restoreAfterAim(), true);
      const value = Number.isFinite(speed) ? speed : null;
      const resume = paused ? [] : [{ type: 'pause', on: false }];
      assert.deepEqual(
        posted,
        [{ type: 'speed', value }, ...resume],
        'speed first, then the run state',
      );
      assert.deepEqual([SimState.paused, SimState.timeScale, isAimPaused()], [paused, 0.7, false]);
      assert.equal(restoreAfterAim(), false, 'nothing left to restore');
    }
  }
});

const WASM = new URL('../../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url);
const out = kernel.initSync({ module: readFileSync(WASM) });
const ID0 = 1;

/** A kernel core with mol_h2o at id base ID0. */
function water() {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'mol_h2o', idBase: ID0 });
  return core;
}

test('an impulse sent while paused for the aim applies at the frame the sim resumes', () => {
  const kick = { type: 'impulse', id: ID0, dvx: 3, dvy: -1 };
  // One kernel instance: each run finishes (and is hashed) before the next loads the scene.
  // As the aim does: run, pause, send the impulse, resume.
  const aimed = water();
  aimed.submit({ type: 'step', n: 10 });
  aimed.submit({ type: 'pause', on: true });
  const frame = aimed.st.frame;
  aimed.submit(kick);
  assert.equal(aimed.st.frame, frame, 'no frame advances while paused');
  aimed.submit({ type: 'pause', on: false });
  aimed.submit({ type: 'step', n: 20 });
  const aimedHash = aimed.stateHash();
  // The same impulse frame-stamped for that frame, and no impulse.
  const stamped = water();
  stamped.submit({ ...kick, atFrame: frame });
  stamped.submit({ type: 'step', n: 30 });
  const stampedHash = stamped.stateHash();
  const none = water();
  none.submit({ type: 'step', n: 30 });
  assert.equal(aimedHash, stampedHash, 'the kick applies at the resumed frame');
  assert.notEqual(aimedHash, none.stateHash(), 'the kick is not lost');
});
