/**
 * Lab_Picker opener: wires the toolbar's Lab button to `<lab-picker>`.
 * Replaces labGalleryBind.js as the Lab button handler (task 1.15).
 * The gallery element stays in the DOM as a fallback; the picker is preferred.
 *
 * Design Component 4 / guided-labs task 1.15.
 * @module sim/labPickerBind
 */
import { openLabPicker } from '#organisms/lab-picker/lab-picker.js';

export const LAB_OPENER = '[data-toolbar-item="lab"]';

/**
 * Wire the Lab button to the picker.
 * @param {Document} [doc]
 * @returns {boolean}
 */
export function bindLabPicker(doc = document) {
  const button = doc.querySelector(LAB_OPENER);
  const picker = /** @type {(HTMLElement & { open: boolean }) | null} */ (
    doc.getElementById('labPicker')
  );
  if (!button || !picker) return false;
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', picker.id);
  button.setAttribute('aria-expanded', String(picker.open));
  button.addEventListener('click', () => openLabPicker(picker, button));
  picker.addEventListener('lab-picker-toggle', (e) => {
    button.setAttribute('aria-expanded', String(/** @type {CustomEvent} */ (e).detail.open));
  });
  return true;
}
