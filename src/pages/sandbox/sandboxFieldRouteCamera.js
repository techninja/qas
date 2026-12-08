/**
 * The pointer router's side of touch gesture arbitration (canvas-first-ui
 * task 28.1; Req 34; design §27; split from `sandboxFieldRoute.js`): classify
 * a pointer-down from the gestures of the pointers already down with the pure
 * arbiter (`sandboxFieldArbiter.js`), and promote every pointer to the Camera.
 *
 * Promotion ends each pointer's Tool gesture with no fire: a Trap is cleared
 * with the clearing `trap` Command, the same one a release sends, so the atom
 * keeps its current velocity and gets no Impulse (Req 6.4, 34.4); a Slingshot
 * aim is cancelled, so nothing fires and the run state is restored; a press
 * has sent nothing yet. No pointer of the gesture is a tap any more.
 * Each promoted pointer joins the Camera at its current point, not its down
 * point, and the Camera re-bases its gesture from the current view whenever a
 * pointer joins (`sandboxFieldCamera.js`), so a pinch begun over atoms zooms
 * on from where the fingers are with no jump at the moment of promotion.
 * Nothing here reads the pointer type (Req 28.7, 34.8).
 * @module pages/sandbox/sandboxFieldRouteCamera
 */
import { classifyGesture } from '#pages/sandbox/sandboxFieldArbiter.js';

/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Gesture} Gesture */
/** @typedef {import('#pages/sandbox/sandboxFieldRouteStart.js').RouterDeps} RouterDeps */

/**
 * True while `g` holds an atom for a grab Tool: its Trap, or a grab press
 * not resolved yet. A Slingshot aim or an aim press holds no atom to split.
 * @param {Gesture} g
 */
export const holdsAtom = (g) => g.mode === 'trap' || (g.mode === 'press' && g.intent === 'grab');

/**
 * The arbiter's verdict for a pointer going down at `now` (ms), `onAtom` or
 * not, beside the pointers in `gestures` (the new one not yet in it). The
 * Pointer_Count counts it with them; the first pointer is the earliest down.
 * @param {Map<unknown, Gesture>} gestures @param {boolean} onAtom @param {number} now
 * @returns {import('#pages/sandbox/sandboxFieldArbiter.js').GestureKind}
 */
export function classifyDown(gestures, onAtom, now) {
  /** @type {Gesture | null} */
  let first = null;
  for (const o of gestures.values()) if (!first || o.t0 < first.t0) first = o;
  return classifyGesture({
    pointerCount: gestures.size + 1,
    firstDownAt: first?.t0,
    firstHeldAtom: first ? holdsAtom(first) : onAtom,
    onAtom,
    now,
  });
}

/**
 * @param {Pick<RouterDeps, 'traps' | 'aim' | 'camera'>} deps
 * @param {Map<unknown, Gesture>} gestures  pointerId → its gesture
 * @param {(g: Gesture) => void} stopTimer
 */
export function createCameraPromotion({ traps, aim, camera }, gestures, stopTimer) {
  /**
   * End the gesture `g` of `pid` with no tap and no fire: release its Trap
   * or cancel its aim (pointercancel, and promotion).
   * @param {unknown} pid @param {Gesture} g
   */
  function endTool(pid, g) {
    stopTimer(g);
    g.tap = false;
    if (g.mode === 'trap') traps.releaseTrap(pid);
    else if (g.mode === 'aim') aim.cancel(pid);
  }

  /** Move every pointer down to the Camera at its current point, ending its Tool gesture. */
  function promoteAll() {
    for (const [pid, g] of gestures) {
      const joins = g.mode !== 'camera';
      endTool(pid, g);
      g.mode = 'camera';
      g.ids = null;
      if (joins) camera.begin(pid, { ...g.p });
    }
  }

  return { endTool, promoteAll };
}
