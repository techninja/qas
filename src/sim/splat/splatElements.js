/**
 * Element data the Splat_Renderer needs, by kernel element index (the
 * snapshot's `ATOM_F.EL`, `EL_SYMBOLS` order): atomic number, the element
 * colour as sRGB 0–255, and the equilibrium bond length of a pair; and by
 * atomic number for every Z from 1 to 118 (subatomic-expansion task 11.10).
 * @module sim/splat/splatElements
 */
import { BOND_TABLE, ELEMENTS } from '#data/elements.js';
import { COL, ELEMENTS_ALL } from '#data/elementsAll.js';
import { DISPLAY_ELEMENTS } from '#data/elementsDisplay.js';
import { unsupportedElement } from '#data/elementsUnsupported.js';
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

/** @type {Map<number, SplatElement | null>} the 16 page elements, the rest filled on first use */
const BY_Z = new Map(SPLAT_ELEMENTS.map((e) => [e.Z, e]));

/**
 * Splat element of a Z with no `ELEMENTS` record, from its Element_Display_Record
 * (`elementsAll.js`): the colour the canvas draws it in, a `DISPLAY_ELEMENTS` record's for He,
 * Li, Be, B and Ne and the Unsupported_Element record's (Jmol, or the grey of Z 110–118) for
 * the rest, and as `covRadius` the Pyykkö–Atsumi r1 in pm. No cloud reads the radius: a cloud
 * is sized by Slater's n*·a₀/Z_eff (orbitalFitLookup.js `shellUnit`). Null outside 1–118.
 * @param {number} z
 */
function recordElement(z) {
  const row = Number.isInteger(z) ? ELEMENTS_ALL[z - 1] : undefined;
  if (!row) return null;
  const symbol = row[COL.SYMBOL];
  const rec =
    DISPLAY_ELEMENTS[/** @type {keyof typeof DISPLAY_ELEMENTS} */ (symbol)] ??
    unsupportedElement(z);
  const color = rec?.color ?? row[COL.COLOR];
  return Object.freeze({ symbol, Z: z, rgb: hexRgb(color), covRadius: row[COL.RADIUS_PM] });
}

/**
 * Element of atomic number `z` (a Snapshot composition Z, subatomic task
 * 1.14): the `SPLAT_ELEMENTS` entry of a page element, and for every other Z
 * from 1 to 118 (He–Ne and the Unsupported_Elements, task 11.10) its
 * Element_Display_Record's; null outside 1–118.
 * @param {number} z @returns {SplatElement | null}
 */
export function splatElementOfZ(z) {
  let e = BY_Z.get(z);
  if (e === undefined) BY_Z.set(z, (e = recordElement(z)));
  return e;
}

/**
 * Equilibrium bond length of a pair, pm: `BOND_TABLE` r0, else the sum of
 * the covalent radii.
 * @param {SplatElement} a @param {SplatElement} b
 */
export function bondLength(a, b) {
  const key = [a.symbol, b.symbol].sort().join('-');
  return BOND_TABLE[key]?.r0 ?? a.covRadius + b.covRadius;
}
