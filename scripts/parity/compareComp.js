/**
 * Composition comparison of one parity leg against the CLI (subatomic-expansion
 * task 1.14, Req 5.6, 6.5): the final per-atom `[slot, z, n, ne, net,
 * unsupported]` rows, every Composition_Event (dE bit for bit) and the
 * rejected ops, read from the `qas_sim --atoms --events --tickle` stderr
 * (`composition.js`). Property 6 (task 1.15) compares the whole Snapshot
 * flags instead, from `qas_sim --comp` (`cliCompBlock`), `get_composition`
 * (`snapRows`) and the mirrored Snapshot (`legsCompMismatch`).
 * @module scripts/parity/compareComp
 */
import { TICKLE_RESULTS } from '../../src/sim/simCoreCompCmds.js';
import { COMP_STRIDE } from '../../src/sim/simProtocolLayout.js';
import { cliComposition, cliEvents, cliRejections, sameRows } from './composition.js';
import { decayMismatch } from './decay.js';
import { interactMismatch } from './interact.js';
import { ledgerMismatch } from './ledger.js';
import { bornMismatch, particleMismatch } from './particles.js';
import { captureMismatch } from './capture.js';
import { birthMismatch, photolysisMismatch, rayMismatch, trackMismatch } from './tracks.js';
/**
 * Final `[slot, z, n, ne, net, flags]` rows of the `qas_sim --comp` lines
 * (the Snapshot v2 composition record, printed with the layer on or off;
 * subatomic task 1.15). @param {string} err
 */
export const cliCompBlock = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('COMP\t'))
    .map((l) => l.split('\t').slice(1).map(Number));

/**
 * `[slot, z, n, ne, net, flags]` rows of a `get_composition` block, flags
 * whole (bit 0 is the Unsupported_Element marker), with the active slots.
 * @param {ArrayLike<number>} rows @param {ArrayLike<number>} slots
 */
export function snapRows(rows, slots) {
  const r = Array.from(rows);
  return Array.from(slots, (s, k) => [s, ...r.slice(k * COMP_STRIDE, (k + 1) * COMP_STRIDE)]);
}

const PARTS = 'comp events ledger decays interacts captures particles tracks rays births born photolysis'.split(' '); // prettier-ignore
/** A row as text, keeping −0 and NaN visible. @param {number[] | undefined} r */
const show = (r) => (r ? r.map((x) => (Object.is(x, -0) ? '-0' : String(x))).join(' ') : 'none');

/**
 * The first difference of Property 6 (task 1.15) between the CLI leg and
 * each other leg, or null, over `PARTS`: the final composition rows
 * (flags whole), every Composition_Event, ledger row (task 3.1), Decay_ (3.2),
 * Interaction_ and Capture_Event (3.15), frame's particle rows (3.5), track
 * vertex and Photon_Ray (3.27), Particle_Birth (13.1), atom made from a stopped
 * particle (3.21) and photolysis hit (15.8), bitwise (NaN = NaN, −0 ≠ 0).
 * @param {Record<string, number[][]>} cli  plain rows by part
 * @param {Record<string, Record<string, number[][]>>} legs  plain rows by leg name and part
 */
export function legsCompMismatch(cli, legs) {
  for (const [name, leg] of Object.entries(legs))
    for (const part of PARTS) {
      const [a, b] = [leg[part] ?? [], cli[part] ?? []];
      if (sameRows(a, b)) continue;
      const k = a.findIndex((r, i) => !sameRows([r], b[i] ? [b[i]] : []));
      const i = k < 0 ? Math.min(a.length, b.length) : k;
      return `${name} ${part} row ${i} (${a.length} vs ${b.length} rows): ${show(a[i])} ≠ CLI ${show(b[i])}`;
    }
  return null;
}

/**
 * The first difference between a leg and the CLI run, or null; with the
 * optional parts (`PART_CHECKS`, tasks 3.1–3.27, 13.1, 15.8), those against
 * the CLI's LG, DE, P, IX, NC, TV, PR, PB, BORN and PH lines too.
 * @param {{ comp: number[][], events: number[][], rejections: any[][], ledger?: number[][], decays?: number[][], particles?: number[][], born?: number[][] }} leg
 * @param {string} cliErr  the CLI stderr
 * @returns {string | null}
 */
