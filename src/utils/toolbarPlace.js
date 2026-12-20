/**
 * The Place_Tool's Toolbar item and its Element_Palette popover (canvas-first-ui
 * task 30.1; Req 37.1, 38.11, 38.16; design §30), kept beside toolbarItems.js,
 * which is at its 150-line limit, and the Tools that open a popover. Pure.
 *
 * The item is a `tool` in the Build Interaction_Context (`toolbarContexts.js`)
 * that also opens a popover keyed like itself, `place`: choosing it makes the
 * Place_Tool active and opens the Element_Palette, and choosing it again
 * while active opens or closes the palette (`toolPopover`). Choosing any
 * other Tool closes an open palette. The popover (`#toolbarPalette`) holds
 * the page's `<div data-tb-popover="place">`, which `sandboxPalette.js`
 * fills with the element buttons. A Tool button is `aria-pressed`; this one
 * is also `aria-expanded` with `aria-controls` the palette. The
 * Radioactive_Source (`source`, subatomic task 3.13) opens its source
 * palette, `#toolbarSourcePalette`, by the same rule (`TOOL_POPOVERS`).
 * @module utils/toolbarPlace
 */
import { ELECTRON, PHOTON, PLACE, SOURCE } from "#sim/trapToolRegistry.js";

/** The item key, also its popover key. */
export const PLACE_KEY = PLACE;
/** Id of the Element_Palette popover (`aria-controls` of the item). */
export const PALETTE_ID = "toolbarPalette";
/** Id of the Radioactive_Source's palette popover (task 3.13). */
export const SOURCE_PALETTE_ID = "toolbarSourcePalette";
/** The Tools that open a popover keyed like themselves, and its id. */
export const TOOL_POPOVERS = Object.freeze({
  [PLACE]: PALETTE_ID,
  [PHOTON]: SOURCE_PALETTE_ID,
  [ELECTRON]: SOURCE_PALETTE_ID,
  [SOURCE]: SOURCE_PALETTE_ID,
});

/** The popover id of the Tool `key`, or null for a Tool with none. @param {string} key */
export const toolPopoverId = (key) =>
  Object.hasOwn(TOOL_POPOVERS, key)
    ? TOOL_POPOVERS[
        /** @type {'place' | 'photon' | 'electron' | 'source'} */ (key)
      ]
    : null;

/** @type {Readonly<import('./toolbarItems.js').ToolbarItem>} */
export const PLACE_ITEM = Object.freeze({
  key: PLACE_KEY,
  kind: "tool",
  icon: "place",
  label: "Place atoms: choose an element, then tap empty space",
});

/**
 * The popover after the Tool `key` was chosen on `host`: a Tool with a
 * popover (the Place_Tool, the Radioactive_Source) toggles it; another Tool
 * closes an open Tool popover and leaves any other popover as it was.
 * @param {{ popover: string }} host @param {string} key
 */
export function toolPopover(host, key) {
  if (toolPopoverId(key)) host.popover = host.popover === key ? "" : key;
  else if (toolPopoverId(host.popover)) host.popover = "";
}
