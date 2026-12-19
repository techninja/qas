/**
 * The Track_Renderer (subatomic-expansion task 3.28; Req 34.3–34.11, 18.3;
 * design Component 19): the page's Track_Buffer (`trackBuffer.js`), filled
 * from every Track_Delivery, drawn on the Canvas_Renderer's #simCanvas above
 * the atoms and the orbital clouds (WebGPU or Canvas, which draw on their own
 * canvas behind it) and under the particle sprites. Nothing here calls the
 * kernel.
 *
 * - Fade clock (OD16): seconds of wall-clock time that hold while the
 *   simulation is paused (`trackClock`), so a paused frame keeps its tracks,
 *   frozen, until the run resumes.
 * - The strokes are rendererTracksPass.js (1 px cores laid side by side for
 *   the thick kinds, a glow under them while few segments show), drawn over
 *   with `source-over`: additive `lighter` cost the Reference_Device's
 *   software canvas 15–20 fps at a full ring. The Photon_Rays (task 3.29) are
 *   rendererTracksRays.js, over the tracks, with their key
 *   (rendererTracksRayLegend.js); the annihilation flash rendererTracksFlash.js;
 *   the projection rendererTracksView.js.
 * - Cloud_Chamber_View (Req 34.9, `chamberView`): `drawChamber` fills a
 *   near-black chamber and draws only the box outline and the tracks, with
 *   their energy legend (rendererTracksLegend.js); no Photon_Ray.
 * - No work while off (Req 34.10): while the Subatomic_Layer is off, or the
 *   newest segment, flash or ray is t_max old (and the ray key's hold is
 *   over) and no track is picked, `drawTracks` returns before any loop or
 *   allocation; with the ray toggle off no ray is kept or drawn.
 * - A picked track (task 13.22, Req 47.4) is highlighted after the tracks
 *   at full opacity, past its fade (rendererTracksPick.js).
 * - Lamp rays (task 15.13, Req 56.3): each delivery's photolysis hits go to
 *   their own ring (photolysisRays.js), placed from the newest mirrored
 *   atoms, and draw first (rendererTracksLamp.js) from the Light_Source to
 *   each split molecule, with the layer on or off, under the ray toggle and
 *   with the ray key, never in the chamber. Off, with no lamp ray kept
 *   since the key's hold, `drawTracks` returns at its first test.
 * @module sim/rendererTracks
 */
import SimState from '#store/SimState.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { drawBoxBoundary } from '#sim/rendererFrame.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { clearTracks, createTrackBuffer, ingestDelivery, tracksVisible } from '#sim/trackBuffer.js';
import { trackFrame } from '#sim/rendererTracksView.js';
import { bucketTracks, strokeTracks } from '#sim/rendererTracksPass.js';
import { drawFlashes } from '#sim/rendererTracksFlash.js';
import { drawTrackLegend } from '#sim/rendererTracksLegend.js';
import { drawRays, newestRay, raysOn, squiggleOn } from '#sim/rendererTracksRays.js';
import { LEGEND_HOLD_S, drawRayLegend } from '#sim/rendererTracksRayLegend.js';
import { drawHeldTrack, heldTrack } from '#sim/rendererTracksPick.js';
import { drawLamp, ingestLamp, lampLive } from '#sim/rendererTracksLamp.js';

/** The Cloud_Chamber_View's background: near black, a touch of blue. */
export const CHAMBER_BG = '#030509';

const page = createTrackBuffer();
/** The page's Track_Buffer (live checks, the perf harness, tests). */
export const pageTracks = () => page;

const clock = { acc: 0, since: NaN, paused: false };
/**
 * The fade clock, s: wall-clock time `ms` accumulated only while the previous
 * reading was not paused, so it holds while the simulation is paused (OD16).
 * @param {number} [ms] @param {boolean} [paused]
 */
export function trackClock(ms = performance.now(), paused = Boolean(SimState.paused)) {
  if (!Number.isNaN(clock.since) && !clock.paused) clock.acc += (ms - clock.since) / 1000;
  [clock.since, clock.paused] = [ms, paused];
  return clock.acc;
}

