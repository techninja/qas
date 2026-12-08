/**
 * Scale_Bar (canvas-first-ui task 28.2, Req 35.4–35.7; design §28): a small
 * corner ruler whose label is the world length of the drawn segment at the
 * current zoom, in pm, Å or nm. The span and the label are pure; the draw
 * is a small view-only pass that reads the view and sends nothing.
 *
 * Units: pm below 100 pm, Å (× 0.01) from 100 to 1000 pm, nm (× 0.001)
 * above 1000 pm. The span is the longest 1-2-5 length (1 pm … 100 nm) whose
 * drawn width is at most `maxPx`, measured in the grid plane (the
 * Focal_Slab depth in the 3D view), so the bar is 48–120 px long.
 *
 * Placement (a recorded default): the bottom-left corner, 70 px up so it
 * sits above the bottom panel bars, level with the 3D Orientation_Gizmo
 * (`rendererGizmo.js`) and right of it in the 3D view. That keeps it clear
 * of the Toolbar_Handle and the Mode_Chip at the Toolbar's top dock edge and
 * of the rate HUD at the bottom right.
 * @module sim/renderScaleBar
 */
import { GIZMO, gizmoBox } from '#sim/rendererGizmo.js';
import { LADDER, gridDepth, gridStep, stepIndexAtLeast, worldPerPxAt } from '#sim/renderGrid.js';

/** Unit thresholds, pm: Å from `angstrom`, nm above `nm`. */
export const UNIT_AT = Object.freeze({ angstrom: 100, nm: 1000 });

/** Layout (canvas px, = CSS px), colours and font. */
export const SCALE_BAR = Object.freeze({
  maxPx: 120,
  left: 14,
  bottom: GIZMO.bottom,
  gizmoGap: 10,
  pad: 7,
  text: 11,
  gap: 4,
  tick: 6,
  radius: 6,
  font: '600 11px "JetBrains Mono",monospace',
  ink: 'rgba(226,232,240,0.92)',
  /** A little more opaque than the gizmo's disc, so atoms under the label do not show through. */
  back: 'rgba(2,6,23,0.86)',
  rim: GIZMO.rim,
});

/**
 * The longest 1-2-5 world length whose drawn width is at most `maxPx`, or
 * null when none fits or `worldPerPx` is not a finite positive number.
 * @param {number} worldPerPx  pm per on-screen px
 * @param {number} [maxPx]
 * @returns {{ pm: number, px: number } | null}  `px` = pm / worldPerPx
 */
export function scaleBarSpan(worldPerPx, maxPx = SCALE_BAR.maxPx) {
  if (!(worldPerPx > 0) || !Number.isFinite(worldPerPx) || !(maxPx > 0)) return null;
  const limit = maxPx * worldPerPx;
  if (!Number.isFinite(limit) || limit < gridStep(LADDER.min)) return null;
  let n = stepIndexAtLeast(limit);
  if (gridStep(n) > limit) n--;
  const pm = gridStep(Math.min(n, LADDER.max));
  return { pm, px: pm / worldPerPx };
}

/** The unit of a world length `pm`, and pm per unit. @param {number} pm */
export function scaleBarUnit(pm) {
  if (pm < UNIT_AT.angstrom) return { unit: 'pm', per: 1 };
  return pm <= UNIT_AT.nm ? { unit: 'Å', per: 100 } : { unit: 'nm', per: 1000 };
}

/** "50 pm", "2 Å", "10 Å", "5 nm". @param {number} pm */
export function scaleBarLabel(pm) {
  const { unit, per } = scaleBarUnit(pm);
  return `${+(pm / per).toPrecision(6)} ${unit}`;
}

/**
 * The bar's box on a `w` × `h` canvas for a `textW`-wide label and a
 * `px`-long bar: bottom-left, right of the Orientation_Gizmo in 3D.
 * @param {boolean} persp  the 3D view (the gizmo is shown)
 * @param {number} w @param {number} h @param {number} textW @param {number} px
 */
export function scaleBarLayout(persp, w, h, textW, px) {
  const S = SCALE_BAR;
  const g = gizmoBox(w, h);
  const x = persp ? g.x + g.w / 2 + S.gizmoGap : S.left;
  const bw = 2 * S.pad + Math.max(px, textW),
    bh = 2 * S.pad + S.text + S.gap + S.tick;
  const y = h - S.bottom - bh;
  const x0 = Math.round(x + S.pad);
  const barY = Math.round(y + bh - S.pad - S.tick / 2);
  return { x, y, w: bw, h: bh, x0, x1: x0 + px, barY, labelY: y + S.pad };
}

/**
 * Draw the Scale_Bar for the view on a `w` × `h` canvas. Hidden (returns
 * null) when no span fits or the canvas is too short for it.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ persp?: boolean, project: (x: number, y: number, z?: number) => number[] }} view
 * @param {number} w @param {number} h
 */
export function drawScaleBar(ctx, view, w, h) {
  const span = scaleBarSpan(worldPerPxAt(view, gridDepth(view)));
  if (!span) return null;
  const label = scaleBarLabel(span.pm);
  const S = SCALE_BAR;
  ctx.save();
  ctx.font = S.font;
  const b = scaleBarLayout(Boolean(view.persp), w, h, ctx.measureText(label).width, span.px);
  if (b.y < 0 || b.x + b.w > w) {
    ctx.restore();
    return null;
  }
  ctx.fillStyle = S.back;
  ctx.strokeStyle = S.rim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(b.x, b.y, b.w, b.h, S.radius);
  else ctx.rect(b.x, b.y, b.w, b.h);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = ctx.fillStyle = S.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(b.x0, b.barY);
  ctx.lineTo(b.x1, b.barY);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const x of [b.x0, b.x1]) {
    ctx.moveTo(x, b.barY - S.tick / 2);
    ctx.lineTo(x, b.barY + S.tick / 2);
  }
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(label, b.x0, b.labelY);
  ctx.restore();
  return { ...span, label, box: b };
}
