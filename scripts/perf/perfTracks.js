/**
 * The Track_Renderer's Target_Test in the perf harness (subatomic-expansion
 * task 3.28, Req 34.11; design Component 19 "Drawing cost"), measured in the
 * served sandbox page with Playwright like the other budgets (`simFps.js`).
 *
 * - Full ring: on the ~200-atom light scene (knallgas_3d) with the
 *   Subatomic_Layer turned on for the test (knallgas has no radioactive atom,
 *   so nothing decays), the page's Track_Buffer is filled with a synthetic
 *   full ring: 16 384 segments as 512 wiggly tracks of 32 segments, the four
 *   charged kinds in turn, energies log-uniform over the colour scale and
 *   falling along each track, births spread over the last 1.6 s and refilled
 *   every 0.4 s so the ring stays full and visible. The track pass must take
 *   ≤ 2 ms a frame (p95 of `trackPassStats().ms`), and the scene must still
 *   render ≥ 57 fps (60 with the harness's 5 % tolerance).
 * - Real tracks: tritium_decay with a running β⁻ source (⁹⁰Sr-like, 4 per s),
 *   the same two budgets with the tracks the kernel makes.
 * - Photon_Rays (task 3.29): the rows of perfRays.js, after these.
 * The layer, the ring and the source are restored after. The sampler and the
 * rows are perfTrackSample.js.
 * @module scripts/perf/perfTracks
 */
import * as B from './perfBudgets.js';
import { loadScene, measureWindow } from './perfProbe.js';
import { passRows, startSampler, stopSampler } from './perfTrackSample.js';
import { rayRows } from './perfRays.js';

export { TRACK_PASS_MS } from './perfTrackSample.js';

/** Fill the page's Track_Buffer with the synthetic full ring, refilled every 0.4 s. */
const fullRing = (page) =>
  page.evaluate(async () => {
    const T = await import('/sim/rendererTracks.js');
    const { pushSegment } = await import('/sim/trackBuffer.js');
    const { braggDim, TRACK_KINDS } = await import('/sim/trackStyle.js');
    const S = (await import('/store/SimState.js')).default;
    const fill = () => {
      const b = T.pageTracks();
      const now = T.trackClock();
      const [W, H, D] = [S.domainW, S.domainH, S.domainDepth || 0];
      let seed = 12345;
      const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
      for (let t = 0; t < 512; t++) {
        const kind = TRACK_KINDS[t % 4];
        const z = (rnd() - 0.5) * D;
        let [x, y] = [rnd() * W, rnd() * H];
        let [e, a] = [10 ** (4 * rnd()), 2 * Math.PI * rnd()];
        const e0 = e;
        for (let s = 0; s < 32; s++) {
          a += (rnd() - 0.5) * (kind === 3 ? 0.05 : 0.6);
          const [nx, ny] = [x + 30 * Math.cos(a), y + 30 * Math.sin(a)];
          const birth = now - (1.6 * ((t * 32 + s) % 16384)) / 16384;
          pushSegment(b, x, y, z, nx, ny, z, e, birth, kind, braggDim(kind, e, e0));
          [x, y, e] = [nx, ny, e * 0.93];
        }
      }
    };
    fill();
    /** @type {any} */ (window).__trk.timers.push(setInterval(fill, 400));
  });

/**
 * Measure both scenes for `seconds` each, then the Photon_Ray runs; returns
 * the budget rows and the raw samples.
 * @param {import('playwright').Page} page @param {{ seconds: number, light: string }} o
 */
export async function trackRows(page, { seconds, light }) {
  const atoms = await loadScene(page, light);
  const layer = (on) =>
    page.evaluate(async (on) => (await import('/sim/wasmBridgeComp.js')).wasmSetSubatomic(on), on);
  await layer(true);
  await startSampler(page);
  await fullRing(page);
  const full = { win: B.summarize(await measureWindow(page, { seconds })), pass: await stopSampler(page) }; // prettier-ignore
  await layer(false);
  const n = await loadScene(page, 'tritium_decay');
  await page.evaluate(async () => {
    const S = (await import('/store/SimState.js')).default;
    const src = await import('/pages/sandbox/sandboxFieldRadiationSource.js');
    src.chooseSourceKind('beta-');
    src.placeSource({ x: S.domainW / 2, y: S.domainH / 2, z: 0 }, null, S.simFrame);
  });
  await startSampler(page);
  const beta = { win: B.summarize(await measureWindow(page, { seconds })), pass: await stopSampler(page) }; // prettier-ignore
  await page.evaluate(async () => (await import('/pages/sandbox/sandboxFieldRadiationSource.js')).clearSources()); // prettier-ignore
  const rays = await rayRows(page, { seconds, light });
  return {
    rows: [...passRows('tracks', 'full-ring', light, atoms, full.pass, full.win), ...passRows('tracks', 'beta-source', 'tritium_decay', n, beta.pass, beta.win), ...rays.rows], // prettier-ignore
    raw: { full, beta, rays: rays.raw },
  };
}
