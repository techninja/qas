/**
 * Shared browser-test helpers for the Radiation_Analysis panel: the panel
 * and toolbar stylesheets, a full-viewport #panelLayer, a toolbar mounted
 * at the viewport width with the page's `analysis` binding, and a
 * synthetic Radiation_Delivery in the worker's layout.
 * @module components/organisms/radiation-analysis/radiationAnalysisTestKit
 */
import { loadStyles } from '#molecules/floating-panel/floatingPanelTestKit.js';
import { item, mount, setWidth, settle, setup, unmount } from '#organisms/app-toolbar/appToolbarTestKit.js'; // prettier-ignore
import { bindRadiationAnalysis } from '#pages/sandbox/sandboxRadiationAnalysis.js';

export { item, settle };
/** The two tablet viewports. */
export const TABLETS = Object.freeze([
  [1024, 768],
  [768, 1024],
]);
export const box = (/** @type {Element} */ e) => e.getBoundingClientRect();
export const panel = () => document.querySelector('#panelLayer > floating-panel');
export const content = () => /** @type {any} */ (document.querySelector('radiation-analysis'));
/** @param {string} sel */
export const $ = (sel) => /** @type {HTMLElement} */ (content()?.querySelector(sel));

let ready = false;
/** The toolbar and panel stylesheets, once. */
export async function styles() {
  await setup();
  if (ready) return;
  ready = true;
  await loadStyles(['../../../styles/decay-speed.css', '../../organisms/radiation-analysis/radiation-analysis.css', '../../organisms/radiation-analysis/radiation-analysis-charts.css', '../../organisms/radiation-analysis/radiation-analysis-population.css', '../../organisms/radiation-analysis/radiation-analysis-tracks.css']); // prettier-ignore
}

/** @type {HTMLElement | null} */
let layer = null;
/** @type {(() => void) | null} */
let unbind = null;
/**
 * A toolbar at `w` × `h`, a #panelLayer over the viewport, and the binding.
 * @param {number} w @param {number} h
 */
export async function page(w, h) {
  const m = await mount();
  await setWidth(m.el, w, h);
  layer = Object.assign(document.createElement('div'), { id: 'panelLayer' });
  layer.style.cssText = 'position:fixed;inset:0';
  document.body.append(layer);
  unbind = bindRadiationAnalysis(document);
  await settle();
  return m;
}

/** Remove the panel layer, the binding, the toolbar and the panel's record. */
export async function leave() {
  unbind?.();
  layer?.remove();
  [unbind, layer] = [null, null];
  localStorage.removeItem('ui.panel.radiation-analysis');
  await unmount();
}

/**
 * A Radiation_Delivery of `births` `[id, kind, keV]` (no event rows, no
 * vertices) in epoch `epoch` at `frame`.
 * @param {number[][]} births @param {number} [frame] @param {number} [epoch]
 */
export const delivery = (births, frame = 10, epoch = 1) => ({
  epoch, frame, n: 0,
  births: Float64Array.from(births.flatMap(([id, kind, keV]) => [id, kind, keV, 0, 0, 0])),
  nBirths: births.length,
  decayEvents: new Float64Array(0), nDecay: 0, captureEvents: new Float64Array(0), nCapture: 0,
  interactEvents: new Float64Array(0), nInteract: 0,
  trackVerts: new Float64Array(0), nTrackVerts: 0, photonRays: new Float64Array(0), nPhotonRays: 0,
}); // prettier-ignore
