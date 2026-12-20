/**
 * How a press resolves in the pointer router (`sandboxFieldRoute.js`, split
 * from it): start a Trap (single, group, or a two-finger split, Req 6.1,
 * 6.6, 6.7) or start the one Slingshot aim (Req 8.1, 8.7, 8.8).
 * @module pages/sandbox/sandboxFieldRouteStart
 */
import * as G from "#pages/sandbox/sandboxFieldGesture.js";

/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Pt} Pt */
/** @typedef {import('#pages/sandbox/sandboxFieldGesture.js').Gesture} Gesture */
/** @typedef {import('#pages/sandbox/sandboxFieldSelect.js').Selection} Selection */
/** @typedef {{ set(fn: () => void, ms: number): unknown, clear(h: unknown): void }} Timer */
/**
 * @typedef {object} RouterDeps
 * @property {(p: Pt) => { id: number } | null | undefined} pick  atom under p, or none
 * @property {(p: Pt, atomId: number) => { x: number, y: number }} toWorld  trap target, pm
 * @property {ReturnType<import('#sim/trapTool.js').createTrapTool>} traps  also the active Tool
 * @property {{ begin(id: unknown, p: Pt): void, update(id: unknown, p: Pt): unknown,
 *   end(id: unknown): void }} camera
 * @property {{ begin(id: unknown, ids: Set<number>, p: Pt, intent?: string): void,
 *   move(id: unknown, p: Pt): void, release(id: unknown): void, cancel(id: unknown): void }} aim
 *   the Slingshot, or the Radioactive_Source's beam for the `emit` intent (`emitAim`)
 * @property {{ get(): Selection, set(sel: Selection): void }} selection
 * @property {(id: number) => Iterable<number>} moleculeOf  e.g. `clusterIds`
 * @property {Timer} [timer]
 * @property {() => number} [now]  ms clock for a down with no event time (default
 *   `performance.now`, the clock of `Event.timeStamp`)
 * @property {boolean} [longPressAim]  a long press under a grab Tool aims (a coarse
 *   Primary_Pointer, read once at boot, Req 28.5); default false
 * @property {(p: Pt) => unknown} [place]  place the armed element at canvas point p: an
 *   empty-space tap under the Place_Tool (`sandboxFieldPlace.js`, task 30.1); none: no placing
 * @property {(atomId: number, t: number) => unknown} [erase]  erase for a tap on the atom at
 *   down time t ms under the Erase_Tool (`sandboxFieldErase.js`, task 30.2); none: no erasing
 * @property {(toolId: string, p: Pt) => boolean} [radiation]  a tap at canvas point p under a
 *   Radiation Tool (`sandboxFieldRadiation.js`, subatomic task 3.13); none: no Radiation taps
 * @property {(p: Pt, atomId: number) => boolean} [track]  a tap no Tool took, at canvas point p
 *   on atom atomId (−1: none), picks a track (`sandboxTrackPick.js`, subatomic task 13.22);
 *   none: no track picking
 */

/**
 * @param {RouterDeps} deps @param {Map<unknown, Gesture>} gestures @param {Timer} timer
 */
export function createStarters(deps, gestures, timer) {
  const { toWorld, traps, aim, selection } = deps;

  /** Stop `g`'s long-press timer. @param {Gesture} g */
  function stopTimer(g) {
    if (g.timer != null) timer.clear(g.timer);
    g.timer = null;
  }

  /** The press of `pid` became a drag: grab. @param {unknown} pid @param {Gesture} g */
  function startTrap(pid, g) {
    stopTimer(g);
    g.mode = "trap";
    g.at = toWorld(g.p, g.atomId);
    const { group, partners } = G.trapPlan(
      gestures,
      pid,
      g.atomId,
      selection.get(),
    );
    if (group) {
      g.ids = new Set(group.moleculeIds);
      traps.grabSelection(pid, group, g.at);
    } else traps.grabAtom(pid, g.atomId, g.at);
    for (const [q, o] of partners) {
      o.ids = null;
      traps.grabAtom(q, o.atomId, o.at);
    }
  }

  /**
   * Aim the Slingshot from `from` on the Selection holding the pressed atom,
   * else on the atom; a drag start (`from` is the down point) also sends the
   * pointer's current point, so the pull-back counts from the press.
   * @param {unknown} pid @param {Gesture} g @param {Pt} from
   * @returns {boolean} false, with nothing changed, while another pointer aims
   */
  function startAim(pid, g, from) {
    if ([...gestures.values()].some((o) => o.mode === "aim")) return false;
    stopTimer(g);
    g.mode = "aim";
    const sel = G.moleculeHolding(selection.get(), g.atomId);
    const ids = new Set(sel ? sel.moleculeIds : [g.atomId]);
    // The Radioactive_Source's beam aim is told its intent (`emitAim`, subatomic task 3.13).
    if (
      g.intent === "emit" ||
      g.intent === "emitPhoton" ||
      g.intent === "emitElectron" ||
      g.intent === "measureSpectrum"
    )
      aim.begin(pid, ids, { ...from }, g.intent);
    else aim.begin(pid, ids, { ...from });
    if (from !== g.p) aim.move(pid, { ...g.p });
    return true;
  }

  return { startTrap, startAim, stopTimer };
}
