/**
 * Default-view Floating_Panels in #panelLayer (canvas-first-ui Req 3, 5.4,
 * 10.2, 15.2): the Inspector, the species list, the reaction log, and the
 * Energy_Readout. This module defines the panel elements, refreshes the
 * species list and the reaction log when their panel opens and on the
 * page's slow tick, re-places the panels once the shell has its layout and
 * whenever the Toolbar moves (docked panels sit below it), binds the
 * Hide_All_Toggle's `H` key (sandboxPanelsHide.js) and the Panels_Menu that
 * reopens a closed panel (sandboxPanelsMenu.js, task 29.3), and keeps the canvases
 * in the layer and in the Developer_Drawer sized to their boxes when a
 * panel changes state or the drawer opens.
 * @module pages/sandbox/sandboxPanels
 */
import SimState from '#store/SimState.js';
import '#molecules/floating-panel/index.js';
import '#molecules/energy-readout/index.js';
import { relayout } from '#molecules/floating-panel/floatingPanelPlace.js';
import { layoutDock } from '#molecules/floating-panel/floatingPanelDock.js';
import { renderActiveMoleculesPanel, renderReactionLog } from '#sim/ui.js';
import { bindHideAllKey } from '#pages/sandbox/sandboxPanelsHide.js';
import { bindPanelsMenu } from '#pages/sandbox/sandboxPanelsMenu.js';
import { bindNucleusViewPanel } from '#sim/nucleusViewPanel.js';

export {
  hideAllPanels,
  showAllPanels,
  toggleAllPanels,
  panelsHidden,
} from '#pages/sandbox/sandboxPanelsHide.js';

/** `panel-id`s of the default-view keep-set (Req 15.2). */
export const DEFAULT_PANELS = Object.freeze(['inspector', 'species', 'reaction-log', 'energy']);

/** The reaction log as last rendered: its first entry and length. */
const seenLog = { head: /** @type {object | null | undefined} */ (undefined), length: -1 };

/**
 * Render the reaction log when `SimState.reactionLog` changed since the
 * last render (a new entry is unshifted, Clear Log replaces the array).
 * @param {boolean} [force]
 */
export function refreshReactionLog(force = false) {
  const log = SimState.reactionLog;
  const head = log[0] ?? null;
  if (!force && head === seenLog.head && log.length === seenLog.length) return;
  seenLog.head = head;
  seenLog.length = log.length;
  renderReactionLog();
}

/** Slow-tick refresh (~2 Hz from the render loop) of the list panels. */
export function refreshPanels() {
  renderActiveMoleculesPanel();
  refreshReactionLog();
}

/**
 * Size a canvas's drawing buffer to its parent box. A hidden (0 × 0) box
 * keeps the last size so a collapsed panel does not wipe the canvas.
 * @param {HTMLCanvasElement} c
 */
function fitCanvas(c) {
  const p = c.parentElement;
  const w = p?.clientWidth ?? 0;
  const h = p?.clientHeight ?? 0;
  if (!w || !h) return;
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
}

/**
 * Keep every canvas under `root` that matches `selector` sized to its parent
 * box. `resizeCanvases()` sizes them once at boot and on window resize; this
 * also covers a panel changing state, a drawer opening, or a `<details>`
 * opening, which resize the parent only.
 * @param {ParentNode | null} root
 * @param {string} [selector] - Which canvases; a component that sizes its own
 *   canvas (thermo-plot) is left out this way.
 * @returns {ResizeObserver | null}
 */
export function watchCanvases(root, selector = 'canvas') {
  if (!root || typeof ResizeObserver === 'undefined') return null;
  const ro = new ResizeObserver((entries) => {
    for (const e of entries)
      e.target
        .querySelectorAll(':scope > canvas')
        .forEach((c) => c.matches(selector) && fitCanvas(c));
  });
  root.querySelectorAll(selector).forEach((c) => c.parentElement && ro.observe(c.parentElement));
  return ro;
}

/** The Developer_Drawer canvases the page draws at their box size (thermo-plot sizes its own). */
export const DRAWER_CANVASES = '#quarkCanvas, #morseCanvas';

/**
 * Size the Developer_Drawer's quark and Morse canvases to their boxes.
 * Closed, the drawer is `display: none` and they have no box; they resize
 * when the drawer, or their section, opens.
 * @param {HTMLElement | null} [drawer]
 */
export function bindDrawer(drawer = document.getElementById('developerDrawer')) {
  if (!drawer) console.warn('[qas] bindDrawer: no #developerDrawer in the page');
  return watchCanvases(drawer, DRAWER_CANVASES);
}

/**
 * Wire the default-view panels in `layer` (#panelLayer by default).
 * Opening the species panel refreshes the histogram (the job of the former
 * Molecules tab button); opening the reaction log renders it.
 * @param {HTMLElement | null} [layer]
 */
export function bindPanels(layer = document.getElementById('panelLayer')) {
  if (!layer) return;
  layer.addEventListener('statechange', (e) => {
    const panel = /** @type {HTMLElement} */ (e.target);
    if (/** @type {CustomEvent} */ (e).detail?.state === 'bar') return;
    const id = panel.getAttribute('panel-id');
    if (id === 'species') renderActiveMoleculesPanel();
    else if (id === 'reaction-log') refreshReactionLog(true);
  });
  watchCanvases(layer);
  refreshReactionLog(true);
  // x/y of 9999 place a panel at the right/bottom edge; clamp again once the
  // shell has laid out (the first clamp can run before the layer has a size).
  requestAnimationFrame(() =>
    layer.querySelectorAll('floating-panel').forEach((p) => relayout(/** @type {any} */ (p))),
  );
  // Docked panels start below the Toolbar: re-dock when it moves or docks.
  const mount = layer.ownerDocument.getElementById('toolbarMount');
  if (mount && typeof MutationObserver !== 'undefined') {
    const filter = ['style', 'data-docked'];
    new MutationObserver(() => layoutDock(layer)).observe(mount, {
      attributes: true,
      subtree: true,
      attributeFilter: filter,
    });
  }
  bindHideAllKey(layer.ownerDocument);
  bindPanelsMenu(layer);
  bindNucleusViewPanel(layer.ownerDocument);
}
