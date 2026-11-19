/**
 * Unified experiment catalog — single source of truth for all experiments and presets.
 *
 * Schema per entry:
 *   id, name, icon, equation, dH, tags, desc
 *   domain: { width_pm, height_pm, depth_pm, pad_pm }
 *   physics: { bath_temp, gamma, morse_scale, z_spread_pm }
 *   trap: { k_xy, k_z, g_z }
 *   ignition: { type: 'spark'|'thermal'|'none', frame?, temp_K?,
 *               mode?: 'discharge'|'photon'|'collision',
 *               el_a?: string, el_b?: string, energy_kj?: number }
 *   expected_products: [{ formula, min_count, verdict }]
 *   camera: { zoom: 'fit'|number }
 *   atoms: [{ sym, x, y, z, vx?, vy?, vz?, mass?, charge? }]  — x/y/z in pm, origin = domain center
 *   bonds: [{ i, j, params? }]  — params overrides BOND_TABLE (e.g. peroxide O-O single)
 *   angles: [{ center, j, k }]  — indices into atoms array; ktheta/cos0/sin2 computed at load
 *
 * @module data/experimentCatalog
 */

import { BOND_TABLE } from '#data/elements.js';
import { fromSmiles, splitSmiles } from '#data/smilesLayout.js';

// ─── Geometry helpers (pm, origin = domain center) ───────────────────────────

/**
 * Place N copies of a molecule (given as SMILES) in a grid.
 * dx/dy: grid spacing in pm. Returns { atoms, bonds, angles }.
 */
function grid(smi, positions, opts = {}) {
  const out = { atoms: [], bonds: [], angles: [] };
  for (const [gx, gy, gz = 0] of positions) {
    const mol = fromSmiles(smi, { z: gz, ...opts });
    const off = out.atoms.length;
    mol.atoms.forEach((a) => out.atoms.push({ ...a, x: a.x + gx, y: a.y + gy, z: a.z + gz }));
    mol.bonds.forEach((b) => out.bonds.push({ i: b.i+off, j: b.j+off, ...(b.params ? { params: b.params } : {}) }));
    mol.angles.forEach((a) => out.angles.push({ center: a.center+off, j: a.j+off, k: a.k+off }));
  }
  return out;
}

/** Merge pre-built { atoms, bonds, angles } objects, offsetting indices. */
function merge(...mols) {
  const out = { atoms: [], bonds: [], angles: [] };
  for (const m of mols) {
    const off = out.atoms.length;
    out.atoms.push(...m.atoms);
    (m.bonds  ?? []).forEach((b) => out.bonds.push({ i: b.i+off, j: b.j+off, ...(b.params ? { params: b.params } : {}) }));
    (m.angles ?? []).forEach((a) => out.angles.push({ center: a.center+off, j: a.j+off, k: a.k+off }));
  }
  return out;
}

// Convenience single-molecule builders (SMILES-backed)
const H2O  = (ox, oy, oz = 0) => { const m = fromSmiles('O',   { z: oz }); return shiftMol(m, ox, oy); };
const O2   = (ox, oy, oz = 0) => { const m = fromSmiles('O=O', { z: oz, charges: false }); return shiftMol(m, ox, oy); };
const H2   = (ox, oy, oz = 0) => { const m = fromSmiles('[H][H]', { z: oz, charges: false }); return shiftMol(m, ox, oy); };
const CH4  = (cx, cy, cz = 0) => { const m = fromSmiles('C',   { z: cz }); return shiftMol(m, cx, cy); };

function shiftMol(mol, dx, dy) {
  return { ...mol, atoms: mol.atoms.map((a) => ({ ...a, x: a.x + dx, y: a.y + dy })) };
}

const SIN52 = Math.sin(52.25 * Math.PI / 180);
const COS52 = Math.cos(52.25 * Math.PI / 180);
const T = 109 / Math.sqrt(3);

// ─── Catalog ─────────────────────────────────────────────────────────────────

