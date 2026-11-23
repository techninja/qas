/**
 * Slingshot aim overlay: range circle, arrow and energy badge (split from
 * renderer.js).
 * @module sim/rendererAim
 */

import SimState from '#store/SimState.js';
import { _formatEv, _formatSpeed, _speedToEv } from '#pages/sandbox/sandboxFieldUnits.js';

/** Shaft and arrowhead from the drag point to the CoM. */
function drawArrow(ctx, com, cur, radiusPx, arrowColor) {
  // Aim circle — faint ring showing max-range boundary
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = arrowColor;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.arc(com.x, com.y, radiusPx, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Shaft: from drag point (cur) to CoM (com) — slingshot direction
  ctx.globalAlpha = 0.88;
  ctx.strokeStyle = arrowColor;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(cur.x, cur.y);
  ctx.lineTo(com.x, com.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Arrowhead at CoM (fire direction)
  const headLen = 14;
  const angle = Math.atan2(com.y - cur.y, com.x - cur.x);
  ctx.fillStyle = arrowColor;
  ctx.beginPath();
  ctx.moveTo(com.x, com.y);
  ctx.lineTo(com.x - headLen * Math.cos(angle - 0.42), com.y - headLen * Math.sin(angle - 0.42));
  ctx.lineTo(com.x - headLen * Math.cos(angle + 0.42), com.y - headLen * Math.sin(angle + 0.42));
  ctx.closePath();
  ctx.fill();
}

/** Total mass (u) of the aimed cluster, at least 1. */
function aimMass(ids) {
  let clusterM = 0;
  for (const id of ids) {
    const a = SimState.atoms.find((x) => x.id === id);
    if (a) clusterM += a.mass;
  }
  return Math.max(1, clusterM);
}

/**
 * Draw aim circle + arrow when user is in aim mode.
 * Arrow origin = cluster CoM. Aim circle shows the max-range boundary.
 * Slingshot: arrow points from curPx → comPx (fire direction = opposite of drag).
 */
export function drawAimArrow(ctx) {
  const aim = SimState.aimState;
  if (!aim) return;
  const { comPx: com, curPx: cur, radiusPx, frac } = aim;
  if (frac < 0.01) return;

  // Log-scale speed matching sandboxEventsField exactly
  const maxV = SimState.launchMaxSpeedPmFs;
  const speed = Math.exp(frac * Math.log(maxV + 1)) - 1; // pm/fs
  // Actual KE for this cluster: ½mv² in eV
  const clusterM = aimMass(aim.ids);
  const launchEV = _speedToEv(speed, clusterM);

  // Color: green→yellow→red by frac
  const r = Math.round(Math.min(255, frac * 2 * 255));
  const g = Math.round(Math.min(255, (1 - frac) * 2 * 255));
  const arrowColor = `rgb(${r},${g},60)`;

  ctx.save();
  drawArrow(ctx, com, cur, radiusPx, arrowColor);

  // Angle of fire direction (standard math convention, 0–360° from +X)
  const fireDx = com.x - cur.x,
    fireDy = com.y - cur.y;
  const angleDeg = ((Math.atan2(-fireDy, fireDx) * 180) / Math.PI + 360) % 360;

  // Energy badge — midpoint of shaft
  const midX = (com.x + cur.x) * 0.5;
  const midY = (com.y + cur.y) * 0.5;
  const energyColor = frac < 0.33 ? '#86efac' : frac < 0.66 ? '#fde68a' : '#fca5a5';
  const badge = `${angleDeg.toFixed(0)}°  ${_formatEv(launchEV)}  ${_formatSpeed(speed)}`;

  ctx.font = '600 11px "JetBrains Mono",monospace';
  ctx.textAlign = 'center';
  const bw = ctx.measureText(badge).width + 14;
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = 'rgba(15,23,42,0.88)';
  ctx.strokeStyle = arrowColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(midX - bw * 0.5, midY - 10, bw, 18, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = energyColor;
  ctx.fillText(badge, midX, midY + 3);

  // Max energy label on circle edge (in fire direction)
  const edgeX = com.x + (fireDx / Math.hypot(fireDx, fireDy)) * radiusPx;
  const edgeY = com.y + (fireDy / Math.hypot(fireDx, fireDy)) * radiusPx;
  ctx.font = '500 9px "JetBrains Mono",monospace';
  ctx.fillStyle = 'rgba(148,163,184,0.65)';
  ctx.fillText(`max ${_formatEv(_speedToEv(maxV, clusterM))}`, edgeX, edgeY - 8);

  // Slow-motion indicator
  ctx.font = '500 10px "Inter",sans-serif';
  ctx.fillStyle = 'rgba(148,163,184,0.7)';
  ctx.fillText('⏱ aim mode', midX, midY + 16);

  ctx.restore();
}
