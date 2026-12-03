/**
 * The illustrative label of the orbital clouds (Req 21.5): one
 * `<orbital-label>` corner tag in the drawing canvas's container, shown
 * while a Splat_Renderer (WebGPU or Canvas fallback) is alive.
 * @module sim/splat/splatLabel
 */
import '#atoms/orbital-label/index.js';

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
