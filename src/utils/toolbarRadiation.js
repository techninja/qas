/**
 * The Radiation Interaction_Context's Toolbar items (subatomic-expansion tasks
 * 3.13 and 3.28; Req 17.1, 17.8, 34.9; design Components 10, 19), kept beside
 * toolbarItems.js, which is at its 150-line limit. Pure.
 *
 * - `source`: the Radioactive_Source, a `tool` that also opens its source
 *   palette (`toolbarPlace.js` `TOOL_POPOVERS`): pick α, β⁻, β⁺ or γ, or a
 *   Neutron_Source kind (task 3.32: thermal or Am-Be neutrons, a proton
 *   beam), then a tap places an emitter and a drag aims a beam
 *   (`sandboxFieldRadiation.js`).
 * - `geiger`: the Geiger_Counter, a `tool`: a tap places its detector region,
 *   which shows the count rate.
 * - `chamber`: the Cloud_Chamber_View, a `toggle`, `aria-pressed` while the
 *   ToolbarView's `cloudChamber` is on (`sandboxCloudChamber.js`): only the
 *   Ionisation_Tracks and the box outline on a near-black chamber.
 * - `analysis`: the Radiation_Analysis (task 13.17, Req 44.1), a `toggle`,
 *   `aria-pressed` while the ToolbarView's `analysisOpen` is on
 *   (`sandboxRadiationAnalysis.js`): opens and closes its Floating_Panel.
 * The first three need the Subatomic_Layer. While the scene has it off, the
 * ToolbarView's `radiationWhy` holds the reason and `radiationFace` gives them
 * the explanatory disabled face of canvas-first-ui task 31.2: `aria-disabled`,
 * still focusable and tappable, the reason in the name, and a tap shows that
 * name as the tooltip (`appToolbarTip.js`) instead of selecting or toggling.
 * The analysis toggle stays enabled: its panel says that the layer is off
 * (Req 44.8) and sends nothing.
 * `contextOf` puts all four in the Radiation group (`toolbarContexts.js`), so
 * the canvas-first-ui Toolbar_Groups (task 38.1), built from `CONTEXTS`, take
 * the toggle with it.
 * @module utils/toolbarRadiation
 */
import {
  ELECTRON,
  GEIGER,
  PHOTON,
  SOURCE,
  SPECTROMETER,
} from "#sim/trapToolRegistry.js";
/** @typedef {import('./toolbarItems.js').ToolbarItem} ToolbarItem */
/** @typedef {import('./toolbarItems.js').ItemFace} ItemFace */
/** The item keys: the two Tool ids and the view toggle. */
export const PHOTON_KEY = PHOTON;
export const ELECTRON_KEY = ELECTRON;
export const SOURCE_KEY = SOURCE;
export const GEIGER_KEY = GEIGER;
export const SPECTROMETER_KEY = SPECTROMETER;
export const CHAMBER_KEY = "chamber";
export const ANALYSIS_KEY = "analysis";

/** @type {Readonly<ToolbarItem>} */
export const PHOTON_ITEM = Object.freeze({
  key: PHOTON_KEY,
  kind: "tool",
  icon: "photon",
  label:
    "Photon source: choose a wavelength, tap for a lamp photon or drag to aim a laser photon",
});
/** @type {Readonly<ToolbarItem>} */
export const ELECTRON_ITEM = Object.freeze({
  key: ELECTRON_KEY,
  kind: "tool",
  icon: "electron",
  label:
    "Electron gun: choose a kinetic energy, tap to fire right or drag to aim the beam",
});
/** @type {Readonly<ToolbarItem>} */
export const SOURCE_ITEM = Object.freeze({
  key: SOURCE_KEY,
  kind: "tool",
  icon: "source",
  label:
    "Radioactive source: pick α, β or γ, neutrons or a proton beam, tap to place it, drag to aim a beam",
});
/** @type {Readonly<ToolbarItem>} */
export const GEIGER_ITEM = Object.freeze({
  key: GEIGER_KEY,
  kind: "tool",
  icon: "geiger",
  label: "Geiger counter: tap to place a detector and read its count rate",
});
/** @type {Readonly<ToolbarItem>} */
export const SPECTROMETER_ITEM = Object.freeze({
  key: SPECTROMETER_KEY,
  kind: "tool",
  icon: "spectrometer",
  label: "Spectrometer: tap for the whole scene or drag to select a region",
});
/** @type {Readonly<ToolbarItem>} */
export const CHAMBER_ITEM = Object.freeze({
  key: CHAMBER_KEY,
  kind: "toggle",
  icon: "chamber",
  label: "Cloud chamber view: show only the particle tracks",
});
/** @type {Readonly<ToolbarItem>} */
export const ANALYSIS_ITEM = Object.freeze({
  key: ANALYSIS_KEY,
  kind: "toggle",
  icon: "analysis",
  label: "Radiation analysis panel: energy, detector, tracks and spectrum",
});
/** The Radiation context's items in Toolbar order. @type {readonly ToolbarItem[]} */
export const RADIATION_ITEMS = Object.freeze([
  PHOTON_ITEM,
  ELECTRON_ITEM,
  SOURCE_ITEM,
  GEIGER_ITEM,
  SPECTROMETER_ITEM,
  CHAMBER_ITEM,
  ANALYSIS_ITEM,
]);
/** True for an item of the Radiation context. @param {string} key */
export const isRadiationKey = (key) =>
  RADIATION_ITEMS.some((it) => it.key === key);
/** The toggles' ToolbarView flags: each is pressed while its flag is on. */
const PRESSED = Object.freeze({
  [CHAMBER_KEY]: "cloudChamber",
  [ANALYSIS_KEY]: "analysisOpen",
});
/**
 * The face `f` of the item `key` with the Radiation state of `v` applied:
 * the Cloud_Chamber_View toggle is pressed while `cloudChamber` is on and
 * the analysis toggle while `analysisOpen` is, and every Radiation item but
 * the analysis toggle is disabled, and says why, while `radiationWhy` is set.
 * @param {ItemFace} f @param {string} key
 * @param {{ radiationWhy?: string, cloudChamber?: boolean, analysisOpen?: boolean }} v
 * @returns {ItemFace}
 */
export function radiationFace(f, key, v) {
  if (!isRadiationKey(key)) return f;
  const flag = /** @type {'cloudChamber' | 'analysisOpen' | undefined} */ (
    PRESSED[key]
  );
  const g = flag ? { ...f, pressed: Boolean(v[flag]) } : f;
  if (!v.radiationWhy || key === ANALYSIS_KEY) return g;
  return {
    ...g,
    disabled: true,
    label: `${g.label}, unavailable. ${v.radiationWhy}`,
  };
}
