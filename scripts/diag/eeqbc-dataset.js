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
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DATASET = join(ROOT, 'reference/realism.v1.json');
const SYMS = ['H', 'C', 'N', 'O', 'F', 'Na', 'Mg', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca', 'Fe', 'Br', 'I'];
const Z = [1, 6, 7, 8, 9, 11, 12, 15, 16, 17, 18, 19, 20, 26, 35, 53];
const PARAMS = ['chi', 'eta', 'rad', 'kcnchi', 'kqchi', 'kqeta', 'cap', 'cov_radii', 'avg_cn'];
const MC_COMMIT = '4bb6c9637508bd1d21a28f72fa514fcf4e968fa0';
const MCTC_COMMIT = '71a21af5de3bf3e08d1e70bc91848fd539f90173';
const PAPER = 'Froitzheim, Müller, Hansen & Grimme, J. Chem. Phys. 162, 214109 (2025)';
const DOI = '10.1063/5.0268978';
const MC_URL = (p) => `https://github.com/grimme-lab/multicharge/blob/${MC_COMMIT}/${p}`;
const MCTC_URL = (p) => `https://github.com/grimme-lab/mctc-lib/blob/${MCTC_COMMIT}/${p}`;
/** Meaning and atomic unit of each element parameter. */
const PARAM_DOC = {
  chi: ['electronegativity χ (x = −χ + k_CN·CN + k_q·q_loc)', 'Eh/e'],
  eta: ['chemical hardness η (effective hardness η + k_qη·q_loc + √(2/π)/R)', 'Eh/e²'],
  rad: ['Gaussian charge width (R = rad·(1 − kcnrad·CN/avg_cn^0.75))', 'bohr'],
  kcnchi: ['CN scaling of the electronegativity', 'Eh/e'],
  kqchi: ['local-charge scaling of the electronegativity', 'Eh/e²'],
  kqeta: ['local-charge scaling of the hardness', 'Eh/e³'],
  cap: ['bond capacitance', 'e²/Eh'],
  cov_radii: ['covalent radius for the CN (the source multiplies the tabulated value by 0.5; the entry is the tabulated value)', 'bohr'],
  avg_cn: ['average coordination number over the fit set', 'dimensionless'],
};

/** Literals of a Fortran `name(max_elem) = [ ... ]` array (as written). */
function fortranArray(text, name) {
  const at = text.indexOf(`${name}(`);
  if (at < 0) throw new Error(`array ${name} not found`);
  const open = text.indexOf('[', at);
  const close = text.indexOf(']', open);
  const body = text.slice(open + 1, close).replace(/!.*$/gm, '');
  return [...body.matchAll(/(-?\d+\.\d+)_wp/g)].map((m) => m[1]);
}

function load(dir) {
  const eeqbc = readFileSync(join(dir, 'eeqbc2025.f90'), 'utf8');
  const param = readFileSync(join(dir, 'param.f90'), 'utf8');
  const vdw = readFileSync(join(dir, 'vdwrad.f90'), 'utf8');
  const pauling = readFileSync(join(dir, 'paulingen.f90'), 'utf8');
  const el = {};
  for (const p of PARAMS) {
    const a = fortranArray(eeqbc, `eeqbc_${p}`);
    if (a.length !== 103) throw new Error(`eeqbc_${p}: ${a.length} values`);
    el[p] = Z.map((z) => a[z - 1]);
  }
  if (!/eeqbc_cov_radii\(max_elem\) = 0\.5_wp\*\[/.test(eeqbc)) throw new Error('cov_radii factor 0.5 not found');
  const vdwAll = fortranArray(vdw, 'vdwrad');
  if (vdwAll.length !== 103 * 104 / 2) throw new Error(`vdwrad: ${vdwAll.length} values`);
  if (!/vdwrad\(max_elem\*\(1\+max_elem\)\/2\) = aatoau \* \[/.test(vdw)) throw new Error('vdwrad aatoau factor not found');
  // Packed lower triangle: (z1 ≥ z2) at z2 + z1(z1 − 1)/2 (1-based).
  const rvdw = (z1, z2) => { const [a, b] = z1 >= z2 ? [z1, z2] : [z2, z1]; return vdwAll[b + a * (a - 1) / 2 - 1]; };
  const pairs = [];
  for (let a = 0; a < 16; a++) for (let b = a; b < 16; b++) pairs.push([a, b, rvdw(Z[a], Z[b])]);
  const pAll = fortranArray(pauling, 'pauling_en');
  if (pAll.length !== 118) throw new Error(`pauling_en: ${pAll.length} values`);
  const en = Z.map((z) => pAll[z - 1]);
  const p25 = param.slice(param.indexOf('subroutine new_eeqbc2025_model'));
  const g = (n) => { const m = p25.match(new RegExp(`${n} = (\\d+\\.\\d+)_wp`)); if (!m) throw new Error(n); return m[1]; };
  const constants = { kcnrad: g('kcnrad'), kbc: g('kbc'), cutoff: g('cutoff'), cn_exp: g('cn_exp'), norm_exp: g('norm_exp') };
  if (!/en = en \/ 3\.98_wp/.test(param)) throw new Error('EN normalization 3.98 not found');
  if (!/\* autoaa/.test(param)) throw new Error('rvdw autoaa factor not found');
  if (/cn_max/.test(param.slice(param.indexOf('subroutine new_eeqbc2025_model')))) throw new Error('eeqbc2025 passes cn_max');
  return { el, pairs, en, constants };
}

const src = (file, url) => ({ citation: `${PAPER}; reference implementation grimme-lab/multicharge (Apache-2.0) ${file}`, url, });
function entries({ el, pairs, en, constants }) {
  const out = [];
  for (const p of PARAMS) {
    SYMS.forEach((s, k) => out.push({
      id: `eeqbc.${p}.${s}`, quantity: 'charge_model_parameter', species: s, basis: 'analytic',
      value: Number(el[p][k]), unit: 'a.u.', uncertainty: 0, kind: 'p_EEQBC',
      derivation: `EEQBC ${PARAM_DOC[p][0]}, atomic units (${PARAM_DOC[p][1]}), copied from eeqbc_${p} (Z = ${Z[k]}); converted at load with 1 bohr = 52.9177210903 pm and 1 Eh = 27.211386245988 eV`,
      source: src('src/multicharge/param/eeqbc2025.f90', MC_URL('src/multicharge/param/eeqbc2025.f90')),
      note: 'Fitted parameter; the source states no uncertainty (0 = exact transcription of the published table). The full Z = 1-103 table is in the source.',
      affects: ['eeqbc'],
    }));
  }
  SYMS.forEach((s, k) => out.push({
    id: `eeqbc.en.${s}`, quantity: 'electronegativity', species: s, basis: 'analytic',
    value: Number(en[k]), unit: '1', uncertainty: 0, kind: 'chi_Pauling',
    derivation: 'Pauling electronegativity (Z < 90 as tabulated); EEQBC divides by 3.98 (fluorine) for the electronegativity-weighted CN of the local charge (new_eeqbc2025_model in multicharge param.f90)',
    source: { citation: 'grimme-lab/mctc-lib (Apache-2.0) src/mctc/data/paulingen.f90, used by EEQBC (multicharge param.f90)', url: MCTC_URL('src/mctc/data/paulingen.f90') },
    note: 'Transcribed table value, no uncertainty stated.',
    affects: ['eeqbc'],
  }));
  for (const [a, b, v] of pairs) out.push({
    id: `eeqbc.rvdw.${SYMS[a]}-${SYMS[b]}`, quantity: 'vdw_radius', species: `${SYMS[a]}-${SYMS[b]}`, basis: 'analytic',
    value: Number(v), unit: 'Å', uncertainty: 0, kind: 'R_vdw_pair',
    derivation: 'D3 pairwise van der Waals radius (Å). mctc-lib stores aatoau·value and EEQBC multiplies by autoaa (multicharge param.f90), so the Å value is used numerically as a length in bohr in the bond capacitance erf(−kbc(r − rvdw)/rvdw); the port reproduces this (rvdw_pm = value · 52.9177210903)',
    source: { citation: 'grimme-lab/mctc-lib (Apache-2.0) src/mctc/data/vdwrad.f90, used by EEQBC (multicharge param.f90)', url: MCTC_URL('src/mctc/data/vdwrad.f90') },
    note: 'Transcribed table value, no uncertainty stated.',
    affects: ['eeqbc'],
  });
  const c = (id, value, unit, what) => out.push({
    id: `eeqbc.const.${id}`, quantity: 'charge_model_parameter', species: 'EEQBC', basis: 'analytic',
    value, unit, uncertainty: 0, kind: 'p_EEQBC', derivation: what,
    source: src('src/multicharge/param.f90 (new_eeqbc2025_model)', MC_URL('src/multicharge/param.f90')),
    note: 'Global model constant of the eeqbc2025 parameter set.', affects: ['eeqbc'],
  });
  c('kcnrad', Number(constants.kcnrad), '1', 'CN scaling of the charge width, R = rad·(1 − kcnrad·CN/avg_cn^norm_exp)');
  c('kbc', Number(constants.kbc), '1', 'erf steepness of the bond capacitance c_ij = sqrt(cap_i cap_j)·½[1 + erf(−kbc(r − rvdw)/rvdw)] (the model default 0.65 is overridden by 0.60)');
  c('cutoff', Number(constants.cutoff), 'a.u.', 'CN and local-charge cutoff, 25 bohr = 1322.9 pm; the port truncates both at R_CUT = 800 pm with a 50 pm C² taper');
  c('cn_exp', Number(constants.cn_exp), '1', 'steepness kcn of the erf CN counting function ½[1 + erf(−kcn(r − rc)/rc^norm_exp)], rc = rcov_i + rcov_j in bohr');
  c('norm_exp', Number(constants.norm_exp), '1', 'exponent of the CN distance normalization rc^norm_exp and of the width normalization avg_cn^norm_exp (bohr-based)');
  c('en_norm', 3.98, '1', 'Pauling electronegativity divisor (fluorine) of the local-charge CN');
  out.push({
    id: 'eeqbc.const.bohr', quantity: 'unit_conversion', species: 'bohr', basis: 'analytic', value: 52.9177210903, unit: 'pm',
    uncertainty: 8e-9, kind: 'codata', derivation: 'Bohr radius a0 (CODATA 2018), converts the EEQBC atomic-unit lengths to pm at load',
    source: { citation: 'CODATA 2018 recommended values (Tiesinga et al., Rev. Mod. Phys. 93, 025010 (2021)), Bohr radius', url: 'https://physics.nist.gov/cgi-bin/cuu/Value?bohrrada0' },
    affects: ['eeqbc'],
  });
  out.push({
    id: 'eeqbc.const.hartree', quantity: 'unit_conversion', species: 'Eh', basis: 'analytic', value: 27.211386245988, unit: 'eV',
    uncertainty: 5.3e-11, kind: 'codata', derivation: 'Hartree energy Eh (CODATA 2018), converts EEQBC energies (Eh) to eV and kJ/mol at load',
    source: { citation: 'CODATA 2018 recommended values (Tiesinga et al., Rev. Mod. Phys. 93, 025010 (2021)), Hartree energy in eV', url: 'https://physics.nist.gov/cgi-bin/cuu/Value?hrev' },
    affects: ['eeqbc'],
  });
  return out;
}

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
    if (!h || h.value !== e.value) { bad++; console.log('MISMATCH', e.id, h?.value, e.value); }
    have.delete(e.id);
  }
  for (const id of have.keys()) { bad++; console.log('EXTRA', id); }
  console.log(bad ? `${bad} mismatches` : `ok: ${list.length} entries match the sources`);
  if (bad) process.exitCode = 1;
}

function rust({ el, pairs, en }) {
  const lines = [];
  for (const p of PARAMS) lines.push(`    ${p}: [${el[p].join(', ')}],`);
  console.log(`// per element, EL_SYMS order\n${lines.join('\n')}`);
  console.log(`EN: [${en.map((x) => (x.includes('.') ? x : `${x}.0`)).join(', ')}]`);
  const m = Array.from({ length: 16 }, () => Array(16).fill('0.0'));
  for (const [a, b, v] of pairs) { m[a][b] = v; m[b][a] = v; }
  console.log('RVDW_A:');
  for (let a = 0; a < 16; a++) console.log(`    [${m[a].join(', ')}], // ${SYMS[a]}`);
}

/** erfc via the complementary series (double precision is enough for a report). */
function erfc(x) {
  // Abramowitz–Stegun 7.1.26 is too coarse for tails; use a continued fraction.
  if (x < 0) return 2 - erfc(-x);
  if (x < 2) { let s = 0, t = x, n = 0; while (Math.abs(t) > 1e-17 * Math.abs(s) || n < 3) { s += t / (2 * n + 1); n++; t *= -x * x / n; } return 1 - 2 / Math.sqrt(Math.PI) * s; }
  let f = 0; for (let k = 60; k >= 1; k--) f = (k / 2) / (x + f);
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
}
function tails({ pairs, constants }) {
  const kbc = Number(constants.kbc), a0 = 52.9177210903, rcut = 800;
  // y* with ½erfc(y*) = 1e-6.
  let lo = 0, hi = 10; for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (0.5 * erfc(m) > 1e-6) lo = m; else hi = m; }
  console.log(`y* = ${hi.toFixed(6)} (½erfc(y*) = 1e-6)`);
  console.log('pair | rvdw (Å→bohr) | rvdw pm | r_tail pm | ½erfc at 800 pm');
  for (const [a, b, v] of pairs) {
    const rv = Number(v) * a0;
    const rt = rv * (1 + hi / kbc);
    const t = 0.5 * erfc(kbc * (rcut - rv) / rv);
    console.log(`${SYMS[a]}-${SYMS[b]} | ${v} | ${rv.toFixed(1)} | ${rt.toFixed(1)} | ${t.toExponential(2)}${t > 1e-6 ? ' *' : ''}`);
  }
}

