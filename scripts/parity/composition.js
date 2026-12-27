/**
 * Composition parity of the parity scripts (subatomic-expansion task 1.14,
 * Req 5.6, 6.5): the fixed Composition_API op script a layer-on run applies
 * (`opScript.js`; since task 3.19 it makes unbound nuclei that break up),
 * the `qas_sim` options and readers for the per-atom Z, N, e and net charge
 * (the `--atoms` columns, printed while the layer is on) and the
 * Composition_Events (`--events` CE lines), the raw Wasm_Build run with the
 * same ops by slot and the Decay_Clock `DECAY_SCALE` (task 3.2, `decay.js`),
 * and the bitwise comparison of two legs (`rows.js`, re-exported here).
 *
 * A composition row is `[slot, z, n, ne, net, unsupported]`; an event row is
 * the kernel's `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]`. The
 * CLI prints dE in the shortest form that reads back to the same f64, so
 * the comparison is on the bits (NaN equals NaN; an electron op's dE was
 * NaN until task 3.17 gave it the Ionization_Table energy).
 * @module scripts/parity/composition
 */
import { TICKLE_OPS, TICKLE_RESULTS } from '../../src/sim/simCoreCompCmds.js';
import { COMP_F, COMP_STRIDE } from '../../src/sim/simProtocolLayout.js';
import { wasmStateHash } from '../validate/tests/parityWasm.js';
import { chunkRows } from './rows.js';
import { DECAY_AT, DECAY_SCALE, parityDecayScale } from './decay.js';
import { bornRows, cliParticleArgs, particleScript, wasmSpawn } from './particles.js';
import { XS_SCALE } from './capture.js';
import { frameRows, readFrame } from './wasmFrame.js';
import { tickleScript } from './opScript.js';
export { decodeRows, encodeRows, sameRows } from './rows.js';
export { tickleScript } from './opScript.js';

/** Composition_Event row length (`composition_api::COMP_EVENT_STRIDE`). */
export const EVENT_STRIDE = 10;
/** `Cause` names in kernel code order (the CE line's cause column; 5, 6 since task 3.9). */
export const CAUSES = [
  'user',
  'ionization',
  'capture',
  'decay',
  'deposition',
  'nucleonCapture',
  'detachment',
];

/** `qas_sim` options of a layer-on run: A, CE, DE, LG, P, NC, TV, PR, PB and PH lines, the ops, spawns, the two scales. */
export const cliCompArgs = (
  /** @type {{ atFrame: number, slot: number, op: string }[]} */ script,
  /** @type {any[]} */ spawns = [],
  /** @type {number | null} null: the scene's own clock (`decay.js`) */ decayScale = DECAY_SCALE,
) => [
  '--atoms',
  '--events',
  '--ledger',
  ...script.flatMap((t) => ['--tickle', `${t.atFrame}:${t.slot}:${t.op}`]),
  ...cliParticleArgs(spawns),
  ...(decayScale === null ? [] : ['--decay-scale', `${DECAY_AT}:${decayScale}`]),
  ...['--cross-section-scale', String(XS_SCALE)],
];

/** Composition rows of the last frame's `A` lines (none without the layer-on columns). @param {string} err */
export function cliComposition(err) {
  const lines = err.split('\n').filter((l) => l.startsWith('A\t'));
  const last = lines.at(-1)?.split('\t')[1];
  return lines
    .map((l) => l.split('\t'))
    .filter((c) => c[1] === last && c.length >= 17)
    .map((c) => [c[2], c[11], c[12], c[13], c[14], c[16]].map(Number));
}
/** Event rows of the CE lines, in print order. @param {string} err */
export const cliEvents = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('CE\t'))
    .map((l) => l.split('\t').slice(1))
    .map((c) => [...c.slice(0, 8).map(Number), CAUSES.indexOf(c[8]), Number(c[9])]);
/**
 * `[frame, slot, op, reason]` of each `[tickle] …: reason` rejection line
 * (task 11.4's `(…)` hint after `unbound` or `noNuclide` went with them in
 * task 3.19, which accepts such ops).
 * @param {string} err
 */
export const cliRejections = (err) =>
  [...err.matchAll(/^\[tickle\] frame (\d+) slot (\d+) (\S+): (\w+)$/gm)].map((m) => [
    Number(m[1]),
    Number(m[2]),
    m[3],
    m[4],
  ]);

/** Composition rows `[slot, z, n, ne, net, unsupported]` from `get_composition` and the slots. */
export function compRows(
  /** @type {ArrayLike<number>} */ rows,
  /** @type {ArrayLike<number>} */ slots,
) {
  const out = [];
  for (let k = 0; k < slots.length; k++) {
    const o = k * COMP_STRIDE;
    const r = [COMP_F.Z, COMP_F.N, COMP_F.NE, COMP_F.NET].map((f) => rows[o + f]);
    out.push([slots[k], ...r, rows[o + COMP_F.FLAGS] & 1]);
  }
  return out;
}
/** Event rows of a flat event array. @param {ArrayLike<number>} flat */
export const eventRows = (flat) => chunkRows(flat, EVENT_STRIDE);

/**
 * Raw Wasm_Build run of `id` under the loaded preset for `frames` frames,
 * the ignition after `sparkAt` frames, and, when the scene loads with the
 * layer on, the Cross_Section_Scale `XS_SCALE` (3.23), the script by slot,
 * the spawns (3.5) and the Decay_Clock `DECAY_SCALE` at `DECAY_AT` (none on
 * a scene with its own, task 3.11) before their frame and the spark, as the
 * CLI does. Returns the hash, the layer, the Decay_Clock set (`decayScale`,
 * for `cliCompArgs`), the final composition rows, every frame's rows of each
 * part (`wasmFrame.js`: events, ledger, decays, particles, interactions,
 * captures, track vertices and Photon_Rays), the born atoms, the rejections.
 * @param {any} w @param {string} id @param {number} frames @param {number | null} sparkAt
 */
export function wasmCompRun(w, id, frames, sparkAt) {
  w.wasm_init();
  if (!w.wasm_load_scene(id)) throw new Error(`wasm_load_scene(${id}) returned false`);
  const on = w.wasm_get_subatomic();
  const script = on ? tickleScript(frames, w.get_n_atoms()) : [];
  const spawns = on ? particleScript(frames) : [];
  const decayScale = on ? parityDecayScale(w.wasm_get_decay_scale()) : null;
  if (on) w.wasm_set_cross_section_scale?.(XS_SCALE); // task 3.23
  const [rows, rejections] = [frameRows(), []];
  for (let k = 0; k < frames; k++) {
    for (const t of script.filter((s) => s.atFrame === k)) {
      const code = w.wasm_tickle(t.slot, TICKLE_OPS.indexOf(t.op));
      if (code) rejections.push([k, t.slot, t.op, TICKLE_RESULTS[code] ?? 'unknown']);
    }
    for (const s of spawns.filter((p) => p.atFrame === k)) wasmSpawn(w, s);
    if (decayScale !== null && k === DECAY_AT) w.wasm_set_decay_scale(decayScale); // `--decay-scale f:s`
    if (k === sparkAt) w.wasm_fire_ignition();
    w.step_frame();
    if (on) readFrame(w, k + 1, rows);
  }
  const comp = on ? compRows(w.get_composition(), w.get_active_slots()) : [];
  const born = bornRows(w.get_born_atoms());
  const run = { on, decayScale, script, spawns, comp, born, rejections };
  return { hash: wasmStateHash(w), ...run, ...rows };
}
