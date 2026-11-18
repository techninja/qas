#!/usr/bin/env node
// Generates scenes/water_cluster.json — 15 H₂O at 298K
// Matches unified experiment spec schema (Step 16).
// Run: node scripts/gen_scene.js

import { ELEMENTS, BOND_TABLE } from '../src/data/elements.js';
import { writeFileSync, mkdirSync } from 'fs';

const EL_ORDER = ['H','C','N','O','F','Na','Mg','P','S','Cl','Ar','K','Ca','Fe','Br','I'];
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
    const symA = EL_ORDER[a], symB = EL_ORDER[b];
    const key = [symA, symB].sort().join('-');
    const bp = BOND_TABLE[key] ?? { De: 310, r0: 135, alpha: 1.8 };
    const noble = (symA === 'Ar' || symB === 'Ar');
    pair_table[base  ] = bp.De;
    pair_table[base+1] = bp.r0;
    pair_table[base+2] = bp.alpha;
    pair_table[base+3] = noble ? 1 : 0;
  }
}

const HO = BOND_TABLE['H-O'];
const R_GAS = 0.0083144626, T = 298.0;

function mbVel(mass) {
  const u1 = Math.random() || 1e-10, u2 = Math.random();
  const n1 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const n2 = Math.sqrt(-2 * Math.log(u1)) * Math.sin(2 * Math.PI * u2);
  const sigma = Math.sqrt(R_GAS * T / mass);
  return [n1 * sigma, n2 * sigma];
}

function randn() {
  const u = Math.random() || 1e-10, v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const atoms = [], bonds = [], angles = [];
const COLS = 5, ROWS = 3, SX = 350, SY = 350;
const ORIGIN_X = 200, ORIGIN_Y = 200;
const Z_SPREAD = 50; // pm — realistic 3D spread

const SIN52 = Math.sin(52.25 * Math.PI / 180);
const COS52 = Math.cos(52.25 * Math.PI / 180);
const theta0 = 104.51 * Math.PI / 180;
const cos0 = Math.cos(theta0), sin2 = 1 - cos0*cos0;
// UFF Eq. 13 analytic ktheta for H-O-H (kJ/mol/rad²) — matches syncAngles in wasmBridge.js
const ktheta = (() => {
  const r_BA = 0.96, r_BC = 0.96; // O-H bond in Å
  const r_AC2 = r_BA**2 + r_BC**2 - 2*r_BA*r_BC*cos0;
  const r_AC  = Math.sqrt(r_AC2);
  const beta  = 2779 / (r_BA * r_BC);
  return beta * (0.712 * 0.712 / r_AC**5) * (3*r_BA*r_BC*sin2 - r_AC2*cos0);
})();

let atomIdx = 0;
for (let row = 0; row < ROWS; row++) {
  for (let col = 0; col < COLS; col++) {
    const cx = ORIGIN_X + col * SX;
    const cy = ORIGIN_Y + row * SY;
    const cz = randn() * Z_SPREAD * 0.5;

    const [ovx, ovy] = mbVel(16);
    const oIdx = atomIdx++;
    atoms.push({ x: cx, y: cy, z: cz, vx: ovx, vy: ovy, vz: 0,
      mass: 16, charge: -0.66, el_idx: 3, symbol: 'O' });

    const h1x = cx + 96 * SIN52, h1y = cy + 96 * COS52;
    const [h1vx, h1vy] = mbVel(1);
    const h1Idx = atomIdx++;
    atoms.push({ x: h1x, y: h1y, z: cz + 10, vx: h1vx, vy: h1vy, vz: 0,
      mass: 1, charge: 0.33, el_idx: 0, symbol: 'H' });

    const h2x = cx - 96 * SIN52, h2y = cy + 96 * COS52;
    const [h2vx, h2vy] = mbVel(1);
    const h2Idx = atomIdx++;
    atoms.push({ x: h2x, y: h2y, z: cz - 10, vx: h2vx, vy: h2vy, vz: 0,
      mass: 1, charge: 0.33, el_idx: 0, symbol: 'H' });

    bonds.push({ i: oIdx, j: h1Idx, de: HO.De, r0: HO.r0, alpha: HO.alpha });
    bonds.push({ i: oIdx, j: h2Idx, de: HO.De, r0: HO.r0, alpha: HO.alpha });
    angles.push({ center: oIdx, j: h1Idx, k: h2Idx, cos0, sin2, ktheta });
  }
}

const scene = {
  // Catalog metadata
  id: 'water_cluster',
  name: 'Water Cluster (15 H₂O)',
  equation: '15 H₂O → polar network',
  dH: 0,
  tags: ['polar', 'h-bond', 'stress-test'],

  // Physics
  bath_temp: 298.0,
  morse_scale: 1.0,
  gamma: 0.30,

  // Domain
  width_pm: 2000.0,
  height_pm: 1200.0,
  depth_pm: 600.0,
  pad_pm: 75.0,

  // Trap
  trap: { k_xy: 0.0, k_z: 0.02, g_z: 0.03 },

  // Ignition
  ignition: { type: 'none' },

  // Expected products
  expected_products: [],

  // Camera
  camera: { zoom: 'fit' },

  // Tables
  pair_table,
  el_table,
  atoms,
  bonds,
  angles,
};

mkdirSync('scenes', { recursive: true });
writeFileSync('scenes/water_cluster.json', JSON.stringify(scene, null, 2));
console.log(`Written scenes/water_cluster.json — ${atoms.length} atoms, ${bonds.length} bonds, ${angles.length} angles`);
console.log('15 H₂O, z-spread ±50pm, no ignition');
