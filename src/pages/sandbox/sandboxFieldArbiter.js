/**
 * Touch gesture arbitration (canvas-first-ui task 28.1; Req 34; design §27):
 * the path a canvas pointer-down takes, decided from the Pointer_Count and
 * the Gesture_Window (`GESTURE_WINDOW_MS`) only. It reads neither the
 * per-event pointer type (Req 28.7, 34.8) nor the active Tool, so a mouse,
 * a pen, and a finger arbitrate alike, under every Tool. Pure.
 *
 * The rules, for the pointer going down (`pointerCount` counts it):
 * - one pointer: on an atom it runs the active Tool ('tool', Req 34.2), on
 *   empty space it pans the Camera ('pan', 34.3). A mouse is one pointer, so
 *   the desktop interactions of Req 6, 8 and 9 never leave this case (34.7);
 * - two pointers: the Camera ('camera', 34.1), whatever lies under them,
 *   except the deliberate two-atom split: the first pointer has held an atom
 *   past the Gesture_Window and the second lands on an atom, which runs the
 *   Tool for the second pointer and keeps both single-atom Traps ('tool',
 *   34.5, the new entry condition of Req 6.6). A second pointer within the
 *   window is always the Camera (34.4, 34.6);
 * - three or more pointers: the Camera.
 * On 'camera' the router (`sandboxFieldRouteCamera.js`) ends every other
 * pointer's Tool gesture with no fire, so a Trap the first pointer began is
 * cleared with no Impulse (34.4), and moves every pointer to the Camera,
 * which sends no Command (34.1).
 * @module pages/sandbox/sandboxFieldArbiter
 */
import { GESTURE_WINDOW_MS } from '#pages/sandbox/sandboxFieldGesture.js';

export { GESTURE_WINDOW_MS };

/** @typedef {'tool' | 'pan' | 'camera'} GestureKind */
/**
 * One pointer-down to classify.
 * @typedef {object} GestureInput
 * @property {number} pointerCount  the Pointer_Count, the pointer going down included
 * @property {number} [firstDownAt]  ms, when the first pointer went down
 * @property {boolean} firstHeldAtom  the first pointer holds an atom for a grab Tool;
 *   for a lone pointer, that it is on an atom
 * @property {boolean} [onAtom]  the pointer going down lands on an atom (default
 *   `firstHeldAtom`: a lone pointer is the first)
 * @property {number} now  ms, when this pointer went down
 */

/**
 * True while `now` is within the Gesture_Window of `firstDownAt` (both ms):
 * at most GESTURE_WINDOW_MS later. An unknown or non-numeric time counts as
 * within, so it never opens the deliberate split.
 * @param {number | undefined} firstDownAt @param {number} now
 */
export const withinWindow = (firstDownAt, now) =>
  !(Number(now) - Number(firstDownAt) > GESTURE_WINDOW_MS);

/**
 * The deliberate two-atom split (Req 34.5): the first pointer held an atom
 * past the Gesture_Window and the second lands on an atom.
 * @param {GestureInput} g
 */
export const isSplit = ({ pointerCount, firstDownAt, firstHeldAtom, onAtom, now }) =>
  pointerCount === 2 && !!firstHeldAtom && !!onAtom && !withinWindow(firstDownAt, now);

/**
 * Classify a pointer-down (Req 34.1–34.6, 34.8).
 * @param {GestureInput} g @returns {GestureKind}
 */
export function classifyGesture({ pointerCount, firstDownAt, firstHeldAtom, onAtom, now }) {
  const atom = onAtom ?? firstHeldAtom;
  if (pointerCount <= 1) return atom ? 'tool' : 'pan';
  return isSplit({ pointerCount, firstDownAt, firstHeldAtom, onAtom: atom, now })
    ? 'tool'
    : 'camera';
}
