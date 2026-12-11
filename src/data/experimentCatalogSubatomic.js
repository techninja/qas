/**
 * Experiment_Catalog entries of the Subatomic_Layer scenes (subatomic-expansion
 * Req 20.1; display metadata only, like the other split files). Each id is a
 * Scene_Catalog scene with `subatomic: true` in `wasm-kernel/src/scenes.rs`,
 * so it loads with the layer on and its composition buttons work. Phase B
 * and later add their scenes here.
 * @module data/experimentCatalogSubatomic
 */

/** Category of the Subatomic_Layer scenes in the Lab_Gallery. */
export const SUBATOMIC_CATEGORY = 'Atoms & nuclei';

export const SUBATOMIC_EXPERIMENTS = [
  {
    // Task 1.14: the composition demo.
    id: 'atom_builder',
    name: 'Atom Builder: protons, neutrons, electrons',
    layman: 'Build atoms from protons and neutrons',
    category: SUBATOMIC_CATEGORY,
    icon: '⚛️',
    equation: '²H + p⁺ → ³He⁺',
    dH: '0',
    tags: ['subatomic', 'isotopes', 'ions', 'nuclear'],
    desc:
      'H₂, a lone H, deuterium (²H), tritium (³H) and a Na⁺–Cl⁻ pair with the subatomic layer on. ' +
      "Select an atom and use the Inspector's p⁺, n⁰ and e⁻ buttons: a proton turns deuterium into " +
      'helium-3, a neutron turns hydrogen into deuterium, an electron neutralises Na⁺.',
  },
];
