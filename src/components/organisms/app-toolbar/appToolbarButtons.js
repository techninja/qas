/**
 * `<app-toolbar>` buttons: the icon glyph, one Default_Tools item button in
 * its row slot, and the trailing Toolbar_Overflow "more" button (split from
 * appToolbarTemplate.js, which lays them out).
 *
 * Each item keeps one template branch for its whole life (chosen by kind),
 * so its button element is stable across renders: page bindings such as
 * `bindLabGallery` attach to it once. Each button renders in its own row
 * slot (`[data-tb-slot]`); `placeOverflow` (appToolbarSlot.js) moves the
 * overflowed ones into the popover. The Lab button's popup ARIA is set by
 * that binding, not here. Each button carries its short Toolbar_Label,
 * shown under the icon on the row while the labels show (task 29.1), and
 * its full label as text, shown beside the icon in the "more" menu (Req 38.5).
 * The Audio toggle's armed face sets `data-armed` (app-toolbar-audio.css, task 32.1).
 * @module components/organisms/app-toolbar/appToolbarButtons
 */
import { html } from 'hybrids';
import { toolbarFace } from '#utils/toolbarItems.js';
import { itemText } from '#utils/toolbarText.js';
import { PANES_ID, PANES_KEY } from '#utils/toolbarPanes.js';
import { toolPopoverId } from '#utils/toolbarPlace.js';
import { MORE_ID, MORE_KEY } from './appToolbarOverflowKeys.js';

/** @typedef {import('#utils/toolbarItems.js').ToolbarItem} ToolbarItem */
/** @typedef {Record<string, (host: any, e: any) => void>} Handlers */

/** Keyed so a name change mounts a fresh `app-icon` (it resolves once). @param {string} name */
export const glyph = (name) =>
  [name].map((n) => html`<app-icon name="${n}" aria-hidden="true"></app-icon>`.key(n));

/** A Toolbar_Label under an icon (app-toolbar-labels.css shows it). @param {string} text */
export const label = (text) => html`<span class="tb-label">${text}</span>`;

/**
 * @param {any} host @param {ToolbarItem} it @param {Handlers} h @param {number} tab
 */
export function item(host, it, h, tab) {
  const f = toolbarFace(it, host);
  const text = html`${label(itemText(it.key, host))}<span class="tb-text">${f.label}</span>`;
  if (f.pressed !== undefined) {
    // A Tool with a palette (the Place_Tool, task 30.1; the Radioactive_Source, subatomic
    // task 3.13) is also expanded while it is open; a Radiation Tool is disabled, and says
    // why, while the scene has the Subatomic_Layer off (toolbarRadiation.js).
    const pops = f.expanded !== undefined;
    return html`
      <button
        type="button"
        class="tb-btn"
        data-toolbar-item="${it.key}"
        data-sep="${it.sep}"
        tabindex="${tab}"
        aria-label="${f.label}"
        title="${f.label}"
        aria-pressed="${String(f.pressed)}"
        aria-disabled="${f.disabled ? 'true' : null}"
        data-armed="${f.armed}"
        aria-expanded="${pops ? String(f.expanded) : null}"
        aria-controls="${pops ? toolPopoverId(it.key) : null}"
        onclick="${h.click}"
      >
        ${glyph(f.icon)}${text}
      </button>
    `;
  }
  if (f.expanded !== undefined) {
    // The Panels_Menu's popover, or the drawer; the Brand_Button has its own (appToolbarBrand.js).
    const pop = it.key === PANES_KEY ? PANES_ID : null;
    const controls = it.kind === 'popover' ? pop : host.drawer || null;
    return html`
      <button
        type="button"
        class="tb-btn"
        data-toolbar-item="${it.key}"
        data-sep="${it.sep}"
        tabindex="${tab}"
        aria-label="${f.label}"
        title="${f.label}"
        aria-expanded="${String(f.expanded)}"
        aria-controls="${controls}"
        onclick="${h.click}"
      >
        ${glyph(f.icon)}${text}
      </button>
    `;
  }
  return html`
    <button
      type="button"
      class="tb-btn"
      data-toolbar-item="${it.key}"
      data-sep="${it.sep}"
      tabindex="${tab}"
      aria-label="${f.label}"
      title="${f.label}"
      aria-disabled="${f.disabled ? 'true' : null}"
      onclick="${h.click}"
    >
      ${glyph(f.icon)}${text}
    </button>
  `;
}

/** A button's row slot, keyed so it stays put. @param {string} key @param {any} button */
export const slot = (key, button) =>
  html`<span class="tb-slot" data-tb-slot="${key}">${button}</span>`.key(key);

/** The trailing Toolbar_Overflow button (Req 29.2, 29.5). @param {any} host @param {Handlers} h @param {number} tab */
export const more = (host, h, tab) => html`
  <button
    type="button"
    class="tb-btn"
    data-tb-more-btn
    data-sep
    tabindex="${tab}"
    aria-label="More tools"
    title="More tools"
    aria-expanded="${String(host.popover === MORE_KEY)}"
    aria-controls="${MORE_ID}"
    onclick="${h.more}"
  >
    ${glyph('more')}${label(itemText(MORE_KEY))}
  </button>
`;
