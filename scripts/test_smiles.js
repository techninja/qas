#!/usr/bin/env node
/**
 * scripts/test_smiles.js — smoke test for smiles.js + smilesLayout.js
 * Usage: node scripts/test_smiles.js
 */

import { parseSmiles, expandHydrogens } from '../src/data/smiles.js';
import { fromSmiles, splitSmiles } from '../src/data/smilesLayout.js';

let pass = 0,
  fail = 0;
const check = (label, got, expected) => {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  console.log(`${ok ? '✓' : '✗'} ${label}`);
  if (!ok)
    console.log(`  got:      ${JSON.stringify(got)}\n  expected: ${JSON.stringify(expected)}`);
  ok ? pass++ : fail++;
};

// ── Parser ────────────────────────────────────────────────────────────────────

const g_water = parseSmiles('O');
check('water atom count', g_water.atoms.length, 1);
check('water O hCount', g_water.atoms[0].hCount, 2);

const g_water_exp = expandHydrogens(parseSmiles('O'));
check('H2O expanded atoms', g_water_exp.atoms.length, 3);
check('H2O expanded bonds', g_water_exp.bonds.length, 2);
check('H2O O sym', g_water_exp.atoms[0].sym, 'O');
check('H2O H sym', g_water_exp.atoms[1].sym, 'H');

const g_o2 = parseSmiles('O=O');
check('O2 atoms', g_o2.atoms.length, 2);
check('O2 bond order', g_o2.bonds[0].order, 2);
check('O2 O hCount', g_o2.atoms[0].hCount, 0);

const g_h2 = expandHydrogens(parseSmiles('[H][H]'));
check('H2 atoms', g_h2.atoms.length, 2);
check('H2 bond', g_h2.bonds.length, 1);

const g_ch4 = expandHydrogens(parseSmiles('C'));
check('CH4 atoms', g_ch4.atoms.length, 5);
check('CH4 bonds', g_ch4.bonds.length, 4);

const g_nacl = parseSmiles('[Na+].[Cl-]');
check('NaCl atoms', g_nacl.atoms.length, 2);
check('NaCl bonds', g_nacl.bonds.length, 0);
check('Na charge', g_nacl.atoms[0].charge, 1);
check('Cl charge', g_nacl.atoms[1].charge, -1);

const g_d2 = parseSmiles('[2H][2H]');
check('D2 isotope', g_d2.atoms[0].isotope, 2);

const frags = splitSmiles('O=O.[H][H].[H][H]');
check('splitSmiles count', frags.length, 3);
check('splitSmiles[0]', frags[0], 'O=O');
check('splitSmiles[1]', frags[1], '[H][H]');

// ── Layout ────────────────────────────────────────────────────────────────────

const mol_water = fromSmiles('O');
check('water layout atoms', mol_water.atoms.length, 3);
check('water layout bonds', mol_water.bonds.length, 2);
check('water layout angles', mol_water.angles.length, 1);
check('water angle center', mol_water.angles[0].center, 0);
const dx = mol_water.atoms[1].x - mol_water.atoms[0].x;
const dy = mol_water.atoms[1].y - mol_water.atoms[0].y;
const r_oh = Math.hypot(dx, dy);
const oh_ok = r_oh > 80 && r_oh < 110;
console.log(`${oh_ok ? '✓' : '✗'} water O-H bond length ${r_oh.toFixed(1)}pm (expect ~96)`);
oh_ok ? pass++ : fail++;

const mol_knall = fromSmiles('O=O.[H][H].[H][H]');
check('knallgas atoms', mol_knall.atoms.length, 6);
check('knallgas bonds', mol_knall.bonds.length, 3);

const mol_ch4 = fromSmiles('C');
check('CH4 angles', mol_ch4.angles.length, 6);

// Water partial charges
check('water O charge', mol_water.atoms[0].charge, -0.66);
check('water H charge', mol_water.atoms[1].charge, 0.33);

// Knallgas O=O has double bond params
const oo_bond = mol_knall.bonds[0];
check('O=O has params', !!oo_bond.params, true);
check('O=O De', oo_bond.params?.De, 498);

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail > 0 ? 1 : 0);
