/**
 * Lab_Gallery organism: the full-canvas experiment picker over #appShell
 * that replaces the former dropdown Lab drawer (Requirement 14).
 *
 * Shows the whole Experiment_Catalog as category-grouped cards (Layman_Title,
 * formula, technical name, ΔH, category `app-icon`), with a text search, tag
 * filters, and a "Show validation scenes" toggle (Validation scenes are
 * hidden by default but stay reachable, Req 14.5). Tapping a card stages its
 * scene and Trigger also arms its ignition; both load by Scene_Catalog id
 * through `loadClassicExperiment(id)`, the path the Lab drawer used, and
 * close the gallery (Req 14.4).
 *
 * A modal dialog: focus moves into it on open and returns to the opener on
 * close; Escape closes; Tab wraps inside. Pure grouping and filter rules
 * live in `#sim/labGallery.js`. Light DOM, styled by lab-gallery.css.
 * @module components/organisms/lab-gallery
 */
import { define, dispatch } from 'hybrids';
import '#atoms/app-icon/app-icon.js';
import { EXPERIMENT_CATALOG } from '#data/experimentCatalog.js';
import { buildGallery } from '#sim/labGallery.js';
import { loadClassicExperiment } from '#sim/experiments.js';
import { galleryTemplate } from './labGalleryTemplate.js';
import { onGalleryKey, bindDocumentEscape } from './labGalleryKeys.js';
import { bindTagOverflow, markTagOverflow } from './labGalleryTagFade.js';

/** Element that opened the gallery; focus returns to it on close. */
const openers = new WeakMap();

/**
 * Open the gallery and remember `opener` for focus return (some browsers do
 * not focus a clicked button, so the opener is passed in, not read back).
 * @param {HTMLElement & { open: boolean }} host @param {Element | null} [opener]
 */
export function openLabGallery(host, opener = host.ownerDocument.activeElement) {
  openers.set(host, opener);
  host.open = true;
}

/**
 * Close the gallery and load `id` by Scene_Catalog id (Req 14.4), framed at
 * the Zoom_Fit, centred (Req 36.8).
 * @param {{ open: boolean }} host @param {string} id @param {boolean} [autoTrigger]
 */
export function selectExperiment(host, id, autoTrigger = false) {
  host.open = false;
  return loadClassicExperiment(id, { autoTrigger, frame: true });
}

/** @type {import('./labGalleryCards.js').Handlers} */
const handlers = {
  stage: (host, e) => selectExperiment(host, e.currentTarget.dataset.labKey),
  trigger: (host, e) => selectExperiment(host, e.currentTarget.dataset.labTrigger, true),
  tag: (host, e) => {
    const t = e.currentTarget.dataset.tag;
    host.filterTag = host.view.tag === t ? '' : t;
  },
  validation: (host, e) => {
    host.showValidation = e.currentTarget.checked;
    if (!host.view.tags.includes(host.filterTag)) host.filterTag = '';
  },
  clear: (host) => {
    host.query = '';
    host.filterTag = '';
  },
  close: (host) => {
    host.open = false;
  },
  key: onGalleryKey,
  tagScroll: (host) => markTagOverflow(host),
};

/** Focus the dialog on open (not the search box: no surprise on-screen keyboard), or return focus on close. */
function onOpenChange(host, open, last) {
  if (open) {
    if (!openers.has(host)) openers.set(host, host.ownerDocument.activeElement);
    // After this microtask's render flush has un-hidden the dialog.
    queueMicrotask(() => host.querySelector('.lab-gallery')?.focus({ preventScroll: true }));
  } else if (last) {
    const back = openers.get(host);
    openers.delete(host);
    if (back instanceof HTMLElement && back.isConnected) back.focus();
  }
  if (open || last) dispatch(host, 'lab-gallery-toggle', { bubbles: true, detail: { open } });
}

export default define({
  tag: 'lab-gallery',
  open: { value: false, reflect: true, connect: bindDocumentEscape, observe: onOpenChange },
  query: '',
  /** Active tag filter; its `connect` also keeps the tag row's overflow cue current on resize. */
  filterTag: { value: '', connect: bindTagOverflow },
  showValidation: false,
  view: ({ query, filterTag, showValidation }) =>
    buildGallery(EXPERIMENT_CATALOG, { query, tag: filterTag, showValidation }),
  render: {
    value: (host) => galleryTemplate(host, handlers),
    shadow: false,
    // After each render (open, new tag list): mark which edges of the tag row hide chips.
    observe: (host) => markTagOverflow(host),
  },
});
