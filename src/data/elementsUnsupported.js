/**
 * Page records of the Unsupported_Elements (subatomic-expansion task 11.7,
 * design Component 15, Req 28.3, 28.7): every Z from 1 to 118 with no kernel
 * Element_Table row, that is, neither one of the 16 `ELEMENTS` nor one of
 * the display-only `DISPLAY_ELEMENTS` (He, Li, Be, B, Ne). The canvas draws,
 * labels and names a transmuted atom of such a Z (¹²⁷I + p → ¹²⁸Xe) by its
 * Element_Display_Record (`#data/elementsAll.js`): the IUPAC name, the Jmol
 * CPK colour (for Z 110–118 the Unsupported_Fallback grey, with `colorNote`
 * "no standard colour") and a drawing radius from its covalent radius. Each
 * record keeps the `unsupported` marker, because the atom's physics stays
 * the inert Unsupported_Fallback.
 *
 * Drawing radius. The 16 page records' `covRadius` values are display
 * values, compressed against the covalent radii (H, r1 = 32 pm, draws at 32;
 * K, r1 = 196 pm, at 77). An Unsupported_Element's `covRadius` is its
 * Pyykkö–Atsumi r1 on the least-squares line through the 16 page elements'
 * (r1, covRadius) pairs, so it draws on their scale: Xe (131 pm) at 61, Pb
 * (144 pm) at 64, Cs (232 pm) at 88. `radiusPm` keeps r1.
 * @module data/elementsUnsupported
 */
import { ELEMENTS } from '#data/elements.js';
import { DISPLAY_ELEMENTS } from '#data/elementsDisplay.js';
import { COL, ELEMENTS_ALL } from '#data/elementsAll.js';

/** Pyykkö–Atsumi r1 (pm) of element `z`. @param {number} z */
const r1 = (z) => ELEMENTS_ALL[z - 1][COL.RADIUS_PM];

/** The least-squares line `covRadius = a + b·r1` through the 16 page elements. */
export const PAGE_RADIUS_LINE = (() => {
  const pts = Object.values(ELEMENTS).map((e) => [r1(e.Z), e.covRadius]);
  const [mx, my] = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  const sxy = pts.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0);
  const b = sxy / pts.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  return Object.freeze({ a: my - b * mx, b });
})();

/** Page drawing radius of covalent radius `r` (pm), to 1 pm. @param {number} r */
export const pageRadius = (r) => Math.round(PAGE_RADIUS_LINE.a + PAGE_RADIUS_LINE.b * r);

/** `rgba(r,g,b,alpha)` of `#rrggbb`. @param {string} hex @param {number} alpha */
const rgba = (hex, alpha) =>
  `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${alpha})`;

/** Whether `sym` has a kernel Element_Table row (a page or display-only record). @param {string} sym */
const hasRow = (sym) => Object.hasOwn(ELEMENTS, sym) || Object.hasOwn(DISPLAY_ELEMENTS, sym);
const Z_OF = new Map(ELEMENTS_ALL.map((r) => [r[COL.SYMBOL], r[COL.Z]]));
/** Records by Z, built on first use. @type {Map<number, any>} */
const BY_Z = new Map();

/**
 * The page record of element `z` when it is an Unsupported_Element, else
 * null (a Z outside 1–118, or one with an Element_Table row).
 * @param {number} z
 */
export function unsupportedElement(z) {
  const row = ELEMENTS_ALL[z - 1];
  if (!row || hasRow(row[COL.SYMBOL])) return null;
  let e = BY_Z.get(z);
  if (!e) {
    const [color, note] = [row[COL.COLOR], row[COL.NOTE] ?? null];
    e = Object.freeze({
      symbol: row[COL.SYMBOL],
      name: row[COL.NAME],
      Z: z,
      maxBonds: 0,
      displayOnly: true,
      defaultMass: 0,
      isotopes: [],
      isotopeNames: {},
      chi: 0,
      covRadius: pageRadius(row[COL.RADIUS_PM]),
      radiusPm: row[COL.RADIUS_PM],
      color,
      glow: rgba(color, note ? 0.4 : 0.45),
      colorNote: note,
      config: '',
      unsupported: true,
    });
    BY_Z.set(z, e);
  }
  return e;
}

/** `unsupportedElement` of an element symbol ('Xe'), or null. @param {string} sym */
export const unsupportedElementOf = (sym) => unsupportedElement(Z_OF.get(sym) ?? 0);
