/**
 * The Brand_Button and the About_Sheet (canvas-first-ui task 29.2; Req 39;
 * design §32). The sandbox page has no header: its branding collapsed into
 * the Toolbar's first item, the Brand_Button (the Ψ² mark and the Icon_Set
 * `brand` caret), which opens the About_Sheet under the bar.
 *
 * The sheet is a Toolbar popover (`host.popover === 'brand'`), so the bar's
 * popover rules hold: a second tap on the button, Escape, a press outside
 * the bar, or the sheet's close button closes it, and an open sheet holds
 * an autohiding bar shown. Its content is the page's
 * `<div data-tb-popover="brand">` (index.html: the branding, the subtitle,
 * and the pH / bond ΣE / last ΔH readouts `uiReadouts.js` writes by id),
 * adopted into the sheet's body (appToolbarSlot.js); closed, it stays in
 * the document, hidden.
 *
 * The button is a roving stop like every item (Enter and Space toggle the
 * sheet), at least 44 × 44 CSS px, and named by its item label (Req 39.5,
 * 17.1, 17.2, 17.5); a long press shows that name (appToolbarTip.js).
 * @module components/organisms/app-toolbar/appToolbarBrand
 */
import { html } from 'hybrids';
import { ITEM_BY_KEY, toolbarFace } from '#utils/toolbarItems.js';
import { itemText } from '#utils/toolbarText.js';
import { closePopover } from './appToolbarActions.js';
import { glyph, label } from './appToolbarButtons.js';

/** The Brand_Button's item key, also its popover key. */
export const BRAND_KEY = 'brand';
/** Id of the About_Sheet (`aria-controls` of the Brand_Button). */
export const ABOUT_ID = 'toolbarAbout';

/** @typedef {import('#utils/toolbarItems.js').ToolbarItem} ToolbarItem */
/** @typedef {import('./appToolbarButtons.js').Handlers} Handlers */

/**
 * The Brand_Button: the Ψ² mark and the caret, its Toolbar_Label under them
 * while the labels show, and its full label beside them in the "more" menu.
 * @param {any} host @param {ToolbarItem} it @param {Handlers} h @param {number} tab
 */
export function brandButton(host, it, h, tab) {
  const f = toolbarFace(it, host);
  return html`
    <button
      type="button"
      class="tb-btn tb-brand"
      data-toolbar-item="${it.key}"
      tabindex="${tab}"
      aria-label="${f.label}"
      title="${f.label}"
      aria-expanded="${String(Boolean(f.expanded))}"
      aria-controls="${ABOUT_ID}"
      onclick="${h.click}"
    >
      <span class="tb-brand-face">
        <img
          src="/img/psilab-logo-64.png"
          alt=""
          aria-hidden="true"
          class="tb-brand-img"
        />${glyph(f.icon)}
      </span>
      ${label(itemText(it.key))}<span class="tb-text">${f.label}</span>
    </button>
  `;
}

/** The close button: close the sheet, focus back on its opener. @param {any} host */
const close = (host) => closePopover(host, true);

/**
 * The About_Sheet under the bar: the close button while open, and the body
 * the page content is adopted into, rendered always so the readout ids
 * stay in the document.
 * @param {any} host
 */
export function aboutSheet(host) {
  const open = host.popover === BRAND_KEY;
  return html`
    <div
      class="tb-about"
      id="${ABOUT_ID}"
      data-tb-about
      role="group"
      aria-label="${ITEM_BY_KEY[BRAND_KEY].label}"
      hidden="${!open}"
    >
      ${
        open
          ? html`
              <button
                type="button"
                class="tb-btn tb-about-close"
                data-tb-about-close
                aria-label="Close About"
                title="Close About"
                onclick="${close}"
              >
                ${glyph('close')}
              </button>
            `
          : ''
      }
      <div class="tb-about-body" data-tb-about-body></div>
    </div>
  `;
}
