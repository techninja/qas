/**
 * Command_Channel `tickle` (subatomic-expansion task 1.9, Req 3.1, 3.6, 3.7,
 * 5.4) on the real vendored wasm: the core maps the atom id to its kernel
 * slot and queues the op with `wasm_tickle`; the op applies at the boundary
 * of the next frame, as `qas_sim --subatomic --tickle <frame>:<slot>:<op>`
 * does by slot. With the Subatomic_Layer off every tickle is `layerOff` and
 * the run is unchanged. The page side (`wasmTickle`) posts one request.
 * Task 1.13: a frame-stamped `subatomic` command switches the layer mid-run
 * as the CLI Commands_File `subatomic` entry does, and the Snapshot header
 * carries the layer state.
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { stateHash } from './simCoreReads.js';
import { decodeSnapshot } from './simProtocol.js';
import { LEDGER_COLUMNS, TICKLE_OPS, TICKLE_RESULTS } from './simCoreCompCmds.js';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { wasmTickle } from '#sim/wasmBridgeCommands.js';
import { subatomicOn, wasmSetSubatomic } from '#sim/wasmBridgeComp.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const BASE = 700; // atom id of scene slot index 0
const SCENE = 'isotope_ch4'; // slot 3 is a D stored at 2.0 u
const hex = (h) => h.toString(16).padStart(16, '0');

/** Worker leg: `isotope_ch4` with the layer `on`, commands by id, stepped to `frames`. */
function workerRun(frames, cmds, on = true) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: SCENE, idBase: BASE });
  if (on) kernel.wasm_set_subatomic(true);
  const results = [];
  for (const cmd of cmds) core.submit(cmd, (v) => results.push(v));
  /** @type {number[][]} */
  const events = [];
  while (core.st.frame < frames) {
    core.submit({ type: 'step', n: 1 });
    events.push(Array.from(kernel.wasm_comp_events()));
  }
  return { hash: core.stateHash(), results, events };
}

/** CLI-loop leg: `[frame, slot, opCode]` queued after `frame` frames, then step. */
function kernelRun(frames, tickles) {
  kernel.wasm_init();
  kernel.wasm_load_scene(SCENE);
  kernel.wasm_set_subatomic(true);
  const codes = [];
  for (let f = 0; f < frames; f++) {
    for (const [at, slot, op] of tickles) if (at === f) codes.push(kernel.wasm_tickle(slot, op));
    kernel.step_frame();
  }
  return { hash: stateHash(kernel), codes };
}

afterEach(() => {
  bridge.client = null;
});

test('op names and result codes follow the kernel enums', () => {
  assert.deepEqual(TICKLE_OPS, ['+e', '-e', '+p', '-p', '+n', '-n']);
  assert.equal(TICKLE_RESULTS.length, 13);
  assert.equal(TICKLE_RESULTS[11], 'unbound');
  assert.equal(TICKLE_RESULTS[12], 'unboundAnion', 'task 3.17');
  kernel.wasm_init();
  kernel.wasm_load_scene(SCENE);
  assert.equal(TICKLE_RESULTS[kernel.wasm_tickle(3, 2)], 'layerOff');
  kernel.wasm_set_subatomic(true);
  assert.equal(TICKLE_RESULTS[kernel.wasm_tickle(3, 6)], 'badOp');
  assert.equal(TICKLE_RESULTS[kernel.wasm_tickle(511, 0)], 'badSlot');
  assert.equal(TICKLE_RESULTS[kernel.wasm_tickle(1, 3)], 'zBelowOne');
  // ¹H + p (²He) is queued since task 3.19 (task 11.4: noNuclide); it breaks up at the boundary.
  assert.equal(TICKLE_RESULTS[kernel.wasm_tickle(1, 2)], 'ok');
  assert.equal(TICKLE_RESULTS[kernel.wasm_tickle(3, 2)], 'ok');
});

