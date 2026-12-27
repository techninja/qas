/**
 * The Build Interaction_Context's Toolbar items (canvas-first-ui tasks 30.1,
 * 30.2; Req 37.1, 37.4, 37.9, 38.11; design §30), kept beside
 * toolbarItems.js, which is at its 150-line limit. Pure.
 *
 * - `place`: the Place_Tool and its Element_Palette (`toolbarPlace.js`).
 * - `erase`: the Erase_Tool, a `tool` (`aria-pressed`): a tap on an atom
 *   erases it, a second tap on its molecule within the Erase_Window erases
 *   the rest (`sandboxFieldErase.js`).
 * - `undo`: Edit_Undo, an `action` firing `toolbar-action` `undo` that the
 *   page runs (`sandboxEdit.js`). It is disabled (`aria-disabled`, and a
 *   tap does nothing) while the ToolbarView's `canUndo` is false, with its
 *   name saying so.
 * `contextOf` puts all three in the Build group (`toolbarContexts.js`).
 * @module utils/toolbarBuild
 */
import { ERASE } from '#sim/trapToolRegistry.js';
import { PLACE_ITEM, PLACE_KEY, toolPopoverId } from '#utils/toolbarPlace.js';

export { PLACE_ITEM, PLACE_KEY, toolPopoverId };

/** @typedef {import('./toolbarItems.js').ToolbarItem} ToolbarItem */
/** @typedef {import('./toolbarItems.js').ItemFace} ItemFace */

/** The Erase_Tool's item key (its Tool id) and the Edit_Undo action's. */
export const ERASE_KEY = ERASE;
export const UNDO_KEY = 'undo';

/** @type {Readonly<ToolbarItem>} */
export const ERASE_ITEM = Object.freeze({
  key: ERASE_KEY,
  kind: 'tool',
  icon: 'erase',
  label: 'Erase atoms: tap an atom, tap its molecule again to erase the rest',
});

/** @type {Readonly<ToolbarItem>} */
export const UNDO_ITEM = Object.freeze({
  key: UNDO_KEY,
  kind: 'action',
  icon: 'undo',
  label: 'Undo the last add or erase',
});

/** The Build context's items in Toolbar order. @type {readonly ToolbarItem[]} */
export const BUILD_ITEMS = Object.freeze([PLACE_ITEM, ERASE_ITEM, UNDO_ITEM]);

/**
 * The face `f` of the item `key` with the Build state of `v` applied: Undo
 * is disabled, and named so, while there is nothing to undo.
 * @param {ItemFace} f @param {string} key @param {{ canUndo?: boolean }} v
 * @returns {ItemFace}
 */
export function buildFace(f, key, v) {
  if (key !== UNDO_KEY || v.canUndo) return f;
  return { ...f, disabled: true, label: `${f.label} (nothing to undo)` };
}
