/**
 * Sandbox toolbar binding (task 9.2): runs each `<app-toolbar>`
 * `toolbar-action` through the handler the retired #legacyToolbar and
 * header buttons ran, and mirrors the paused, audio (and the Audio_Arm,
 * sandboxAudio.js, task 32.1), drawer, and Cloud_Mode state back into the
 * toolbar. The Fullscreen_Toggle has its own binding
 * (`#pages/sandbox/sandboxFullscreen.js`, task 19.9).
 *
 * The Lab button is bound by `bindLabGallery` (`#sim/labGalleryBind.js`)
 * and the spawn popover's controls keep their legacy ids, so their own
 * bindings in sandboxEventsField.js and sandboxEventsSpawn.js still apply.
 * The Tools (the grab Tools and the Slingshot) select inside the toolbar
 * through `trapTool.selectTool`; the binding gives the toolbar the pointer's
 * Trap tool (`pointerTrapTool()`, which starts on the persisted `ui.tool` or
 * the Device_Default_Tool), so a Tool chosen in the toolbar is the one the
 * next press on an atom uses. It also gives the toolbar the Primary_Pointer
 * read once (`devicePointer`, Req 28.7): whether it is fine, for the
 * Toolbar_Labels default (Req 38.1), and the Device_Default_Tool the
 * Tool_Chip returns to (`default-tool`, Req 38.17, 38.18; task 29.1). It
 * shows the Panels_Menu item while a panel is closed (sandboxPanelsMenu.js,
 * task 29.3).
 * @module pages/sandbox/sandboxEventsToolbar
 */
import '#organisms/app-toolbar/index.js';
import { chipTap } from '#organisms/app-toolbar/appToolbarChip.js';
import SimState from '#store/SimState.js';
import { resetExperiment } from '#sim/experiments.js';
import { wasmControls } from '#sim/wasmBridgeControls.js';
import { applyStep } from '#molecules/physics-controls/physicsControlsRun.js';
import { coolBath, heatShock, togglePause } from '#pages/sandbox/sandboxEventsControls.js';
import { audioArmed, toggleAudio } from '#pages/sandbox/sandboxAudio.js';
import { fireSpark } from '#pages/sandbox/sandboxEventsField.js';
import { clearAll } from '#pages/sandbox/sandboxEventsSpawn.js';
import { devicePointer, pointerTrapTool } from '#pages/sandbox/sandboxFieldPointer.js';
import { fitView } from '#pages/sandbox/sandboxFieldFit.js';
import { HIDE_ALL_EVENT, panelsHidden, toggleAllPanels } from '#pages/sandbox/sandboxPanelsHide.js';
import {
  PANELS_CLOSED_EVENT,
  renderPanelsMenu,
  syncPanelsMenu,
} from '#pages/sandbox/sandboxPanelsMenu.js';
import { bindFullscreen, toggleFullscreen } from '#pages/sandbox/sandboxFullscreen.js';
import { cloudMode, cycleCloudMode } from '#pages/sandbox/sandboxCloudMode.js';
import { bindEdit, syncUndo, undoLastEdit } from '#pages/sandbox/sandboxEdit.js';

/** How often the toolbar re-reads SimState.paused and audioEnabled, ms. */
export const SYNC_MS = 250;

/**
 * @typedef {HTMLElement & { paused: boolean, audio: boolean, audioArmed: boolean,
 *   drawerOpen: boolean, panelsHidden: boolean, drawer: string, fullscreen: boolean,
 *   fullscreenSupported: boolean, cloudMode: string }} ToolbarEl
 */

/** @param {ToolbarEl} tb */
const drawerOf = (tb) =>
  /** @type {(HTMLElement & { open?: boolean }) | null} */ (
    tb.drawer ? tb.ownerDocument.getElementById(tb.drawer) : null
  );

/**
 * Toolbar action → handler. `lab` and `spawn` are handled by the Lab_Gallery
 * binding and the toolbar popover; `autohide` and `labels` inside the toolbar.
 * @type {Record<string, (tb: ToolbarEl) => void>}
 */
