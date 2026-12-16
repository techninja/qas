/**
 * The Inspector's composition section and atom card from the Snapshot v2
 * (subatomic-expansion task 1.13, Req 5.3, 5.5, 23.4). The atom's
 * `comp` record (`{ z, n, ne, net, flags }`, mirrored by
 * `wasmBridgeMirror.js`) gives the counts, the nuclide, the net charge,
 * the stability and the Unsupported_Element label; its kernel `mass` gives
 * the card's mass. The display fields come from the pure `inspectorComp.js`.
 * Nothing here calls the kernel. `renderAtomCard` (inspectorPanel.js) calls
 * `renderCompCard` for every Inspector render. A nuclide with no
 * `nuclides.js` row shows "decay data loading…" until the Nuclide_Page_Data
 * fetch settles, and the section then renders itself again (task 11.6).
 * @module sim/inspectorCompPanel
 */
import { recordOf } from '#sim/atomDraw.js';
import { setText } from '#sim/inspectorAtom.js';
import { signed } from '#sim/nuclideFormat.js';
import {
  CONFIG_WHY,
  MASS_WHY,
  UNSUPPORTED_TEXT,
  UNSUPPORTED_WHY,
  compositionView,
} from '#sim/inspectorComp.js';
import { captureLine } from '#sim/inspectorCompCapture.js';
import { barrierLine } from '#sim/inspectorCompBarrier.js';
import { clockFields, decayScale } from '#sim/decayClock.js'; // t½'s clock, task 3.16
import { inspectorDecaySpeed } from '#sim/inspectorCompDecaySpeed.js'; // task 13.5
import { layerFields } from '#sim/inspectorCompLayer.js'; // task 13.7
import { subatomicOn } from '#sim/wasmBridgeComp.js';

/** Id of the atom the composition section shows, or null (the buttons act on it). */
let shownId = /** @type {number | null} */ (null);
/** The composition the section shows, or null. */
let shownComp = /** @type {import('#sim/inspectorComp.js').CompRecord | null} */ (null);
/** The kernel mass the card shows, for the render after the page data settles. */
let shownMass = 0;
/** A render is waiting for the Nuclide_Page_Data fetch (task 11.6). */
let waiting = false;

/** @returns {{ id: number | null, comp: import('#sim/inspectorComp.js').CompRecord | null }} */
export const shownAtom = () => ({ id: shownId, comp: shownComp });
/** The Selection is empty: the buttons act on no atom. */
export function forgetShownAtom() {
  shownId = null;
  shownComp = null;
}

/** @param {string} id @returns {HTMLElement | null} */
const $ = (id) => document.getElementById(id);

/** Set an attribute only when it changed. @param {HTMLElement | null} el @param {string} k @param {string} v */
function setAttr(el, k, v) {
  if (el && el.getAttribute(k) !== v) el.setAttribute(k, v);
}

/** Show or hide an Illustrative_Marker tag with its reason. */
function tag(/** @type {string} */ id, /** @type {boolean} */ on, /** @type {string} */ why) {
  const el = $(id);
  if (!el) return;
  if (el.hidden === on) el.hidden = !on;
  setAttr(el, 'title', why);
  setAttr(el, 'aria-label', `${el.textContent?.trim()}: ${why}`);
}

/** Card name: the element card's isotope name, else `<name>-<A>`. */
function cardName(/** @type {any} */ el, /** @type {string} */ sym, /** @type {number} */ a) {
  return el?.isotopeNames?.[a] ?? `${el?.name ?? sym}-${a}`;
}

/** Empty the composition section (no atom, or a version-1 Snapshot). */
function clearComp() {
  shownComp = null;
  for (const id of ['inspNuclide', 'inspNetCharge', 'inspStability', 'inspIonization'])
    setText(id, '—');
  for (const id of ['inspCapture', 'inspBarrier', 'inspProtonCount', 'inspNeutronCount'])
    setText(id, '—');
  setText('inspElectronCount', '—');
  for (const id of ['inspIonTag', 'inspCaptureTag', 'inspBarrierTag']) tag(id, false, '');
  setAttr($('inspStability'), 'data-tone', 'unknown');
  setAttr($('inspStability'), 'title', 'No composition in this snapshot');
  tag('inspStabilityTag', false, '');
  tag('inspUnsupported', false, UNSUPPORTED_WHY);
  tag('inspConfigTag', false, CONFIG_WHY);
  tag('inspMassTag', false, MASS_WHY);
}