test('a tickle by id applies at the stamped frame boundary, as the kernel loop and the CLI by slot', () => {
  const cmds = [
    { type: 'tickle', atFrame: 3, id: BASE + 3, op: '+p' },
    { type: 'tickle', atFrame: 6, id: BASE + 1, op: '+n' },
  ];
  const w = workerRun(10, cmds);
  assert.deepEqual(w.results, ['ok', 'ok']);
  const ref = kernelRun(10, [
    [3, 3, 2],
    [6, 1, 4],
  ]);
  assert.deepEqual(ref.codes, [0, 0]);
  assert.equal(w.hash, ref.hash);
  assert.notEqual(w.hash, kernelRun(10, []).hash, 'the ops change the run');
  // One event each, logged by the step from frame 3 (and 6), stamped with that frame.
  assert.deepEqual(
    w.events.map((e) => e.length),
    [0, 0, 0, 10, 0, 0, 10, 0, 0, 0],
  );
  assert.deepEqual(w.events[3].slice(0, 9), [3, 3, 1, 1, 1, 2, 1, 1, 0]);
  assert.ok(w.events[3][9] < 0, '²H + p releases S_p(³He)');
  assert.deepEqual(w.events[6].slice(0, 9), [6, 1, 1, 0, 1, 1, 1, 1, 0]);
  if (!existsSync(BIN)) return;
  const argv = [SCENE, '10', '--subatomic', '--tickle', '3:3:+p', '--tickle', '6:1:+n'];
  const r = spawnSync(BIN, [...argv, '--no-timing', '--state-hash'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr.trim().split('\n').at(-1), `HASH\t${hex(w.hash)}`, 'CLI vs worker');
});

test('electron ops book the Ionization_Table dE and refuse an unbound anion, as the CLI (task 3.17)', () => {
  const KJ_PER_EV = 96.48533212; // qeq::KJ_PER_EV
  // Slot 1 is an H, slot 5 the Ar, slot 0 the C.
  const cmds = [
    { type: 'tickle', atFrame: 2, id: BASE + 1, op: '+e' },
    { type: 'tickle', atFrame: 2, id: BASE + 1, op: '+e' },
    { type: 'tickle', atFrame: 2, id: BASE + 5, op: '+e' },
    { type: 'tickle', atFrame: 4, id: BASE, op: '-e' },
  ];
  const w = workerRun(6, cmds);
  assert.deepEqual(w.results, ['ok', 'unboundAnion', 'unboundAnion', 'ok'], 'H²⁻ and Ar⁻');
  assert.equal(w.events[2][9], -(0.754203832 * KJ_PER_EV), 'H + e releases EA(H)');
  assert.equal(w.events[4][9], 11.260288 * KJ_PER_EV, 'C − e costs IE(C)');
  if (!existsSync(BIN)) return;
  const ticks = ['2:1:+e', '2:1:+e', '2:5:+e', '4:0:-e'].flatMap((t) => ['--tickle', t]);
  const argv = [SCENE, '6', '--subatomic', ...ticks, '--events', '--no-timing'];
  const r = spawnSync(BIN, argv, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stderr.split('\n');
  const ce = lines.filter((l) => l.startsWith('CE\t')).map((l) => Number(l.split('\t')[10]));
  assert.deepEqual(ce, [w.events[2][9], w.events[4][9]], 'CE dE bit for bit');
  assert.equal(lines.filter((l) => l.endsWith(': unboundAnion')).length, 2, r.stderr);
});

test('the ledger read returns the kernel row, as the CLI LG line bit for bit (task 3.1)', () => {
  assert.equal(LEDGER_COLUMNS.length, 18);
  assert.deepEqual([LEDGER_COLUMNS[3], LEDGER_COLUMNS[9]], ['rest_mass', 'ledger_sum']);
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: SCENE, idBase: BASE });
  /** @type {number[][]} */
  const rows = [];
  const read = () => core.submit({ type: 'ledger' }, (v) => rows.push(v));
  read();
  kernel.wasm_set_subatomic(true);
  read();
  core.submit({ type: 'tickle', atFrame: 2, id: BASE + 3, op: '+p' }, () => {});
  core.submit({ type: 'tickle', atFrame: 2, id: BASE + 1, op: '-e' }, () => {});
  while (core.st.frame < 5) {
    core.submit({ type: 'step', n: 1 });
    read();
  }
  assert.deepEqual([rows[0], rows[1]], [[], []], 'empty while off and before the first frame');
  assert.ok(rows.slice(2).every((r) => r.length === 18));
  // ²H + p moves M(³He) − M(²H) − m_e (≈ 8.997·10¹⁰ kJ/mol with the −e's −m_e·c²); H − e 1312 kJ/mol.
  assert.ok(rows[4][3] > 8.9e10 && rows[4][4] > 1300, 'the ops booked rest mass and ionization');
  assert.equal(rows[3][3], 0, 'booked at the boundary of the step from frame 2');
  if (!existsSync(BIN)) return;
  const argv = [SCENE, '5', '--subatomic', '--tickle', '2:3:+p', '--tickle', '2:1:-e', '--ledger'];
  const r = spawnSync(BIN, [...argv, '--no-timing'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lg = r.stderr.split('\n').filter((l) => l.startsWith('LG\t'));
  const bits = (/** @type {number[]} */ v) =>
    Array.from(new BigUint64Array(Float64Array.from(v).buffer));
  assert.deepEqual(
    lg.map((l) => bits(l.split('\t').slice(2).map(Number))),
    rows.slice(2).map(bits),
  );
});

test('bad ids, op names and invalid ops are rejected; with the layer off nothing changes', () => {
  const bad = [
    { type: 'tickle', atFrame: 2, id: 99999, op: '+e' },
    { type: 'tickle', atFrame: 2, id: BASE + 1, op: 'e' },
    { type: 'tickle', atFrame: 2, id: BASE + 1, op: '-p' },
    { type: 'tickle', atFrame: 2, id: BASE + 1, op: '-n' },
  ];
  const w = workerRun(6, bad);
  assert.deepEqual(w.results, ['badSlot', 'badOp', 'zBelowOne', 'nNegative']);
  assert.equal(w.hash, kernelRun(6, []).hash);
  const plain = workerRun(6, [], false);
  const off = workerRun(6, [{ type: 'tickle', atFrame: 2, id: BASE + 3, op: '+p' }], false);
  assert.deepEqual(off.results, ['layerOff']);
  assert.equal(off.hash, plain.hash);
  assert.ok(off.events.every((e) => e.length === 0));
});

test('a frame-stamped subatomic command switches the layer as the CLI Commands_File entry does', () => {
  const cmds = [
    { type: 'tickle', atFrame: 1, id: BASE + 3, op: '+p' },
    { type: 'subatomic', atFrame: 2, on: true },
    { type: 'tickle', atFrame: 3, id: BASE + 3, op: '+p' },
    { type: 'subatomic', atFrame: 6, on: false },
    { type: 'tickle', atFrame: 7, id: BASE + 1, op: '+n' },
  ];
  const w = workerRun(10, cmds, false);
  assert.deepEqual(w.results, ['layerOff', true, 'ok', false, 'layerOff']);
  assert.equal(w.hash, kernelRun(10, [[3, 3, 2]]).hash, 'as the layer on from the load');
  if (!existsSync(BIN)) return;
  const file = join(mkdtempSync(join(tmpdir(), 'qas-subatomic-')), 'commands.json');
  const bySlot = cmds.map(({ id, ...m }) => (id === undefined ? m : { ...m, slot: id - BASE }));
  writeFileSync(file, JSON.stringify(bySlot));
  const argv = [SCENE, '10', '--commands', file, '--no-timing', '--state-hash'];
  const r = spawnSync(BIN, argv, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.at(-1), `HASH\t${hex(w.hash)}`, 'CLI vs worker');
  assert.equal(lines.filter((l) => l.endsWith(': layerOff')).length, 2, r.stderr);
});

test('the snapshot header carries the layer state; the page shows a pending switch', () => {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: SCENE, idBase: BASE });
  const layer = () => {
    const { len, fill } = core.snapshot();
    const f = new Float64Array(len);
    fill(f);
    return decodeSnapshot(f).subatomic;
  };
  assert.equal(layer(), false);
  core.submit({ type: 'subatomic', on: true });
  assert.equal(layer(), true);
  core.submit({ type: 'loadScene', id: SCENE, idBase: BASE });
  assert.equal(layer(), false, 'a load sets it from the scene again');
  /** @type {any[]} */
  const posted = [];
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  Object.assign(SimState, { subatomic: false, cmdSeq: 0 });
  const seq = wasmSetSubatomic(true);
  assert.deepEqual(posted, [{ type: 'subatomic', on: true, seq }]);
  assert.equal(subatomicOn(), true, 'pending until a Snapshot applies it');
  SimState.cmdSeq = seq;
  assert.equal(subatomicOn(), false, 'then the Snapshot decides');
  SimState.subatomic = true;
  assert.equal(subatomicOn(), true);
  bridge.client = null;
  assert.equal(wasmSetSubatomic(false), null, 'no worker');
});

test('wasmTickle posts one tickle request by atom id; null without a worker', async () => {
  assert.equal(await wasmTickle(42, '+n'), null);
  /** @type {any[]} */
  const posted = [];
  const port = { post: (/** @type {any} */ m) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  const p = wasmTickle(42, '+n');
  assert.ok(p instanceof Promise);
  assert.deepEqual(posted, [{ type: 'tickle', seq: 1, id: 42, op: '+n', rid: 1 }]);
});
