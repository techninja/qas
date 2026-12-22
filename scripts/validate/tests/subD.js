/**
 * Subatomic Phase D Target_Test (task 7.7, Requirements 22.2 and 20.6).
 * Each covered Xray_Table element is placed through the real `addAtom`
 * Commands_File path and hit through `emitPhoton`. The measured Kα energy
 * comes from the kernel's PB Particle_Birth output after a photoelectric IX
 * event. The target reports its explicit table and Moseley tolerances but,
 * as a Target_Test, cannot change the suite exit code or its 15 Gate_Tests.
 *
 * Run alone: `node scripts/validate.js sub.moseley`.
 * @module scripts/validate/tests/subD
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { runMoseley } from './subDRuns.js';

/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([
  {
    id: 'sub.moseley',
    kind: 'target',
    name: 'kernel-emitted Kα lines vs Xray_Table and Moseley trend (5% relative)',
    run: () => runMoseley(),
  },
]);

/** Register with no realism phase and preserve Target_Test status. */
export const register = (reg = registry) => registerPhase(reg, TESTS);
register();
