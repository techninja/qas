/**
 * Subatomic_Layer setup for the browser perf harness. Loading and switching
 * stay outside the measured window; the returned atom count labels its row.
 * @module scripts/perf/perfSubatomic
 */
import * as B from './perfBudgets.js';
import { loadScene, measureWindow } from './perfProbe.js';

/** Render-fps row against the exact Subatomic_Layer acceptance floor. */
export function checkFpsFloor(m, floor, req) {
  return {
    id: `fps.${m.scene}.subatomic`,
    req,
    label: `render fps, ${m.scene} (${m.atoms} atoms), Subatomic Layer on`,
    unit: 'fps',
    op: '>=',
    target: floor,
    value: m.renderFps,
    pass: m.renderFps >= floor,
    note:
      `Subatomic Layer on; p95 frame ${m.frameP95Ms} ms, ` +
      `draw p50 ${m.drawP50Ms} / p95 ${m.drawP95Ms} ms`,
  };
}

/**
 * Load `id`, turn the Subatomic_Layer on, and wait until a mirrored Snapshot
 * confirms that the worker applied the Command.
 * @param {import('playwright').Page} page @param {string} id
 */
export async function loadSceneSubatomic(page, id) {
  const atoms = await loadScene(page, id);
  const seq = await page.evaluate(async () =>
    (await import('/sim/wasmBridgeComp.js')).wasmSetSubatomic(true),
  );
  if (seq === null || seq === undefined) throw new Error(`cannot enable Subatomic Layer for ${id}`);
  await page.waitForFunction(
    async (seq) => {
      const S = (await import('/store/SimState.js')).default;
      return S.subatomic === true && (S.cmdSeq ?? 0) >= seq;
    },
    seq,
    { timeout: 10000 },
  );
  return atoms;
}

/** Measure both reference scenes with the layer on. */
export async function subatomicFpsRows(page, { light, heavy, seconds, say }) {
  const rows = [];
  const raw = [];
  for (const [scene, floor, req] of [
    [light, B.REFERENCE.subatomicFps.light, '18.2, 21.2'],
    [heavy, B.REFERENCE.subatomicFps.heavy, '18.3, 21.3'],
  ]) {
    const atoms = await loadSceneSubatomic(page, scene);
    say(`render fps: ${scene} (${atoms} atoms), Subatomic Layer on, ${seconds} s`);
    const m = {
      scene,
      atoms,
      subatomic: true,
      ...B.summarize(await measureWindow(page, { seconds })),
    };
    raw.push(m);
    rows.push(checkFpsFloor(m, floor, req));
  }
  return { rows, raw };
}
