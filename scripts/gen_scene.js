#!/usr/bin/env node
/**
 * gen_scene.js — serialize any experiment catalog entry to a CLI-compatible scene JSON.
 *
 * Usage:
 *   node scripts/gen_scene.js                    # regenerate all scenes
 *   node scripts/gen_scene.js water_cluster      # single experiment
 *   node scripts/gen_scene.js knallgas water_cluster
 *
 * Output: scenes/<id>.json
 *
 * The generated JSON is the single source of truth for both CLI and browser.
 * Browser loadClassicExperiment() reads the same file via fetch at rehydrate time (future).
 * For now, validate.js regenerates before running T4/T5 to ensure CLI parity.
 */

import { ELEMENTS, BOND_TABLE } from '../src/data/elements.js';
import { EXPERIMENT_CATALOG } from '../src/data/experimentCatalog.js';
import { packMixture } from '../src/data/smilesLayout.js';
import { writeFileSync, mkdirSync } from 'fs';

const EL_ORDER = ['H','C','N','O','F','Na','Mg','P','S','Cl','Ar','K','Ca','Fe','Br','I'];
const N = EL_ORDER.length;

// ── Shared tables (same for every scene) ─────────────────────────────────────

const el_table = [];
for (const sym of EL_ORDER) {
  const e = ELEMENTS[sym];
  el_table.push(e.epsilon, e.sigma, e.reaxV, e.reaxKover, e.reaxCsat, e.maxBonds);
}

// π BO parameters from LAMMPS ffield.reax (pbo3, pbo4, r_pi in pm from cov.r2).
// pbo3=1 in ffield means no π component for that pair.
const PI_PARAMS = {
  'O-O': [111.4, -0.2716, 7.8369],
  'C-C': [123.9, -0.2086, 8.6394],
  'C-O': [117.5, -0.2763, 7.0279],
  'C-N': [120.2, -0.3456, 7.0651],
  'N-N': [116.5, -0.1873, 10.5092],
  'N-O': [113.9, -0.3263, 7.0000],
};

const pair_table = new Array(N * N * 7).fill(0);
for (let a = 0; a < N; a++) {
  for (let b = 0; b < N; b++) {
    const base = (a * N + b) * 7;
    const symA = EL_ORDER[a], symB = EL_ORDER[b];
    const key = [symA, symB].sort().join('-');
    const bp = BOND_TABLE[key] ?? { De: 310, r0: 135, alpha: 1.8 };
    const noble = ELEMENTS[symA].maxBonds === 0 || ELEMENTS[symB].maxBonds === 0;
    const pi = PI_PARAMS[key] ?? [0, 0, 0];
    pair_table[base  ] = bp.De;
    pair_table[base+1] = bp.r0;
    pair_table[base+2] = bp.alpha;
    pair_table[base+3] = noble ? 1 : 0;
    pair_table[base+4] = pi[0]; // r_pi
    pair_table[base+5] = pi[1]; // p_bo3
    pair_table[base+6] = pi[2]; // p_bo4
  }
}

// ── UFF ktheta (matches syncAngles in wasmBridge.js exactly) ─────────────────

function uffKtheta(symA, symB, symC) {
  const elA = ELEMENTS[symA], elB = ELEMENTS[symB], elC = ELEMENTS[symC];
  if (!elB.uffTheta0) return 0;
  const bpBA = BOND_TABLE[[symA, symB].sort().join('-')] ?? { r0: 150 };
  const bpBC = BOND_TABLE[[symB, symC].sort().join('-')] ?? { r0: 150 };
  const r_BA = bpBA.r0 / 100; // pm → Å
  const r_BC = bpBC.r0 / 100;
  const theta0 = elB.uffTheta0 * Math.PI / 180;
  const cos0 = Math.cos(theta0);
  const sin2 = Math.max(0, 1 - cos0 * cos0);
  const r_AC = Math.sqrt(r_BA**2 + r_BC**2 - 2*r_BA*r_BC*cos0);
  const beta = 2779.0 / (r_BA * r_BC);
  return beta * (elA.uffZStar * elC.uffZStar / r_AC**5) * (3*r_BA*r_BC*sin2 - r_AC**2*cos0);
}

// ── Catalog → scene JSON ──────────────────────────────────────────────────────

