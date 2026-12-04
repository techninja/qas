/**
 * Orientation_Gizmo (canvas-first-ui task 23.4, Req 31.18; design §24): in
 * the 3D (`persp`) view only, a small canvas-drawn widget in the lower left
 * corner of #simCanvas, above the bottom panel bars and below the
 * focal-depth gauge, showing the world x, y and z axes as the camera sees
 * them. It is styled like the gauge (`focal-depth-gauge.css`): a dark
 * translucent disc with a slate rim.
 *
 * The view has no Camera rotation yet (W = identity, design §11), so +x
 * points right, +y down (screen y grows with world y) and +z toward the
 * viewer, drawn end on as ⊙ (an axis pointing away would be ⊗). `gizmoAxes`
 * turns the axes by the view's rotation `xf.rot` (row-major, world →
 * camera) when it has one, so the widget follows a Camera rotation once it
 * arrives. View-only: it reads the view and sends nothing.
 * @module sim/rendererGizmo
 */

/** The widget: axis length, padding and corner offsets (px), colours and font. */
export const GIZMO = Object.freeze({
  len: 18,
  pad: 13,
  left: 14,
  bottom: 70,
  /** An axis whose in-plane length is below this share is drawn end on. */
  endOn: 0.3,
  colours: Object.freeze({ x: '#f87171', y: '#4ade80', z: '#60a5fa' }),
  back: 'rgba(2,6,23,0.72)',
  rim: 'rgba(51,65,85,0.7)',
  font: '700 10px "JetBrains Mono",monospace',
});
const R = GIZMO.len + GIZMO.pad;

/** Centre of the widget on a w × h canvas, px. @param {number} w @param {number} h */
export const gizmoCentre = (w, h) => [GIZMO.left + R, h - GIZMO.bottom - R];
/** The widget's box (centre and size, px), an obstacle for the labels. @param {number} w @param {number} h */
export function gizmoBox(w, h) {
  const [x, y] = gizmoCentre(w, h);
  return { x, y, w: 2 * R, h: 2 * R };
}

/** @typedef {{ axis: 'x' | 'y' | 'z', dx: number, dy: number, dz: number }} GizmoAxis */
/**
 * The world axes in camera space (dx right, dy down, dz toward the viewer), back to front.
 * @param {ArrayLike<number> | null} [rot]  row-major world → camera rotation; identity when absent
 * @returns {GizmoAxis[]}
 */
export function gizmoAxes(rot = null) {
  const W = rot ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  return /** @type {const} */ (['x', 'y', 'z'])
    .map((axis, i) => ({ axis, dx: W[i], dy: W[3 + i], dz: W[6 + i] }))
    .sort((a, b) => a.dz - b.dz);
}

/** @type {{ cx: number, cy: number, r: number, axes: GizmoAxis[] } | null} */
let last = null;
/** What the last frame drew (null: no gizmo, the 2D view). */
export const lastGizmo = () => last;
/** No gizmo this frame (the 2D view). */
export const clearGizmo = () => void (last = null);

/**
 * Draw the widget for the frame geometry `g` (its canvas size and view).
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ w: number, h: number, view: { xf?: { rot?: ArrayLike<number> } } }} g
 */
export function drawGizmo(ctx, g) {
  const [cx, cy] = gizmoCentre(g.w, g.h);
  const axes = gizmoAxes(g.view.xf?.rot ?? null);
  ctx.save();
  ctx.fillStyle = GIZMO.back;
  ctx.strokeStyle = GIZMO.rim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = GIZMO.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineCap = 'round';
  for (const a of axes) {
    const c = GIZMO.colours[a.axis];
    const inPlane = Math.hypot(a.dx, a.dy);
    ctx.globalAlpha = a.dz < -0.05 ? 0.6 : 1;
    ctx.strokeStyle = ctx.fillStyle = c;
    ctx.lineWidth = 1.6;
    if (inPlane < GIZMO.endOn) {
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      if (a.dz >= 0) {
        ctx.arc(cx, cy, 1.4, 0, Math.PI * 2); // ⊙ toward the viewer
        ctx.fill();
      } else {
        for (const s of [-1, 1]) {
          ctx.moveTo(cx - 3, cy - 3 * s); // ⊗ away
          ctx.lineTo(cx + 3, cy + 3 * s);
        }
        ctx.stroke();
      }
      ctx.fillText(a.axis, cx - 0.42 * R, cy - 0.42 * R);
      continue;
    }
    const [ux, uy] = [a.dx / inPlane, a.dy / inPlane];
    const [tx, ty] = [cx + a.dx * GIZMO.len, cy + a.dy * GIZMO.len];
    ctx.beginPath();
    ctx.moveTo(cx + ux * 6, cy + uy * 6);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx + ux * 4, ty + uy * 4);
    ctx.lineTo(tx - uy * 3, ty + ux * 3);
    ctx.lineTo(tx + uy * 3, ty - ux * 3);
    ctx.fill();
    ctx.fillText(a.axis, tx + ux * 8, ty + uy * 8);
  }
  ctx.restore();
  last = { cx, cy, r: R, axes };
}
