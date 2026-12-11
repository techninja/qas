/**
 * The Subatomic_Layer flag on the real vendored Wasm_Build (subatomic-expansion
 * task 1.1, design D1; Req 1.1, 1.5): every catalog scene loads with the
 * layer off, `wasm_set_subatomic` turns it on for the loaded scene until the
 * next load or `wasm_init`, and with its frame block still empty a run with
 * the layer on ends in the same state hash as with it off and as
 * `qas_sim --subatomic`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { stateHash } from './simCoreReads.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
kernel.initSync({ module: readFileSync(WASM) });

/** The `qas_sim --state-hash` text of the loaded state. */
const hex = () => stateHash(kernel).toString(16).padStart(16, '0');

/**
 * `frames` frames of `id`, firing the ignition after `spark` frames as
 * `qas_sim --spark-at` does; `on` (if given) is set after the load.
 * @param {string} id @param {number} frames @param {number} spark @param {boolean} [on]
 */
function run(id, frames, spark, on) {
  kernel.wasm_init();
  assert.ok(kernel.wasm_load_scene(id), id);
  if (on !== undefined) kernel.wasm_set_subatomic(on);
  assert.equal(kernel.wasm_get_subatomic(), on ?? false, `${id}: flag after load`);
  for (let f = 0; f < frames; f++) {
    if (f === spark) kernel.wasm_fire_ignition();
    kernel.step_frame();
  }
  return hex();
}

test('every catalog scene loads with its own flag (off for the 38 existing scenes)', () => {
  const src = readFileSync(new URL('../../wasm-kernel/src/scenes.rs', import.meta.url), 'utf8');
  const defs = [...src.matchAll(/SceneDef\{id:"(\w+)"[^}]*?subatomic:(true|false)/g)];
  assert.equal(
    defs.length,
    [...src.matchAll(/SceneDef\{id:"/g)].length,
    'every scene sets the flag',
  );
  assert.ok(defs.filter((m) => m[2] === 'false').length >= 38, 'the existing scenes stay off');
  for (const [, id, flag] of defs) {
    kernel.wasm_init();
    assert.ok(kernel.wasm_load_scene(id), id);
    assert.equal(kernel.wasm_get_subatomic(), flag === 'true', id);
  }
});

test('wasm_set_subatomic sets the flag until the next load or init', () => {
  kernel.wasm_init();
  assert.equal(kernel.wasm_get_subatomic(), false);
  assert.ok(kernel.wasm_load_scene('knallgas'));
  kernel.wasm_set_subatomic(true);
  assert.equal(kernel.wasm_get_subatomic(), true);
  kernel.step_frame();
  assert.equal(kernel.wasm_get_subatomic(), true, 'stepping keeps it');
  kernel.wasm_set_subatomic(false);
  assert.equal(kernel.wasm_get_subatomic(), false);
  kernel.wasm_set_subatomic(true);
  assert.ok(kernel.wasm_load_scene('knallgas'));
  assert.equal(kernel.wasm_get_subatomic(), false, 'a load sets it from the scene and preset');
  kernel.wasm_set_subatomic(true);
  kernel.wasm_init();
  assert.equal(kernel.wasm_get_subatomic(), false, 'wasm_init sets it from the preset');
});

test('the layer on with its empty frame block gives the same hash as off and as the CLI', (t) => {
  for (const [id, frames, spark] of [
    ['knallgas', 40, 10],
    ['knallgas_3d_ign', 30, 10],
  ]) {
    const off = run(id, frames, spark);
    const on = run(id, frames, spark, true);
    assert.equal(on, off, `${id}: on vs off`);
    if (!existsSync(BIN)) {
      t.diagnostic('qas_sim not built: CLI leg skipped');
      continue;
    }
    const argv = [id, String(frames), '--spark-at', String(spark), '--no-timing', '--state-hash'];
    for (const extra of [[], ['--subatomic']]) {
      const r = spawnSync(BIN, [...argv, ...extra], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      const line = r.stderr.trim().split('\n').at(-1);
      assert.equal(line, `HASH\t${off}`, `${id} ${extra.join(' ')}: CLI vs Wasm`);
    }
  }
});
