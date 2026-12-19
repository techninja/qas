#!/usr/bin/env node
/**
 * One Property 3 parity case on the three paths (task 3.25; with trap and
 * impulse commands, canvas-first-ui Property 2, task 5.2): the CLI
 * (`qas_sim --seed --config --spark-at --commands`), the raw Wasm_Build
 * (kernel exports called in a loop, the P3/P4 style), and the Sim_Worker
 * (the real browser modules: experiments.js → wasmBridge.js → simClient.js →
 * simWorker.js in `worker_threads`, stubbed DOM). The Wasm_Build and
 * Sim_Worker legs each run in their own child process, so the three legs of
 * a case run in parallel.
 *
 * A case is `{ scene, seed, preset, frames, autoTrigger, sparkAt, commands }`:
 * `seed` null = catalog seed, `preset` null = default, `sparkAt` the frame
 * the armed ignition fires (null: none), `commands` case commands (`bath`,
 * `gamma`, `config`, `spark`, `trap`, `impulse`, `tickle`, `subatomic`, `decayScale`, `particle`)
 * with an `atFrame` < `frames`. `caseCommands.js` writes each one per leg:
 * trap, impulse and tickle by kernel slot for the CLI and the Wasm_Build, by
 * atom id for the Sim_Worker. The child legs are `caseLegWasm.js` and
 * `caseLegWorker.js`. Every leg also returns the final composition rows,
 * every Composition_Event (Property 6, subatomic task 1.15), every
 * frame's Energy-ledger row (task 3.1) and particle buffer (task 3.5).
 *
 *   node scripts/parity/caseLegs.js worker|wasm '<case json>'   → `RESULT <json>`
 * @module scripts/parity/caseLegs
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMolecules, run } from './cli.js';
import { cliCommand } from './caseCommands.js';
import { cliEvents, cliRejections } from './composition.js';
import { cliCompBlock } from './compareComp.js';
import { cliDecays } from './decay.js';
import { cliInteracts } from './interact.js';
import { cliCaptures } from './capture.js';
import { cliLedger } from './ledger.js';
import { cliBorn, cliParticleRefusals, cliParticles } from './particles.js';
import { cliBirths, cliPhotolysis, cliRays, cliTracks } from './tracks.js';
import { cliAdds } from './addAtoms.js';
import { cliSceneBeams } from './sceneBeams.js';
import { wasmLeg } from './caseLegWasm.js';
import { workerLeg } from './caseLegWorker.js';
const root = new URL('../../', import.meta.url);
const SELF = fileURLToPath(import.meta.url);
export const BIN =
  process.env.QAS_SIM_BIN ?? fileURLToPath(new URL('wasm-kernel/target/release/qas_sim', root));
/**
 * CLI leg; `rejections` the `[frame, slot, op, reason]` of each rejected
 * tickle (task 1.14); `comp` the final `[slot, z, n, ne, net, flags]` rows
 * (`--comp`) and `events` every Composition_Event (`--events` CE lines),
 * subatomic task 1.15; `ledger` every frame's Energy-ledger row (`--ledger`
 * LG lines, task 3.1); `decays` every Decay_Event (`--events` DE lines, task
 * 3.2); `particles` every frame's particle rows (`--particles` P lines) and
 * `particleRefusals` the `[particle]` lines (task 3.5); `born` the BORN
 * lines (task 3.21); `tracks` and `rays` every frame's TV and PR lines
 * (`--tracks`, task 3.27); `births` every PB line (`--births`, task 13.1);
 * `interacts` and `captures` every IX and NC line (`--events`, task 3.15);
 * `adds` every `[add]` line (task 13.3); `sceneBeams` every `[beam] frame=…
 * on=…` line (task 15.5); `photolysis` every PH line (`--photolysis`, task
 * 15.8, the layer on or off). Everything is read from stderr.
 * @returns {Promise<{hash: string|null, products: Record<string, number>, rejections: any[][], comp: number[][], events: number[][], ledger: number[][], decays: number[][], interacts: number[][], captures: number[][], particles: number[][], particleRefusals: any[][], born: number[][], tracks: number[][], rays: number[][], births: number[][], adds: number[][], sceneBeams: [number, boolean][], photolysis: number[][]}>}
 */
export async function cliLeg(c, bin = BIN) {
  const args = [c.scene, String(c.frames), '--state-hash', '--molecules', '--no-timing'];
  args.push('--events', '--comp', '--ledger', '--particles', '--tracks', '--births');
  args.push('--photolysis'); // task 15.8
  if (c.seed !== null) args.push('--seed', String(c.seed));
  if (c.preset) args.push('--config', c.preset);
  if (c.sparkAt !== null) args.push('--spark-at', String(c.sparkAt));
  const dir = mkdtempSync(join(tmpdir(), 'qas-p3-'));
  try {
    if (c.commands.length) {
      const file = join(dir, 'commands.json');
      writeFileSync(file, JSON.stringify(c.commands.map(cliCommand)));
      args.push('--commands', file);
    }
    const { code, out, err } = await run(bin, args);
    if (code !== 0) throw new Error(`qas_sim exit ${code}: ${out.slice(-400)}`);
    return {
      hash: err.match(/HASH\t(\w+)/)?.[1] ?? null,
      products: parseMolecules(err),
      rejections: cliRejections(err),
      comp: cliCompBlock(err),
      events: cliEvents(err),
      ledger: cliLedger(err),
      decays: cliDecays(err),
      interacts: cliInteracts(err),
      captures: cliCaptures(err),
      particles: cliParticles(err),
      particleRefusals: cliParticleRefusals(err),
      born: cliBorn(err),
      tracks: cliTracks(err),
      rays: cliRays(err),
      births: cliBirths(err),
      adds: cliAdds(err), // task 13.3: the `[add]` lines of the Z_Placements
      sceneBeams: cliSceneBeams(err), // task 15.5: the `[beam] frame=… on=…` lines
      photolysis: cliPhotolysis(err), // task 15.8: the PH lines
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** Wasm_Build or Sim_Worker leg in a child process. */
export async function childLeg(mode, c) {
  const { code, out, stdout } = await run(process.execPath, [SELF, mode, JSON.stringify(c)]);
  const line = stdout.match(/^RESULT (.*)$/m)?.[1];
  if (code !== 0 || !line) throw new Error(`${mode} leg exit ${code}: ${out.slice(-800)}`);
  return JSON.parse(line);
}
/** All three legs of a case, in parallel. */
export async function runCase(c) {
  const [cli, wasm, worker] = await Promise.all([
    cliLeg(c),
    childLeg('wasm', c),
    childLeg('worker', c),
  ]);
  return { cli, wasm, worker };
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
  // Exit once the line is out: a pipe write is asynchronous on macOS, so
  // exiting at once cut a RESULT line past 64 KiB (290 ledger rows, task 3.2).
  process.stdout.write(`RESULT ${JSON.stringify(r)}\n`, () => process.exit(0));
}
