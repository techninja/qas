/**
 * Phase A Target_Tests T37–T41.
 *
 * Each test is a registry def (`scripts/validate/registry.js`); a
 * Matrix_Sweep-backed test reports per seed (Req 8.2–8.4).
 *
 * - T37 (Req 19.2, 19.3): `argon_liquid`, defined in `phaseA3T37.js`.
 * - T38 (Req 19.4–19.6): `argon_phase`, defined in `phaseA3T38.js`.
 * - T39 (Req 20.1): `water_liquid` g_OO, density, D, in `phaseA3T39.js`.
 * - T40 (Req 20.3, 20.4): `water_vapor` H-bonded clusters, in `phaseA3T40.js`.
 * - T41 (Req 20.5): `water_liquid` largest H-bonded cluster, in `phaseA3T41.js`.
 * T6 (`argon_water`, Req 19.1) stays a Gate_Test in `baseline.js`.
 * @module scripts/validate/tests/phaseA3
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { T37 } from './phaseA3T37.js';
import { T38 } from './phaseA3T38.js';
import { T39 } from './phaseA3T39.js';
import { T40 } from './phaseA3T40.js';
import { T41 } from './phaseA3T41.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'A';
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([T37, T38, T39, T40, T41]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
