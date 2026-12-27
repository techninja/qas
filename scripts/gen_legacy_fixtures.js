#!/usr/bin/env node
/**
 * gen_legacy_fixtures.js — writes the LegacyScene fixture files used by the
 * golden capture for the Legacy_Sweeps (Req 22.25):
 *
 *   wasm-kernel/tests/fixtures/legacy_knallgas.json   8 H₂ + 4 O₂ in four clusters
 *   wasm-kernel/tests/fixtures/legacy_water.json      8 H₂O, bonded, with angles
 *
 * The element and pair tables are read from the kernel sources
 * (`EL_TABLE` in scenes.rs, `pair_table.inc`) so the fixtures load exactly the
 * catalog parameters (7 per pair). The fixtures keep the pre-G1 element
 * stride of 6 (the UFF columns 6–7 of `EL_TABLE` are dropped); the CLI loader
 * widens a stride-6 table and fills the UFF columns from `EL_TABLE`.
 * `gen_scene_knallgas.js` writes a stride-4 pair table and so is not used here.
 *
 * The fixtures are committed; rerun only to regenerate them deliberately.
 * Run: node scripts/gen_legacy_fixtures.js
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { KERNEL, readTables, builder } from './golden/legacyTables.js';

const OUT_DIR = join(KERNEL, 'tests', 'fixtures');

/** Knallgas: four (O₂ + 2 H₂) clusters in a 2×2 grid (layout of gen_scene_knallgas.js). */
function knallgas(tables) {
  const b = builder(tables.pair_table);
  const W = 2000;
  const H = 1200;
  const OO_HALF = 60;
  const H2_DIST = 240;
  const H2_LEN = 74;
  const COL = 2 * (OO_HALF + H2_DIST + H2_LEN) + 300;
  const ROW = 400;
  const cx = W / 2;
  const cy = H / 2;
  const centers = [
    [cx - COL / 2, cy - ROW / 2],
    [cx + COL / 2, cy - ROW / 2],
    [cx - COL / 2, cy + ROW / 2],
    [cx + COL / 2, cy + ROW / 2],
  ];
  const zOffsets = [-60, 60, 40, -40];
  centers.forEach(([ox, oy], ci) => {
    const oz = zOffsets[ci];
    b.bond(b.atom('O', ox - OO_HALF, oy, oz), b.atom('O', ox + OO_HALF, oy, oz));
    b.bond(
      b.atom('H', ox - OO_HALF - H2_DIST, oy, oz + 20),
      b.atom('H', ox - OO_HALF - H2_DIST - H2_LEN, oy, oz + 20),
    );
    b.bond(
      b.atom('H', ox + OO_HALF + H2_DIST, oy, oz - 20),
      b.atom('H', ox + OO_HALF + H2_DIST + H2_LEN, oy, oz - 20),
    );
  });
  return {
    bath_temp: 298.0,
    morse_scale: 1.0,
    gamma: 0.005,
    width_pm: W,
    height_pm: H,
    depth_pm: 600.0,
    pad_pm: 75.0,
    k_iso: 0.0,
    // Same ignition as the catalog `knallgas` scene.
    ignition: { type: 'spark', frame: 10, mode: 'photon', el_a: 'O', el_b: 'O', energy_kj: 600.0 },
    pair_table: tables.pair_table,
    el_table: tables.el_table,
    atoms: b.atoms,
    bonds: b.bonds,
    angles: b.angles,
  };
}

/** Water: 8 bonded H₂O in a 4×2 grid, HOH geometry and angle terms from the catalog. */
function water(tables) {
  const b = builder(tables.pair_table);
  const W = 2000;
  const H = 1200;
  const SPACING = 300;
  // HOH geometry used by the catalog explicit scenes (r0 = 96 pm, 104.5°).
  const HX = 75.906;
  const HY = 58.773;
  const ANGLE = { cos0: -0.250549, sin2: 0.937225, ktheta: 600.499, r0_ba: 96.0, r0_bc: 96.0 };
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const x = W / 2 + (col - 1.5) * SPACING;
      const y = H / 2 + (row - 0.5) * SPACING;
      const z = ((row * 4 + col) % 2 === 0 ? 1 : -1) * 30;
      const o = b.atom('O', x, y, z, -0.66);
      const h1 = b.atom('H', x + HX, y + HY, z + 10, 0.33);
      const h2 = b.atom('H', x - HX, y + HY, z - 10, 0.33);
      b.bond(o, h1);
      b.bond(o, h2);
      b.angles.push({ center: o, j: h1, k: h2, ...ANGLE });
    }
  }
  return {
    bath_temp: 298.0,
    morse_scale: 1.0,
    gamma: 0.3,
    width_pm: W,
    height_pm: H,
    depth_pm: 400.0,
    pad_pm: 75.0,
    k_iso: 0.0,
    pair_table: tables.pair_table,
    el_table: tables.el_table,
    atoms: b.atoms,
    bonds: b.bonds,
    angles: b.angles,
  };
}

const tables = readTables();
mkdirSync(OUT_DIR, { recursive: true });
for (const [name, scene] of [
  ['legacy_knallgas.json', knallgas(tables)],
  ['legacy_water.json', water(tables)],
]) {
  writeFileSync(join(OUT_DIR, name), `${JSON.stringify(scene, null, 2)}\n`);
  console.log(
    `wrote tests/fixtures/${name}: ${scene.atoms.length} atoms, ${scene.bonds.length} bonds`,
  );
}
