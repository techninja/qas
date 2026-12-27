/**
 * The Photon_Rays from the Light_Source (subatomic-expansion task 15.13;
 * Req 56.3, 56.4; design Component 29): one ray from the lamp's window to
 * each molecule a photolysis or a photon-mode Spark split, with a bar
 * across the pair, from the page's ring (photolysisRays.js). rendererTracks.js
 * calls it in the normal view only, with the Subatomic_Layer on or off.
 *
 * - Look: the kernel rays' (rendererTracksRays.js, rayStyle.js): the
 *   Particle_Palette colour of the photon's bin at the ray's level, the
 *   level's opacity, the band's line (visible solid, IR and UV dashed, X and
 *   γ double), the squiggle option and its point budget, a dark casing under
 *   a straight line. Wider than a kernel ray (`LAMP_LINE`: 2 px over 4.5 px),
 *   since a few rays mark one moment rather than a stream of photons.
 * - Buckets: (colour bin, level), one Path2D each; a delivery's pairs share
 *   one energy and birth, so a firing draws as one bucket. No accumulation:
 *   no two rays share both ends.
 * - Fade: `lampWeight` (τ 0.3 s, gone at 1.2 s of the tracks' fade clock).
 * - The page's ring (`ingestLamp`, `drawLamp`): every delivery's hits while
 *   the ray toggle is on; `lampLive` holds from a hit to the end of the ray
 *   key's 3 s hold, so the key does not blink off with the rays.
 * Nothing is drawn or allocated past the newest ray's t_max.
 * @module sim/rendererTracksLamp
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { bandOfBin, photonBin } from '#sim/particlePalette.js';
import { LEVELS, LOOKS, rayColour, rayLevel, rayPath } from '#sim/rayStyle.js';
import { squigglePeriod, squigglePoints } from '#sim/rayStyle.js';
import { SQUIGGLE_POINTS } from '#sim/rendererTracksRays.js';
import { LEGEND_HOLD_S } from '#sim/rendererTracksRayLegend.js';
import { LAMP, LAMP_CAPACITY, LAMP_MAX_S, LAMP_STRIDE } from '#sim/photolysisRays.js';
import { clearLampRays, createLampRays, ingestPhotolysis } from '#sim/photolysisRays.js';
import { lampRayPoints, lampWeight, resolveLampRays } from '#sim/photolysisRays.js';

/** The ray and bar line and the dark casing under it (px, the casing's opacity factor). */
export const LAMP_LINE = Object.freeze({ width: 2, casing: 4.5, casingAlpha: 0.55 });
const CASING = 'rgb(2 6 23)';
const [DASH, SOLID] = [[6, 4], []];
/** px off the canvas a ray may lie and still be drawn. */
const MARGIN = 24;

/** What the last pass drew: rays, strokes, pairs still unplaced. */
const stats = { rays: 0, strokes: 0, unplaced: 0, at: 0 };
export const lampPassStats = () => ({ ...stats });

const pts = new Float32Array(8);
/** True when the ray `pts[0 … 3]` lies wholly off a `w` × `h` canvas. */
const offCanvas = (/** @type {number} */ w, /** @type {number} */ h) =>
  Math.max(pts[0], pts[2]) < -MARGIN ||
  Math.min(pts[0], pts[2]) > w + MARGIN ||
  Math.max(pts[1], pts[3]) < -MARGIN ||
  Math.min(pts[1], pts[3]) > h + MARGIN;