export const EXPERIMENT_CATALOG = [

  // ── Water sphere ───────────────────────────────────────────────────────────
  {
        id: 'water_sphere',
    name: 'Water Droplet (H-bond sphere)',
    icon: '💧',
    equation: 'nH₂O → (H₂O)ₙ droplet',
    dH: '0',
    tags: ['polar', 'h-bond', 'cluster'],
    desc: '12 water molecules in 3D at 200K. Coulomb dipole forces pull them into a droplet.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 800, pad_pm: 75 },
    physics: { bath_temp: 200, gamma: 0.30, morse_scale: 1.0 },
    k_iso: 0.00005,
    ignition: { type: 'none' },
    expected_products: [],
    camera: { zoom: 'fit' },
    mixture: {
      spacing_pm: 360,
      components: [ { smiles: 'O', count: 12 } ],
    },
  },

  // ── Water cluster ──────────────────────────────────────────────────────────
  {
        id: 'water_cluster',
    name: 'Water Cluster (15 H₂O)',
    icon: '🫧',
    equation: '15 H₂O → polar network',
    dH: '0',
    tags: ['polar', 'h-bond', 'stress-test'],
    desc: '15 water molecules at 298K. Watch H-bond clustering and test angle force stability.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 600, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.30, morse_scale: 1.0 },
    k_iso: 0.0,
    ignition: { type: 'none' },
    expected_products: [],
    camera: { zoom: 'fit' },
    mixture: {
      spacing_pm: 340,
      components: [ { smiles: 'O', count: 15 } ],
    },
  },

  // ── HF + Water ─────────────────────────────────────────────────────────────
  {
    id: 'hf_water',
    name: 'HF + Water Ionization',
    icon: '💧',
    equation: 'HF + H₂O ⇌ H₃O⁺ + F⁻',
    dH: '−565',
    tags: ['acid-base', 'polar'],
    desc: 'Strongest H-bond. HF donates H⁺ to water → hydronium. Ar bath included.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 400, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 20 },
    k_iso: 0.0,
    ignition: { type: 'none' },
    expected_products: [],
    camera: { zoom: 'fit' },
    atoms: [
      { sym: 'F',  x: -200, y: -80, z: 0 },
      { sym: 'H',  x: -200 + 92, y: -80, z: 0 },
      { sym: 'O',  x:   80, y: -60, z: 0, charge: -0.66 },
      { sym: 'H',  x:   80 + 96*SIN52, y: -60 + 96*COS52, z: 0, charge: 0.33 },
      { sym: 'H',  x:   80 - 96*SIN52, y: -60 + 96*COS52, z: 0, charge: 0.33 },
      { sym: 'O',  x:   80, y:  150, z: 0, charge: -0.66 },
      { sym: 'H',  x:   80 + 96*SIN52, y: 150 + 96*COS52, z: 0, charge: 0.33 },
      { sym: 'H',  x:   80 - 96*SIN52, y: 150 + 96*COS52, z: 0, charge: 0.33 },
      { sym: 'Ar', x:  280, y:  -20, z: 0, mass: 40 },
    ],
    bonds: [
      { i: 0, j: 1 },
      { i: 2, j: 3 }, { i: 2, j: 4 },
      { i: 5, j: 6 }, { i: 5, j: 7 },
    ],
    angles: [
      { center: 2, j: 3, k: 4 },
      { center: 5, j: 6, k: 7 },
    ],
  },

  // ── H₂ + F₂ ───────────────────────────────────────────────────────────────
  {
    id: 'h2_f2',
    name: 'H₂ + F₂ Reaction',
    icon: '⚡',
    equation: 'H₂ + F₂ → 2HF',
    dH: '−543',
    tags: ['combustion', 'halogen'],
    desc: 'Explosive at room temp. Weak F–F (155) vs strong H–F (565 kJ/mol).',
    domain: { width_pm: 1400, height_pm: 900, depth_pm: 600, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 0 },
    k_iso: 0.0,
    // UV photolysis of F–F. 250 kJ/mol fires all F–F bonds; chain gives ≥2 HF.
    ignition: { type: 'spark', frame: 40, mode: 'photon', el_a: 'F', el_b: 'F', energy_kj: 250 },
    camera: { zoom: 'fit' },
    mixture: {
      spacing_pm: 300,
      seed: 450,
      atomMinSep: 160,
      components: [
        { smiles: '[H][H]', count: 4, interleave: true },
        { smiles: 'FF',     count: 4 },
      ],
    },
  },

  // ── NaCl + Water ───────────────────────────────────────────────────────────
  {
    id: 'nacl_water',
    name: 'NaCl Ionic + Water',
    icon: '🧂',
    equation: 'Na⁺Cl⁻ + H₂O',
    dH: '−412',
    tags: ['ionic', 'salt'],
    desc: 'Ionic vs covalent. Watch Coulomb forces and dipole alignment.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 400, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 20 },
    k_iso: 0.0,
    ignition: { type: 'none' },
    expected_products: [],
    camera: { zoom: 'fit' },
    atoms: [
      { sym: 'Na', x:  -80, y: -10, z:  10 },
      { sym: 'Cl', x:   20, y: -10, z: -10 },
      { sym: 'O',  x: -140, y:  95, z:   0, charge: -0.66 },
      { sym: 'H',  x: -140 - 96*SIN52, y: 95 + 96*COS52, z:  10, charge: 0.33 },
      { sym: 'H',  x: -140 + 96*SIN52, y: 95 + 96*COS52, z: -10, charge: 0.33 },
      { sym: 'Ar', x:  145, y:  75, z:   0, mass: 40 },
    ],
    bonds: [
      { i: 0, j: 1 },
      { i: 2, j: 3 }, { i: 2, j: 4 },
    ],
    angles: [{ center: 2, j: 3, k: 4 }],
  },

  // ── Isotope CH₂D₂ ─────────────────────────────────────────────────────────
  {
    id: 'isotope_ch4',
    name: 'Isotope Inertia CH₂D₂',
    icon: '⚖️',
    equation: 'C + 2¹H + 2²D',
    dH: '−1644',
    tags: ['isotope', 'inertia'],
    desc: '²D vibrates slower than ¹H — same bond, double the mass.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 400, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 0 },
    k_iso: 0.0,
    ignition: { type: 'none' },
    expected_products: [],
    camera: { zoom: 'fit' },
    atoms: [
      { sym: 'C', x:  0,  y:  0,  z:  0 },
      { sym: 'H', x:  T,  y:  T,  z:  T,  mass: 1 },
      { sym: 'H', x: -T,  y: -T,  z:  T,  mass: 1 },
      { sym: 'H', x: -T,  y:  T,  z: -T,  mass: 2 },
      { sym: 'H', x:  T,  y: -T,  z: -T,  mass: 2 },
      { sym: 'Ar', x: 180, y: 0,  z:  0,  mass: 40 },
    ],
    bonds: [{ i:0,j:1 },{ i:0,j:2 },{ i:0,j:3 },{ i:0,j:4 }],
    angles: [
      { center:0,j:1,k:2 },{ center:0,j:1,k:3 },{ center:0,j:1,k:4 },
      { center:0,j:2,k:3 },{ center:0,j:2,k:4 },{ center:0,j:3,k:4 },
    ],
  },

  // ── Knallgas ───────────────────────────────────────────────────────────────
  {
    id: 'knallgas',
    name: 'Knallgas — Oxyhydrogen',
    icon: '🔥',
    equation: '2H₂ + O₂ → 2H₂O',
    dH: '−484',
    tags: ['combustion', 'spark'],
    desc: 'Metastable at 298K. Spark breaks O=O — freed O· attacks H₂ via LEPS chain.',
    domain: { width_pm: 1400, height_pm: 900, depth_pm: 600, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.005, morse_scale: 1.0, z_spread_pm: 0 },
    k_iso: 0.0,
    ignition: { type: 'spark', frame: 10, mode: 'photon', el_a: 'O', el_b: 'O', energy_kj: 600 },
    expected_products: [
      { formula: 'H2O', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2O', min_count: 4, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    mixture: {
      spacing_pm: 300,
      seed: 367,
      atomMinSep: 160,
      components: [
        { smiles: 'O=O',    count: 4, interleave: true },
        { smiles: '[H][H]', count: 8 },
      ],
    },
  },

  // ── Methane combustion ─────────────────────────────────────────────────────
  {
    id: 'methane_burn',
    name: 'Methane Combustion',
    icon: '💥',
    equation: 'CH₄ + 2O₂ → CO₂ + 2H₂O',
    dH: '−802',
    tags: ['combustion', 'carbon'],
    desc: 'Natural gas burning. Strong C–H bonds need high activation energy.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 600, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 0 },
    k_iso: 0.0,
    ignition: { type: 'spark', frame: 10 },
    expected_products: [
      { formula: 'CO2', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2O', min_count: 2, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    mixture: {
      spacing_pm: 380,
      components: [
        { smiles: 'C',   count: 4 },
        { smiles: 'O=O', count: 8 },
      ],
    },
  },

  // ── Acid-base neutralization ───────────────────────────────────────────────
  {
    id: 'neutralization',
    name: 'Acid-Base Neutralization',
    icon: '🧪',
    equation: 'HCl + NaOH → NaCl + H₂O',
    dH: '−57',
    tags: ['acid-base', 'ionic'],
    desc: 'H⁺ from HCl transfers to OH⁻. Drag molecules together or Spark.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 400, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 20 },
    k_iso: 0.0,
    ignition: { type: 'spark', frame: 10 },
    expected_products: [
      { formula: 'NaCl', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2O',  min_count: 1, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    atoms: [
      { sym: 'Cl', x: -155, y:  0, z:  10 },
      { sym: 'H',  x:  -98, y:  0, z: -10 },
      { sym: 'Na', x:   75, y:  0, z:  10 },
      { sym: 'O',  x:  135, y:  0, z:   0 },
      { sym: 'H',  x:  185, y:  0, z: -10 },
    ],
    bonds: [{ i:0,j:1 }, { i:2,j:3 }, { i:3,j:4 }],
    angles: [],
  },

  // ── Sodium + Water ─────────────────────────────────────────────────────────
  {
    id: 'sodium_water',
    name: 'Sodium + Water',
    icon: '💦',
    equation: '2Na + 2H₂O → 2NaOH + H₂↑',
    dH: '−368',
    tags: ['redox', 'alkali'],
    desc: 'Na displaces H from water, ejecting H₂ gas. Violent in real life.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 400, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 20 },
    k_iso: 0.0,
    ignition: { type: 'spark', frame: 10 },
    expected_products: [
      { formula: 'NaOH', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2',   min_count: 1, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    atoms: [
      { sym: 'Na', x: -175, y: -82, z:  15 },
      { sym: 'Na', x: -175, y:  82, z: -15 },
      { sym: 'O',  x:   65, y: -55, z:   0, charge: -0.66 },
      { sym: 'H',  x:   65 - 96*SIN52, y: -55 + 96*COS52, z:  10, charge: 0.33 },
      { sym: 'H',  x:   65 + 96*SIN52, y: -55 + 96*COS52, z: -10, charge: 0.33 },
      { sym: 'O',  x:   65, y:  65, z:   0, charge: -0.66 },
      { sym: 'H',  x:   65 - 96*SIN52, y:  65 + 96*COS52, z:  10, charge: 0.33 },
      { sym: 'H',  x:   65 + 96*SIN52, y:  65 + 96*COS52, z: -10, charge: 0.33 },
      { sym: 'Ar', x:  195, y:   0, z:   0, mass: 40 },
    ],
    bonds: [
      { i:2,j:3 },{ i:2,j:4 },
      { i:5,j:6 },{ i:5,j:7 },
    ],
    angles: [
      { center:2,j:3,k:4 },
      { center:5,j:6,k:7 },
    ],
  },

  // ── H₂O₂ decomposition ────────────────────────────────────────────────────
  {
    id: 'peroxide_decomp',
    name: 'H₂O₂ Decomposition',
    icon: '🫧',
    equation: '2H₂O₂ → 2H₂O + O₂↑',
    dH: '−196',
    tags: ['decomposition', 'oxygen'],
    desc: 'Weak O–O single bond breaks thermally. Warm >420K or Spark.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 600, pad_pm: 75 },
    physics: { bath_temp: 220, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 0 },
    k_iso: 0.0,
    ignition: { type: 'thermal', temp_K: 450 },
    expected_products: [
      { formula: 'H2O', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'O2',  min_count: 1, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    mixture: {
      spacing_pm: 380,
      // O-O single bond override via params in gen_scene
      components: [
        { smiles: 'OO', count: 6, bondParams: { '0-1': { De: 146, r0: 148, alpha: 2.659 } } },
      ],
    },
  },
];

/** Look up a spec by id. */
export function getExperiment(id) {
  return EXPERIMENT_CATALOG.find((e) => e.id === id) ?? null;
}
