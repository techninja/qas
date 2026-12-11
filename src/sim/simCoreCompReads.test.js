/**
 * The worker read `compEvents` (subatomic-expansion task 1.14, Req 6.5) on
 * the real vendored wasm: stamped `atFrame: k`, it returns the
 * Composition_Events of the step to frame k, as `qas_sim --events` prints
 * them after that step, so the parity harness can collect every event of a
 * free-running worker. A read is not recorded in the event log.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const BASE = 700;

test('compEvents stamped at frame k reads the events of the step to frame k', () => {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: BASE });
  assert.equal(kernel.wasm_get_subatomic(), true, 'the scene opts in');
  /** @type {[number, number[]][]} */
  const got = [];
  core.submit({ type: 'tickle', atFrame: 3, id: BASE + 3, op: '+p' }, (v) => assert.equal(v, 'ok'));
  for (const k of [3, 4, 5])
    core.submit({ type: 'compEvents', atFrame: k }, (v) => got.push([k, v]));
  while (core.st.frame < 6) core.submit({ type: 'step', n: 1 });
  assert.deepEqual(
    got.map(([k, v]) => [k, v.length]),
    [
      [3, 0],
      [4, 10],
      [5, 0],
    ],
  );
  // ²H (slot 3, Natural_Mode, N resolved 1) + p → ³He, stamped with the tickle's frame.
  assert.deepEqual(got[1][1].slice(0, 9), [3, 3, 1, 1, 1, 2, 1, 1, 0]);
  assert.ok(got[1][1][9] < 0, 'binding energy released');
  /** @type {any[]} */
  let log = [];
  core.submit({ type: 'eventLog' }, (v) => (log = v));
  assert.ok(log.some((e) => e.cmd.type === 'tickle'));
  assert.ok(
    log.every((e) => e.cmd.type !== 'compEvents'),
    'a read is not logged',
  );
});
