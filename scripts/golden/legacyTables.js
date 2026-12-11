/**
 * Kernel element / pair tables and the atom-bond builder for the LegacyScene
 * fixtures (split from gen_legacy_fixtures.js).
 * @module scripts/golden/legacyTables
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const KERNEL = join(ROOT, 'wasm-kernel');

const N_EL = 16;
const EL_STRIDE = 8;
const LEGACY_EL_STRIDE = 6;
const EL = { H: 0, O: 3 };
const MASS = { H: 1.0, O: 16.0 };

/** Parse a Rust/inc numeric array literal body into numbers. */
function parseNumbers(body) {
  return body
    .replace(/\/\/[^\n]*/g, '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
}

export function readTables() {
  const inc = readFileSync(join(KERNEL, 'src', 'pair_table.inc'), 'utf8');
  const pair_table = parseNumbers(inc.replace(/^\s*\[/, '').replace(/\]\s*$/, ''));
  const scenes = readFileSync(join(KERNEL, 'src', 'scenes.rs'), 'utf8');
  const m = scenes.match(/pub const EL_TABLE: \[f64; N_ELEMENTS \* EL_STRIDE\] = \[([\s\S]*?)\];/);
  if (!m) throw new Error('EL_TABLE not found in scenes.rs');
  // The fixtures are 16-element tables: the kernel's first 16 rows (the rows
  // appended by subatomic task 1.4 are filled from EL_TABLE at load).
  const full = parseNumbers(m[1]).slice(0, N_EL * EL_STRIDE);
  if (pair_table.length !== N_EL * N_EL * 7)
    throw new Error(`pair_table length ${pair_table.length}`);
  if (full.length !== N_EL * EL_STRIDE) throw new Error(`el_table length ${full.length}`);
  const el_table = full.filter((_, i) => i % EL_STRIDE < LEGACY_EL_STRIDE);
  return { pair_table, el_table };
}

/** Morse parameters (De, r0, alpha) for an element pair from the pair table. */
function morse(pair_table, a, b) {
  const base = (EL[a] * N_EL + EL[b]) * 7;
  return { de: pair_table[base], r0: pair_table[base + 1], alpha: pair_table[base + 2] };
}

export function builder(pair_table) {
  const atoms = [];
  const bonds = [];
  const angles = [];
  const atom = (sym, x, y, z, charge = 0) => {
    atoms.push({
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      mass: MASS[sym],
      charge,
      el_idx: EL[sym],
      symbol: sym,
    });
    return atoms.length - 1;
  };
  const bond = (i, j) => {
    const p = morse(pair_table, atoms[i].symbol, atoms[j].symbol);
    bonds.push({ i, j, de: p.de, r0: p.r0, alpha: p.alpha });
  };
  return { atoms, bonds, angles, atom, bond };
}