/** Render the shown atom again once the page data fetch settles (loaded or failed). */
function rerender() {
  waiting = false;
  if (shownId !== null && shownComp)
    renderCompCard({ id: shownId, mass: shownMass, comp: shownComp });
}

/**
 * Fill the composition section and the atom card of `atom` from its
 * Snapshot composition. Returns false (section emptied, card untouched)
 * when the atom carries none: a page atom the worker has not added yet, or
 * a version-1 Snapshot.
 * @param {{ id: number, mass: number, comp?: import('#sim/inspectorComp.js').CompRecord | null }} atom
 * @returns {boolean}
 */
export function renderCompCard(atom) {
  shownId = atom.id;
  if (!atom.comp) {
    clearComp();
    return false;
  }
  const c = atom.comp;
  shownComp = { ...c };
  shownMass = atom.mass;
  const again = () => shownId === atom.id && renderCompCard({ ...atom, comp: shownComp ?? c });
  inspectorDecaySpeed(again); // the Decay_Speed_Control (task 13.5)
  const v = layerFields(clockFields(compositionView(c), decayScale(again)), subatomicOn()); // OD20
  if (v.pending && !waiting) {
    waiting = true;
    void v.pending.then(rerender);
  }
  const el = recordOf(v.symbol); // He–Ne have display-only records (task 1.14)
  const hydrogen = c.z === 1 && (c.n === 1 || c.n === 2);
  setText('inspMassSup', String(v.massNumber));
  setText('inspSymbol', hydrogen ? (c.n === 1 ? 'D' : 'T') : v.symbol);
  setText('inspName', cardName(el, v.symbol, v.massNumber));
  setText('inspChargeBadge', `q = ${signed(c.net)}`);
  setText('inspConfig', el?.chi > 0 ? `${v.config} · χ = ${el.chi.toFixed(2)}` : v.config);
  tag('inspConfigTag', v.configIllustrative, CONFIG_WHY);
  setText('inspMassVal', `${atom.mass.toFixed(3)} u`);
  tag('inspMassTag', v.massIllustrative, v.massWhy);
  setText('inspNuclide', v.nuclide);
  setAttr($('inspNuclide'), 'title', v.nuclideTitle);
  setText('inspProtonCount', v.p);
  setText('inspNeutronCount', v.n);
  setText('inspElectronCount', v.e);
  setText('inspNetCharge', v.net);
  setText('inspStability', v.stability);
  setAttr($('inspStability'), 'data-tone', v.tone);
  setAttr($('inspStability'), 'data-decay', v.decayOff ? 'off' : 'on'); // the canvas-first-ui toggle's hook
  setAttr($('inspStability'), 'title', v.stabilityTitle);
  tag('inspStabilityTag', v.stabilityIllustrative, v.stabilityWhy);
  setText('inspUnsupported', UNSUPPORTED_TEXT);
  tag('inspUnsupported', v.unsupported, UNSUPPORTED_WHY);
  // The e⁻ buttons' energies, from the Ionization_Table (task 3.17).
  setText('inspIonization', v.ionization);
  setAttr($('inspIonization'), 'title', v.ionizationTitle);
  tag('inspIonTag', v.ionIllustrative, v.ionWhy);
  // Neutron capture and the Cross_Section_Scale (task 3.23), then the proton's barrier and kT (3.24).
  for (const [id, line] of [
    ['inspCapture', captureLine(atom.id, c, again)],
    ['inspBarrier', barrierLine(atom.id, c)],
  ]) {
    setText(id, line.text);
    setAttr($(id), 'title', line.title);
    tag(`${id}Tag`, line.illustrative, line.why);
  }
  return true;
}
