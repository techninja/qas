/**
 * Hide_All_Toggle (canvas-first-ui Req 3.14–3.16): hide every default-view
 * Floating_Panel and the Developer_Drawer at once, and show them again in
 * their previous Panel_State and position, reopening the drawer when it was
 * open. Offered as the Toolbar `panels` toggle and the `H` key.
 *
 * `hideAllPanels` and `showAllPanels` are pure; `toggleAllPanels` applies
 * them by setting `hidden` on each `<floating-panel>` (the states and
 * positions are untouched while hidden) and closing or reopening the drawer.
 * The hidden flag lives for the session only, so a reload shows the panels
 * (design § 6). Re-exported by sandboxPanels.js.
 *
 * A closed panel (task 29.3, Req 40.4, 40.6) is no part of the hide: it
 * stays closed when the panels show again, and the Panels_Menu reopens it
 * at once even while the rest are hidden (`releasePanel`).
 * @module pages/sandbox/sandboxPanelsHide
 */
import { relayout } from '#molecules/floating-panel/floatingPanelPlace.js';

/**
 * @typedef {{ id: string, state: string, x: number, y: number, dock: string, h: number }} PanelSnap
 * @typedef {{ records: PanelSnap[], drawerOpen: boolean }} HiddenSet
 */

/** Fired on the document after every toggle, `detail: { hidden }`. */
export const HIDE_ALL_EVENT = 'panelshiddenchange';

/**
 * Hide every panel: the records to restore and the drawer's open state.
 * @param {PanelSnap[]} records @param {boolean} drawerOpen
 * @returns {{ hidden: true, saved: HiddenSet }}
 */
export function hideAllPanels(records, drawerOpen) {
  const saved = { records: records.map((r) => ({ ...r })), drawerOpen: Boolean(drawerOpen) };
  return { hidden: true, saved };
}

/**
 * Show every panel again: the saved records and the drawer's open state.
 * @param {HiddenSet} saved
 * @returns {{ hidden: false, records: PanelSnap[], drawerOpen: boolean }}
 */
export function showAllPanels(saved) {
  return {
    hidden: false,
    records: saved.records.map((r) => ({ ...r })),
    drawerOpen: saved.drawerOpen,
  };
}

/** @typedef {import('#molecules/floating-panel/floatingPanelPlace.js').PanelHost} PanelHost */

/** The panels hidden by the toggle and what to restore, or null while shown. */
let hiddenSet = /** @type {{ panels: PanelHost[], saved: HiddenSet } | null} */ (null);

/** True while the Hide_All_Toggle hides the panels. */
export const panelsHidden = () => hiddenSet !== null;

/** @param {PanelHost} p @returns {PanelSnap} */
const snap = (p) => ({ id: p.panelId, state: p.state, x: p.x, y: p.y, dock: p.dock, h: p.h });

/**
 * Hide the shown panels in `#panelLayer` and the open Developer_Drawer, or
 * show what the last call hid.
 * @param {Document} [doc]
 * @returns {boolean} true when the panels are now hidden
 */
export function toggleAllPanels(doc = document) {
  const drawer = /** @type {(HTMLElement & { open: boolean }) | null} */ (
    doc.getElementById('developerDrawer')
  );
  if (!hiddenSet) {
    const all = /** @type {PanelHost[]} */ ([
      ...doc.querySelectorAll('#panelLayer > floating-panel'),
    ]);
    const panels = all.filter((p) => !p.hidden && !p.closed);
    hiddenSet = { panels, saved: hideAllPanels(panels.map(snap), Boolean(drawer?.open)).saved };
    panels.forEach((p) => (p.hidden = true));
    if (drawer?.open) drawer.open = false;
  } else {
    const { panels, saved } = hiddenSet;
    const { records, drawerOpen } = showAllPanels(saved);
    hiddenSet = null;
    panels.forEach((p, i) => {
      const { id: _id, ...rec } = records[i];
      Object.assign(p, rec);
      p.hidden = false;
    });
    // The viewport may have changed while hidden: re-clamp and re-dock.
    panels.forEach((p) => relayout(p));
    if (drawer && drawerOpen) drawer.open = true;
  }
  doc.dispatchEvent(new CustomEvent(HIDE_ALL_EVENT, { detail: { hidden: panelsHidden() } }));
  return panelsHidden();
}

/**
 * Take `panel` out of the current hide and show it (the Panels_Menu reopens
 * a panel closed while the rest were hidden); the others stay hidden.
 * @param {PanelHost} panel
 */
export function releasePanel(panel) {
  const i = hiddenSet?.panels.indexOf(panel) ?? -1;
  if (hiddenSet && i >= 0) {
    hiddenSet.panels.splice(i, 1);
    hiddenSet.saved.records.splice(i, 1);
  }
  panel.hidden = false;
}

/** Elements whose typing must not toggle: text fields and editable content. */
const TEXT_FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * True for an `H` key press that toggles: no modifier (Shift+H stays free),
 * no auto-repeat, focus outside a text field (Req 3.16).
 * @param {KeyboardEvent} e
 */
export function isHideAllKey(e) {
  if (e.key !== 'h' && e.key !== 'H') return false;
  if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented)
    return false;
  const t = /** @type {Element | null} */ (e.target);
  return !(typeof t?.closest === 'function' && t.closest(TEXT_FIELDS));
}

/**
 * Bind the `H` key on `doc`.
 * @param {Document} [doc]
 * @returns {() => void} unbind
 */
export function bindHideAllKey(doc = document) {
  const onKey = (/** @type {KeyboardEvent} */ e) => {
    if (!isHideAllKey(e)) return;
    e.preventDefault();
    toggleAllPanels(doc);
  };
  doc.addEventListener('keydown', onKey);
  return () => doc.removeEventListener('keydown', onKey);
}
