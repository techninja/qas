/**
 * The worker `addAtomZ` command (subatomic-expansion task 13.3, Req 41.1–41.5,
 * 41.8) on the real vendored Wasm_Build: ²⁹⁴Og placed by Z with the layer on
 * (atom_builder) and off (knallgas) is an Unsupported_Element with its
 * composition in the Snapshot under its page id; sodium by Z with N omitted
 * steps as the `addAtom` sodium (Req 41.6); every refusal is named with
 * nothing placed; a stamped placement applies at its frame boundary, is
 * logged in the Commands_File spelling and replays on `qas_sim --commands`
 * with the worker's hash, compositions and slots; `wasmAddAtomZ` posts one
 * request and keeps the page atom pending.
 * **Validates: Requirements 41.1, 41.2, 41.3, 41.4, 41.5, 41.8**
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
import { Z_PLACEMENT_RESULTS, zPlacementEntries, zPlacementEntry } from './simCoreAddAtomZ.js';
import { TICKLE_RESULTS } from './simCoreCompCmds.js';
import { KERNEL_SYMBOLS } from './simCoreReads.js';
import { ATOM_STRIDE, COMP_STRIDE, decodeSnapshot } from './simProtocol.js';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { wasmAddAtomZ } from '#sim/wasmBridgeCommands.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const hex = (/** @type {bigint} */ h) => h.toString(16).padStart(16, '0');
const OG = { protons: 118, neutrons: 176, x: 900, y: 600, z: 0 };

/** `scene` on a fresh core; `ask` submits and returns the reply. */
function loaded(scene) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: scene, idBase: 700 });
  /** @param {object} m */
  const ask = (m) => {
    /** @type {any} */
    let r;
    core.submit(m, (v) => (r = v));
    return r;
  };
  return { core, ask };
}

/** `[z, n, ne, net, flags]` of every active slot, by slot. */
function compBySlot() {
  const [slots, rows] = [Array.from(kernel.get_active_slots()), kernel.get_composition()];
  return new Map(slots.map((s, k) => [s, Array.from(rows.slice(k * COMP_STRIDE, (k + 1) * COMP_STRIDE))])); // prettier-ignore
}

afterEach(() => {
  bridge.client = null;
});

test('result names follow the kernel codes', () => {
  assert.deepEqual(Z_PLACEMENT_RESULTS.slice(0, 13), TICKLE_RESULTS);
  assert.deepEqual([3, 4, 6, 7, 8, 11, 12, 13, 14].map((c) => Z_PLACEMENT_RESULTS[c]), ['zBelowOne', 'zAboveMax', 'neNegative', 'neOverflow', 'noNuclide', 'unbound', 'unboundAnion', 'noFreeSlot', 'badInput']); // prettier-ignore
  assert.deepEqual(zPlacementEntry({ id: 3, protons: 54, x: 1, y: 2, seq: 9, rid: 4 }), {
    type: 'addAtom',
    protons: 54,
    neutrons: -1,
    x: 1,
    y: 2,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    charge: 0,
    tEff: 298,
    id: 3,
  });
});

test('²⁹⁴Og by Z is an Unsupported_Element in the Snapshot, layer on or off', () => {
  for (const [scene, on] of [
    ['atom_builder', true],
    ['knallgas', false],
  ]) {
    const { core, ask } = loaded(scene);
    const n = kernel.get_n_atoms();
    assert.equal(kernel.wasm_get_subatomic(), on, scene);
    assert.deepEqual(ask({ type: 'addAtomZ', id: 5000, ...OG, vx: 0.1 }), { slot: n, code: 0 });
    assert.equal(core.slotToId.get(n), 5000);
    const { len, fill } = core.snapshot();
    const f = new Float64Array(len);
    fill(f);
    const snap = decodeSnapshot(f);
    const k = snap.nAtoms - 1;
    assert.equal(snap.atoms[k * ATOM_STRIDE], 5000, 'the page id');
    const comp = Array.from(snap.comp.slice(k * COMP_STRIDE, (k + 1) * COMP_STRIDE));
    assert.deepEqual(
      [...comp.slice(0, 4), comp[4] & 1],
      [118, 176, 118, 0, 1],
      `${scene}: ${comp}`,
    );
    assert.equal(
      KERNEL_SYMBOLS[snap.atoms[k * ATOM_STRIDE + 1]],
      'Ne',
      'the Unsupported_Element host row',
    );
    assert.equal(kernel.wasm_get_subatomic(), on, 'the layer is not switched');
  }
});

