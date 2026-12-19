/**
 * The Sim_Worker leg of a parity case (split from caseLegs.js, which runs it
 * in a child process with the module hooks and DOM stubs installed): the
 * real browser modules (experiments.js → wasmBridge.js → simClient.js →
 * simWorker.js in `worker_threads`), driven the way the Lab_Drawer and the
 * controls drive them. Case commands go by atom id (`workerCommand`,
 * caseCommands.js), timestamped at their frame. The browser modules load
 * only when the leg runs, after the hooks are registered. For Property 6
 * (subatomic task 1.15) it also returns, from reads stamped at each frame,
 * every Composition_Event (`compEvents`), Energy-ledger row (`ledger`, task
 * 3.1), Decay_Event (`decayLog`, 3.2), Interaction_ and Capture_Event
 * (`interactLog`, `captureLog`, 3.15), frame's particle buffer (`particles`,
 * 3.5), track vertex and Photon_Ray (`trackVerts`, `photonRays`, 3.27),
 * Particle_Birth (`particleBirths`, 13.1), photolysis hit (`photolysisHits`,
 * 15.8), the atoms the kernel made from stopped particles (`bornAtoms`,
 * 3.21) and the final Snapshot's composition
 * through the mirror (`atom.comp`), by load index, a born or Z-placed (13.3) atom's by slot.
 * @module scripts/parity/caseLegWorker
 */
import { workerCommand } from './caseCommands.js';
import { placedSlots } from './addAtoms.js';
import { mirrorSymbol } from './compareComp.js';
import { encodeRows, eventRows } from './composition.js';
import { decayRows } from './decay.js';
import { captureRows } from './capture.js';
import { interactRows } from './interact.js';
import { ledgerRows } from './ledger.js';
import { particleRows } from './particles.js';
import { birthRows, photolysisRows, rayRows, trackRows } from './tracks.js';
import { BORN_ID_BASE } from '../../src/sim/simCoreState.js';

const root = new URL('../../', import.meta.url);
/** Composition of an atom the Snapshot carries none for (a v1 snapshot). */
const NO_COMP = { z: NaN, n: NaN, ne: NaN, net: NaN, flags: NaN };

/**
 * Mirror the newest snapshot into SimState until it is the one at `frame`
 * (the worker publishes it after `pauseAt`), at most about a second.
 */
async function mirrorFrame(bridge, SimState, frame) {
  for (let k = 0; k < 40; k++) {
    await new Promise((r) => setTimeout(r, k ? 25 : 50));
    bridge.stepPhysicsWasm();
    if (SimState.simFrame === frame) return;
  }
}

