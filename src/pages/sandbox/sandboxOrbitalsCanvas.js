/**
 * Canvases of the orbital clouds layer (split from sandboxOrbitals.js, task
 * 15.2): one canvas per splat renderer, just behind #simCanvas at its size,
 * with z-index −1 inside the isolated #appShell (so it paints over the page
 * background and under #simCanvas) and no pointer events (so presses and
 * `pickAtom` stay on #simCanvas), and the illustrative label's mount.
 * @module pages/sandbox/sandboxOrbitalsCanvas
 */
import { labelMode, mountLabel } from '#sim/splat/splatLabel.js';

/** @typedef {Awaited<ReturnType<typeof import('#sim/splat/splatRenderer.js').createSplatRenderer>>} SplatRenderer */
/** A splat renderer and its canvas. @typedef {{ r: SplatRenderer, c: HTMLCanvasElement }} Layer */
/**
 * The options of `createOrbitalLayer` (sandboxOrbitals.js).
 * @typedef {object} OrbitalLayerOptions
 * @property {HTMLCanvasElement} sim  the Canvas_Renderer's canvas (#simCanvas)
 * @property {typeof import('#sim/splat/splatRenderer.js').createSplatRenderer} [create]
 * @property {() => void} [render]  the Canvas_Renderer frame (default `renderSimulation`)
 * @property {() => any} [snapshot]  the newest decoded Snapshot (default the Sim_Worker's)
 * @property {() => any} [view]  the view the frame drew (default `lastView`)
 * @property {() => string | undefined} [cloudMode]  the Cloud_Mode (default `SimState.view.cloudMode`)
 * @property {() => string | undefined} [lobeStyle]  the Lobe_Style (default `SimState.view.lobeStyle`)
 * @property {any} [gpu]  inject or, with undefined, hide `navigator.gpu`
 * @property {(msg: string) => void} [log]  the device-loss and glow notes (default console.warn)
 * @property {import('#sim/splat/splatLodBudget.js').LodBudgetConfig} [lodBudget]  the
 *   Canvas_LOD budget (default `LOD_BUDGET`, splatLodBudget.js; task 31.3)
 */

/** No atoms: clears the clouds while there is no current Snapshot (a scene load). */
export const EMPTY_SNAPSHOT = {
  nAtoms: 0,
  atoms: new Float64Array(0),
  nBonds: 0,
  bonds: new Float64Array(0),
};

/** A hidden canvas for one splat renderer, just behind `sim`, at its size. @param {HTMLCanvasElement} sim */
export function layerCanvas(sim) {
  const c = document.createElement('canvas');
  c.className = 'orbital-layer';
  c.setAttribute('aria-hidden', 'true');
  const box = { position: 'absolute', inset: '0', width: '100%', height: '100%' };
  Object.assign(c.style, box, { zIndex: '-1', pointerEvents: 'none', visibility: 'hidden' });
  [c.width, c.height] = [sim.width, sim.height];
  sim.before(c);
  return c;
}

/** Destroy a layer's renderer and remove its canvas. @param {Layer | null} l */
export function dropLayer(l) {
  l?.r.destroy();
  l?.c.remove();
}

/**
 * Show `on` and hide the other layers.
 * @param {(Layer | null)[]} layers @param {Layer | null} on
 */
export function showLayer(layers, on) {
  for (const l of layers) if (l) l.c.style.visibility = l === on ? '' : 'hidden';
}

/**
 * Mount the illustrative label over `sim` while clouds draw (Req 21.5), or remove it; returns
 * the unmount of the shown label, or null.
 * @param {HTMLCanvasElement} sim @param {boolean} on @param {(() => void) | null} unmount
 */
export function toggleLabel(sim, on, unmount) {
  if (on) return unmount ?? mountLabel(sim);
  unmount?.();
  return null;
}

/**
 * Match the layer's canvas to `sim` (a resize clears it, so it is redrawn
 * now), then draw the Snapshot under the view in Cloud_Mode `mode` and
 * Lobe_Style `style` (each the default when absent; task 25.1) and point the
 * illustrative label over `sim` at them (Req 30.19, 32.8); returns the
 * Gaussians drawn.
 * @param {Layer} l @param {HTMLCanvasElement} sim @param {any} snap @param {any} view
 * @param {string} [mode] @param {string} [style]
 */
export function drawLayer(l, sim, snap, view, mode, style) {
  if (l.c.width !== sim.width || l.c.height !== sim.height) {
    [l.c.width, l.c.height] = [sim.width, sim.height];
    l.r.resize();
  }
  labelMode(sim, mode, style);
  return l.r.draw(snap, view, mode, style);
}
