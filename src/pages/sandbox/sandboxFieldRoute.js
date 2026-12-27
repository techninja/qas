/**
 * Pointer routing on the sim canvas (canvas-first-ui tasks 8.6, 19.5, 28.1;
 * Req 5.1–5.3, 6.1, 6.5, 6.8, 8.1, 8.7–8.9, 9.4, 9.5, 28.3–28.5, 34; design
 * §4, §19, §27). Pure over its injected dependencies (node tests, no DOM).
 * pointerdown picks an atom or empty space and asks the arbiter
 * (`sandboxFieldRouteCamera.js`) for its path from the Pointer_Count and the
 * Gesture_Window (Req 34):
 * - 'tool' (a lone pointer on an atom, or the deliberate two-atom split) →
 *   'press', with an intent fixed at pointerdown, until the first of
 *   - a drag past `pressLimit`. Intent `aim` (the Slingshot is the active
 *     Tool, Req 8.7, 28.3, or the secondary button under any Tool, 8.8)
 *     aims the Slingshot from the down point; intent `grab` traps: an atom
 *     of the selected molecule grabs the Selection (group Trap, 6.7), any
 *     other atom a single Trap (6.1, 28.4);
 *   - a long press: the Slingshot ('aim', 8.1, 8.9), under intent `aim`
 *     always, under `grab` only with `longPressAim` (a coarse
 *     Primary_Pointer, Req 28.5). With `longPressAim` off a grab press has
 *     no long press: held still and then dragged it still traps;
 *   - a release: a tap, giving `nextSelection` (Req 5.1, 5.2).
 *   The Slingshot aims the Selection when the atom is in it, else that atom.
 *   One Slingshot aims at a time; a press that would aim meanwhile stays a
 *   press and is no tap. A press that resolved never changes again;
 * - 'pan' (a lone pointer on empty space, or on an atom under a PAN_TOOLS
 *   Tool, `sandboxFieldExplore.js`, Req 38.12, 38.13) → a Camera gesture
 *   ('camera', Req 9.5), never a Trap. A tap (no drag, no long press) empties
 *   the Selection, or selects the atom it began on; it places, erases, or
 *   runs a Radiation Tool instead under those Tools (`sandboxFieldEdit.js`),
 *   as a press tap under the Radioactive_Source does (an `emit` press);
 * - 'camera' (two or more pointers, Req 34.1) → every pointer joins the
 *   Camera, its Tool gesture ended with no fire (no Impulse, 34.4), no tap.
 * A one-pointer drag begun on an atom never reaches the Camera (Req 9.4), but under PAN_TOOLS.
 * Each trapping pointer holds its own Trap and trap id (Req 6.5). No atom
 * moves here: Traps and the Slingshot are Commands (Req 6.8), and the Camera
 * sends none. pointercancel ends a gesture with no tap and no fire (Trap
 * released, Slingshot cancelled, Camera let go). Only `button` and the down
 * time are read from the event, never its pointer type (Req 28.7, 34.8).
 * @module pages/sandbox/sandboxFieldRoute
 */
import { nextSelection } from '#pages/sandbox/sandboxFieldSelect.js';
import * as G from '#pages/sandbox/sandboxFieldGesture.js';
import { createStarters } from '#pages/sandbox/sandboxFieldRouteStart.js';
import { createCameraPromotion } from '#pages/sandbox/sandboxFieldRouteCamera.js';
import { downGesture, tapHit } from '#pages/sandbox/sandboxFieldExplore.js';
import { editTap } from '#pages/sandbox/sandboxFieldEdit.js';

export {
  DRAG_THRESHOLD_PX,
  GESTURE_WINDOW_MS,
  LONG_PRESS_MS,
  LONG_PRESS_SLOP_PX,
  SECONDARY_BUTTON,
} from '#pages/sandbox/sandboxFieldGesture.js';

/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Pt} Pt */
/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Mode} Mode */
/** @typedef {import('#pages/sandbox/sandboxFieldRouteStart.js').RouterDeps} RouterDeps */

const realTimer = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h) };