/** Add the live pairs of `b` to their buckets; returns [paths by bucket, rays]. */
function bucket(/** @type {any} */ b, g, now, squiggle) {
  /** @type {Map<number, Path2D>} */
  const paths = new Map();
  const D = b.data;
  let [rays, left] = [0, squiggle ? SQUIGGLE_POINTS : 0];
  for (let k = 0; k < Math.min(b.n, LAMP_CAPACITY); k++) {
    const p = k * LAMP_STRIDE;
    const age = now - D[p + LAMP.BIRTH];
    if (age >= LAMP_MAX_S || !lampRayPoints(b, k, g.view, pts, 0) || offCanvas(g.w, g.h)) continue;
    const eV = D[p + LAMP.EV];
    const bin = photonBin(eV);
    const key = bin * LEVELS + rayLevel(lampWeight(age));
    const path = paths.get(key) ?? paths.set(key, new Path2D()).get(key);
    const { style } = bandOfBin(bin);
    const per = left > 0 ? squigglePeriod(eV) : 0;
    const len = Math.hypot(pts[2] - pts[0], pts[3] - pts[1]);
    left -= rayPath(path, pts, 0, style, per > 0 && squigglePoints(len, per) <= left ? per : 0);
    rayPath(path, pts, 4, style, 0); // the bar across the pair, straight
    rays++;
  }
  return /** @type {[Map<number, Path2D>, number]} */ ([paths, rays]);
}

/**
 * Draw the live lamp rays of `b` through the frame `g` (`view`, `w`, `h`,
 * `worldById`) at fade-clock `now`, as squiggles when `squiggle`. Pairs
 * not yet placed are placed first from the drawn Snapshot's atoms.
 * @param {CanvasRenderingContext2D} ctx @param {import('#sim/photolysisRays.js').LampRays} b
 * @param {{ view: any, w: number, h: number, worldById?: Map<number, any> }} g
 * @param {number} now @param {boolean} squiggle
 * @returns {[number, number]} the rays and the strokes drawn
 */
export function drawLampRays(ctx, b, g, now, squiggle) {
  Object.assign(stats, { rays: 0, strokes: 0, unplaced: b.pending, at: now });
  if (!b.data || !(now - b.newest < LAMP_MAX_S)) return [0, 0];
  if (b.pending && g.worldById) resolveLampRays(b, g.worldById, g.view.box, now);
  const [paths, rays] = bucket(b, g, now, squiggle);
  let strokes = 0;
  ctx.save();
  [ctx.lineCap, ctx.lineJoin] = ['butt', 'round'];
  for (const [key, path] of paths) {
    const [bin, lvl] = [Math.floor(key / LEVELS), key % LEVELS];
    ctx.setLineDash(bandOfBin(bin).style === 'dash' ? DASH : SOLID);
    const looks = squiggle ? [false] : [true, false];
    for (const dark of looks) {
      ctx.globalAlpha = LOOKS[lvl].alpha * (dark ? LAMP_LINE.casingAlpha : 1);
      ctx.lineWidth = dark ? LAMP_LINE.casing : LAMP_LINE.width;
      ctx.strokeStyle = dark ? CASING : rayColour(bin, lvl);
      ctx.stroke(path);
      strokes++;
    }
  }
  ctx.restore();
  Object.assign(stats, { rays, strokes, unplaced: b.pending });
  return [rays, strokes];
}

const lamp = createLampRays();
/** The page's lamp rays (live checks, tests). */
export const pageLampRays = () => lamp;
/** True from a kept hit until a draw past the ray key's hold lets it go. */
export const lampLive = () => lamp.live;
/**
 * Keep the photolysis hits of a Track_Delivery `d` at fade-clock `now`,
 * placed from the newest mirrored Snapshot's atoms in the loaded box.
 * @param {any} d @param {number} now
 */
export function ingestLamp(d, now) {
  if (!(d.nPhotolysis > 0)) return 0;
  const box = [SimState.domainW || 2000, SimState.domainH || 1200, SimState.domainDepth || 0];
  return ingestPhotolysis(lamp, d, now, SimState.atoms, box);
}
/**
 * Draw the page's lamp rays at `now`; true while the ray key's hold after
 * the newest lasts. A load or reset mirrored since drops them.
 * @param {CanvasRenderingContext2D} ctx @param {any} g @param {number} now @param {boolean} squiggle
 */
export function drawLamp(ctx, g, now, squiggle) {
  if (bridge.lastEpoch > lamp.epoch) clearLampRays(lamp);
  drawLampRays(ctx, lamp, g, now, squiggle);
  return (lamp.live = now - lamp.newest < LEGEND_HOLD_S);
}
