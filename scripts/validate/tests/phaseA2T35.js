/**
 * Phase A Target_Test T35, registered by `phaseA2.js` (its TESTS list);
 * split out to keep `phaseA2.js` within its line budget. This module
 * registers nothing itself.
 *
 * - T35 (Req 18.1, 18.2): `ammonia_gas` (32 NH₃ in a 2400 pm periodic cube,
 *   298 K, γ 0.05, no ignition) over seeds +0..+5 for 500 frames, with
 *   positions every 50 frames (`traj:50`) and the final reported bonds
 *   (`bond_list`). Per seed:
 *   - Intact: the NH₃ fragments are the connected components of the final
 *     bond graph with exactly one N and three H. A seed needs all 32, and
 *     no H–N bond broken during the run (`broken.H-N` = 0).
 *   - Geometry: r_NH is the mean of every N–H bond length inside those
 *     fragments, θ_HNH the mean of every H–N–H angle (`bondLengths`,
 *     `bondAngles`), both over the traj frames after frame 0 (frame 0 is the
 *     layout geometry). A seed needs both inside the Reference_Tolerance
 *     bands of `nh3.r_nh` and `nh3.theta_hnh`.
 *   T35 passes when every seed does.
 * @module scripts/validate/tests/phaseA2T35
 */
import { block } from '../matrixTests.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { bondAngles, bondLengths } from '../metrics.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { refEntry } from './baselineT3.js';
import { n } from './experimentsHelpers.js';
/** Seed offsets of T35. */
export const T35_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T35 run (Req 18.2). */
export const T35_FRAMES = 500;
/** Traj stride of the geometry average. */
export const T35_STRIDE = 50;
/** Periodic box of `ammonia_gas` (pm). */
export const T35_BOX = /** @type {[number, number, number]} */ ([2400, 2400, 2400]);
/** NH₃ molecules at load. */
export const T35_NH3 = 32;
/** Reference_Dataset entries of T35. */
export const T35_REFS = Object.freeze({ r: 'nh3.r_nh', theta: 'nh3.theta_hnh' });
const fmt = (/** @type {number | null | undefined} */ x, d = 1) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toFixed(d));
const mean = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
/**
 * NH₃ fragments (components of `bonds` with one N and three H): count, atom ids, internal bonds.
 * @param {{i: number, el: string}[]} atoms @param {{i: number, j: number}[]} bonds
 */
export function nh3Fragments(atoms, bonds) {
  /** @type {Map<number, number>} */
  const parent = new Map(atoms.map((a) => [a.i, a.i]));
  const find = (/** @type {number} */ x) => {
    while (parent.get(x) !== x) x = /** @type {number} */ (parent.get(x));
    return x;
  };
  for (const { i, j } of bonds) if (parent.has(i) && parent.has(j)) parent.set(find(i), find(j));
  /** @type {Map<number, string[]>} */
  const groups = new Map();
  for (const a of atoms) groups.set(find(a.i), [...(groups.get(find(a.i)) ?? []), a.el]);
  const roots = new Set(
    [...groups].filter(([, els]) => els.length === 4 && els.filter((e) => e === 'N').length === 1 && els.filter((e) => e === 'H').length === 3).map(([g]) => g),
  );
  const ids = new Set(atoms.filter((a) => roots.has(find(a.i))).map((a) => a.i));
  return { count: roots.size, ids, bonds: bonds.filter((b) => ids.has(b.i) && ids.has(b.j)) };
}
/**
 * T35 metrics of one row: `{ nh3, H3N, brokenNH, formedNH, r, theta, nR,
 * nTheta, frames }`, or `{ error }` when the row lacks its detail.
 * @param {Record<string, any>} row
 */
