/**
 * The Photon_Ray rows of the perf harness (subatomic-expansion task 3.29,
 * Req 35.2–35.4 under the Req 34.11 budget; design Component 19), run by
 * perfTracks.js after the track rows, with its sampler (perfTrackSample.js).
 *
 * - Full ray ring: knallgas_3d with the Subatomic_Layer turned on for the
 *   test, the page's ray ring kept full: 256 synthetic rays every 50 ms, so
 *   its 2048 (RAY_CAPACITY) span the 0.4 s a ray lives. Energies are
 *   log-uniform from 0.5 eV to 10 MeV (every band), lengths 300–1500 pm in
 *   random directions, and a fifth of them come in beams of 8 coincident
 *   rays (the accumulation's case). The pass (tracks, rays, flashes, the key)
 *   ≤ 2 ms p95 and the scene ≥ 57 fps.
 * - Sources at max rate: tritium_decay at max sim speed, so each source
 *   emits its BURST_MAX (4) per Snapshot: three γ sources (¹³⁷Cs-like, one
 *   isotropic and two beams) and a β⁺ source whose positrons annihilate
 *   into 511 keV pairs. The same two budgets.
 * The layer, the rays and the sources are restored after.
 * @module scripts/perf/perfRays
 */
import * as B from './perfBudgets.js';
import { loadScene, measureWindow } from './perfProbe.js';
import { passRows, startSampler, stopSampler } from './perfTrackSample.js';

/** Keep the page's ray ring full of synthetic rays (see above). */
const fullRays = (page) =>
  page.evaluate(async () => {
    const T = await import('/sim/rendererTracks.js');
    const S = (await import('/store/SimState.js')).default;
    let seed = 777;
    const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
    const R = new Float64Array(256 * 8);
    const fill = () => {
      const [W, H, D] = [S.domainW, S.domainH, S.domainDepth || 0];
      for (let i = 0; i < 256;) {
        const beam = rnd() < 0.2 ? 8 : 1;
        const e = 0.5 * 2e7 ** rnd();
        const [x, y, z, a, len] = [rnd() * W, rnd() * H, (rnd() - 0.5) * D, 2 * Math.PI * rnd(), 300 + 1200 * rnd()]; // prettier-ignore
        for (let k = 0; k < beam && i < 256; k++, i++)
          R.set([x, y, z, x + len * Math.cos(a), y + len * Math.sin(a), z, e, 1], 8 * i);
      }
      T.ingestTracks({ trackVerts: null, nTrackVerts: 0, photonRays: R, nPhotonRays: 256 });
    };
    fill();
    /** @type {any} */ (window).__trk.timers.push(setInterval(fill, 50));
  });

/** Place the max-rate sources in the loaded scene, or (`off`) remove them. */
const sources = (page, off = false) =>
  page.evaluate(async (off) => {
    const S = (await import('/store/SimState.js')).default;
    const src = await import('/pages/sandbox/sandboxFieldRadiationSource.js');
    if (off) return src.clearSources();
    const at = (fx, fy) => ({ x: S.domainW * fx, y: S.domainH * fy, z: 0 });
    src.chooseSourceKind('gamma');
    src.placeSource(at(0.5, 0.5), null, S.simFrame);
    src.placeSource(at(0.1, 0.3), [1, 0, 0], S.simFrame);
    src.placeSource(at(0.2, 0.8), [0.8, -0.6, 0], S.simFrame);
    src.chooseSourceKind('beta+');
    src.placeSource(at(0.7, 0.3), null, S.simFrame);
  }, off);

/**
 * Measure both runs for `seconds` each; returns the budget rows and the raw samples.
 * @param {import('playwright').Page} page @param {{ seconds: number, light: string }} o
 */
export async function rayRows(page, { seconds, light }) {
  process.stderr.write(`[perf] rays: a full ray ring on ${light}; γ and β⁺ sources at max rate\n`); // prettier-ignore
  const atoms = await loadScene(page, light);
  const layer = (on) =>
    page.evaluate(async (on) => (await import('/sim/wasmBridgeComp.js')).wasmSetSubatomic(on), on);
  await layer(true);
  await startSampler(page);
  await fullRays(page);
  const full = { win: B.summarize(await measureWindow(page, { seconds })), pass: await stopSampler(page) }; // prettier-ignore
  await layer(false);
  const n = await loadScene(page, 'tritium_decay');
  await sources(page);
  await startSampler(page);
  const win = B.summarize(await measureWindow(page, { seconds, speed: 'max' }));
  const max = { win, pass: await stopSampler(page) };
  await sources(page, true);
  return {
    rows: [...passRows('rays', 'full-ring', light, atoms, full.pass, full.win), ...passRows('rays', 'sources-max', 'tritium_decay', n, max.pass, max.win)], // prettier-ignore
    raw: { full, max },
  };
}
