/**
 * Unified experiment catalog — single source of truth for all experiments and presets.
 *
 * Schema per entry:
 *   id, name, icon, equation, dH, tags, desc
 *   domain: { width_pm, height_pm, depth_pm, pad_pm }
 *   physics: { bath_temp, gamma, morse_scale, z_spread_pm }
 *   trap: { k_xy, k_z, g_z }
 *   ignition: { type: 'spark'|'thermal'|'none', frame?, temp_K? }
 *   expected_products: [{ formula, min_count, verdict }]
 *   camera: { zoom: 'fit'|number }
 *   atoms: [{ sym, x, y, z, vx?, vy?, vz?, mass?, charge? }]  — x/y/z in pm, origin = domain center
 *   bonds: [{ i, j, params? }]  — params overrides BOND_TABLE (e.g. peroxide O-O single)
 *   angles: [{ center, j, k }]  — indices into atoms array; ktheta/cos0/sin2 computed at load
 *
 * @module data/experimentCatalog
 */

import { BOND_TABLE } from '#data/elements.js';

// ─── Geometry helpers (pm, origin = domain center) ───────────────────────────

const SIN52 = Math.sin(52.25 * Math.PI / 180);
const COS52 = Math.cos(52.25 * Math.PI / 180);
// H₂O: O at origin, H at ±52.25° from +x, r=96pm
// Partial charges: TIP3P model — O=-0.834e, H=+0.417e (scaled to ±0.66/0.33 for our unit system)
const H2O = (ox, oy, oz = 0) => ({
  atoms: [
    { sym: 'O', x: ox,              y: oy,              z: oz,       charge: -0.66 },
    { sym: 'H', x: ox + 96*SIN52,   y: oy + 96*COS52,   z: oz,       charge:  0.33 },
    { sym: 'H', x: ox - 96*SIN52,   y: oy + 96*COS52,   z: oz,       charge:  0.33 },
  ],
  bonds: [[0,1],[0,2]],
  angles: [[0,1,2]],
});

// CH₄: true tetrahedral 3D, C at origin, r=109pm
// Tetrahedral unit vectors: (1,1,1),(-1,-1,1),(-1,1,-1),(1,-1,-1) normalised × 109pm
const T = 109 / Math.sqrt(3);
const CH4 = (cx, cy, cz = 0) => ({
  atoms: [
    { sym: 'C', x: cx,       y: cy,       z: cz       },
    { sym: 'H', x: cx + T,   y: cy + T,   z: cz + T   },
    { sym: 'H', x: cx - T,   y: cy - T,   z: cz + T   },
    { sym: 'H', x: cx - T,   y: cy + T,   z: cz - T   },
    { sym: 'H', x: cx + T,   y: cy - T,   z: cz - T   },
  ],
  bonds: [[0,1],[0,2],[0,3],[0,4]],
  angles: [[0,1,2],[0,1,3],[0,1,4],[0,2,3],[0,2,4],[0,3,4]],
});

// O₂: double bond, r0=121pm, along x axis
const O2 = (ox, oy, oz = 0) => ({
  atoms: [
    { sym: 'O', x: ox - 60.5, y: oy, z: oz },
    { sym: 'O', x: ox + 60.5, y: oy, z: oz },
  ],
  bonds: [[0,1]],
});

// H₂: r0=74pm, along x axis
const H2 = (ox, oy, oz = 0) => ({
  atoms: [
    { sym: 'H', x: ox - 37, y: oy, z: oz },
    { sym: 'H', x: ox + 37, y: oy, z: oz },
  ],
  bonds: [[0,1]],
});

