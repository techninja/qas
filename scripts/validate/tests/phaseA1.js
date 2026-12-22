/**
 * Phase A Target_Tests T27–T29 (T24 is in `experimentsT24.js`, T30 in
 * `phaseA2.js`).
 *
 * Each test is a registry def (`scripts/validate/registry.js`); a
 * Matrix_Sweep-backed test reports per seed through `seedReport` of
 * `../phaseReport.js` (Req 8.2–8.4).
 *
 * - T27 (Req 11.2): the `oh_h2` Path_Profile barrier against
 *   `rxn.oh_h2.barrier` (20.50 kJ/mol, REF1) within Reference_Tolerance.
 * - T28 (Req 13.1, 13.2): `methane_burn_3d` (24 CH₄ + 48 O₂) over seeds
 *   +0..+5 for 20000 frames; CO₂ ≥ 12 and H₂O ≥ 24 (50 % of the
 *   stoichiometric 24 and 48) on every seed; CO and CH₄ reported.
 * - T29 (Req 13.3–13.5): `h2_cl2` (32 H₂ + 32 Cl₂, Photolysis of 8 Cl₂)
 *   over seeds +0..+5 for 20000 frames; HCl ≥ 32 (50 % of the
 *   stoichiometric 64) on every seed; the chain length (HCl per photolysed
 *   Cl₂) and the `cl_h2` and `h_cl2` Path_Profile barriers against their
 *   entries are reported. The barriers do not gate T29 (Req 13.4 sets the
 *   pass condition; Req 13.5 asks only for the report).
 *
 * The barrier is `barrier_nr_kj` when the CLI prints it (the non-relativistic
 * value without the spin–orbit term, Req 39.11), else `barrier_kj`, so the
 * REF1 comparisons stay unchanged under a spin–orbit preset.
 * @module scripts/validate/tests/phaseA1
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'A';
import { runBarrierCheck } from './phaseA1Barriers.js';
import { T28 } from './phaseA1T28.js';
import { T29 } from './phaseA1T29.js';
export * from './phaseA1Barriers.js';
export * from './phaseA1T28.js';
export * from './phaseA1T29.js';
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([
  {
    id: 'T27',
    kind: 'target',
    name: 'OH + H₂ barrier (Path_Profile)',
    run: (ctx) => runBarrierCheck('oh_h2', ctx),
  },
  T28,
  T29,
]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
