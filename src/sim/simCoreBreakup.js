/**
 * Sim_Worker core: the Unbound_Breakups the Inspector explains
 * (subatomic-expansion task 3.19, Req 27.5). A `tickle` with `why: true`
 * whose op lands on a Particle_Unbound_Nuclide watches the atom's slot
 * (`watchBreakup`); after the next step, the one that applies the op and
 * breaks the nucleus up, the core keeps that atom's breakup Decay_Events
 * (`captureBreakups`, from `wasm_decay_log`, flag 256 `BREAKUP`), and the
 * `breakups` read hands them over once. So the page gets them whenever its
 * read arrives, and no other step reads the log. A load starts a new epoch
 * and drops both. Imports nothing (`simCoreDecayCmds.js` merges the read),
 * so its Decay_Event columns are restated here and tested against
 * `DECAY_COLUMNS`.
 * @module sim/simCoreBreakup
 */
/** Decay_Event stride and the columns read here (`decay::DE_*`). */
export const BREAKUP_COLUMNS = Object.freeze({
  stride: 19,
  slot: 2,
  z0: 3,
  n0: 4,
  z1: 5,
  n1: 6,
  mode: 9,
  q_kev: 10,
  flags: 12,
});
const C = BREAKUP_COLUMNS;
/** `decay::DF_ILLUSTRATIVE` and `breakup::DF_BREAKUP`. */
const ILLUSTRATIVE = 1;
const BREAKUP = 256;
/** Breakup steps kept per atom (`breakup::MAX_BREAKUP_STEPS`). */
const MAX_STEPS = 64;
/**
 * @typedef {{ z0: number, n0: number, z1: number, n1: number, mode: 'n' | 'p', qKev: number,
 *   illustrative: boolean }} BreakupStep
 *   One breakup step: the nuclide before and after, the nucleon it shed,
 *   its Q-value and whether a liquid-drop mass entered it.
 */
/** The core's breakup record for the current epoch. @param {any} c */
function record(c) {
  if (c.st.breakup?.epoch !== c.st.epoch)
    c.st.breakup = { epoch: c.st.epoch, watch: new Map(), caught: new Map() };
  return c.st.breakup;
}
/** Watch kernel slot `slot` (page id `id`) for the next step's breakup. @param {any} c */
export function watchBreakup(c, slot, id) {
  record(c).watch.set(slot, id);
}
/** @param {ArrayLike<number>} log @param {number} o @returns {BreakupStep} */
const stepOf = (log, o) => ({
  z0: log[o + C.z0],
  n0: log[o + C.n0],
  z1: log[o + C.z1],
  n1: log[o + C.n1],
  mode: log[o + C.mode] === 9 ? 'p' : 'n',
  qKev: log[o + C.q_kev],
  illustrative: Boolean(log[o + C.flags] & ILLUSTRATIVE),
});
/** After a step: keep the watched atoms' breakup steps. @param {any} c */
export function captureBreakups(c) {
  const b = c.st.breakup;
  if (!b?.watch.size) return;
  if (b.epoch === c.st.epoch) {
    const log = c.wasm.wasm_decay_log();
    for (let o = 0; o + C.stride <= log.length; o += C.stride) {
      const id = b.watch.get(log[o + C.slot]);
      if (id === undefined || !(log[o + C.flags] & BREAKUP)) continue;
      const steps = b.caught.get(id) ?? [];
      if (steps.length < MAX_STEPS) steps.push(stepOf(log, o));
      b.caught.set(id, steps);
    }
  }
  b.watch.clear();
}
/** @type {Record<string, (c: any, cmd: any) => any>} */
export const BREAKUP_COMMANDS = {
  /**
   * Read: the breakup steps (`BreakupStep[]`) of atom `id` that the step
   * after its watched `tickle` made, handed over once; [] when none. The
   * Inspector stamps it `atFrame` one past the tickle's `frame`, so it
   * waits for that step when it arrives early.
   */
  breakups(c, cmd) {
    const b = c.st.breakup;
    if (b?.epoch !== c.st.epoch) return [];
    const steps = b.caught.get(cmd.id) ?? [];
    b.caught.delete(cmd.id);
    return steps;
  },
};
