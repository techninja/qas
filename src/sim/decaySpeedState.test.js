/**
 * The Decay_Speed_Control's state on the real vendored Wasm_Build through
 * the Sim_Worker core (subatomic-expansion task 13.5; design Component 24,
 * OD19): a load selects the scene's own clock and sends nothing, or Auto
 * for a layer-on scene without one; each choice sends one `decayScale`
 * Command, logged with its frame; "Scene" restores tritium_decay's factor;
 * Auto retargets along a placed ²⁹⁴Og chain and settles once only ²⁸²Cn is
 * left; a reply from before a load is dropped. A placement into Auto
 * (task 15.1) sends its Auto_Clock before the placement, and nothing for a
 * stable, an unmodelled, a longer-lived or an unloaded nuclide; a read asked
 * before it is dropped. beam_target (task 15.14) loads in Auto at factor 1
 * and sends ¹²⁸I's Auto_Clock once a placed ¹²⁷I catches a beam neutron.
 * **Validates: Requirements 42.2, 42.3, 42.4, 42.5, 42.7, 49.1, 49.2, 49.3, 49.4, 57.2**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { decodeSnapshot } from './simProtocol.js';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { forgetFullTier, setFullTier } from '#sim/nuclideFull.js';
import { POLL_MS, autoForPlacement, choose, forgetDecaySpeed, speedView, tick } from '#sim/decaySpeedState.js'; // prettier-ignore

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const DOC = JSON.parse(readFileSync(new URL('../data/nuclidesFull.json', import.meta.url), 'utf8'));
const OG = { id: 9000, x: 1000, y: 600, protons: 118, neutrons: 176 };
const saved = { client: bridge.client, scene: SimState.activeExperiment };
afterEach(() => {
  Object.assign(bridge, { client: saved.client });
  SimState.activeExperiment = saved.scene;
  forgetDecaySpeed();
  forgetFullTier();
});

/** A core behind a client-shaped stand-in: `request` submits, `epoch` counts the loads. */
function session() {
  const core = createSimCore(kernel, () => out.memory);
  const h = { core, epoch: 0, /** @type {number[]} */ sent: [] };
  bridge.client = /** @type {any} */ ({
    epoch: () => h.epoch,
    request: (/** @type {string} */ type, /** @type {any} */ args = {}) => {
      if (type === 'decayScale') h.sent.push(args.scale);
      return new Promise((done) => core.submit({ type, ...args }, done));
    },
  });
  /** Load `id` as the page does: a new epoch, the scene named first. */
  const load = (/** @type {string} */ id) => {
    h.epoch++;
    SimState.activeExperiment = id;
    core.submit({ type: 'loadScene', id, idBase: 100 });
  };
  /** The core's next Snapshot, decoded. */
  const snap = () => {
    const { len, fill } = core.snapshot();
    const buf = new Float64Array(len);
    fill(buf);
    return decodeSnapshot(buf);
  };
  /** @param {any} m */
  const ask = (m) => {
    /** @type {any} */
    let r;
    core.submit(m, (v) => (r = v));
    return r;
  };
  return { h, load, snap, ask };
}

