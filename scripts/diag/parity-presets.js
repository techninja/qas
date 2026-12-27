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
 * A scene that loads with the Subatomic_Layer on (its scene flag or the
 * preset's; subatomic-expansion task 1.14, Req 5.6, 6.5, 20.4, 20.5) also
 * runs the composition op script (`parity/composition.js`) by slot in both
 * builds, and the per-atom Z, N, e, net charge and Unsupported_Element
 * marker (`--atoms` columns vs `get_composition`), every Composition_Event
 * (CE lines vs `wasm_comp_events`, dE bit for bit), every frame's
 * Energy-ledger row (`--ledger` LG lines vs `wasm_ledger`, task 3.1), every
 * Decay_Event under the Decay_Clock `parity/decay.js::DECAY_SCALE`, or the
 * scene's own (task 3.11; DE lines vs `wasm_decay_log`, task 3.2), every
 * frame's Radiation_Particle buffer
 * after the `parity/particles.js` spawns (`--particles` P lines vs
 * `get_particles`, task 3.5) and the rejected ops must be equal too. A
 * layer-off scene runs exactly as before.
 *
 *   node scripts/diag/parity-presets.js so-quench leps-oh diag-g36-no-taper ...
 *   node scripts/diag/parity-presets.js --all            (every --list-configs preset)
 *   node scripts/diag/parity-presets.js so-quench --scenes ozone,h2_cl2
 *
 * Diagnostic only (P4 itself runs the default preset). Needs the Wasm_Build
 * (`node scripts/build-wasm.js`). Exits 1 on any mismatch or unknown preset.
 */
import { run } from '../validate/harness.js';
import { loadWasm, P4_FRAMES, P4_SLOW, P4_FIRED } from '../validate/tests/parity.js';
import { cliCompArgs, wasmCompRun } from '../parity/composition.js';
import { compMismatch, compSummary } from '../parity/compareComp.js';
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
  let nComp = 0; // scenes run with the Subatomic_Layer on
  const t0 = performance.now();
  for (const id of ids) {
    const frames = P4_SLOW[id] ?? P4_FRAMES;
    const ign = JSON.parse(w.wasm_get_scene_meta(id)).ignition;
    const sparkAt = P4_FIRED.includes(ign?.type) && ign.frame >= 0 ? ign.frame : null;
    // The Wasm_Build first: a scene that loads with the Subatomic_Layer on
    // (task 1.14) gets the composition op script, which the CLI then replays.
    let wasm = null;
    try {
      wasm = wasmCompRun(w, id, frames, sparkAt);
    } catch (e) {
      if (!/returned false/.test(String(e?.message))) throw e;
    }
    const args = [id, String(frames), '--state-hash', '--no-timing', '--config', p];
    if (sparkAt !== null) args.push('--spark-at', String(sparkAt));
    if (wasm?.on) args.push(...cliCompArgs(wasm.script, wasm.spawns, wasm.decayScale));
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
    if (!wasm) {
      if (!cliRejected) throw new Error(`${p} ${id}: wasm_load_scene returned false, the CLI ran`);
      w.wasm_init();
      const okCfg = w.wasm_get_config() === p;
      if (!okCfg) mism++;
      console.log(
        `${p}  ${id.padEnd(20)} ${String(frames).padStart(4)}  ${okCfg ? 'OK (rejected at load by both)' : 'MISMATCH config'}`,
      );
      continue;
    }
    // wasm_init inside wasmCompRun must keep the selected preset.
    const cfg = w.wasm_get_config();
    // With the layer on: Z, N, e, net charge and the marker per atom, every
    // Composition_Event (dE bit for bit) and the rejected ops (Req 5.6, 6.5).
    const comp = wasm.on ? compMismatch(wasm, cliRun.stderr) : null;
    if (wasm.on) nComp++;
    const ok = cli !== undefined && cli === wasm.hash && cfg === p && !comp;
    if (!ok) mism++;
    const what = wasm.on ? ` ${compSummary(wasm)}` : '';
    console.log(
      `${p}  ${id.padEnd(20)} ${String(frames).padStart(4)}  ${ok ? `OK${what}` : `MISMATCH wasm=${wasm.hash} cli=${cli} config=${cfg}${comp ? ` ${comp}` : ''}`}`,
    );
  }
  bad += mism;
  const s = ((performance.now() - t0) / 1000).toFixed(1);
  console.log(`${p}: scenes=${ids.length} mismatched=${mism} layer-on=${nComp} (${s} s)`);
}
process.exit(bad ? 1 : 0);
