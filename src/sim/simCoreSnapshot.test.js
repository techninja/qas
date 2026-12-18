/**
 * External_Work rides the snapshot (canvas-first-ui task 2.2): the worker
 * copies the kernel's whole Observables block, the decoder keeps the atom
 * records aligned after it, and the page mirror exposes it through
 * `wasmObs()` / `wasmExtWork()` and the snapshot tick. Runs the real
 * vendored wasm.
 * The Bath_Read (subatomic-expansion task 15.23, design Component 33): every
 * Snapshot carries `wasm_get_bath_temp()` in `H.BATH_T`, NaN from a build
 * without it, and the page mirrors it as `SimState.kernelBathTemp`.
 * **Validates: Requirements 10.1, 10.2, 10.3, 10.4** (and subatomic-expansion 63.2, 63.4–63.6, 63.8, 63.10)
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from '#sim/simCore.js';
import { decodeSnapshot, ATOM_F, OBS_LEN, OBS_EXT_WORK, VERSION } from '#sim/simProtocol.js';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { stepPhysicsWasm } from '#sim/wasmBridgeMirror.js';
import { wasmObs, wasmExtWork } from '#sim/wasmBridgeStatus.js';
import { OBS } from '#sim/wasmBridgeViews.js';
import { onSnapshot } from '#sim/snapshotTick.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const ID0 = 500;

/** Build and decode the core's next snapshot. */
function snap(core) {
  const { len, fill } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  return decodeSnapshot(buf);
}
/** Live kernel Observables. */
const kernelObs = () => new Float64Array(out.memory.buffer, kernel.obs_ptr(), OBS_LEN).slice();

/** Knallgas loaded at id base ID0 and stepped `n` frames. */
function loaded(n) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: ID0 });
  core.submit({ type: 'step', n });
  return core;
}

/** Trap the first atom toward the box centre (kernel export, as the worker will). */
function trapFirst(core, s) {
  const slot = core.idToSlot.get(ID0);
  assert.equal(kernel.wasm_set_trap(0, slot, 0.5, 1.5, s.box[0] / 2, s.box[1] / 2), true);
}

test('the snapshot carries the whole kernel Observables block', () => {
  const s = snap(loaded(5));
  assert.equal(s.obs.length, OBS_LEN);
  assert.deepEqual([...s.obs], [...kernelObs()]);
  assert.equal(s.obs[OBS_EXT_WORK], 0, 'no External_Work without traps or impulses');
  assert.equal(s.atoms[ATOM_F.ID], ID0, 'atom records start right after the Observables');
});

test('External_Work follows a trap into the snapshot and resets on scene load', () => {
  const core = loaded(2);
  trapFirst(core, snap(core));
  core.submit({ type: 'step', n: 20 });
  const w = snap(core).obs[OBS_EXT_WORK];
  assert.ok(Number.isFinite(w) && w !== 0, `External_Work ${w}`);
  assert.equal(w, kernelObs()[OBS_EXT_WORK]);
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: ID0 });
  assert.equal(snap(core).obs[OBS_EXT_WORK], 0, 'scene load resets External_Work');
});

test('the page mirror exposes External_Work through wasmObs and wasmExtWork', () => {
  assert.equal(wasmExtWork(), null, 'null before the bridge is ready');
  const core = loaded(2);
  trapFirst(core, snap(core));
  core.submit({ type: 'step', n: 10 });
  let latest = snap(core);
  bridge.client = { latest: () => latest, pause() {} };
  bridge.ready = true;
  bridge.lastSeq = -1;
  assert.equal(stepPhysicsWasm(), true);
  const obs = wasmObs();
  assert.equal(obs.length, OBS_LEN);
  assert.deepEqual([...obs], [...latest.obs]);
  assert.ok(wasmExtWork() !== 0 && wasmExtWork() === obs[OBS.EXT_WORK]);
  // The next snapshot replaces the cached value.
  core.submit({ type: 'step', n: 10 });
  latest = { ...snap(core), seq: 1 };
  assert.equal(stepPhysicsWasm(), true);
  assert.equal(wasmExtWork(), kernelObs()[OBS_EXT_WORK]);
});

