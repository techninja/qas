/**
 * Z_Placement parity (subatomic-expansion task 13.3, Req 41.8; design
 * Component 23, extending Property 6): an `addAtom` case command is the
 * Commands_File entry, `{ atFrame, type: 'addAtom', protons, neutrons, x, y,
 * z, vx, vy, vz, charge, tEff }` (the counts spelled out, since `z` is the
 * coordinate), plus `atom`, its index among the case's placements. The legs:
 *
 *   CLI:     the entry as is              → `[add] frame=… slot=… z=… n=… q=… code=…`
 *   worker:  ['addAtomZ', { id: PLACED_ID_BASE + atom, protons, … }] → `{ slot, code }`
 *   Wasm:    wasm_add_atom_z(x, y, z, vx, vy, vz, protons, neutrons, charge, tEff) → slot or −code
 *
 * A placed atom's composition row carries its kernel slot on every leg; the
 * worker leg finds it from the reply (`placedSlots`).
 * @module scripts/parity/addAtoms
 */

/** Page ids of the placed atoms: above the load ids (2¹⁶ per load), below `BORN_ID_BASE` (2⁴⁸). */
export const PLACED_ID_BASE = 2 ** 44;

/** The worker id of placement `m`. */
export const placedId = (/** @type {{ atom?: number }} */ m) => PLACED_ID_BASE + (m.atom ?? 0);

/** Place `m` on the raw Wasm_Build: the slot, or −code. */
export const wasmAddAtom = (/** @type {any} */ w, /** @type {any} */ m) =>
  w.wasm_add_atom_z(m.x, m.y, m.z ?? 0, m.vx ?? 0, m.vy ?? 0, m.vz ?? 0, m.protons, m.neutrons ?? -1, m.charge ?? 0, m.tEff ?? 298); // prettier-ignore

/** `[frame, slot, z, n, q, code]` of each `[add]` line, in apply order. @param {string} err */
export const cliAdds = (err) =>
  [...err.matchAll(/^\[add\] frame=(\d+) slot=(-?\d+) z=(\d+) n=(-?\d+) q=(-?\d+) code=(\d+)$/gm)].map((m) => m.slice(1).map(Number)); // prettier-ignore

/** The worker reply `{ slot, code }` to a Wasm_Build return value `v`. */
export const zReply = (/** @type {number} */ v) => (v >= 0 ? { slot: v, code: 0 } : { slot: -1, code: -v }); // prettier-ignore

/** Placed page id → kernel slot, from the worker replies to the case commands. */
export function placedSlots(/** @type {any[]} */ cmds, /** @type {any[]} */ replies) {
  const out = new Map();
  cmds.forEach((m, i) => m.type === 'addAtom' && replies[i]?.code === 0 && out.set(placedId(m), replies[i].slot)); // prettier-ignore
  return out;
}

/**
 * The first Z_Placement disagreement of a case, or null: a worker reply other
 * than `zReply` of the Wasm_Build's, or CLI `[add]` lines other than the
 * placements in apply order (frame, then case order) with the Wasm_Build's
 * slot and code.
 * @param {any[]} cmds @param {any[]} wasmReplies @param {any[]} workerReplies @param {number[][]} adds
 */
export function addReplyMismatch(cmds, wasmReplies, workerReplies, adds) {
  const placed = cmds.map((m, i) => [m, i]).filter(([m]) => m.type === 'addAtom');
  for (const [, i] of placed) {
    const [want, got] = [zReply(wasmReplies[i]), workerReplies[i]];
    if (got?.slot !== want.slot || got?.code !== want.code)
      return `command ${i} (addAtom): worker ${JSON.stringify(got)}, Wasm_Build ${wasmReplies[i]}`;
  }
  const rows = placed
    .sort((a, b) => a[0].atFrame - b[0].atFrame || a[1] - b[1])
    .map(([m, i]) => [m.atFrame, zReply(wasmReplies[i]).slot, m.protons, m.neutrons ?? -1, m.charge ?? 0, zReply(wasmReplies[i]).code]); // prettier-ignore
  const same = JSON.stringify(rows) === JSON.stringify(adds);
  return same
    ? null
    : `[add] lines: CLI ${JSON.stringify(adds)}, Wasm_Build ${JSON.stringify(rows)}`;
}
