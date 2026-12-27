/**
 * Experiment catalog entries of the realism-expansion Phase A scenes
 * (display metadata only). Phase A tasks append their scene entries here;
 * P2 requires an entry for every Scene_Catalog id. Entries peroxide_hot_3d …
 * water_vapor live in experimentCatalogPhaseA2.js (split for length) and
 * are included at the end, so PHASE_A_EXPERIMENTS keeps its order.
 * @module data/experimentCatalogPhaseA
 */
import { PHASE_A2_EXPERIMENTS } from './experimentCatalogPhaseA2.js';

export const PHASE_A_EXPERIMENTS = [
  {
    id: 'knallgas_3d_ign',
    name: '2H₂ + O₂ → 2H₂O (photolysis)',
    layman: 'Light sets off hydrogen and oxygen',
    category: 'Combustion',
    icon: '🔥',
    equation: '64 H₂ + 32 O₂ → 64 H₂O',
    dH: '−484',
    tags: ['combustion', 'photolysis', '3d'],
    desc: 'The knallgas_3d layout (64 H₂ + 32 O₂, 2400 pm periodic cube, 298K) ignited by photolysis of exactly 4 O₂ at 600 kJ/mol; the bath (γ 0.005/fs) lets the hot radicals carry the chain. The light (199.4 nm UV) comes from the lamp drawn on the left face of the box; it lights the whole box, so the 4 O₂ it splits can be anywhere in it.',
    trigger: true,
    expected_products: [
      { formula: 'H2O', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2O', min_count: 32, verdict: 'COMPLETE' },
    ],
  },
  {
    id: 'methane_burn_3d',
    name: 'CH₄ + 2O₂ → CO₂ + 2H₂O (thermal pulse)',
    layman: 'Trying to ignite natural gas with heat',
    category: 'Combustion',
    icon: '💥',
    equation: '24 CH₄ + 48 O₂ → 24 CO₂ + 48 H₂O',
    dH: '−802',
    tags: ['combustion', 'carbon', 'thermal', '3d'],
    desc: '24 CH₄ + 48 O₂ in a 2400 pm periodic cube; a 3000 K thermal pulse for 2000 frames ignites the mixture, then the 1500 K bath (γ 0.005/fs) carries the burn.',
    trigger: true,
    expected_products: [
      { formula: 'CO2', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2O', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'CO2', min_count: 12, verdict: 'COMPLETE' },
    ],
  },
  {
    id: 'h2_cl2',
    name: 'H₂ + Cl₂ → 2HCl (photolysis)',
    layman: 'Light sets off hydrogen and chlorine',
    category: 'Combustion',
    icon: '☀️',
    equation: '32 H₂ + 32 Cl₂ → 64 HCl',
    dH: '−185',
    tags: ['combustion', 'chain', 'photolysis', '3d'],
    desc: '32 H₂ + 32 Cl₂ in a 1600 pm periodic cube at 1500K (γ 0.005/fs); photolysis breaks exactly 8 Cl₂ at 360 kJ/mol (≈ 330 nm) and the Cl + H₂ → HCl + H, H + Cl₂ → HCl + Cl chain carries the reaction. The light comes from the UV lamp drawn on the left face of the box; it lights the whole box, so the 8 Cl₂ it splits can be anywhere in it.',
    trigger: true,
    expected_products: [
      { formula: 'HCl', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'HCl', min_count: 32, verdict: 'COMPLETE' },
    ],
  },
  {
    id: 'neutralization_3d',
    name: 'H₃O⁺ + OH⁻ → 2H₂O (solvated)',
    layman: 'Acid meets base in water',
    category: 'Acids & bases',
    icon: '🧪',
    equation: '4 H₃O⁺ + 4 OH⁻ → 8 H₂O',
    dH: '−56',
    tags: ['acid-base', 'ionic', 'liquid', '3d'],
    desc: '4 H₃O⁺ and 4 OH⁻ solvated in 120 H₂O (1564 pm periodic cube, ≈ 1 g/cm³, 298K); fixed partial charges sum to +1 and −1 per ion. Proton transfer from H₃O⁺ to OH⁻ forms water; the scene starts with 120 H₂O.',
    trigger: true,
    expected_products: [
      { formula: 'H2O', min_count: 121, verdict: 'PARTIAL' },
      { formula: 'H2O', min_count: 128, verdict: 'COMPLETE' },
    ],
  },
  {
    id: 'nacl_dissolve_3d',
    name: 'NaCl(s) → Na⁺(aq) + Cl⁻(aq)',
    layman: 'Table salt dissolving in water',
    category: 'Dissolving',
    icon: '🧂',
    equation: 'Na₈Cl₈ sheet + 120 H₂O → Na⁺(aq) + Cl⁻(aq)',
    dH: '+4',
    tags: ['ionic', 'salt', 'dissolution', 'liquid', '3d'],
    desc: 'A 4×4 rock-salt NaCl sheet (8 Na⁺ + 8 Cl⁻, Na–Cl 282 pm, charges ±1) in 120 H₂O (1600 pm periodic cube, 298K). Watch water pull ions off the sheet edge and build a hydration shell around Na⁺ (about six O at 243 pm).',
  },
  {
    id: 'caf2_precipitate',
    name: 'Ca²⁺(aq) + 2F⁻(aq) → CaF₂(s)',
    layman: 'Calcium and fluoride clumping in water',
    category: 'Dissolving',
    icon: '🪨',
    equation: '8 Ca²⁺ + 16 F⁻ (in 120 H₂O) → CaF₂ clusters',
    dH: '−12',
    tags: ['ionic', 'salt', 'precipitation', 'liquid', '3d'],
    desc: '8 Ca²⁺ (+2) and 16 F⁻ (−1) dispersed at random in 120 H₂O (1564 pm periodic cube, 298K). CaF₂ is nearly insoluble: watch Ca²⁺ gather two or more F⁻ into its first shell (Ca–F ≈ 236 pm). Compare with caf2_control, where soluble NaCl stays mostly unpaired.',
  },
  {
    id: 'caf2_control',
    name: 'Na⁺(aq) + Cl⁻(aq) (control)',
    layman: 'Dissolved salt ions, for comparison',
    category: 'Validation',
    icon: '💧',
    equation: '8 Na⁺ + 8 Cl⁻ (in 120 H₂O), no precipitate',
    dH: '0',
    tags: ['ionic', 'salt', 'control', 'liquid', '3d'],
    desc: 'Control for caf2_precipitate: 8 Na⁺ (+1) and 8 Cl⁻ (−1) dispersed at random in 120 H₂O, same box and temperature. NaCl is soluble, so few Na⁺ should keep a Cl⁻ in contact (Na–Cl within 350 pm).',
  },
  ...PHASE_A2_EXPERIMENTS,
];
