#!/usr/bin/env node
// Generates scenes/water_sphere.json from the catalog entry.
// Run: node scripts/gen_scene_water_sphere.js

import { ELEMENTS, BOND_TABLE } from '../src/data/elements.js';
import { getExperiment } from '../src/data/experimentCatalog.js';
import { writeFileSync, mkdirSync } from 'fs';

const EL_ORDER = [
  'H',
  'C',
  'N',
  'O',
  'F',
  'Na',
  'Mg',
  'P',
  'S',
  'Cl',
  'Ar',
  'K',
  'Ca',
  'Fe',
  'Br',
  'I',
];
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

const R_GAS = 0.0083144626;

function mbVel(mass, T) {
  const u = Math.random() || 1e-10,
    v = Math.random();
  const n = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return n * Math.sqrt((R_GAS * T) / mass);
}

const spec = getExperiment('water_sphere');
const HO = BOND_TABLE['H-O'];
const theta0 = (104.51 * Math.PI) / 180;
const cos0 = Math.cos(theta0),
  sin2 = Math.sin(theta0) ** 2;
const ktheta = 386.0;

// Convert catalog atoms (pm relative to domain center) to absolute pm
// Domain center = (width_pm/2, height_pm/2)
const W = spec.domain.width_pm,
  H = spec.domain.height_pm;
const cx = W * 0.5,
  cy = H * 0.5;

const atoms = spec.atoms.map((a) => {
  const elIdx = EL_ORDER.indexOf(a.sym);
  const el = ELEMENTS[a.sym];
  const mass = a.mass ?? el.defaultMass;
  const T = spec.physics.bath_temp;
  return {
    x: cx + a.x,
    y: cy + a.y,
    z: a.z ?? 0,
    vx: mbVel(mass, T),
    vy: mbVel(mass, T),
    vz: mbVel(mass, T),
    mass,
    charge: a.charge ?? 0,
    el_idx: elIdx,
    symbol: a.sym,
  };
});

// bonds from catalog: { i, j } — use H-O params
const bonds = spec.bonds.map((b) => ({
  i: b.i,
  j: b.j,
  de: HO.De,
  r0: HO.r0,
  alpha: HO.alpha,
}));

// angles: every O is center of two H bonds — derive from bond topology
const angles = [];
for (let i = 0; i < atoms.length; i++) {
  if (atoms[i].symbol !== 'O') continue;
  const hBonds = bonds.filter((b) => b.i === i || b.j === i);
  if (hBonds.length < 2) continue;
  const j = hBonds[0].i === i ? hBonds[0].j : hBonds[0].i;
  const k = hBonds[1].i === i ? hBonds[1].j : hBonds[1].i;
  angles.push({ center: i, j, k, cos0, sin2, ktheta });
}

const scene = {
  id: 'water_sphere',
  name: spec.name,
  equation: spec.equation,
  dH: 0,
  tags: spec.tags,
  bath_temp: spec.physics.bath_temp,
  morse_scale: spec.physics.morse_scale,
  gamma: spec.physics.gamma,
  width_pm: W,
  height_pm: H,
  depth_pm: spec.domain.depth_pm,
  pad_pm: spec.domain.pad_pm,
  trap: spec.trap,
  ignition: spec.ignition,
  expected_products: spec.expected_products,
  camera: spec.camera,
  pair_table,
  el_table,
  atoms,
  bonds,
  angles,
};

mkdirSync('scenes', { recursive: true });
writeFileSync('scenes/water_sphere.json', JSON.stringify(scene, null, 2));
console.log(
  `Written scenes/water_sphere.json — ${atoms.length} atoms, ${bonds.length} bonds, ${angles.length} angles`,
);
console.log(
  `bath_temp=${scene.bath_temp}K  gamma=${scene.gamma}  trap k_xy=${scene.trap.k_xy} k_z=${scene.trap.k_z}`,
);
console.log(`domain: ${W}×${H}×${scene.depth_pm}pm`);
