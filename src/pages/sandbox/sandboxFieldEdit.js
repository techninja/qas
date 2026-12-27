/**
 * The scene-editing tap in the pointer router (canvas-first-ui tasks 30.1,
 * 30.2; Req 37.3, 37.5, 37.6, 37.13; design §30; split from
 * `sandboxFieldRoute.js`, which is at its 150-line limit). A one-pointer
 * Camera gesture released as a tap edits under an editing Tool: an
 * empty-space tap under the Place_Tool places (`sandboxFieldPlace.js`), a
 * tap on an atom under the Erase_Tool erases (`sandboxFieldErase.js`).
 * A tap under a Radiation Tool (subatomic task 3.13) places or removes a
 * source or the Geiger_Counter's detector (`sandboxFieldRadiation.js`); the
 * Radioactive_Source's tap is a press, so the router also asks here on that
 * path. A tap no Tool took asks the track pick last (subatomic task 13.22,
 * `trackTap`): near a drawn track, with no atom under it, it picks the
 * track. Every other tap selects, as under the Explore_Tool. A
 * multi-pointer gesture is no tap, so it never reaches here (Req 37.13). Pure.
 * @module pages/sandbox/sandboxFieldEdit
 */
import { placeTap } from '#pages/sandbox/sandboxFieldPlace.js';
import { eraseTap } from '#pages/sandbox/sandboxFieldErase.js';
import { radiationTap, trackTap } from '#pages/sandbox/sandboxFieldRadiation.js';

/**
 * Run the editing path for the released tap `g` under the Tool `toolId`.
 * @param {Pick<import('#pages/sandbox/sandboxFieldRouteStart.js').RouterDeps,
 *   'place' | 'erase' | 'radiation' | 'track'>} deps
 * @param {string} toolId @param {import('#pages/sandbox/sandboxFieldGesture.js').Gesture} g
 * @returns {boolean} true when the tap placed, erased, ran a Radiation Tool or picked a
 *   track (it selects nothing)
 */
export const editTap = (deps, toolId, g) =>
  placeTap(deps.place, toolId, g) ||
  eraseTap(deps.erase, toolId, g) ||
  radiationTap(deps.radiation, toolId, g) ||
  trackTap(deps.track, g);
