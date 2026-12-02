/**
 * Pointer routing on the sim canvas (canvas-first-ui tasks 8.6, 19.5; Req
 * 5.1–5.3, 6.1, 6.5, 6.8, 8.1, 8.7–8.9, 9.4, 9.5, 28.3–28.5; design §4 and
 * §19). Pure over its injected dependencies, so node tests drive it without
 * a DOM.
 *
 * pointerdown picks an atom or empty space; each pointer then runs its own
 * gesture (thresholds in `sandboxFieldGesture.js`), so fingers work at once:
 * - atom → 'press', with an intent fixed at pointerdown, until the first of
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
 *   press and is no tap. A press that resolved never changes again.
 * - empty space → a Camera gesture ('camera', Req 9.5), never a Trap. A tap
 *   (no drag, no long press, no second camera finger) empties the Selection.
 * A drag begun on an atom never reaches the Camera (Req 9.4). Each trapping
 * pointer holds its own Trap and trap id (Req 6.5). No atom moves here: Traps
 * and the Slingshot are Commands (Req 6.8). pointercancel ends a gesture with
 * no tap and no fire (Trap released, Slingshot cancelled, Camera let go).
 * Only `button` is read from the event, never its pointer type (Req 28.7).
 * @module pages/sandbox/sandboxFieldRoute
 */
import { nextSelection } from '#pages/sandbox/sandboxFieldSelect.js';
import { SLINGSHOT } from '#sim/trapToolRegistry.js';
import * as G from '#pages/sandbox/sandboxFieldGesture.js';
import { createStarters } from '#pages/sandbox/sandboxFieldRouteStart.js';

export {
  DRAG_THRESHOLD_PX,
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
  const { timer = realTimer, longPressAim = false } = deps;
  /** @type {Map<unknown, import('#pages/sandbox/sandboxFieldGesture.js').Gesture>} pointerId → its gesture */
  const gestures = new Map();
  const { startTrap, startAim, stopTimer } = createStarters(deps, gestures, timer);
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
    if (g?.mode === 'trap') traps.releaseTrap(pid);
    else if (g?.mode === 'aim') aim.cancel(pid);
    else if (g?.mode === 'camera') camera.end(pid);
  }

  return {
    /**
     * pointerdown at `p` with mouse `button` (0 primary, 2 secondary; touch and pen give 0).
     * @param {unknown} pid @param {Pt} p @param {number} [button] @returns {Mode}
     */
    down(pid, p, button = 0) {
      cancel(pid);
      const hit = pick(p);
      const aimFirst = button === G.SECONDARY_BUTTON || traps.tool().id === SLINGSHOT;
      const g = G.newGesture(hit ? hit.id : -1, p, aimFirst ? 'aim' : 'grab');
      gestures.set(pid, g);
      if (!hit) {
        const cams = [...gestures.values()].filter((o) => o.mode === 'camera');
        if (cams.length > 1) for (const o of cams) o.tap = false;
        camera.begin(pid, { ...g.p });
      }
      if (!hit || aimFirst || longPressAim) {
        g.timer = timer.set(() => longPress(pid), G.LONG_PRESS_MS);
      }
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
      const g = take(pid);
      if (g?.mode === 'press' && g.tap) tapSelect({ id: g.atomId });
      else if (g?.mode === 'trap') traps.releaseTrap(pid);
      else if (g?.mode === 'aim') aim.release(pid);
      else if (g?.mode === 'camera') {
        camera.end(pid);
        if (g.tap) tapSelect(null);
      }
    },

    cancel,

    /** The gesture mode of `pid`, or null. @returns {Mode | null} */
    modeOf: (pid) => gestures.get(pid)?.mode ?? null,
  };
}
