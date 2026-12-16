/**
 * Sim_Worker core: Decay_Engine commands (subatomic-expansion task 3.2,
 * Req 8.3, 8.9, 9.1). `decayScale` sets the Decay_Clock factor with
 * `wasm_set_decay_scale`, as the CLI `--decay-scale` and the Commands_File
 * `decayScale` entry do; `decayLog` reads the last frame's Decay_Events
 * (`wasm_decay_log`, the `qas_sim --events` DE lines). With `atFrame: f` the
 * core applies either before frame f+1 is stepped (`simCore.js`
 * `applyDue`). `breakups` (task 3.19, `simCoreBreakup.js`) hands the
 * Inspector an atom's Unbound_Breakup steps. Relative imports only (worker
 * scope has no import map).
 * @module sim/simCoreDecayCmds
 */
import { BREAKUP_COMMANDS } from './simCoreBreakup.js';
/** The reads here, which the event log does not record (`simCore.js` READS). */
export const DECAY_READS = ['decayLog', 'decayInfo', 'breakups'];

/** f64 per Decay_Event (`decay::DECAY_EVENT_STRIDE`). */
export const DECAY_STRIDE = 19;

/**
 * Decay_Event columns in kernel order (`decay::DE_*`). A free neutron's decay
 * (task 3.21) has `slot` −1 and its particle id in `parent_particle`, which
 * is −1 for an atom's decay.
 */
export const DECAY_COLUMNS = Object.freeze([
  'frame',
  'sub',
  'slot',
  'z0',
  'n0',
  'z1',
  'n1',
  'parent',
  'daughter',
  'mode',
  'q_kev',
  'level_kev',
  'flags',
  'n_particles',
  'first_particle',
  'nu_kev',
  'recoil_kev',
  'medium_kev',
  'parent_particle',
]);

/** Mode names by kernel code (`decay_modes::Mode`), the DE line spelling. */
export const DECAY_MODES = Object.freeze([
  'alpha',
  'beta-',
  'beta+',
  'EC',
  'gamma',
  'n',
  '2n',
  '3n',
  '4n',
  'p',
  '2p',
  '3p',
  'd',
  't',
  '3He',
  'p+alpha',
]);

/**
 * Decay_Event `flags` bits (`decay_modes::DF_*`): a Full_Tier-only Nuclide
 * (ground state to ground state, Illustrative energies), an unmodelled mode
 * renormalised away, equal `?` weights, the second step of a β-delayed
 * decay, a β⁺/EC split by the allowed ratio; since task 3.6 an electron
 * capture's inner-shell vacancy, a recoil capped into the medium, and a
 * product booked as escaped with no Radiation_Particle; since task 3.19 an
 * Unbound_Breakup step and one whose Q is not its own mass difference (the
 * 1 keV floor, `breakup::DF_Q_CARRIED`).
 */
export const DECAY_FLAGS = Object.freeze({
  ILLUSTRATIVE: 1,
  RENORMALISED: 2,
  EQUAL_WEIGHTS: 4,
  DELAYED: 8,
  SPLIT: 16,
  VACANCY: 32,
  RECOIL_MEDIUM: 64,
  UNSPAWNED: 128,
  BREAKUP: 256,
  Q_CARRIED: 512,
});

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const DECAY_COMMANDS = {
  /**
   * Set the Decay_Clock factor `scale` (finite, ≥ 0; 0 stops every decay).
   * It lasts until the next load or reset, which set it back to 1 (real
   * half-lives). Returns `{ ok, scale }`: ok false, nothing changed, for a
   * negative or non-finite scale.
   */
  decayScale(c, cmd) {
    const ok = c.wasm.wasm_set_decay_scale(Number(cmd.scale));
    return { ok, scale: c.wasm.wasm_get_decay_scale() };
  },
  /**
   * Read: the last frame's Decay_Events, `DECAY_STRIDE` numbers each in
   * `DECAY_COLUMNS` order; empty while the layer is off or when nothing
   * decayed. Stamped `atFrame: k`, it reads the events of the step to frame k.
   */
  decayLog: (c) => Array.from(c.wasm.wasm_decay_log()),
  /**
   * Read: `{ scale, shortest }`, the Decay_Clock factor now (1 after a load,
   * the real half-lives; a scene's own from its load, task 3.11, `scenes.rs`
   * `SCENE_LAYERS`; or the last `decayScale`) and the shortest-lived
   * Decaying_Nuclide present (task 13.5, `shortestOf`).
   */
  decayInfo: (c) => ({ scale: c.wasm.wasm_get_decay_scale(), shortest: shortestOf(c.wasm) }),
  ...BREAKUP_COMMANDS,
};

/**
 * @typedef {{ halfLifeS: number, nuclide: number, count: number, z: number, n: number,
 *   isomer: number }} ShortestNuclide
 */
/**
 * The shortest-lived Decaying_Nuclide present (`wasm_decay_shortest`, task
 * 13.5, Req 42.6): its half-life in s, its Full_Tier row `nuclide`, the atoms
 * that hold it and its (Z, N, isomer); null when no atom holds one, with the
 * layer off, or for an older build. ²⁸²Cn, radioactive by fission only, does
 * not count. Reads only.
 * @param {any} wasm
 * @returns {ShortestNuclide | null}
 */
export function shortestOf(wasm) {
  const v = wasm.wasm_decay_shortest?.();
  if (!v || !(v[1] >= 0) || v.length < 6) return null;
  return { halfLifeS: v[0], nuclide: v[1], count: v[2], z: v[3], n: v[4], isomer: v[5] };
}
