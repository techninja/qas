/**
 * Wasm physics bridge over the Sim_Worker (task 24.7).
 *
 * The kernel runs in `simWorker.js` with its own stepping loop. This module
 * keeps the public functions the rest of the page imports, but each one is
 * now a message through `simClient.js` (applied by the worker at a frame
 * boundary), and `stepPhysicsWasm()` mirrors the newest snapshot into
 * SimState instead of stepping. The page never calls the kernel and never
 * blocks it; a slow render only drops snapshots.
 *
 * Atom ids are the main thread's (SimState.nextId). Scene loads reserve a
 * block of ids (`idBase`); the worker maps ids ↔ kernel slots, so snapshots
 * and Transition_Pairs carry ids and `wasmSlotToId` is the identity.
 *
 * Implementation is split by responsibility: shared state
 * (`wasmBridgeState.js`), page → worker commands (`wasmBridgeCommands.js`),
 * reset/clear (`wasmBridgeLifecycle.js`), the snapshot mirror
 * (`wasmBridgeMirror.js`) and read-only status (`wasmBridgeStatus.js`).
 * This module owns worker start-up and scene loading and re-exports the rest.
 * @module sim/wasmBridge
 */

import SimState from '#store/SimState.js';
import { buildElementTable } from '#sim/elementTable.js';
import { bindControls } from '#sim/wasmBridgeControls.js';
import { createSimClient, workerPort } from '#sim/simClient.js';
import { bridge, dropPending, syncPaused } from '#sim/wasmBridgeState.js';
import { stepPhysicsWasm } from '#sim/wasmBridgeMirror.js';
import { notifyTrackDelivery } from '#sim/snapshotTick.js';
export { createControls, bindControls, wasmControls } from '#sim/wasmBridgeControls.js';
export { createViews, OBS, OBS_LEN, TRANSITION_STRIDE } from '#sim/wasmBridgeViews.js';
export * from '#sim/wasmBridgeCommands.js';
export * from '#sim/wasmBridgeLifecycle.js';
export * from '#sim/wasmBridgeStatus.js';
export { stepPhysicsWasm };

/** Ids reserved per scene load (≥ kernel MAX_ATOMS). */
const ID_BLOCK = 1 << 16;

// ─── Init ─────────────────────────────────────────────────────────────────────

/** Start the Sim_Worker (a node worker_threads Worker outside the browser). */
async function spawnWorker() {
  const url = new URL('./simWorker.js', import.meta.url);
  if (typeof Worker !== 'undefined') return new Worker(url, { type: 'module' });
  const { Worker: NodeWorker } = await import('node:worker_threads');
  const { fileURLToPath } = await import('node:url');
  const wasmPath = fileURLToPath(
    new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url),
  );
  return new NodeWorker(fileURLToPath(url), { workerData: { wasmPath } });
}

/**
 * Start the Sim_Worker once and call `onReady` when its kernel is up.
 * @param {() => void} [onReady]
 * @param {{ onStage?: (key: string) => void, onFail?: (key: string, cause: string) => void }} [hooks]
 *   Boot_Stage reports (canvas-first-ui task 36.1): `worker` when the worker posts `booting`,
 *   `kernel` when it is ready, and the failed stage (`worker`, `kernel`, or `scene` when
 *   `onReady` throws) with its cause.
 */
export async function initWasm(onReady, hooks = {}) {
  if (bridge.client) {
    await bridge.client.ready;
    onReady?.();
    return;
  }
  let stage = 'worker';
  const onStage = (/** @type {string} */ key) => {
    if (key === 'worker') stage = 'kernel';
    hooks.onStage?.(key);
  };
  try {
    const client = createSimClient(workerPort(await spawnWorker()), { onStage });
    bridge.client = client;
    client.onTracks(notifyTrackDelivery); // every Snapshot's tracks, none skipped (task 3.28)
    bindControls(client.kernelProxy(), {
      step: () => {
        syncPaused();
        client.step(1);
      },
      isPaused: () => SimState.paused,
      morseScale: () => SimState.morseScale ?? 1.0,
      setSpeed: (m) => client.setSpeed(m),
      rates: () => ({
        stepsPerSec: SimState.simStepsPerSec ?? 0,
        renderFps: bridge.rates.renderFps,
      }),
    });
    const status = await client.ready;
    bridge.ready = true;
    console.info(
      `[wasmBridge] Sim_Worker ready ✅ config=${status.config} transport=${globalThis.crossOriginIsolated ? 'SharedArrayBuffer' : 'postMessage'}`,
    );
    onStage('worker'); // a no-op after `booting`; a ready worker has started either way
    onStage('kernel');
    stage = 'scene';
    onReady?.();
  } catch (e) {
    console.error('[wasmBridge] Sim_Worker failed to start:', e?.message ?? e);
    hooks.onFail?.(stage, e?.message ?? String(e));
  }
}

// ─── Scene loader ──────────────────────────────────────────────────────────────

/**
 * Load a built-in scene by id in the worker, mirror its first snapshot, and
 * empty the Selection.
 * @param {string} id  Scene id (e.g. 'knallgas')
 * @param {{ sparkAt?: number, autoSpark?: boolean, seed?: number }} [opts]  Arm the scene's
 *   ignition to fire after `sparkAt` frames, or at the catalog frame with
 *   `autoSpark` (applied in the worker, like `qas_sim --spark-at`); `seed`
 *   replaces the catalog layout seed (`qas_sim --seed`).
 * @returns {Promise<object|null>}  Scene meta or null
 */
export async function wasmLoadScene(id, opts = {}) {
  if (!bridge.ready) return null;
  SimState.atoms = [];
  SimState.bonds = [];
  dropPending();
  const idBase = SimState.nextId;
  SimState.nextId += ID_BLOCK;
  const r = await bridge.client.request('loadScene', {
    id,
    idBase,
    // G1 (Req 20.2): the elements.js table equals the kernel's EL_TABLE.
    elementTable: buildElementTable(),
    sparkAt: opts.sparkAt,
    autoSpark: Boolean(opts.autoSpark),
    seed: opts.seed,
  });
  if (!r?.ok) {
    console.warn('[wasmBridge] unknown scene id:', id);
    return null;
  }
  const meta = r.meta;
  console.info(
    `[wasmBridge] wasmLoadScene ${id}: ${meta.n_atoms} atoms, bath ${meta.bath_temp} K, γ ${meta.gamma}, ` +
      `${meta.width_pm}×${meta.height_pm}×${meta.depth_pm} pm`,
  );
  bridge.lastSeq = -1;
  stepPhysicsWasm();
  // A new scene starts with an empty Selection (canvas-first-ui task 19.11):
  // a preselected atom made the first tap on it a no-op (Req 5.1, 5.2).
  SimState.selectedAtomId = null;
  SimState.selectedMoleculeIds = new Set();
  return meta;
}