export function compMismatch(leg, cliErr) {
  const comp = cliComposition(cliErr);
  if (!comp.length) return 'composition: the CLI printed no composition columns (layer off?)';
  if (!sameRows(leg.comp, comp))
    return `composition: leg=${JSON.stringify(leg.comp)} cli=${JSON.stringify(comp)}`;
  const events = cliEvents(cliErr);
  if (!sameRows(leg.events, events))
    return `events: leg=${JSON.stringify(leg.events)} cli=${JSON.stringify(events)}`;
  const rej = cliRejections(cliErr);
  if (JSON.stringify(leg.rejections) !== JSON.stringify(rej))
    return `rejections: leg=${JSON.stringify(leg.rejections)} cli=${JSON.stringify(rej)}`;
  for (const [part, check] of PART_CHECKS) {
    const why = leg[part] ? check(leg[part], cliErr) : null;
    if (why) return why;
  }
  return null;
}
/** Each optional part of a leg and its check against the CLI's lines (3.1, 3.2, 3.5, 3.9, 3.23, 3.27, 13.1, 3.21, 15.8). */
const PART_CHECKS = Object.entries({ ledger: ledgerMismatch, decays: decayMismatch, particles: particleMismatch, interacts: interactMismatch, captures: captureMismatch, tracks: trackMismatch, rays: rayMismatch, births: birthMismatch, born: bornMismatch, photolysis: photolysisMismatch }); // prettier-ignore

/**
 * The symbol a mirrored page atom counts as in the Product_Counts, as the
 * kernel names it: its composition Z's element (`drawSymbol`, atomDraw.js),
 * an Unsupported_Element included (task 11.7, Req 28.6: `molecules.rs::sym`
 * and the worker's `products` name it by Z, not by its Ne host row). A
 * layer-off atom is its page symbol.
 * @param {any} a @param {(a: any) => string} drawSymbol
 */
export const mirrorSymbol = (a, drawSymbol) => drawSymbol(a);

/**
 * A one-line summary of a matched leg: atoms, events, ledger rows, decays
 * (of them the Unbound_Breakup steps, flag 256, task 3.19), particle rows
 * and rejections compared.
 */
export const compSummary = (
  /** @type {{ comp: any[], events: any[], rejections: any[], ledger?: any[], decays?: any[], particles?: any[], born?: any[] }} */ leg,
) =>
  `comp ${leg.comp.length} atoms, ${leg.events.length} events, ${leg.ledger?.length ?? 0} ledger rows, ${leg.decays?.length ?? 0} decays (${(leg.decays ?? []).filter((r) => r[12] & 256).length} breakup), ${leg.particles?.length ?? 0} particle rows, ${leg.interacts?.length ?? 0} interactions, ${leg.captures?.length ?? 0} captures, ${leg.tracks?.length ?? 0} track vertices, ${leg.rays?.length ?? 0} rays, ${leg.births?.length ?? 0} births, ${leg.born?.length ?? 0} born, ${leg.photolysis?.length ?? 0} photolysis hits, ${leg.rejections.length} rejected`;

/**
 * The reply the Sim_Worker gives to case command `m` when the raw Wasm_Build
 * answered `wasmReply` (`wasmApply`): a tickle's reason name for its code
 * (`TICKLE_RESULTS`; 8 `noNuclide` and 11 `unbound` of task 11.4 are no
 * longer returned since task 3.19), the layer state for a switch;
 * undefined for the other commands.
 */
export function workerReplyOf(m, wasmReply) {
  if (m.type === 'tickle') return TICKLE_RESULTS[wasmReply] ?? 'unknown';
  if (m.type === 'subatomic') return wasmReply;
  return undefined;
}

/**
 * The first composition-command disagreement of a case, or null: a worker
 * reply other than `workerReplyOf` the Wasm_Build's, or CLI `[tickle]`
 * rejections (`[frame, slot, op, reason]`, apply order) other than the ops
 * the Wasm_Build rejected.
 * @param {any[]} cmds @param {any[]} wasmReplies @param {any[]} workerReplies @param {any[][]} cliRejections
 */
export function compReplyMismatch(cmds, wasmReplies, workerReplies, cliRejections) {
  for (const [i, m] of cmds.entries()) {
    const want = workerReplyOf(m, wasmReplies[i]);
    if (want !== undefined && workerReplies[i] !== want)
      return `command ${i} (${m.type}): worker ${workerReplies[i]}, Wasm_Build ${want}`;
  }
  const rejected = cmds
    .map((m, i) => [m, i])
    .sort((a, b) => a[0].atFrame - b[0].atFrame || a[1] - b[1])
    .filter(([m, i]) => m.type === 'tickle' && wasmReplies[i] !== 0)
    .map(([m, i]) => [m.atFrame, m.slot, m.op, workerReplyOf(m, wasmReplies[i])]);
  const same = JSON.stringify(rejected) === JSON.stringify(cliRejections);
  return same
    ? null
    : `rejected ops: CLI ${JSON.stringify(cliRejections)}, Wasm_Build ${JSON.stringify(rejected)}`;
}
