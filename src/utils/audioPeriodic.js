/**
 * Periodic-table position for the Element_Note (design §26, Req 33.10): an
 * element's period, group and block from its atomic number by the standard
 * filling order, for every element Z = 1…118, so the Element_Note covers the
 * kernel Element_Table and the elements beyond it (the periodic-table tour's
 * He, Li, Ne, Al, Si).
 *
 * Period n fills ns, then (n − 2)f from period 6, (n − 1)d from period 4,
 * then np from period 2. By that order La–Yb and Ac–No are the f-block and
 * Lu and Lr open the d-block (group 3); He (1s²) is s-block in group 18. An
 * f-block element has no group number (`group` null).
 *
 * The audio modules name an element by its symbol ('O') or by its Snapshot
 * element index (a number, the kernel's `EL_SYMBOLS` order), so Snapshot
 * readers and the tour use the same calls (`symbolOf`, `positionOf`). A
 * Snapshot atom whose composition Z is not its index's element is named by
 * the symbol of Z (`audioSpecies.js`, subatomic task 11.7).
 * @module utils/audioPeriodic
 */
import { EL_SYMBOLS } from '#sim/elementTable.js';

/**
 * Period, IUPAC group (1–18, null for the f-block) and block.
 * @typedef {{ period: number, group: number | null, block: 's' | 'p' | 'd' | 'f' }} Position
 */

/** Element symbols in Z order. */
const SYMBOL_ROWS = [
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar',
  'K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr',
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe',
  'Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb',
  'Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn',
  'Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No',
  'Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og',
];
/** Symbol of element Z at index Z − 1. */
export const SYMBOLS = Object.freeze(SYMBOL_ROWS.join(' ').split(' '));
const Z_OF = new Map(SYMBOLS.map((s, i) => [s, i + 1]));

/** The blocks each period fills, in order. */
const FILL = Object.freeze(['s', 'sp', 'sp', 'sdp', 'sdp', 'sfdp', 'sfdp']);
/** Elements per block, and the group of a block's first column. */
const SIZE = Object.freeze({ s: 2, p: 6, d: 10, f: 14 });
const FIRST_GROUP = Object.freeze({ s: 1, p: 13, d: 3, f: NaN });

/**
 * Atomic number of an element symbol ('Fe' → 26), 0 for an unknown one.
 * @param {unknown} symbol
 */
export const atomicNumber = (symbol) => (typeof symbol === 'string' && Z_OF.get(symbol)) || 0;

/**
 * Period, group and block of element `Z`, or null unless Z is an integer in
 * 1…118.
 * @param {number} Z
 * @returns {Position | null}
 */
export function elementPosition(Z) {
  if (!Number.isInteger(Z) || Z < 1 || Z > SYMBOLS.length) return null;
  let z = Z;
  for (let i = 0; i < FILL.length; i++) {
    for (const b of FILL[i]) {
      const block = /** @type {Position['block']} */ (b);
      if (z > SIZE[block]) {
        z -= SIZE[block];
        continue;
      }
      const period = i + 1;
      if (block === 'f') return { period, group: null, block };
      return { period, group: period === 1 && z === 2 ? 18 : FIRST_GROUP[block] + z - 1, block };
    }
  }
  return null;
}

/**
 * The symbol of `el`: a symbol as given, a number as a Snapshot element index.
 * @param {string | number} el
 * @returns {string | undefined}
 */
export const symbolOf = (el) => (typeof el === 'number' ? EL_SYMBOLS[el] : el);

/**
 * A total order key of `el` for ties: an element index as itself, a symbol
 * (a transmuted atom voiced by its composition Z, task 11.7) after every
 * index, by Z. @param {string | number} el
 */
export const elementOrder = (el) => (typeof el === 'number' ? el : 1000 + atomicNumber(el));

/** Period, group and block of `el` (a symbol or a Snapshot element index), or null. @param {string | number} el */
export const positionOf = (el) => elementPosition(atomicNumber(symbolOf(el)));