test('a load picks the scene clock or Auto, and each choice sends one decayScale', async () => {
  const { h, load, snap, ask } = session();
  load('tritium_decay');
  await tick(snap(), 0);
  assert.deepEqual([speedView().mode, speedView().factor, h.sent], ['scene', 4.32e20, []]);
  await choose('1');
  assert.deepEqual([speedView().mode, speedView().factor, h.sent], ['fixed', 1, [1]]);
  await choose('scene');
  assert.deepEqual([speedView().mode, h.sent, ask({ type: 'decayInfo' }).scale], ['scene', [1, 4.32e20], 4.32e20]); // prettier-ignore
  const logged = ask({ type: 'eventLog' }).filter((/** @type {any} */ e) => e.cmd.type === 'decayScale'); // prettier-ignore
  assert.deepEqual(logged.map((/** @type {any} */ e) => [e.frame, e.cmd.scale]), [[0, 1], [0, 4.32e20]]); // prettier-ignore
  // atom_builder has no clock of its own: Auto, which holds ³H's Auto_Clock.
  load('atom_builder');
  await tick(snap(), 10_000);
  assert.deepEqual([speedView().mode, h.sent.at(-1), speedView().factor], ['auto', 4.3e21, 4.3e21]);
  assert.equal(speedView().shortest?.z, 1);
  await tick(snap(), 10_000 + POLL_MS);
  assert.equal(h.sent.length, 3, 'within a factor of 2: nothing sent');
  await choose('1e+24');
  assert.deepEqual([speedView().mode, h.sent.at(-1)], ['fixed', 1e24]);
  await tick(snap(), 20_000);
  assert.equal(h.sent.length, 4, 'a fixed factor stays');
  // A layer-off chemistry scene reads nothing; its mode is Auto for when the layer goes on.
  load('knallgas');
  assert.equal(tick(snap(), 30_000), null);
  assert.deepEqual([speedView().mode, h.sent.length], ['auto', 4]);
  // superheavy_chain (task 13.7) loads on its own clock from its decayClock record.
  load('superheavy_chain');
  await tick(snap(), 40_000);
  assert.deepEqual([speedView().mode, speedView().factor, h.sent.length], ['scene', 1.44e11, 4]);
  assert.equal(ask({ type: 'decayInfo' }).scale, 1.44e11);
});
test('beam_target loads in Auto, sends nothing while empty, then ¹²⁸I’s clock (task 15.14)', async () => {
  const { h, load, snap, ask } = session();
  load('beam_target');
  let now = 0;
  await tick(snap(), now);
  assert.deepEqual([speedView().mode, speedView().factor, speedView().shortest, h.sent], ['auto', 1, null, []]); // prettier-ignore
  ask({ type: 'step', n: 300 }); // the beam crosses the empty box (Req 57.2: Auto, the real half-lives)
  assert.equal(ask({ type: 'addAtomZ', id: 9001, x: 400, y: 600, z: 0, protons: 53 }).code, 0);
  for (let f = 0; f < 600 && !h.sent.length; f++) {
    ask({ type: 'step', n: 1 });
    now += 1000 / 60;
    await tick(snap(), now);
  }
  const sh = speedView().shortest;
  assert.deepEqual([h.sent, sh?.z, sh?.n], [[1.7e16], 53, 75], 'the beam made ¹²⁸I (t½ 24.99 min)');
});

test('Auto retargets along a placed ²⁹⁴Og chain and settles on ²⁸²Cn', async () => {
  const { h, load, snap, ask } = session();
  load('atom_builder');
  ask({ type: 'removeAtom', id: 104 }); // the ³H, which would follow the chain
  assert.equal(ask({ type: 'addAtomZ', id: 9000, x: 1000, y: 600, protons: 118, neutrons: 176 }).code, 0); // prettier-ignore
  let now = 0;
  await tick(snap(), now);
  assert.deepEqual(h.sent, [7.8e9], '²⁹⁴Og, t½ 0.7 ms');
  const og = () => ask({ type: 'decayInfo' }).shortest; // a read: it changes nothing
  for (let f = 0; f < 6000 && og(); f++) {
    ask({ type: 'step', n: 1 });
    now += 1000 / 60; // 1× speed: 60 frames a second
    await tick(snap(), now);
  }
  assert.equal(og(), null, 'only ²⁸²Cn is left, and it does not decay here');
  assert.deepEqual(h.sent, [7.8e9, 1e11, 1.4e12], '²⁹⁰Lv (9 ms), then ²⁸⁶Fl');
  for (let f = 0; f < 120; f++) {
    ask({ type: 'step', n: 1 });
    now += 1000 / 60;
    await tick(snap(), now);
  }
  assert.equal(h.sent.length, 3, 'no Decaying_Nuclide: the factor is kept');
  assert.equal(speedView().factor, 1.4e12);
});

