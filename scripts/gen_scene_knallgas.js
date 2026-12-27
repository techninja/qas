#!/usr/bin/env node
// Generates scenes/knallgas.json — 4H₂ + 2O₂ → 4H₂O
// Matches unified experiment spec schema (Step 16).
// Run: node scripts/gen_scene_knallgas.js

import { ELEMENTS, BOND_TABLE } from '../src/data/elements.js';
import { writeFileSync, mkdirSync } from 'fs';
import { EL_SYMBOLS } from '../src/sim/elementTable.js';

/** Kernel element order (`EL_TABLE` in scenes.rs). */
const EL_ORDER = EL_SYMBOLS;
const N = EL_ORDER.length;

const el_table = [];
for (const sym of EL_ORDER) {
  const e = ELEMENTS[sym];
  el_table.push(e.epsilon, e.sigma, e.reaxV, e.reaxKover, e.reaxCsat, e.maxBonds);
}

const pair_table = new Array(N * N * 4).fill(0);
for (let a = 0; a < N; a++) {
  for (let b = 0; b < N; b++) {
    const base = (a * N + b) * 4;
    const symA = EL_ORDER[a],
      symB = EL_ORDER[b];
    const key = [symA, symB].sort().join('-');
    const bp = BOND_TABLE[key] ?? { De: 310, r0: 135, alpha: 1.8 };
    const noble = symA === 'Ar' || symB === 'Ar';
    pair_table[base] = bp.De;
    pair_table[base + 1] = bp.r0;
    pair_table[base + 2] = bp.alpha;
    pair_table[base + 3] = noble ? 1 : 0;
  }
}

const HH = BOND_TABLE['H-H'];
const OO = BOND_TABLE['O-O'];

const W = 2000,
  H_DIM = 1200;
const OO_HALF = 60,
  H2_DIST = 240,
  H2_LEN = 74;
const CLUSTER_HALF = OO_HALF + H2_DIST + H2_LEN;
const COL = 2 * CLUSTER_HALF + 300;
const ROW = 400;

const atoms = [];
const bonds = [];
let idx = 0;

function atom(sym, x, y, z = 0) {
  const elIdx = EL_ORDER.indexOf(sym);
  const el = ELEMENTS[sym];
  atoms.push({
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    mass: el.defaultMass,
    charge: 0,
    el_idx: elIdx,
    symbol: sym,
  });
  return idx++;
}
function bond(i, j, bp) {
  bonds.push({ i, j, de: bp.De, r0: bp.r0, alpha: bp.alpha });
}

// 4-cluster 2×2 grid. z-spread ±80pm for 3D collision geometry.
const cx = W * 0.5,
  cy = H_DIM * 0.5;
const positions = [
  [cx - COL / 2, cy - ROW / 2],
  [cx + COL / 2, cy - ROW / 2],
  [cx - COL / 2, cy + ROW / 2],
  [cx + COL / 2, cy + ROW / 2],
];
const zOffsets = [-60, 60, 40, -40]; // pm — clusters at different z planes

for (let ci = 0; ci < 4; ci++) {
  const [ox, oy] = positions[ci];
  const oz = zOffsets[ci];

  const oL = atom('O', ox - OO_HALF, oy, oz);
  const oR = atom('O', ox + OO_HALF, oy, oz);
  bond(oL, oR, OO);

  const hLA = atom('H', ox - OO_HALF - H2_DIST, oy, oz + 20);
  const hLB = atom('H', ox - OO_HALF - H2_DIST - H2_LEN, oy, oz + 20);
  bond(hLA, hLB, HH);

  const hRA = atom('H', ox + OO_HALF + H2_DIST, oy, oz - 20);
  const hRB = atom('H', ox + OO_HALF + H2_DIST + H2_LEN, oy, oz - 20);
  bond(hRA, hRB, HH);
}

const scene = {
  // Catalog metadata
  id: 'knallgas',
  name: 'Knallgas — Oxyhydrogen',
  equation: '2H₂ + O₂ → 2H₂O',
  dH: -484,
  tags: ['combustion', 'spark'],

  // Physics
  bath_temp: 298.0,
  morse_scale: 1.0,
  gamma: 0.005,

  // Domain
  width_pm: W,
  height_pm: H_DIM,
  depth_pm: 600.0,
  pad_pm: 75.0,

  // Trap
  trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },

  // Ignition
  ignition: { type: 'spark', frame: 80 },
  ignition_frame: 80,

  // Expected products
  expected_products: [
    { formula: 'H2O', min_count: 1, verdict: 'PARTIAL' },
    { formula: 'H2O', min_count: 4, verdict: 'COMPLETE' },
  ],

  // Camera
  camera: { zoom: 'fit' },

  // Tables
  pair_table,
  el_table,
  atoms,
  bonds,
  angles: [],
};

mkdirSync('scenes', { recursive: true });
writeFileSync('scenes/knallgas.json', JSON.stringify(scene, null, 2));
console.log(`Written scenes/knallgas.json — ${atoms.length} atoms, ${bonds.length} bonds`);
console.log('4×O₂ + 8×H₂ in 2×2 grid, z-spread ±80pm, spark at frame 80');
