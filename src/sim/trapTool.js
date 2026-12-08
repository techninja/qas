/**
 * Trap tools: the active Tool and the per-pointer Traps it sends (canvas-first-ui
 * Req 4.3, 4.4, 6.1, 6.7, 24.8, 27.2, 27.3, 28.6; design §5, §13, §18). The Tool
 * registry (grab Tools, the Slingshot, Force_Caps) is `trapToolRegistry.js`, re-exported.
 *
 * `createTrapTool` keeps the active Tool (persisted as `ui.tool`; on boot a
 * persisted Tool wins over `fallback`, the Device_Default_Tool) and maps an
 * atom, a molecule, or the Selection to a Trap target. The per-pointer Traps
 * (`trapToolPointers.js`) take the lowest free trap id, refuse a grab with
 * every id held, and keep the k, cap, and damping of their grab, so a Tool
 * change applies to the next grab. While the Slingshot is active a grab is
 * refused: it holds no Trap. Only the kernel moves atoms (Req 6.8).
 * `heldTraps()` lists copies of the held Traps (`trapToolHeld.js`) for the
 * Tether pass.
 * @module sim/trapTool
 */
import { uiSet } from '#utils/uiPersist.js';
import { selectionKind } from '#pages/sandbox/sandboxFieldSelect.js';
import { createPointerTraps } from '#sim/trapToolPointers.js';
import { DEFAULT_TOOL, TOOL_KEY, restoreToolId, toolDef, toolOf } from '#sim/trapToolRegistry.js';

export * from '#sim/trapToolRegistry.js';
/** The grab and release hooks (task 32.2), for the Tool_Channel's sounds. */
export { onTrapGrab, onTrapRelease } from '#sim/trapToolPointers.js';

/** @typedef {import('#sim/trapToolRegistry.js').ToolDef} ToolDef */
/** @typedef {import('#sim/trapToolPointers.js').PointPm} PointPm */
/** @typedef {import('#pages/sandbox/sandboxFieldSelect.js').Selection} Selection */

/**
 * A Trap tool: the active Tool and the Traps held by each pointer.
 * @param {{ storage?: import('#utils/uiPersist.js').UiStorage | null, fallback?: string,
 *   hand?: import('#sim/trapToolHand.js').HandDeps }} [opts]
 *   `ui.tool` storage (default: local storage); `fallback`, the Tool when none is persisted;
 *   `hand`, the clock, timer, speed, and masses of damped grabs (default: the page's)
 */
export function createTrapTool({ storage, fallback = DEFAULT_TOOL, hand } = {}) {
  const boot = toolDef(fallback) ? fallback : DEFAULT_TOOL;
  // restoreToolId returns a Tool id: the persisted one, or `boot`.
  let tool = /** @type {ToolDef} */ (toolDef(restoreToolId(storage, boot)));
  const traps = createPointerTraps(hand);

  /**
   * Set `pointerId`'s Trap on `target` (atom id or ids) at `at` with the active grab Tool.
   * @param {unknown} pointerId @param {number | number[]} target @param {PointPm} at
   * @returns {number | null} the trap id, or null when refused or not sent
   */
  function grab(pointerId, target, at) {
    const grabTool = toolOf(tool.id);
    if (!grabTool) {
      console.warn(
        `[trapTool] the ${tool.name} holds no Trap; grab by pointer ${pointerId} refused`,
      );
      return null;
    }
    return traps.grab(pointerId, grabTool, target, at);
  }

  return {
    /** The active Tool: a grab Tool's TrapToolDef, or the Slingshot. @returns {ToolDef} */
    tool: () => tool,

    /**
     * Make `id` the active Tool (replacing the previous one) and persist it.
     * @param {string} id  a TOOL_IDS id
     * @returns {boolean} false, with nothing changed, when `id` is not a Tool
     */
    selectTool(id) {
      const next = toolDef(id);
      if (!next) return false;
      tool = next;
      uiSet(TOOL_KEY, next.id, storage);
      return true;
    },

    /** Single Trap on one atom with the active Tool's spring (Req 6.1). @param {unknown} pointerId @param {number} atomId @param {PointPm} at */
    grabAtom: (pointerId, atomId, at) => grab(pointerId, atomId, at),

    /**
     * Group Trap on a molecule's atom ids: the kernel pulls the centre of mass
     * and spreads the force by mass (Req 6.7, 27.3; it keeps the first 64 atoms).
     * @param {unknown} pointerId @param {Iterable<number>} ids @param {PointPm} at
     */
    grabMolecule: (pointerId, ids, at) => grab(pointerId, Array.from(ids), at),

    /**
     * Grab the Selection: a molecule Selection gives a group Trap on its ids,
     * an atom Selection a single Trap on that atom, an empty one nothing.
     * @param {unknown} pointerId @param {Selection | null | undefined} sel @param {PointPm} at
     * @returns {number | null}
     */
    grabSelection(pointerId, sel, at) {
      const kind = selectionKind(sel);
      if (kind === 'none' || !sel) return null;
      const target = kind === 'molecule' ? Array.from(sel.moleculeIds) : sel.atomId;
      return grab(pointerId, /** @type {number | number[]} */ (target), at);
    },

    /**
     * Move `pointerId`'s Trap target to `at`, keeping its atoms, spring, and
     * damping; a damped Trap gets the pointer velocity, zeroed once it stops.
     * @param {unknown} pointerId @param {PointPm} at
     * @returns {boolean} true when a move was sent
     */
    moveTrap: (pointerId, at) => traps.move(pointerId, at),

    /**
     * Clear `pointerId`'s Trap and free its trap id; the atoms keep their velocity.
     * @param {unknown} pointerId @returns {boolean} true when the pointer held a Trap
     */
    releaseTrap: (pointerId) => traps.release(pointerId),

    /** The trap id `pointerId` holds, or null. @param {unknown} pointerId */
    trapOf: (pointerId) => traps.trapOf(pointerId),

    /**
     * Copies of the held Traps, for the Tether pass (Req 24.8, 24.9).
     * @returns {import('#sim/trapToolHeld.js').TrapView[]}
     */
    heldTraps: () => traps.views(),
  };
}
