/**
 * Element_Palette (canvas-first-ui task 30.1; Req 37.1, 37.2, 38.16; design
 * §30): the Place_Tool's compact element picker in the toolbar's
 * `<div data-tb-popover="place">` (index.html), and the armed element and
 * charge that every placement uses.
 *
 * - Armed state: the element starts on the first `paletteOrder` element (the
 *   most recently placed, else H) and the charge on q = 0. It is one state
 *   with the Spawn popover's `#spawnElementSelect` and `#spawnChargeSelect`:
 *   a change on either side shows on the other, so Shift+click, + Spawn,
 *   and the Place_Tool place the same element and charge. The isotope is
 *   always the element's default (`defaultMass`), as the spawn path has it.
 * - The palette (`sandboxPaletteView.js`): one 44 px toggle per Element_Table
 *   element in `paletteOrder`, the armed one pressed, and a Charge row.
 *   Choosing an element closes the palette and returns focus to the Place
 *   button, so a user picks once and then taps, taps, taps; a charge choice
 *   keeps it open. Each row is one roving tab stop (arrow keys, Home, End).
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
const boxOf = (doc) =>
  /** @type {HTMLElement | null} */ (doc.querySelector('[data-tb-popover="place"]'));

/** @param {Document} doc @param {string} id */
const select = (doc, id) => /** @type {HTMLSelectElement | null} */ (doc.getElementById(id));

/** Re-render the palette from the state. @param {Document} [doc] */
export function renderPalette(doc = document) {
  const s = ensure();
  boxOf(doc)?.replaceChildren(...paletteChildren(doc, s));
}

/** Show the armed state everywhere: the selects, the Tool_Chip, the palette, the Mode_Chip. @param {Document | undefined} doc */
function changed(doc) {
  if (!doc) return;
  const s = ensure();
  const el = select(doc, 'spawnElementSelect');
  const q = select(doc, 'spawnChargeSelect');
  if (el && el.value !== s.element) el.value = s.element;
  if (q && q.value !== String(s.charge)) q.value = String(s.charge);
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
 * Arm the charge `q` (0, +1, or −1, the Spawn popover's choices).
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
 * Wire the Element_Palette: its clicks and keys, the Spawn popover's
 * selects, and the recent list on each placement; then show the armed state.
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
  const el = select(doc, 'spawnElementSelect');
  el?.addEventListener('change', () => chooseElement(el.value, doc));
  const q = select(doc, 'spawnChargeSelect');
  q?.addEventListener('change', () => chooseCharge(parseInt(q.value, 10), doc));
  onAtomPlaced(({ symbol }) => notePlaced(symbol, doc));
  changed(doc);
}
