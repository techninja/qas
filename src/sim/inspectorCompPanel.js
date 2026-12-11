/**
 * The Inspector's composition section and atom card from the Snapshot v2
 * (subatomic-expansion task 1.13, Req 5.3, 5.5, 23.4). The atom's
 * `comp` record (`{ z, n, ne, net, flags }`, mirrored by
 * `wasmBridgeMirror.js`) gives the counts, the nuclide, the net charge,
 * the stability and the Unsupported_Element label; its kernel `mass` gives
 * the card's mass. The display fields come from the pure `inspectorComp.js`.
 * Nothing here calls the kernel. `renderAtomCard` (inspectorPanel.js) calls
 * `renderCompCard` for every Inspector render.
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

/** Id of the atom the composition section shows, or null (the buttons act on it). */
let shownId = /** @type {number | null} */ (null);
/** The composition the section shows, or null. */
let shownComp = /** @type {import('#sim/inspectorComp.js').CompRecord | null} */ (null);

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
  for (const id of ['inspNuclide', 'inspNetCharge', 'inspStability']) setText(id, '—');
  for (const id of ['inspProtonCount', 'inspNeutronCount', 'inspElectronCount']) setText(id, '—');
  setAttr($('inspStability'), 'data-tone', 'unknown');
  setAttr($('inspStability'), 'title', 'No composition in this snapshot');
  tag('inspUnsupported', false, UNSUPPORTED_WHY);
  tag('inspConfigTag', false, CONFIG_WHY);
  tag('inspMassTag', false, MASS_WHY);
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
  const v = compositionView(c);
  const el = recordOf(v.symbol); // He–Ne have display-only records (task 1.14)
  const hydrogen = c.z === 1 && (c.n === 1 || c.n === 2);
  setText('inspMassSup', String(v.massNumber));
  setText('inspSymbol', hydrogen ? (c.n === 1 ? 'D' : 'T') : v.symbol);
  setText('inspName', cardName(el, v.symbol, v.massNumber));
  setText('inspChargeBadge', `q = ${signed(c.net)}`);
  setText('inspConfig', el?.chi > 0 ? `${v.config} · χ = ${el.chi.toFixed(2)}` : v.config);
  tag('inspConfigTag', v.configIllustrative, CONFIG_WHY);
  setText('inspMassVal', `${atom.mass.toFixed(3)} u`);
  tag('inspMassTag', v.massIllustrative, MASS_WHY);
  setText('inspNuclide', v.nuclide);
  setAttr($('inspNuclide'), 'title', v.nuclideTitle);
  setText('inspProtonCount', v.p);
  setText('inspNeutronCount', v.n);
  setText('inspElectronCount', v.e);
  setText('inspNetCharge', v.net);
  setText('inspStability', v.stability);
  setAttr($('inspStability'), 'data-tone', v.tone);
  setAttr($('inspStability'), 'title', v.stabilityTitle);
  setText('inspUnsupported', UNSUPPORTED_TEXT);
  tag('inspUnsupported', v.unsupported, UNSUPPORTED_WHY);
  return true;
}
