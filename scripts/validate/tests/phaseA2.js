/**
 * Phase A Target_Tests T30–T36.
 *
 * Each test is a registry def (`scripts/validate/registry.js`); a
 * Matrix_Sweep-backed test reports per seed (Req 8.2–8.4).
 *
 * - T30 (Req 14.2–14.4): `neutralization_3d` (4 H₃O⁺ + 4 OH⁻ + 120 H₂O,
 *   charges per design D9) over seeds +0..+5 for 20000 frames at 298 K.
 *   Product_Counts carry no charge, and a drop in `HO` is not conversion
 *   (two OH⁻ can bond to H2O2), so each OH⁻ is tracked by its oxygen: an O
 *   bonded to one H and nothing else in the frame-0 topology (atoms within
 *   `T30_BOND_PM` in the frame-0 `traj` positions). Topology, not the D9
 *   charge −1.33, so a Charge_Model preset finds the same 4 O (task 5.38).
 *   An OH⁻ is converted when that
 *   O ends in an `H2O` fragment of the final reported-bond graph
 *   (`bond_list` detail). The threshold is ≥ 90 % of the 4 OH⁻, rounded up
 *   to whole ions: ceil(0.9 · 4) = 4, so a seed passes only when all 4
 *   convert. Final H3O, HO, H2O Product_Counts and the fragment of each
 *   unconverted OH⁻ O are reported on every seed.
 * - T31 (Req 15.1, 15.2): `nacl_dissolve_3d`, defined in `phaseA2T31.js`.
 * - T32 (Req 15.3, 15.4): `caf2_precipitate` vs `caf2_control`, defined in
 *   `phaseA2T32.js`.
 * - T33 (Req 16.2, 16.3): `peroxide_hot_3d`, defined in `phaseA2T33.js`.
 * - T34 (Req 17.2, 17.3): `ozone`, defined in `phaseA2T34.js`.
 * - T35 (Req 18.1, 18.2): `ammonia_gas`, defined in `phaseA2T35.js`.
 * - T36 (Req 18.3, 18.4): `n2_h2`, defined in `phaseA2T36.js`.
 * @module scripts/validate/tests/phaseA2
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { T31 } from './phaseA2T31.js';
import { T32 } from './phaseA2T32.js';
import { T33 } from './phaseA2T33.js';
import { T34 } from './phaseA2T34.js';
import { T35 } from './phaseA2T35.js';
import { T36 } from './phaseA2T36.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'A';
import { T30 } from './phaseA2T30.js';
export * from './phaseA2T30.js';
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([T30, T31, T32, T33, T34, T35, T36]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