/** Upper-triangle matrix of the tails at R_CUT, as Rust doc-comment lines. */
function tailMatrix({ pairs, constants }) {
  const kbc = Number(constants.kbc), a0 = 52.9177210903;
  const m = Array.from({ length: 16 }, () => Array(16).fill(''));
  for (const [a, b, v] of pairs) {
    const rv = Number(v) * a0;
    m[a][b] = (0.5 * erfc(kbc * (800 - rv) / rv)).toExponential(0).replace('e-', '-');
  }
  console.log(`//!       ${SYMS.map((s) => s.padStart(5)).join('')}`);
  for (let a = 0; a < 16; a++) console.log(`//!   ${SYMS[a].padEnd(3)} ${m[a].map((x) => x.padStart(5)).join('')}`);
}

const [dir, mode = '--check'] = process.argv.slice(2);
if (!dir) { console.error('usage: eeqbc-dataset.js <refdir> [--emit-entries|--check|--rust|--tails]'); process.exit(2); }
const data = load(dir);
if (mode === '--emit-entries') emit(entries(data));
else if (mode === '--check') check(entries(data));
else if (mode === '--rust') rust(data);
else if (mode === '--tails') tails(data);
else if (mode === '--tail-matrix') tailMatrix(data);
else { console.error(`unknown mode ${mode}`); process.exit(2); }
