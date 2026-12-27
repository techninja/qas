/**
 * The side of its nucleus an element label prefers over the clouds
 * (canvas-first-ui task 23.4, Req 31.16; design §24), pure: the middle of
 * the widest gap between the atom's bonds and its lobes as drawn on screen,
 * so the label sits beside the nucleus without covering a bond or a lobe.
 * The circle is cut into SECTORS sectors; each bond or lobe direction marks
 * its sector and the two beside it (a lobe is about 70° wide), and the
 * label goes to the middle of the longest run of free sectors. With no
 * bonds and no lobes, or none free, it goes to the upper right
 * (DEFAULT_SIDE), where the charge sat in task 21.5.
 * @module sim/rendererLabelSides
 */
import { LOBE_ENTRY_FLOATS } from '#sim/splat/splatLobeList.js';

/** Sectors of the circle (a 16-bit mask per atom). */
export const SECTORS = 16;
/** The side with nothing to avoid: upper right (screen y grows downward). */
export const DEFAULT_SIDE = -Math.PI / 4;
const STEP = (2 * Math.PI) / SECTORS;
const FULL = (1 << SECTORS) - 1;
/** A bond longer than this (pm) on screen joins atoms across the periodic box: not a side. */
const MAX_BOND_PM = 400;

/**
 * Mark direction `angle` (rad) for atom `id` in `masks`.
 * @param {Map<number, number>} masks @param {number} id @param {number} angle
 */
export function markSide(masks, id, angle) {
  const s = (((Math.round(angle / STEP) % SECTORS) + SECTORS) % SECTORS) | 0;
  const bits = (1 << s) | (1 << ((s + 1) % SECTORS)) | (1 << ((s + SECTORS - 1) % SECTORS));
  masks.set(id, (masks.get(id) ?? 0) | bits);
}

/**
 * The preferred label direction (rad) of an atom with sector mask `mask`: the middle of the
 * longest run of free sectors, the run nearest DEFAULT_SIDE on a tie.
 * @param {number} mask
 */
export function sideAngle(mask) {
  if (!mask || (mask & FULL) === FULL) return DEFAULT_SIDE;
  let best = -1,
    bestMid = 0,
    bestOff = Infinity;
  for (let s = 0; s < SECTORS; s++) {
    const prev = (s + SECTORS - 1) % SECTORS;
    if (mask & (1 << s) || !(mask & (1 << prev))) continue; // a run starts at a free s after a taken one
    let n = 0;
    while (n < SECTORS && !(mask & (1 << ((s + n) % SECTORS)))) n++;
    const mid = (s + (n - 1) / 2) * STEP;
    const off = Math.abs(Math.atan2(Math.sin(mid - DEFAULT_SIDE), Math.cos(mid - DEFAULT_SIDE)));
    if (n > best || (n === best && off < bestOff)) [best, bestMid, bestOff] = [n, mid, off];
  }
  return Math.atan2(Math.sin(bestMid), Math.cos(bestMid));
}

/**
 * Sector masks of the view atoms from the mirrored bonds (`a`, `b` ids; both ends drawn) and
 * the last drawn lobes (splatLobeList.js; the centred ones have no direction).
 * @param {Iterable<{ a: number, b: number }>} bonds
 * @param {Map<number, { _sx: number, _sy: number, _s?: number }>} byId  view atoms
 * @param {number} ppm  drawn px per pm at the focal plane
 * @param {import('#sim/splat/splatLobeList.js').LobeList | null} lobes
 * @returns {Map<number, number>}
 */
export function sideMasks(bonds, byId, ppm, lobes) {
  /** @type {Map<number, number>} */
  const masks = new Map();
  for (const bd of bonds) {
    const a = byId.get(bd.a),
      b = byId.get(bd.b);
    if (!a || !b) continue;
    const dx = b._sx - a._sx,
      dy = b._sy - a._sy;
    if (Math.hypot(dx, dy) > MAX_BOND_PM * ppm * (a._s ?? 1)) continue;
    markSide(masks, bd.a, Math.atan2(dy, dx));
    markSide(masks, bd.b, Math.atan2(-dy, -dx));
  }
  const F = LOBE_ENTRY_FLOATS;
  for (let e = 0; lobes && e < lobes.n; e++) {
    const f = lobes.f,
      o = e * F;
    if (f[o + 11] === 1 || !byId.has(f[o])) continue;
    markSide(masks, f[o], Math.atan2(f[o + 5] - f[o + 7], f[o + 4] - f[o + 6]));
  }
  return masks;
}
