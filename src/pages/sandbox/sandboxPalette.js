/**
 * Element_Palette (canvas-first-ui tasks 30.1, 34.1; Req 37.1, 37.2, 38.16,
 * 43.3–43.5; design §30, §36): the Place_Tool's compact element picker in
 * the toolbar's `<div data-tb-popover="place">` (index.html), and the armed
 * element and charge that every placement uses.
 *
 * - Armed state: the element starts on the first `paletteOrder` element (the
 *   most recently placed, else H) and the charge on q = 0. The palette alone
 *   holds it (task 34.1 retired the Spawn popover's selects), so the
 *   Place_Tool's tap, Shift+click, and the Centre_Place place the same
 *   element and charge. The isotope is always the element's default
 *   (`defaultMass`), as the spawn path has it.
 * - The palette (`sandboxPaletteView.js`): one 44 px toggle per Element_Table
 *   element in `paletteOrder`, the armed one pressed, a Charge row, and the
 *   Centre_Place button (bound by sandboxPaletteCentre.js). Choosing an
 *   element closes the palette and returns focus to the Place button, so a
 *   user picks once and then taps, taps, taps; a charge choice keeps it
 *   open. Each row is one roving tab stop (arrow keys, Home, End). The hint
 *   follows the Primary_Pointer (`devicePointer()`, read once).
 * - Every placement (`onAtomPlaced`) moves its element to the front of the
 *   recent list (`pushRecent`), persisted as `ui.palette`.
 * - The toolbar shows the armed element on the Tool_Chip (its `element`,
 *   Req 38.16), and PALETTE_EVENT on the document re-renders the Mode_Chip.
 * @module pages/sandbox/sandboxPalette
 */
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { loadRecent, paletteOrder, pushRecent, saveRecent } from '#sim/sceneEditMru.js';
import { PLACE_KEY } from '#utils/toolbarPlace.js';
import { onAtomPlaced } from '#pages/sandbox/sandboxFieldPlace.js';
import { devicePointer } from '#pages/sandbox/sandboxFieldTool.js';
import { CHARGES, paletteChildren, rove } from '#pages/sandbox/sandboxPaletteView.js';

/** Fired on the document when the armed element or charge changes; detail: `armed()`. */
export const PALETTE_EVENT = 'palettechange';

/** @type {{ recent: string[] | null, element: string, charge: number }} */
const state = { recent: null, element: '', charge: 0 };

/** The state, loading `ui.palette` on first use. */
function ensure() {
  if (state.recent === null) {
    state.recent = loadRecent(EL_SYMBOLS);
    state.element = paletteOrder(state.recent, EL_SYMBOLS)[0];
  }
  return /** @type {{ recent: string[], element: string, charge: number }} */ (state);
}

/** The element and charge the next placement uses. */
export const armed = () => ({ symbol: ensure().element, charge: state.charge });

/** The palette's container, wherever the toolbar put it. @param {Document} doc */
export const boxOf = (doc) =>
  /** @type {HTMLElement | null} */ (doc.querySelector('[data-tb-popover="place"]'));

/** Re-render the palette from the state. @param {Document} [doc] */
export function renderPalette(doc = document) {
  const s = ensure();
  boxOf(doc)?.replaceChildren(...paletteChildren(doc, s, devicePointer()));
}

/** Show the armed state everywhere: the Tool_Chip, the palette, the Mode_Chip. @param {Document | undefined} doc */
function changed(doc) {
  if (!doc) return;
  const s = ensure();
  const tb = /** @type {any} */ (doc.querySelector('app-toolbar'));
  if (tb) tb.element = s.element;
  renderPalette(doc);
  doc.dispatchEvent(new CustomEvent(PALETTE_EVENT, { detail: armed() }));
}

/**
 * Arm the element `sym` (an Element_Table symbol).
 * @param {string} sym @param {Document} [doc]
 * @returns {boolean} false, with nothing changed, for an unknown symbol
 */
export function chooseElement(sym, doc = globalThis.document) {
  if (!EL_SYMBOLS.includes(sym)) return false;
  ensure().element = sym;
  changed(doc);
  return true;
}

/**
 * Arm the charge `q` (0, +1, or −1, `CHARGES`).
 * @param {number} q @param {Document} [doc]
 * @returns {boolean} false, with nothing changed, for another value
 */
export function chooseCharge(q, doc = globalThis.document) {
  if (!CHARGES.includes(q)) return false;
  ensure();
  state.charge = q;
  changed(doc);
  return true;
}

/** A placement of `sym`: it leads the recent list, persisted. @param {string} sym @param {Document} [doc] */
export function notePlaced(sym, doc = globalThis.document) {
  const s = ensure();
  const next = pushRecent(s.recent, sym);
  if (next.join() === s.recent.join()) return;
  s.recent = next;
  saveRecent(next);
  if (doc) renderPalette(doc);
}

/** Choose element `sym` in the palette: arm it, close the palette, focus back on Place. @param {Document} doc @param {string} sym */
function pick(doc, sym) {
  const box = boxOf(doc);
  const tb = /** @type {any} */ (doc.querySelector('app-toolbar'));
  const held = Boolean(box?.contains(doc.activeElement));
  chooseElement(sym, doc);
  if (tb?.popover === PLACE_KEY) tb.popover = '';
  const back = tb?.querySelector(`[data-toolbar-item="${PLACE_KEY}"]`);
  if (held) /** @type {HTMLElement | null | undefined} */ (back)?.focus();
}

/**
 * Wire the Element_Palette: its clicks and keys, and the recent list on each
 * placement; then show the armed state.
 * @param {Document} [doc]
 */
export function bindPalette(doc = document) {
  const box = boxOf(doc);
  box?.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (
      /** @type {Element} */ (e.target).closest('button')
    );
    if (b?.dataset.paletteEl) pick(doc, b.dataset.paletteEl);
    else if (b?.dataset.paletteQ) chooseCharge(Number(b.dataset.paletteQ), doc);
  });
  box?.addEventListener('keydown', rove);
  onAtomPlaced(({ symbol }) => notePlaced(symbol, doc));
  changed(doc);
}
