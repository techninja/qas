/**
 * Reaction barriers of the Reference_Dataset for the browser
 * (canvas-first-ui Req 8.4, the Slingshot Energy_Readout).
 *
 * The rows are the `rxn.*.barrier` and `rxn.*.activation_energy` entries of
 * `reference/realism.v1.json`, copied with their ids, species and values
 * because the dev server serves `src/` only. `barrier` rows are classical
 * forward barriers (HTBH38/08 REF1, no spin–orbit; H + H₂ from Peterson,
 * Woon & Dunning 1994); `Ea` rows are Arrhenius activation energies at 298 K,
 * which the dataset uses as barrier proxies (a negative Ea means no barrier
 * above the reactants). Display only: nothing here reaches the kernel.
 * `sandboxFieldAimEnergy.test.js` checks every row against the dataset file.
 * @module data/referenceBarriers
 */

/** @typedef {{ id: string, species: string, kj: number, kind: 'barrier' | 'Ea' }} ReferenceBarrier */

/** @type {ReadonlyArray<ReferenceBarrier>} */
export const REFERENCE_BARRIERS = Object.freeze(
  /** @type {[string, string, number, 'barrier' | 'Ea'][]} */ ([
    ['rxn.oh_h2.barrier', 'OH + H2 -> H2O + H', 20.5, 'barrier'],
    ['rxn.cl_h2.barrier', 'Cl + H2 -> HCl + H', 32.89, 'barrier'],
    ['rxn.o_h2.barrier', 'O(3P) + H2 -> OH + H', 53.85, 'barrier'],
    ['rxn.h_h2.barrier', 'H + H2 -> H2 + H', 40.17, 'barrier'],
    ['rxn.h_cl2.activation_energy', 'H + Cl2 -> HCl + Cl', 7.11, 'Ea'],
    ['rxn.oh_h2o2.activation_energy', 'OH + H2O2 -> H2O + HO2', 1.33, 'Ea'],
    ['rxn.ho2_oh.activation_energy', 'OH + HO2 -> H2O + O2', -2.08, 'Ea'],
  ]).map(([id, species, kj, kind]) => Object.freeze({ id, species, kj, kind })),
);