/** Child: the Sim_Worker path, driven the way the Lab_Drawer and controls drive it. */
export async function workerLeg(c, log) {
  const imp = (p) => import(new URL(p, root).href);
  const { productsOf } = await imp('src/sim/productsOf.js');
  const { drawSymbol } = await imp('src/sim/atomDraw.js');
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
  // wasmLoadScene reserves ids from SimState.nextId: the i-th slot at load is id idBase + i.
  const idBase = SimState.nextId;
  await loadClassicExperiment(c.scene, {
    autoTrigger: c.autoTrigger,
    ...(c.seed === null ? {} : { seed: c.seed }),
  });
  if (SimState.activeExperiment !== c.scene)
    throw new Error(`loadClassicExperiment(${c.scene}) did not load`);
  if (SimState.atoms.length && SimState.atoms[0].id !== idBase)
    throw new Error(`id base ${SimState.atoms[0].id} ≠ ${idBase}`);
  const ig = SimState.currentIgnition;
  // The events of the step to frame k, read at k before that frame's
  // commands (a switch off at k drops them; the CLI printed them after the
  // step). Sent first: due requests apply in arrival order (subatomic task 1.15).
  // Every other part of the step to frame k (tasks 3.1–3.27, 3.15) is read the same way.
  const perFrame = (type) =>
    Array.from({ length: c.frames }, (_, k) => client.request(type, {}, { atFrame: k + 1 }));
  const kinds = ['compEvents', 'ledger', 'decayLog', 'particles', 'trackVerts', 'photonRays'];
  const [reads, ledgerReads, decayReads, particleReads, trackReads, rayReads] = kinds.map(perFrame);
  const [ixReads, ncReads] = ['interactLog', 'captureLog'].map(perFrame); // task 3.15
  const [birthReads, phReads] = ['particleBirths', 'photolysisHits'].map(perFrame); // tasks 13.1, 15.8
  // The commands the page sends (wasmSetBath, wasmSetGamma, the preset selector,
  // the Spark button, trap and impulse by atom id), timestamped at their frame.
  const replies = c.commands.map((m) => {
    const [type, args] = workerCommand(m, idBase);
    if (type === 'spark')
      Object.assign(args, {
        cx: (SimState.domainW ?? 2000) * 0.5,
        cy: (SimState.domainH ?? 1200) * 0.5,
      });
    return client.request(type, args, { atFrame: m.atFrame });
  });
  const hashP = client.request('hash', {}, { atFrame: c.frames });
  // The atoms the kernel made from stopped particles (task 3.21): kernel slot, particle id, page id.
  const bornP = client.request('bornAtoms', {}, { atFrame: c.frames });
  client.send('pauseAt', { frame: c.frames });
  client.setSpeed(Infinity);
  bridge.wasmSetPaused(false);
  const hash = await hashP;
  const born = await bornP;
  const applied = await Promise.all(replies);
  const products = await client.request('products');
  // Commands the worker applied at a frame other than their stamp.
  const late = (await client.request('eventLog')).filter(
    (e) => Number.isInteger(e.cmd.atFrame) && e.frame !== e.cmd.atFrame,
  );
  const events = (await Promise.all(reads)).flatMap(eventRows);
  const ledger = (await Promise.all(ledgerReads)).flatMap((r, k) => ledgerRows(k + 1, r));
  const decays = (await Promise.all(decayReads)).flatMap(decayRows);
  const interacts = (await Promise.all(ixReads)).flatMap(interactRows);
  const captures = (await Promise.all(ncReads)).flatMap(captureRows);
  const particles = (await Promise.all(particleReads)).flatMap((r, k) => particleRows(k + 1, r));
  const [tracks, rays, births, photolysis] = await Promise.all([[trackReads, trackRows], [rayReads, rayRows], [birthReads, birthRows], [phReads, photolysisRows]].map(async ([p, rowsOf]) => (await Promise.all(p)).flatMap((r, k) => rowsOf(k + 1, r)))); // prettier-ignore
  // Mirror the final snapshot into SimState through the page path and count again.
  await mirrorFrame(bridge, SimState, c.frames);
  // Named as the kernel counts them: a transmuted atom by its Z (subatomic task 1.14).
  const sym = new Map(SimState.atoms.map((a) => [a.id, mirrorSymbol(a, drawSymbol)]));
  const mirror = productsOf(
    SimState.atoms.map((a) => a.id),
    (x) => sym.get(x),
    SimState.bonds.map((b) => [b.a, b.b]),
  );
  // Final Snapshot composition (Req 5.6) by load index, mapped by the caller; born (3.21) and placed atoms by slot.
  const bornSlot = new Map([...born.map(([slot, , id]) => [id, slot]), ...placedSlots(c.commands, applied)]); // prettier-ignore
  const unmirrored = born.find(([, p, id]) => id !== BORN_ID_BASE + p || !SimState.atoms.some((a) => a.id === id)); // prettier-ignore
  if (unmirrored)
    throw new Error(`kernel-born atom [slot, particle, id] ${unmirrored} not mirrored by its id`);
  const comp = SimState.atoms.map((a) => {
    const m = a.comp ?? NO_COMP;
    return [bornSlot.get(a.id) ?? a.id - idBase, m.z, m.n, m.ne, m.net, m.flags];
  });
  client.terminate();
  const snap = {
    frame: SimState.simFrame,
    comp: encodeRows(comp),
    events: encodeRows(events),
    ledger: encodeRows(ledger),
    decays: encodeRows(decays),
    interacts: encodeRows(interacts),
    captures: encodeRows(captures),
    particles: encodeRows(particles),
    born: encodeRows(born.map(([slot, pid]) => [slot, pid])),
    ...Object.fromEntries(Object.entries({ tracks, rays, births, photolysis }).map(([k, r]) => [k, encodeRows(r)])), // prettier-ignore
  };
  return { hash, products, mirror, applied, late, ignition: ig ?? null, ...snap };
}
