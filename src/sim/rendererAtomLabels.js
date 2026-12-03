/**
 * An atom's text in the canvas renderer (split from rendererAtoms.js): the
 * element symbol (²D for deuterium), the mass number at the upper left and
 * the charge at the upper right of the core.
 *
 * While the Splat_Renderer draws the clouds (task 21.5, Req 30.25) the
 * atom body is the cloud, so only the text stays: the symbol and the charge
 * get a dark outline so they read over any cloud colour, the charge sits
 * beside the symbol (there is no core rim to place it by, and the rim grows
 * with the zoom), and the mass number is left out (the Inspector shows it).
 * Without clouds the calls are the ones the renderer made before task 21.5.
 * @module sim/rendererAtomLabels
 */

/** Outline of the text drawn over a cloud: colour (the page background) and width, px. */
export const TEXT_OUTLINE = 'rgba(5,8,17,0.85)';
export const TEXT_OUTLINE_PX = 3;
/** Offset (px) of the charge from the symbol over a cloud, where no core rim places it. */
export const CHARGE_DX = 16;
export const CHARGE_DY = 9;

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ symbol: string, mass: number, charge: number }} atom
 * @param {number} sx @param {number} sy  drawn centre, px
 * @param {number} coreR  the core radius the labels sit beside, px
 * @param {boolean} clouds  the Splat_Renderer draws the clouds this frame
 */
export function drawAtomLabels(ctx, atom, sx, sy, coreR, clouds) {
  const text = atom.symbol === 'H' && atom.mass === 2 ? '²D' : atom.symbol;
  if (clouds) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = TEXT_OUTLINE_PX;
    ctx.strokeStyle = TEXT_OUTLINE;
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12px "JetBrains Mono",monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (clouds) ctx.strokeText(text, sx, sy + 0.5);
  ctx.fillText(text, sx, sy + 0.5);
  if (!clouds) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 9px "JetBrains Mono",monospace';
    ctx.fillText(`${atom.mass}`, sx - coreR - 4, sy - coreR + 2);
  }
  if (atom.charge !== 0) {
    const label = atom.charge > 0 ? `+${atom.charge}` : `${atom.charge}`;
    // Beside the core's rim, or with no core drawn beside the symbol, at any zoom.
    const [x, y] = clouds ? [sx + CHARGE_DX, sy - CHARGE_DY] : [sx + coreR + 6, sy - coreR + 2];
    ctx.fillStyle = atom.charge > 0 ? '#fb7185' : '#38bdf8';
    ctx.font = '700 10px "JetBrains Mono",monospace';
    if (clouds) ctx.strokeText(label, x, y);
    ctx.fillText(label, x, y);
  }
}
