/** EEQBC Fortran source loader split from eeqbc-dataset.js. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SYMS = [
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
export const Z = [1, 6, 7, 8, 9, 11, 12, 15, 16, 17, 18, 19, 20, 26, 35, 53];
export const PARAMS = [
  'chi',
  'eta',
  'rad',
  'kcnchi',
  'kqchi',
  'kqeta',
  'cap',
  'cov_radii',
  'avg_cn',
];
const MC_COMMIT = '4bb6c9637508bd1d21a28f72fa514fcf4e968fa0';
const MCTC_COMMIT = '71a21af5de3bf3e08d1e70bc91848fd539f90173';
const PAPER = 'Froitzheim, Müller, Hansen & Grimme, J. Chem. Phys. 162, 214109 (2025)';
export const MC_URL = (p) => `https://github.com/grimme-lab/multicharge/blob/${MC_COMMIT}/${p}`;
export const MCTC_URL = (p) => `https://github.com/grimme-lab/mctc-lib/blob/${MCTC_COMMIT}/${p}`;
/** Meaning and atomic unit of each element parameter. */
export const PARAM_DOC = {
  chi: ['electronegativity χ (x = −χ + k_CN·CN + k_q·q_loc)', 'Eh/e'],
  eta: ['chemical hardness η (effective hardness η + k_qη·q_loc + √(2/π)/R)', 'Eh/e²'],
  rad: ['Gaussian charge width (R = rad·(1 − kcnrad·CN/avg_cn^0.75))', 'bohr'],
  kcnchi: ['CN scaling of the electronegativity', 'Eh/e'],
  kqchi: ['local-charge scaling of the electronegativity', 'Eh/e²'],
  kqeta: ['local-charge scaling of the hardness', 'Eh/e³'],
  cap: ['bond capacitance', 'e²/Eh'],
  cov_radii: [
    'covalent radius for the CN (the source multiplies the tabulated value by 0.5; the entry is the tabulated value)',
    'bohr',
  ],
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

export function load(dir) {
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
  if (!/eeqbc_cov_radii\(max_elem\) = 0\.5_wp\*\[/.test(eeqbc))
    throw new Error('cov_radii factor 0.5 not found');
  const vdwAll = fortranArray(vdw, 'vdwrad');
  if (vdwAll.length !== (103 * 104) / 2) throw new Error(`vdwrad: ${vdwAll.length} values`);
  if (!/vdwrad\(max_elem\*\(1\+max_elem\)\/2\) = aatoau \* \[/.test(vdw))
    throw new Error('vdwrad aatoau factor not found');
  // Packed lower triangle: (z1 ≥ z2) at z2 + z1(z1 − 1)/2 (1-based).
  const rvdw = (z1, z2) => {
    const [a, b] = z1 >= z2 ? [z1, z2] : [z2, z1];
    return vdwAll[b + (a * (a - 1)) / 2 - 1];
  };
  const pairs = [];
  for (let a = 0; a < 16; a++) for (let b = a; b < 16; b++) pairs.push([a, b, rvdw(Z[a], Z[b])]);
  const pAll = fortranArray(pauling, 'pauling_en');
  if (pAll.length !== 118) throw new Error(`pauling_en: ${pAll.length} values`);
  const en = Z.map((z) => pAll[z - 1]);
  const p25 = param.slice(param.indexOf('subroutine new_eeqbc2025_model'));
  const g = (n) => {
    const m = p25.match(new RegExp(`${n} = (\\d+\\.\\d+)_wp`));
    if (!m) throw new Error(n);
    return m[1];
  };
  const constants = {
    kcnrad: g('kcnrad'),
    kbc: g('kbc'),
    cutoff: g('cutoff'),
    cn_exp: g('cn_exp'),
    norm_exp: g('norm_exp'),
  };
  if (!/en = en \/ 3\.98_wp/.test(param)) throw new Error('EN normalization 3.98 not found');
  if (!/\* autoaa/.test(param)) throw new Error('rvdw autoaa factor not found');
  if (/cn_max/.test(param.slice(param.indexOf('subroutine new_eeqbc2025_model'))))
    throw new Error('eeqbc2025 passes cn_max');
  return { el, pairs, en, constants };
}

export const source = (file, url) => ({
  citation: `${PAPER}; reference implementation grimme-lab/multicharge (Apache-2.0) ${file}`,
  url,
});
