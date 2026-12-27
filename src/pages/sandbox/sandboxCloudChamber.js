/**
 * The Cloud_Chamber_View toggle (subatomic-expansion task 3.28; Req 34.9;
 * design Component 19 "Cloud_Chamber_View"): the Radiation context's
 * `chamber` toggle (`toolbarRadiation.js`). While it is on and the scene has
 * the Subatomic_Layer on (`chamberView`, rendererTracks.js), the
 * Canvas_Renderer draws only the box outline and the Ionisation_Tracks over a
 * near-black chamber, and the orbital clouds step aside (sandboxOrbitals.js).
 *
 * - State: `SimState.view.cloudChamber`, so `persistView` writes it to
 *   `ui.view` on the page's slow tick and `restoreView` brings it back
 *   (sandboxViewPersist.js); off is the default.
 * - Toolbar: every `<app-toolbar>`'s `cloudChamber` gives the button its
 *   `aria-pressed`; while the layer is off the button takes the Radiation
 *   Tools' explanatory disabled face (`radiationWhy`), and the view draws as
 *   usual, so a stored "on" never blanks a scene without the layer.
 * - No work while off: a toggle press and the initial sync only; nothing
 *   runs per frame here.
 * - Store (task 13.17, OD26): while the toggle is on it holds the
 *   Radiation_Analysis store (`radiationStore.js`, reason `'chamber'`), whose
 *   Track_Index a tap in the chamber view picks from (task 13.22); with the
 *   layer off no delivery arrives, so the hold does no work.
 * @module pages/sandbox/sandboxCloudChamber
 */
import { viewSettings } from '#sim/renderView.js';
import { holdRadiationStore, releaseRadiationStore } from '#sim/radiationStore.js';

/** The toolbar item key and its `toolbar-action`. */
export const CHAMBER_ACTION = 'chamber';

/** The stored preference (the toggle), whatever the layer. */
export const cloudChamberOn = () => Boolean(/** @type {any} */ (viewSettings()).cloudChamber);

/** The Radiation_Analysis store's hold reason while the toggle is on. */
export const CHAMBER_HOLD = 'chamber';

/**
 * Mirror the preference into every `<app-toolbar>` of `doc` (only a changed
 * value is written) and into the store's hold.
 * @param {Document} [doc]
 */
export function syncCloudChamber(doc = document) {
  const on = cloudChamberOn();
  (on ? holdRadiationStore : releaseRadiationStore)(CHAMBER_HOLD);
  for (const el of doc.querySelectorAll('app-toolbar')) {
    const tb = /** @type {HTMLElement & { cloudChamber?: boolean }} */ (el);
    if (tb.cloudChamber !== on) tb.cloudChamber = on;
  }
  return on;
}

/**
 * Turn the Cloud_Chamber_View on or off (persisted on the next slow tick).
 * @param {boolean} on @param {Document} [doc]
 */
export function setCloudChamber(on, doc = document) {
  /** @type {any} */ (viewSettings()).cloudChamber = Boolean(on);
  return syncCloudChamber(doc);
}

/** Flip the Cloud_Chamber_View. @param {Document} [doc] */
export const toggleCloudChamber = (doc = document) => setCloudChamber(!cloudChamberOn(), doc);

/**
 * Bind the toggle: the toolbar's `chamber` action flips it; the restored
 * preference shows at once. Returns the unbind.
 * @param {Document} [doc]
 */
export function bindCloudChamber(doc = document) {
  const onAction = (/** @type {Event} */ e) => {
    if (/** @type {CustomEvent} */ (e).detail?.action === CHAMBER_ACTION) toggleCloudChamber(doc);
  };
  doc.addEventListener('toolbar-action', onAction);
  syncCloudChamber(doc);
  return () => doc.removeEventListener('toolbar-action', onAction);
}
