#!/usr/bin/env node
/**
 * Sim_Worker parity for the Lab_Experiments (task 3.24, Req 4.3): every
 * `experimentCatalogPhaseA.js` entry and, since subatomic-expansion task
 * 1.14 (Req 5.6, 6.5, 20.4), every `experimentCatalogSubatomic.js` entry.
 * A child process (`experimentsWorker.js`) loads the scene through the REAL
 * browser modules the way the Lab_Drawer does: `loadClassicExperiment(id,
 * { autoTrigger: entry.trigger })`, so `autoSpark` arms a spark /
 * photolysis / thermal_pulse at its catalog frame. The worker runs free at
 * full speed to `pauseAt N`; the final state hash is a timestamped command
 * (`atFrame: N`) and the Product_Counts come from the worker's `products`
 * request and from the snapshot mirrored into SimState. Both are compared
 * with one CLI row, `qas_sim <id> N --state-hash --molecules [--spark-at f]
 * [--config p]`, at the scene's catalog seed (the worker has no seed override).
 *
 * A Subatomic_Layer scene also runs the composition op script
 * (`composition.js`): the worker by atom id, the CLI by slot (`--tickle`,
 * with `--atoms --events`). Its final per-atom Z, N, e, net charge and
 * Unsupported_Element marker (the mirrored Snapshot vs the `--atoms`
 * columns), every Composition_Event (dE bit for bit), every frame's
 * Energy-ledger row (worker `ledger` reads vs `--ledger` LG lines, task 3.1),
 * every Decay_Event under the Decay_Clock `decay.js::DECAY_SCALE`, or the
 * scene's own (task 3.11; worker
 * `decayLog` reads vs the `--events` DE lines, task 3.2), every frame's
 * Radiation_Particle buffer after the `particles.js` spawns (worker
 * `particles` reads vs the `--particles` P lines, task 3.5) and the rejected
 * ops must be equal too (the `comp` column).
 *
 * Every entry, the layer on or off, compares each frame's photolysis hits (worker `photolysisHits` reads
 * vs the `--photolysis` PH lines, also in `cliCompArgs`; task 15.8): the `photo` column, count or DIFF.
 *
 *   node scripts/parity/experiments.js [ids...] [--frames N] [--config <preset>]
 *
 * Frame windows (bitwise parity, not the experiment outcome): DEFAULT_FRAMES
 * per scene, SHORT_FRAMES for the 120-water and 256-argon scenes; `--frames`
 * overrides both. Every window includes the frame-10 ignitions.
 * Exit code 1 on any hash, product or composition mismatch.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cliRow } from './cli.js';
import { cliCompArgs, decodeRows } from './composition.js';
import { compMismatch, compSummary } from './compareComp.js';
import { photolysisMismatch } from './tracks.js';
import { PHASE_A_EXPERIMENTS } from '../../src/data/experimentCatalogPhaseA.js';
import { SUBATOMIC_EXPERIMENTS } from '../../src/data/experimentCatalogSubatomic.js';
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
/** The Lab_Experiments this script checks. */
export const LAB_EXPERIMENTS = [...PHASE_A_EXPERIMENTS, ...SUBATOMIC_EXPERIMENTS];
const root = new URL('../../', import.meta.url);
const bin =
  process.env.QAS_SIM_BIN ?? fileURLToPath(new URL('wasm-kernel/target/release/qas_sim', root));
const WORKER = fileURLToPath(new URL('./experimentsWorker.js', import.meta.url));
const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i < 0 ? null : argv[i + 1];
};
const config = flag('--config');
const framesFlag = flag('--frames');
/** Same formula → count map with sorted keys (order-free comparison). */
const canon = (p) => JSON.stringify(Object.fromEntries(Object.entries(p ?? {}).sort()));
const cell = (ok, w) => (ok === null ? '-' : ok ? 'OK' : 'DIFF').padStart(w);

