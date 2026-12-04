/**
 * Fills of the Canvas fallback's lobe pass (split from splatCanvasLobes.js;
 * canvas-first-ui tasks 23.1 and 23.3, design §24): a part's polygon (the
 * outline builder's `pts`, splatCanvasLobeShape.js) filled under a cached
 * unit radial gradient in its colour, scaled about the polygon's centroid
 * into the half-resolution cloud buffer: the lit surface (splatLobeShade.js
 * on a unit sphere, `lobeStops`, its highlight toward the key light in
 * screen space) or the halo (flat `glow`, fading out over its outer 40 %).
 * @module sim/splat/splatCanvasLobePaint
 */
import { CONTOUR_RAYS } from '#sim/splat/splatLobeContour.js';
import { LOBE_STYLE as S } from '#sim/splat/splatLobeStyle.js';
import { LOBE_LIGHT, shadeColour } from '#sim/splat/splatLobeShade.js';
import { HL, SPAN, css, lobeStops } from '#sim/splat/splatCanvasLobeShape.js';

const CACHE_MAX = 256;

/**
 * @param {number} res  resolution of the cloud buffer, a fraction of the canvas
 * @param {Float32Array} pts  the outline builder's polygon (px)
 * @param {(g: any, ox: number, oy: number, sc: number) => void} trace  its path tracer
 */
export function createLobePaint(res, pts, trace) {
  /** @type {Map<string, CanvasGradient>} */
  const cache = new Map();
  /** Cached unit gradient in colour `c` (0–1, quantised). @param {any} g @param {number[]} c @param {boolean} halo */
  const gradient = (g, c, halo) => {
    const k = `${halo ? 'h' : 's'}${c.join(',')}`;
    let gr = cache.get(k);
    if (gr) return gr;
    if (cache.size >= CACHE_MAX) cache.clear();
    const hc = css(shadeColour(c, LOBE_LIGHT.haloShade, 0), S.glow);
    const [x, y, r] = halo ? [0, 0, 1] : [HL[0], HL[1], SPAN];
    gr = /** @type {CanvasGradient} */ (g.createRadialGradient(x, y, 0, x, y, r));
    /** @type {[number, string][]} */
    const stops = halo ? [[0, hc], [0.6, hc], [1, css(c, 0)]] : lobeStops(c); // prettier-ignore
    for (const [s, col] of stops) gr.addColorStop(s, col);
    cache.set(k, gr);
    return gr;
  };
  return {
    /**
     * Fill `pts` on `g` under the unit gradient of colour `c`, scaled about its centroid.
     * @param {any} g @param {number[]} c @param {boolean} halo
     */
    fillUnit(g, c, halo) {
      let cx = 0,
        cy = 0,
        R = 0;
      for (let k = 0; k < 2 * CONTOUR_RAYS; k += 2) [cx, cy] = [cx + pts[k], cy + pts[k + 1]];
      [cx, cy] = [cx / CONTOUR_RAYS, cy / CONTOUR_RAYS];
      for (let k = 0; k < 2 * CONTOUR_RAYS; k += 2)
        R = Math.max(R, Math.hypot(pts[k] - cx, pts[k + 1] - cy));
      if (!(R > 0)) return;
      g.setTransform(R * res, 0, 0, R * res, cx * res, cy * res);
      g.fillStyle = gradient(g, c, halo);
      trace(g, cx, cy, 1 / R);
      g.fill();
    },
    clear: () => cache.clear(),
  };
}
