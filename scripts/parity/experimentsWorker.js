#!/usr/bin/env node
/**
 * Child of `experiments.js` (split from it, subatomic-expansion task 1.14):
 * one Lab_Experiment on the Sim_Worker path, through the REAL browser
 * modules (experiments.js → wasmBridge.js → simClient.js → simWorker.js in
 * `worker_threads`, vendored wasm, stubbed DOM), loaded the way the
 * Lab_Drawer does, free-running at full speed to `pauseAt N`. Prints
 * `RESULT <json>`: the state hash at frame N (a timestamped request), the
 * worker's Product_Counts and those of the snapshot mirrored into SimState.
 *
 * A Subatomic_Layer entry (`experimentCatalogSubatomic.js`) also gets the
 * composition op script (`composition.js`) as `tickle` Commands by atom id
 * (`idBase` + load slot, as caseLegWorker.js), stamped at their frames, and
 * a `compEvents` and a `ledger` read stamped at every frame 1…N, so every
 * Composition_Event and Energy-ledger row (task 3.1) of the run is
 * collected. Its final composition comes from the last Snapshot through the
 * page mirror (`atom.comp`), Req 5.6.
 *
 *   node scripts/parity/experimentsWorker.js <id> <frames> [<preset>]
 * @module scripts/parity/experimentsWorker
 */
import { PHASE_A_EXPERIMENTS } from '../../src/data/experimentCatalogPhaseA.js';
import { SUBATOMIC_EXPERIMENTS } from '../../src/data/experimentCatalogSubatomic.js';
import { encodeRows, eventRows, tickleScript } from './composition.js';
import { mirrorSymbol } from './compareComp.js';
import { ledgerRows } from './ledger.js';

const TIMED = new Set(['spark', 'photolysis', 'thermal_pulse']);
const root = new URL('../../', import.meta.url);

async function runOne(id, N, config) {
  const { register } = await import('node:module');
  register('./hooks.js', import.meta.url);
  const { installDomStubs } = await import('./domStubs.js');
  const log = installDomStubs();
  const imp = (p) => import(new URL(p, root).href);
  const { productsOf } = await imp('src/sim/productsOf.js');
  const { drawSymbol } = await imp('src/sim/atomDraw.js');
  const bridge = await imp('src/sim/wasmBridge.js');
  const { loadClassicExperiment } = await imp('src/sim/experiments.js');
  const { default: SimState } = await imp('src/store/SimState.js');
  const entry = [...PHASE_A_EXPERIMENTS, ...SUBATOMIC_EXPERIMENTS].find((e) => e.id === id);
  const layer = SUBATOMIC_EXPERIMENTS.some((e) => e.id === id);
  await bridge.initWasm();
  const client = bridge.simClient();
  let cfg = null;
  if (config) {
    cfg = await client.request('config', { name: config });
    if (!cfg?.ok) throw new Error(`config ${config}: ${cfg?.error}`);
  }
  // Paused before the load, so every timestamped request is queued before its frame.
  bridge.wasmSetPaused(true);
  const idBase = SimState.nextId; // the i-th slot at load is id idBase + i
  await loadClassicExperiment(id, { autoTrigger: Boolean(entry?.trigger) });
  const ig = SimState.currentIgnition;
  const sparkAt = entry?.trigger && TIMED.has(ig?.type) ? (ig.frame ?? 10) : null;
  const script = layer ? tickleScript(N, SimState.atoms.length) : [];
  const replies = script.map((t) =>
    client.request('tickle', { id: idBase + t.slot, op: t.op }, { atFrame: t.atFrame }),
  );
  const reads = layer
    ? Array.from({ length: N }, (_, k) => client.request('compEvents', {}, { atFrame: k + 1 }))
    : [];
  const ledgerReads = layer // the Energy-ledger row of every frame (task 3.1)
    ? Array.from({ length: N }, (_, k) => client.request('ledger', {}, { atFrame: k + 1 }))
    : [];
  const t0 = performance.now();
  const hashP = client.request('hash', {}, { atFrame: N });
  client.send('pauseAt', { frame: N });
  client.setSpeed(Infinity);
  bridge.wasmSetPaused(false);
  const hash = await hashP;
  const ms = performance.now() - t0;
  const products = await client.request('products');
  const answers = await Promise.all(replies);
  const events = (await Promise.all(reads)).flatMap(eventRows);
  const ledger = (await Promise.all(ledgerReads)).flatMap((r, k) => ledgerRows(k + 1, r));
  // Mirror the final snapshot into SimState through the page path and count again.
  await new Promise((r) => setTimeout(r, 50));
  bridge.stepPhysicsWasm();
  // Named as the kernel counts them: a transmuted atom by its Z (task 1.14).
  const sym = new Map(SimState.atoms.map((a) => [a.id, mirrorSymbol(a, drawSymbol)]));
  const mirror = productsOf(
    SimState.atoms.map((a) => a.id),
    (x) => sym.get(x),
    SimState.bonds.map((b) => [b.a, b.b]),
  );
  const c0 = { z: NaN, n: NaN, ne: NaN, net: NaN, flags: 0 };
  const row = (a, c = a.comp ?? c0) => [a.id - idBase, c.z, c.n, c.ne, c.net, c.flags & 1];
  const comp = layer ? SimState.atoms.map((a) => row(a)) : [];
  const rejections = script.flatMap((t, i) =>
    answers[i] === 'ok' ? [] : [[t.atFrame, t.slot, t.op, answers[i]]],
  );
  const result = { id, N, sparkAt, ignition: ig?.type ?? null, hash, products, mirror, ms };
  const compPart = { layer, subatomic: SimState.subatomic === true, script, rejections };
  log(
    'RESULT ' +
      JSON.stringify({
        ...result,
        config: cfg?.config ?? null,
        ...compPart,
        comp,
        events: encodeRows(events),
        ledger: encodeRows(ledger),
      }),
  );
  client.terminate();
}

const [id, frames, config] = process.argv.slice(2);
await runOne(id, Number(frames), config ?? null);
