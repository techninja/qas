#!/usr/bin/env node
/**
 * Diagnostic summary of a knallgas Matrix_Sweep (task 24.2).
 *
 *   node scripts/diag/summarize.js .check/sweeps/diag-water-<ts>.jsonl
 *
 * Groups rows by every axis except `seed` and prints, per group, the mean
 * over seeds of H2O, H2, HO (OH radical), H (free atoms), O (free atoms),
 * O-chains (O3+, any formula with only O and ≥ 3 atoms) and the final
 * KE ratio, plus min/max H2O. Diagnostic only; reads the JSONL rows.
 */
import { readFileSync } from 'node:fs';

const path = process.argv[2];
if (!path) {
  console.error('usage: summarize.js <sweep.jsonl>');
  process.exit(1);
}
const rows = readFileSync(path, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l));
/** @param {Record<string, number>} p @param {string} f */
const n = (p, f) => p[f] ?? 0;
/** @param {Record<string, number>} p */
const oChains = (p) =>
  Object.entries(p)
    .filter(([f]) => /^O\d+$/.test(f) && Number(f.slice(1)) >= 3)
    .reduce((s, [, c]) => s + c, 0);
/** @type {Map<string, any[]>} */
const groups = new Map();
for (const r of rows) {
  const key = [
    r.block,
    r.preset,
    `g=${r.gamma}`,
    `bath=${r.bath}`,
    `spark=${r.spark ?? 'off'}`,
    `ph=${r.photon ?? '-'}`,
    `fr=${r.frames}`,
  ].join(' ');
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}
const mean = (/** @type {number[]} */ a) => a.reduce((s, x) => s + x, 0) / a.length;
console.log(
  [
    'group',
    'n',
    'H2O',
    'H2O_min',
    'H2O_max',
    'H2',
    'HO',
    'H',
    'O',
    'O2',
    'Ochain',
    'ke_ratio',
    'H-O_formed',
    'H-O_broken',
    'H-H_formed',
  ].join('\t'),
);
for (const [key, rs] of groups) {
  const h2o = rs.map((r) => n(r.products, 'H2O'));
  const f = (/** @type {string} */ k) => mean(rs.map((r) => n(r.products, k))).toFixed(1);
  console.log(
    [
      key,
      rs.length,
      mean(h2o).toFixed(2),
      Math.min(...h2o),
      Math.max(...h2o),
      f('H2'),
      f('HO'),
      f('H'),
      f('O'),
      f('O2'),
      mean(rs.map((r) => oChains(r.products))).toFixed(1),
      mean(rs.map((r) => r.ke_ratio_final ?? 0)).toFixed(2),
      mean(rs.map((r) => n(r.formed, 'H-O'))).toFixed(0),
      mean(rs.map((r) => n(r.broken, 'H-O'))).toFixed(0),
      mean(rs.map((r) => n(r.formed, 'H-H'))).toFixed(0),
    ].join('\t'),
  );
}
const other = new Map();
for (const r of rows)
  for (const [k, v] of Object.entries(r.products)) other.set(k, (other.get(k) ?? 0) + v);
console.log(
  '\nall products over all rows:',
  Object.fromEntries([...other].sort((a, b) => b[1] - a[1])),
);
console.log(
  'rows with H2O > 0:',
  rows.filter((r) => n(r.products, 'H2O') > 0).length,
  'of',
  rows.length,
);
