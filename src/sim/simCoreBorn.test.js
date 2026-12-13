/**
 * Kernel-born atoms on the Sim_Worker and the page (subatomic-expansion task
 * 3.21, Req 31.1) on the real vendored wasm: a thermal proton or α that the
 * kernel turns into an atom gets the page id `BORN_ID_BASE + particle id`
 * right after its step, so the Snapshot lists it by that id, the page mirror
 * creates its record (H or He, with its composition), id Commands reach it,
 * a removal frees its slot for the next one, and a load starts again.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from '#sim/simCore.js';
import { BORN_ID_BASE } from '#sim/simCoreState.js';
import { ATOM_F, ATOM_STRIDE, decodeSnapshot } from '#sim/simProtocol.js';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { stepPhysicsWasm } from '#sim/wasmBridgeMirror.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const BASE = 300;
const SLOW = { x: 1700, y: 200, z: 0, dx: 0.6, dy: 0.8, dz: 0, ke: 2.53e-5 };

/** The core's next snapshot, decoded. */
function snap(core) {
  const { len, fill } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  return decodeSnapshot(buf);
}
/** The reply of one command. */
function ask(core, cmd) {
  /** @type {any} */
  let v;
  core.submit(cmd, (r) => (v = r));
  return v;
}
const ids = (s) => Array.from({ length: s.nAtoms }, (_, k) => s.atoms[k * ATOM_STRIDE + ATOM_F.ID]);

test('a stopped proton and α become atoms whose ids the Snapshot and the page mirror carry', () => {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: BASE });
  ask(core, { type: 'rangeScale', scale: 0 }); // the medium off (task 3.27): the 1 eV proton flies on
  const spawned = [
    ask(core, { type: 'particle', kind: 'proton', ...SLOW }),
    ask(core, { type: 'particle', kind: 'alpha', ...SLOW, x: 1500 }),
    ask(core, { type: 'particle', kind: 'proton', ...SLOW, y: 300, ke: 1e-3 }),
  ];
  assert.deepEqual(spawned, [0, 1, 2]);
  core.submit({ type: 'step', n: 1 });
  const P0 = BORN_ID_BASE;
  assert.deepEqual(ask(core, { type: 'bornAtoms' }), [
    [7, 0, P0],
    [8, 1, P0 + 1],
  ]);
  const s = snap(core);
  assert.deepEqual(
    ids(s).slice(5),
    [BASE + 5, BASE + 6, P0, P0 + 1],
    'the next free slots, by page id',
  );
  assert.equal(s.nParticles, 1, 'the 1 eV proton flies on');
  // The page mirror makes their records from the Snapshot.
  Object.assign(SimState, { atoms: [], bonds: [] });
  Object.assign(bridge, { client: { latest: () => s, pause() {} }, ready: true, lastSeq: -1 });
  assert.equal(stepPhysicsWasm(), true);
  const [h, he] = [P0, P0 + 1].map((id) => SimState.atoms.find((a) => a.id === id));
  assert.deepEqual(
    [h.symbol, h.comp.z, h.comp.n, h.comp.ne, h.comp.net, h.charge],
    ['H', 1, 0, 0, 1, 1],
  );
  assert.deepEqual(
    [he.symbol, he.comp.z, he.comp.n, he.comp.ne, he.comp.net, he.neutrons],
    ['He', 2, 2, 0, 2, 2],
  );
  assert.equal(SimState.atoms.length, 9);
  // An id Command reaches the H⁺: + e makes it neutral H at the next boundary.
  assert.equal(ask(core, { type: 'tickle', id: P0, op: '+e' }), 'ok');
  core.submit({ type: 'step', n: 1 });
  const s2 = snap(core);
  assert.equal(s2.comp[7 * 5 + 2], 1, 'slot 7 has its electron');
  // A removal by id frees slot 8; the next stopped proton takes it with its own id.
  assert.equal(ask(core, { type: 'removeAtom', id: P0 + 1 }), true);
  assert.equal(ask(core, { type: 'particle', kind: 'proton', ...SLOW }), 3);
  core.submit({ type: 'step', n: 1 });
  assert.deepEqual(ask(core, { type: 'bornAtoms' }), [
    [7, 0, P0],
    [8, 3, P0 + 3],
  ]);
  assert.equal(core.idToSlot.has(P0 + 1), false);
  // A load starts again: the scene's atoms only, and the next born atom is particle 0's.
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: BASE });
  assert.deepEqual([ask(core, { type: 'bornAtoms' }), core.st.born], [[], 0]);
  ask(core, { type: 'particle', kind: 'proton', ...SLOW });
  core.submit({ type: 'step', n: 1 });
  assert.deepEqual(ids(snap(core)).slice(7), [P0]);
  /** @type {string[]} */
  let logged = [];
  core.submit({ type: 'eventLog' }, (v) => (logged = v.map((/** @type {any} */ e) => e.cmd.type)));
  assert.ok(!logged.includes('bornAtoms'), 'the read is not logged');
});

after(() => {
  Object.assign(bridge, { client: null, ready: false, obs: null, lastSeq: -1, lastEpoch: -1 });
  Object.assign(SimState, { atoms: [], bonds: [] });
});
