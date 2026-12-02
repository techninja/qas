/**
 * Slingshot aim overlay: range circle, arrow, the Kick_Energy badge in
 * kJ/mol and the reference bond energies and barriers of the target
 * (canvas-first-ui Req 8.4; split from renderer.js). Like a Tether (task
 * 19.7), the shaft glows with the pull and the target gets the force-field
 * hint (`rendererTrapDraw.js`), both scaled by the pull fraction. The
 * launch speed, the Kick_Energy and the references come from
 * SimState.aimState, set by `sandboxFieldAim.js`; an aim state without them
 * is read with the same `launchSpeed` and `kickEnergyKjMol`.
 * @module sim/rendererAim
 */

import SimState from '#store/SimState.js';
import { _formatSpeed, launchSpeed } from '#pages/sandbox/sandboxFieldUnits.js';
import { formatKj, kickEnergyKjMol } from '#pages/sandbox/sandboxFieldAimEnergy.js';
import { fieldHintStyle } from '#sim/rendererTrapStyle.js';
import { drawFieldHint, hintPhase } from '#sim/rendererTrapDraw.js';

/** Shaft and arrowhead from the drag point to the CoM, glowing with the pull as a Tether does. */
function drawArrow(ctx, com, cur, radiusPx, arrowColor, frac) {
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
  ctx.shadowColor = arrowColor;
  ctx.shadowBlur = 12 * frac;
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
  ctx.shadowBlur = 0;
}

/** Total mass (u) of the aimed atoms. */
function aimMass(ids) {
  let m = 0;
  for (const id of ids) m += SimState.atoms.find((x) => x.id === id)?.mass ?? 0;
  return m;
}

/** "O–H 459 · H–H 432 kJ/mol" / "OH + H₂ 20.5 kJ/mol" lines of the target's references. */
function refLines(refs) {
  const join = (rows) => `${rows.map((r) => `${r.label} ${formatKj(r.kj)}`).join(' · ')} kJ/mol`;
  const lines = [];
  if (refs?.bonds?.length) lines.push(`bonds ${join(refs.bonds)}`);
  if (refs?.barriers?.length) lines.push(`barriers ${join(refs.barriers)}`);
  return lines;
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
  if (!(frac >= 0.01)) return;

  const cap = SimState.launchMaxSpeedPmFs;
  const speed = aim.speed ?? launchSpeed(frac, cap); // pm/fs, ≤ the Speed_Cap
  const massU = aim.massU ?? aimMass(aim.ids);
  const kick = aim.kickKjMol ?? kickEnergyKjMol(massU, speed); // Σ½mᵢv², kJ/mol
  const maxKick = aim.maxKjMol ?? kickEnergyKjMol(massU, launchSpeed(1, cap));

  // Color: green→yellow→red by frac
  const r = Math.round(Math.min(255, frac * 2 * 255));
  const g = Math.round(Math.min(255, (1 - frac) * 2 * 255));
  const arrowColor = `rgb(${r},${g},60)`;

  ctx.save();
  // The Tether pass's field hint around the target, in the arrow's energy colour.
  const hint = { ...fieldHintStyle(frac, 'slingshot'), colour: arrowColor };
  drawFieldHint(ctx, com, hint, hintPhase(hint.period, performance.now()));
  drawArrow(ctx, com, cur, radiusPx, arrowColor, frac);

  // Angle of fire direction (standard math convention, 0–360° from +X)
  const fireDx = com.x - cur.x,
    fireDy = com.y - cur.y;
  const angleDeg = ((Math.atan2(-fireDy, fireDx) * 180) / Math.PI + 360) % 360;

  // Energy badge — midpoint of shaft
  const midX = (com.x + cur.x) * 0.5;
  const midY = (com.y + cur.y) * 0.5;
  const energyColor = frac < 0.33 ? '#86efac' : frac < 0.66 ? '#fde68a' : '#fca5a5';
  const badge = `${angleDeg.toFixed(0)}°  ${formatKj(kick)} kJ/mol  ${_formatSpeed(speed)}`;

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
  ctx.fillText(`max ${formatKj(maxKick)} kJ/mol`, edgeX, edgeY - 8);

  // Reference bond energies and barriers, then the aim-pause indicator (task 19.5)
  ctx.font = '500 10px "JetBrains Mono",monospace';
  ctx.fillStyle = 'rgba(203,213,225,0.85)';
  const lines = refLines(aim.refs);
  lines.forEach((t, i) => ctx.fillText(t, midX, midY + 18 + i * 13));
  ctx.font = '500 10px "Inter",sans-serif';
  ctx.fillStyle = 'rgba(148,163,184,0.7)';
  ctx.fillText('paused while aiming', midX, midY + 18 + lines.length * 13);

  ctx.restore();
}
