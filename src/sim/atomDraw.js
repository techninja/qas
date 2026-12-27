/**
 * The element the canvas draws an atom as (subatomic-expansion task 1.14):
 * the element of its Snapshot composition Z (`atom.comp`, mirrored by
 * `wasmBridgeMirror.js`) when that names another element than its page
 * `symbol`, else the page symbol.
 *
 * A page atom's `symbol` is set when the atom first appears in a Snapshot
 * (`newAtom`) and never changes; the renderer, the labels and the tools
 * index `ELEMENTS` by it. Only a Composition_API op, which needs the
 * Subatomic_Layer on, changes an atom's Z, so in a layer-off scene Z always
 * names the symbol's element and every function here returns what the
 * renderer used before: the same `ELEMENTS` record, the same label text,
 * the same charge. After a transmutation the kernel element follows Z
 * (`composition::derive`), and the drawing follows it too, also after the
 * layer is switched off again: the atom stays what it became. An element
 * past the 21 kernel rows (¹²⁷I + p → ¹²⁸Xe) is drawn and named by its
 * Element_Display_Record and keeps the `unsupported` marker (task 11.7).
 * @module sim/atomDraw
 */
import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { DISPLAY_ELEMENTS, fallbackElement } from '#data/elementsDisplay.js';
import { unsupportedElement, unsupportedElementOf } from '#data/elementsUnsupported.js';
import { SYMBOLS } from '#sim/nuclideFormat.js';

/** @typedef {{ symbol: string, mass: number, charge: number,
 *   comp?: { z: number, n: number, ne: number, net: number, flags: number } | null }} DrawnAtom */

/** Page records by Z, filled on first use. @type {Map<number, any>} */
const BY_Z = new Map();

/**
 * The page record of element `z`: the `ELEMENTS` record, else the
 * display-only one (He, Li, Be, B, Ne), else for any other Z from 1 to 118
 * the Unsupported_Element record of its Element_Display_Record (name, Jmol
 * colour, radius; task 11.7), else (past 118) the plain fallback look.
 * @param {number} z
 */
export function elementOfZ(z) {
  let e = BY_Z.get(z);
  if (!e) {
    const sym = SYMBOLS[z] ?? `Z${z}`;
    e = ELEMENTS[sym] ?? DISPLAY_ELEMENTS[sym] ?? unsupportedElement(z) ?? fallbackElement(sym, z);
    BY_Z.set(z, e);
  }
  return e;
}

/**
 * The page, display-only or Unsupported_Element record of symbol `sym`
 * (any element Z 1–118), or undefined. @param {string} sym
 */
export const recordOf = (sym) =>
  ELEMENTS[sym] ?? DISPLAY_ELEMENTS[sym] ?? unsupportedElementOf(sym) ?? undefined;

/** Whether the atom's composition names another element than its page symbol. @param {DrawnAtom} atom */
export function transmuted(atom) {
  const z = atom?.comp?.z;
  return z > 0 && ELEMENTS[atom.symbol]?.Z !== z;
}

/** Symbol the canvas draws `atom` as. @param {DrawnAtom} atom */
export const drawSymbol = (atom) =>
  transmuted(atom) ? elementOfZ(atom.comp.z).symbol : atom.symbol;

/** Page record the canvas draws `atom` with (undefined for an unknown symbol, as before). @param {DrawnAtom} atom */
export const drawElement = (atom) =>
  transmuted(atom) ? elementOfZ(/** @type {any} */ (atom.comp).z) : ELEMENTS[atom.symbol];

/** Whether the label reads the composition: the layer is on and the atom has one. @param {DrawnAtom} atom */
const fromComp = (atom) => SimState.subatomic === true && Boolean(atom.comp);

/**
 * Label text: the drawn symbol, with deuterium as ²D. With the layer off a
 * hydrogen of mass 2 is ²D, as before; with it on ²D and ³T come from N.
 * @param {DrawnAtom} atom
 */
export function labelSymbol(atom) {
  const sym = drawSymbol(atom);
  if (sym !== 'H') return sym;
  if (!fromComp(atom)) return atom.mass === 2 ? '²D' : 'H';
  const n = /** @type {any} */ (atom.comp).n;
  return n === 1 ? '²D' : n === 2 ? '³T' : 'H';
}

/**
 * Charge the label shows: the page charge, or with the layer on the
 * composition's net charge Z − e when the page charge is an integer (an
 * ion or a neutral atom; a fixed partial charge such as water's −0.66 stays).
 * @param {DrawnAtom} atom
 */
export const labelCharge = (atom) =>
  fromComp(atom) && Number.isInteger(atom.charge)
    ? /** @type {any} */ (atom.comp).net
    : atom.charge;

/** Mass label: the page mass, or with the layer on the mass number Z + N. @param {DrawnAtom} atom */
export const labelMass = (atom) => {
  const c = atom.comp;
  return fromComp(atom) && c ? String(c.z + c.n) : `${atom.mass}`;
};

/**
 * The atoms as the molecule classifier should name them: the same array
 * when no atom is transmuted or relabelled (every layer-off scene), else
 * copies of the changed atoms with the drawn symbol and the label charge.
 * @template {DrawnAtom} T @param {T[]} atoms @returns {T[]}
 */
export function asDrawn(atoms) {
  const changed = (/** @type {T} */ a) => transmuted(a) || labelCharge(a) !== a.charge;
  if (!atoms.some(changed)) return atoms;
  return atoms.map((a) =>
    changed(a) ? { ...a, symbol: drawSymbol(a), charge: labelCharge(a) } : a,
  );
}
