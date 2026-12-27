/**
 * Sim_Worker core: Composition_API commands (subatomic-expansion task 1.9,
 * Req 3.1, 3.6, 5.4). `tickle` maps an atom id to its kernel slot and an op
 * name to the kernel op code, and queues the op with `wasm_tickle`; the next
 * `step_frame` applies it at its frame boundary, exactly as the CLI
 * `--tickle` / Commands_File `tickle` does by slot. `subatomic` switches the
 * Subatomic_Layer mid-run (task 1.13). With `atFrame: f` the core applies a
 * command before frame f+1 is stepped (`simCore.js` `applyDue`), so the CLI
 * replays both at the same boundary. Relative imports only (worker scope has
 * no import map).
 * @module sim/simCoreCompCmds
 */

import { watchBreakup } from './simCoreBreakup.js';
/** Op names in kernel code order (`composition_api::Op`: 0 … 5). */
export const TICKLE_OPS = ['+e', '-e', '+p', '-p', '+n', '-n'];

/**
 * Result names by `wasm_tickle` code (`composition_api::CompError`; 0 =
 * queued). Anything else from the kernel reads as `unknown`. Since task 3.19
 * the kernel no longer returns 8 `noNuclide` or 11 `unbound`: an op onto a
 * Particle_Unbound_Nuclide is queued and broken up; the names stay so the
 * codes keep their places.
 */
export const TICKLE_RESULTS = [
  'ok',
  'badSlot',
  'badOp',
  'zBelowOne',
  'zAboveMax',
  'nNegative',
  'neNegative',
  'neOverflow',
  'noNuclide',
  'layerOff',
  'queueFull',
  'unbound',
  'unboundAnion',
];

/**
 * @typedef {{ z: number, n: number, listed: number[], bound: number[], nearest: number,
 *   sheds: number }} TickleHint
 *   The target (Z, N) after the atom's queued ops, the listed and the bound
 *   ground-state N range of Z, the nearest bound N, and the +k neutrons or
 *   −k protons it sheds: an op onto a Particle_Unbound_Nuclide (task 3.19).
 */

/**
 * A `wasm_tickle_hint` row `[z, n, listedMin, listedMax, boundMin, boundMax,
 * nearest, sheds]` as a `TickleHint`, or null when empty.
 * @param {ArrayLike<number> | null | undefined} r
 * @returns {TickleHint | null}
 */
export function decodeHint(r) {
  if (!r || r.length < 8) return null;
  const [z, n, l0, l1, b0, b1, nearest, sheds] = Array.from(r);
  return { z, n, listed: [l0, l1], bound: [b0, b1], nearest, sheds };
}

/**
 * The kernel's answer to op code `op` on `slot`.
 * @param {any} c @param {number} slot @param {number} op
 */
const tickleResult = (c, slot, op) => TICKLE_RESULTS[c.wasm.wasm_tickle(slot, op)] ?? 'unknown';

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const COMP_COMMANDS = {
  /**
   * Queue Composition_API op `op` (`+e -e +p -p +n -n`) on atom `id`.
   * Returns `'ok'` when queued, else the reason (`TICKLE_RESULTS`): an
   * unknown op is `badOp` and an id with no slot `badSlot`, both without a
   * kernel call; the kernel answers the rest (`layerOff` while the
   * Subatomic_Layer is off, `zBelowOne`, `unboundAnion` for + e on N or
   * Cl⁻ (task 3.17), …). With `why: true` (the Inspector) it returns
   * `{ result, hint, frame }`: for a queued op onto a
   * Particle_Unbound_Nuclide (task 3.19) the target's `TickleHint`, read
   * before the op is queued, else null, and the frame it was queued at. Such
   * an op also watches the atom, so the `breakups` read stamped `frame + 1`
   * returns its breakup (`simCoreBreakup.js`).
   */
  tickle(c, cmd) {
    const op = TICKLE_OPS.indexOf(cmd.op);
    const slot = op < 0 ? undefined : c.slotOf(cmd.id);
    const why =
      cmd.why === true && slot !== undefined ? decodeHint(c.wasm.wasm_tickle_hint(slot, op)) : null;
    let result = 'badOp';
    if (op >= 0) result = slot === undefined ? 'badSlot' : tickleResult(c, slot, op);
    if (cmd.why !== true) return result;
    const hint = result === 'ok' ? why : null;
    if (hint) watchBreakup(c, slot, cmd.id);
    return { result, hint, frame: c.st.frame };
  },
  /**
   * Turn the Subatomic_Layer on (`on: true`) or off for the loaded scene
   * (`wasm_set_subatomic`; the Developer_Drawer toggle, task 1.13), as the
   * Commands_File `subatomic` entry does in the CLI. It lasts until the next
   * load or reset; off drops the queued ops. Returns the layer state.
   */
  subatomic(c, cmd) {
    c.wasm.wasm_set_subatomic(cmd.on === true);
    return c.wasm.wasm_get_subatomic();
  },
  /**
   * Read: the last frame's Composition_Events (`wasm_comp_events`, 10
   * numbers each, `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]`,
   * the `qas_sim --events` CE lines; an electron op's dE is ∓ its
   * Ionization_Table energy, task 3.17). Stamped `atFrame: k`, it reads the
   * events of the step to frame k (task 1.14, the parity harness).
   */
  compEvents: (c) => Array.from(c.wasm.wasm_comp_events()),
  /**
   * Read: the energy ledger's last row (`wasm_ledger`, task 3.1),
   * `LEDGER_COLUMNS` order, the `qas_sim --ledger` LG line; empty while the
   * Subatomic_Layer is off or before its first frame. Stamped `atFrame: k`,
   * it reads the row of the step to frame k. The ledger is not in the
   * Snapshot; this read is the page's hook for an Energy_Readout.
   */
  ledger: (c) => Array.from(c.wasm.wasm_ledger()),
};

/**
 * Energy-ledger row columns (`ledger::LEDGER_NAMES` in the kernel): the nine
 * columns in kJ/mol, the sum, its largest drift since the ledger started,
 * then the Subatomic_Layer drop counters (the last four are 0 until Phase B).
 */
export const LEDGER_COLUMNS = Object.freeze([
  'atom_ke',
  'pe',
  'particle_ke',
  'rest_mass',
  'ionization',
  'escaped',
  'medium',
  'thermostat',
  'external',
  'ledger_sum',
  'ledger_drift_max',
  'comp_overflow',
  'queue_full',
  'stale',
  'decay_overflow',
  'particle_overflow',
  'track_overflow',
  'ray_overflow',
]);
