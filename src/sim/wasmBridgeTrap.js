/**
 * Trap commands from the page to the Sim_Worker (canvas-first-ui Req 12.3,
 * 12.4; split from wasmBridgeCommands.js, which re-exports them). The page
 * never calls the kernel: it posts a `trap` message addressed by atom id
 * and the worker maps ids → slots and applies it at a frame boundary, so the
 * main thread changes no position or velocity.
 *
 * Message shapes (worker handler `trap` in `simCoreControlCmds.js`; the
 * target is `x`, `y` in pm as in the design's Command_Channel and `drag`):
 * - single: `{ type: 'trap', trapId, id, k, cap, x, y }`
 * - group:  `{ type: 'trap', trapId, ids, k, cap, x, y }`
 * - damped (the Force_Hand, Req 12.7, 27.2): either form plus `c, vx, vy`
 * - clear:  `{ type: 'trap', trapId, id: -1 }` (like `wasm_set_trap` with slot < 0)
 * @module sim/wasmBridgeTrap
 */

import { bridge } from '#sim/wasmBridgeState.js';

/** Trap ids are 0..MAX_TRAPS-1 (kernel `MAX_TRAPS`, one per pointer). */
export const MAX_TRAPS = 16;

/** @param {boolean} ok @param {string} what */
function need(ok, what) {
  if (!ok) throw new RangeError(`trap: ${what}`);
}

const isAtomId = (/** @type {unknown} */ id) =>
  Number.isInteger(id) && /** @type {number} */ (id) >= 0;

/** @param {unknown} trapId */
function checkTrapId(trapId) {
  const n = /** @type {number} */ (trapId);
  need(
    Number.isInteger(n) && n >= 0 && n < MAX_TRAPS,
    `trapId must be an integer in 0..${MAX_TRAPS - 1}`,
  );
}

/**
 * Set or update Trap `trapId`: a single trap on atom `target` (an atom id),
 * or a group trap on a molecule when `target` is an array of atom ids (the
 * kernel pulls their centre of mass and keeps at most `MAX_TRAP_MEMBERS`).
 * The optional damping `c` and target velocity damp the atom (or centre of
 * mass) velocity toward it; when all three are omitted the message has no
 * damping fields (the undamped trap), else an omitted one is sent as 0.
 * Throws a RangeError and sends nothing on an invalid argument.
 * @param {number} trapId  0..MAX_TRAPS-1
 * @param {number | number[]} target  atom id, or atom ids for a group trap
 * @param {number} k  spring constant, kJ/mol/pm², finite and ≥ 0
 * @param {number} cap  Force_Cap, kJ/mol/pm, finite and ≥ 0
 * @param {number} txPm  target x, pm
 * @param {number} tyPm  target y, pm
 * @param {number} [c]  damping coefficient, u/fs (kJ/mol·fs/pm²), finite and ≥ 0
 * @param {number} [vtxPm]  target velocity x, pm/fs, finite
 * @param {number} [vtyPm]  target velocity y, pm/fs, finite
 * @returns {boolean} true when the command was posted (false before the worker starts)
 */
export function wasmSetTrap(trapId, target, k, cap, txPm, tyPm, c, vtxPm, vtyPm) {
  checkTrapId(trapId);
  const group = Array.isArray(target);
  need(
    group ? target.length > 0 && target.every(isAtomId) : isAtomId(target),
    'target must be an atom id or a non-empty array of atom ids (integers ≥ 0)',
  );
  need(
    [k, cap].every((v) => Number.isFinite(v) && v >= 0),
    'k and cap must be finite numbers ≥ 0',
  );
  need(
    [txPm, tyPm].every((v) => Number.isFinite(v)),
    'target position must be finite numbers',
  );
  const opt = (/** @type {unknown} */ v) => (v === undefined ? 0 : /** @type {number} */ (v));
  const damped = [c, vtxPm, vtyPm].some((v) => v !== undefined);
  const damp = damped ? { c: opt(c), vx: opt(vtxPm), vy: opt(vtyPm) } : null;
  need(
    !damp || (Number.isFinite(damp.c) && damp.c >= 0),
    'damping c must be a finite number ≥ 0',
  );
  need(
    !damp || [damp.vx, damp.vy].every((v) => Number.isFinite(v)),
    'target velocity must be finite numbers',
  );
  if (!bridge.client) return false;
  const who = group ? { ids: target.slice() } : { id: target };
  bridge.client.send('trap', { trapId, ...who, k, cap, x: txPm, y: tyPm, ...damp });
  return true;
}

/**
 * Clear Trap `trapId` (single or group). The atoms keep their position and
 * velocity (Req 6.4). Throws a RangeError on an invalid trap id.
 * @param {number} trapId  0..MAX_TRAPS-1
 * @returns {boolean} true when the command was posted
 */
export function wasmClearTrap(trapId) {
  checkTrapId(trapId);
  if (!bridge.client) return false;
  bridge.client.send('trap', { trapId, id: -1 });
  return true;
}
