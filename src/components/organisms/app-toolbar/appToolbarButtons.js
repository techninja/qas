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
 * that binding, not here. Each button carries its label as text, shown
 * only in the overflow popover.
 * @module components/organisms/app-toolbar/appToolbarButtons
 */
import { html } from 'hybrids';
import { toolbarFace } from '#utils/toolbarItems.js';
import { MORE_ID, MORE_KEY } from './appToolbarOverflowKeys.js';

/** Id of the popover container (`aria-controls` of the spawn button). */
export const POPOVER_ID = 'toolbarPopover';

/** @typedef {import('#utils/toolbarItems.js').ToolbarItem} ToolbarItem */
/** @typedef {Record<string, (host: any, e: any) => void>} Handlers */

/** Keyed so a name change mounts a fresh `app-icon` (it resolves once). @param {string} name */
export const glyph = (name) =>
  [name].map((n) => html`<app-icon name="${n}" aria-hidden="true"></app-icon>`.key(n));

/**
 * @param {any} host @param {ToolbarItem} it @param {Handlers} h @param {number} tab
 */
export function item(host, it, h, tab) {
  const f = toolbarFace(it, host);
  const text = html`<span class="tb-text">${f.label}</span>`;
  if (f.pressed !== undefined) {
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
        onclick="${h.click}"
      >
        ${glyph(f.icon)}${text}
      </button>
    `;
  }
  if (f.expanded !== undefined) {
    const controls = it.kind === 'popover' ? POPOVER_ID : host.drawer || null;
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
    ${glyph('more')}
  </button>
`;
