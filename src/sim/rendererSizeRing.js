/**
 * Size_Reference of the canvas renderer (canvas-first-ui task 23.2,
 * Req 31.10; design §24): an optional faint dashed ring at each atom's
 * valence mean radius ⟨r⟩ (Slater's rules, splatCharge.js `cloudRadius`,
 * weighted over the charge states of its partial charge), so cloud sizes
 * compare at one zoom: sodium's 3s at 253 pm against fluorine's 51 pm. The
 * Density_Mode silhouette ends at 1.465 ⟨r⟩ for every atom of n* ≥ 2
 * (splatDisplay.js), so the ring sits at the same place inside every cloud.
 * Off by default (`SimState.showSizeRings`, the "Size Rings ⟨r⟩" toggle in
 * #renderToggles); drawn on #simCanvas over the atoms and under the
 * Selection. A ring of at least LABEL_MIN_PX names its radius in pm. An atom
 * outside the Focal_Slab draws it × (1 − dim); a far-LOD dot draws none.
 * @module sim/rendererSizeRing
 */
import SimState from '#store/SimState.js';
import { drawElement } from '#sim/atomDraw.js';
import { LOD } from '#sim/renderCull.js';
import { TEXT_OUTLINE, TEXT_OUTLINE_PX } from '#sim/rendererAtomLabels.js';
import { cloudRadius } from '#sim/splat/splatCharge.js';

/** The ring: colour, width and dash (px), and the colour of its pm label. */
export const RING_STYLE = Object.freeze({
  colour: 'rgba(226,232,240,0.55)',
  width: 1,
  dash: Object.freeze([4, 3]),
  label: 'rgba(226,232,240,0.85)',
});
/** Smallest ring radius (px) that names its radius. */
export const LABEL_MIN_PX = 28;

/**
 * ⟨r⟩ (pm) of an atom at its partial charge (`qPartial`, else its formal
 * `charge`); 0 for an unknown element or a state with no electrons (H⁺).
 * @param {{ symbol: string, qPartial?: number, charge?: number }} atom
 */
export function sizeRingPm(atom) {
  const Z = drawElement(/** @type {any} */ (atom))?.Z;
  if (!Z) return 0;
  return cloudRadius(Z, Number.isFinite(atom.qPartial) ? atom.qPartial : (atom.charge ?? 0));
}

/**
 * Ring radius (px) of a view atom at `ppm` drawn px per pm, × its perspective scale `_s`.
 * @param {{ symbol: string, qPartial?: number, charge?: number, _s?: number }} atom
 * @param {number} ppm
 */
export const sizeRingPx = (atom, ppm) => sizeRingPm(atom) * ppm * (atom._s ?? 1);

/**
 * Draw the view atoms' rings (`SimState.atoms` during the frame); returns how many.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ w: number, h: number, ppm: number, sxd: (pm: number) => number,
 *   syd: (pm: number) => number }} g
 */
export function drawSizeRings(ctx, g) {
  /** @type {[number, number, number, number, number][]} x, y, r, pm, alpha of the named rings */
  const named = [];
  let drawn = 0;
  ctx.save();
  ctx.lineWidth = RING_STYLE.width;
  ctx.strokeStyle = RING_STYLE.colour;
  ctx.setLineDash([...RING_STYLE.dash]);
  for (const a of SimState.atoms) {
    if (a._lod === LOD.FAR) continue;
    const pm = sizeRingPm(a),
      r = pm * g.ppm * (a._s ?? 1);
    const x = g.sxd(a.x),
      y = g.syd(a.y);
    if (!(r >= 2) || x + r < 0 || x - r > g.w || y + r < 0 || y - r > g.h) continue;
    ctx.globalAlpha = 1 - (a._dim ?? 0);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    if (r >= LABEL_MIN_PX) named.push([x, y, r, pm, ctx.globalAlpha]);
    drawn++;
  }
  ctx.setLineDash([]);
  ctx.font = '600 9px "JetBrains Mono",monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = TEXT_OUTLINE_PX;
  ctx.strokeStyle = TEXT_OUTLINE;
  ctx.fillStyle = RING_STYLE.label;
  for (const [x, y, r, pm, alpha] of named) {
    const [tx, ty] = [x + r * Math.SQRT1_2 + 3, y - r * Math.SQRT1_2 - 3];
    ctx.globalAlpha = alpha;
    ctx.strokeText(`${Math.round(pm)} pm`, tx, ty);
    ctx.fillText(`${Math.round(pm)} pm`, tx, ty);
  }
  ctx.restore();
  return drawn;
}
