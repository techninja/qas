/**
 * Kernel element table built from `elements.js` (G1, Req 20.1, 20.2).
 *
 * Row layout (`EL_STRIDE` = 8, `EL_SYMBOLS` order) matches `EL_TABLE` in
 * wasm-kernel/src/scenes.rs: lj_eps, lj_sig, reaxV, reaxKover, reaxCsat,
 * maxBonds, uffX1 (pm), uffD1 (kJ/mol; `elements.js` already stores the UFF
 * kcal/mol value × 4.184).
 * @module sim/elementTable
 */
import { ELEMENTS } from '#data/elements.js';
/** Element symbol order of the kernel tables. */
export const EL_SYMBOLS = [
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
export const EL_STRIDE = 8;
/** Fields of one row, in column order. */
export const EL_FIELDS = /** @type {const} */ ([
  'epsilon',
  'sigma',
  'reaxV',
  'reaxKover',
  'reaxCsat',
  'maxBonds',
  'uffX1',
  'uffD1',
]);
/**
 * Flat element table for `wasm_set_element_table`.
 * @param {Record<string, Record<string, any>>} [elements]
 * @returns {Float64Array}
 */
export function buildElementTable(elements = ELEMENTS) {
  const t = new Float64Array(EL_SYMBOLS.length * EL_STRIDE);
  EL_SYMBOLS.forEach((sym, e) => {
    EL_FIELDS.forEach((f, k) => {
      const v = elements[sym]?.[f];
      if (typeof v !== 'number') throw new Error(`elements.js ${sym}.${f} missing`);
      t[e * EL_STRIDE + k] = v;
    });
  });
  return t;
}
