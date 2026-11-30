/**
 * Phase A Target_Test T38, registered by `phaseA3.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T38 (Req 19.4–19.6): `argon_phase` (256 Ar in a 6400 pm periodic cube,
 *   0.98 nm⁻³, γ 0.05) at bath 60 K and 150 K, seeds +0..+5, 100000 frames
 *   (150 ps), positions every 10000 frames (`traj:10000`). Per row, the
 *   fraction of Ar in distance clusters of ≥ 10 atoms, linked at
 *   r ≤ 1.2 · 2^{1/6} · σ_ArAr (`argonClusterCutoff`) with the active
 *   σ_ArAr = 188 pm (`LegacyLB` mix of the Ar EL_TABLE σ under `baseline`),
 *   is the mean over the snapshots from frame 50000 to 100000 (6 snapshots;
 *   the final-frame value and the largest cluster are reported too).
 *   The 60 K half passes when the fraction exceeds 0.5 on every seed, the
 *   150 K half when it stays below 0.1 on every seed; T38 passes when both do.
 * @module scripts/validate/tests/phaseA3T38
 */
import { block } from '../matrixTests.js';
import { argonClusterCutoff, distanceClusters, fractionInClusters } from '../metricsClusters.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
/** Seed offsets of T38. */
export const T38_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of each T38 run. */
export const T38_FRAMES = 100000;
/** Traj stride (frames). */
export const T38_STRIDE = 10000;
/** First frame of the averaging window (the second half of the run). */
export const T38_FROM = 50000;
/** Bath temperatures (K): condensed, vapour. */
export const T38_COLD = 60;
export const T38_HOT = 150;
/** Periodic box of `argon_phase` (pm). */
export const T38_BOX = /** @type {[number, number, number]} */ ([6400, 6400, 6400]);
/** Active σ_ArAr (pm) under `baseline` (`LegacyLB`: (188 + 188) / 2). */
export const T38_SIGMA = 188;
/** Cluster size counted (Req 19.5). */
export const T38_MIN_SIZE = 10;
/** Pass limits: fraction > 0.5 at 60 K, < 0.1 at 150 K. */
export const T38_LIMITS = Object.freeze({ cold: 0.5, hot: 0.1 });
const fmt = (/** @type {number | null | undefined} */ x, d = 3) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toFixed(d));
/**
 * T38 metrics of one row: `{ frac, final, largest, snaps, cutoff }` (mean
 * fraction over snapshots with frame ≥ `from`), or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t38Metrics(row, { box = T38_BOX, from = T38_FROM, sigma = T38_SIGMA } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const cutoff = argonClusterCutoff(sigma);
  const all = trajAtoms(traj);
  const sizes = all.map((a) => distanceClusters(a, box, cutoff, { el: 'Ar' }));
  const win = sizes.filter((_, k) => traj.frames[k].frame >= from);
  if (!win.length) return { error: `no traj snapshot at frame ≥ ${from}` };
  const fr = win.map((s) => fractionInClusters(s, T38_MIN_SIZE));
  const last = sizes[sizes.length - 1];
  return {
    frac: fr.reduce((s, x) => s + x, 0) / fr.length,
    final: fractionInClusters(last, T38_MIN_SIZE),
    largest: last[0] ?? 0,
    snaps: win.length,
    cutoff,
  };
}
/**
 * T38 check: rows at bath 60 K need fraction > 0.5, rows at 150 K < 0.1,
 * on every seed; both halves need at least one row.
 * @param {Record<string, any>[]} rows
 */
export function checkT38(rows) {
  const cut = argonClusterCutoff(T38_SIGMA);
  const expected = {
    cold: `fraction in clusters ≥ ${T38_MIN_SIZE} > ${T38_LIMITS.cold} on every seed at ${T38_COLD} K`,
    hot: `fraction in clusters ≥ ${T38_MIN_SIZE} < ${T38_LIMITS.hot} on every seed at ${T38_HOT} K`,
    criterion: `r ≤ 1.2·2^(1/6)·σ = ${cut.toFixed(1)} pm (σ_ArAr ${T38_SIGMA} pm), mean over frames ${T38_FROM}–${T38_FRAMES}`,
  };
  const runs = rows.filter((r) => r.block === 'run');
  /** @type {Record<string, string>} */
  const metrics = {};
  /** @type {{ pass: boolean, text: string, half: string }[]} */
  const lines = [];
  for (const r of runs) {
    const bath = Number(r.bath);
    const half = bath === T38_COLD ? 'cold' : bath === T38_HOT ? 'hot' : null;
    const key = `${fmt(bath, 0)} K seed ${r.seed}`;
    if (!half) {
      lines.push({ pass: false, half: 'other', text: `${key}: FAIL bath not ${T38_COLD} or ${T38_HOT} K` });
      continue;
    }
    if (r.status !== 'ok' || Number(r.overflow) > 0) {
      metrics[key] = 'n/a';
      lines.push({ pass: false, half, text: `${key}: FAIL status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}` });
      continue;
    }
    const m = t38Metrics(r);
    if (m.error) {
      metrics[key] = 'n/a';
      lines.push({ pass: false, half, text: `${key}: FAIL ${m.error}` });
      continue;
    }
    const f = /** @type {number} */ (m.frac);
    const ok = half === 'cold' ? f > T38_LIMITS.cold : f < T38_LIMITS.hot;
    metrics[key] =
      `frac:${fmt(f)} (${m.snaps} snapshots) final:${fmt(m.final)} largest:${m.largest}` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(1)} K` : '');
    const lim = half === 'cold' ? `<= ${T38_LIMITS.cold}` : `>= ${T38_LIMITS.hot}`;
    lines.push({ pass: ok, half, text: `${key}: ${ok ? 'PASS' : `FAIL frac ${fmt(f)} ${lim}`} ${metrics[key]}` });
  }
  const halves = ['cold', 'hot'].map((h) => {
    const ls = lines.filter((l) => l.half === h);
    return { h, n: ls.length, passed: ls.filter((l) => l.pass).length };
  });
  for (const { h, n, passed } of halves) metrics[h] = `${passed}/${n}`;
  const pass = lines.every((l) => l.pass) && halves.every((x) => x.n > 0);
  const missing = halves.filter((x) => !x.n).map((x) => `no Matrix_Row at ${x.h === 'cold' ? T38_COLD : T38_HOT} K`);
  return { pass, metrics, expected, detail: [...missing, ...lines.map((l) => l.text)].join('\n  ') };
}
/** T38 definition: one block over bath 60/150 K × six seeds of `argon_phase`. */
export const T38 = {
  id: 'T38',
  kind: /** @type {const} */ ('target'),
  name: 'argon condensation at 60 K, vapour at 150 K (argon_phase)',
  expected_products: 'Ar',
  matrix: [
    block('run', { scene: 'argon_phase', frames: T38_FRAMES, seed: T38_SEEDS, bath: [T38_COLD, T38_HOT] }, {
      detail: [`traj:${T38_STRIDE}`],
    }),
  ],
  check: checkT38,
};