function serializeExperiment(spec) {
  const { domain, physics, ignition } = spec;

  // Domain center — catalog positions are relative to center
  const cx = domain.width_pm  * 0.5;
  const cy = domain.height_pm * 0.5;

  // Atoms/bonds/angles: from mixture spec if present, else from catalog
  let atoms, bonds, angles;
  if (spec.mixture) {
    const packed = packMixture({
      ...spec.mixture,
      width_pm:  domain.width_pm,
      height_pm: domain.height_pm,
      depth_pm:  domain.depth_pm,
      pad_pm:    domain.pad_pm,
      seed:      spec.mixture.seed ?? 42,
      atomMinSep: spec.mixture.atomMinSep ?? 220,
    });
    // Translate from center-relative to absolute pm (packMixture uses center-relative)
    atoms  = packed.atoms.map((a) => ({
      x: cx + a.x, y: cy + a.y, z: a.z ?? 0,
      vx: 0, vy: 0, vz: 0,
      mass:   a.mass ?? ELEMENTS[a.sym]?.defaultMass ?? 1,
      charge: a.charge ?? 0,
      el_idx: EL_ORDER.indexOf(a.sym),
      symbol: a.sym,
    }));
    bonds  = packed.bonds.map((bd) => {
      const symA = packed.atoms[bd.i].sym, symB = packed.atoms[bd.j].sym;
      const key  = [symA, symB].sort().join('-');
      const bp   = bd.params ?? BOND_TABLE[key] ?? { De: 310, r0: 135, alpha: 1.8 };
      return { i: bd.i, j: bd.j, de: bp.De, r0: bp.r0, alpha: bp.alpha };
    });
    angles = packed.angles.map((ang) => {
      const symB = packed.atoms[ang.center].sym;
      const symA = packed.atoms[ang.j].sym;
      const symC = packed.atoms[ang.k].sym;
      const elB  = ELEMENTS[symB];
      const theta0 = elB.uffTheta0 * Math.PI / 180;
      const cos0   = Math.cos(theta0);
      const sin2   = Math.max(0, 1 - cos0 * cos0);
      const ktheta = uffKtheta(symA, symB, symC);
      const bpBA   = BOND_TABLE[[symA, symB].sort().join('-')] ?? { r0: 150 };
      const bpBC   = BOND_TABLE[[symB, symC].sort().join('-')] ?? { r0: 150 };
      return { center: ang.center, j: ang.j, k: ang.k, cos0, sin2, ktheta,
               r0_ba: bpBA.r0, r0_bc: bpBC.r0 };
    });
  } else {
    // Hand-authored atoms array
    atoms = spec.atoms.map((a) => {
      const el = ELEMENTS[a.sym];
      return {
        x: cx + a.x, y: cy + a.y, z: a.z ?? 0,
        vx: 0, vy: 0, vz: 0,
        mass:   a.mass ?? el.defaultMass,
        charge: a.charge ?? 0,
        el_idx: EL_ORDER.indexOf(a.sym),
        symbol: a.sym,
      };
    });
    bonds = spec.bonds.map((bd) => {
      const symA = spec.atoms[bd.i].sym, symB = spec.atoms[bd.j].sym;
      const key  = [symA, symB].sort().join('-');
      const bp   = bd.params ?? BOND_TABLE[key] ?? { De: 310, r0: 135, alpha: 1.8 };
      return { i: bd.i, j: bd.j, de: bp.De, r0: bp.r0, alpha: bp.alpha };
    });
    angles = (spec.angles ?? []).map((ang) => {
      const symB   = spec.atoms[ang.center].sym;
      const symA   = spec.atoms[ang.j].sym;
      const symC   = spec.atoms[ang.k].sym;
      const elB    = ELEMENTS[symB];
      const theta0 = elB.uffTheta0 * Math.PI / 180;
      const cos0   = Math.cos(theta0);
      const sin2   = Math.max(0, 1 - cos0 * cos0);
      const ktheta = uffKtheta(symA, symB, symC);
      const bpBA   = BOND_TABLE[[symA, symB].sort().join('-')] ?? { r0: 150 };
      const bpBC   = BOND_TABLE[[symB, symC].sort().join('-')] ?? { r0: 150 };
      return { center: ang.center, j: ang.j, k: ang.k, cos0, sin2, ktheta,
               r0_ba: bpBA.r0, r0_bc: bpBC.r0 };
    });
  }

  return {
    id:   spec.id,
    name: spec.name,

    bath_temp:   physics.bath_temp,
    morse_scale: physics.morse_scale ?? 1.0,
    gamma:       physics.gamma,

    width_pm:  domain.width_pm,
    height_pm: domain.height_pm,
    depth_pm:  domain.depth_pm,
    pad_pm:    domain.pad_pm,

    k_iso: spec.k_iso ?? 0.0,

    ignition: {
      type:      ignition.type,
      frame:     ignition.frame     ?? null,
      temp_K:    ignition.temp_K    ?? null,
      mode:      ignition.mode      ?? null,
      el_a:      ignition.el_a      ?? null,
      el_b:      ignition.el_b      ?? null,
      energy_kj: ignition.energy_kj ?? null,
    },
    // Legacy field read by CLI --spark flag
    ignition_frame: ignition.frame ?? null,

    expected_products: spec.expected_products ?? [],

    pair_table,
    el_table,
    atoms,
    bonds,
    angles,
  };
}

// ── Main ──────────────────────────────────────────────────────────────────────

mkdirSync('scenes', { recursive: true });

const ids = process.argv.slice(2);
const toGen = ids.length
  ? EXPERIMENT_CATALOG.filter((e) => ids.includes(e.id))
  : EXPERIMENT_CATALOG;

if (!toGen.length) {
  console.error('No matching experiments found. Available:', EXPERIMENT_CATALOG.map((e) => e.id).join(', '));
  process.exit(1);
}

for (const spec of toGen) {
  const scene = serializeExperiment(spec);
  const path = `scenes/${spec.id}.json`;
  writeFileSync(path, JSON.stringify(scene, null, 2));
  console.log(`✓ ${path}  (${scene.atoms.length} atoms, ${scene.bonds.length} bonds, ${scene.angles.length} angles, ignition=${scene.ignition.type}${scene.ignition.frame ? '@'+scene.ignition.frame : ''})`);
}
