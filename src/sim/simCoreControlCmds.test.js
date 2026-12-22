/**
 * Command_Channel `trap` and `impulse` (canvas-first-ui task 4.1, Req 12.3,
 * 12.5): the core maps atom ids → kernel slots and applies a command with
 * `atFrame: f` before frame f+1 is stepped. Each worker run is compared with
 * the CLI `--commands` loop (due commands by slot, then `step_frame`) on the
 * same real vendored wasm.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { stateHash } from './simCoreReads.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const BASE = 500; // atom id of scene slot index 0
const SPRING = { k: 0.5, cap: 1.5 };
const extWork = () => new Float64Array(out.memory.buffer, kernel.obs_ptr(), 12)[11];

/** Worker leg: commands by id through `submit`, stepped in `chunks`. */
function workerRun(frames, cmds, chunks = [frames]) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: BASE });
  const results = [];
  for (const cmd of cmds) core.submit(cmd, (v) => results.push(v));
  for (let k = 0; core.st.frame < frames; k++)
    core.submit({ type: 'step', n: Math.min(chunks[k % chunks.length], frames - core.st.frame) });
  return { hash: core.stateHash(), results };
}

/** CLI leg: `[frame, (slots) => kernel call]` applied after `frame` frames, then step. */
function cliRun(frames, timed) {
  kernel.wasm_init();
  kernel.wasm_load_scene('knallgas');
  const s = kernel.get_active_slots();
  for (let f = 0; f < frames; f++) {
    for (const [at, apply] of timed) if (at === f) apply(s);
    kernel.step_frame();
  }
  return stateHash(kernel);
}

test('single trap and impulse by id apply at the stamped frame, as the CLI by slot', () => {
  const cmds = [
    { type: 'trap', atFrame: 3, trapId: 2, id: BASE + 3, ...SPRING, x: 500, y: 400 },
    { type: 'trap', atFrame: 6, trapId: 2, id: BASE + 3, ...SPRING, x: 900, y: 700 },
    { type: 'impulse', atFrame: 8, id: BASE + 4, dvx: 2, dvy: -1 },
    { type: 'trap', atFrame: 10, trapId: 2, id: -1 },
  ];
  const cli = (trapAt) =>
    cliRun(14, [
      [trapAt, (s) => kernel.wasm_set_trap(2, s[3], 0.5, 1.5, 500, 400)],
      [6, (s) => kernel.wasm_set_trap(2, s[3], 0.5, 1.5, 900, 700)],
      [8, (s) => kernel.wasm_add_impulse(s[4], 2, -1)],
      [10, () => kernel.wasm_clear_trap(2)],
    ]);
  const ref = cli(3);
  for (const chunks of [[1], [5, 4], [14]]) {
    const w = workerRun(14, cmds, chunks);
    assert.equal(w.hash, ref, `chunks ${chunks}`);
    assert.deepEqual(w.results, [true, true, true, false]);
  }
  // The frame boundary matters: one frame later is another trajectory.
  assert.notEqual(cli(4), ref);
  assert.notEqual(cliRun(14, []), ref);
});

test('group trap maps ids → slots in list order and drops unmapped ids; impulse ids apply per atom', () => {
  const cmds = [
    {
      type: 'trap',
      atFrame: 2,
      trapId: 5,
      ids: [BASE + 7, 99999, BASE + 5, BASE + 6],
      ...SPRING,
      x: 1500,
      y: 900,
    },
    { type: 'impulse', atFrame: 4, ids: [BASE + 9, 99999, BASE + 8], dvx: 1.5, dvy: 0.5 },
  ];
  const w = workerRun(10, cmds, [3]);
  const ref = cliRun(10, [
    [
      2,
      (s) => kernel.wasm_set_group_trap(5, Uint32Array.of(s[7], s[5], s[6]), 0.5, 1.5, 1500, 900),
    ],
    [4, (s) => [s[9], s[8]].forEach((slot) => kernel.wasm_add_impulse(slot, 1.5, 0.5))],
  ]);
  assert.equal(w.hash, ref);
  assert.deepEqual(w.results, [true, true]);
  assert.notEqual(cliRun(10, []), ref);
});

