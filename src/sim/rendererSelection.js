/**
 * Selection pass of the canvas renderer (canvas-first-ui task 19.11; Req
 * 5.7, 5.8; design §16): the rounded hull around a selected molecule
 * (`rendererOverlay.js`), a solid ring on its marked atom, and a dashed ring
 * around a single selected atom. Each ring is centred on the drawn view
 * atom's screen point (`_sx`, `_sy`, which `buildView` computes through the
 * view's transform `view.xf`, Camera zoom and pan included) plus the depth
 * parallax `drawAtom` applies, so it circles the atom as drawn in the 2D and
 * 3D views. The pass runs after the atom pass, so no later atom covers it.
 *
 * Task 19.11 cause: the single-atom ring used to be drawn inside `drawAtom`
 * with a radius computed from `atom.electrons`, which Sim_Worker snapshot
 * atoms do not carry (`wasmBridgeEntities.js`), so the radius was NaN and
 * the canvas drew nothing; the marked atom of a molecule had no mark.
 *
 * While the Splat_Renderer draws the clouds (task 21.5, Req 30.25) the atoms
 * draw no core outline, so these rings are the thin outline left on the
 * selected and the marked atom; each gets a dark casing under it there, and
 * since task 23.4 it is centred on the Nucleus_Marker, with no parallax.
 *
 * `lastDrawnSelection()` is what the last frame drew (hull circles and
 * rings, px), for tests and tools. Nothing here sends a Command.
 * @module sim/rendererSelection
 */
import SimState from '#store/SimState.js';
import { selectionKind } from '#pages/sandbox/sandboxFieldSelect.js';
import { drawMoleculeSelection, hullRadius } from '#sim/rendererOverlay.js';
import { parallax } from '#sim/rendererAtoms.js';
import { cloudAtom } from '#sim/splat/splatChoice.js';
import { drawSymbol } from '#sim/atomDraw.js';

/** Colour of the single-atom ring and the marked-atom ring. */
export const RING_COLOUR = '#22d3ee';
/** px (at zoom 1) the marked atom's ring sits inside its hull circle. */
export const MARK_INSET_PX = 4;
/** Dark casing under a ring drawn over a cloud, and the px it adds to the ring's width. */
export const RING_CASING = 'rgba(5,8,17,0.8)';
export const RING_CASING_PX = 1.5;

/** @typedef {import('#pages/sandbox/sandboxFieldSelect.js').Selection} Selection */
/**
 * A ring of the pass: `atom` around a single selected atom (dashed), `marked`
 * on the marked atom of a molecule Selection (solid); centre and radius in px.
 * @typedef {{ id: number, kind: 'atom' | 'marked', x: number, y: number, r: number }} SelectionRing
 */
/**
 * @typedef {object} DrawnSelection
 * @property {import('#pages/sandbox/sandboxFieldSelect.js').SelectionKind} kind
 * @property {number[]} moleculeIds
 * @property {number | null} atomId
 * @property {{ id: number, x: number, y: number, r: number }[]} hull  the hull's atom circles
 * @property {SelectionRing[]} rings
 */

/**
 * The rings of Selection `sel` over the drawn view atoms `byId` (`view.byId`)
 * at atom size factor `k`: none for an empty Selection, a molecule with no
 * marked atom, or a culled atom.
 * @param {Selection | null | undefined} sel
 * @param {Map<number, any>} byId  view atoms with `_sx`, `_sy`, `z`, `symbol`
 * @param {number} [k]
 * @param {boolean} [flat]  no depth parallax: over the clouds the ring circles the
 *   Nucleus_Marker at the projected nucleus (task 23.4)
 * @returns {SelectionRing[]}
 */
export function selectionRings(sel, byId, k = 1, flat = false) {
  const kind = selectionKind(sel);
  const id = sel?.atomId;
  if (kind === 'none' || id === null || id === undefined) return [];
  if (kind === 'molecule' && !sel?.moleculeIds.has(id)) return [];
  const v = byId.get(id);
  if (!v) return [];
  const [px, py] = flat ? [0, 0] : parallax(v.z ?? 0);
  const r = hullRadius(drawSymbol(v), k);
  const ring = { id, x: v._sx + px, y: v._sy + py };
  return [
    kind === 'atom' ? { ...ring, kind, r } : { ...ring, kind: 'marked', r: r - MARK_INSET_PX * k },
  ];
}

/** @type {DrawnSelection} */
let last = { kind: 'none', moleculeIds: [], atomId: null, hull: [], rings: [] };
/** What the last frame's selection pass drew. */
export const lastDrawnSelection = () => last;

/**
 * Draw the Selection: the molecule hull, then the rings. Reads
 * `SimState.selectedMoleculeIds` / `selectedAtomId`; `SimState.atoms` holds
 * the view atoms while the renderer draws (`renderer.js`).
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ view: { byId: Map<number, any> }, sxd: (pm: number) => number,
 *   syd: (pm: number) => number, dw: number, dh: number, k?: number }} g  frame geometry
 * @returns {DrawnSelection}
 */
export function drawSelection(ctx, g) {
  const { view, sxd, syd, dw, dh, k = 1 } = g;
  const sel = { moleculeIds: SimState.selectedMoleculeIds, atomId: SimState.selectedAtomId };
  const hull = drawMoleculeSelection(ctx, sxd, syd, dw, dh, k);
  const rings = selectionRings(sel, view.byId, k, cloudAtom(sel.atomId));
  if (rings.length) {
    ctx.save();
    ctx.strokeStyle = RING_COLOUR;
    for (const ring of rings) {
      const lw = ring.kind === 'atom' ? 1.8 : 2;
      ctx.lineWidth = lw;
      ctx.setLineDash(ring.kind === 'atom' ? [4, 4] : []);
      // Over a cloud the ring is the atom's only outline (Req 30.25): a dark casing keeps the
      // thin cyan line readable on the blue − phase and the bright cores.
      if (cloudAtom(ring.id)) {
        ctx.strokeStyle = RING_CASING;
        ctx.lineWidth = lw + RING_CASING_PX;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = RING_COLOUR;
        ctx.lineWidth = lw;
      }
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  const atomId = sel.atomId ?? null;
  last = { kind: selectionKind(sel), moleculeIds: [...sel.moleculeIds], atomId, hull, rings };
  return last;
}
