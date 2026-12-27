/**
 * Radiation_Particle fields in a version-2-or-later Snapshot.
 * Relative imports only (worker scope).
 * @module sim/simProtocolParticles
 */

/**
 * Particle record (`get_particles`, `particles::PARTICLE_STRIDE`): id (per
 * run), kind, x, y, z (pm), ke (keV), in ascending id. Task 1.11's
 * placeholder had stride 5 without the id; no writer ever filled it.
 */
export const PARTICLE_STRIDE = 6;
/** Field offsets inside a particle record. */
export const PARTICLE_F = Object.freeze({ ID: 0, KIND: 1, X: 2, KE: 5 });
/** Particle kind names by kernel code (`particles::Kind`). */
export const PARTICLE_KINDS = Object.freeze([
  'photon',
  'electron',
  'positron',
  'alpha',
  'neutron',
  'proton',
]);