test('an id that maps to no slot clears the trap (single and group)', () => {
  const cmds = [
    { type: 'trap', atFrame: 0, trapId: 2, id: BASE + 3, ...SPRING, x: 500, y: 400 },
    { type: 'trap', atFrame: 0, trapId: 4, ids: [BASE + 5, BASE + 6], ...SPRING, x: 1500, y: 900 },
    { type: 'trap', atFrame: 5, trapId: 2, id: 99999, ...SPRING, x: 500, y: 400 },
    { type: 'trap', atFrame: 5, trapId: 4, ids: [99998, 99999], ...SPRING, x: 1500, y: 900 },
  ];
  const set = [
    [0, (s) => kernel.wasm_set_trap(2, s[3], 0.5, 1.5, 500, 400)],
    [0, (s) => kernel.wasm_set_group_trap(4, Uint32Array.of(s[5], s[6]), 0.5, 1.5, 1500, 900)],
  ];
  const kept = cliRun(12, set);
  const ref = cliRun(12, [
    ...set,
    [5, () => kernel.wasm_clear_trap(2)],
    [5, () => kernel.wasm_clear_trap(4)],
  ]);
  const w = workerRun(12, cmds);
  assert.equal(w.hash, ref);
  assert.notEqual(w.hash, kept);
  assert.deepEqual(w.results, [true, true, false, false]);
  // With both traps cleared and no impulse, External_Work stops changing.
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'knallgas', idBase: BASE });
  for (const cmd of cmds) core.submit(cmd);
  core.submit({ type: 'step', n: 8 });
  const w8 = extWork();
  assert.ok(w8 !== 0 && Number.isFinite(w8), `ext_work ${w8}`);
  core.submit({ type: 'step', n: 4 });
  assert.equal(extWork(), w8);
});

test('an out-of-range trapId or empty ids is ignored with no kernel call', () => {
  const t0 = { type: 'trap', atFrame: 0, trapId: 0, id: BASE + 3, ...SPRING, x: 500, y: 400 };
  const bad = [16, -1, 1.5, '0', undefined].map((trapId) => ({ ...t0, trapId, atFrame: 2 }));
  // `ids: []` on the live trap 0 must not clear it (a kernel clear would).
  bad.push({ ...t0, atFrame: 2, id: undefined, ids: [] }, { ...t0, atFrame: 2, ids: 'x' });
  const w = workerRun(8, [t0, ...bad]);
  assert.equal(w.hash, cliRun(8, [[0, (s) => kernel.wasm_set_trap(0, s[3], 0.5, 1.5, 500, 400)]]));
  assert.deepEqual(w.results, [true, ...bad.map(() => false)]);
  // Kernel-rejected values (NaN k) leave nothing set; unknown impulse ids do nothing.
  const r = workerRun(4, [
    { ...t0, k: undefined },
    { type: 'impulse', ids: [99998, 99999], dvx: 1, dvy: 0 },
    { type: 'impulse', id: 99999, dvx: 1, dvy: 0 },
  ]);
  assert.deepEqual(r.results, [false, false, false]);
  assert.equal(r.hash, cliRun(4, []));
});

test('the optional damping c, vx, vy reaches the kernel; absent fields are 0 (Req 12.7)', () => {
  const H = { k: 0.16, cap: 30 };
  const single = { type: 'trap', atFrame: 1, trapId: 3, id: BASE + 2, ...H, x: 700, y: 300 };
  const group = {
    type: 'trap',
    atFrame: 2,
    trapId: 6,
    ids: [BASE + 5, BASE + 6],
    ...H,
    x: 1500,
    y: 900,
  };
  const ref = cliRun(10, [
    [1, (s) => kernel.wasm_set_trap(3, s[2], 0.16, 30, 700, 300, 0.8, 6, -3)],
    [
      2,
      (s) =>
        kernel.wasm_set_group_trap(6, Uint32Array.of(s[5], s[6]), 0.16, 30, 1500, 900, 3.4, 2, 1),
    ],
  ]);
  const damped = [
    { ...single, c: 0.8, vx: 6, vy: -3 },
    { ...group, c: 3.4, vtx: 2, vty: 1 },
  ];
  const w = workerRun(10, damped, [3]);
  assert.deepEqual([w.hash, w.results], [ref, [true, true]]);
  // Undamped: absent fields, explicit zeros, and c = 0 with a velocity are the 6-argument call.
  const plain = cliRun(10, [[1, (s) => kernel.wasm_set_trap(3, s[2], 0.16, 30, 700, 300)]]);
  assert.notEqual(plain, ref);
  for (const extra of [{}, { c: 0, vx: 0, vy: 0 }, { vx: 5, vy: -5 }])
    assert.equal(workerRun(10, [{ ...single, ...extra }]).hash, plain, JSON.stringify(extra));
  assert.deepEqual(
    workerRun(4, [{ ...single, atFrame: 0, c: -1 }]).results,
    [false],
    'c < 0 rejected',
  );
});

test('the Commands_File target names tx, ty are accepted', () => {
  const w = workerRun(6, [{ type: 'trap', trapId: 1, id: BASE + 2, ...SPRING, tx: 700, ty: 300 }]);
  assert.equal(w.hash, cliRun(6, [[0, (s) => kernel.wasm_set_trap(1, s[2], 0.5, 1.5, 700, 300)]]));
});
