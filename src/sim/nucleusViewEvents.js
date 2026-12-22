/** Visible-only Radiation_Store subscription for the Nucleus_View (task 15.18). */
import {
  eventList,
  holdRadiationStore,
  onRadiationStore,
  releaseRadiationStore,
} from '#sim/radiationStore.js';
import { radiationNucleusChange } from '#sim/nucleusViewAnim.js';

let listening = false;
let off = null;
let selected = null;
let electrons = 0;
let receive = () => {};
let seen = new WeakSet();

function take(store) {
  for (const event of eventList(store).reverse()) {
    if (!event?.row || seen.has(event)) continue;
    seen.add(event);
    const change = radiationNucleusChange(event, electrons);
    if (change?.id === selected) receive(change);
  }
}

/** Subscribe only while a Nucleus_View canvas is visible. */
export function syncNucleusEvents(on, id, ne, listener) {
  [selected, electrons, receive] = [id, ne, listener];
  if (on === listening) return;
  listening = on;
  if (on) {
    holdRadiationStore('nucleus-view');
    off = onRadiationStore(take);
  } else {
    off?.();
    off = null;
    seen = new WeakSet();
    releaseRadiationStore('nucleus-view');
  }
}

/** Canvases with a rendered CSS box; bars and closed Inspector details have none. */
export const visibleNucleusCanvases = () =>
  [...document.querySelectorAll('[data-nucleus-canvas]')].filter((canvas) => {
    const r = canvas.getBoundingClientRect();
    return canvas.isConnected && r.width > 0 && r.height > 0 && canvas.getClientRects().length > 0;
  });
