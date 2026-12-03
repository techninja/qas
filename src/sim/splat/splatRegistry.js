/**
 * Template registry of the Splat_Renderer (pure): every template the frame
 * needs gets one slot of the shared point buffer the first time it is asked
 * for, and stays there. All templates have the same point count, so slot s
 * holds points [s·N, (s + 1)·N) and one instanced draw reaches them all.
 * @module sim/splat/splatRegistry
 */
import { DEFAULT_POINTS, atomTemplate } from '#sim/splat/splatTemplates.js';
import { bondTemplate } from '#sim/splat/splatBondTemplate.js';

/** Template slots unless the renderer is given `capacity`. */
export const DEFAULT_CAPACITY = 256;

/** @typedef {import('#sim/splat/splatTemplates.js').SplatTemplate} SplatTemplate */
/** @typedef {ReturnType<typeof createRegistry>} SplatRegistry */

/**
 * @param {number} [points]  points per template
 * @param {number} [capacity]  template slots
 */
export function createRegistry(points = DEFAULT_POINTS, capacity = DEFAULT_CAPACITY) {
  /** @type {Map<string, SplatTemplate | null>} */
  const byKey = new Map();
  /** @type {SplatTemplate[]} */
  const bySlot = [];
  /** @type {SplatTemplate[]} */
  let dirty = [];
  let full = false;
  /** @param {string} key @param {() => SplatTemplate} build */
  const get = (key, build) => {
    if (byKey.has(key)) return byKey.get(key) ?? null;
    if (bySlot.length >= capacity) {
      if (!full) console.warn(`[splat] template capacity ${capacity} reached; ${key} not drawn`);
      full = true;
      return null;
    }
    const t = build();
    t.slot = bySlot.length;
    bySlot.push(t);
    byKey.set(key, t);
    dirty.push(t);
    return t;
  };
  return {
    points,
    capacity,
    bySlot,
    /** Atom template of atomic number Z in integer charge state q. */
    atom: (/** @type {number} */ Z, /** @type {number} */ q, /** @type {boolean} */ oriented) =>
      get(`a${Z}|${q}|${oriented ? 1 : 0}`, () => atomTemplate(Z, q, oriented, points)),
    /** Bond template from Z_A to Z_B at equilibrium length L (pm). */
    bond: (/** @type {number} */ ZA, /** @type {number} */ ZB, /** @type {number} */ L) =>
      get(`b${ZA}|${ZB}|${Math.round(L)}`, () => bondTemplate(ZA, ZB, L, points)),
    /** Templates added since the last call (to upload). */
    takeDirty() {
      const d = dirty;
      dirty = [];
      return d;
    },
  };
}