test('the snapshot tick runs once per fresh Snapshot, so the Energy_Readout follows it and its reset', () => {
  /** External_Work seen by a snapshot-tick listener, as the Energy_Readout reads it. */
  const seen = [];
  const off = onSnapshot(() => seen.push(wasmExtWork()));
  try {
    const core = loaded(2);
    trapFirst(core, snap(core));
    core.submit({ type: 'step', n: 10 });
    let latest = { ...snap(core), seq: 7, epoch: 1 };
    bridge.client = { latest: () => latest, pause() {} };
    bridge.ready = true;
    assert.equal(stepPhysicsWasm(), true);
    assert.equal(stepPhysicsWasm(), false, 'no new Snapshot');
    assert.deepEqual(seen, [latest.obs[OBS.EXT_WORK]], 'one call, after the mirror');
    assert.ok(seen[0] !== 0);
    core.submit({ type: 'loadScene', id: 'knallgas', idBase: ID0 }); // scene load: a new epoch
    latest = { ...snap(core), seq: 0, epoch: 2 };
    assert.equal(stepPhysicsWasm(), true);
    assert.deepEqual(seen.slice(1), [0], 'scene load resets the readout to 0');
  } finally {
    off();
  }
});

/** Load catalog scene `id` into a core on `wasm` (sparkAt / autoSpark as the page sends them). */
function scene(id, opts = {}, wasm = kernel) {
  const core = createSimCore(wasm, () => out.memory);
  core.submit({ type: 'loadScene', id, idBase: ID0, ...opts });
  return core;
}
/** Step `n` frames, then the Snapshot's Bath_Target, checked against the Bath_Read in the same state. */
function bathAfter(core, n) {
  core.submit({ type: 'step', n });
  const s = snap(core);
  assert.equal(s.bathTemp, kernel.wasm_get_bath_temp(), 'the Snapshot carries the Bath_Read');
  return s.bathTemp;
}
/** Mirror Snapshot `s` into SimState as the page does; returns `SimState.kernelBathTemp`. */
function mirrored(s) {
  Object.assign(bridge, { client: { latest: () => s, pause() {} }, ready: true, lastSeq: -1 });
  assert.equal(stepPhysicsWasm(), true);
  return SimState.kernelBathTemp;
}

test('Bath_Read: peroxide_decomp stays at its 220 K bath past its frame-10 ignition (task 15.23)', () => {
  const core = scene('peroxide_decomp', { sparkAt: 10 });
  assert.equal(bathAfter(core, 0), 220, 'at load');
  assert.equal(bathAfter(core, 15), 220, 'past frame 10: the Thermal_Ignition is a discharge');
  assert.equal(mirrored(snap(core)), 220);
});

test('Bath_Read: methane_burn_3d reads 1500 K, 3000 K once its pulse fires, then a bath Command', () => {
  const core = scene('methane_burn_3d', { autoSpark: true });
  assert.equal(bathAfter(core, 10), 1500, 'frames 0–9, before the pulse');
  assert.equal(bathAfter(core, 2), 3000, 'the Thermal_Pulse at frame 10');
  assert.equal(mirrored(snap(core)), 3000, 'SimState.kernelBathTemp');
  core.submit({ type: 'bath', t: 800 });
  assert.equal(bathAfter(core, 1), 800, 'the bath Command ends the pulse');
  assert.deepEqual([SimState.bathTemp, SimState.targetBathTemp], [298, 298], 'the page control values are not the mirror'); // prettier-ignore
});

test('Bath_Read: a Wasm_Build without the getter writes NaN, and the page mirrors NaN', () => {
  const stale = { ...kernel, wasm_get_bath_temp: undefined };
  const s = snap(scene('methane_burn_3d', {}, stale));
  assert.deepEqual([s.version, s.nAtoms > 0], [VERSION, true]);
  assert.ok(Number.isNaN(s.bathTemp), `bathTemp ${s.bathTemp}`);
  assert.ok(Number.isNaN(mirrored(s)));
});

after(() => {
  Object.assign(bridge, { client: null, ready: false, obs: null, lastSeq: -1, lastEpoch: -1 });
});
