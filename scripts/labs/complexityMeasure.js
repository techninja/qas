/**
 * Per-entry measurement helpers for the Complexity_Script.
 * @module scripts/labs/complexityMeasure
 */
import { percentile } from '../perf/perfStats.js';
import { measureWindow } from '../perf/perfProbe.js';

/** Wait for the busiest phase: post-ignition or post-first-composition-change. */
export async function waitBusiest(page, entry) {
  if (entry.subatomic) {
    await page.evaluate(async () => {
      const { bridge } = await import('/sim/wasmBridgeState.js');
      const t0 = performance.now();
      await new Promise((res) => {
        const check = () => {
          if (performance.now() - t0 > 10000) {
            res(undefined);
            return;
          }
          const snap = bridge.client.latest();
          if (snap?.atoms?.some?.((a) => a.z !== undefined)) {
            res(undefined);
            return;
          }
          setTimeout(check, 200);
        };
        check();
      });
    });
    return;
  }
  if (entry.autoTrigger) await page.waitForTimeout(1000);
}

/** Load a scene and return its atom count. */
export async function loadEntry(page, entry) {
  return page.evaluate(
    async ({ id, autoTrigger }) => {
      const { loadClassicExperiment } = await import('/sim/experiments.js');
      await loadClassicExperiment(id, { autoTrigger, frame: true });
      const S = (await import('/store/SimState.js')).default;
      return S.atoms.length;
    },
    { id: entry.id, autoTrigger: entry.autoTrigger },
  );
}

/** Read the current renderer path from the page. */
export async function rendererPath(page) {
  return page.evaluate(async () => {
    const mod = await import('/pages/sandbox/sandboxOrbitals.js').catch(() => null);
    return mod?.pageOrbitals?.()?.state?.()?.kind ?? 'canvas';
  });
}

/**
 * Measure render P95 ms and sim fps over `trials` windows of `seconds` each.
 * @returns {{ renderP95Ms: number, simFps: number }}
 */
export async function measureEntry(page, { seconds, trials }) {
  const renderP95s = [];
  const simFpss = [];
  for (let t = 0; t < trials; t++) {
    const rw = await measureWindow(page, { seconds, speed: 1 });
    const draw = rw.frames.map((f) => f.t - f.begin).filter((d) => d >= 0);
    renderP95s.push(percentile(draw, 95) ?? 0);
    const sw = await measureWindow(page, { seconds, speed: 'max' });
    simFpss.push(sw.steps / sw.seconds);
  }
  const renderP95Ms = Math.round((renderP95s.reduce((a, b) => a + b) / trials) * 10) / 10;
  const simFps = Math.round(simFpss.reduce((a, b) => a + b) / trials);
  return { renderP95Ms, simFps };
}

/** Build the null-filled paths record for a given renderer path and measurements. */
export function buildPaths(path, renderP95Ms) {
  const all = ['canvas', 'splat-canvas', 'webgpu'];
  return Object.fromEntries(all.map((p) => [p, p === path ? { renderP95Ms } : null]));
}
