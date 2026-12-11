/**
 * An atom's text in the canvas renderer (split from rendererAtoms.js): the
 * element symbol (²D for deuterium), the mass number at the upper left and
 * the charge at the upper right of the core. Drawn with the clouds off; the
 * calls are the ones the renderer made before task 21.5.
 *
 * While the Splat_Renderer draws the clouds the atom body is the cloud, and
 * since task 23.4 the cloud pass (rendererCloudLabels.js) draws the symbol
 * and charge beside a Nucleus_Marker, laid out clear of the other labels,
 * outlined in `TEXT_OUTLINE` so they read over any cloud colour; the mass
 * number is left out there (the Inspector shows it).
 *
 * The text comes from `atomDraw.js` (subatomic-expansion task 1.14): a
 * transmuted atom is labelled by its composition Z, and with the
 * Subatomic_Layer on the mass is the mass number and an ion's charge the
 * net charge; every layer-off atom keeps its label.
 * @module sim/rendererAtomLabels
 */
import { labelCharge, labelMass, labelSymbol } from '#sim/atomDraw.js';

/** Outline of the text drawn over a cloud: colour (the page background) and width, px. */
export const TEXT_OUTLINE = 'rgba(5,8,17,0.85)';
export const TEXT_OUTLINE_PX = 3;

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ symbol: string, mass: number, charge: number }} atom
 * @param {number} sx @param {number} sy  drawn centre, px
 * @param {number} coreR  the core radius the labels sit beside, px
 */
export function drawAtomLabels(ctx, atom, sx, sy, coreR) {
  const text = labelSymbol(atom);
  const charge = labelCharge(atom);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12px "JetBrains Mono",monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, sx, sy + 0.5);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 9px "JetBrains Mono",monospace';
  ctx.fillText(labelMass(atom), sx - coreR - 4, sy - coreR + 2);
  if (charge !== 0) {
    const label = charge > 0 ? `+${charge}` : `${charge}`;
    ctx.fillStyle = charge > 0 ? '#fb7185' : '#38bdf8';
    ctx.font = '700 10px "JetBrains Mono",monospace';
    ctx.fillText(label, sx + coreR + 6, sy - coreR + 2);
  }
}
