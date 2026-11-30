#!/usr/bin/env node
/**
 * One Property 3 parity case on the three paths (task 3.25): the CLI
 * (`qas_sim --seed --config --spark-at --commands`), the raw Wasm_Build
 * (kernel exports called in a loop, the P3/P4 style), and the Sim_Worker
 * (the real browser modules: experiments.js → wasmBridge.js → simClient.js →
 * simWorker.js in `worker_threads`, stubbed DOM). The Wasm_Build and
 * Sim_Worker legs each run in their own child process, so the three legs of
 * a case run in parallel.
 *
 * A case is `{ scene, seed, preset, frames, autoTrigger, sparkAt, commands }`:
 * `seed` null = catalog seed, `preset` null = default, `sparkAt` the frame
 * the armed ignition fires (null: none), `commands` Sim_Worker messages
 * (`bath`, `gamma`, `config`, `spark`) with an `atFrame` < `frames`.
 *
 *   node scripts/parity/caseLegs.js worker|wasm '<case json>'   → `RESULT <json>`
 * @module scripts/parity/caseLegs
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = new URL('../../', import.meta.url);
const SELF = fileURLToPath(import.meta.url);
export const BIN =
  process.env.QAS_SIM_BIN ?? fileURLToPath(new URL('wasm-kernel/target/release/qas_sim', root));
/** Run a process; resolves with its exit code and combined output. */
const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', (code) => resolve({ code, out }));
  });
/** Formula → count from the `molecules` line of `qas_sim --molecules` (as cli.js). */
const parseMolecules = (out) =>
  Object.fromEntries(
    (out.match(/^\s*molecules\s+(.*)$/m)?.[1] ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => [t.slice(0, t.lastIndexOf(':')), Number(t.slice(t.lastIndexOf(':') + 1))]),
  );
/** Commands stable-sorted by frame (the order the worker and `--commands` apply them). */
const byFrame = (cmds) => cmds.map((c, i) => [c, i]).sort((a, b) => a[0].atFrame - b[0].atFrame || a[1] - b[1]).map(([c]) => c);
/** CLI leg. @returns {Promise<{hash: string|null, products: Record<string, number>}>} */
export async function cliLeg(c, bin = BIN) {
  const args = [c.scene, String(c.frames), '--state-hash', '--molecules', '--no-timing'];
  if (c.seed !== null) args.push('--seed', String(c.seed));
  if (c.preset) args.push('--config', c.preset);
  if (c.sparkAt !== null) args.push('--spark-at', String(c.sparkAt));
  const dir = mkdtempSync(join(tmpdir(), 'qas-p3-'));
  try {
    if (c.commands.length) {
      const file = join(dir, 'commands.json');
      writeFileSync(file, JSON.stringify(c.commands));
      args.push('--commands', file);
    }
    const { code, out } = await run(bin, args);
    if (code !== 0) throw new Error(`qas_sim exit ${code}: ${out.slice(-400)}`);
    return { hash: out.match(/HASH\t(\w+)/)?.[1] ?? null, products: parseMolecules(out) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** Wasm_Build or Sim_Worker leg in a child process. */
export async function childLeg(mode, c) {
  const { code, out } = await run(process.execPath, [SELF, mode, JSON.stringify(c)]);
  const line = out.match(/^RESULT (.*)$/m)?.[1];
  if (code !== 0 || !line) throw new Error(`${mode} leg exit ${code}: ${out.slice(-800)}`);
  return JSON.parse(line);
}
/** All three legs of a case, in parallel. */
export async function runCase(c) {
  const [cli, wasm, worker] = await Promise.all([cliLeg(c), childLeg('wasm', c), childLeg('worker', c)]);
  return { cli, wasm, worker };
}
/** Child: the raw Wasm_Build, no JS modules between frames. */
async function wasmLeg(c) {
  const { loadWasm, wasmStateHash } = await import('../validate/tests/parityWasm.js');
  const { products } = await import('../../src/sim/simCoreReads.js');
  const w = await loadWasm();
  if (!w) throw new Error('Wasm_Build missing');
  w.wasm_init();
  if (c.preset) w.wasm_set_config(c.preset);
  const ok = c.seed === null ? w.wasm_load_scene(c.scene) : w.wasm_load_scene_seeded(c.scene, BigInt(c.seed));
  if (!ok) throw new Error(`load ${c.scene} failed`);
  const cmds = byFrame(c.commands);
  let next = 0;
  for (let k = 0; k < c.frames; k++) {
    for (; next < cmds.length && cmds[next].atFrame <= k; next++) {
      const m = cmds[next];
      if (m.type === 'bath') w.wasm_set_bath(m.t, m.morseScale ?? 1);
      else if (m.type === 'gamma') w.wasm_set_gamma(m.g);
      else if (m.type === 'config') w.wasm_set_config(m.name);
      else if (m.type === 'spark') w.wasm_fire_ignition();
      else throw new Error(`unknown command ${m.type}`);
    }
    if (k === c.sparkAt) w.wasm_fire_ignition();
    w.step_frame();
  }
  return { hash: wasmStateHash(w), products: products(w) };
}
/** Child: the Sim_Worker path, driven the way the Lab_Drawer and controls drive it. */
async function workerLeg(c, log) {
  const imp = (p) => import(new URL(p, root).href);
  const { productsOf } = await imp('src/sim/productsOf.js');
  const bridge = await imp('src/sim/wasmBridge.js');
  const { loadClassicExperiment } = await imp('src/sim/experiments.js');
  const { default: SimState } = await imp('src/store/SimState.js');
  await bridge.initWasm();
  const client = bridge.simClient();
  if (c.preset) {
    const r = await client.request('config', { name: c.preset });
    if (!r?.ok) throw new Error(`config ${c.preset}: ${r?.error}`);
  }
  // Paused before the load, so every timestamped command is queued before its frame.
  bridge.wasmSetPaused(true);
  await loadClassicExperiment(c.scene, { autoTrigger: c.autoTrigger, ...(c.seed === null ? {} : { seed: c.seed }) });
  if (SimState.activeExperiment !== c.scene) throw new Error(`loadClassicExperiment(${c.scene}) did not load`);
  const ig = SimState.currentIgnition;
  // The commands the page sends (wasmSetBath, wasmSetGamma, the preset selector,
  // the Spark button), timestamped at their frame.
  const replies = c.commands.map((m) => {
    const { atFrame, type, ...args } = m;
    if (type === 'spark') Object.assign(args, { cx: (SimState.domainW ?? 2000) * 0.5, cy: (SimState.domainH ?? 1200) * 0.5 });
    return client.request(type, args, { atFrame });
  });
  const hashP = client.request('hash', {}, { atFrame: c.frames });
  client.send('pauseAt', { frame: c.frames });
  client.setSpeed(Infinity);
  bridge.wasmSetPaused(false);
  const hash = await hashP;
  const applied = await Promise.all(replies);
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
  client.terminate();
  return { hash, products, mirror, applied, ignition: ig ?? null };
}
const [mode, json] = process.argv.slice(2);
if (mode === 'wasm' || mode === 'worker') {
  const c = JSON.parse(json);
  let log = console.log;
  if (mode === 'worker') {
    const { register } = await import('node:module');
    register('./hooks.js', import.meta.url);
    const { installDomStubs } = await import('./domStubs.js');
    log = installDomStubs();
  }
  const r = mode === 'wasm' ? await wasmLeg(c) : await workerLeg(c, log);
  log('RESULT ' + JSON.stringify(r));
  process.exit(0);
}
