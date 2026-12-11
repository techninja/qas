/**
 * Element_Palette markup (canvas-first-ui tasks 30.1, 34.1; Req 37.1, 37.2,
 * 43.7–43.11, 17.1; design §30, §36; split from sandboxPalette.js, which
 * owns the state and the events): a one-line hint, the element grid, the
 * Charge row, the Centre_Place button, and its status line, styled by
 * app-toolbar-palette.css.
 *
 * - Hint: "Pick an element, then tap empty space", plus ", or Shift+click
 *   anywhere" on a fine Primary_Pointer (Req 43.11).
 * - Elements: one native 44 × 44 toggle per Element_Table element (the 16
 *   elements the Physics_Kernel supports, `EL_SYMBOLS`, in table order) in
 *   `paletteOrder`: the recently placed first, each marked by a dot
 *   (`data-recent`), then the rest in table order. Each shows its symbol
 *   over its atomic number in the element's colour, is `aria-pressed` while
 *   armed, and is named "Oxygen (O)", plus ", recently placed" for a recent one.
 * - Charge: q = 0, +1, −1, as toggles named "Charge 0", "Charge +1", "Charge −1".
 * - Centre_Place: a 44 px "Place O at centre" button named "Place O at
 *   centre of the view" with the armed symbol, so the name starts with the
 *   visible text (WCAG 2.5.3), then a polite `role="status"` line, empty
 *   until a Centre_Place finds no Free_Point (sandboxPaletteCentre.js).
 * Each row is a named `role="group"` whose pressed toggle holds the roving
 * tab stop (`tabindex` 0, the rest −1); `rove` moves it with the keys. The
 * Centre_Place button is one more tab stop after the rows.
 * @module pages/sandbox/sandboxPaletteView
 */
import { ELEMENTS } from '#data/elements.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { paletteOrder } from '#sim/sceneEditMru.js';
import { roveIndex } from '#utils/toolbarState.js';

/** The charges a placement can carry (Req 43.7). */
export const CHARGES = Object.freeze([0, 1, -1]);

/** The status line's text when a Centre_Place finds no Free_Point (Req 43.9). */
export const NO_FREE_SPOT = 'No free spot in view: zoom out or erase some atoms';

/** The hint line; a fine Primary_Pointer also names Shift+click (Req 43.11). @param {boolean} fine */
export const paletteHint = (fine) =>
  `Pick an element, then tap empty space${fine ? ', or Shift+click anywhere' : ''}`;

/** Charge text: 0, +1, −1 (a minus sign). @param {number} q */
export const chargeText = (q) => (q > 0 ? `+${q}` : q < 0 ? `\u2212${-q}` : '0');

/**
 * @param {Document} doc @param {string} tag @param {Record<string, string>} attrs @param {string} [text]
 */
function el(doc, tag, attrs, text = '') {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.textContent = text;
  return n;
}

/** A toggle's shared attributes: pressed, and the roving tab stop while pressed. @param {boolean} on */
const toggle = (on) => ({ type: 'button', 'aria-pressed': String(on), tabindex: on ? '0' : '-1' });

/** @param {Document} doc @param {string} sym @param {boolean} on @param {boolean} recent */
function elementButton(doc, sym, on, recent) {
  const e = ELEMENTS[sym];
  const name = `${e.name} (${sym})${recent ? ', recently placed' : ''}`;
  const attrs = { ...toggle(on), class: 'tb-pal-el', 'data-palette-el': sym, 'aria-label': name };
  const b = el(doc, 'button', { ...attrs, title: name });
  if (recent) b.setAttribute('data-recent', '');
  b.style.setProperty('--el-color', e.color);
  b.append(
    el(doc, 'span', { class: 'tb-pal-sym', 'aria-hidden': 'true' }, sym),
    el(doc, 'span', { class: 'tb-pal-num', 'aria-hidden': 'true' }, String(e.Z)),
  );
  return b;
}

/** @param {Document} doc @param {number} q @param {boolean} on */
function chargeButton(doc, q, on) {
  const name = `Charge ${chargeText(q)}`;
  const attrs = { ...toggle(on), class: 'tb-pal-q', 'data-palette-q': String(q) };
  return el(doc, 'button', { ...attrs, 'aria-label': name, title: name }, chargeText(q));
}

/**
 * The Centre_Place button (Req 43.8, 43.16), shown and named with the armed
 * symbol; the name starts with the visible text (WCAG 2.5.3, Label in Name).
 * @param {Document} doc @param {string} sym
 */
function centreButton(doc, sym) {
  const text = `Place ${sym} at centre`;
  const name = `${text} of the view`;
  const attrs = { type: 'button', class: 'tb-pal-centre', 'data-palette-centre': '' };
  const b = el(doc, 'button', { ...attrs, 'aria-label': name, title: name });
  // The property, not the attribute: app-icon reads `name` when it connects.
  const icon = Object.assign(doc.createElement('app-icon'), { name: 'place' });
  icon.setAttribute('aria-hidden', 'true');
  b.append(icon, el(doc, 'span', {}, text));
  return b;
}

/**
 * The palette's content for the state `s` (the recent list, the armed
 * element and charge) on the Primary_Pointer `pointer` (`devicePointer()`).
 * @param {Document} doc @param {{ recent: readonly string[], element: string, charge: number }} s
 * @param {{ fine?: boolean }} [pointer]
 * @returns {HTMLElement[]}
 */
export function paletteChildren(doc, s, pointer = {}) {
  const recent = new Set(s.recent);
  const grid = el(doc, 'div', {
    class: 'tb-pal-grid',
    role: 'group',
    'aria-label': 'Elements, most recently placed first',
  });
  for (const sym of paletteOrder(s.recent, EL_SYMBOLS))
    grid.append(elementButton(doc, sym, sym === s.element, recent.has(sym)));
  const row = el(doc, 'div', { class: 'tb-pal-row', role: 'group', 'aria-label': 'Charge' });
  row.append(el(doc, 'span', { class: 'tb-pal-cap', 'aria-hidden': 'true' }, 'Charge'));
  for (const q of CHARGES) row.append(chargeButton(doc, q, q === s.charge));
  const hint = el(doc, 'p', { class: 'tb-pal-hint' }, paletteHint(pointer.fine === true));
  const live = { role: 'status', 'aria-live': 'polite', 'data-palette-status': '' };
  const status = el(doc, 'p', { class: 'tb-pal-status', ...live });
  return [hint, grid, row, centreButton(doc, s.element), status];
}

/**
 * A palette keydown: arrow keys, Home, and End move the roving tab stop
 * among the buttons of the row (`role="group"`) the focused button is in.
 * @param {KeyboardEvent} e
 */
export function rove(e) {
  const t = /** @type {HTMLButtonElement} */ (e.target);
  const btns = [...(t.closest?.('[role="group"]')?.querySelectorAll('button') ?? [])];
  const i = btns.indexOf(t);
  const n = i < 0 ? -1 : roveIndex(i, e.key, btns.length);
  if (n < 0) return;
  e.preventDefault();
  btns.forEach((b, j) => (b.tabIndex = j === n ? 0 : -1));
  btns[n].focus();
}
