/**
 * Sim_Worker core, client and worker (task 24.7): message protocol,
 * snapshot sequencing, and deterministic application of timestamped events
 * at frame boundaries. Runs the real vendored wasm, in this thread for the
 * core and in `worker_threads` for the worker module.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { createSimClient, workerPort } from './simClient.js';
import { decodeSnapshot, ATOM_STRIDE } from './simProtocol.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const WORKER = fileURLToPath(new URL('./simWorker.js', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const newCore = () => createSimCore(kernel, () => out.memory);

/** Run knallgas for `frames`, firing the spark as a command at frame 10, stepping in chunks. */
function run(chunks, frames = 40) {
  const core = newCore();
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: 100 });
  core.submit({ type: 'fireIgnition', atFrame: 10 });
  let k = 0;
  while (core.st.frame < frames) {
    const n = Math.min(chunks[k++ % chunks.length], frames - core.st.frame);
    core.submit({ type: 'step', n });
  }
  return core.stateHash();
}

test('timestamped events give the same step sequence however the frames are batched', () => {
  const a = run([1]);
  assert.equal(run([7, 3]), a);
  assert.equal(run([40]), a);
  // Without the event the sequence differs (the spark is really applied).
  const core = newCore();
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: 1 });
  core.submit({ type: 'step', n: 40 });
  assert.notEqual(core.stateHash(), a);
});

test(
  'atFrame commands apply after N frames, before frame N+1 (qas_sim --spark-at)',
  { skip: !existsSync(BIN) && 'qas_sim not built' },
  () => {
    const cli = spawnSync(
      BIN,
      ['knallgas', '40', '--spark-at', '10', '--state-hash', '--no-timing'],
      { encoding: 'utf8' },
    )
      .output.join('')
      .match(/HASH\t(\w+)/)[1];
    assert.equal(run([5]), cli);
  },
);

test('commands use atom ids; the core maps them to kernel slots', () => {
  const core = newCore();
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: 500 }, (r) => assert.equal(r.ok, true));
  const snap = decodeSnapshot(fill(core));
  const ids = [];
  for (let k = 0; k < snap.nAtoms; k++) ids.push(snap.atoms[k * ATOM_STRIDE]);
  assert.equal(ids[0], 500);
  assert.equal(ids.at(-1), 500 + snap.nAtoms - 1);
  let slot;
  core.submit(
    { type: 'addAtom', id: 9999, x: 100, y: 100, z: 0, mass: 1, el: 0 },
    (s) => (slot = s),
  );
  assert.equal(core.idToSlot.get(9999), slot);
  core.submit({ type: 'removeAtom', id: 9999 }, (ok) => assert.equal(ok, true));
  assert.equal(core.idToSlot.has(9999), false);
  assert.throws(() => core.submit({ type: 'nope' }), /unknown sim command/);
});

test('loadScene starts a new epoch and resets the frame; pauseAt stops on the frame', () => {
  const core = newCore();
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: 1 });
  const e = core.st.epoch;
  core.submit({ type: 'pauseAt', frame: 3 });
  for (let k = 0; k < 10 && !core.st.paused; k++) core.stepOnce();
  assert.equal(core.st.frame, 3);
  assert.equal(core.st.paused, true);
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: 1 });
  assert.equal(core.st.epoch, e + 1);
  assert.equal(core.st.frame, 0);
});

test('clear empties the field, starts a new epoch at frame 0 and keeps the box', () => {
  const core = newCore();
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: 1 });
  core.submit({ type: 'step', n: 20 });
  const { epoch, box } = { epoch: core.st.epoch, box: core.st.box.slice() };
  core.submit({ type: 'clear' }, (ok) => assert.equal(ok, true));
  const snap = decodeSnapshot(fill(core));
  assert.equal(snap.nAtoms, 0);
  assert.equal(snap.nBonds, 0);
  assert.equal(snap.frame, 0);
  assert.equal(snap.epoch, epoch + 1);
  assert.deepEqual(snap.box, box);
  assert.deepEqual(core.products(), {});
  // Atoms added after a clear are simulated in the kept box.
  core.submit({ type: 'addAtom', id: 7, x: 100, y: 100, z: 0, mass: 1, el: 0 });
  core.submit({ type: 'step', n: 2 });
  assert.equal(decodeSnapshot(fill(core)).nAtoms, 1);
});