/** The composition check of a worker result against its CLI row: null when equal. */
function compCheck(w, cliOut) {
  if (!w.layer) return null;
  if (!w.subatomic) return 'the worker Snapshot has the Subatomic_Layer off';
  const rows = {
    events: decodeRows(w.events),
    ledger: decodeRows(w.ledger),
    decays: decodeRows(w.decays),
    particles: decodeRows(w.particles),
    interacts: decodeRows(w.interacts ?? []), // task 3.9
    captures: decodeRows(w.captures ?? []), // task 3.23
    tracks: decodeRows(w.tracks ?? []), // task 3.27
    rays: decodeRows(w.rays ?? []),
    births: decodeRows(w.births ?? []), // task 13.1
  };
  return compMismatch({ ...w, ...rows }, cliOut);
}

async function main() {
  const known = new Set(LAB_EXPERIMENTS.map((e) => e.id));
  const vals = new Set([config, framesFlag].filter(Boolean));
  const picked = argv.filter((a) => !a.startsWith('--') && !vals.has(a));
  const unknown = picked.filter((a) => !known.has(a));
  if (unknown.length) {
    console.error(`not a Phase A or Subatomic_Layer experiment: ${unknown.join(', ')}`);
    process.exit(2);
  }
  const ids = picked.length ? picked : [...known];
  let bad = 0;
  console.log(`Sim_Worker vs qas_sim, config ${config ?? 'default'}`);
  console.log(
    'scene              frames  ignition        hash  products  comp  photo  worker_s  cli_s',
  );
  for (const id of ids) {
    const N = Number(framesFlag ?? (SHORT.has(id) ? SHORT_FRAMES : DEFAULT_FRAMES));
    const t0 = performance.now();
    const childArgs = [WORKER, id, String(N), ...(config ? [config] : [])];
    const r = spawnSync(process.execPath, childArgs, { encoding: 'utf8', maxBuffer: 1 << 28 });
    const line = r.stdout.match(/^RESULT (.*)$/m)?.[1];
    const wall = (performance.now() - t0) / 1000;
    if (!line) {
      bad++;
      console.log(`${id}: worker run failed (exit ${r.status})\n${r.stdout}${r.stderr}`);
      continue;
    }
    const w = JSON.parse(line);
    const t1 = performance.now();
    const extra = w.layer ? cliCompArgs(w.script, w.spawns, w.decayScale) : ['--photolysis'];
    const c = cliRow(bin, id, N, w.sparkAt, config, extra);
    const cliS = (performance.now() - t1) / 1000;
    const hashOk = c.hash !== null && c.hash === w.hash;
    const prodOk = canon(c.products) === canon(w.products) && canon(w.mirror) === canon(w.products);
    const comp = compCheck(w, c.out);
    // Task 15.8: every entry's photolysis hits, the layer on or off, against the PH lines.
    const hits = decodeRows(w.photolysis ?? []);
    const ph = photolysisMismatch(hits, c.out);
    if (!hashOk || !prodOk || comp || ph) bad++;
    const ign = w.sparkAt === null ? 'none' : `${w.ignition}@${w.sparkAt}`;
    console.log(
      `${id.padEnd(18)} ${String(N).padStart(6)}  ${ign.padEnd(14)} ${cell(hashOk, 5)}  ${cell(prodOk, 8)}  ${cell(w.layer ? !comp : null, 4)}  ${(ph ? 'DIFF' : String(hits.length)).padStart(5)}  ${wall.toFixed(1).padStart(8)}  ${cliS.toFixed(1).padStart(5)}`,
    );
    if (ph) console.log(`  ${ph}`);
    if (!hashOk) console.log(`  hash   worker=${w.hash} cli=${c.hash}`);
    if (!prodOk)
      console.log(
        `  products worker=${canon(w.products)} mirror=${canon(w.mirror)} cli=${canon(c.products)}`,
      );
    else console.log(`  products ${canon(w.products)}`);
    if (comp) console.log(`  ${comp}`);
    else if (w.layer) console.log(`  ${compSummary({ ...w, decays: decodeRows(w.decays) })}`);
  }
  console.log(`${ids.length} experiments, ${bad} mismatched`);
  process.exit(bad ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
