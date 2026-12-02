/**
 * Trap geometry and force for the Tether pass (canvas-first-ui Req 24.1,
 * 24.2, 24.4, 24.8; design §13, §20; Property 14), from Snapshot atoms and
 * the held Trap only, with the kernel's formula (`capped_damped`,
 * wasm-kernel/src/physics/traps.rs):
 *
 *   F = clamp(−k·d − c·(v − v_target), cap),  d = minimum image of (anchor − target)
 *
 * The anchor is the trapped atom, or for a group Trap the mass-weighted
 * centre of mass of the first MAX_TRAP_MEMBERS member ids found in the
 * Snapshot, each mass counted as max(m, 1) u (the integrator's mass), from
 * minimum-image offsets to the first member, as the kernel takes it; v is
 * the atom or centre-of-mass velocity. c and v_target are 0 for the
 * undamped Tools (Optical_Tweezer, AFM_Tip). Pure: no DOM, no SimState.
 * @module sim/rendererTrapModel
 */
import { mic } from '#sim/renderCull.js';
import { clampFrac } from '#sim/rendererTrapStyle.js';

/** Members a group Trap keeps (kernel `MAX_TRAP_MEMBERS`, wasm-kernel/src/physics/types.rs). */
export const MAX_TRAP_MEMBERS = 64;

/** @typedef {{ x: number, y: number, z?: number, vx?: number, vy?: number, mass?: number }} SnapAtom */
/**
 * @typedef {{ x: number, y: number, z: number, vx: number, vy: number, n: number }} Anchor
 *   position (pm), velocity (pm/fs), and the n members it was taken from
 */
/**
 * @typedef {object} TrapForce
 * @property {number} fx  kJ/mol/pm
 * @property {number} fy
 * @property {number} mag  |F|, ≤ cap
 * @property {number} frac  |F| / cap in [0, 1] (0 when cap is 0)
 * @property {number} dx  minimum image of anchor − target, pm
 * @property {number} dy
 */

/**
 * The anchor of a Trap on atom ids `ids` in the Snapshot atoms `byId`.
 * @param {readonly number[]} ids @param {Map<number, SnapAtom>} byId
 * @param {readonly number[]} box  [W, H, D] pm (0 on an axis: no wrap)
 * @returns {Anchor | null} null when no member is in the Snapshot
 */
export function trapAnchor(ids, byId, box) {
  /** @type {SnapAtom | null} */
  let ref = null;
  let [m, sx, sy, sz, px, py, n] = [0, 0, 0, 0, 0, 0, 0];
  for (const id of ids) {
    if (n === MAX_TRAP_MEMBERS) break;
    const a = byId.get(id);
    if (!a) continue;
    ref ??= a;
    const mi = Math.max(Number(a.mass) || 1, 1);
    sx += mi * mic(a.x - ref.x, box[0]);
    sy += mi * mic(a.y - ref.y, box[1]);
    sz += mi * mic((a.z ?? 0) - (ref.z ?? 0), box[2] ?? 0);
    px += mi * (a.vx ?? 0);
    py += mi * (a.vy ?? 0);
    m += mi;
    n++;
  }
  if (!ref) return null;
  const z = (ref.z ?? 0) + sz / m;
  return { x: ref.x + sx / m, y: ref.y + sy / m, z, vx: px / m, vy: py / m, n };
}

/**
 * The force a Trap puts on its anchor, as the kernel computes it.
 * @param {{ k: number, cap: number, c?: number, target: { x: number, y: number },
 *   vTarget?: { vx: number, vy: number } }} trap
 * @param {Anchor} anchor @param {readonly number[]} box  [W, H, D] pm
 * @returns {TrapForce}
 */
export function trapForce(trap, anchor, box) {
  const dx = mic(anchor.x - trap.target.x, box[0]);
  const dy = mic(anchor.y - trap.target.y, box[1]);
  const c = trap.c ?? 0;
  let [fx, fy] = [-trap.k * dx, -trap.k * dy];
  if (c !== 0) {
    fx -= c * (anchor.vx - (trap.vTarget?.vx ?? 0));
    fy -= c * (anchor.vy - (trap.vTarget?.vy ?? 0));
  }
  const g = Math.hypot(fx, fy);
  if (g > trap.cap) [fx, fy] = [(fx * trap.cap) / g, (fy * trap.cap) / g];
  const mag = Math.min(g, trap.cap);
  return { fx, fy, mag, frac: trap.cap > 0 ? clampFrac(mag / trap.cap) : 0, dx, dy };
}