export function t35Metrics(row, box = T35_BOX) {
  const traj = parseTraj(row);
  if (!traj?.frames.length || !Array.isArray(row.bond_list)) return { error: 'no traj/bond_list detail' };
  const snaps = trajAtoms(traj);
  const frag = nh3Fragments(snaps[snaps.length - 1], row.bond_list);
  const [rs, ths] = [/** @type {number[]} */ ([]), /** @type {number[]} */ ([])];
  let frames = 0;
  traj.frames.forEach((f, k) => {
    if (f.frame === 0) return;
    const atoms = snaps[k].filter((a) => frag.ids.has(a.i));
    rs.push(...bondLengths(atoms, frag.bonds, 'H', 'N', box));
    ths.push(...bondAngles(atoms, frag.bonds, 'N', 'H', box));
    frames++;
  });
  return {
    nh3: frag.count,
    H3N: n(row.products, 'H3N'),
    brokenNH: n(row.broken, 'H-N'),
    formedNH: n(row.formed, 'H-N'),
    r: mean(rs),
    theta: mean(ths),
    nR: rs.length,
    nTheta: ths.length,
    frames,
  };
}
/**
 * T35 check: every seed's row must be `ok` with no overflow, keep all 32
 * NH₃ intact with no H–N break, and have the mean N–H length and H–N–H
 * angle inside the Reference_Tolerance bands.
 * @param {Record<string, any>[]} rows
 */
export function checkT35(rows) {
  const refs = { r: refEntry(T35_REFS.r), theta: refEntry(T35_REFS.theta) };
  const bands = { r: bandOf(refs.r), theta: bandOf(refs.theta) };
  const expected = {
    nh3_intact: `${T35_NH3}/${T35_NH3} NH₃ fragments at frame ${T35_FRAMES} and broken H-N = 0 on every seed`,
    [refs.r.id]: `${bands.r.text} (mean N–H, traj frames ${T35_STRIDE}–${T35_FRAMES})`,
    [refs.theta.id]: `${bands.theta.text} (mean H–N–H, traj frames ${T35_STRIDE}–${T35_FRAMES})`,
  };
  const runs = rows.filter((r) => r.block === 'run');
  if (!runs.length) return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const key = `seed ${r.seed}`;
    if (r.status !== 'ok' || Number(r.overflow) > 0) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}` };
    }
    const m = t35Metrics(r);
    if (m.error) {
      metrics[key] = `H3N:${n(r.products, 'H3N')}`;
      return { pass: false, text: `${key}: FAIL ${m.error} ${metrics[key]}` };
    }
    const bad = [
      /** @type {number} */ (m.nh3) < T35_NH3 && `NH₃ ${m.nh3}/${T35_NH3} intact`,
      /** @type {number} */ (m.brokenNH) > 0 && `broken H-N ${m.brokenNH}`,
      !withinBand(/** @type {number} */ (m.r), bands.r) && `r_NH ${fmt(m.r, 2)} outside ${bands.r.text}`,
      !withinBand(/** @type {number} */ (m.theta), bands.theta) && `θ_HNH ${fmt(m.theta, 2)} outside ${bands.theta.text}`,
    ].filter(Boolean).join('; ');
    const other = Object.entries(r.products ?? {}).filter(([k, v]) => k !== 'H3N' && Number(v) > 0).map(([k, v]) => `${k}:${v}`);
    metrics[key] =
      `NH3:${m.nh3}/${T35_NH3} broken.H-N:${m.brokenNH} formed.H-N:${m.formedNH}` +
      ` r_NH:${fmt(m.r, 2)} pm (${m.nR}) θ_HNH:${fmt(m.theta, 2)}° (${m.nTheta}, ${m.frames} frames)` +
      ` other:${other.join(',') || 'none'}` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(0)} K` : '');
    return { pass: !bad, text: `${key}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[key]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return { pass: passed === lines.length, metrics, expected, detail: lines.map((l) => l.text).join('\n  ') };
}
/** T35 definition: one block over the six seeds of `ammonia_gas`. */
export const T35 = {
  id: 'T35',
  kind: /** @type {const} */ ('target'),
  name: 'ammonia geometry and intactness (ammonia_gas)',
  expected_products: 'H3N',
  matrix: [
    block('run', { scene: 'ammonia_gas', frames: T35_FRAMES, seed: T35_SEEDS }, { detail: [`traj:${T35_STRIDE}`, 'bond_list'] }),
  ],
  check: checkT35,
};
