/**
 * Subatomic Phase C Target_Tests (task 5.12, Requirements 22.3–22.6).
 * Each test drives qas_sim through the same timestamped `emitPhoton` or
 * `particle` Commands_File used by the Sim_Worker, then measures the
 * kernel's IX Interaction_Log and PR Photon_Rays. They are Target_Tests:
 * their status and tolerances are reported, but they never change the
 * Validation_Suite exit code or the count/status of its 15 Gate_Tests.
 *
 * Run alone:
 *   node scripts/validate.js sub.balmer sub.photoelectric sub.compton sub.annihilation
 * @module scripts/validate/tests/subC
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { runAnnihilation, runBalmer, runCompton, runPhotoelectric } from './subCRuns.js';

/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([
  {
    id: 'sub.balmer',
    kind: 'target',
    name: 'hydrogen Balmer emissions vs the Rydberg formula (±1e-6 nm)',
    run: runBalmer,
  },
  {
    id: 'sub.photoelectric',
    kind: 'target',
    name: 'photoelectric threshold below/above hydrogen binding energy',
    run: runPhotoelectric,
  },
  {
    id: 'sub.compton',
    kind: 'target',
    name: 'Compton shift vs λC(1−cos θ) (±1e-9 pm)',
    run: runCompton,
  },
  {
    id: 'sub.annihilation',
    kind: 'target',
    name: 'positron annihilation: two opposite 510.99895 keV photons',
    run: runAnnihilation,
  },
]);

/** Register with no realism phase and preserve Target_Test status. */
export const register = (reg = registry) => registerPhase(reg, TESTS);
register();
