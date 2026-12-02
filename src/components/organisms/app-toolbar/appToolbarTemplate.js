/**
 * `<app-toolbar>` markup: the move handle, the active-tool indicator, the
 * Default_Tools as one roving-tabindex `role="toolbar"` group ending in the
 * Toolbar_Overflow "more" button, the overflow popover, and the spawn
 * popover under the bar (split from app-toolbar.js). The buttons are
 * appToolbarButtons.js. Only `shownItems` render: the Fullscreen_Toggle
 * needs `host.fullscreenSupported` (Req 25.2).
 * @module components/organisms/app-toolbar/appToolbarTemplate
 */
import { html } from 'hybrids';
import { toolDef } from '#sim/trapTool.js';
import { shownItems } from '#utils/toolbarItems.js';
import { isDocked } from '#utils/toolbarState.js';
import { MORE_ID, MORE_KEY, tabStops } from './appToolbarOverflow.js';
import { POPOVER_ID, glyph, item, more, slot } from './appToolbarButtons.js';

export { POPOVER_ID };

/** @typedef {import('./appToolbarButtons.js').Handlers} Handlers */

/**
 * @param {any} host - The `<app-toolbar>` host.
 * @param {Handlers} h - Event handlers from app-toolbar.js.
 */
export function toolbarTemplate(host, h) {
  const docked = isDocked(host.x);
  const stops = tabStops(host.focusKey, host.overflow);
  const tab = (/** @type {string} */ k) => (k === stops.row || k === stops.pop ? 0 : -1);
  const tool = toolDef(host.tool);
  return html`
    <div
      class="tb"
      data-tb-root
      data-hidden="${!host.shown}"
      data-docked="${docked}"
      data-dragging="${host.dragging}"
      style="${{ left: docked ? '50%' : `${host.x}px`, top: `${host.y}px` }}"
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
          ${glyph('handle')}
        </button>
        <span class="tb-status" role="status" data-tb-status>
          <span class="tb-sr">Active tool: </span>${tool ? tool.label : ''}
        </span>
        <div class="tb-tools" role="toolbar" aria-label="Sandbox tools" onkeydown="${h.rove}">
          ${shownItems(host).map((it) => slot(it.key, item(host, it, h, tab(it.key))))}
          ${host.overflow ? more(host, h, tab(MORE_KEY)) : ''}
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
      <div
        class="tb-pop"
        id="${POPOVER_ID}"
        data-tb-pop
        role="group"
        aria-label="Spawn atoms"
        hidden="${host.popover !== 'spawn'}"
      ></div>
    </div>
  `;
}
