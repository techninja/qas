/**
 * Molecule name + smoothed temperature labels (split from renderer.js).
 * The smoothing is the label model (`rendererLabelModel.js`), which advances
 * once per new Snapshot frame, so a paused Snapshot draws the same labels on
 * every render frame (canvas-first-ui Req 26.2).
 * @module sim/rendererLabels
 */

import SimState from '#store/SimState.js';
import { detectMolecules } from '#sim/moleculeDetector.js';
import { LOD } from '#sim/renderView.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { clusterLabel, evictLabels } from '#sim/rendererLabelModel.js';
import { drawSymbol } from '#sim/atomDraw.js';

/** Key of the mirrored Snapshot's frame: the scene epoch and the frame number. */
export const snapshotFrameKey = () => `${bridge.lastEpoch}:${SimState.simFrame ?? 0}`;

/** Label text of a cluster. */
function labelText(cl) {
  return cl.atoms.length === 1 && drawSymbol(cl.atoms[0]) === 'Ar'
    ? SimState.bathTemp > 3800
      ? 'Argon (Still Refuses to Bond)'
      : 'Argon (Inert Monatomic)'
    : `${cl.info.macroName} (${cl.info.formula})`;
}

/** Draw the label pill and the temperature delta under it. */
function drawLabel(ctx, text, tSmooth, labelX, labelY) {
  const bath = SimState.bathTemp;
  const delta = tSmooth - bath;
  const sign = delta >= 0 ? '+' : '−';
  const absDelta = Math.abs(delta);
  const tLabel =
    absDelta < 5
      ? `≈ ${Math.round(bath)} K`
      : `${sign}${absDelta < 10 ? absDelta.toFixed(1) : Math.round(absDelta)} K`;

  const pw = ctx.measureText(text).width + 12;
  ctx.fillStyle = 'rgba(15,23,42,0.82)';
  ctx.strokeStyle = 'rgba(56,189,248,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(labelX - pw * 0.5, labelY - 9, pw, 17, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(text, labelX, labelY);

  ctx.font = '500 9px "JetBrains Mono",monospace';
  const tColor =
    delta < -50 ? '#67e8f9' : delta < 5 ? '#86efac' : delta < 200 ? '#fde68a' : '#fca5a5';
  ctx.fillStyle = tColor;
  ctx.fillText(tLabel, labelX, labelY + 13);
  ctx.font = '600 10px "Inter",sans-serif';
}

/** Font of the label pill's name. */
const PILL_FONT = '600 10px "Inter",sans-serif';

/**
 * @typedef {{ text: string, t: number, x: number, y: number, w: number }} MoleculePill  name,
 *   smoothed temperature (K), centre of the name (px) and the pill's width (px)
 */
/**
 * The labels to draw this frame: full-detail clusters, lone atoms left out in dense scenes,
 * and a label within 75 px of one before it culled. Measures in the context's current font
 * (`PILL_FONT`) and draws nothing.
 * @param {CanvasRenderingContext2D} ctx @param {number} h
 * @param {(pm: number) => number} sxd @param {(pm: number) => number} syd
 * @returns {MoleculePill[]}
 */
function pillsOf(ctx, h, sxd, syd) {
  const clusters = detectMolecules();
  const frame = snapshotFrameKey();
  /** @type {MoleculePill[]} */
  const pills = []; // for overlap culling
  const isDense = clusters.length > 6;
  for (const cl of clusters) {
    if (!cl.atoms.length || cl.atoms.some((a) => a._lod !== LOD.FULL)) continue;
    // In dense scenes skip lone atoms — too much noise
    if (isDense && cl.atoms.length === 1) continue;
    const text = labelText(cl);
    // Smoothed temperature and position (the position average damps bond-vibration jitter).
    const m = clusterLabel(cl, frame, SimState.bathTemp);
    const labelX = sxd(m.cx);
    const labelY = Math.min(h - 28, syd(m.by) + 52);

    // Cull if another label is within 75px
    if (pills.some((p) => Math.hypot(labelX - p.x, labelY - p.y) < 75)) continue;
    pills.push({ text, t: m.t, x: labelX, y: labelY, w: ctx.measureText(text).width + 12 });
  }
  evictLabels(clusters);
  return pills;
}

/**
 * The molecule labels of this frame, laid out before they are drawn, so the labels over the
 * clouds (rendererCloudLabels.js) keep clear of them (task 23.4).
 * @param {CanvasRenderingContext2D} ctx @param {number} h
 * @param {(pm: number) => number} sxd @param {(pm: number) => number} syd
 */
export function moleculePills(ctx, h, sxd, syd) {
  ctx.save();
  ctx.font = PILL_FONT;
  const pills = pillsOf(ctx, h, sxd, syd);
  ctx.restore();
  return pills;
}

/**
 * Draw molecule labels for full-detail clusters, culling overlaps; `pills` the labels
 * `moleculePills` laid out this frame, if it did.
 * @param {CanvasRenderingContext2D} ctx @param {number} h
 * @param {(pm: number) => number} sxd @param {(pm: number) => number} syd
 * @param {MoleculePill[] | null} [pills]
 */
export function drawMoleculeLabels(ctx, h, sxd, syd, pills = null) {
  ctx.save();
  ctx.font = PILL_FONT;
  ctx.textAlign = 'center';
  for (const p of pills ?? pillsOf(ctx, h, sxd, syd)) drawLabel(ctx, p.text, p.t, p.x, p.y);
  ctx.restore();
}
