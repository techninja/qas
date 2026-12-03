/**
 * The Density / Orbitals switch of the orbital clouds (canvas-first-ui task
 * 21.5; Req 30.14, 30.24; design §23). The Cloud_Mode lives in
 * `SimState.view.cloudMode`, so `persistView` writes it to `ui.view` on the
 * page's slow tick and `restoreView` brings it back on load (an unknown
 * value gives Orbitals, the default). The orbital layer passes it to the
 * Splat_Renderer every frame (`sandboxOrbitals.js`), which also points the
 * illustrative label at the mode it draws.
 *
 * Two controls show and set it: the radio pair in the Developer_Drawer's
 * render toggles (`#cloudModeSwitch`, bound here) and the Toolbar's `clouds`
 * button (`toggleCloudMode`, sandboxEventsToolbar.js). `setCloudMode`
 * mirrors the mode into both. View-only: nothing here sends a Command.
 * @module pages/sandbox/sandboxCloudMode
 */
import { viewSettings } from '#sim/renderView.js';
import { cloudModeOf } from '#sim/splat/splatCloudMode.js';

/** Id of the Developer_Drawer's Density / Orbitals radio group. */
export const SWITCH_ID = 'cloudModeSwitch';
/** Name of the switch's radio inputs (their values are the Cloud_Modes). */
export const SWITCH_NAME = 'cloudMode';

/** The Cloud_Mode the page draws. */
export const cloudMode = () => cloudModeOf(viewSettings().cloudMode);

/**
 * Mirror the Cloud_Mode into the drawer's radios and every `<app-toolbar>`.
 * @param {Document | null} [doc]
 * @returns {'density' | 'orbitals'} the mode
 */
export function syncCloudMode(doc = globalThis.document ?? null) {
  const m = cloudMode();
  doc?.querySelectorAll(`#${SWITCH_ID} input[name="${SWITCH_NAME}"]`).forEach((el) => {
    const input = /** @type {HTMLInputElement} */ (el);
    input.checked = input.value === m;
  });
  doc?.querySelectorAll('app-toolbar').forEach((el) => {
    const tb = /** @type {HTMLElement & { cloudMode?: string }} */ (el);
    if (tb.cloudMode !== m) tb.cloudMode = m;
  });
  return m;
}

/**
 * Set the Cloud_Mode (an unknown value sets the default) and mirror it.
 * @param {unknown} mode @param {Document | null} [doc]
 */
export function setCloudMode(mode, doc = globalThis.document ?? null) {
  viewSettings().cloudMode = cloudModeOf(mode);
  return syncCloudMode(doc);
}

/** Switch Orbitals ↔ Density (the Toolbar button). @param {Document | null} [doc] */
export const toggleCloudMode = (doc = globalThis.document ?? null) =>
  setCloudMode(cloudMode() === 'orbitals' ? 'density' : 'orbitals', doc);

/**
 * Bind the drawer's switch: a checked radio sets its mode. Starts it on the
 * restored mode.
 * @param {Document} [doc]
 * @returns {boolean} false when the switch is missing
 */
export function bindCloudMode(doc = document) {
  const box = doc.getElementById(SWITCH_ID);
  if (!box) return false;
  box.addEventListener('change', (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t?.name === SWITCH_NAME && t.checked) setCloudMode(t.value, doc);
  });
  syncCloudMode(doc);
  return true;
}
