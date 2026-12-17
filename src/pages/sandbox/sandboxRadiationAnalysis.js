/**
 * The Radiation_Analysis toggle on the sandbox page (subatomic-expansion task
 * 13.17; Req 44.1, 44.7; design Component 26 "Panel", OD26): the Radiation
 * group's `analysis` item (`toolbarRadiation.js`) opens and closes the
 * Radiation_Analysis Floating_Panel.
 *
 * - Open: a `<floating-panel panel-id="radiation-analysis">` holding a
 *   `<radiation-analysis>` is added to #panelLayer, as a `window` at the
 *   top left below the Toolbar, or where `ui.panel.radiation-analysis` last
 *   had it; a record closed last time reopens as a `window` (its `closed`
 *   flag cleared before the panel restores it). It starts closed on every load.
 * - Close: the toggle, or the panel's own close button (and the
 *   Panels_Menu while it lists the open panel), closes it (`closePanel`),
 *   and the panel and its content are removed, so nothing of the analysis
 *   runs while it is closed. A keyboard close hands focus to the toggle, or
 *   to the "more" button holding it. Its `close` does not reach the
 *   Panels_Menu, which reopens only the default-view panels.
 * - Every `<app-toolbar>`'s `analysisOpen` gives the toggle its `aria-pressed`.
 * - Track inspection (task 13.22): `tracksShown` tells the track tap that
 *   the panel is in its Tracks mode, and `showTracks` opens it there for a
 *   pick in the Cloud_Chamber_View (sandboxTrackPick.js).
 * The analysis sends no Command of its own (Req 44.6).
 * @module pages/sandbox/sandboxRadiationAnalysis
 */
import '#molecules/floating-panel/index.js';
import '#organisms/radiation-analysis/index.js';
import { closePanel } from '#molecules/floating-panel/floatingPanelPlace.js';
import { REOPEN_STATE, loadPanel, savePanel } from '#utils/panelState.js';
import { releasePanel } from '#pages/sandbox/sandboxPanelsHide.js';
import { setTrackPanel } from '#pages/sandbox/sandboxTrackPick.js';

/** The toolbar item key and its `toolbar-action`, and the panel's `panel-id`. */
export const ANALYSIS_ACTION = 'analysis';
export const ANALYSIS_PANEL_ID = 'radiation-analysis';
/** The panel's track inspection mode (radiationAnalysisModes.js). */
export const TRACKS_MODE = 'tracks';
/**
 * The panel's markup on open: parsed, as index.html's panels are, so the
 * Floating_Panel takes its attributes as it upgrades. Constants only.
 */
const MARKUP =
  `<floating-panel panel-id="${ANALYSIS_PANEL_ID}" label="Radiation analysis" icon="analysis"` +
  ` closable state="window" x="8" y="66" style="--fp-width: 23rem"` +
  ` reopen-hint="the toolbar's Analysis button in the Radiation group">` +
  '<radiation-analysis></radiation-analysis></floating-panel>';

/** @typedef {import('#molecules/floating-panel/floatingPanelPlace.js').PanelHost} PanelHost */

/** The open panel, or null. @param {Document} [doc] @returns {PanelHost | null} */
export const analysisPanel = (doc = document) =>
  doc.querySelector(`#panelLayer > floating-panel[panel-id="${ANALYSIS_PANEL_ID}"]`);

/**
 * Mirror the open state into every `<app-toolbar>` of `doc` (only a changed value is written).
 * @param {Document} [doc]
 */
export function syncAnalysis(doc = document) {
  const on = analysisPanel(doc) !== null;
  for (const el of doc.querySelectorAll('app-toolbar')) {
    const tb = /** @type {HTMLElement & { analysisOpen?: boolean }} */ (el);
    if (tb.analysisOpen !== on) tb.analysisOpen = on;
  }
  return on;
}

