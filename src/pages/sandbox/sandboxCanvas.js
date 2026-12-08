/**
 * Sandbox canvas sizing (split from sandbox-view.js): size the simulation,
 * quark, and Morse canvases to their boxes, keep the simulation canvas
 * sized with #canvasContainer (Req 1.6) and framed at the Zoom_Fit (Req
 * 36.12), and mount the sim/render rate HUD over it. The orbital clouds
 * canvas behind #simCanvas follows its size in the redraw (sandboxOrbitals.js).
 * @module pages/sandbox/sandboxCanvas
 */

import { renderSimulation } from '#sim/renderer.js';
import { refit, watchDock } from '#pages/sandbox/sandboxFieldFit.js';

/** Mount the sim/render rate HUD over the canvas (task 24.7). */
export function mountHud() {
  const cont = document.getElementById('canvasContainer');
  if (cont && !cont.querySelector('sim-hud')) cont.append(document.createElement('sim-hud'));
}

/** Size the canvases to their boxes. @returns {boolean} whether the sim canvas changed size */
export function resizeCanvases() {
  const cont = document.getElementById('canvasContainer'),
    sim = document.getElementById('simCanvas');
  let changed = false;
  if (cont && sim) {
    const [w, h] = [cont.clientWidth || 720, cont.clientHeight || 460];
    // Assigning a canvas size clears it, so only a changed size is written.
    if ((changed = sim.width !== w || sim.height !== h)) {
      [sim.width, sim.height] = [w, h];
      console.log('[qas] simCanvas sized:', sim.width, 'x', sim.height);
    }
  } else {
    console.warn('[qas] resizeCanvases: missing cont or sim', { cont, sim });
  }
  for (const [id, w, h] of [
    ['quarkCanvas', 300, 176],
    ['morseCanvas', 300, 192],
  ]) {
    const c = document.getElementById(id);
    if (c?.parentElement)
      [c.width, c.height] = [c.parentElement.clientWidth || w, c.parentElement.clientHeight || h];
  }
  return changed;
}

/**
 * Resize the canvas with #canvasContainer (Req 1.6) and keep the Zoom_Fit
 * framing it (Req 36.12). A ResizeObserver callback runs after layout and
 * before paint, and the resized (cleared) canvas is refitted
 * (`sandboxFieldFit.js` `refit`: the Fit_Rect, the Zoom_Fit, the Camera)
 * and redrawn there, so the frame that shows the new size shows the scene
 * framed for it. A window resize, an orientation change, fullscreen and the
 * header collapse all resize the container; it also catches container
 * changes a window `resize` misses. Without ResizeObserver, the window
 * `resize` event. A docked panel overlays the canvas without resizing it,
 * so `watchDock` refits on a dock, undock or close. The page's first fit
 * runs here. `redraw` is the page frame (sandbox-view.js: the
 * Canvas_Renderer and the orbital clouds layer, which matches its canvas to
 * #simCanvas and redraws it in the same call).
 * @param {() => unknown} [redraw]
 */
export function watchResize(redraw = renderSimulation) {
  const cont = document.getElementById('canvasContainer');
  const onResize = () => resizeCanvases() && (refit(), redraw());
  if (cont && typeof ResizeObserver !== 'undefined') new ResizeObserver(onResize).observe(cont);
  else window.addEventListener('resize', onResize);
  watchDock(redraw);
  refit();
}
