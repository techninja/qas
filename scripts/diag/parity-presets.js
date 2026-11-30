#!/usr/bin/env node
/**
 * P4 for named presets (task 24.4, realism-expansion 3.24 / Req 4.5): for
 * every Scene_Catalog id, the state hash after N frames (ignition fired at
 * the scene's spark / photolysis / thermal_pulse frame, as P4) from the
 * Wasm_Build with `wasm_set_config(preset)` equals
 * `qas_sim <id> N --config <preset> --state-hash [--spark-at f]`. Frame counts
 * are P4's (`P4_FRAMES`, fewer for the `P4_SLOW` scenes). Prints one line per
 * scene and preset.
 *
 *   node scripts/diag/parity-presets.js so-quench leps-oh diag-g36-no-taper ...
 *   node scripts/diag/parity-presets.js --all            (every --list-configs preset)
 *   node scripts/diag/parity-presets.js so-quench --scenes ozone,h2_cl2
 *
 * Diagnostic only (P4 itself runs the default preset). Needs the Wasm_Build
 * (`node scripts/build-wasm.js`). Exits 1 on any mismatch or unknown preset.
 */
import { run } from '../validate/harness.js';
import {
  loadWasm,
  wasmRunHash,
  P4_FRAMES,
  P4_SLOW,
  P4_FIRED,
} from '../validate/tests/parity.js';
const argv = process.argv.slice(2);
const si = argv.indexOf('--scenes');
const only = si >= 0 ? new Set(argv[si + 1]?.split(',').filter(Boolean)) : null;
const named = argv.filter((a, i) => !a.startsWith('--') && !(si >= 0 && i === si + 1));
const listed = JSON.parse((await run(['--list-configs'])).stdout);
const presets = argv.includes('--all') ? listed : named;
if (!presets.length) {
  console.error('usage: parity-presets.js <preset> [...] | --all [--scenes a,b]');
  process.exit(1);
}
const unknown = presets.filter((p) => !listed.includes(p));
if (unknown.length) {
  console.error(`unknown preset(s): ${unknown.join(', ')} (qas_sim --list-configs)`);
  process.exit(1);
}
const w = await loadWasm();
if (!w) {
  console.error('Wasm_Build missing: run `node scripts/build-wasm.js` first');
  process.exit(1);
}
const ids = JSON.parse((await run(['--list-scenes'])).stdout).filter((id) => !only || only.has(id));
let bad = 0;
for (const p of presets) {
  // Empty the state first: `set_config` rejects `dsf-long` while the previous
  // preset's last scene (> 128 atoms) is still loaded. wasm_init keeps the preset.
  w.wasm_init();
  w.wasm_set_config(p);
  let mism = 0;
  const t0 = performance.now();
  for (const id of ids) {
    const frames = P4_SLOW[id] ?? P4_FRAMES;
    const ign = JSON.parse(w.wasm_get_scene_meta(id)).ignition;
    const sparkAt = P4_FIRED.includes(ign?.type) && ign.frame >= 0 ? ign.frame : null;
    const args = [id, String(frames), '--state-hash', '--no-timing', '--config', p];
    if (sparkAt !== null) args.push('--spark-at', String(sparkAt));
    // `run` throws SimError (with code and stderr) on a non-zero exit.
    const cliRun = await run(args).catch((e) => {
      if (e?.name !== 'SimError') throw e;
      return { code: e.code, stdout: '', stderr: e.stderr ?? '' };
    });
    const cli = cliRun.stderr.match(/HASH\t(\w+)/)?.[1];
    // Design error table: an Ewald preset rejects a box that needs more than
    // its kmax at scene load (CLI exit 1, wasm_load_scene false). Both
    // builds rejecting the scene is agreement.
    const cliRejected = cliRun.code !== 0 && /Ewald kmax buffer too small/.test(cliRun.stderr);
    let wasm;
    try {
      wasm = wasmRunHash(w, id, frames, sparkAt);
    } catch (e) {
      if (!cliRejected || !/returned false/.test(String(e?.message))) throw e;
      w.wasm_init();
      const okCfg = w.wasm_get_config() === p;
      if (!okCfg) mism++;
      console.log(`${p}  ${id.padEnd(20)} ${String(frames).padStart(4)}  ${okCfg ? 'OK (rejected at load by both)' : 'MISMATCH config'}`);
      continue;
    }
    // wasm_init inside wasmRunHash must keep the selected preset.
    const cfg = w.wasm_get_config();
    const ok = cli !== undefined && cli === wasm && cfg === p;
    if (!ok) mism++;
    console.log(
      `${p}  ${id.padEnd(20)} ${String(frames).padStart(4)}  ${ok ? 'OK' : `MISMATCH wasm=${wasm} cli=${cli} config=${cfg}`}`,
    );
  }
  bad += mism;
  const s = ((performance.now() - t0) / 1000).toFixed(1);
  console.log(`${p}: scenes=${ids.length} mismatched=${mism} (${s} s)`);
}
process.exit(bad ? 1 : 0);