/** After the toolbar's next render, focus the toggle or the "more" button holding it. @param {Document} doc */
function focusToggle(doc) {
  requestAnimationFrame(() => {
    const tb = doc.querySelector('app-toolbar');
    const it = tb?.querySelector(`[data-toolbar-item="${ANALYSIS_ACTION}"]`);
    const to = it && !it.closest('[hidden]') ? it : tb?.querySelector('[data-tb-more-btn]');
    /** @type {HTMLElement | null | undefined} */ (to)?.focus();
  });
}

/** The panel closed: remove it and its content. @param {Event} e */
function onClose(e) {
  const p = /** @type {PanelHost} */ (e.currentTarget);
  e.stopPropagation(); // not a Panels_Menu panel: its own toggle reopens it
  const doc = p.ownerDocument;
  releasePanel(p); // out of a Hide_All
  p.remove();
  syncAnalysis(doc);
  if (/** @type {CustomEvent} */ (e).detail?.keyboard) focusToggle(doc);
}

/**
 * Open the panel (or return the open one); null without a #panelLayer.
 * @param {Document} [doc]
 */
export function openAnalysis(doc = document) {
  const open = analysisPanel(doc);
  const layer = doc.getElementById('panelLayer');
  if (open || !layer) return open;
  // Closed last time: the panel restores its record as it connects, so open the record first.
  const rec = loadPanel(ANALYSIS_PANEL_ID, { state: REOPEN_STATE, x: 8, y: 66 });
  if (rec.closed) savePanel(ANALYSIS_PANEL_ID, { ...rec, state: REOPEN_STATE, closed: false });
  layer.insertAdjacentHTML('beforeend', MARKUP);
  const p = /** @type {PanelHost} */ (layer.lastElementChild);
  p.addEventListener('close', onClose);
  syncAnalysis(doc);
  return p;
}

/** Close the open panel; false when none is open. @param {Document} [doc] @param {boolean} [keyboard] */
export function closeAnalysis(doc = document, keyboard = false) {
  const p = analysisPanel(doc);
  if (p) closePanel(p, keyboard);
  return p !== null;
}

/** The open panel's content, or null. @param {Document} [doc] @returns {any} */
const analysisContent = (doc = document) => analysisPanel(doc)?.querySelector('radiation-analysis') ?? null; // prettier-ignore

/** True while the panel is open in its Tracks mode (a tap picks a track, task 13.22). @param {Document} [doc] */
export const tracksShown = (doc = document) => analysisContent(doc)?.mode === TRACKS_MODE;

/**
 * Open the panel in its Tracks mode, out of its bar state: a pick in the
 * Cloud_Chamber_View opens its details (task 13.22). @param {Document} [doc]
 */
export function showTracks(doc = document) {
  const p = openAnalysis(doc);
  if (p && /** @type {any} */ (p).state === 'bar') /** @type {any} */ (p).state = REOPEN_STATE;
  const el = analysisContent(doc);
  if (el && el.mode !== TRACKS_MODE) el.mode = TRACKS_MODE;
  return el;
}

/** Open or close the panel; returns whether it is open now. @param {Document} [doc] */
export function toggleAnalysis(doc = document) {
  if (!closeAnalysis(doc)) openAnalysis(doc);
  return analysisPanel(doc) !== null;
}

/** Bind the toggle: the toolbar's `analysis` action. Returns the unbind. @param {Document} [doc] */
export function bindRadiationAnalysis(doc = document) {
  const onAction = (/** @type {Event} */ e) => {
    if (/** @type {CustomEvent} */ (e).detail?.action === ANALYSIS_ACTION) toggleAnalysis(doc);
  };
  doc.addEventListener('toolbar-action', onAction);
  setTrackPanel({ shown: () => tracksShown(doc), show: () => void showTracks(doc) });
  syncAnalysis(doc);
  return () => {
    doc.removeEventListener('toolbar-action', onAction);
    setTrackPanel({ shown: () => false, show: () => {} });
  };
}