export const TOOLBAR_ACTIONS = {
  /** Fit_View (Req 38.14): the Zoom_Fit, centred on the box. */
  fit: () => fitView(),
  /** Tool_Chip tap: the Device_Default_Tool, or the bar while it is active (Req 38.17, 38.18). */
  'default-tool': (tb) => chipTap(tb, devicePointer().tool),
  hot: () => heatShock(),
  cold: () => coolBath(),
  spark: () => fireSpark(),
  reset: () => {
    if (!resetExperiment()) console.warn('[qas] reset: no catalog scene loaded');
  },
  clear: () => clearAll(),
  audio: () => toggleAudio(),
  pause: () => togglePause(),
  /** Single step, as the physics-controls step button (only while paused). */
  step: () => {
    const r = applyStep(wasmControls());
    if (r.error) console.warn('[qas] step:', r.error);
  },
  /**
   * Open or close the Developer_Drawer: the `drawer` id, a `<developer-drawer>`
   * (or any element with an `open` property and a `toggle` event, as a <details>).
   */
  developer: (tb) => {
    const d = drawerOf(tb);
    if (d) d.open = !d.open;
    else console.warn('[qas] developer drawer not found:', tb.drawer);
  },
  /** Hide_All_Toggle (Req 3.14–3.16): hide or show every panel and the drawer. */
  panels: (tb) => void toggleAllPanels(tb.ownerDocument),
  /** Panels_Menu (Req 40.5): the toolbar opened it; list the panels as they are now. */
  panes: (tb) => renderPanelsMenu(tb.ownerDocument),
  /** Fullscreen_Toggle (Req 25.3, 25.4): run inside the click, for the user activation. */
  fullscreen: (tb) => void toggleFullscreen(tb),
  /** Cloud_Mode button (Req 31.25): Combined → Orbitals → Density, mirrored into the drawer's switch. */
  clouds: (tb) => void cycleCloudMode(tb.ownerDocument),
  /** Edit_Undo (Req 37.9): undo the last add or erase (sandboxEdit.js). */
  undo: () => void undoLastEdit(),
};

/** Mirror SimState, the drawer, the Hide_All_Toggle, and closed panels into the toolbar (unchanged values do not re-render). @param {ToolbarEl} tb */
export function syncToolbar(tb) {
  tb.paused = Boolean(SimState.paused);
  tb.audio = Boolean(SimState.audioEnabled);
  tb.audioArmed = audioArmed(); // the armed face until the first gesture starts audio (Req 42.7)
  tb.drawerOpen = Boolean(drawerOf(tb)?.open);
  tb.panelsHidden = panelsHidden();
  syncPanelsMenu(/** @type {any} */ (tb));
  tb.cloudMode = cloudMode();
  syncUndo(); // a scene load, reset, or clear leaves nothing to undo
}

/**
 * Bind the page's `<app-toolbar>`.
 * @param {Document} [doc]
 * @returns {boolean} false when the toolbar is missing
 */
export function bindToolbar(doc = document) {
  const tb = /** @type {ToolbarEl | null} */ (doc.querySelector('app-toolbar'));
  if (!tb) {
    console.warn('[qas] bindToolbar: no <app-toolbar> in the page');
    return false;
  }
  // One Trap tool for the page: the toolbar selects the Tool the pointer grabs with.
  const { fine, tool } = devicePointer();
  Object.assign(tb, { trapTool: pointerTrapTool(), pointerFine: fine, defaultTool: tool });
  bindEdit(tb); // Edit_Undo records the adds and erases and enables Undo (task 30.2)
  tb.addEventListener('toolbar-action', (e) => {
    TOOLBAR_ACTIONS[/** @type {CustomEvent} */ (e).detail.action]?.(tb);
    syncToolbar(tb);
  });
  drawerOf(tb)?.addEventListener('toggle', () => syncToolbar(tb));
  for (const ev of [HIDE_ALL_EVENT, PANELS_CLOSED_EVENT])
    doc.addEventListener(ev, () => syncToolbar(tb));
  // Shown only with the Fullscreen API; its face follows every change event (Req 25).
  bindFullscreen(tb);
  syncToolbar(tb);
  // Pause also changes from the physics debug console and pauseAt.
  setInterval(() => syncToolbar(tb), SYNC_MS);
  return true;
}
