/**
 * Bond pass of the canvas renderer: minimum-image segments, wrap-edge ghost
 * copies, Gaussian bond glow, strain colouring and dipole labels (split from
 * renderer.js).
 * @module sim/rendererBonds
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { LOD } from '#sim/renderView.js';
import { splatClouds } from '#sim/splat/splatChoice.js';

/** MIC displacement in pm — mirrors physics.rs mic() */
const micD = (d, domain) => d - domain * Math.round(d / domain);

/** Stroke a straight segment. */
export const strokeLine = (ctx) => (x1, y1, x2, y2) => {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
};

/**
 * Bond geometry helpers for one frame.
 * @param {{ view: any, worldById: Map<number, any>, full: boolean, dw: number, dh: number,
 *           ppm: number, offX: number, offY: number }} g
 */
export function bondGeometry(g) {
  const { view, full, dw, dh, ppm, offX, offY } = g;
  const domPxW = dw * ppm,
    domPxH = dh * ppm;

  // Draw one bond segment given screen start point and MIC delta in px.
  // Also draws a ghost copy on the opposite side when the bond crosses a wrap edge.
  function drawWrapped(ctx, ax, ay, dxPx, dyPx, strokeFn) {
    strokeFn(ax, ay, ax + dxPx, ay + dyPx);
    // Ghost copies: if the bond endpoint lands outside the domain rect, mirror it
    const bx = ax + dxPx,
      by = ay + dyPx;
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

  /** Screen-px delta from view atom a to its bond partner (world atom bw), minimum image. */
  const partnerDelta = (a, bv, bw) => {
    if (full && bv) return [micD(bv.x - a.x, dw) * ppm, micD(bv.y - a.y, dh) * ppm];
    const [px, py] = view.partnerPm(a, bw);
    return [(px - a.x) * ppm, (py - a.y) * ppm];
  };
  // Ghost copies across the wrap edge only in the plain whole-box ortho view.
  const bondSeg = full
    ? drawWrapped
    : (c, ax, ay, dxPx, dyPx, strokeFn) => strokeFn(ax, ay, ax + dxPx, ay + dyPx);
  return { partnerDelta, bondSeg };
}

/** Gaussian bond-order glow around the bond's charge centroid. */
function drawGlow(ctx, bond, a, b, cx, cy) {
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

/** Draw every mirrored bond with a drawn end. */
export function drawBonds(ctx, g, geo) {
  const { view, worldById, ppm, sxd, syd } = g;
  dipoles = [];
  ctx.save();
  for (const bond of SimState.bonds) {
    // Start from a drawn end; the other end may be culled (drawn through the minimum image).
    let [ia, ib] = [bond.a, bond.b];
    if (!view.byId.has(ia)) [ia, ib] = [ib, ia];
    const a = view.byId.get(ia),
      bw = worldById.get(ib);
    if (!a || !bw || a._lod === LOD.FAR) continue;
    const bv = view.byId.get(ib);
    const b = bv ?? bw;
    const ax = sxd(a.x),
      ay = syd(a.y);
    // MIC: find shortest-path displacement from a to b in pm, convert to px
    const [dxPx, dyPx] = geo.partnerDelta(a, bv, bw);
    const midX = ax + dxPx * 0.5,
      midY = ay + dyPx * 0.5;
    const dChi = (ELEMENTS[b.symbol].chi || 2.2) - (ELEMENTS[a.symbol].chi || 2.2);
    const sf = Math.max(-0.32, Math.min(0.32, dChi * 0.14));
    const cx = ax + dxPx * (0.5 + sf),
      cy = ay + dyPx * (0.5 + sf);
    // Focal_Slab: a bond fades by the mean dim of its ends (0 in the 2D view, nothing written).
    const fade = ((a._dim || 0) + (bv ? bv._dim || 0 : a._dim || 0)) / 2;
    if (fade > 0) ctx.globalAlpha = 1 - fade;
    // No glow while the Splat_Renderer draws the bonded clouds behind the canvas (task 15.2).
    if (SimState.showGaussian && !splatClouds() && a._lod === LOD.FULL) {
      drawGlow(ctx, bond, a, b, cx, cy);
    }
    const distPx = Math.hypot(dxPx, dyPx);
    const strain = Math.min(1, Math.max(0, (distPx / ppm - bond.eqDist) / bond.eqDist));
    const strokeStyle =
      strain > 0.35 ? `rgba(251,113,133,${0.85 - strain * 0.4})` : 'rgba(148,163,184,0.55)';
    ctx.lineWidth = bond.ionicPct > 55 ? 2 : 3;
    if (bond.ionicPct > 55) ctx.setLineDash([5, 5]);
    else ctx.setLineDash([]);
    ctx.strokeStyle = strokeStyle;
    geo.bondSeg(ctx, ax, ay, dxPx, dyPx, strokeLine(ctx));
    ctx.setLineDash([]);
    if (fade > 0) ctx.globalAlpha = 1;
    if (
      SimState.showDipoles &&
      a._lod === LOD.FULL &&
      Math.abs(dChi) >= 0.35 &&
      SimState.atoms.length <= 6
    ) {
      const text = `Δχ=${Math.abs(dChi).toFixed(2)}`;
      // Over the clouds the label pass lays it out with the other labels (task 23.4).
      if (splatClouds()) dipoles.push({ text, x: midX, y: midY, dx: dxPx, dy: dyPx });
      else {
        ctx.fillStyle = 'rgba(226,232,240,0.78)';
        ctx.font = '500 10px "JetBrains Mono",monospace';
        ctx.textAlign = 'center';
        ctx.fillText(text, midX, midY - 8);
      }
    }
  }
  ctx.restore();
}

/** @type {{ text: string, x: number, y: number, dx: number, dy: number }[]} */
let dipoles = [];
/** The Δχ labels the last bond pass left to the cloud label pass: bond midpoint and vector (px). */
export const lastDipoleLabels = () => dipoles;
