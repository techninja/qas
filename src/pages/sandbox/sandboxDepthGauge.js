/**
 * Mount the focal-depth gauge (canvas-first-ui task 14.2) over the sim
 * canvas, in #canvasContainer beside the sim-hud. The gauge shows itself in
 * the 3D view only and writes the view settings only.
 * @module pages/sandbox/sandboxDepthGauge
 */
import '#molecules/focal-depth-gauge/index.js';

/** Append one `<focal-depth-gauge>` to #canvasContainer. @returns {boolean} whether one is mounted */
export function mountDepthGauge(doc = globalThis.document) {
  const cont = doc?.getElementById('canvasContainer');
  if (!cont) return false;
  if (!cont.querySelector('focal-depth-gauge')) cont.append(doc.createElement('focal-depth-gauge'));
  return true;
}
