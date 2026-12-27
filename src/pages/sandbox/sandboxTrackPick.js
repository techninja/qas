/**
 * Track picking on the sandbox page (subatomic-expansion task 13.22; Req
 * 47.1; design Component 26 "Track inspection"): the pointer router's
 * `track` tap (`sandboxFieldRadiation.js` `trackTap`), bound by
 * `sandboxFieldPointer.js`.
 *
 * - When: while the Radiation_Analysis is open in its Tracks mode or the
 *   Cloud_Chamber_View is on, with the store held and fed
 *   (`radiationStore`, held by the panel or the chamber toggle, OD26) and
 *   of the mirrored epoch. Otherwise it returns false at once.
 * - What: `pickTrack` (trackPick.js) over the store's Track_Index, through
 *   the track frame of the last drawn view (rendererTracksView.js), at the
 *   fade clock, within `TRACK_PICK_PX` CSS px (in canvas px); the atom
 *   under the tap first, except in the chamber view, where no atom is
 *   drawn. With no track near it returns false, and the tap selects as
 *   before.
 * - A pick is held (rendererTracksPick.js) with its birth entry, so the
 *   Tracks mode shows its details and the Track_Renderer its highlight. In
 *   the chamber view it opens the panel in its Tracks mode (the panel
 *   binding's `showTracks`, set with `setTrackPanel`).
 * Nothing here sends a Command (Req 44.6).
 * @module pages/sandbox/sandboxTrackPick
 */
import { bridge } from '#sim/wasmBridgeState.js';
import { lastView } from '#sim/renderPick.js';
import { chamberView, trackClock } from '#sim/rendererTracks.js';
import { trackFrame } from '#sim/rendererTracksView.js';
import { radiationStore } from '#sim/radiationStore.js';
import { TRACK_PICK_PX, pickTrack } from '#sim/trackPick.js';
import { heldPick, holdPick } from '#sim/rendererTracksPick.js';
import { birthEntry } from '#sim/trackDetails.js';

/**
 * The Radiation_Analysis panel's hooks: open in its Tracks mode, and open
 * it there. Its binding sets them (`sandboxRadiationAnalysis.js`), so this
 * module, which the pointer binding imports, imports no component.
 */
const panel = { shown: () => false, show: () => {} };
/** Set the panel's hooks. @param {Partial<typeof panel>} hooks */
export const setTrackPanel = (hooks) => void Object.assign(panel, hooks);

/** Canvas px per CSS px of `canvas` (1 before layout). @param {HTMLCanvasElement} canvas */
export function canvasPerCss(canvas) {
  const w = canvas.getBoundingClientRect?.().width ?? 0;
  return w > 0 ? canvas.width / w : 1;
}

/**
 * The router's track tap on `canvas`: true when the tap at canvas point `p`,
 * with the atom `atomId` under it (−1 for none), picked a track.
 * @param {HTMLCanvasElement} canvas
 * @returns {(p: { x: number, y: number }, atomId: number) => boolean}
 */
export function createTrackTap(canvas) {
  return (p, atomId) => {
    const chamber = chamberView();
    const store = radiationStore();
    const view = lastView();
    if (!store || !view || bridge.lastEpoch > store.epoch || !(chamber || panel.shown())) return false; // prettier-ignore
    const hit = pickTrack({
      index: store.index,
      f: trackFrame(view, canvas.width, canvas.height),
      p,
      radius: TRACK_PICK_PX * canvasPerCss(canvas),
      now: trackClock(),
      atomId: chamber ? -1 : atomId,
      held: heldPick()?.rec ?? null,
    });
    if (!hit) return false;
    holdPick({ entry: birthEntry(hit.rec), rec: hit.rec, lit: true, epoch: store.epoch });
    if (chamber) panel.show();
    return true;
  };
}
