/**
 * Composition parity of the parity scripts (subatomic-expansion task 1.14,
 * Req 5.6, 6.5): the fixed Composition_API op script a layer-on run applies,
 * the `qas_sim` options and readers for the per-atom Z, N, e and net charge
 * (the `--atoms` columns, printed while the layer is on) and the
 * Composition_Events (`--events` CE lines), the raw Wasm_Build run with the
 * same ops by slot, and the bitwise comparison of two legs.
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

/** Composition_Event row length (`composition_api::COMP_EVENT_STRIDE`). */
export const EVENT_STRIDE = 10;
/** `Cause` names in kernel code order (the CE line's cause column). */
export const CAUSES = ['user', 'ionization', 'capture', 'decay', 'deposition'];
/**
 * The op script as [fraction of the run, slot, op]. On `atom_builder` (slots
 * H, H, H, ²H, ³H, Na⁺, Cl⁻) it makes ³He⁺, ²H, Na, Cl, ⁴He⁺ and H⁺, undoes
 * the ²H, and has one rejection (¹H − p, zBelowOne); on another scene each
 * slot is taken modulo its atom count, and the kernel rejects what is invalid.
 */
const SCRIPT = [
  [1 / 8, 3, '+p'],
  [2 / 8, 0, '+n'],
  [3 / 8, 5, '+e'],
  [4 / 8, 6, '-e'],
  [5 / 8, 4, '+p'],
  [6 / 8, 1, '-e'],
  [7 / 8, 0, '-n'],
  [7 / 8, 2, '-p'],
];
/**
 * The script for a run of `frames` frames on `n` atoms: `{ atFrame, slot, op }`.
 * @param {number} frames @param {number} n
 */
export const tickleScript = (frames, n) =>
  SCRIPT.map(([f, s, op]) => ({
    atFrame: Math.min(frames - 1, Math.floor(f * frames)),
    slot: s % n,
    op: String(op),
  }));

/** `qas_sim` options of a layer-on run: composition columns, CE and LG lines, the script. */
export const cliCompArgs = (
  /** @type {{ atFrame: number, slot: number, op: string }[]} */ script,
) => [
  '--atoms',
  '--events',
  '--ledger',
  ...script.flatMap((t) => ['--tickle', `${t.atFrame}:${t.slot}:${t.op}`]),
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
 * `[frame, slot, op, reason]` of each `[tickle] …: reason` rejection line; an
 * `unbound` or `noNuclide` line's `(…)` hint (task 11.4) is not part of it.
 * @param {string} err
 */
export const cliRejections = (err) =>
  [...err.matchAll(/^\[tickle\] frame (\d+) slot (\d+) (\S+): (\w+)(?: \(.*\))?$/gm)].map((m) => [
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
/** Rows as hex bit strings, for a JSON hand-off that keeps NaN and −0. @param {number[][]} rows */
export const encodeRows = (rows) => rows.map((r) => r.map(bits));
/** The rows `encodeRows` wrote. @param {string[][]} rows */
export const decodeRows = (rows) =>
  rows.map((r) => r.map((h) => new Float64Array(new BigUint64Array([BigInt(`0x${h}`)]).buffer)[0]));
/** Event rows of a flat event array. @param {ArrayLike<number>} flat */
export const eventRows = (flat) =>
  Array.from({ length: Math.floor(flat.length / EVENT_STRIDE) }, (_, k) =>
    Array.from(flat).slice(k * EVENT_STRIDE, (k + 1) * EVENT_STRIDE),
  );

/** The 64 bits of a number as hex, so NaN equals NaN and −0 differs from 0. */
const bits = (/** @type {number} */ x) =>
  new BigUint64Array(new Float64Array([x]).buffer)[0].toString(16);
/** Canonical NaN: a NaN read back from text and the kernel's NaN compare equal. */
const key = (/** @type {number[][]} */ rows) =>
  JSON.stringify(rows.map((r) => r.map((x) => (Number.isNaN(x) ? 'NaN' : bits(x)))));
/** True when two row lists are bitwise equal (NaN = NaN). */
export const sameRows = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) =>
  key(a) === key(b);

/**
 * Raw Wasm_Build run of `id` under the loaded preset for `frames` frames,
 * the ignition after `sparkAt` frames, and, when the scene loads with the
 * layer on, the script by slot before its frame (and before the spark, as
 * the CLI does). Returns the state hash, whether the layer was on, the final
 * composition rows, every Composition_Event, every ledger row and the rejections.
 * @param {any} w @param {string} id @param {number} frames @param {number | null} sparkAt
 */
export function wasmCompRun(w, id, frames, sparkAt) {
  w.wasm_init();
  if (!w.wasm_load_scene(id)) throw new Error(`wasm_load_scene(${id}) returned false`);
  const on = w.wasm_get_subatomic();
  const script = on ? tickleScript(frames, w.get_n_atoms()) : [];
  const [events, ledger, rejections] = [[], [], []]; // ledger: `[frame, ...wasm_ledger]` (task 3.1)
  for (let k = 0; k < frames; k++) {
    for (const t of script.filter((s) => s.atFrame === k)) {
      const code = w.wasm_tickle(t.slot, TICKLE_OPS.indexOf(t.op));
      if (code) rejections.push([k, t.slot, t.op, TICKLE_RESULTS[code] ?? 'unknown']);
    }
    if (k === sparkAt) w.wasm_fire_ignition();
    w.step_frame();
    if (on) events.push(...eventRows(w.wasm_comp_events()));
    if (on && w.wasm_ledger().length) ledger.push([k + 1, ...w.wasm_ledger()]);
  }
  const comp = on ? compRows(w.get_composition(), w.get_active_slots()) : [];
  return { hash: wasmStateHash(w), on, script, comp, events, ledger, rejections };
}
