/**
 * Lab_Gallery opener: the toolbar's Lab button (`LAB_OPENER`, rendered by
 * `<app-toolbar>`) opens the `<lab-gallery id="labGallery">` overlay and
 * mirrors its state in `aria-expanded`. Replaces the former dropdown Lab
 * drawer binding (`bindLabDrawer`, Requirement 14) and the #legacyToolbar's
 * `#btnToggleLab`.
 * @module sim/labGalleryBind
 */
import { openLabGallery } from '#organisms/lab-gallery/index.js';

/** Selector of the Lab button: the app-toolbar `lab` item. */
export const LAB_OPENER = '[data-toolbar-item="lab"]';

/**
 * Wire the Lab button to the gallery.
 * @param {Document} [doc]
 * @returns {boolean} false when the button or the gallery is missing
 */
export function bindLabGallery(doc = document) {
  const button = doc.querySelector(LAB_OPENER);
  const gallery = /** @type {(HTMLElement & { open: boolean }) | null} */ (
    doc.getElementById('labGallery')
  );
  if (!button || !gallery) return false;
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', gallery.id);
  button.setAttribute('aria-expanded', String(gallery.open));
  button.addEventListener('click', () => openLabGallery(gallery, button));
  gallery.addEventListener('lab-gallery-toggle', (e) => {
    button.setAttribute('aria-expanded', String(/** @type {CustomEvent} */ (e).detail.open));
  });
  return true;
}