/** Merge multiple molecule geometries, offsetting bond/angle indices. */
function merge(...mols) {
  const atoms = [], bonds = [], angles = [];
  for (const m of mols) {
    const off = atoms.length;
    atoms.push(...m.atoms);
    (m.bonds  ?? []).forEach(([i,j])    => bonds.push({ i: i+off, j: j+off }));
    (m.angles ?? []).forEach(([c,j,k])  => angles.push({ center: c+off, j: j+off, k: k+off }));
  }
  return { atoms, bonds, angles };
}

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
    desc: '12 water molecules randomly placed in 3D at 200K. Polar H-bonds and gentle trap pull them into a droplet.',
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 800, pad_pm: 75 },
    physics: { bath_temp: 200, gamma: 0.30, morse_scale: 1.0, z_spread_pm: 0 },
    trap: { k_xy: 0.0001, k_z: 0.0001, g_z: 0.01 },
    ignition: { type: 'none' },
    expected_products: [],
    camera: { zoom: 'fit' },
    ...(() => {
      // Random 3D placement with min separation 380pm between O atoms.
      // Molecules placed in a cube ±350pm from center.
      // At 77K the thermostat will damp the initial KE quickly (gamma=0.30, tau=3.3fs).
      const N = 12, MIN_SEP = 360, BOX = 340;
      const placed = []; // O positions
      const mols = [];
      let attempts = 0;
      while (placed.length < N && attempts < 50000) {
        attempts++;
        const x = (Math.random() * 2 - 1) * BOX;
        const y = (Math.random() * 2 - 1) * BOX;
        const z = (Math.random() * 2 - 1) * BOX;
        if (placed.some(([px,py,pz]) => Math.hypot(x-px,y-py,z-pz) < MIN_SEP)) continue;
        placed.push([x, y, z]);
        // Orient H₂O randomly
        const phi   = Math.random() * Math.PI * 2;
        const theta = Math.acos(2 * Math.random() - 1);
        const nx = Math.sin(theta)*Math.cos(phi);
        const ny = Math.sin(theta)*Math.sin(phi);
        const nz = Math.cos(theta);
        // Perpendicular vector for H spread
        const px2 = nz, py2 = 0, pz2 = -nx;
        const plen = Math.hypot(px2, py2, pz2) || 1;
        const px3 = px2/plen, py3 = py2/plen, pz3 = pz2/plen;
        mols.push({
          atoms: [
            { sym:'O', x, y, z },
            { sym:'H', x: x+96*(COS52*nx+SIN52*px3), y: y+96*(COS52*ny+SIN52*py3), z: z+96*(COS52*nz+SIN52*pz3) },
            { sym:'H', x: x+96*(COS52*nx-SIN52*px3), y: y+96*(COS52*ny-SIN52*py3), z: z+96*(COS52*nz-SIN52*pz3) },
          ],
          bonds: [[0,1],[0,2]],
          angles: [[0,1,2]],
        });
      }
      return merge(...mols);
    })(),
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
    physics: { bath_temp: 298, gamma: 0.30, morse_scale: 1.0, z_spread_pm: 50 },
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
    ignition: { type: 'none' },
    expected_products: [],
    camera: { zoom: 'fit' },
    ...(() => {
      const COLS = 5, ROWS = 3, SX = 350, SY = 350;
      const ox = -(COLS-1)*SX*0.5, oy = -(ROWS-1)*SY*0.5;
      const mols = [];
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++)
          mols.push(H2O(ox + c*SX, oy + r*SY));
      return merge(...mols);
    })(),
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
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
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
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 400, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 20 },
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
    ignition: { type: 'spark', frame: 10 },
    expected_products: [
      { formula: 'HF', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'HF', min_count: 2, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    atoms: [
      { sym: 'H', x: -150, y: -37, z:  10 },
      { sym: 'H', x: -150, y:  37, z: -10 },
      { sym: 'F', x:  120, y: -71, z:  10 },
      { sym: 'F', x:  120, y:  71, z: -10 },
      { sym: 'H', x:  -40, y:  120, z:  0, mass: 1 },
      { sym: 'F', x:   40, y:  120, z:  0 },
    ],
    bonds: [{ i: 0, j: 1 }, { i: 2, j: 3 }],
    angles: [],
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
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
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
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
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
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 600, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.010, morse_scale: 1.0, z_spread_pm: 80 },
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
    ignition: { type: 'spark', frame: 10 },
    expected_products: [
      { formula: 'H2O', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2O', min_count: 4, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    // 4-cluster 2×2 grid: each cluster = O₂ + 2 axial H₂
    // Layout per cluster: H-H ←120pm→ O==O ←120pm→ H-H
    ...(() => {
      const OO_HALF = 60, H2_DIST = 240, H2_LEN = 74;
      const CLUSTER_HALF = OO_HALF + H2_DIST + H2_LEN;
      const COL = 2 * CLUSTER_HALF + 300;
      const ROW = 400;
      const clusters = [];
      for (const [dx, dy] of [[-COL/2,-ROW/2],[COL/2,-ROW/2],[-COL/2,ROW/2],[COL/2,ROW/2]]) {
        clusters.push(
          O2(dx, dy),
          H2(dx - OO_HALF - H2_DIST - H2_LEN/2, dy),
          H2(dx + OO_HALF + H2_DIST + H2_LEN/2, dy),
        );
      }
      return merge(...clusters);
    })(),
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
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 500, pad_pm: 75 },
    physics: { bath_temp: 298, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 40 },
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
    ignition: { type: 'spark', frame: 10 },
    expected_products: [
      { formula: 'CO2', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'H2O', min_count: 2, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    ...(() => {
      const m = merge(
        CH4(-115, 0),
        O2( 200, -80),
        O2( 200,  80),
      );
      return m;
    })(),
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
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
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
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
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
    domain: { width_pm: 2000, height_pm: 1200, depth_pm: 400, pad_pm: 75 },
    physics: { bath_temp: 220, gamma: 0.05, morse_scale: 1.0, z_spread_pm: 20 },
    trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },
    ignition: { type: 'thermal', temp_K: 450 },
    expected_products: [
      { formula: 'H2O', min_count: 1, verdict: 'PARTIAL' },
      { formula: 'O2',  min_count: 1, verdict: 'COMPLETE' },
    ],
    camera: { zoom: 'fit' },
    // Two H₂O₂ molecules. O-O is single bond (De=146, r0=148) — overridden via params.
    atoms: [
      { sym: 'O', x: -115, y: -15, z:  15 },
      { sym: 'O', x:  -58, y: -15, z: -15 },
      { sym: 'H', x: -148, y:  25, z:  15 },
      { sym: 'H', x:  -25, y: -55, z: -15 },
      { sym: 'O', x:   65, y:  15, z:  15 },
      { sym: 'O', x:  122, y:  15, z: -15 },
      { sym: 'H', x:   32, y:  55, z:  15 },
      { sym: 'H', x:  155, y: -25, z: -15 },
    ],
    bonds: [
      { i:0, j:1, params: { De:146, r0:148, alpha:2.659 } },
      { i:0, j:2 },
      { i:1, j:3 },
      { i:4, j:5, params: { De:146, r0:148, alpha:2.659 } },
      { i:4, j:6 },
      { i:5, j:7 },
    ],
    angles: [],
  },
];

/** Look up a spec by id. */
export function getExperiment(id) {
  return EXPERIMENT_CATALOG.find((e) => e.id === id) ?? null;
}
