/**
 * Lab_Gallery dialog template (split from lab-gallery.js): the head with
 * the title, search field, validation toggle and close button; the tag
 * filter bar; the status line; and the category groups from
 * labGalleryCards.js.
 * @module components/organisms/lab-gallery/labGalleryTemplate
 */
import { html } from 'hybrids';
import { group, icon } from './labGalleryCards.js';

/** @typedef {import('./labGalleryCards.js').Handlers} Handlers */

/** Tag filter chip; `aria-pressed` marks the active tag. */
const tagChip = (
  /** @type {string} */ t,
  /** @type {string} */ active,
  /** @type {Handlers} */ h,
) =>
  html`<button
    type="button"
    class="lab-tag"
    data-tag="${t}"
    aria-pressed="${t === active ? 'true' : 'false'}"
    onclick="${h.tag}"
  >
    ${t}
  </button>`.key(t);

/** @param {{ query: string, showValidation: boolean, view: { validationCount: number } }} host @param {Handlers} h */
const head = (host, h) => html`
  <header class="lab-head">
    <h2 class="lab-title" id="labGalleryTitle">${icon('lab')}<span>Lab</span></h2>
    <label class="lab-search">
      ${icon('search', 'sm')}
      <input
        type="search"
        class="lab-search-input"
        placeholder="Search name, formula or tag"
        aria-label="Search experiments"
        value="${host.query}"
        oninput="${html.set('query')}"
      />
    </label>
    <label class="lab-toggle">
      <input
        type="checkbox"
        class="lab-validation-toggle"
        checked="${host.showValidation}"
        onchange="${h.validation}"
      />
      <span>Show validation scenes (${host.view.validationCount})</span>
    </label>
    <button type="button" class="lab-close" aria-label="Close Lab gallery" onclick="${h.close}">
      ${icon('close')}
    </button>
  </header>
`;

/**
 * The whole gallery dialog, hidden while `open` is false.
 * @param {{ open: boolean, query: string, showValidation: boolean, view: ReturnType<typeof import('#sim/labGallery.js').buildGallery> }} host
 * @param {Handlers} h
 */
export function galleryTemplate(host, h) {
  const { view } = host;
  const filtered = !!(host.query.trim() || view.tag);
  return html`
    <div
      class="lab-gallery"
      role="dialog"
      aria-modal="true"
      aria-labelledby="labGalleryTitle"
      tabindex="-1"
      hidden="${!host.open}"
      onkeydown="${h.key}"
    >
      ${head(host, h)}
      <div class="lab-tags" role="group" aria-label="Filter by tag" onscroll="${h.tagScroll}">
        ${view.tags.map((t) => tagChip(t, view.tag, h))}
      </div>
      <p class="lab-status" role="status">
        <span class="lab-count">${view.count} experiments</span>
        ${
          filtered
            ? html`<button type="button" class="lab-clear" onclick="${h.clear}">
                Clear filters
              </button>`
            : ''
        }
      </p>
      <div class="lab-body">
        ${view.groups.map((g) => group(g, h))}
        ${view.count ? '' : html`<p class="lab-empty">No experiments match.</p>`}
      </div>
    </div>
  `;
}
