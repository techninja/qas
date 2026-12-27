/**
 * Orbitals_Mode lobe pass of the Canvas fallback (canvas-first-ui task 21.5,
 * design §23; silhouettes from the full fit since task 23.1, Req 31.5; the
 * phase-tie rule and the − phase's double rim since task 23.3, Req 31.13;
 * design §24; records: splatLobes.js; look: splatLobeStyle.js,
 * splatLobeShade.js; geometry: splatCanvasLobeShape.js; the gradient
 * fills: splatCanvasLobePaint.js).
 *
 * The 2D canvas cannot sum a lobe's Gaussians per pixel, so each part draws
 * its precomputed silhouette: the iso contour of the lobe's own fitted
 * mixture (splatLobeContour.js) turned to the lobe's screen angle and
 * scaled to its size; a part with no shape (a d orbital) its moment ellipse.
 * It draws the WebGPU tone pass's rule (splatLobeTone.js) by its order:
 * - `fills`, into the half-resolution cloud buffer, × each part's keep, in
 *   its colour × its atom's display value (record 32, task 23.2), with
 *   `lighten` (the caller sets it): first the halos (the polygon at
 *   `glowIso`, flat `glow`) and the bodies of − parts that do not own
 *   theirs (keep < `ownKeep`); then every + body's iso polygon is cut out
 *   (`destination-out`), so a − halo under a + body leaves no tint, and the
 *   + bodies are drawn (a radial gradient of the surface shade, a key-lit
 *   sphere lit from the same side for every lobe, opacity `core` to `fill`,
 *   cached per colour); the owning − bodies go into a buffer of their own;
 * - `compose`, on the canvas at full resolution after the buffer: the +
 *   rims (each part's iso polygon stroked `rimPx` either side), then the
 *   owning − bodies' polygons cut out of everything under them, their
 *   buffer drawn in, and their rims: the iso polygon and the polygon
 *   `rimGap` px inside it (splatLobeStyle.js `rimGapPx`), the double line.
 * So inside an owning − body only the − phase draws, and a pixel draws one
 * phase's colour, as on WebGPU; only two halos of opposite phase (≤ `glow`
 * opacity) combine by `lighten`'s per-channel max. An out-of-focus part draws
 * its sharp silhouette × its keep, its rim faded by its blur.
 * @module sim/splat/splatCanvasLobes
 */
import { LOBE_FLOATS } from '#sim/splat/splatLobes.js';
import { LOBE_STYLE as S, lighten, lobeFill, ownsBody, rimGapPx } from '#sim/splat/splatLobeStyle.js'; // prettier-ignore
import { createOutline, css } from '#sim/splat/splatCanvasLobeShape.js';
import { createLobePaint } from '#sim/splat/splatCanvasLobePaint.js';
import { surface } from '#sim/splat/splatSurface.js';

/** Opacity below which nothing is drawn: half an 8-bit level. */
const FADE = 0.5 / 255;
const clamp01 = (/** @type {number} */ v) => Math.min(1, Math.max(0, v));

