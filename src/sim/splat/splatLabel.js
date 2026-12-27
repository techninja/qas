/**
 * The illustrative label of the orbital clouds (Req 21.5, 30.19): one
 * `<orbital-label>` corner tag in the drawing canvas's container, shown
 * while a Splat_Renderer (WebGPU or Canvas fallback) is alive, naming the
 * Cloud_Mode drawn ("Orbitals + density: illustrative (classical kernel)"
 * in the default Combined_Mode, task 23.5) and, in the textbook Lobe_Style,
 * the textbook shape ("Orbitals (textbook shape): illustrative", task 25.1).
 * @module sim/splat/splatLabel
 */
import '#atoms/orbital-label/index.js';
import { CLOUD_MODES, DEFAULT_CLOUD_MODE } from '#sim/splat/splatMixtures.js';
import { lobeStyleOf } from '#sim/splat/splatLobeStyle.js';

/**
 * Show the label over `canvas`; returns the function that removes it (only
 * a label this call added is removed).
 * @param {HTMLCanvasElement} canvas
 * @returns {() => void}
 */
export function mountLabel(canvas) {
  const host = canvas.parentElement;
  if (!host || host.querySelector('orbital-label')) return () => {};
  const el = document.createElement('orbital-label');
  host.append(el);
  return () => el.remove();
}

/**
 * Point the label over `canvas` (if any) at Cloud_Mode `mode` and Lobe_Style
 * `style` (each the default when unknown; task 25.1); a no-op when it already
 * shows them.
 * @param {HTMLCanvasElement} canvas @param {string | undefined} mode @param {string} [style]
 */
export function labelMode(canvas, mode, style) {
  const el = /** @type {any} */ (canvas.parentElement?.querySelector('orbital-label'));
  const m = mode && CLOUD_MODES.includes(mode) ? mode : DEFAULT_CLOUD_MODE;
  const s = lobeStyleOf(style);
  if (el && el.mode !== m) el.mode = m;
  if (el && el.lobeStyle !== s) el.lobeStyle = s;
}
