/**
 * The Cloud_Mode controls' gate on the sandbox page (canvas-first-ui task 31.2, Req 41.2, 41.3;
 * design §34). While the active renderer cannot draw clouds:
 * - the Toolbar's Cloud_Mode button is disabled with the reason in its accessible name
 *   (`cloudsWhy`, toolbarClouds.js); a tap on it shows that name as its tooltip
 *   (appToolbarTip.js) instead of cycling a mode that would change nothing drawn;
 * - the Developer_Drawer's "Gaussian Splats" toggle shows the reason in the note under it
 *   (`#gaussianWhy`, its `aria-describedby`, src/index.html) and stays operable, since on the
 *   plain glow it still shows or hides the glow.
 * While the clouds can draw, both are as they were. The reasons are `cloudGate`'s
 * (splatCloudGate.js) over the orbital layer's `state()` (sandboxOrbitals.js), re-read every
 * `GATE_MS`, so the faces follow a WebGPU device loss, a scene over or under the Canvas cloud
 * limit, the Gaussian Splats toggle, or WebGPU becoming available. Only a changed value is
 * written, so an unchanged gate re-renders nothing.
 * @module pages/sandbox/sandboxCloudGate
 */
import { cloudGate } from '#sim/splat/splatCloudGate.js';
import { pageOrbitals } from '#pages/sandbox/sandboxOrbitals.js';

/** How often the page re-reads the gate, ms: the toolbar's own sync cadence. */
export const GATE_MS = 250;
/** Id of the Gaussian Splats toggle's reason note in the Developer_Drawer. */
export const NOTE_ID = 'gaussianWhy';

/** @typedef {import('#sim/splat/splatCloudGate.js').GateState} GateState */

/** The page's orbital layer state, or null before it is mounted. */
const pageState = () => pageOrbitals()?.state() ?? null;

/**
 * Write the gate of `read()` into `doc`: every `<app-toolbar>`'s `cloudsWhy`, and the Gaussian
 * Splats note's text and `hidden`.
 * @param {Document} doc @param {() => GateState | null} [read]
 * @returns {{ clouds: string, splats: string }} the reasons written
 */
export function syncCloudGate(doc, read = pageState) {
  const gate = cloudGate(read());
  for (const el of doc.querySelectorAll('app-toolbar')) {
    const tb = /** @type {HTMLElement & { cloudsWhy?: string }} */ (el);
    if (tb.cloudsWhy !== gate.clouds) tb.cloudsWhy = gate.clouds;
  }
  const note = doc.getElementById(NOTE_ID);
  if (note && note.textContent !== gate.splats) {
    note.textContent = gate.splats;
    note.hidden = !gate.splats;
  }
  return gate;
}

/**
 * Keep the page's gate current (sandboxEvents.js); returns the stop.
 * @param {Document} [doc]
 */
export function bindCloudGate(doc = document) {
  syncCloudGate(doc);
  const timer = setInterval(() => syncCloudGate(doc), GATE_MS);
  return () => clearInterval(timer);
}
