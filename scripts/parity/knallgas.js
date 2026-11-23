#!/usr/bin/env node
/**
 * Browser/CLI parity harness on the Sim_Worker path (task 24.7). Drives the
 * REAL browser modules (experiments.js, wasmBridge.js → simClient.js →
 * simWorker.js) in node: `initWasm` starts the same worker module in
 * `worker_threads` on the vendored wasm, with a stubbed DOM. It loads a scene
 * with the ignition armed (autoTrigger, as the UI does) or fires the Spark
 * button path (`spark` at frame `spark-at`), lets the worker's free-running
 * loop step at full speed, and compares the kernel state hash at the checked
 * frames with `qas_sim`. Hashes and the spark are timestamped commands
 * (`atFrame`), applied by the worker at frame boundaries.
 *
 *   node scripts/parity/knallgas.js [scene=knallgas] [frames=60] [--button] [--molecules]
 *
 * --molecules also prints the final molecule products of the worker path
 * (`PRODUCTS browser=… cli=…`, then `H2O browser=N cli=M`) next to
 * `qas_sim --molecules` (T24 browser-path check), and checks that the
 * snapshot mirrored into SimState gives the same products.
 * --raw runs the kernel in this thread with no JS modules (reference).
 * Exit code 1 on any hash or product mismatch.
 */
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { installDomStubs } from './domStubs.js';
import { cliStateHash, cliMolecules } from './cli.js';

register('./hooks.js', import.meta.url);

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const scene = args[0] ?? 'knallgas';
const N = Number(args[1] ?? 60);
const button = process.argv.includes('--button');
const MOLECULES = process.argv.includes('--molecules');
const RAW = process.argv.includes('--raw');

const log = installDomStubs();

const root = new URL('../../', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
const { productsOf } = await imp('src/sim/productsOf.js');
const bin =
  process.env.QAS_SIM_BIN ?? fileURLToPath(new URL('wasm-kernel/target/release/qas_sim', root));
const cliHash = (f, at) => cliStateHash(bin, scene, f, at);
const checkFrames = [
  ...new Set([...Array(Math.min(N, 30)).keys()].map((k) => k + 1).concat([50, 100, 500, 1000, N])),
]
  .filter((f) => f <= N)
  .sort((a, b) => a - b);

/** @type {Map<number, string>} */
const hashes = new Map();
let sparkAt = 10;
let workerProducts = null;
let mirrorProducts = null;
let bondsAtN = 0;
let client = null;

if (RAW) {
  // Reference: the kernel in this thread, no JS modules between frames.
  const wasm = await imp('src/vendor/wasm-kernel/wasm_kernel.js');
  wasm.initSync({
    module: readFileSync(new URL('src/vendor/wasm-kernel/wasm_kernel_bg.wasm', root)),
  });
  const { createSimCore } = await imp('src/sim/simCore.js');
  const core = createSimCore(wasm, () => ({ buffer: new ArrayBuffer(0) }));
  core.submit({ type: 'loadScene', id: scene, idBase: 1 });
  for (let k = 0; k < N; k++) {
    if (k === sparkAt) wasm.wasm_fire_ignition();
    wasm.step_frame();
    if (checkFrames.includes(k + 1)) hashes.set(k + 1, core.stateHash());
  }
  workerProducts = core.products();
  bondsAtN = wasm.get_bonds().length / 5;
} else {
  const bridge = await imp('src/sim/wasmBridge.js');
  const { loadClassicExperiment } = await imp('src/sim/experiments.js');
  const { default: SimState } = await imp('src/store/SimState.js');
  await bridge.initWasm();
  client = bridge.simClient();
  // Pause before the load so every timestamped command is queued before its frame.
  bridge.wasmSetPaused(true);
  await loadClassicExperiment(scene, { autoTrigger: !button });
  sparkAt = SimState.pendingIgnition?.frame ?? SimState.currentIgnition?.frame ?? 10;
  const waits = checkFrames.map((f) =>
    client.request('hash', {}, { atFrame: f }).then((h) => hashes.set(f, h)),
  );
  // The Spark button: same command the page sends, timestamped at the CLI frame.
  if (button) client.request('spark', {}, { atFrame: sparkAt });
  client.send('pauseAt', { frame: N });
  client.setSpeed(Infinity);
  bridge.wasmSetPaused(false);
  await Promise.all(waits);
  workerProducts = await client.request('products');
  // Mirror the final snapshot into SimState through the page path and count again.
  await new Promise((r) => setTimeout(r, 50));
  bridge.stepPhysicsWasm();
  const sym = new Map(SimState.atoms.map((a) => [a.id, a.symbol]));
  mirrorProducts = productsOf(
    SimState.atoms.map((a) => a.id),
    (id) => sym.get(id),
    SimState.bonds.map((b) => [b.a, b.b]),
  );
  bondsAtN = SimState.bonds.length;
}

let first = null;
for (const f of checkFrames) {
  const c = cliHash(f, sparkAt),
    b = hashes.get(f);
  if (c !== b && first === null) first = f;
  log(`frame ${String(f).padStart(5)}  cli=${c}  worker=${b}  ${c === b ? 'OK' : 'MISMATCH'}`);
}
let productsOk = true;
if (MOLECULES) {
  const cliProducts = cliMolecules(bin, scene, N, sparkAt);
  log(`PRODUCTS browser=${JSON.stringify(workerProducts)} cli=${JSON.stringify(cliProducts)}`);
  if (mirrorProducts) log(`PRODUCTS mirror=${JSON.stringify(mirrorProducts)}`);
  log(`H2O browser=${workerProducts.H2O ?? 0} cli=${cliProducts.H2O ?? 0}`);
  productsOk =
    JSON.stringify(workerProducts) === JSON.stringify(cliProducts) &&
    (!mirrorProducts || JSON.stringify(mirrorProducts) === JSON.stringify(workerProducts));
}
log(
  `${scene}: ${first === null ? 'PARITY' : 'DIVERGES at frame ' + first} (worker bonds@${N}: ${bondsAtN}, armed spark frame ${sparkAt}, mode ${RAW ? 'raw' : button ? 'button' : 'auto'}, path ${RAW ? 'in-thread' : 'Sim_Worker'})`,
);
client?.terminate();
process.exit(first === null && productsOk ? 0 : 1);
