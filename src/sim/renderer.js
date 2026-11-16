/**
 * Main simulation canvas renderer — grid, bonds, atoms, labels.
 * @module sim/renderer
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomById } from '#sim/atomManager.js';
import { detectMolecules } from '#sim/moleculeDetector.js';
import { drawAtom } from '#sim/rendererAtoms.js';
import { drawPhaseEffects, drawWavefronts } from '#sim/rendererEffects.js';
import { drawMoleculeSelection } from '#sim/rendererOverlay.js';
import { refreshMoleculeSelection } from '#pages/sandbox/sandboxEventsField.js';
import { _formatEv, _formatSpeed, _speedToEv } from '#pages/sandbox/sandboxEventsField.js';
import { sx, sy } from '#utils/coords.js';

/** @type {Map<string, number>} EMA of kinetic temperature keyed on sorted atom ID string */
const _tempEma = new Map();
/** @type {Map<string, {cx:number, by:number}>} EMA of label position keyed on sorted atom ID string */
const _posEma  = new Map();

export function renderSimulation() {
  const canvas = document.getElementById('simCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  refreshMoleculeSelection();

  ctx.strokeStyle = 'rgba(30,41,59,0.35)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  ctx.save();
  for (const bond of SimState.bonds) {
    const a = getAtomById(bond.a),
      b = getAtomById(bond.b);
    if (!a || !b) continue;
    const ax = sx(a.x), ay = sy(a.y), bx = sx(b.x), by = sy(b.y);
    const dChi = (ELEMENTS[b.symbol].chi || 2.2) - (ELEMENTS[a.symbol].chi || 2.2);
    const sf = Math.max(-0.32, Math.min(0.32, dChi * 0.14));
    const cx = (ax + bx) * 0.5 + (bx - ax) * sf,
      cy = (ay + by) * 0.5 + (by - ay) * sf;
    if (SimState.showGaussian) {
      // bond order from EHT scales midpoint splat opacity
      const boKey1 = `${bond.a}-${bond.b}`,
        boKey2 = `${bond.b}-${bond.a}`;
      const bo = SimState.bondOrders.get(boKey1) ?? SimState.bondOrders.get(boKey2) ?? 0.5;
      const boAlpha = Math.max(0.12, Math.min(0.55, Math.abs(bo) * 0.4 + 0.15));
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 54);
      g.addColorStop(0, `rgba(56,189,248,${boAlpha})`);
      g.addColorStop(0.5, `rgba(99,102,241,${(boAlpha * 0.45).toFixed(2)})`);
      g.addColorStop(1, 'rgba(15,23,42,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 54, 0, Math.PI * 2);
      ctx.fill();
    }
    const dist = Math.hypot(bx - ax, by - ay),
      strain = Math.min(1, Math.max(0, (dist - bond.eqDist * SimState.pxPerPm) / (bond.eqDist * SimState.pxPerPm)));
    ctx.strokeStyle =
      strain > 0.35 ? `rgba(251,113,133,${0.85 - strain * 0.4})` : 'rgba(148,163,184,0.55)';
    ctx.lineWidth = bond.ionicPct > 55 ? 2 : 3;
    if (bond.ionicPct > 55) ctx.setLineDash([5, 5]);
    else ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
    if (SimState.showDipoles && Math.abs(dChi) >= 0.35) {
      ctx.fillStyle = 'rgba(226,232,240,0.78)';
      ctx.font = '500 10px "JetBrains Mono",monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`Δχ=${Math.abs(dChi).toFixed(2)}`, (ax + bx) * 0.5, (ay + by) * 0.5 - 8);
    }
  }
  ctx.restore();

  // Depth-sort atoms by z (descending = back to front, z>0 is toward viewer)
  const sortedAtoms = [...SimState.atoms].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  for (const atom of sortedAtoms) drawAtom(ctx, atom, sx(atom.x), sy(atom.y), atom.z ?? 0);
  drawMoleculeSelection(ctx);
  drawPhaseEffects(ctx);

  if (SimState.showMolLabels) {
    const clusters = detectMolecules();
    ctx.save();
    ctx.font = '600 10px "Inter",sans-serif';
    ctx.textAlign = 'center';
    for (const cl of clusters) {
      if (!cl.atoms.length) continue;
      const text =
        cl.atoms.length === 1 && cl.atoms[0].symbol === 'Ar'
          ? SimState.bathTemp > 3800
            ? 'Argon (Still Refuses to Bond)'
            : 'Argon (Inert Monatomic)'
          : `${cl.info.macroName} (${cl.info.formula})`;

      // Smoothed kinetic temperature — EMA keyed on sorted atom IDs
      // α=0.008 → τ≈125 frames (~2s at 60fps); seed from bathTemp so new clusters don't flash
      const clKey = cl.atoms.map((a) => a.id).sort((a, b) => a - b).join(',');
      const nAtoms = cl.atoms.length;
      const ke2 = cl.atoms.reduce((s, a) => s + a.mass * (a.vx * a.vx + a.vy * a.vy), 0);
      const nDof = Math.max(1, 2 * nAtoms - (nAtoms > 1 ? 3 : 0));
      const tInst = ke2 / (nDof * 0.0083144626);
      const prev = _tempEma.get(clKey) ?? SimState.bathTemp;
      const tSmooth = prev + 0.008 * (tInst - prev);
      _tempEma.set(clKey, tSmooth);

      // Smoothed label position — α=0.12 (~8 frame lag) damps bond-vibration jitter
      const prevPos = _posEma.get(clKey) ?? { cx: cl.cx, by: cl.bottomY };
      const sCx = prevPos.cx + 0.12 * (cl.cx      - prevPos.cx);
      const sBy = prevPos.by + 0.12 * (cl.bottomY - prevPos.by);
      _posEma.set(clKey, { cx: sCx, by: sBy });
      const labelX = sx(sCx);
      const labelY = Math.min(h - 28, sy(sBy) + 52);

      const bath = SimState.bathTemp;
      const delta = tSmooth - bath;
      const sign = delta >= 0 ? '+' : '−';
      const absDelta = Math.abs(delta);
      const tLabel = absDelta < 5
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
      const tColor = delta < -50 ? '#67e8f9'
        : delta < 5   ? '#86efac'
        : delta < 200 ? '#fde68a'
        : '#fca5a5';
      ctx.fillStyle = tColor;
      ctx.fillText(tLabel, labelX, labelY + 13);
      ctx.font = '600 10px "Inter",sans-serif';
    }
    // Evict keys for clusters that no longer exist
    if (_tempEma.size > 64) {
      const live = new Set(clusters.map((cl) => cl.atoms.map((a) => a.id).sort((a, b) => a - b).join(',')));
      for (const k of _tempEma.keys()) if (!live.has(k)) _tempEma.delete(k);
      for (const k of _posEma.keys())  if (!live.has(k)) _posEma.delete(k);
    }
    ctx.restore();
  }

  drawWavefronts(ctx);
  _drawAimArrow(ctx, w, h);
}

/**
 * Draw aim circle + arrow when user is in aim mode.
 * Arrow origin = cluster CoM. Aim circle shows the max-range boundary.
 * Slingshot: arrow points from curPx → comPx (fire direction = opposite of drag).
 */
function _drawAimArrow(ctx, w, h) {
  const aim = SimState.aimState;
  if (!aim) return;
  const { comPx: com, curPx: cur, radiusPx, frac } = aim;
  if (frac < 0.01) return;

  // Log-scale speed matching sandboxEventsField exactly
  const maxV = SimState.launchMaxSpeedPmFs;
  const speed = Math.exp(frac * Math.log(maxV + 1)) - 1; // pm/fs

  // Actual KE for this cluster: ½mv² in eV
  let clusterM = 0;
  for (const id of aim.ids) {
    const a = SimState.atoms.find((x) => x.id === id);
    if (a) clusterM += a.mass;
  }
  clusterM = Math.max(1, clusterM);
  const launchEV = _speedToEv(speed, clusterM);

  // Color: green→yellow→red by frac
  const r = Math.round(Math.min(255, frac * 2 * 255));
  const g = Math.round(Math.min(255, (1 - frac) * 2 * 255));
  const arrowColor = `rgb(${r},${g},60)`;

  ctx.save();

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

  // Angle of fire direction (standard math convention, 0–360° from +X)
  const fireDx = com.x - cur.x, fireDy = com.y - cur.y;
  const angleDeg = ((Math.atan2(-fireDy, fireDx) * 180 / Math.PI) + 360) % 360;

  // Energy badge — midpoint of shaft
  const midX = (com.x + cur.x) * 0.5;
  const midY = (com.y + cur.y) * 0.5;
  const energyStr = _formatEv(launchEV);
  const speedStr  = _formatSpeed(speed);
  const energyColor = frac < 0.33 ? '#86efac' : frac < 0.66 ? '#fde68a' : '#fca5a5';
  const badge = `${angleDeg.toFixed(0)}°  ${energyStr}  ${speedStr}`;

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
