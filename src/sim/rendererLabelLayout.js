/**
 * Label placement of the cloud overlay (canvas-first-ui task 23.4,
 * Req 31.16, 31.17; design §24), pure. Labels are placed greedily in
 * priority order (the caller sorts them: the selected atom first). Each
 * label takes the first slot that overlaps no obstacle (the Nucleus_Markers,
 * the molecule-name pills, the Orientation_Gizmo) and no label placed
 * before it, and lies inside the canvas:
 *
 * - optionally the box centred on its anchor (a per-lobe label on its lobe);
 * - then a box beside the anchor in its preferred direction (`angle`, the
 *   widest gap between the atom's bonds and lobes) at `gap` px, then at the
 *   seven other directions 45° apart, nearest the preferred one first;
 * - then the same farther out, by `steps`, up to `maxLeader` px.
 *
 * A label more than `leaderMin` px from its anchor gets a leader line back
 * to it. A label with no free slot within `maxLeader` is left out
 * (`ok: false`), so no two drawn labels overlap at any zoom; in a dense
 * scene the lowest-priority labels go first. Placed boxes are kept in a
 * uniform grid of `cell` px, so a frame costs O(labels).
 * @module sim/rendererLabelLayout
 */

/** The placement tunables, px. */
export const LAYOUT = Object.freeze({
  steps: Object.freeze([0, 10, 20, 30]),
  maxLeader: 40,
  leaderMin: 6,
  pad: 1,
  cell: 32,
});
/** Direction offsets tried, in units of 45°, nearest the preferred direction first. */
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4];

/** @typedef {{ x: number, y: number, w: number, h: number }} Box  centre and size, px */
/**
 * @typedef {object} LabelItem
 * @property {number} ax @property {number} ay  the anchor, px
 * @property {number} w @property {number} h  the box, px
 * @property {number} angle  preferred direction from the anchor (rad, screen: +y down)
 * @property {number} gap  px from the anchor to the nearest slot
 * @property {boolean} [centre]  try the box centred on the anchor first
 */
/** @typedef {Box & { lead: number, ok: boolean, lx: number, ly: number }} Placed  lead: px from
 *   the anchor to the box (0 when centred on it); lx, ly: the point of the box nearest the anchor */

/** Box overlap with `pad` px of clearance. @param {Box} a @param {Box} b @param {number} pad */
export const overlaps = (a, b, pad = 0) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w + 2 * pad && Math.abs(a.y - b.y) * 2 < a.h + b.h + 2 * pad;

/** The point of box `b` nearest (x, y). @param {Box} b @param {number} x @param {number} y */
export const nearestOnBox = (b, x, y) => [
  Math.min(b.x + b.w / 2, Math.max(b.x - b.w / 2, x)),
  Math.min(b.y + b.h / 2, Math.max(b.y - b.h / 2, y)),
];

/** A uniform grid of boxes. @param {number} cell */
export function boxGrid(cell) {
  /** @type {Map<number, Box[]>} */
  const cells = new Map();
  const key = (/** @type {number} */ i, /** @type {number} */ j) => (i + 32768) * 65536 + (j + 32768); // prettier-ignore
  /** The cell range of box `b` grown by `pad`. @param {Box} b @param {number} pad */
  const range = (b, pad) => [
    Math.floor((b.x - b.w / 2 - pad) / cell),
    Math.floor((b.x + b.w / 2 + pad) / cell),
    Math.floor((b.y - b.h / 2 - pad) / cell),
    Math.floor((b.y + b.h / 2 + pad) / cell),
  ];
  return {
    /** @param {Box} b */
    add(b) {
      const [i0, i1, j0, j1] = range(b, 0);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const list = cells.get(key(i, j));
          if (list) list.push(b);
          else cells.set(key(i, j), [b]);
        }
    },
    /** Whether `b` overlaps a box of the grid, with `pad` px of clearance. @param {Box} b @param {number} pad */
    hits(b, pad) {
      const [i0, i1, j0, j1] = range(b, pad);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const list = cells.get(key(i, j));
          if (list) for (const o of list) if (overlaps(b, o, pad)) return true;
        }
      return false;
    },
  };
}

/**
 * Place `items` in order around the `obstacles` inside `bounds` (w × h px from 0, 0).
 * @param {LabelItem[]} items @param {Box[]} obstacles @param {{ w: number, h: number }} bounds
 * @param {typeof LAYOUT} [opts]
 * @returns {Placed[]}  one per item, in order
 */
export function placeLabels(items, obstacles, bounds, opts = LAYOUT) {
  const grid = boxGrid(opts.cell);
  for (const o of obstacles) grid.add(o);
  /** @param {Box} b */
  const free = (b) =>
    b.x - b.w / 2 >= 0 &&
    b.y - b.h / 2 >= 0 &&
    b.x + b.w / 2 <= bounds.w &&
    b.y + b.h / 2 <= bounds.h &&
    !grid.hits(b, opts.pad);
  return items.map((it) => {
    const { ax, ay, w, h } = it;
    /** @param {Box} b @returns {Placed} */
    const take = (b) => {
      grid.add(b);
      const [lx, ly] = nearestOnBox(b, ax, ay);
      return { ...b, lead: Math.hypot(lx - ax, ly - ay), ok: true, lx, ly };
    };
    if (it.centre) {
      const b = { x: ax, y: ay, w, h };
      if (free(b)) return take(b);
    }
    for (const r of opts.steps) {
      const d0 = it.gap + r;
      if (d0 > opts.maxLeader) break;
      for (const t of TURNS) {
        const a = it.angle + (t * Math.PI) / 4;
        const c = Math.cos(a),
          s = Math.sin(a);
        const edge = Math.min(
          Math.abs(c) > 1e-9 ? w / 2 / Math.abs(c) : Infinity,
          Math.abs(s) > 1e-9 ? h / 2 / Math.abs(s) : Infinity,
        );
        const b = { x: ax + c * (d0 + edge), y: ay + s * (d0 + edge), w, h };
        if (free(b)) return take(b);
      }
    }
    return { x: ax, y: ay, w, h, lead: 0, ok: false, lx: ax, ly: ay };
  });
}
