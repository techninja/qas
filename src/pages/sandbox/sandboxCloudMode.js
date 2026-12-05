/**
 * The Cloud_Mode switch of the orbital clouds (canvas-first-ui tasks 21.5
 * and 23.5; Req 30.24, 31.21–31.25; design §23, §24): Combined (the
 * default), Orbitals or Density. The Cloud_Mode lives in
 * `SimState.view.cloudMode`, so `persistView` writes it to `ui.view` on the
 * page's slow tick and `restoreView` brings it back on load (an absent or
 * unknown value gives Combined, the default; a stored Orbitals or Density
 * stays). The orbital layer passes it to the Splat_Renderer every frame
 * (`sandboxOrbitals.js`), which also points the illustrative label at the
 * mode it draws.
 *
 * Two controls show and set it: the three radios in the Developer_Drawer's
 * render toggles (`#cloudModeSwitch`, bound here) and the Toolbar's `clouds`
 * button (`cycleCloudMode`, sandboxEventsToolbar.js: Combined → Orbitals →
 * Density → Combined). `setCloudMode` mirrors the mode into both. View-only:
 * nothing here sends a Command.
 * @module pages/sandbox/sandboxCloudMode
 */
import { viewSettings } from '#sim/renderView.js';
import { cloudModeOf, nextCloudMode } from '#sim/splat/splatCloudMode.js';
import { bindLobeStyle } from '#pages/sandbox/sandboxLobeStyle.js';

/** @typedef {import('#sim/splat/splatCloudMode.js').CloudMode} CloudMode */

/** Id of the Developer_Drawer's Cloud_Mode radio group. */
export const SWITCH_ID = 'cloudModeSwitch';
/** Name of the switch's radio inputs (their values are the Cloud_Modes). */
export const SWITCH_NAME = 'cloudMode';

/** The Cloud_Mode the page draws. */
export const cloudMode = () => cloudModeOf(viewSettings().cloudMode);

/**
 * Mirror the Cloud_Mode into the drawer's radios and every `<app-toolbar>`.
 * @param {Document | null} [doc]
 * @returns {CloudMode} the mode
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

/** Step to the next Cloud_Mode, Combined → Orbitals → Density → Combined (the Toolbar button). @param {Document | null} [doc] */
export const cycleCloudMode = (doc = globalThis.document ?? null) =>
  setCloudMode(nextCloudMode(cloudMode()), doc);

/**
 * Bind the drawer's switch: a checked radio sets its mode. Starts it on the
 * restored mode. The Lobe_Style radios beside it are bound too
 * (sandboxLobeStyle.js, task 25.1).
 * @param {Document} [doc]
 * @returns {boolean} false when the switch is missing
 */
export function bindCloudMode(doc = document) {
  bindLobeStyle(doc);
  const box = doc.getElementById(SWITCH_ID);
  if (!box) return false;
  box.addEventListener('change', (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t?.name === SWITCH_NAME && t.checked) setCloudMode(t.value, doc);
  });
  syncCloudMode(doc);
  return true;
}
