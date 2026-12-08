/**
 * The per-pointer Traps of the Trap tool (canvas-first-ui Req 6.1, 6.7,
 * 24.8, 27.2, 27.3; design §5, §13, §18; split from trapTool.js, which
 * chooses the grab Tool and the target).
 *
 * One Trap per pointer, on the lowest free trap id in 0..MAX_TRAPS-1, freed
 * on release. With every id held a new grab is refused and the held Traps
 * stay. A Trap keeps the k, cap, and damping of its grab Tool. A damped
 * Tool (the Force_Hand) also sends c for the trapped mass and, per move,
 * the pointer velocity (`trapToolHand.js`). Every set, move, and clear is a
 * `trap` Command through the page bridge; only the kernel moves atoms
 * (Req 6.8). A new grab (not a re-target) and a release are told to the
 * `onTrapGrab` and `onTrapRelease` listeners (task 32.2: the Tool_Channel's
 * ticks and tether hum), with the pointer and a copy of the Trap.
 * @module sim/trapToolPointers
 */
import { MAX_TRAPS, wasmClearTrap } from '#sim/wasmBridge.js';
import { createHandMotion } from '#sim/trapToolHand.js';
import { freeTrapId, heldRecord, sendHeld as send, trapView } from '#sim/trapToolHeld.js';
import { createHook } from '#utils/eventHook.js';

/** @typedef {{ x: number, y: number }} PointPm  simulation coordinates, pm */
/** @typedef {import('#sim/trapToolHeld.js').HeldRecord} HeldTrap */
/** @typedef {import('#sim/trapToolHeld.js').TrapView & { pointerId: unknown }} TrapEvent */

/** @type {ReturnType<typeof createHook<TrapEvent>>} */
const grabbed = createHook('[trapTool] an onTrapGrab listener failed:');
/** @type {ReturnType<typeof createHook<TrapEvent>>} */
const released = createHook('[trapTool] an onTrapRelease listener failed:');
/** Call `fn` after every new grab (a pointer that held no Trap), with a copy of it. */
export const onTrapGrab = grabbed.on;
/** Call `fn` after every release (the Trap cleared), with a copy of it as held. */
export const onTrapRelease = released.on;

/**
 * The Traps held by each pointer.
 * @param {import('#sim/trapToolHand.js').HandDeps} [hand]
 *   the clock, timer, speed, and masses of damped grabs (default: the page's)
 */
export function createPointerTraps(hand) {
  /** @type {Map<unknown, HeldTrap>} pointerId → its Trap */
  const held = new Map();
  const motion = createHandMotion(hand);

  return {
    /**
     * Set `pointerId`'s Trap with grab Tool `grabTool` on `target` (atom id or
     * ids) at `at`; a pointer that holds one re-targets its own id.
     * @param {unknown} pointerId @param {import('#sim/trapToolRegistry.js').TrapToolDef} grabTool
     * @param {number | number[]} target @param {PointPm} at
     * @returns {number | null} the trap id, or null when refused or not sent
     */
    grab(pointerId, grabTool, target, at) {
      const trapId = held.get(pointerId)?.trapId ?? freeTrapId(held);
      if (trapId < 0) {
        console.warn(
          `[trapTool] all ${MAX_TRAPS} traps are held; grab by pointer ${pointerId} refused`,
        );
        return null;
      }
      const fresh = !held.has(pointerId);
      const damp = motion.grab(pointerId, grabTool, target, at);
      const h = heldRecord(trapId, grabTool, target, damp);
      if (send(h, at, damp)) {
        held.set(pointerId, h);
        if (fresh) grabbed.emit({ ...trapView(h), pointerId });
        return trapId;
      }
      motion.drop(pointerId);
      return null;
    },

    /**
     * Move `pointerId`'s Trap target to `at`, keeping its atoms, spring, and
     * damping; a damped Trap gets the pointer velocity, zeroed once it stops.
     * @param {unknown} pointerId @param {PointPm} at
     * @returns {boolean} true when a move was sent
     */
    move(pointerId, at) {
      const h = held.get(pointerId);
      if (!h) return false;
      const settle = () => held.get(pointerId) === h && send(h, at, null);
      return send(h, at, h.c === undefined ? null : motion.move(pointerId, at, settle));
    },

    /**
     * Clear `pointerId`'s Trap and free its trap id; the atoms keep their velocity.
     * @param {unknown} pointerId @returns {boolean} true when the pointer held a Trap
     */
    release(pointerId) {
      const h = held.get(pointerId);
      motion.drop(pointerId);
      if (!h) return false;
      held.delete(pointerId);
      wasmClearTrap(h.trapId);
      released.emit({ ...trapView(h), pointerId });
      return true;
    },

    /** The trap id `pointerId` holds, or null. @param {unknown} pointerId */
    trapOf: (pointerId) => held.get(pointerId)?.trapId ?? null,

    /** Copies of the held Traps. @returns {import('#sim/trapToolHeld.js').TrapView[]} */
    views: () => [...held.values()].map(trapView),
  };
}