/**
 * Add one Track_Delivery to the page's buffers, born now on the fade clock;
 * its photolysis hits (with the ray toggle on) to the lamp rays.
 * @param {any} d @param {number} [ms]
 */
export function ingestTracks(d, ms) {
  const [now, rays] = [trackClock(ms), raysOn()];
  if (rays) ingestLamp(d, now);
  return ingestDelivery(page, d, now, rays);
}

/** The Cloud_Chamber_View is in effect: the toggle on and the layer on (Req 34.9). */
export const chamberView = () =>
  Boolean(/** @type {any} */ (SimState.view)?.cloudChamber) && subatomicOn();

/** What the last pass drew and how long it took, ms (perf harness, tests). */
const stats = { ms: 0, segments: 0, buckets: 0, strokes: 0, flashes: 0, rays: 0, rayPaths: 0, rayStrokes: 0, legend: false, picked: 0, at: 0 }; // prettier-ignore
export const trackPassStats = () => ({ ...stats });

/**
 * Draw the page's Ionisation_Tracks, Photon_Rays and annihilation flashes
 * through the drawn view `g.view` on a canvas `g.w` × `g.h`.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ view: any, w: number, h: number }} g  the renderer's frame geometry
 * @param {boolean} [chamber]  the Cloud_Chamber_View: no Photon_Rays
 * @param {number} [ms]  the wall clock (tests)
 */
export function drawTracks(ctx, g, chamber = false, ms = undefined) {
  const [layer, lit] = [subatomicOn(), !chamber && lampLive() && raysOn()];
  if (!layer && !lit) return;
  const now = trackClock(ms);
  const lampKey = lit && drawLamp(ctx, g, now, squiggleOn()); // the Photolysis_Record's, layer on or off
  if (!layer) return void (lampKey && drawRayLegend(ctx, g.w, g.h, squiggleOn()));
  // A load, reset or clear mirrored before its first delivery: drop the old scene's tracks.
  if (bridge.lastEpoch > page.epoch) {
    clearTracks(page);
    page.epoch = bridge.lastEpoch;
  }
  const rays = !chamber && raysOn();
  const legend = rays && (lampKey || now - newestRay(page) < LEGEND_HOLD_S);
  const visible = tracksVisible(page, now);
  const held = heldTrack(page.epoch); // a picked track, held past its fade (task 13.22)
  if (!visible && !legend && !held) return;
  const t0 = performance.now();
  let [segments, buckets, strokes, flashes, r, picked] = [0, 0, 0, 0, [0, 0, 0], 0];
  if (visible || held) {
    const f = trackFrame(g.view, g.w, g.h);
    ctx.save();
    [ctx.lineCap, ctx.lineJoin] = ['round', 'round'];
    segments = visible && page.count ? bucketTracks(page, f, now) : 0;
    [buckets, strokes] = segments ? strokeTracks(ctx, segments) : [0, 0];
    picked = drawHeldTrack(ctx, f, held);
    if (visible && rays) r = drawRays(ctx, page, f, now, squiggleOn());
    if (visible) flashes = drawFlashes(ctx, page, f, now);
    ctx.restore();
  }
  if (legend) drawRayLegend(ctx, g.w, g.h, squiggleOn());
  const [took, [nRays, rayPaths, rayStrokes]] = [performance.now() - t0, r];
  Object.assign(stats, { ms: took, segments, buckets, strokes, flashes, rays: nRays, rayPaths, rayStrokes, legend, picked, at: t0 }); // prettier-ignore
}

/**
 * The Cloud_Chamber_View's scene: the chamber, the box outline and the tracks.
 * @param {CanvasRenderingContext2D} ctx @param {{ view: any, w: number, h: number }} g
 */
export function drawChamber(ctx, g) {
  ctx.fillStyle = CHAMBER_BG;
  ctx.fillRect(0, 0, g.w, g.h);
  drawBoxBoundary(ctx, g.view, 'back');
  drawBoxBoundary(ctx, g.view, 'front');
  drawTracks(ctx, g, true);
  drawTrackLegend(ctx, g.w, g.h); // the stated energy scale and the Range_Scale (Req 34.7)
}