test('sodium by Z with N omitted steps as the addAtom sodium (Req 41.6)', () => {
  const run = (/** @type {object} */ cmd) => {
    const { core, ask } = loaded('atom_builder');
    const r = ask(cmd);
    core.submit({ type: 'step', n: 20 });
    return { r, hash: core.stateHash(), comp: [...compBySlot()] };
  };
  const at = { id: 900, x: 300, y: 300, z: 0, vx: 0.2, charge: 1 };
  const byZ = run({ type: 'addAtomZ', ...at, protons: 11 });
  const byEl = run({ type: 'addAtom', ...at, el: KERNEL_SYMBOLS.indexOf('Na'), mass: 22.99 });
  assert.deepEqual(byZ.r, { slot: byEl.r, code: 0 });
  assert.equal(hex(byZ.hash), hex(byEl.hash));
  assert.deepEqual(byZ.comp, byEl.comp);
});

test('every refusal is named and places nothing', () => {
  const { core, ask } = loaded('atom_builder');
  const [n, hash] = [kernel.get_n_atoms(), core.stateHash()];
  const at = { id: 1, x: 500, y: 500, z: 0 };
  const cases = [
    [{ protons: 0 }, 3],
    [{ protons: 119 }, 4],
    [{ protons: 1, charge: 2 }, 6],
    [{ protons: 118, charge: -200 }, 7],
    [{ protons: 1, neutrons: 10 }, 8],
    [{ protons: 1, neutrons: 3 }, 11],
    [{ protons: 7, charge: -1 }, 12],
    [{ protons: 18, charge: -1 }, 12],
    [{ protons: 17, charge: -2 }, 12],
    [{ protons: 1, x: NaN }, 14],
    [{ protons: 1, tEff: Infinity }, 14],
    [{ protons: 1, neutrons: -2 }, 14],
    [{ protons: 1.5 }, 14],
    [{ protons: -1 }, 14],
    [{ protons: 1, charge: 0.5 }, 14],
    [{}, 14],
  ];
  const replies = cases.map(([m]) => ask({ type: 'addAtomZ', ...at, ...m }));
  assert.deepEqual(
    replies,
    cases.map(([, code]) => ({ slot: -1, code })),
  );
  assert.equal(kernel.get_n_atoms(), n);
  assert.equal(core.stateHash(), hash);
  assert.equal(core.slotToId.has(n), false);
  // A full box: every free slot takes a helium, then the channel refuses.
  for (let k = 0; k < 512 - n; k++) ask({ type: 'addAtomZ', ...at, id: 10 + k, protons: 2, x: k });
  assert.deepEqual(ask({ type: 'addAtomZ', ...at, ...OG }), { slot: -1, code: 13 });
});

