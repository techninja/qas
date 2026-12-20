/**
 * `<app-toolbar>` markup: the move handle, the active-tool indicator, the
 * Default_Tools as one roving-tabindex `role="toolbar"` group ending in the
 * Toolbar_Overflow "more" button, and the popovers under the bar: the
 * overflow, the About_Sheet, the Panels_Menu, and the Element_Palette
 * (split from app-toolbar.js). The buttons are
 * appToolbarButtons.js. Only `shownItems` render: the Fullscreen_Toggle
 * needs `host.fullscreenSupported` (Req 25.2).
 *
 * The Tools draw in their Interaction_Contexts (task 29.1; Req 38.9–38.11,
 * `#utils/toolbarContexts.js`): each context with an item is a
 * `role="group"` named by its label, in its tint (`--tb-tint`), with a
 * separator before the next and its caption while the Toolbar_Labels show
 * (`data-labels`, Req 38.10); the non-Tool controls follow in their `sep`
 * groups. The Brand_Button leads the row, before the groups, and opens the
 * About_Sheet under the bar (task 29.2, appToolbarBrand.js); the Panels_Menu
 * item opens `#toolbarPanes` under the bar's end (task 29.3), the
 * Place_Tool its Element_Palette, `#toolbarPalette`, under the bar's middle
 * (task 30.1), and the Radioactive_Source its source palette,
 * `#toolbarSourcePalette`, there too (subatomic task 3.13). Beside the bar,
 * not in it (so they show while it is faded out): the Toolbar_Handle with
 * the Tool_Chip (appToolbarChip.js) and the long-press tooltip
 * (appToolbarTip.js).
 * @module components/organisms/app-toolbar/appToolbarTemplate
 */
import { html } from 'hybrids';
import { toolDef } from '#sim/trapTool.js';
import { shownItems } from '#utils/toolbarItems.js';
import { contextGroups } from '#utils/toolbarContexts.js';
import { itemText } from '#utils/toolbarText.js';
import { isDocked } from '#utils/toolbarState.js';
import { PANES_ID, PANES_KEY } from '#utils/toolbarPanes.js';
import { PALETTE_ID, PLACE_KEY, SOURCE_PALETTE_ID } from '#utils/toolbarPlace.js';
import { PHOTON_KEY, SOURCE_KEY } from '#utils/toolbarRadiation.js';
import { MORE_ID, MORE_KEY, tabStops } from './appToolbarOverflow.js';
import { glyph, item, label, more, slot } from './appToolbarButtons.js';
import { BRAND_KEY, aboutSheet, brandButton } from './appToolbarBrand.js';
import { handleTemplate } from './appToolbarChip.js';
import { TIP_ID } from './appToolbarTip.js';

/** @typedef {import('./appToolbarButtons.js').Handlers} Handlers */
/** @typedef {import('#utils/toolbarItems.js').ToolbarItem} ToolbarItem */

/**
 * @param {any} host - The `<app-toolbar>` host.
 * @param {Handlers} h - Event handlers from app-toolbar.js.
 */
export function toolbarTemplate(host, h) {
  const docked = isDocked(host.x);
  const stops = tabStops(host.focusKey, host.overflow);
  const tab = (/** @type {string} */ k) => (k === stops.row || k === stops.pop ? 0 : -1);
  const tool = toolDef(host.tool);
  const button = (/** @type {ToolbarItem} */ it) =>
    slot(it.key, (it.key === BRAND_KEY ? brandButton : item)(host, it, h, tab(it.key)));
  const { lead, groups, rest } = contextGroups(shownItems(host));
  const pos = { left: docked ? '50%' : `${host.x}px`, top: `${host.y}px` };
  return html`
    <div
      class="tb"
      data-tb-root
      data-hidden="${!host.shown}"
      data-docked="${docked}"
      data-dragging="${host.dragging}"
      data-labels="${host.labels}"
      style="${pos}"
      onpointerenter="${h.enter}"
      onpointerleave="${h.leave}"
      onfocusin="${h.focusin}"
      onfocusout="${h.focusout}"
      onkeydown="${h.key}"
    >
      <div class="tb-bar">
        <button
          type="button"
          class="tb-btn tb-handle"
          data-tb-handle
          aria-label="Move toolbar"
          title="Drag to move the toolbar, or focus and use the arrow keys"
          onpointerdown="${h.dragStart}"
          onpointermove="${h.dragMove}"
          onpointerup="${h.dragEnd}"
          onpointercancel="${h.dragEnd}"
          onlostpointercapture="${h.dragEnd}"
          onkeydown="${h.handleKey}"
        >
          ${glyph('handle')}${label(itemText('move'))}
        </button>
        <span class="tb-status" role="status" data-tb-status>
          <span class="tb-sr">Active tool: </span>${tool ? tool.label : ''}
        </span>
        <div class="tb-tools" role="toolbar" aria-label="Sandbox tools" onkeydown="${h.rove}">
          ${lead.map(button)}
          ${groups.map(({ ctx, items }, i) =>
            html`
              <div
                class="tb-ctx"
                role="group"
                aria-label="${ctx.label}"
                data-ctx="${ctx.key}"
                data-sep="${i > 0 || lead.length > 0}"
                style="${{ '--tb-tint': ctx.tint }}"
              >
                <span class="tb-ctx-cap" aria-hidden="true">${ctx.label}</span>
                <div class="tb-ctx-row">${items.map(button)}</div>
              </div>
            `.key(ctx.key),
          )}
          ${rest.map(button)} ${host.overflow ? more(host, h, tab(MORE_KEY)) : ''}
        </div>
      </div>
      <div
        class="tb-more"
        id="${MORE_ID}"
        data-tb-more
        role="group"
        aria-label="More tools"
        hidden="${host.popover !== MORE_KEY}"
        onkeydown="${h.rove}"
      ></div>
      ${aboutSheet(host)}
      <div
        class="tb-panes"
        id="${PANES_ID}"
        data-tb-panes
        role="group"
        aria-label="Panels menu"
        hidden="${host.popover !== PANES_KEY}"
      ></div>
      <div
        class="tb-palette"
        id="${PALETTE_ID}"
        data-tb-palette
        role="group"
        aria-label="Element palette"
        hidden="${host.popover !== PLACE_KEY}"
      ></div>
      <div
        class="tb-palette tb-src-palette"
        id="${SOURCE_PALETTE_ID}"
        data-tb-source
        role="group"
        aria-label="Radiation source palette"
        hidden="${host.popover !== SOURCE_KEY && host.popover !== PHOTON_KEY}"
      ></div>
    </div>
    ${handleTemplate(host, h, pos, docked)}
    <div class="tb-tip" id="${TIP_ID}" data-tb-tip role="tooltip" hidden></div>
  `;
}
