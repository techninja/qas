/**
 * The in-page sampler of the track pass for the Track_Renderer and
 * Photon_Ray rows of the perf harness (perfTracks.js, perfRays.js; split
 * from perfTracks.js at subatomic-expansion task 3.29), and the two budget
 * rows of one measured run: the pass p95 against `TRACK_PASS_MS` (Req
 * 34.11) and the render rate against 60 fps with the harness's 5 %
 * tolerance (57).
 * @module scripts/perf/perfTrackSample
 */
import * as B from './perfBudgets.js';
import { percentile } from './perfStats.js';

/** The track-pass budget, ms a frame (Req 34.11). */
export const TRACK_PASS_MS = 2;

/**
 * Start sampling `trackPassStats()` once per drawn pass (its time, segments
 * and rays); a test's fill timers go in `window.__trk.timers`, stopped with it.
 * @param {import('playwright').Page} page
 */
export const startSampler = (page) =>
  page.evaluate(async () => {
    const T = await import('/sim/rendererTracks.js');
    const K = { ms: [], segs: [], rays: [], last: 0, run: true, timers: [] };
    /** @type {any} */ (window).__trk = K;
    const tick = () => {
      const s = T.trackPassStats(); // one sample per pass: `at` is its start
      if (s.at > 0 && s.at !== K.last) {
        K.last = s.at;
        K.ms.push(s.ms);
        K.segs.push(s.segments);
        K.rays.push(s.rays);
      }
      if (K.run) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

/** Stop the sampler and its fills; the per-pass times, segments and rays drawn. @param {import('playwright').Page} page */
export const stopSampler = (page) =>
  page.evaluate(() => {
    const K = /** @type {any} */ (window).__trk;
    K.run = false;
    K.timers.forEach(clearInterval);
    return { ms: K.ms, segs: K.segs, rays: K.rays };
  });

/**
 * The rows of one run `id` of `scene` (`atoms` atoms) under `prefix`
 * (`tracks` or `rays`): the pass p95 against 2 ms and the render fps against 60 (57).
 * @param {string} prefix @param {string} id @param {string} scene @param {number} atoms
 * @param {{ ms: number[], segs: number[], rays: number[] }} pass @param {any} win
 */
export function passRows(prefix, id, scene, atoms, pass, win) {
  const p95 = percentile(pass.ms, 95);
  const max = pass.ms.length ? Math.max(...pass.ms).toFixed(2) : '–';
  const drawn = prefix === 'rays' ? `${B.median(pass.rays)} rays` : `${B.median(pass.segs)} segments`; // prettier-ignore
  const note =
    `${pass.ms.length} frames drawn with tracks, median ${drawn}; ` +
    `pass median ${percentile(pass.ms, 50)?.toFixed(2)} ms, max ${max} ms`;
  const value = p95 === null ? null : Math.round(p95 * 100) / 100;
  const ok = value !== null && value <= TRACK_PASS_MS;
  const fps = B.checkFps({ scene: `${scene}+${prefix}`, atoms, ...win }, B.REFERENCE.fps.light, '34.11'); // prettier-ignore
  const label = `${prefix === 'rays' ? 'track pass with rays' : 'track pass'} p95, ${scene} (${id})`;
  return [
    { id: `${prefix}.${id}`, req: '34.11', label, unit: 'ms', op: '<=', target: TRACK_PASS_MS, value, pass: ok, note }, // prettier-ignore
    { ...fps, id: `${prefix}.fps.${id}` },
  ];
}
