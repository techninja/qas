/**
 * How a pointer-down becomes a gesture in the pointer router, the
 * Explore_Tool's path included (canvas-first-ui task 29.1; Req 9.4, 37.13,
 * 38.12, 38.13; design §31; split from `sandboxFieldRoute.js`).
 *
 * The arbiter (`classifyDown`, `sandboxFieldRouteCamera.js`) gives 'tool',
 * 'pan', or 'camera' from the Pointer_Count and the Gesture_Window. Under the
 * Explore_Tool a lone press on an atom ('tool') becomes a 'pan': the Camera
 * begins at once, so a one-pointer drag pans wherever it began, which refines
 * Req 9.4 for this Tool only. The pressed atom stays on the gesture, so a
 * tap (released with no drag, no long press, and no second pointer) selects
 * it by the Selection model of Req 5, as an empty-space tap empties the
 * Selection. The Explore_Tool holds no Trap and sends no Command. Two or more
 * pointers stay the Camera through the arbiter (Req 37.13), and the
 * secondary button still aims the Slingshot (Req 8.8). Nothing here reads the
 * pointer type (Req 28.7).
 * @module pages/sandbox/sandboxFieldExplore
 */
import {
  ELECTRON,
  ERASE,
  EXPLORE,
  GEIGER,
  PHOTON,
  PLACE,
  SLINGSHOT,
  SOURCE,
  SPECTROMETER,
} from "#sim/trapToolRegistry.js";
import {
  SECONDARY_BUTTON,
  newGesture,
} from "#pages/sandbox/sandboxFieldGesture.js";
import { classifyDown } from "#pages/sandbox/sandboxFieldRouteCamera.js";
import {
  EMIT,
  EMIT_ELECTRON,
  EMIT_PHOTON,
  MEASURE_SPECTRUM,
} from "#pages/sandbox/sandboxFieldRadiation.js";

/**
 * The Tools under which a lone press on an atom pans and a tap selects: the
 * Explore_Tool, the Place_Tool, whose empty-space tap places (task 30.1,
 * `sandboxFieldPlace.js`), the Erase_Tool, whose tap on an atom erases
 * (task 30.2, `sandboxFieldErase.js`), and the Geiger_Counter, whose tap
 * places its detector (subatomic task 3.13, `sandboxFieldRadiation.js`).
 * Under the Radioactive_Source a lone primary press anywhere is an EMIT
 * press instead: a tap places a source and a drag aims its beam.
 */
export const PAN_TOOLS = Object.freeze([EXPLORE, PLACE, ERASE, GEIGER]);

/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Gesture} Gesture */
/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Pt} Pt */
/** @typedef {import('#pages/sandbox/sandboxFieldArbiter.js').GestureKind} GestureKind */

/**
 * The gesture of a pointer going down at `p` at `t` ms with mouse `button`
 * on `hit` (the atom under it, or none), beside the pointers in `gestures`,
 * under the active Tool `toolId` (a PAN_TOOLS Tool pans from an atom too).
 * `kind` is its path ('tool' runs the Tool;
 * 'pan' and 'camera' are the Camera), and `g` is a press on the atom or a
 * Camera gesture. Its intent is `aim` under the Slingshot or with the
 * secondary button (Req 8.7, 8.8), else `grab`; it is a tap unless the
 * gesture is a multi-pointer Camera one.
 * @param {Map<unknown, Gesture>} gestures @param {{ id: number } | null | undefined} hit
 * @param {Pt} p @param {number} button @param {string} toolId @param {number} t
 * @returns {{ kind: GestureKind, g: Gesture }}
 */
export function downGesture(gestures, hit, p, button, toolId, t) {
  const aim = button === SECONDARY_BUTTON || toolId === SLINGSHOT;
  const arb = classifyDown(gestures, !!hit, t);
  const explore = arb === "tool" && PAN_TOOLS.includes(toolId) && !aim;
  const emit =
    arb !== "camera" &&
    (toolId === SOURCE ||
      toolId === PHOTON ||
      toolId === ELECTRON ||
      toolId === SPECTROMETER) &&
    !aim; // on empty space too
  const intent =
    toolId === PHOTON && emit
      ? EMIT_PHOTON
      : toolId === ELECTRON && emit
        ? EMIT_ELECTRON
        : toolId === SPECTROMETER && emit
          ? MEASURE_SPECTRUM
          : emit
            ? EMIT
            : aim
              ? "aim"
              : "grab";
  const g = newGesture(arb === "tool" && hit ? hit.id : -1, p, intent, t);
  if (explore) g.mode = "camera"; // the atom stays: a tap on it selects (Req 38.12)
  if (emit) g.mode = "press"; // a tap places a source, a drag aims its beam
  g.tap = arb !== "camera";
  return { kind: explore ? "pan" : emit ? "tool" : arb, g };
}

/**
 * What a Camera gesture released as a tap selects: its atom (a tap under
 * the Explore_Tool), else empty space, which empties the Selection (Req 5.3).
 * Before it selects, the router asks the track pick (subatomic task 13.22,
 * `sandboxFieldRadiation.js` `trackTap`, through `editTap`): with no atom
 * under the tap, a track drawn within 24 CSS px is picked instead, and the
 * Selection is left as it was. So a tap on an atom still selects it, but
 * in the Cloud_Chamber_View, which draws no atom, where a track comes first.
 * @param {Gesture} g
 */
export const tapHit = (g) => (g.atomId >= 0 ? { id: g.atomId } : null);
