/**
 * Common small molecules catalog — spawn recipes and Wikipedia links.
 * @module data/moleculeCatalog
 */

import { MOLECULE_CATALOG_B } from '#data/moleculeCatalogB.js';

const MOLECULE_CATALOG_A = [
  {
    key: 'H2O',
    formula: 'H₂O',
    macroName: 'Water',
    wikiUrl: 'https://en.wikipedia.org/wiki/Water',
    description:
      'Bent polar triatomic molecule (O–H 459 kJ/mol, 96 pm); universal biological solvent.',
    atoms: [
      { s: 'O', dx: 0, dy: 0 },
      { s: 'H', dx: -42, dy: 32 },
      { s: 'H', dx: 42, dy: 32 },
    ],
    bonds: [
      [0, 1],
      [0, 2],
    ],
  },
  {
    key: 'D2O',
    formula: 'D₂O',
    macroName: 'Heavy Water',
    wikiUrl: 'https://en.wikipedia.org/wiki/Heavy_water',
    description: 'Water with both hydrogens as deuterium (²D, mass 2 u); higher inertia.',
    atoms: [
      { s: 'O', dx: 0, dy: 0 },
      { s: 'H', dx: -42, dy: 32, m: 2 },
      { s: 'H', dx: 42, dy: 32, m: 2 },
    ],
    bonds: [
      [0, 1],
      [0, 2],
    ],
  },
  {
    key: 'HF',
    formula: 'HF',
    macroName: 'Hydrogen Fluoride',
    wikiUrl: 'https://en.wikipedia.org/wiki/Hydrogen_fluoride',
    description: 'Strongly polar hydrogen halide (D=565 kJ/mol, r₀=92 pm, Δχ=1.78).',
    atoms: [
      { s: 'F', dx: -26, dy: 0 },
      { s: 'H', dx: 26, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'HCl',
    formula: 'HCl',
    macroName: 'Hydrogen Chloride',
    wikiUrl: 'https://en.wikipedia.org/wiki/Hydrogen_chloride',
    description: 'Polar covalent diatomic gas (D=428 kJ/mol, r₀=127 pm, Δχ=0.96).',
    atoms: [
      { s: 'Cl', dx: -30, dy: 0 },
      { s: 'H', dx: 30, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'H3O+',
    formula: 'H₃O⁺',
    macroName: 'Hydronium Ion',
    wikiUrl: 'https://en.wikipedia.org/wiki/Hydronium',
    description: 'Trigonal pyramidal aqueous cation; primary proton carrier determining acidic pH.',
    atoms: [
      { s: 'O', dx: 0, dy: 0, q: 1 },
      { s: 'H', dx: -42, dy: 30 },
      { s: 'H', dx: 42, dy: 30 },
      { s: 'H', dx: 0, dy: -45 },
    ],
    bonds: [
      [0, 1],
      [0, 2],
      [0, 3],
    ],
  },
  {
    key: 'OH-',
    formula: 'OH⁻',
    macroName: 'Hydroxide Ion',
    wikiUrl: 'https://en.wikipedia.org/wiki/Hydroxide',
    description: 'Diatomic conjugate base anion of water (−1e); raises solution pH.',
    atoms: [
      { s: 'O', dx: -24, dy: 0, q: -1 },
      { s: 'H', dx: 24, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'NaCl',
    formula: 'Na⁺Cl⁻',
    macroName: 'Sodium Chloride',
    wikiUrl: 'https://en.wikipedia.org/wiki/Sodium_chloride',
    description: 'Classic ionic compound (BDE=412 kJ/mol, Δχ=2.23, 71% ionic).',
    atoms: [
      { s: 'Na', dx: -36, dy: 0 },
      { s: 'Cl', dx: 36, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'NaF',
    formula: 'Na⁺F⁻',
    macroName: 'Sodium Fluoride',
    wikiUrl: 'https://en.wikipedia.org/wiki/Sodium_fluoride',
    description: 'Strongly ionic alkali halide salt (Δχ=3.05).',
    atoms: [
      { s: 'Na', dx: -34, dy: 0 },
      { s: 'F', dx: 34, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'NaOH',
    formula: 'NaOH',
    macroName: 'Sodium Hydroxide',
    wikiUrl: 'https://en.wikipedia.org/wiki/Sodium_hydroxide',
    description: 'Strong inorganic base; readily neutralizes acids into water and salt.',
    atoms: [
      { s: 'Na', dx: -48, dy: 0 },
      { s: 'O', dx: 5, dy: 0 },
      { s: 'H', dx: 50, dy: 0 },
    ],
    bonds: [
      [0, 1],
      [1, 2],
    ],
  },
  {
    key: 'CH4',
    formula: 'CH₄',
    macroName: 'Methane',
    wikiUrl: 'https://en.wikipedia.org/wiki/Methane',
    description: 'Simplest tetrahedral alkane (4×C–H bonds at 411 kJ/mol); nonpolar gas.',
    atoms: [
      { s: 'C', dx: 0, dy: 0 },
      { s: 'H', dx: -46, dy: -46 },
      { s: 'H', dx: 46, dy: -46 },
      { s: 'H', dx: -46, dy: 46 },
      { s: 'H', dx: 46, dy: 46 },
    ],
    bonds: [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
    ],
  },
];

export const MOLECULE_CATALOG = [...MOLECULE_CATALOG_A, ...MOLECULE_CATALOG_B];

/** @type {Record<string, typeof MOLECULE_CATALOG[0]>} */
export const MOLECULE_BY_KEY = Object.fromEntries(MOLECULE_CATALOG.map((m) => [m.key, m]));
