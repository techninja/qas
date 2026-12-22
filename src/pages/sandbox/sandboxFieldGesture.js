/**
 * Gesture model of the pointer router (`sandboxFieldRoute.js`, canvas-first-ui
 * tasks 8.6, 19.5, 28.1): the thresholds, the per-pointer gesture record, and
 * the choice between a single and a group Trap.
 *
 * Thresholds (CSS px, ms):
 * - GESTURE_WINDOW_MS (200 ms, band 150–250 ms, Req 34.9): a second pointer
 *   down within it of the first makes the gesture the Camera
 *   (`sandboxFieldArbiter.js`). A two-finger touch lands its second finger
 *   well inside it; a deliberate grab-then-second-grab crosses it.
 * - DRAG_THRESHOLD_PX (8 px): a press that moves farther is a drag.
 * - LONG_PRESS_MS (500 ms, the usual touch long press): a press held that
 *   long without resolving is a long press.
 * - LONG_PRESS_SLOP_PX (12 px, Req 8.9): while a long press that would aim
 *   is pending, a grab press stays a press until it moves this far, so a
 *   fingertip's jitter during the hold does not turn it into a Trap. 12 px is
 *   1.5 × the drag threshold: task 19.3 saw the 8 px threshold double as the
 *   long-press tolerance, so any wobble past it during the 500 ms dropped
 *   the long press. Once a press has resolved (Trap or aim) it never changes.
 * A press released before it resolves is a tap.
 *
 * Intent, fixed at pointerdown: `aim` (the Slingshot is the active Tool, or
 * the secondary button, Req 8.7, 8.8) resolves to a Slingshot aim at the
 * drag threshold; `emit` (the Radioactive_Source, subatomic task 3.13) to
 * its beam aim, by the same path; `grab` resolves to a Trap; `none` (an aim
 * refused because another pointer aims) resolves to nothing.
 * @module pages/sandbox/sandboxFieldGesture
 */
import { selectionKind } from '#pages/sandbox/sandboxFieldSelect.js';

/** ms after a first pointer down in which a second pointer makes the gesture the Camera (Gesture_Window). */
export const GESTURE_WINDOW_MS = 200;
/** px a press may move before it is a drag. */
export const DRAG_THRESHOLD_PX = 8;
/** ms a still press on an atom takes to become a long press. */
export const LONG_PRESS_MS = 500;
/** px a grab press may move while a long press that would aim is pending (Long_Press_Slop). */
export const LONG_PRESS_SLOP_PX = 12;
/** `PointerEvent.button` of the secondary (right) mouse button or pen barrel button. */
export const SECONDARY_BUTTON = 2;

/** @typedef {{ x: number, y: number }} Pt  canvas px */
/** @typedef {import('#pages/sandbox/sandboxFieldSelect.js').Selection} Selection */
/** @typedef {'press' | 'trap' | 'aim' | 'camera'} Mode */
/** @typedef {'grab' | 'aim' | 'emit' | 'emitPhoton' | 'emitElectron' | 'measureSpectrum' | 'none'} Intent */
/**
 * One pointer's gesture.
 * @typedef {object} Gesture
 * @property {Mode} mode
 * @property {Intent} intent  what a drag of the press resolves to
 * @property {number} atomId  the pressed atom, -1 on empty space
 * @property {Pt} p0  down point
 * @property {Pt} p  latest point
 * @property {number} t0  down time, ms
 * @property {boolean} tap  still a tap
 * @property {unknown} timer  long-press timer handle, or null
 * @property {Set<number> | null} ids  the atom ids of a group Trap
 * @property {{ x: number, y: number } | null} at  latest trap target, pm
 */

/**
 * A new gesture down at `p` at time `t0` (ms): a press on atom `atomId`, or a
 * Camera gesture (-1).
 * @param {number} atomId @param {Pt} p @param {Intent} [intent] @param {number} [t0]
 * @returns {Gesture}
 */
export function newGesture(atomId, p, intent = 'grab', t0 = 0) {
  return {
    mode: atomId >= 0 ? 'press' : 'camera',
    intent,
    atomId,
    p0: { x: p.x, y: p.y },
    p: { x: p.x, y: p.y },
    t0,
    tap: true,
    timer: null,
    ids: null,
    at: null,
  };
}

/** Distance of `g` from its down point, px. @param {Gesture} g */
const moved = (g) => Math.hypot(g.p.x - g.p0.x, g.p.y - g.p0.y);

/** True once `g` moved more than DRAG_THRESHOLD_PX from its down point. @param {Gesture} g */
export const isDrag = (g) => moved(g) > DRAG_THRESHOLD_PX;

/**
 * px the press `g` may move before it resolves: LONG_PRESS_SLOP_PX for a
 * grab press while its long-press timer runs (the long press would aim),
 * else DRAG_THRESHOLD_PX.
 * @param {Gesture} g
 */
export const pressLimit = (g) =>
  g.intent === 'grab' && g.timer !== null && g.timer !== undefined
    ? LONG_PRESS_SLOP_PX
    : DRAG_THRESHOLD_PX;

/** True once the press `g` moved past its `pressLimit`. @param {Gesture} g */
export const pressResolves = (g) => moved(g) > pressLimit(g);

/**
 * `sel` when it is a molecule Selection holding `atomId`, else null.
 * @param {Selection} sel @param {number} atomId @returns {Selection | null}
 */
export function moleculeHolding(sel, atomId) {
  return selectionKind(sel) === 'molecule' && sel.moleculeIds.has(atomId) ? sel : null;
}

/**
 * The Trap for pointer `pid` grabbing `atomId`: the Selection to grab as a
 * group (the atom is in the selected molecule and no other pointer traps that
 * molecule), else a single Trap; `partners` are the other pointers whose
 * group Trap holds `atomId`, which become single Traps on their own atoms so
 * two fingers pull the molecule apart (design §5, Req 6.6).
 * @param {Map<unknown, Gesture>} gestures @param {unknown} pid
 * @param {number} atomId @param {Selection} sel
 * @returns {{ group: Selection | null, partners: [unknown, Gesture][] }}
 */
export function trapPlan(gestures, pid, atomId, sel) {
  /** @type {[unknown, Gesture][]} */
  const partners = [];
  for (const [q, o] of gestures) {
    if (q !== pid && o.mode === 'trap' && o.ids?.has(atomId)) partners.push([q, o]);
  }
  return {
    group: partners.length ? null : moleculeHolding(sel, atomId),
    partners,
  };
}