test('a reply from before a load is dropped', async () => {
  const { h, load, snap } = session();
  load('atom_builder');
  const asked = tick(snap(), 0);
  load('tritium_decay');
  await asked;
  assert.deepEqual(h.sent, [], 'the atom_builder reply would have sent ³H’s Auto_Clock');
  await tick(snap(), 1);
  assert.deepEqual([speedView().mode, speedView().factor, h.sent], ['scene', 4.32e20, []]);
});

/** The `decayScale` and `addAtom` entries of the worker's log: [frame, type, scale or Z]. */
const placeLog = (/** @type {(m: any) => any} */ ask) =>
  ask({ type: 'eventLog' })
    .filter((/** @type {any} */ e) => ['decayScale', 'addAtom'].includes(e.cmd.type))
    .map((/** @type {any} */ e) => [e.frame, e.cmd.type, e.cmd.scale ?? e.cmd.protons]);

test('a placement into Auto sends the placed nuclide’s Auto_Clock before the placement', async () => {
  setFullTier(DOC);
  const { h, load, snap, ask } = session();
  load('atom_builder');
  await tick(snap(), 0);
  ask({ type: 'removeAtom', id: 104 }); // as if the ³H had decayed
  await tick(snap(), POLL_MS);
  assert.deepEqual([speedView().shortest, speedView().factor], [null, 4.3e21], 'Req 42.5: kept');
  ask({ type: 'step', n: 3 });
  const sent = autoForPlacement(118, 176); // as wasmAddAtomZ does: the clock, then the placement
  ask({ type: 'addAtomZ', ...OG });
  assert.equal(await sent, true);
  assert.deepEqual(placeLog(ask), [[0, 'decayScale', 4.3e21], [3, 'decayScale', 7.8e9], [3, 'addAtom', 118]]); // prettier-ignore
  const info = ask({ type: 'decayInfo' });
  assert.deepEqual([info.scale, info.shortest?.z, info.shortest?.n, speedView().factor], [7.8e9, 118, 176, 7.8e9]); // prettier-ignore
  await tick(snap(), 2 * POLL_MS);
  assert.deepEqual(h.sent, [4.3e21, 7.8e9], 'Auto reads ²⁹⁴Og at its own clock: nothing more');
});

test('no clock for a stable, unmodelled, longer-lived or unloaded nuclide, or outside Auto', async () => {
  setFullTier(DOC);
  const { h, load, snap, ask } = session();
  load('atom_builder');
  await tick(snap(), 0); // ³H's 4.3×10²¹
  const none = [autoForPlacement(11), autoForPlacement(2, 2), autoForPlacement(112, 170)];
  assert.deepEqual(none, [null, null, null], 'natural ²³Na, ⁴He and ²⁸²Cn (fission only)');
  assert.equal(autoForPlacement(92), null, 'natural ²³⁸U: the ³H present is shorter-lived');
  await choose('1');
  assert.equal(autoForPlacement(118, 176), null, 'a fixed factor stays');
  await choose('auto');
  forgetFullTier();
  ask({ type: 'removeAtom', id: 104 });
  assert.equal(autoForPlacement(118, 176), null, 'the page data is not loaded');
  ask({ type: 'addAtomZ', ...OG });
  await tick(snap(), Date.now() + POLL_MS); // choose('auto') read at Date.now()
  assert.deepEqual(h.sent, [4.3e21, 1, 4.3e21, 7.8e9], 'Req 49.3: the next read sets Auto');
});

test('a read asked before a placement is dropped, so it cannot undo the placement’s clock', async () => {
  setFullTier(DOC);
  const { h, load, snap, ask } = session();
  load('atom_builder');
  const asked = tick(snap(), 0); // sees ³H at ×1: its reply would send 4.3×10²¹
  ask({ type: 'removeAtom', id: 104 });
  const sent = autoForPlacement(118, 176);
  ask({ type: 'addAtomZ', ...OG });
  await Promise.all([asked, sent]);
  assert.deepEqual([h.sent, ask({ type: 'decayInfo' }).scale], [[7.8e9], 7.8e9]);
  await tick(snap(), POLL_MS);
  assert.deepEqual([h.sent, speedView().shortest?.z], [[7.8e9], 118], 'the next read finds ²⁹⁴Og');
});
