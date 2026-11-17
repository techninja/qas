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

  // Auto-zoom: fit the PBC domain into the canvas with a small margin.
  // EMA-smoothed so zoom changes don't snap. Updates SimState.pxPerPm.
  const dw = SimState.domainW || 2000;
  const dh = SimState.domainH || 1200;
  const targetPxPerPm = Math.min(w / dw, h / dh) * 0.92;
  SimState.pxPerPm += (targetPxPerPm - SimState.pxPerPm) * 0.04;
  // Canvas offset so the domain is centered
  const offX = (w - dw * SimState.pxPerPm) * 0.5;
  const offY = (h - dh * SimState.pxPerPm) * 0.5;

  ctx.strokeStyle = 'rgba(30,41,59,0.35)';
  ctx.lineWidth = 1;
  // Grid drawn within the domain area
  ctx.save();
  ctx.translate(offX, offY);
  const domW = dw * SimState.pxPerPm;
  const domH = dh * SimState.pxPerPm;
  for (let x = 0; x < domW; x += 48) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, domH); ctx.stroke();
  }
  for (let y = 0; y < domH; y += 48) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(domW, y); ctx.stroke();
  }
  // Domain boundary — faint dashed outline so PBC edge is visible
  ctx.strokeStyle = 'rgba(56,189,248,0.18)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.strokeRect(0, 0, domW, domH);
  ctx.setLineDash([]);
  ctx.restore();

  // Domain-aware coordinate helpers (include centering offset)
  const ppm  = SimState.pxPerPm;
  const sxd  = (pm) => pm * ppm + offX;
  const syd  = (pm) => pm * ppm + offY;
  const domPxW = dw * ppm, domPxH = dh * ppm;

  // MIC displacement in pm — mirrors physics.rs mic()
  const micD = (d, domain) => d - domain * Math.round(d / domain);

  // Draw one bond segment given screen start point and MIC delta in px.
  // Also draws a ghost copy on the opposite side when the bond crosses a wrap edge.
  function _drawBond(ctx, ax, ay, dxPx, dyPx, strokeFn) {
    strokeFn(ax, ay, ax + dxPx, ay + dyPx);
    // Ghost copies: if the bond endpoint lands outside the domain rect, mirror it
    const bx = ax + dxPx, by = ay + dyPx;
    const crossX = bx < offX || bx > offX + domPxW;
    const crossY = by < offY || by > offY + domPxH;
    const shiftX = crossX ? (bx < offX ? domPxW : -domPxW) : 0;
    const shiftY = crossY ? (by < offY ? domPxH : -domPxH) : 0;
    if (crossX || crossY) {
      ctx.globalAlpha = 0.28;
      strokeFn(ax + shiftX, ay + shiftY, bx + shiftX, by + shiftY);
      if (crossX && crossY) strokeFn(ax + shiftX, ay, bx + shiftX, by);
      ctx.globalAlpha = 1.0;
    }
  }

  ctx.save();
  for (const bond of SimState.bonds) {
    const a = getAtomById(bond.a),
      b = getAtomById(bond.b);
    if (!a || !b) continue;
    const ax = sxd(a.x), ay = syd(a.y);
    // MIC: find shortest-path displacement from a to b in pm, convert to px
    const dxPx = micD(b.x - a.x, dw) * ppm;
    const dyPx = micD(b.y - a.y, dh) * ppm;
    const midX = ax + dxPx * 0.5, midY = ay + dyPx * 0.5;
    const dChi = (ELEMENTS[b.symbol].chi || 2.2) - (ELEMENTS[a.symbol].chi || 2.2);
    const sf = Math.max(-0.32, Math.min(0.32, dChi * 0.14));
    const cx = ax + dxPx * (0.5 + sf),
      cy = ay + dyPx * (0.5 + sf);
    if (SimState.showGaussian) {
      const boKey1 = `${bond.a}-${bond.b}`,
        boKey2 = `${bond.b}-${bond.a}`;
      const bo = SimState.bondOrders.get(boKey1) ?? SimState.bondOrders.get(boKey2) ?? 0.5;
      const boAlpha = Math.max(0.12, Math.min(0.55, Math.abs(bo) * 0.4 + 0.15));
      // Scale glow by depth — background bonds are dimmer
      const zAvg = ((a.z ?? 0) + (b.z ?? 0)) * 0.5;
      const depthFade = Math.max(0.3, Math.min(1.0, 1 + zAvg * 0.002));
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 54);
      g.addColorStop(0, `rgba(56,189,248,${(boAlpha * depthFade).toFixed(2)})`);
      g.addColorStop(0.5, `rgba(99,102,241,${(boAlpha * depthFade * 0.45).toFixed(2)})`);
      g.addColorStop(1, 'rgba(15,23,42,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 54, 0, Math.PI * 2);
      ctx.fill();
    }
    const distPx = Math.hypot(dxPx, dyPx);
    const strain = Math.min(1, Math.max(0, (distPx / ppm - bond.eqDist) / bond.eqDist));
    const strokeStyle = strain > 0.35 ? `rgba(251,113,133,${0.85 - strain * 0.4})` : 'rgba(148,163,184,0.55)';
    ctx.lineWidth = bond.ionicPct > 55 ? 2 : 3;
    if (bond.ionicPct > 55) ctx.setLineDash([5, 5]);
    else ctx.setLineDash([]);
    ctx.strokeStyle = strokeStyle;
    _drawBond(ctx, ax, ay, dxPx, dyPx, (x1, y1, x2, y2) => {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    });
    ctx.setLineDash([]);
    if (SimState.showDipoles && Math.abs(dChi) >= 0.35 && SimState.atoms.length <= 6) {
      ctx.fillStyle = 'rgba(226,232,240,0.78)';
      ctx.font = '500 10px "JetBrains Mono",monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`Δχ=${Math.abs(dChi).toFixed(2)}`, midX, midY - 8);
    }
  }
  ctx.restore();

  // Depth-sort atoms by z (descending = back to front, z>0 is toward viewer)
  const sortedAtoms = [...SimState.atoms].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));

  // Ghost atoms: render each atom in all 8 neighboring PBC tiles that
  // overlap the visible canvas. This correctly handles edges and corners
  // without any threshold logic — if the ghost tile is on screen, draw it.
  for (const atom of sortedAtoms) {
    for (let tx = -1; tx <= 1; tx++) {
      for (let ty = -1; ty <= 1; ty++) {
        if (tx === 0 && ty === 0) continue; // primary copy drawn below
        const gx = sxd(atom.x + tx * dw);
        const gy = syd(atom.y + ty * dh);
        // Skip if entirely off-screen
        if (gx < -60 || gx > w + 60 || gy < -60 || gy > h + 60) continue;
        ctx.globalAlpha = 0.28;
        drawAtom(ctx, atom, gx, gy, atom.z ?? 0);
        ctx.globalAlpha = 1.0;
      }
    }
  }

  for (const atom of sortedAtoms) drawAtom(ctx, atom, sxd(atom.x), syd(atom.y), atom.z ?? 0);

  // Depth fog: faint dark disc over atoms well behind the viewing plane (z < -60pm)
  // Reinforces the depth sort visually without obscuring atom labels
  for (const atom of sortedAtoms) {
    const z = atom.z ?? 0;
    if (z >= -60) continue;
    const fogAlpha = Math.min(0.38, (-z - 60) * 0.0008);
    const cr = (ELEMENTS[atom.symbol]?.covRadius ?? 40) * 0.56 * Math.max(0.45, 1 + z * 0.0028);
    ctx.globalAlpha = fogAlpha;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(sxd(atom.x), syd(atom.y), cr * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;
  }
  drawMoleculeSelection(ctx, sxd, syd, dw, dh);
  drawPhaseEffects(ctx, sxd, syd);

  if (SimState.showMolLabels) {
    const clusters = detectMolecules();
    ctx.save();
    ctx.font = '600 10px "Inter",sans-serif';
    ctx.textAlign = 'center';
    const drawnLabelPositions = []; // for overlap culling
    const isDense = clusters.length > 6;
    for (const cl of clusters) {
      if (!cl.atoms.length) continue;
      // In dense scenes skip lone atoms — too much noise
      if (isDense && cl.atoms.length === 1) continue;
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
      const labelX = sxd(sCx);
      const labelY = Math.min(h - 28, syd(sBy) + 52);

      // Cull if another label is within 75px
      if (drawnLabelPositions.some(([lx, ly]) => Math.hypot(labelX - lx, labelY - ly) < 75)) continue;
      drawnLabelPositions.push([labelX, labelY]);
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
