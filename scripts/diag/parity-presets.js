#!/usr/bin/env node
/**
 * P4 for named presets (task 24.4): for every Scene_Catalog id, the state
 * hash after P4_FRAMES frames (spark at the scene's ignition frame) from the
 * Wasm_Build with `wasm_set_config(preset)` equals
 * `qas_sim <id> N --config <preset> --state-hash`.
 *
 *   node scripts/diag/parity-presets.js morse-taper water-fix ...
 *
 * Diagnostic only (P4 itself runs the default preset). Needs the Wasm_Build
 * (`node scripts/build-wasm.js`). Exits 1 on any mismatch.
 */
import { run } from '../validate/harness.js';
import { loadWasm, wasmRunHash, P4_FRAMES } from '../validate/tests/parity.js';
const presets = process.argv.slice(2);
if (!presets.length) {
  console.error('usage: parity-presets.js <preset> [...]');
  process.exit(1);
}
const SLOW = { water_liquid: 5 };
const w = await loadWasm();
if (!w) {
  console.error('Wasm_Build missing: run `node scripts/build-wasm.js` first');
  process.exit(1);
}
const ids = JSON.parse((await run(['--list-scenes'])).stdout);
let bad = 0;
for (const p of presets) {
  w.wasm_set_config(p);
  const mism = [];
  for (const id of ids) {
    const frames = SLOW[id] ?? P4_FRAMES;
    const ign = JSON.parse(w.wasm_get_scene_meta(id)).ignition;
    const sparkAt = ign?.type === 'spark' ? ign.frame : null;
    const args = [id, String(frames), '--state-hash', '--no-timing', '--config', p];
    if (sparkAt !== null) args.push('--spark-at', String(sparkAt));
    const cli = (await run(args)).stderr.match(/HASH\t(\w+)/)?.[1];
    const wasm = wasmRunHash(w, id, frames, sparkAt);
    if (cli !== wasm) mism.push(`${id}: wasm=${wasm} cli=${cli}`);
  }
  bad += mism.length;
  console.log(
    `${p}: scenes=${ids.length} mismatched=${mism.length}${mism.length ? '\n  ' + mism.join('\n  ') : ''}`,
  );
}
process.exit(bad ? 1 : 0);
