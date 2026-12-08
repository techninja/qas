/**
 * The Mode_Chip face (canvas-first-ui tasks 30.1, 30.2; Req 37.11, 37.12,
 * 37.15; design §30; Property 53). Pure.
 *
 * The Mode_Chip shows exactly while an editing Tool is active, naming the
 * mode so a tap never edits the scene by surprise: the Place_Tool reads
 * "Placing" and the chosen element's symbol ("Placing O"), in the Build
 * tint; the Erase_Tool reads "Erasing" in a warning red (ERASING_TINT),
 * because its tap removes atoms. Every other Tool hides it. The face takes
 * no Toolbar state, so the Toolbar being shown or autohidden never changes
 * it (Req 37.11).
 * @module utils/modeChip
 */
import { ERASE, PLACE } from '#sim/trapToolRegistry.js';
import { contextOf } from '#utils/toolbarContexts.js';

/**
 * @typedef {{ shown: boolean, text: string, icon: string, tint: string }} ModeChipFace
 *   `icon` is a UI_ICONS key; `tint` a CSS colour ('' while hidden)
 */

/** The face while no editing Tool is active. @type {Readonly<ModeChipFace>} */
export const HIDDEN_FACE = Object.freeze({ shown: false, text: '', icon: '', tint: '' });

/** The Erasing face's warning red (Tailwind red-400), at least 3:1 on the chip's dark glass. */
export const ERASING_TINT = '#f87171';

/**
 * The Mode_Chip face for the active Tool `tool` and the Element_Palette's
 * chosen `element` (a symbol, or '' while none is chosen; the Erasing face
 * ignores it).
 * @param {string} tool @param {string} [element]
 * @returns {ModeChipFace}
 */
export function modeChipFace(tool, element = '') {
  if (tool === ERASE) return { shown: true, text: 'Erasing', icon: 'erase', tint: ERASING_TINT };
  if (tool !== PLACE) return { ...HIDDEN_FACE };
  const sym = String(element ?? '').trim();
  return {
    shown: true,
    text: sym ? `Placing ${sym}` : 'Placing',
    icon: 'place',
    tint: contextOf(PLACE)?.tint ?? '',
  };
}
