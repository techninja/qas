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

/** Op names in kernel code order (`composition_api::Op`: 0 … 5). */
export const TICKLE_OPS = ['+e', '-e', '+p', '-p', '+n', '-n'];

/**
 * Result names by `wasm_tickle` code (`composition_api::CompError`; 0 =
 * queued). Anything else from the kernel reads as `unknown`.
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
];

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const COMP_COMMANDS = {
  /**
   * Queue Composition_API op `op` (`+e -e +p -p +n -n`) on atom `id`.
   * Returns `'ok'` when queued, else the reason (`TICKLE_RESULTS`): an
   * unknown op is `badOp` and an id with no slot `badSlot`, both without a
   * kernel call; the kernel answers the rest (`layerOff` while the
   * Subatomic_Layer is off, `zBelowOne`, `noNuclide`, …).
   */
  tickle(c, cmd) {
    const op = TICKLE_OPS.indexOf(cmd.op);
    if (op < 0) return 'badOp';
    const slot = c.slotOf(cmd.id);
    if (slot === undefined) return 'badSlot';
    return TICKLE_RESULTS[c.wasm.wasm_tickle(slot, op)] ?? 'unknown';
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
   * the `qas_sim --events` CE lines). Stamped `atFrame: k`, it reads the
   * events of the step to frame k (task 1.14, the parity harness).
   */
  compEvents: (c) => Array.from(c.wasm.wasm_comp_events()),
};