test(
  'worker: clear over the protocol drops older snapshots and products',
  { timeout: 30000 },
  async () => {
    const w = new Worker(WORKER, { workerData: { wasmPath: WASM } });
    const c = createSimClient(workerPort(w), { onError: () => {} });
    try {
      await c.ready;
      await c.request('loadScene', { id: 'knallgas', idBase: 1 });
      // 16×, not max: at max speed node's worker_threads delivers parent
      // messages late (~8 s) behind the MessageChannel loop (browser: ~45 ms).
      c.setSpeed(16);
      await new Promise((res) => setTimeout(res, 100));
      assert.ok(c.latest().nAtoms > 0);
      c.pause(true);
      await c.request('clear');
      const s = c.latest();
      assert.equal(s.nAtoms, 0, 'the snapshot after clear is empty');
      assert.equal(s.epoch, c.epoch());
      assert.equal(s.frame, 0);
      assert.deepEqual(await c.request('products'), {});
      await new Promise((res) => setTimeout(res, 300));
      assert.deepEqual(c.stats().products, {});
      assert.equal(c.latest().nAtoms, 0, 'no stale atoms come back');
    } finally {
      c.terminate();
    }
  },
);

/** @param {ReturnType<typeof createSimCore>} core */
function fill(core) {
  const { len, fill: f } = core.snapshot();
  const buf = new Float64Array(len);
  f(buf);
  return buf;
}

for (const shared of [true, false]) {
  test(
    `worker: free-running loop, replies, snapshots (${shared ? 'SharedArrayBuffer' : 'postMessage'})`,
    { timeout: 30000 },
    async () => {
      const w = new Worker(WORKER, { workerData: { wasmPath: WASM } });
      const c = createSimClient(workerPort(w), { shared, onError: () => {} });
      try {
        const st = await c.ready;
        assert.ok(st.configs.includes('baseline'));
        c.pause(true);
        const r = await c.request('loadScene', { id: 'knallgas', idBase: 1 });
        assert.equal(r.ok, true);
        // Snapshots of the previous epoch are ignored; this one is the loaded scene at frame 0.
        const s0 = c.latest();
        assert.equal(s0?.frame, 0);
        assert.equal(s0.nAtoms, r.nAtoms);
        // Hash at frame 40 with the spark at 10, while the loop runs free at max speed.
        const h = c.request('hash', {}, { atFrame: 40 });
        c.request('spark', {}, { atFrame: 10 });
        c.send('pauseAt', { frame: 60 });
        c.setSpeed(Infinity);
        c.pause(false);
        assert.equal(await h, run([1]));
        await new Promise((res) => setTimeout(res, 300));
        const s = c.latest();
        assert.equal(s.frame, 60);
        assert.equal(s.paused, true);
        assert.equal(c.shared(), shared);
        const seqA = s.seq;
        assert.equal(await c.step(2), 62);
        await new Promise((res) => setTimeout(res, 50));
        assert.ok(c.latest().seq > seqA, 'a step while paused publishes a new snapshot');
      } finally {
        c.terminate();
      }
    },
  );
}

// subatomic-expansion task 3.28: the page reads only the newest Snapshot, but every Snapshot's
// track vertices reach `onTracks`, in order and numbered without a gap, whatever the transport.
for (const shared of [true, false]) {
  test(
    `worker: every Snapshot's track vertices reach onTracks (${shared ? 'SharedArrayBuffer' : 'postMessage'})`,
    { timeout: 30000 },
    async () => {
      const w = new Worker(WORKER, { workerData: { wasmPath: WASM } });
      const c = createSimClient(workerPort(w), { shared, onError: () => {} });
      try {
        await c.ready;
        c.pause(true);
        await c.request('loadScene', { id: 'atom_builder', idBase: 1 });
        /** @type {any[]} */
        const got = [];
        c.onTracks((d) => got.push(d));
        for (let k = 0; k < 40; k++) {
          const p = k % 2 ? { kind: 'electron', ke: 100 } : { kind: 'alpha', ke: 5000 };
          const at = { x: 300, y: 300 + 15 * k, z: 0, dx: 1, dy: 0.05, dz: 0 };
          c.send('particle', { ...p, ...at }, { atFrame: 3 * k });
        }
        c.send('pauseAt', { frame: 130 });
        c.setSpeed(Infinity);
        c.pause(false);
        for (let i = 0; i < 200 && c.latest()?.frame !== 130; i++)
          await new Promise((res) => setTimeout(res, 20));
        await c.step(1); // published, and its delivery posted, before the reply
        const info = await c.request('trackInfo');
        const verts = got.reduce((s, d) => s + d.nTrackVerts, 0);
        assert.ok(got.length > 0 && verts > 200, `${got.length} deliveries, ${verts} vertices`);
        assert.deepEqual(
          got.map((d) => d.n),
          got.map((_, i) => i),
          'numbered without a gap',
        );
        assert.ok(got.every((d) => d.epoch === c.epoch() && d.trackVerts.length === 6 * d.nTrackVerts)); // prettier-ignore
        assert.equal(verts, info.verts - info.vertOverflow - info.snapshotDropped[0], 'none lost');
      } finally {
        c.terminate();
      }
    },
  );
}
