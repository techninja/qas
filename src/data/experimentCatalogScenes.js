/**
 * Experiment catalog entries water_sphere … isotope_ch4 (split from
 * experimentCatalog.js for length; display metadata only, order preserved).
 * @module data/experimentCatalogScenes
 */

export const EARLY_EXPERIMENTS = [
  {
    id: 'water_sphere',
    name: 'Water Droplet (H-bond sphere)',
    icon: '💧',
    equation: 'nH₂O → (H₂O)ₙ droplet',
    dH: '0',
    tags: ['polar', 'h-bond', 'cluster'],
    desc: '12 water molecules in 3D at 200K. Coulomb dipole forces pull them into a droplet.',
  },
  {
    id: 'water_cluster',
    name: 'Water Cluster (15 H₂O)',
    icon: '🫧',
    equation: '15 H₂O → polar network',
    dH: '0',
    tags: ['polar', 'h-bond', 'stress-test'],
    desc: '15 water molecules at 298K. Watch H-bond clustering and test angle force stability.',
  },
  {
    id: 'hf_water',
    name: 'HF + Water Ionization',
    icon: '💧',
    equation: 'HF + H₂O ⇌ H₃O⁺ + F⁻',
    dH: '−565',
    tags: ['acid-base', 'polar'],
    desc: 'Strongest H-bond. HF donates H⁺ to water → hydronium. Ar bath included.',
  },
  {
    id: 'h2_f2',
    name: 'H₂ + F₂ Reaction',
    icon: '⚡',
    equation: 'H₂ + F₂ → 2HF',
    dH: '−543',
    tags: ['combustion', 'halogen'],
    desc: 'Explosive at room temp. Weak F–F (155) vs strong H–F (565 kJ/mol).',
    trigger: true,
    expected_products: [{ formula: 'HF', min_count: 2, verdict: 'PARTIAL' }],
  },
  {
    id: 'nacl_water',
    name: 'NaCl Ionic + Water',
    icon: '🧂',
    equation: 'Na⁺Cl⁻ + H₂O',
    dH: '−412',
    tags: ['ionic', 'salt'],
    desc: 'Ionic vs covalent. Watch Coulomb forces and dipole alignment.',
  },
  {
    id: 'isotope_ch4',
    name: 'Isotope Inertia CH₂D₂',
    icon: '⚖️',
    equation: 'C + 2¹H + 2²D',
    dH: '−1644',
    tags: ['isotope', 'inertia'],
    desc: '²D vibrates slower than ¹H — same bond, double the mass.',
  },
];
