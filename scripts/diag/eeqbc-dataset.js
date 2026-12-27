#!/usr/bin/env node
/**
 * EEQBC parameter import (realism-expansion task 5.34.1).
 *
 * Reads the EEQBC parameter sources (grimme-lab/multicharge and
 * grimme-lab/mctc-lib, Apache-2.0) from a directory of downloaded Fortran
 * files and
 *   --emit-entries   appends the `eeqbc.*` Reference_Dataset entries to
 *                    reference/realism.v1.json (refuses when they exist);
 *   --check          compares the existing `eeqbc.*` entries with the sources;
 *   --rust           prints the kernel tables of wasm-kernel/src/physics/eeqbc.rs
 *                    (values copied verbatim from the Fortran literals);
 *   --tails          prints the bond-capacitance tail at R_CUT for every
 *                    Element_Table pair (module docs of eeqbc.rs).
 *
 * Usage: node scripts/diag/eeqbc-dataset.js <refdir> [--emit-entries|--check|--rust|--tails]
 * `<refdir>` holds eeqbc2025.f90, param.f90 (multicharge 4bb6c96) and
 * vdwrad.f90, paulingen.f90 (mctc-lib 71a21af).
 * @module scripts/diag/eeqbc-dataset
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entries } from './eeqbcDatasetEntries.js';
import { load } from './eeqbcDatasetSource.js';
import { rust, tailMatrix, tails } from './eeqbcDatasetReports.js';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DATASET = join(ROOT, 'reference/realism.v1.json');
function emit(list) {
  const text = readFileSync(DATASET, 'utf8');
  if (text.includes('"id": "eeqbc.')) throw new Error('eeqbc entries already present; use --check');
  const end = text.lastIndexOf('\n  ]\n}');
  if (end < 0) throw new Error('entries array end not found');
  const block = list.map((e) => JSON.stringify(e, null, 2).replace(/^/gm, '    ')).join(',\n');
  writeFileSync(DATASET, `${text.slice(0, end)},\n${block}${text.slice(end)}`);
  console.log(`appended ${list.length} entries`);
}

function check(list) {
  const doc = JSON.parse(readFileSync(DATASET, 'utf8'));
  const have = new Map(doc.entries.filter((e) => e.id.startsWith('eeqbc.')).map((e) => [e.id, e]));
  let bad = 0;
  for (const e of list) {
    const h = have.get(e.id);
    if (!h || h.value !== e.value) {
      bad++;
      console.log('MISMATCH', e.id, h?.value, e.value);
    }
    have.delete(e.id);
  }
  for (const id of have.keys()) {
    bad++;
    console.log('EXTRA', id);
  }
  console.log(bad ? `${bad} mismatches` : `ok: ${list.length} entries match the sources`);
  if (bad) process.exitCode = 1;
}

const [dir, mode = '--check'] = process.argv.slice(2);
if (!dir) {
  console.error('usage: eeqbc-dataset.js <refdir> [--emit-entries|--check|--rust|--tails]');
  process.exit(2);
}
const data = load(dir);
if (mode === '--emit-entries') emit(entries(data));
else if (mode === '--check') check(entries(data));
else if (mode === '--rust') rust(data);
else if (mode === '--tails') tails(data);
else if (mode === '--tail-matrix') tailMatrix(data);
else {
  console.error(`unknown mode ${mode}`);
  process.exit(2);
}
