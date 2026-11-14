/**
 * Molecule catalog — part B (NaOH through Ar).
 * @module data/moleculeCatalogB
 */

export const MOLECULE_CATALOG_B = [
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
  {
    key: 'CO2',
    formula: 'CO₂',
    macroName: 'Carbon Dioxide',
    wikiUrl: 'https://en.wikipedia.org/wiki/Carbon_dioxide',
    description: 'Linear triatomic oxocarbon; opposing C–O dipoles cancel.',
    atoms: [
      { s: 'C', dx: 0, dy: 0 },
      { s: 'O', dx: -56, dy: 0 },
      { s: 'O', dx: 56, dy: 0 },
    ],
    bonds: [
      [0, 1],
      [0, 2],
    ],
  },
  {
    key: 'CO',
    formula: 'CO',
    macroName: 'Carbon Monoxide',
    wikiUrl: 'https://en.wikipedia.org/wiki/Carbon_monoxide',
    description: 'Diatomic oxocarbon with the strongest known bond (1072 kJ/mol triple bond).',
    atoms: [
      { s: 'C', dx: -28, dy: 0 },
      { s: 'O', dx: 28, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'H2O2',
    formula: 'H₂O₂',
    macroName: 'Hydrogen Peroxide',
    wikiUrl: 'https://en.wikipedia.org/wiki/Hydrogen_peroxide',
    description: 'Simplest peroxide with reactive O–O single bond; potent oxidizer.',
    atoms: [
      { s: 'O', dx: -26, dy: 0 },
      { s: 'O', dx: 26, dy: 0 },
      { s: 'H', dx: -58, dy: 30 },
      { s: 'H', dx: 58, dy: -30 },
    ],
    bonds: [
      [0, 1],
      [0, 2],
      [1, 3],
    ],
  },
  {
    key: 'H2',
    formula: 'H₂',
    macroName: 'Molecular Hydrogen',
    wikiUrl: 'https://en.wikipedia.org/wiki/Hydrogen',
    description: 'Lightest diatomic molecule (D=432 kJ/mol, r₀=74 pm); pure nonpolar σ bond.',
    atoms: [
      { s: 'H', dx: -22, dy: 0 },
      { s: 'H', dx: 22, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'O2',
    formula: 'O₂',
    macroName: 'Dioxygen',
    wikiUrl: 'https://en.wikipedia.org/wiki/Oxygen',
    description: 'Paramagnetic diatomic allotrope (D=495 kJ/mol); essential for combustion.',
    atoms: [
      { s: 'O', dx: -28, dy: 0 },
      { s: 'O', dx: 28, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'F2',
    formula: 'F₂',
    macroName: 'Difluorine Gas',
    wikiUrl: 'https://en.wikipedia.org/wiki/Fluorine',
    description: 'Highly reactive diatomic halogen with weak F–F bond (155 kJ/mol).',
    atoms: [
      { s: 'F', dx: -30, dy: 0 },
      { s: 'F', dx: 30, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'Cl2',
    formula: 'Cl₂',
    macroName: 'Dichlorine Gas',
    wikiUrl: 'https://en.wikipedia.org/wiki/Chlorine',
    description: 'Yellow-green diatomic halogen (D=240 kJ/mol, r₀=199 pm).',
    atoms: [
      { s: 'Cl', dx: -34, dy: 0 },
      { s: 'Cl', dx: 34, dy: 0 },
    ],
    bonds: [[0, 1]],
  },
  {
    key: 'Ar',
    formula: '⁴⁰Ar',
    macroName: 'Argon (Noble Gas)',
    wikiUrl: 'https://en.wikipedia.org/wiki/Argon',
    description: 'Chemically inert Group 18 noble gas with closed [Ne] 3s² 3p⁶ octet.',
    atoms: [{ s: 'Ar', dx: 0, dy: 0, m: 40 }],
    bonds: [],
  },
];
