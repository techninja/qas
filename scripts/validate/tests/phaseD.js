/**
 * Phase D Target_Tests T56–T58 and the Secondary_Target_Test T65 (`secondary: true`).
 *
 * Scaffold (task 1.20): the test list is empty until the phase tasks add
 * tests. Each test is a registry def (`scripts/validate/registry.js`); a
 * Matrix_Sweep-backed test reports per seed through `seedReport` of
 * `../phaseReport.js` (Req 8.2–8.4).
 * @module scripts/validate/tests/phaseD
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'D';
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
