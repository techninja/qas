#!/usr/bin/env node
/**
 * Sim_Worker parity for the Phase A Lab_Experiments (task 3.24, Req 4.3).
 * For every `experimentCatalogPhaseA.js` entry, a child process loads the
 * scene through the REAL browser modules (experiments.js → wasmBridge.js →
 * simClient.js → simWorker.js in `worker_threads`, vendored wasm, stubbed
 * DOM) the way the Lab_Drawer does: `loadClassicExperiment(id, { autoTrigger:
 * entry.trigger })`, so `autoSpark` arms a spark / photolysis / thermal_pulse
 * at its catalog frame. The worker runs free at full speed to `pauseAt N`;
 * the final state hash is a timestamped command (`atFrame: N`) and the
 * Product_Counts come from the worker's `products` request and from the
 * snapshot mirrored into SimState. Both are compared with one CLI row,
 * `qas_sim <id> N --state-hash --molecules [--spark-at f] [--config p]`, at
 * the scene's catalog seed (the worker has no seed override).
 *
 *   node scripts/parity/experiments.js [ids...] [--frames N] [--config <preset>]
 *
 * Frame windows (bitwise parity, not the experiment outcome): DEFAULT_FRAMES
 * per scene, SHORT_FRAMES for the 120-water and 256-argon scenes; `--frames`
 * overrides both. Every window includes the frame-10 ignitions.
 * Exit code 1 on any hash or product mismatch.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cliRow } from './cli.js';
import { PHASE_A_EXPERIMENTS } from '../../src/data/experimentCatalogPhaseA.js';
export const DEFAULT_FRAMES = 600;
export const SHORT_FRAMES = 300;
/** ≥ 3 ms/frame scenes (120 H₂O solvent, 256 Ar). */
export const SHORT = new Set([
  'neutralization_3d',
  'nacl_dissolve_3d',
  'caf2_precipitate',
  'caf2_control',
  'argon_liquid',
  'argon_phase',
]);
const TIMED = new Set(['spark', 'photolysis', 'thermal_pulse']);
const root = new URL('../../', import.meta.url);
const bin =
  process.env.QAS_SIM_BIN ?? fileURLToPath(new URL('wasm-kernel/target/release/qas_sim', root));
const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i < 0 ? null : argv[i + 1];
};
const config = flag('--config');
const framesFlag = flag('--frames');
/** Same formula → count map with sorted keys (order-free comparison). */
const canon = (p) => JSON.stringify(Object.fromEntries(Object.entries(p ?? {}).sort()));

/** Child: one scene on the Sim_Worker path; prints `RESULT <json>`. */
async function runOne(id, N) {
  const { register } = await import('node:module');
  register('./hooks.js', import.meta.url);
  const { installDomStubs } = await import('./domStubs.js');
  const log = installDomStubs();
  const imp = (p) => import(new URL(p, root).href);
  const { productsOf } = await imp('src/sim/productsOf.js');
  const bridge = await imp('src/sim/wasmBridge.js');
  const { loadClassicExperiment } = await imp('src/sim/experiments.js');
  const { default: SimState } = await imp('src/store/SimState.js');
  const entry = PHASE_A_EXPERIMENTS.find((e) => e.id === id);
  await bridge.initWasm();
  const client = bridge.simClient();
  let cfg = null;
  if (config) {
    cfg = await client.request('config', { name: config });
    if (!cfg?.ok) throw new Error(`config ${config}: ${cfg?.error}`);
  }
  // Paused before the load, so the timestamped hash is queued before frame N.
  bridge.wasmSetPaused(true);
  await loadClassicExperiment(id, { autoTrigger: Boolean(entry?.trigger) });
  const ig = SimState.currentIgnition;
  const sparkAt = entry?.trigger && TIMED.has(ig?.type) ? (ig.frame ?? 10) : null;
  const t0 = performance.now();
  const hashP = client.request('hash', {}, { atFrame: N });
  client.send('pauseAt', { frame: N });
  client.setSpeed(Infinity);
  bridge.wasmSetPaused(false);
  const hash = await hashP;
  const ms = performance.now() - t0;
  const products = await client.request('products');
  // Mirror the final snapshot into SimState through the page path and count again.
  await new Promise((r) => setTimeout(r, 50));
  bridge.stepPhysicsWasm();
  const sym = new Map(SimState.atoms.map((a) => [a.id, a.symbol]));
  const mirror = productsOf(
    SimState.atoms.map((a) => a.id),
    (x) => sym.get(x),
    SimState.bonds.map((b) => [b.a, b.b]),
  );
  log(
    'RESULT ' +
      JSON.stringify({ id, N, sparkAt, ignition: ig?.type ?? null, hash, products, mirror, ms, config: cfg?.config ?? null }),
  );
  client.terminate();
}

async function main() {
  const known = new Set(PHASE_A_EXPERIMENTS.map((e) => e.id));
  const vals = new Set([config, framesFlag].filter(Boolean));
  const picked = argv.filter((a) => !a.startsWith('--') && !vals.has(a));
  const unknown = picked.filter((a) => !known.has(a));
  if (unknown.length) {
    console.error(`not a Phase A experiment: ${unknown.join(', ')}`);
    process.exit(2);
  }
  const ids = picked.length ? picked : [...known];
  const self = fileURLToPath(import.meta.url);
  let bad = 0;
  console.log(`Sim_Worker vs qas_sim, config ${config ?? 'default'}`);
  console.log('scene              frames  ignition        hash  products  worker_s  cli_s');
  for (const id of ids) {
    const N = Number(framesFlag ?? (SHORT.has(id) ? SHORT_FRAMES : DEFAULT_FRAMES));
    const t0 = performance.now();
    const childArgs = [self, '--one', id, '--frames', String(N)];
    if (config) childArgs.push('--config', config);
    const r = spawnSync(process.execPath, childArgs, { encoding: 'utf8' });
    const line = r.stdout.match(/^RESULT (.*)$/m)?.[1];
    const wall = (performance.now() - t0) / 1000;
    if (!line) {
      bad++;
      console.log(`${id}: worker run failed (exit ${r.status})\n${r.stdout}${r.stderr}`);
      continue;
    }
    const w = JSON.parse(line);
    const t1 = performance.now();
    const c = cliRow(bin, id, N, w.sparkAt, config);
    const cliS = (performance.now() - t1) / 1000;
    const hashOk = c.hash !== null && c.hash === w.hash;
    const prodOk = canon(c.products) === canon(w.products) && canon(w.mirror) === canon(w.products);
    if (!hashOk || !prodOk) bad++;
    const ign = w.sparkAt === null ? 'none' : `${w.ignition}@${w.sparkAt}`;
    console.log(
      `${id.padEnd(18)} ${String(N).padStart(6)}  ${ign.padEnd(14)} ${(hashOk ? 'OK' : 'DIFF').padStart(5)}  ${(prodOk ? 'OK' : 'DIFF').padStart(8)}  ${wall.toFixed(1).padStart(8)}  ${cliS.toFixed(1).padStart(5)}`,
    );
    if (!hashOk) console.log(`  hash   worker=${w.hash} cli=${c.hash}`);
    if (!prodOk)
      console.log(
        `  products worker=${canon(w.products)} mirror=${canon(w.mirror)} cli=${canon(c.products)}`,
      );
    else console.log(`  products ${canon(w.products)}`);
  }
  console.log(`${ids.length} experiments, ${bad} mismatched`);
  process.exit(bad ? 1 : 0);
}

if (argv.includes('--one')) await runOne(flag('--one'), Number(framesFlag));
else await main();
