/**
 * Panels_Menu (canvas-first-ui task 29.3; Req 40.4–40.7; design §33): the
 * Toolbar popover that lists every default-view Floating_Panel and reopens a
 * closed one as a `window`, or closes a shown one.
 *
 * - The Toolbar's `panes` item (`#utils/toolbarPanes.js`) shows only while a
 *   panel is closed: `syncPanelsMenu` mirrors that into the toolbar
 *   (`panelsClosed`) on every toolbar sync and closes an emptied menu.
 * - This module fills the toolbar's `<div data-tb-popover="panes">`
 *   (index.html) with one toggle per panel (`paneEntries`), when the menu
 *   opens and whenever a panel closes or reopens: a 44 px native button
 *   named by the panel's label and pressed while the panel shows (Req 40.7).
 * - Choosing an entry closes the menu; a closed panel reopens as a `window`
 *   at once, taken out of a Hide_All (`releasePanel`), and gets focus; a
 *   shown one closes (`closePanel` persists `closed`, Req 40.4).
 * - A panel closed from the keyboard hands focus to the `panes` item, or to
 *   the "more" button holding it, so focus is not lost with the panel.
 * @module pages/sandbox/sandboxPanelsMenu
 */
import '#atoms/app-icon/app-icon.js';
import { closePanel, reopenPanel } from '#molecules/floating-panel/floatingPanelPlace.js';
import { releasePanel } from '#pages/sandbox/sandboxPanelsHide.js';
import { PANES_KEY, paneEntries } from '#utils/toolbarPanes.js';

/** Fired on the document after a panel closes or reopens. */
export const PANELS_CLOSED_EVENT = 'panelsclosedchange';

/**
 * @typedef {import('#molecules/floating-panel/floatingPanelPlace.js').PanelHost
 *   & { label: string, icon: string }} MenuPanel
 * @typedef {HTMLElement & { panelsClosed: boolean, popover: string, focusKey: string }} MenuToolbar
 */

/** The #panelLayer panels with a `panel-id`, in DOM order. @param {Document} [doc] */
export const menuPanels = (doc = document) =>
  /** @type {MenuPanel[]} */ ([...doc.querySelectorAll('#panelLayer > floating-panel[panel-id]')]);

/** True while a panel is closed. @param {Document} [doc] */
export const anyPanelClosed = (doc = document) => menuPanels(doc).some((p) => p.closed);

/** @param {Document} doc @returns {HTMLElement | null} */
const menuBox = (doc) => doc.querySelector('[data-tb-popover="panes"]');

/**
 * @param {Document} doc @param {string} tag @param {Record<string, string>} attrs @param {string} [text]
 */
function el(doc, tag, attrs, text = '') {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.textContent = text;
  return n;
}

/** @param {Document} doc @param {import('#utils/toolbarPanes.js').PaneEntry} e */
function entryButton(doc, e) {
  const b = el(doc, 'button', { type: 'button', class: 'tb-btn', 'data-panel-entry': e.id });
  b.setAttribute('aria-pressed', String(e.pressed));
  b.setAttribute('aria-label', e.label);
  b.title = `${e.hint} ${e.label}`;
  // The property, not the attribute: app-icon reads `name` when it connects.
  b.append(
    Object.assign(el(doc, 'app-icon', { 'aria-hidden': 'true' }), { name: e.icon }),
    el(doc, 'span', { class: 'tb-text' }, e.label),
    el(doc, 'span', { class: 'tb-hint', 'aria-hidden': 'true' }, e.hint),
  );
  return b;
}

/** Re-render the menu's entries from the panels. @param {Document} [doc] */
export function renderPanelsMenu(doc = document) {
  menuBox(doc)?.replaceChildren(...paneEntries(menuPanels(doc)).map((e) => entryButton(doc, e)));
}

/** Re-render and tell the toolbar a panel closed or reopened. @param {Document} doc */
function changed(doc) {
  renderPanelsMenu(doc);
  doc.dispatchEvent(
    new CustomEvent(PANELS_CLOSED_EVENT, { detail: { closed: anyPanelClosed(doc) } }),
  );
}

/** After the toolbar's next render, focus the `panes` item or the "more" button holding it. @param {Document} doc */
function focusMenuItem(doc) {
  const tb = doc.querySelector('app-toolbar');
  requestAnimationFrame(() => {
    const it = tb?.querySelector(`[data-toolbar-item="${PANES_KEY}"]`);
    const to = it && !it.closest('[hidden]') ? it : tb?.querySelector('[data-tb-more-btn]');
    /** @type {HTMLElement | null | undefined} */ (to)?.focus();
  });
}

/**
 * Choose the panel `id` in the menu: reopen it as a `window` (shown at once,
 * even while the rest are hidden) and focus its move handle, or close it.
 * The menu closes.
 * @param {string} id @param {Document} [doc]
 * @returns {boolean} false when no panel has that id
 */
export function choosePanel(id, doc = document) {
  const p = menuPanels(doc).find((x) => x.panelId === id);
  if (!p) return false;
  const tb = /** @type {MenuToolbar | null} */ (doc.querySelector('app-toolbar'));
  if (tb?.popover === PANES_KEY) tb.popover = '';
  if (!p.closed) {
    closePanel(p, true); // the layer's close listener re-renders and moves focus on
    return true;
  }
  releasePanel(p);
  reopenPanel(p);
  changed(doc);
  requestAnimationFrame(() =>
    /** @type {HTMLElement | null} */ (p.querySelector('[data-fp-handle]'))?.focus(),
  );
  return true;
}

/**
 * Mirror the closed state into the toolbar: show the `panes` item while a
 * panel is closed; once none is, close its menu and drop its tab stop.
 * @param {MenuToolbar} tb
 */
export function syncPanelsMenu(tb) {
  tb.panelsClosed = anyPanelClosed(tb.ownerDocument);
  if (tb.panelsClosed) return;
  if (tb.popover === PANES_KEY) tb.popover = '';
  if (tb.focusKey === PANES_KEY) tb.focusKey = '';
}

/**
 * Wire the Panels_Menu for the panels in `layer`: entry clicks, and a
 * re-render (and a focus hand-off after a keyboard close) on every close.
 * @param {HTMLElement} layer
 */
export function bindPanelsMenu(layer) {
  const doc = layer.ownerDocument;
  layer.addEventListener('close', (e) => {
    if (/** @type {Element} */ (e.target).localName !== 'floating-panel') return;
    changed(doc);
    if (/** @type {CustomEvent} */ (e).detail?.keyboard) focusMenuItem(doc);
  });
  menuBox(doc)?.addEventListener('click', (e) => {
    const b = /** @type {Element} */ (e.target).closest('[data-panel-entry]');
    if (b) choosePanel(/** @type {HTMLElement} */ (b).dataset.panelEntry ?? '', doc);
  });
  renderPanelsMenu(doc);
}
