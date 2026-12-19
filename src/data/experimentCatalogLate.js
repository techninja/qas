/**
 * Experiment catalog entries argon_water … knallgas_3d (split from
 * experimentCatalog.js for length; display metadata only, order preserved).
 * @module data/experimentCatalogLate
 */

export const LATE_EXPERIMENTS = [
  {
    id: 'argon_water',
    name: 'Argon in Water (inert check)',
    layman: 'Argon gas ignores water',
    category: 'Validation',
    icon: '🫙',
    equation: '15 H₂O + 8 Ar → no Ar bonds',
    dH: '0',
    tags: ['noble', 'polar', 'validation'],
    desc: 'The 15-water cluster plus 8 argon atoms in the free space at 298K. Argon must never bond.',
    expected_products: [{ formula: 'Ar', min_count: 8, verdict: 'COMPLETE' }],
  },
  {
    id: 'argon_cluster',
    name: 'Argon Condensation (64 Ar)',
    layman: 'Cooling a cloud of argon atoms',
    category: 'Gases & phases',
    icon: '🌫',
    equation: '64 Ar(g) → Arₙ (van der Waals)',
    dH: '0',
    tags: ['noble', 'lj', 'cluster'],
    desc: '64 argon atoms as a dilute gas at 298K. Cool the bath to 77K and LJ attraction pulls them into clusters with no bonds.',
    expected_products: [{ formula: 'Ar', min_count: 64, verdict: 'COMPLETE' }],
  },
  {
    id: 'water_liquid',
    name: 'Liquid Water (128 H₂O)',
    layman: 'Liquid water up close',
    category: 'Water',
    icon: '🌊',
    equation: '128 H₂O, ρ ≈ 1 g/cm³',
    dH: '0',
    tags: ['reference', 'polar', 'h-bond'],
    desc: '128 water molecules in a 1564 pm periodic cube at 298K. Reference scene for RDF and diffusion.',
  },
  {
    id: 'knallgas_3d',
    name: '2H₂ + O₂ → 2H₂O',
    layman: 'A bigger hydrogen–oxygen explosion',
    category: 'Combustion',
    icon: '🔥',
    equation: '64 H₂ + 32 O₂ → 64 H₂O',
    dH: '−484',
    tags: ['combustion', 'spark', '3d'],
    desc: '64 H₂ and 32 O₂ in a 2400 pm periodic cube at 298K. A photon spark splits O=O; the bath (γ 0.02/fs) carries off the heat of reaction. The Spark is a flash of 199.4 nm UV light from the lamp drawn on the left face of the box.',
    trigger: true,
    expected_products: [
      { formula: 'H2O', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2O', min_count: 32, verdict: 'COMPLETE' },
    ],
  },
];
