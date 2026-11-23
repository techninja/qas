/**
 * Molecule name + smoothed temperature labels (split from renderer.js).
 * @module sim/rendererLabels
 */

import SimState from '#store/SimState.js';
import { detectMolecules } from '#sim/moleculeDetector.js';
import { LOD } from '#sim/renderView.js';

/** @type {Map<string, number>} EMA of kinetic temperature keyed on sorted atom ID string */
const _tempEma = new Map();
/** @type {Map<string, {cx:number, by:number}>} EMA of label position keyed on sorted atom ID string */
const _posEma = new Map();

/** Sorted atom-id key of a cluster. */
const clusterKey = (cl) =>
  cl.atoms
    .map((a) => a.id)
    .sort((a, b) => a - b)
    .join(',');

/** Label text of a cluster. */
function labelText(cl) {
  return cl.atoms.length === 1 && cl.atoms[0].symbol === 'Ar'
    ? SimState.bathTemp > 3800
      ? 'Argon (Still Refuses to Bond)'
      : 'Argon (Inert Monatomic)'
    : `${cl.info.macroName} (${cl.info.formula})`;
}

/** Smoothed kinetic temperature — EMA keyed on sorted atom IDs. */
function smoothTemp(cl, clKey) {
  // α=0.008 → τ≈125 frames (~2s at 60fps); seed from bathTemp so new clusters don't flash
  const nAtoms = cl.atoms.length;
  const ke2 = cl.atoms.reduce((s, a) => s + a.mass * (a.vx * a.vx + a.vy * a.vy), 0);
  const nDof = Math.max(1, 2 * nAtoms - (nAtoms > 1 ? 3 : 0));
  const tInst = ke2 / (nDof * 0.0083144626);
  const prev = _tempEma.get(clKey) ?? SimState.bathTemp;
  const tSmooth = prev + 0.008 * (tInst - prev);
  _tempEma.set(clKey, tSmooth);
  return tSmooth;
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

/** Draw molecule labels for full-detail clusters, culling overlaps. */
export function drawMoleculeLabels(ctx, h, sxd, syd) {
  const clusters = detectMolecules();
  ctx.save();
  ctx.font = '600 10px "Inter",sans-serif';
  ctx.textAlign = 'center';
  const drawnLabelPositions = []; // for overlap culling
  const isDense = clusters.length > 6;
  for (const cl of clusters) {
    if (!cl.atoms.length || cl.atoms.some((a) => a._lod !== LOD.FULL)) continue;
    // In dense scenes skip lone atoms — too much noise
    if (isDense && cl.atoms.length === 1) continue;
    const text = labelText(cl);
    const clKey = clusterKey(cl);
    const tSmooth = smoothTemp(cl, clKey);

    // Smoothed label position — α=0.12 (~8 frame lag) damps bond-vibration jitter
    const prevPos = _posEma.get(clKey) ?? { cx: cl.cx, by: cl.bottomY };
    const sCx = prevPos.cx + 0.12 * (cl.cx - prevPos.cx);
    const sBy = prevPos.by + 0.12 * (cl.bottomY - prevPos.by);
    _posEma.set(clKey, { cx: sCx, by: sBy });
    const labelX = sxd(sCx);
    const labelY = Math.min(h - 28, syd(sBy) + 52);

    // Cull if another label is within 75px
    if (drawnLabelPositions.some(([lx, ly]) => Math.hypot(labelX - lx, labelY - ly) < 75)) continue;
    drawnLabelPositions.push([labelX, labelY]);
    drawLabel(ctx, text, tSmooth, labelX, labelY);
  }
  // Evict keys for clusters that no longer exist
  if (_tempEma.size > 64) {
    const live = new Set(clusters.map(clusterKey));
    for (const k of _tempEma.keys()) if (!live.has(k)) _tempEma.delete(k);
    for (const k of _posEma.keys()) if (!live.has(k)) _posEma.delete(k);
  }
  ctx.restore();
}
