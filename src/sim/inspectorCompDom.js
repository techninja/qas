/**
 * The DOM writers of the Inspector's composition section
 * (subatomic-expansion task 1.13; Req 5.3, 23.4): an attribute set only when
 * it changed, an Illustrative_Marker tag shown or hidden with its reason, and
 * the emptied section. `inspectorCompPanel.js` fills the section with them.
 * Nothing here calls the kernel.
 * @module sim/inspectorCompDom
 */
import { setText } from '#sim/inspectorAtom.js';
import { CONFIG_WHY, MASS_WHY, UNSUPPORTED_WHY } from '#sim/inspectorComp.js';

/** @param {string} id @returns {HTMLElement | null} */
export const $ = (id) => document.getElementById(id);

/** Set an attribute only when it changed. @param {HTMLElement | null} el @param {string} k @param {string} v */
export function setAttr(el, k, v) {
  if (el && el.getAttribute(k) !== v) el.setAttribute(k, v);
}

/** Show or hide an Illustrative_Marker tag with its reason. */
export function tag(
  /** @type {string} */ id,
  /** @type {boolean} */ on,
  /** @type {string} */ why,
) {
  const el = $(id);
  if (!el) return;
  if (el.hidden === on) el.hidden = !on;
  setAttr(el, 'title', why);
  setAttr(el, 'aria-label', `${el.textContent?.trim()}: ${why}`);
}

/** Empty the composition section's fields and tags (no atom, or a version-1 Snapshot). */
export function clearCompFields() {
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
