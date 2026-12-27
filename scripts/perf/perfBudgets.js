/**
 * Performance_Budgets of the canvas-first UI (canvas-first-ui Req 18; design
 * "Performance budgets") and the pure checks the perf harness
 * (`simFps.js`) applies to its measurements. The measurement statistics
 * are `perfStats.js`, re-exported. No browser, no I/O.
 * @module scripts/perf/perfBudgets
 */
import { median, r1 } from './perfStats.js';

export { median, percentile, reflectAfter, summarize } from './perfStats.js';

/** One animation frame at the 60 Hz Reference_Device display, ms. */
export const FRAME_MS = 1000 / 60;
/** A render-fps budget passes at this fraction under its target (vsync and timer jitter). */
export const FPS_TOLERANCE = 0.05;
/** Sim steps/s may move this fraction between the normal and the slowed renderer. */
export const ISOLATION_TOLERANCE = 0.05;

/**
 * Reference_Device: browser, viewport and scenes the budgets are measured
 * with. The host machine, CPU and GPU are recorded with every result.
 */
export const REFERENCE = {
  browser: 'Playwright Chromium, headless',
  viewport: { width: 1024, height: 768 },
  deviceScaleFactor: 1,
  scenes: { light: 'knallgas_3d', heavy: 'water_liquid' },
  fps: { light: 60, heavy: 30 },
  subatomicFps: { light: 57, heavy: 28.5 },
  slowRenderMs: 50,
};

/**
 * @typedef {{ id: string, req: string, label: string, unit: string, op: '>=' | '<=',
 *   target: number, value: number | null, pass: boolean, note: string }} BudgetRow
 */

/** @returns {BudgetRow} */
const row = (id, req, label, unit, op, target, value, pass, note) => ({
  id,
  req,
  label,
  unit,
  op,
  target,
  value,
  pass,
  note,
});

/**
 * Render fps of a reference scene against `target` (Req 18.2, 18.3).
 * @param {{ scene: string, atoms: number, renderFps: number, frameP95Ms: number | null,
 *   drawP50Ms: number | null, drawP95Ms: number | null }} m @param {number} target
 * @param {string} req
 */
export function checkFps(m, target, req) {
  const floor = target * (1 - FPS_TOLERANCE);
  const note =
    `p95 frame ${m.frameP95Ms} ms, draw p50 ${m.drawP50Ms} / p95 ${m.drawP95Ms} ms; ` +
    `passes at ≥ ${r1(floor)} fps (${FPS_TOLERANCE * 100}% tolerance)`;
  const label = `render fps, ${m.scene} (${m.atoms} atoms)`;
  return row(
    `fps.${m.scene}`,
    req,
    label,
    'fps',
    '>=',
    target,
    m.renderFps,
    m.renderFps >= floor,
    note,
  );
}

/**
 * Sim steps/s with a slowed renderer vs without (Req 18.4). Valid only when
 * the slowdown took hold: the slowed render fps is at most half the normal one.
 * @param {{ speed: number | 'max', slowMs: number,
 *   base: { simStepsPerSec: number, renderFps: number },
 *   slowed: { simStepsPerSec: number, renderFps: number } }} m
 */
export function checkIsolation({ speed, slowMs, base, slowed }) {
  const delta =
    base.simStepsPerSec > 0
      ? (100 * Math.abs(slowed.simStepsPerSec - base.simStepsPerSec)) / base.simStepsPerSec
      : null;
  const took = slowed.renderFps <= base.renderFps / 2;
  const note =
    `sim ${base.simStepsPerSec} → ${slowed.simStepsPerSec} steps/s while render ` +
    `${base.renderFps} → ${slowed.renderFps} fps (${slowMs} ms busy-wait per frame)` +
    (took ? '' : '; the renderer did not slow down, so the check is void');
  const ok = delta !== null && delta !== undefined && took && delta <= ISOLATION_TOLERANCE * 100;
  const label = `sim isolation at ${speed === 'max' ? 'max' : `${speed}×`} speed, |Δ steps/s|`;
  return row(
    `isolation.${speed}`,
    '18.4',
    label,
    '%',
    '<=',
    ISOLATION_TOLERANCE * 100,
    r1(delta),
    ok,
    note,
  );
}

/**
 * A latency budget over trials (Req 18.5): the median against `target`.
 * @param {string} id @param {string} label @param {'frames' | 'ms'} unit
 * @param {number} target @param {number[]} values  per trial, in `unit`
 * @param {number[]} [ms]  per-trial ms, for the note of a frames budget
 */
export function checkLatency(id, label, unit, target, values, ms = []) {
  const med = median(values);
  const max = values.length ? Math.max(...values) : null;
  const msNote = ms.length
    ? `; end to end median ${r1(median(ms))} ms, max ${r1(Math.max(...ms))} ms`
    : '';
  const u = unit === 'frames' && max === 1 ? 'frame' : unit;
  const note = values.length
    ? `${values.length} trials, max ${r1(max)} ${u}${msNote}`
    : 'not measured: no trial produced a sample';
  return row(
    `latency.${id}`,
    '18.5',
    label,
    unit,
    '<=',
    r1(target),
    r1(med),
    med !== null && med !== undefined && med <= target,
    note,
  );
}

/** True when every row passes. @param {BudgetRow[]} rows */
export const allPass = (rows) => rows.length > 0 && rows.every((r) => r.pass);
