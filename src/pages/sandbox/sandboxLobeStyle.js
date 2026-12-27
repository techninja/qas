/**
 * The Lobe_Style switch of the orbital clouds (canvas-first-ui task 25.1;
 * Req 32.1, 32.2, 32.10–32.12; design §25): Faithful (the default, the
 * measured |ψ|² eggs) or Textbook (the classic teardrops). The Lobe_Style
 * lives in `SimState.view.lobeStyle`, so `persistView` writes it to `ui.view`
 * on the page's slow tick and `restoreView` brings it back on load (an absent
 * or unknown value gives Faithful). The orbital layer passes it to the
 * Splat_Renderer every frame (`sandboxOrbitals.js`), which draws it in
 * Orbitals_Mode and Combined_Mode and points the illustrative label at it;
 * Density_Mode does not change.
 *
 * One control shows and sets it: the two radios `#lobeStyleSwitch` beside
 * the Cloud_Mode radios in the Developer_Drawer's render toggles, bound with
 * them (`bindCloudMode`, sandboxCloudMode.js). View-only: nothing here sends
 * a Command.
 * @module pages/sandbox/sandboxLobeStyle
 */
import { viewSettings } from '#sim/renderView.js';
import { lobeStyleOf } from '#sim/splat/splatLobeStyle.js';

/** @typedef {import('#sim/splat/splatLobeStyle.js').LobeStyle} LobeStyle */

/** Id of the Developer_Drawer's Lobe_Style radio group. */
export const STYLE_SWITCH_ID = 'lobeStyleSwitch';
/** Name of the switch's radio inputs (their values are the Lobe_Styles). */
export const STYLE_SWITCH_NAME = 'lobeStyle';

/** The Lobe_Style the page draws. */
export const lobeStyle = () => lobeStyleOf(viewSettings().lobeStyle);

/**
 * Mirror the Lobe_Style into the drawer's radios.
 * @param {Document | null} [doc]
 * @returns {LobeStyle} the style
 */
export function syncLobeStyle(doc = globalThis.document ?? null) {
  const s = lobeStyle();
  doc?.querySelectorAll(`#${STYLE_SWITCH_ID} input[name="${STYLE_SWITCH_NAME}"]`).forEach((el) => {
    const input = /** @type {HTMLInputElement} */ (el);
    input.checked = input.value === s;
  });
  return s;
}

/**
 * Set the Lobe_Style (an unknown value sets the default) and mirror it.
 * @param {unknown} style @param {Document | null} [doc]
 */
export function setLobeStyle(style, doc = globalThis.document ?? null) {
  viewSettings().lobeStyle = lobeStyleOf(style);
  return syncLobeStyle(doc);
}

/**
 * Bind the drawer's switch: a checked radio sets its style. Starts it on the
 * restored style.
 * @param {Document} [doc]
 * @returns {boolean} false when the switch is missing
 */
export function bindLobeStyle(doc = document) {
  const box = doc.getElementById(STYLE_SWITCH_ID);
  if (!box) return false;
  box.addEventListener('change', (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t?.name === STYLE_SWITCH_NAME && t.checked) setLobeStyle(t.value, doc);
  });
  syncLobeStyle(doc);
  return true;
}
