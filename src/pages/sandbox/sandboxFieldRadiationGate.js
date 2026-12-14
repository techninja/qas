/**
 * The Radiation Tools' gate on the sandbox page (subatomic-expansion task
 * 3.13; Req 1.5, 17.8, 18.5; the canvas-first-ui task 31.2 pattern). The
 * Radioactive_Source and the Geiger_Counter need the Subatomic_Layer: while
 * the loaded scene has it off, every `<app-toolbar>`'s `radiationWhy` holds
 * the reason, so both buttons take the explanatory disabled face
 * (`toolbarRadiation.js`): `aria-disabled`, still focusable, and a tap shows
 * the reason as the tooltip instead of selecting the Tool. The reason says
 * where to turn the layer on. The Mode_Chip shows the layer-off face while a
 * Radiation Tool is already active (RADIATION_GATE_EVENT).
 * The layer is the newest Snapshot's (`subatomicOn`, a pending drawer
 * switch included), re-read every GATE_MS; before the first Snapshot the
 * gate stays open, so a layer-on scene's buttons do not flash disabled at
 * boot. Only a changed value is written.
 * @module pages/sandbox/sandboxFieldRadiationGate
 */
import { bridge } from '#sim/wasmBridgeState.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';

/** How often the page re-reads the gate, ms: the toolbar's own sync cadence. */
export const GATE_MS = 250;
/** Fired on the document when the gate opens or closes; detail: `{ why }`. */
export const RADIATION_GATE_EVENT = 'radiationgate';
/** Why the Radiation Tools are disabled while the layer is off. */
export const LAYER_OFF_WHY =
  'This scene has the subatomic layer off: turn it on in the Developer drawer (Subatomic layer)';

/** The reason the Radiation Tools cannot run now, '' while they can. */
export const radiationWhy = () => (bridge.lastSeq < 0 || subatomicOn() ? '' : LAYER_OFF_WHY);

/** @type {string | null} the last reason told */
let told = null;

/**
 * Write the gate into every `<app-toolbar>` of `doc`, and tell the document when it changed.
 * @param {Document} doc @param {() => string} [read]
 * @returns {string} the reason written
 */
export function syncRadiationGate(doc, read = radiationWhy) {
  const why = read();
  for (const el of doc.querySelectorAll('app-toolbar')) {
    const tb = /** @type {HTMLElement & { radiationWhy?: string }} */ (el);
    if (tb.radiationWhy !== why) tb.radiationWhy = why;
  }
  if (why !== told) {
    told = why;
    doc.dispatchEvent(new CustomEvent(RADIATION_GATE_EVENT, { detail: { why } }));
  }
  return why;
}

/** Keep the page's gate current; returns the stop. @param {Document} [doc] */
export function bindRadiationGate(doc = document) {
  syncRadiationGate(doc);
  const timer = setInterval(() => syncRadiationGate(doc), GATE_MS);
  return () => clearInterval(timer);
}