test('a stamped placement applies at its boundary, is logged as a Commands_File entry and replays on the CLI', () => {
  const { core, ask } = loaded('atom_builder');
  const n = kernel.get_n_atoms(); // the first free slot
  /** @type {[number, any][]} */
  const replies = [];
  const send = (/** @type {object} */ m) => core.submit(m, (v) => replies.push([core.st.frame, v]));
  ask({ type: 'decayScale', scale: 1e12 });
  send({ type: 'addAtomZ', id: 5000, ...OG, atFrame: 2 });
  send({ type: 'addAtomZ', id: 5001, protons: 54, x: 1500, y: 300, z: 20, charge: 1, atFrame: 5 });
  send({ type: 'addAtomZ', id: 5002, protons: 1, x: 10, y: 10, charge: 2, atFrame: 5 });
  assert.deepEqual(replies, [], 'not before frame 2');
  core.submit({ type: 'step', n: 12 });
  // The xenon takes the lowest free slot at frame 5: past the Og and the atoms its decays made.
  const xe = replies[1]?.[1]?.slot;
  assert.ok(xe > n, `xenon slot ${xe}`);
  assert.deepEqual(replies, [
    [2, { slot: n, code: 0 }],
    [5, { slot: xe, code: 0 }],
    [5, { slot: -1, code: 6 }],
  ]);
  const log = ask({ type: 'eventLog' });
  const entries = zPlacementEntries(log);
  assert.deepEqual(
    entries.map((e) => [e.atFrame, e.type, e.protons, e.neutrons, e.charge, e.id]),
    [
      [2, 'addAtom', 118, 176, 0, 5000],
      [5, 'addAtom', 54, -1, 1, 5001],
      [5, 'addAtom', 1, -1, 2, 5002],
    ],
  );
  const comp = compBySlot();
  if (!existsSync(BIN)) return;
  const file = join(mkdtempSync(join(tmpdir(), 'qas-13.3-')), 'commands.json');
  writeFileSync(
    file,
    JSON.stringify([{ atFrame: 0, type: 'decayScale', scale: 1e12 }, ...entries]),
  );
  const argv = ['atom_builder', '12', '--commands', file, '--comp', '--no-timing', '--state-hash'];
  const r = spawnSync(BIN, argv, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.at(-1), `HASH\t${hex(core.stateHash())}`, 'CLI vs worker');
  assert.deepEqual(
    lines.filter((l) => l.startsWith('[add]')),
    [
      `[add] frame=2 slot=${n} z=118 n=176 q=0 code=0`,
      `[add] frame=5 slot=${xe} z=54 n=-1 q=1 code=0`,
      '[add] frame=5 slot=-1 z=1 n=-1 q=2 code=6',
    ],
  );
  const cli = lines.filter((l) => l.startsWith('COMP\t')).map((l) => l.split('\t').slice(1).map(Number)); // prettier-ignore
  assert.deepEqual(
    cli,
    [...comp].map(([s, c]) => [s, ...c]),
  );
  const shown = [...comp].filter(([s]) => s >= n).map(([s, c]) => `${s}: ${c.join(' ')}`);
  console.log(`# ²⁹⁴Og placed at slot ${n}, frame 2; slots ≥ ${n} at frame 12 [z n ne net flags]: ${shown.join('; ')}`); // prettier-ignore
});

test('wasmAddAtomZ posts one addAtomZ with the bath tEff and keeps the page atom pending', async () => {
  assert.equal(await wasmAddAtomZ({ id: 9, ...OG }), null, 'no worker');
  /** @type {any[]} */
  const posted = [];
  /** @type {(m: any) => void} */
  let deliver = () => {};
  const port = { post: (/** @type {any} */ m) => posted.push(structuredClone(m)), on: (/** @type {any} */ f) => (deliver = f) }; // prettier-ignore
  bridge.client = createSimClient(port, { shared: false });
  bridge.pendingAdd.clear();
  const p = wasmAddAtomZ({ id: 9, ...OG });
  const { tEff } = posted[0];
  assert.deepEqual(posted, [{ type: 'addAtomZ', seq: 1, tEff, id: 9, ...OG, rid: 1 }]);
  assert.equal(tEff, SimState.bathTemp);
  assert.equal(bridge.pendingAdd.get(9), 1, 'pending until a Snapshot applies seq 1');
  deliver({ type: 'reply', rid: 1, value: { slot: 8, code: 0 } });
  assert.deepEqual(await p, { slot: 8, code: 0 });
  bridge.pendingAdd.clear();
});
