/**
 * Element data the Splat_Renderer needs, by kernel element index (the
 * snapshot's `ATOM_F.EL`, `EL_SYMBOLS` order): atomic number, the element
 * colour as sRGB 0–255, and the equilibrium bond length of a pair.
 * @module sim/splat/splatElements
 */
import { BOND_TABLE, ELEMENTS } from '#data/elements.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

/** `#rrggbb` → [r, g, b] 0–255. @param {string} hex */
export const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** @typedef {{ symbol: string, Z: number, rgb: number[], covRadius: number }} SplatElement */

/** @type {SplatElement[]} */
export const SPLAT_ELEMENTS = EL_SYMBOLS.map((symbol) => {
  const e = ELEMENTS[symbol];
  return { symbol, Z: e.Z, rgb: hexRgb(e.color), covRadius: e.covRadius };
});

/** Element of kernel index `el`, or null for an unknown index. @param {number} el */
export const splatElement = (el) => SPLAT_ELEMENTS[el] ?? null;

/**
 * Equilibrium bond length of a pair, pm: `BOND_TABLE` r0, else the sum of
 * the covalent radii.
 * @param {SplatElement} a @param {SplatElement} b
 */
export function bondLength(a, b) {
  const key = [a.symbol, b.symbol].sort().join('-');
  return BOND_TABLE[key]?.r0 ?? a.covRadius + b.covRadius;
}
