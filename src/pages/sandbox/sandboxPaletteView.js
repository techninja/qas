/**
 * Element_Palette markup (canvas-first-ui task 30.1; Req 37.1, 37.2, 17.1;
 * design §30; split from sandboxPalette.js, which owns the state and the
 * events): a one-line hint, the element grid, and the Charge row, styled by
 * app-toolbar-palette.css.
 *
 * - Elements: one native 44 × 44 toggle per Element_Table element (the
 *   elements the Physics_Kernel supports, `EL_SYMBOLS`, the order the Spawn
 *   popover's select lists them) in `paletteOrder`: the recently placed
 *   first, each marked by a dot (`data-recent`), then the rest in table
 *   order. Each shows its symbol over its atomic number in the element's
 *   colour, is `aria-pressed` while armed, and is named "Oxygen (O)", plus
 *   ", recently placed" for a recent one.
 * - Charge: the Spawn popover's three choices, q = 0, +1, −1, as toggles
 *   named "Charge 0", "Charge +1", "Charge −1".
 * Each row is a named `role="group"` whose pressed toggle holds the roving
 * tab stop (`tabindex` 0, the rest −1); `rove` moves it with the keys.
 * @module pages/sandbox/sandboxPaletteView
 */
import { ELEMENTS } from '#data/elements.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { paletteOrder } from '#sim/sceneEditMru.js';
import { roveIndex } from '#utils/toolbarState.js';

/** The charges a placement can carry: the Spawn popover's `#spawnChargeSelect` options. */
export const CHARGES = Object.freeze([0, 1, -1]);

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
 * The palette's content for the state `s` (the recent list, the armed
 * element and charge).
 * @param {Document} doc @param {{ recent: readonly string[], element: string, charge: number }} s
 * @returns {HTMLElement[]}
 */
export function paletteChildren(doc, s) {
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
  const hint = el(doc, 'p', { class: 'tb-pal-hint' }, 'Pick an element, then tap empty space');
  return [hint, grid, row];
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