/** @param {number} res  resolution of the cloud buffer, a fraction of the canvas */
export function createCanvasLobes(res) {
  const { pts, outline, trace, inset } = createOutline();
  const { fillUnit, clear } = createLobePaint(res, pts, trace);
  /** @type {any} the owning − phase's bodies, composited over everything under them */
  let minus = null;
  let owned = 0;
  /** A drawn part's body at the iso level: 1 owning −, 0 another −, −1 +; null when not drawn. @param {Float32Array} d @param {number} b */
  const body = (d, b) => {
    if (!(d[b + 6] > S.iso) || d[b + 7] * lobeFill(d[b + 6], 1, d[b + 12]) < FADE) return null;
    return d[b + 11] > 0 ? -1 : ownsBody(d[b + 11], d[b + 7]) ? 1 : 0;
  };
  /** The part's fill colour, × its atom's value, quantised. @param {Float32Array} d @param {number} b */
  const colour = (d, b) =>
    [8, 9, 10].map((o) => (Math.round(clamp01(d[b + 32] * d[b + o]) * 15) * 17) / 255);
  /** Stroke the iso polygon of the parts of phase `sign` (−: and the inner line). @param {CanvasRenderingContext2D} ctx @param {Float32Array} d @param {number} count @param {number} sign */
  const rims = (ctx, d, count, sign) => {
    for (let i = 0; i < count; i++) {
      const b = i * LOBE_FLOATS;
      const a = d[b + 7] * (1 - d[b + 12]) * S.rim;
      if (Math.sign(d[b + 11]) !== sign || a < FADE || !(d[b + 6] > S.iso)) continue;
      if (!outline(d, b, S.iso)) continue;
      ctx.globalAlpha = clamp01(a);
      ctx.strokeStyle = css(lighten([d[b + 8], d[b + 9], d[b + 10]], S.rimLight));
      for (let k = sign < 0 ? 2 : 1; k > 0; k--) {
        trace(ctx, 0, 0, 1);
        ctx.stroke();
        if (k > 1) inset(rimGapPx(d[b + 18]));
      }
    }
  };
  return {
    /**
     * Draw the parts' fills into the cloud buffer `g` (its composite operation set by the caller).
     * @param {any} g @param {Float32Array} d @param {number} count
     */
    fills(g, d, count) {
      const { width: w, height: h } = g.canvas;
      if (!minus || minus.canvas.width !== w || minus.canvas.height !== h)
        minus = /** @type {any} */ (surface(w, h)).getContext('2d');
      minus.setTransform(1, 0, 0, 1, 0, 0);
      minus.clearRect(0, 0, w, h);
      minus.globalCompositeOperation = 'lighten';
      owned = 0;
      for (let i = 0; i < count; i++) {
        const b = i * LOBE_FLOATS;
        if (d[b + 7] * lobeFill(d[b + 6], 1, d[b + 12]) < FADE) continue;
        g.globalAlpha = clamp01(d[b + 7]);
        const c = colour(d, b);
        if (d[b + 6] > S.glowIso && outline(d, b, S.glowIso)) fillUnit(g, c, true);
        if (body(d, b) === 0 && outline(d, b, S.iso)) fillUnit(g, c, false);
      }
      const op = g.globalCompositeOperation;
      [g.globalAlpha, g.globalCompositeOperation, g.fillStyle] = [1, 'destination-out', '#000'];
      for (let i = 0; i < count; i++) {
        if (body(d, i * LOBE_FLOATS) !== -1 || !outline(d, i * LOBE_FLOATS, S.iso)) continue;
        g.setTransform(res, 0, 0, res, 0, 0);
        trace(g, 0, 0, 1);
        g.fill();
      }
      g.globalCompositeOperation = op;
      for (let i = 0; i < count; i++) {
        const b = i * LOBE_FLOATS,
          k = body(d, b);
        if ((k !== -1 && k !== 1) || !outline(d, b, S.iso)) continue;
        const into = k === 1 ? minus : g;
        into.globalAlpha = clamp01(d[b + 7]);
        fillUnit(into, colour(d, b), false);
        owned += k === 1 ? 1 : 0;
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      [g.globalAlpha, g.globalCompositeOperation] = [1, 'source-over'];
    },
    /**
     * After the cloud buffer is drawn onto the canvas `ctx`: the + rims, the owning − bodies over
     * what is under them, and the − rims, at full resolution.
     * @param {CanvasRenderingContext2D} ctx @param {Float32Array} d @param {number} count
     */
    compose(ctx, d, count) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.lineWidth = 2 * S.rimPx;
      ctx.lineJoin = 'round';
      rims(ctx, d, count, 1);
      if (owned) {
        [ctx.globalAlpha, ctx.globalCompositeOperation, ctx.fillStyle] = [1, 'destination-out', '#000']; // prettier-ignore
        for (let i = 0; i < count; i++) {
          if (body(d, i * LOBE_FLOATS) !== 1 || !outline(d, i * LOBE_FLOATS, S.iso)) continue;
          trace(ctx, 0, 0, 1);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(minus.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
      }
      rims(ctx, d, count, -1);
      ctx.restore();
    },
    clear,
  };
}
