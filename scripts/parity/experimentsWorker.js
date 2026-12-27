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
 * the spawn script (`particles.js`, task 3.5) as `particle` Commands, and a
 * `compEvents`, a `ledger`, a `decayLog`, a `particles` read, (task 3.27)
 * `trackVerts` and `photonRays` and (task 13.1) `particleBirths` reads stamped at every frame 1…N, so every
 * Composition_Event, Energy-ledger row (task 3.1), Decay_Event (task 3.2, under the `decayScale` the
 * CLI's `--decay-scale` gives, or the scene's own clock, task 3.11, as the `decayInfo` read finds it),
 * particle row, track vertex, Photon_Ray and (15.8, every entry) photolysis hit of the run is collected. Its final composition comes from the last
 * Snapshot through the page mirror (`atom.comp`), Req 5.6, and a `bornAtoms` read at N gives
 * the atoms the kernel made from stopped particles, which the mirror must hold by their ids (3.21).
 *
 *   node scripts/parity/experimentsWorker.js <id> <frames> [<preset>]
 * @module scripts/parity/experimentsWorker
 */
import { PHASE_A_EXPERIMENTS } from '../../src/data/experimentCatalogPhaseA.js';
import { SUBATOMIC_EXPERIMENTS } from '../../src/data/experimentCatalogSubatomic.js';
import { encodeRows, eventRows, tickleScript } from './composition.js';
import { mirrorSymbol } from './compareComp.js';
import { DECAY_AT, decayRows, parityDecayScale } from './decay.js';
import { interactRows } from './interact.js';
import { XS_SCALE, captureRows } from './capture.js';
import { ledgerRows } from './ledger.js';
import { particleRows, particleScript } from './particles.js';
import { birthRows, photolysisRows, rayRows, trackRows } from './tracks.js';
import { BORN_ID_BASE } from '../../src/sim/simCoreState.js';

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
  // The CLI's `--cross-section-scale` (task 3.23), before the first step.
  if (layer) client.request('crossSectionScale', { scale: XS_SCALE }, { atFrame: 0 });
  const replies = script.map((t) =>
    client.request('tickle', { id: idBase + t.slot, op: t.op }, { atFrame: t.atFrame }),
  );
  /** A read of `type` stamped at every frame 1…N (none on a layer-off entry). */
  const perFrame = (type) =>
    layer ? Array.from({ length: N }, (_, k) => client.request(type, {}, { atFrame: k + 1 })) : [];
  // The particle buffer after every frame (task 3.5), read before that frame's spawns as the
  // CLI prints its P lines; then the CLI's `--particle` spawns, after their frame's tickles.
  const particleReads = perFrame('particles');
  const birthReads = perFrame('particleBirths'); // task 13.1: a spawn at k is frame k + 1's birth
  const spawns = layer ? particleScript(N) : [];
  for (const { atFrame, type, ...s } of spawns) client.request(type, s, { atFrame });
  // The CLI's `--decay-scale f:s` (3.2, 3.23) after its frame's spawns; none on a scene clock (3.11).
  const ds = layer ? parityDecayScale((await client.request('decayInfo')).scale) : null;
  if (ds !== null) client.request('decayScale', { scale: ds }, { atFrame: DECAY_AT });
  // Every frame's Composition_Events, ledger row (3.1), Decay_, Interaction_ (3.9) and
  // Capture_Events (3.23), track vertices and Photon_Rays (3.27), photolysis hits (15.8, every entry).
  const [reads, ledgerReads, decayReads] = ['compEvents', 'ledger', 'decayLog'].map(perFrame);
  const late = ['interactLog', 'captureLog', 'trackVerts', 'photonRays'].map(perFrame);
  const phReads = Array.from({ length: N }, (_, k) => client.request('photolysisHits', {}, { atFrame: k + 1 })); // prettier-ignore
  const t0 = performance.now();
  const hashP = client.request('hash', {}, { atFrame: N });
  const bornP = layer ? client.request('bornAtoms', {}, { atFrame: N }) : Promise.resolve([]); // task 3.21
  client.send('pauseAt', { frame: N });
  client.setSpeed(Infinity);
  bridge.wasmSetPaused(false);
  const hash = await hashP;
  const born = await bornP;
  const ms = performance.now() - t0;
  const products = await client.request('products');
  const answers = await Promise.all(replies);
  const events = (await Promise.all(reads)).flatMap(eventRows);
  const ledger = (await Promise.all(ledgerReads)).flatMap((r, k) => ledgerRows(k + 1, r));
  const decays = (await Promise.all(decayReads)).flatMap(decayRows);
  // prettier-ignore
  const rowsOf = [interactRows, captureRows, (r, k) => trackRows(k + 1, r), (r, k) => rayRows(k + 1, r)];
  const [interacts, captures, tracks, rays] = await Promise.all(late.map(async (p, i) => (await Promise.all(p)).flatMap(rowsOf[i]))); // prettier-ignore
  const particles = (await Promise.all(particleReads)).flatMap((r, k) => particleRows(k + 1, r));
  const births = (await Promise.all(birthReads)).flatMap((r, k) => birthRows(k + 1, r));
  const photolysis = (await Promise.all(phReads)).flatMap((r, k) => photolysisRows(k + 1, r));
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
  // By load index (= slot at load), a kernel-born atom by its kernel slot from its page id (task 3.21).
  const bornSlot = new Map(born.map(([slot, , id]) => [id, slot]));
  const unmirrored = born.find(([, p, id]) => id !== BORN_ID_BASE + p || !sym.has(id));
  if (unmirrored) throw new Error(`kernel-born atom ${unmirrored} not mirrored by its id`);
  const slotOf = (a) => bornSlot.get(a.id) ?? a.id - idBase;
  const row = (a, c = a.comp ?? c0) => [slotOf(a), c.z, c.n, c.ne, c.net, c.flags & 1];
  const comp = layer ? SimState.atoms.map((a) => row(a)) : [];
  const rejections = script.flatMap((t, i) =>
    answers[i] === 'ok' ? [] : [[t.atFrame, t.slot, t.op, answers[i]]],
  );
  const result = { id, N, sparkAt, ignition: ig?.type ?? null, hash, products, mirror, ms };
  const compPart = { layer, subatomic: SimState.subatomic === true, script, spawns, rejections };
  log(
    'RESULT ' +
      JSON.stringify({
        ...result,
        config: cfg?.config ?? null,
        ...compPart,
        decayScale: ds,
        comp,
        ...Object.fromEntries(Object.entries({ events, ledger, decays, particles, interacts, captures, tracks, rays, births, photolysis }).map(([k, r]) => [k, encodeRows(r)])), // prettier-ignore
        born: born.map(([slot, pid]) => [slot, pid]),
      }),
  );
  client.terminate();
}

const [id, frames, config] = process.argv.slice(2);
await runOne(id, Number(frames), config ?? null);