/** @param {RouterDeps} deps */
export function createPointerRouter(deps) {
  const { pick, toWorld, traps, camera, aim, selection, moleculeOf } = deps;
  const { timer = realTimer, longPressAim = false, now = () => performance.now() } = deps;
  /** @type {Map<unknown, import('#pages/sandbox/sandboxFieldGesture.js').Gesture>} pointerId → its gesture */
  const gestures = new Map();
  const { startTrap, startAim, stopTimer } = createStarters(deps, gestures, timer);
  const { endTool, promoteAll } = createCameraPromotion(deps, gestures, stopTimer);
  const tapSelect = (hit) => selection.set(nextSelection(selection.get(), hit, moleculeOf));

  /** Forget `pid` and stop its long-press timer. */
  function take(pid) {
    const g = gestures.get(pid);
    if (g) stopTimer(g);
    gestures.delete(pid);
    return g;
  }

  /** The long-press timer of `pid` fired: a still press aims; a Camera press is no tap. */
  function longPress(pid) {
    const g = gestures.get(pid);
    if (!g) return;
    g.timer = null;
    g.tap = false;
    if (g.mode === 'press' && g.intent !== 'none') startAim(pid, g, g.p);
  }

  /** The press of `pid` moved past its limit: trap, aim, or (aim refused) nothing. */
  function resolve(pid, g) {
    stopTimer(g);
    g.tap = false;
    if (g.intent === 'grab') startTrap(pid, g);
    else if (!startAim(pid, g, g.p0)) g.intent = 'none';
  }

  /** pointercancel: end the gesture with no tap and no fire. */
  function cancel(pid) {
    const g = take(pid);
    if (g?.mode === 'camera') camera.end(pid);
    else if (g) endTool(pid, g);
  }

  return {
    /**
     * pointerdown at `p` with mouse `button` (0 primary, 2 secondary; touch and pen give 0) at
     * `at` ms (the event's timeStamp; default the router's clock). @returns {Mode}
     * @param {unknown} pid @param {Pt} p @param {number} [button] @param {number} [at]
     */
    down(pid, p, button = 0, at) {
      cancel(pid);
      const t = Number.isFinite(at) ? /** @type {number} */ (at) : now();
      const { kind, g } = downGesture(gestures, pick(p), p, button, traps.tool().id, t);
      if (kind === 'camera') promoteAll(); // the others' Tool gestures end, no fire (Req 34.4)
      gestures.set(pid, g);
      if (kind !== 'tool') camera.begin(pid, { ...g.p });
      const holds = kind === 'pan' || (kind === 'tool' && (g.intent === 'aim' || longPressAim));
      if (holds) g.timer = timer.set(() => longPress(pid), G.LONG_PRESS_MS);
      return g.mode;
    },

    /** pointermove; a pointer with no gesture (hover) is ignored. @param {Pt} p */
    move(pid, p) {
      const g = gestures.get(pid);
      if (!g) return;
      g.p = { x: p.x, y: p.y };
      if (g.mode === 'camera') {
        if (G.isDrag(g)) g.tap = false;
        camera.update(pid, { ...g.p });
      } else if (g.mode === 'press' && g.intent !== 'none' && G.pressResolves(g)) resolve(pid, g);
      else if (g.mode === 'trap') traps.moveTrap(pid, (g.at = toWorld(g.p, g.atomId)));
      else if (g.mode === 'aim') aim.move(pid, { ...g.p });
    },

    /** pointerup: tap-select, release the Trap, fire the Slingshot, or end the Camera. */
    up(pid) {
      const [g, tool] = [take(pid), traps.tool().id];
      if (g?.mode === 'press' && g.tap) editTap(deps, tool, g) || tapSelect(tapHit(g));
      else if (g?.mode === 'trap') traps.releaseTrap(pid);
      else if (g?.mode === 'aim') aim.release(pid);
      else if (g?.mode === 'camera') {
        camera.end(pid);
        if (g.tap && !editTap(deps, tool, g)) tapSelect(tapHit(g));
      }
    },

    cancel,

    /** The gesture mode of `pid`, or null. @returns {Mode | null} */
    modeOf: (pid) => gestures.get(pid)?.mode ?? null,
  };
}
