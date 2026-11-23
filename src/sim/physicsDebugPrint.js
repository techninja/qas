/**
 * Physics debug: console report of a capture window (split from physicsDebug.js).
 * @module sim/physicsDebugPrint
 */

import { R_GAS } from '#sim/physicsDebugSample.js';

/**
 * Print angle, thermostat, bond-count, species-KE, z-drift and bond-event summaries.
 * @param {any[]} frames  Captured frame records.
 * @param {any[]} events  Captured bond events.
 * @param {number} frameNum  Frames since capture start.
 */
export function printCapture(frames, events, frameNum) {
  if (!frames.length) {
    console.warn('[physicsDebug] buffer empty');
    return;
  }

  console.group(`[physicsDebug] ${frameNum} frames`);

  // --- Angle summary ---
  const byAngle = {};
  for (const f of frames) {
    for (const a of f.angles) {
      (byAngle[a.label] ??= []).push(a);
    }
  }
  if (Object.keys(byAngle).length) {
    console.group('Angles (target → mean ± σ, max|err|)');
    for (const [label, rows] of Object.entries(byAngle)) {
      const target = rows[0].target;
      const errs = rows.map((r) => r.err);
      const mean = errs.reduce((s, v) => s + v, 0) / errs.length;
      const sigma = Math.sqrt(errs.reduce((s, v) => s + (v - mean) ** 2, 0) / errs.length);
      const maxErr = Math.max(...errs.map(Math.abs));
      console.log(
        `  ${label}: target=${target}°  mean_err=${mean.toFixed(1)}°  σ=${sigma.toFixed(1)}°  max|err|=${maxErr.toFixed(1)}°`,
      );
    }
    console.groupEnd();
  } else {
    console.log('Angles: no angle-bearing bonds in capture window');
  }

  // --- KE / thermostat ---
  console.group('Thermostat KE (kJ/mol per atom, 2D)');
  const keRows = frames.map((f) => ({
    frame: f.frame,
    ke_mean: f.ke_mean,
    ke_target: f.ke_target,
    ratio: +(f.ke_mean / f.ke_target).toFixed(2),
  }));
  console.table(keRows);
  const ratios = keRows.map((r) => r.ratio);
  const rMean = ratios.reduce((s, v) => s + v, 0) / ratios.length;
  const rLate = keRows.filter((r) => r.frame >= 60).map((r) => r.ratio);
  const rLateMean = rLate.length ? rLate.reduce((s, v) => s + v, 0) / rLate.length : null;
  console.log(
    `  KE/target ratio: mean(all)=${rMean.toFixed(2)}${rLateMean !== null ? `  mean(f60+)=${rLateMean.toFixed(2)}` : ''} (1.0 = perfect thermostat)`,
  );
  console.groupEnd();

  // --- Bond count stability ---
  const bondCounts = frames.map((f) => f.nBonds);
  const bcMean = bondCounts.reduce((s, v) => s + v, 0) / bondCounts.length;
  const bcMin = Math.min(...bondCounts);
  const bcMax = Math.max(...bondCounts);
  console.log(
    `Bond count: mean=${bcMean.toFixed(1)}  min=${bcMin}  max=${bcMax}  (stable = min===max)`,
  );
  // --- Per-species KE summary ---
  console.group('KE by species (mean f60+, target=2.478 kJ/mol each)');
  const speciesSums = {};
  for (const f of frames.filter((f) => f.frame >= 60)) {
    for (const [sym, { sum, n }] of Object.entries(f.keBySpecies)) {
      if (!speciesSums[sym]) speciesSums[sym] = { ke: 0, n: 0, count: 0 };
      speciesSums[sym].ke += sum / n;
      speciesSums[sym].count++;
    }
  }
  const lastBathTemp = frames[frames.length - 1]?.bathTemp ?? 298;
  for (const [sym, { ke, count }] of Object.entries(speciesSums)) {
    const mean = ke / count;
    console.log(
      `  ${sym}: mean KE/atom=${mean.toFixed(3)} kJ/mol  ratio=${(mean / (R_GAS * lastBathTemp)).toFixed(2)}`,
    );
  }

  // --- Bond events ---
  const zVals = frames.map((f) => f.zMeanAbs).filter((v) => v !== undefined);
  if (zVals.length) {
    const zMean = zVals.reduce((s, v) => s + v, 0) / zVals.length;
    const zMax = Math.max(...zVals);
    console.log(
      `z-drift: mean|z|=${zMean.toFixed(1)}pm  max|z|=${zMax.toFixed(1)}pm  (target <20pm)`,
    );
  }

  if (events.length) {
    console.group(`Bond events (${events.length})`);
    console.table(events);
    console.groupEnd();
  } else {
    console.log('Bond events: none in capture window');
  }

  console.groupEnd();
}
