/**
 * Held-Trap records of the Trap tool and their read-only view for the
 * Tether pass (canvas-first-ui task 19.7; Req 24.8, 24.9; design §13, §20;
 * split from trapTool.js). A record keeps what its grab and its last posted
 * Command set: the Tool, the atom ids, k, cap, the damping c (Force_Hand
 * only), the target and target velocity last posted, and the External_Work
 * of the newest Snapshot at the grab (0 before the first Snapshot, where
 * the kernel starts it). `trapView` copies a record, so a reader cannot
 * change a Trap.
 * @module sim/trapToolHeld
 */
import { MAX_TRAPS, wasmExtWork } from '#sim/wasmBridge.js';
import { sendTrap } from '#sim/trapToolHand.js';

/**
 * @typedef {import('#sim/trapToolHand.js').HeldTrap & { toolId: string, workAtGrab: number,
 *   at?: { x: number, y: number }, v?: { vx: number, vy: number } }} HeldRecord
 */
/**
 * @typedef {object} TrapView  a held Trap as the Tether pass reads it
 * @property {number} trapId
 * @property {string} toolId  the grab Tool ('tweezer' | 'afm' | 'hand')
 * @property {number[]} ids  trapped atom ids (one for a single Trap)
 * @property {number} k  spring constant, kJ/mol/pm²
 * @property {number} cap  Force_Cap, kJ/mol/pm
 * @property {number} c  damping, u/fs (0 when undamped)
 * @property {{ x: number, y: number }} target  last posted target, pm
 * @property {{ vx: number, vy: number }} vTarget  last posted target velocity, pm/fs
 *   (0 when undamped)
 * @property {number} workAtGrab  External_Work at the grab, kJ/mol
 */

/**
 * The lowest trap id no record in `held` holds, or -1 when all MAX_TRAPS are held.
 * @param {Map<unknown, HeldRecord>} held  pointerId → its record
 */
export function freeTrapId(held) {
  const used = new Set([...held.values()].map((h) => h.trapId));
  for (let id = 0; id < MAX_TRAPS; id++) if (!used.has(id)) return id;
  return -1;
}

/**
 * The record of a grab by grab Tool `tool` of `target` (atom id or ids).
 * @param {number} trapId @param {import('#sim/trapToolRegistry.js').TrapToolDef} tool
 * @param {number | number[]} target @param {{ c: number } | null} damp  the Force_Hand's damping
 * @returns {HeldRecord}
 */
export const heldRecord = (trapId, tool, target, damp) => ({
  trapId,
  target,
  k: tool.k,
  cap: tool.cap,
  ...(damp && { c: damp.c }),
  toolId: tool.id,
  workAtGrab: wasmExtWork() ?? 0,
});

/**
 * Send record `h` with its target at `at` and target velocity `v` (zero when
 * null; ignored when undamped); once posted, keep both.
 * @param {HeldRecord} h @param {{ x: number, y: number }} at
 * @param {{ vx: number, vy: number } | null} [v]
 * @returns {boolean} true when posted
 */
export function sendHeld(h, at, v) {
  if (!sendTrap(h, at, v)) return false;
  const damped = h.c !== undefined;
  h.at = { x: at.x, y: at.y };
  h.v = { vx: damped ? (v?.vx ?? 0) : 0, vy: damped ? (v?.vy ?? 0) : 0 };
  return true;
}

/** The read-only view of record `h`. @param {HeldRecord} h @returns {TrapView} */
export const trapView = (h) => ({
  trapId: h.trapId,
  toolId: h.toolId,
  ids: [h.target].flat(),
  k: h.k,
  cap: h.cap,
  c: h.c ?? 0,
  target: { x: h.at?.x ?? NaN, y: h.at?.y ?? NaN },
  vTarget: { vx: h.v?.vx ?? 0, vy: h.v?.vy ?? 0 },
  workAtGrab: h.workAtGrab,
});
