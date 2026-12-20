/**
 * The Radiation Tools in the pointer router (subatomic-expansion task 3.13;
 * Req 17.4, 17.5, 17.8; design Component 10; canvas-first-ui §27, §30). Pure
 * over its injected dependencies (node tests, no DOM).
 *
 * - Radioactive_Source (`source`): a lone primary press anywhere, on an atom
 *   or on empty space, is a press with the `emit` intent
 *   (`sandboxFieldExplore.js` `downGesture`). Released as a tap it places an
 *   isotropic source at the down point, or removes the source drawn there
 *   (`radiationTap`); dragged past the drag threshold it aims a collimated
 *   beam from the down point along the drag, through the router's one-aim
 *   path (`emitAim`: `begin`, `move`, `release`, `cancel`), and the release
 *   places it. The secondary button still aims the Slingshot (Req 8.8).
 * - Geiger_Counter (`geiger`): a PAN_TOOLS Tool, the Explore_Tool plus
 *   counting: a one-pointer drag pans, and a tap anywhere places the
 *   detector region, or removes it when the tap is inside it.
 * Two or more pointers are the Camera under both, through the §27 arbiter,
 * early or late: a pinch places, aims, and removes nothing (Req 17.8), and a
 * promotion cancels a beam aim with no source placed. A tap while the scene
 * has the Subatomic_Layer off places nothing (the page's `tap` returns
 * false) and selects, as under the Explore_Tool.
 * - Track inspection (task 13.22, `trackTap`): a tap that no Tool took and
 *   that would select, under any Tool, first asks the page's track pick,
 *   which picks the track drawn nearest it unless an atom is under it; a
 *   picked track selects nothing.
 * @module pages/sandbox/sandboxFieldRadiation
 */
import {
  ELECTRON,
  GEIGER,
  PHOTON,
  SOURCE,
  SPECTROMETER,
} from "#sim/trapToolRegistry.js";

/** The Radiation Tools, in Toolbar order. */
export const RADIATION_TOOLS = Object.freeze([
  PHOTON,
  ELECTRON,
  SOURCE,
  GEIGER,
  SPECTROMETER,
]);
/** The press intent of the Radioactive_Source: a drag aims its beam. */
export const EMIT = "emit";
/** The press intent of the Photon_Source: a drag aims its laser. */
export const EMIT_PHOTON = "emitPhoton";
/** The press intent of the Electron_Gun: a drag aims its electron beam. */
export const EMIT_ELECTRON = "emitElectron";
/** The press intent of the Spectrometer: a drag selects its region. */
export const MEASURE_SPECTRUM = "measureSpectrum";

/** True for a Radiation Tool. @param {unknown} toolId */
export const isRadiationTool = (toolId) =>
  RADIATION_TOOLS.includes(/** @type {string} */ (toolId));

/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Gesture} Gesture */
/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Pt} Pt */
/** @typedef {(toolId: string, p: Pt) => boolean} RadiationTap  true when it placed or removed */
/**
 * @typedef {{ begin(id: unknown, ids: Set<number>, p: Pt, intent?: string): void,
 *   move(id: unknown, p: Pt): void, release(id: unknown): void, cancel(id: unknown): void }} Aim
 */

/**
 * Run the Radiation path for the released tap `g` under the Tool `toolId`.
 * @param {RadiationTap | undefined} tap @param {string} toolId @param {Gesture} g
 * @returns {boolean} true when the tap placed or removed a source or the detector
 */
export function radiationTap(tap, toolId, g) {
  if (!tap || !isRadiationTool(toolId)) return false;
  return tap(toolId, { x: g.p0.x, y: g.p0.y }) === true;
}

/**
 * Run the track pick for the released tap `g` (subatomic task 13.22, Req
 * 47.1), after the Tools' own taps, in place of the selection: `pick` gets
 * the down point and the atom the tap began on (−1 for none), which comes
 * first (`sandboxTrackPick.js`).
 * @param {((p: Pt, atomId: number) => boolean) | undefined} pick @param {Gesture} g
 * @returns {boolean} true when the tap picked a track (it then selects nothing)
 */
export function trackTap(pick, g) {
  return pick?.({ x: g.p0.x, y: g.p0.y }, g.atomId) === true;
}

/**
 * The router's one aim: the Slingshot `sling`, or the source's beam `emit`
 * for a press whose intent is EMIT. The one that began gets the rest of the
 * gesture, whatever Tool is chosen meanwhile.
 * @param {Aim} sling @param {Aim} emit
 * @returns {Aim}
 */
export function emitAim(sling, emit) {
  /** @type {Aim | null} */
  let on = null;
  const end = (
    /** @type {'release' | 'cancel'} */ how,
    /** @type {unknown} */ id,
  ) => {
    const a = on;
    on = null;
    a?.[how](id);
  };
  return {
    begin(id, ids, p, intent) {
      on =
        intent === EMIT ||
        intent === EMIT_PHOTON ||
        intent === EMIT_ELECTRON ||
        intent === MEASURE_SPECTRUM
          ? emit
          : sling;
      on.begin(id, ids, p, intent);
    },
    move: (id, p) => on?.move(id, p),
    release: (id) => end("release", id),
    cancel: (id) => end("cancel", id),
  };
}
