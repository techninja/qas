/**
 * Nuclide display for the Inspector (subatomic-expansion task 1.13, Req 5.3):
 * element symbols by Z, superscript mass numbers (¹H, ²H, ¹⁴C, ²⁴ᵐNa), and
 * the half-life and decay modes of a tabulated Nuclide from the page copy
 * of the Nuclide_Table (`#data/nuclides.js`, generated from
 * `reference/nuclides.subatomic.v1.json`). Pure: it reads no kernel and no
 * DOM, so node tests drive it.
 * @module sim/nuclideFormat
 */
import { COL, NUCLIDES } from '#data/nuclides.js';

/**
 * Element symbols by Z (index 0 is the free neutron), as
 * `composition::SYMBOLS` in the kernel; the node test compares the two.
 */
export const SYMBOLS = Object.freeze([
  'n',
  ...(
    'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge ' +
    'As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm ' +
    'Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U ' +
    'Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
  ).split(' '),
]);

const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** `n` in superscript digits. @param {number} n */
export const superscript = (n) => String(n).replace(/\d/g, (d) => SUP_DIGITS[Number(d)]);

/** Symbol of element `z`, or `Z<z>` past the table. @param {number} z */
export const symbolOf = (z) => SYMBOLS[z] ?? `Z${z}`;

/**
 * Nuclide in superscript notation: ¹H, ²H, ¹⁴C, ²⁴ᵐNa (`isomer` 1 adds ᵐ).
 * @param {number} z @param {number} n @param {number} [isomer]
 */
export const nuclideText = (z, n, isomer = 0) =>
  `${superscript(z + n)}${isomer ? 'ᵐ' : ''}${symbolOf(z)}`;

/** @typedef {readonly [string, number, number, number, number, string | null, readonly (string | number)[]]} NuclideRow */
/** Rows by `z:n:isomer`. */
const BY_KEY = new Map(
  NUCLIDES.map((r) => [`${r[COL.Z]}:${r[COL.N]}:${r[COL.ISOMER]}`, /** @type {NuclideRow} */ (r)]),
);

/**
 * The Nuclide_Table row of (z, n, isomer), or null when not tabulated.
 * @param {number} z @param {number} n @param {number} [isomer]
 * @returns {NuclideRow | null}
 */
export const nuclideRow = (z, n, isomer = 0) => BY_KEY.get(`${z}:${n}:${isomer}`) ?? null;

/** Display name of each Nuclide_Table decay mode. */
export const MODE_NAMES = Object.freeze({
  'beta-': 'β⁻',
  'beta+': 'β⁺',
  ec: 'EC',
  alpha: 'α',
  it: 'IT (γ)',
});

/**
 * Decay modes of a row, largest branch first.
 * @param {NuclideRow} row
 * @returns {{ mode: string, name: string, branch: number }[]}
 */
export function modesOf(row) {
  const flat = row[COL.MODES];
  const out = [];
  for (let k = 0; k + 1 < flat.length; k += 2) {
    const mode = String(flat[k]);
    out.push({ mode, name: MODE_NAMES[mode] ?? mode, branch: Number(flat[k + 1]) });
  }
  return out.sort((a, b) => b.branch - a.branch);
}

/** A branch as a percentage, to the table's four significant digits. @param {number} b */
const pct = (b) => `${Number((100 * b).toPrecision(4))} %`;

/**
 * Short and full decay text of a radioactive row: the modes of at least
 * 1 % joined by " / " (`β⁺ / EC`), the half-life as the source states it
 * (`12.32 y`), and every mode with its branch for the tooltip.
 * @param {NuclideRow} row
 * @returns {{ modes: string, halfLife: string, branches: string }}
 */
export function decayText(row) {
  const all = modesOf(row);
  const main = all.filter((m) => m.branch >= 0.01);
  return {
    modes: (main.length ? main : all).map((m) => m.name).join(' / '),
    halfLife: row[COL.HALF_LIFE] ?? '',
    branches: all.map((m) => `${m.name} ${pct(m.branch)}`).join(', '),
  };
}

/** Signed integer with a true minus sign: +1, 0, −2. @param {number} q */
export const signed = (q) => (q > 0 ? `+${q}` : q < 0 ? `−${-q}` : '0');
