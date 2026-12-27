/**
 * Catalog parity Gate_Tests (Req 8.1–8.3).
 *
 * - P1: every Experiment_Catalog id has a Scene_Catalog id.
 * - P2: every Scene_Catalog id has an Experiment_Catalog entry.
 * - P3: for every Scene_Catalog id, the frame-0 positions, velocities, and
 *   elements from the Wasm_Build equal `qas_sim <id> --dump-init` bit for
 *   bit (Property 27, wasm half). The Wasm_Build has no seed override, so
 *   both sides use the catalog layout seed.
 * - P4: for every Scene_Catalog id, the state hash after N frames (ignition
 *   fired at the scene's spark frame) from the Wasm_Build in node equals
 *   `qas_sim <id> N --spark-at <f> --state-hash` (no spark for scenes without
 *   one). Needs libm:: transcendentals in the kernel (native libm differs from
 *   wasm in the last bit).
 * The Wasm_Build side (load, frame-0 state, state hash) is in `parityWasm.js`.
 * @module scripts/validate/tests/parity
 */
import { registry as defaultRegistry } from '../registry.js';
import { run as defaultRun } from '../harness.js';
import { guarded, idResult, missingIds, sceneIds } from './parityIds.js';
export { missingIds } from './parityIds.js';
import { EXPERIMENT_CATALOG } from '../../../src/data/experimentCatalog.js';
import {
  MISSING_WASM,
  cliState,
  firstMismatch,
  loadWasm,
  wasmRunHash,
  wasmState,
} from './parityWasm.js';
export {
  WASM_DIR,
  MISSING_WASM,
  firstMismatch,
  cliState,
  loadWasm,
  wasmState,
  wasmStateHash,
  wasmRunHash,
} from './parityWasm.js';

/** P3 body. @param {typeof defaultRun} run @param {() => Promise<any>} load */
export async function runP3(run = defaultRun, load = loadWasm) {
  const expected = 'bitwise equal for every scene';
  const w = await load();
  if (!w) return { pass: false, metric: 'no Wasm_Build', expected, detail: MISSING_WASM };
  return guarded(async () => {
    const ids = await sceneIds(run),
      bad = [];
    for (const id of ids) {
      const cli = cliState(JSON.parse((await run([id, '--dump-init'])).stdout));
      const ws = wasmState(w, id);
      if (!ws) {
        bad.push(`${id}: wasm_load_scene returned false`);
        continue;
      }
      const m = firstMismatch(ws, cli);
      if (m) bad.push(`${id}: ${m.field}[${m.index}] wasm=${m.wasm} cli=${m.cli}`);
    }
    const metric = `scenes=${ids.length} mismatched=${bad.length}`;
    return bad.length
      ? { pass: false, metric, expected, detail: bad.join('\n') }
      : { pass: true, metric, expected };
  }, expected);
}

/**
 * Frames P4 steps per scene. `water_liquid` and `knallgas_3d` are slow
 * (~105 and ~35 ms/frame on the CLI), so they run fewer; `knallgas_3d`
 * still passes its frame-10 spark (`knallgas_3d_ign` its frame-10 photolysis,
 * `methane_burn_3d` the start of its frame-10 ThermalPulse). `nacl_crystal`
 * (512 ions, all within reach of the pair list) runs 20.
 */
export const P4_FRAMES = 300;
export const P4_SLOW = {
  water_liquid: 5,
  knallgas_3d: 50,
  knallgas_3d_ign: 50,
  methane_burn_3d: 50,
  nacl_crystal: 20,
};
/** Ignition types fired at their frame (CLI `--spark-at`, `wasm_fire_ignition`). */
export const P4_FIRED = ['spark', 'photolysis', 'thermal_pulse'];
/** P4 body. @param {typeof defaultRun} run @param {() => Promise<any>} load */
export async function runP4(run = defaultRun, load = loadWasm) {
  const expected = 'state hash equal for every scene';
  const w = await load();
  if (!w) return { pass: false, metric: 'no Wasm_Build', expected, detail: MISSING_WASM };
  return guarded(async () => {
    const ids = await sceneIds(run),
      bad = [];
    for (const id of ids) {
      const frames = P4_SLOW[id] ?? P4_FRAMES;
      const ign = JSON.parse(w.wasm_get_scene_meta(id)).ignition;
      const sparkAt = P4_FIRED.includes(ign?.type) && ign.frame >= 0 ? ign.frame : null;
      const args = [id, String(frames), '--state-hash', '--no-timing'];
      if (sparkAt !== null) args.push('--spark-at', String(sparkAt));
      const { stderr } = await run(args);
      const cli = stderr.match(/HASH\t(\w+)/)?.[1];
      const wasm = wasmRunHash(w, id, frames, sparkAt);
      if (cli !== wasm) bad.push(`${id}: ${frames} frames wasm=${wasm} cli=${cli}`);
    }
    const metric = `scenes=${ids.length} mismatched=${bad.length}`;
    return bad.length
      ? { pass: false, metric, expected, detail: bad.join('\n') }
      : { pass: true, metric, expected };
  }, expected);
}
const EXP_IDS = () => EXPERIMENT_CATALOG.map((e) => e.id);

/** Register P1–P4 as Gate_Tests. @param {{ test: Function }} [reg] @param {typeof defaultRun} [run] */
export function register(reg = defaultRegistry, run = defaultRun) {
  reg.test({
    id: 'P1',
    name: 'experiments-have-scenes',
    kind: 'gate',
    run: () =>
      guarded(
        async () => idResult(missingIds(EXP_IDS(), await sceneIds(run)), 'Scene_Catalog'),
        '0 ids missing from Scene_Catalog',
      ),
  });
  reg.test({
    id: 'P2',
    name: 'scenes-have-experiments',
    kind: 'gate',
    run: () =>
      guarded(
        async () => idResult(missingIds(await sceneIds(run), EXP_IDS()), 'Experiment_Catalog'),
        '0 ids missing from Experiment_Catalog',
      ),
  });
  reg.test({ id: 'P3', name: 'wasm-cli-init-parity', kind: 'gate', run: () => runP3(run) });
  reg.test({ id: 'P4', name: 'wasm-cli-run-parity', kind: 'gate', run: () => runP4(run) });
}
register();
