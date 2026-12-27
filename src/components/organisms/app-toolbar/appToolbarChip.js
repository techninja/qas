/**
 * The Toolbar_Handle and its Tool_Chip (canvas-first-ui task 29.1; Req 38.6,
 * 38.8, 38.15–38.19; design §31; Property 52). While the Toolbar is
 * autohidden, a small pill stays where the bar is docked, holding two
 * separate 44 px buttons:
 * - the Tool_Chip: the active Tool's icon in its Interaction_Context's tint,
 *   plus the Element_Palette's chosen element while the Place_Tool is active
 *   (the ToolbarView `element`, task 30). A tap fires `toolbar-action`
 *   `default-tool`, which the page runs through `chipTap` with the
 *   Device_Default_Tool (`sandboxEventsToolbar.js`): another active Tool
 *   gives way to the default, and the bar stays hidden so the chip shows the
 *   change; at the default the bar reappears (Req 38.17, 38.18);
 * - the grip: shows the bar (Req 38.6), as a tap anywhere on the handle
 *   outside the chip does (`appToolbarHide.js`).
 * `toolChipFace` is pure. The tint is never the only cue: the icon, the
 * Toolbar_Label, and the accessible name carry the Tool and its context.
 * @module components/organisms/app-toolbar/appToolbarChip
 */
import { html } from 'hybrids';
import { toolDef } from '#sim/trapTool.js';
import { ITEM_BY_KEY } from '#utils/toolbarItems.js';
import { contextOf } from '#utils/toolbarContexts.js';
import { itemText } from '#utils/toolbarText.js';
import { selectTool } from './appToolbarActions.js';
import { showBar } from './appToolbarHide.js';
import { glyph, label } from './appToolbarButtons.js';

/** The Place_Tool id (task 30): the chip shows its chosen element (Req 38.16). */
export const PLACE = 'place';

/** What a Tool_Chip tap does: `default` selects the Device_Default_Tool, `reveal` shows the bar. @typedef {'default' | 'reveal'} ChipAction */
/**
 * @typedef {{ tool: string, icon: string, tint: string, context: string, element: string,
 *   text: string, name: string, action: ChipAction }} ChipFace
 */

/**
 * The Tool_Chip tap rule (Req 38.17, 38.18): the Device_Default_Tool when
 * the active Tool differs from it, else show the Toolbar.
 * @param {string} tool @param {string | undefined} defaultTool
 * @returns {ChipAction}
 */
export const chipAction = (tool, defaultTool) => (tool === defaultTool ? 'reveal' : 'default');

/**
 * The Tool_Chip face in toolbar state `view`: the active Tool's icon, its
 * Interaction_Context's tint and label, the chosen element with the
 * Place_Tool only, its Toolbar_Label, the tap action, and an accessible
 * name stating the Tool, its context, and the tap action, for example
 * "Force hand, Push/pull context. Tap for the default tool" (Req 38.19).
 * @param {{ tool: string, defaultTool?: string, element?: string }} view
 * @returns {ChipFace}
 */
export function toolChipFace(view) {
  const { tool } = view;
  const ctx = contextOf(tool);
  const element = tool === PLACE && view.element ? String(view.element) : '';
  const action = chipAction(tool, view.defaultTool);
  const what = [toolDef(tool)?.label ?? tool, element].filter(Boolean).join(' ');
  const tap = action === 'reveal' ? 'Tap to show the toolbar' : 'Tap for the default tool';
  return {
    tool,
    icon: ITEM_BY_KEY[tool]?.icon ?? tool,
    tint: ctx?.tint ?? '',
    context: ctx?.label ?? '',
    element,
    text: itemText(tool),
    name: `${what}, ${ctx?.label ?? 'no'} context. ${tap}`,
    action,
  };
}

/**
 * Run a Tool_Chip tap on the toolbar `host` (Req 38.17, 38.18).
 * @param {any} host @param {string} defaultTool - The Device_Default_Tool.
 */
export function chipTap(host, defaultTool) {
  if (chipAction(host.tool, defaultTool) === 'default') selectTool(host, defaultTool);
  else showBar(host);
}

/**
 * The Toolbar_Handle: shown only while the bar is autohidden, at the bar's
 * position (`pos`, centred when `docked`).
 * @param {any} host @param {Record<string, (host: any, e: any) => void>} h
 * @param {Record<string, string>} pos @param {boolean} docked
 */
export function handleTemplate(host, h, pos, docked) {
  const f = toolChipFace(host);
  return html`
    <div
      class="tb-tab"
      data-tb-tab
      role="group"
      aria-label="Hidden toolbar"
      hidden="${host.shown}"
      data-docked="${docked}"
      data-labels="${host.labels}"
      style="${pos}"
    >
      <button
        type="button"
        class="tb-btn tb-chip"
        data-tb-chip
        data-ctx="${f.context}"
        aria-label="${f.name}"
        title="${f.name}"
        style="${{ '--tb-tint': f.tint }}"
        onclick="${h.chip}"
      >
        ${glyph(f.icon)}${f.element ? html`<span class="tb-chip-el">${f.element}</span>` : ''}
        ${label(f.text)}
      </button>
      <button
        type="button"
        class="tb-btn tb-grip"
        data-tb-grip
        aria-label="Show the toolbar"
        title="Show the toolbar"
        onclick="${h.grip}"
      >
        ${glyph('toolbar-show')}${label(itemText('show'))}
      </button>
    </div>
  `;
}
