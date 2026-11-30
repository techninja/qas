/**
 * Phase B Target_Test T67 (Req 24.6; design D25): water Partial_RDFs.
 *
 * `water_liquid` (128 H₂O, 1564 pm periodic cube, 298 K, γ 0.05) over seeds
 * +0..+5 for 1000 equilibration + 5000 window frames, positions every 100
 * frames (`traj:100`). Per seed, the Partial_RDFs (`waterRdfs` of
 * `metricsRdf.js`, 2 pm bins, minimum image) pooled over the 51 snapshots
 * of frames 1000–6000:
 * - g_OO first peak (parabola through the highest bin and its neighbours):
 *   position against `water.goo_peak_position` (280(1) pm) and height
 *   against `water.goo_peak_height` (2.57(5)), Skinner et al. 2013 (X-ray);
 * - O–O coordination number against `water.n_oo` (4.3(2), Skinner et al.
 *   2014), integrated to 330 pm, the isosbestic distance 3.30(5) Å at which
 *   the source states the value. The integral to the first g_OO minimum
 *   (Req 24.6 wording) is reported next to it, not gated: the source value
 *   is defined at 330 pm, not at the minimum;
 * - first intermolecular g_OH and g_HH peaks (pairs in the same molecule
 *   dropped; molecules by nearest O within 130 pm): the highest bin below
 *   Soper's (2013, Table 2) first-shell integration limits 240 pm (OH) and
 *   295 pm (HH), with the coordination numbers to those limits. Soper 2013
 *   shows the peak positions only in Figures 16 and 18 (no number in the
 *   text or tables), so their entries are pending (`T67_PENDING`); they are
 *   reported and do not gate T67 until the entries exist.
 * T67 passes when every seed has the g_OO peak position, height, and the
 * O–O coordination number inside their bands (entry uncertainty plus
 * Reference_Tolerance).
 * @module scripts/validate/tests/phaseB2
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { block } from '../matrixTests.js';
import { coordinationNumber, waterRdfs } from '../metricsRdf.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'B';
/** Seeds, window, stride, and box of T67 (the T39 window). */
export const T67_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
export const T67_EQUIL = 1000;
export const T67_FRAMES = 6000;
export const T67_STRIDE = 100;
export const T67_BOX = /** @type {[number, number, number]} */ ([1564, 1564, 1564]);
/** Reference_Dataset entries of T67. */
export const T67_REFS = Object.freeze({ pos: 'water.goo_peak_position', height: 'water.goo_peak_height', cn: 'water.n_oo' });
/** Integration limit of `water.n_oo` (pm): the source's isosbestic point. */
export const T67_CN_RCUT = 330;
/** First-shell limits of Soper 2013 Table 2 (pm) for the g_OH and g_HH peaks. */
export const T67_INTER_RMAX = Object.freeze({ OH: 240, HH: 295 });
export const T67_PENDING =
  'g_OH and g_HH first intermolecular peak positions pending: Soper, ISRN Phys. Chem. 2013, 279463 shows them only in Figs. 16 and 18 (no tabulated value)';
const fmt = (/** @type {number | null | undefined} */ x, d = 1) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toFixed(d));
/**
 * Highest bin of g in [`rMin`, `rMax`), refined by a parabola through it and
 * its neighbours. Null when g is 0 there, or when the highest bin is the
 * first or last bin of the window (g still rising or falling: no maximum
 * inside the first shell).
 * @param {{ r: number[], g: number[] }} rdfOut @param {number} rMin @param {number} rMax
 */
export function peakBelow({ r, g }, rMin, rMax) {
  let k = -1, lo = -1, hi = -1;
  for (let j = 0; j < r.length && r[j] < rMax; j++) {
    if (r[j] < rMin) continue;
    if (lo < 0) lo = j;
    hi = j;
    if (k < 0 || g[j] > g[k]) k = j;
  }
  if (k < 0 || !(g[k] > 0) || k === lo || k === hi) return null;
  const [y0, y1, y2] = [g[k - 1], g[k], g[k + 1]], den = y0 - 2 * y1 + y2;
  if (!(den < 0)) return { r: r[k], g: y1 };
  const x = (0.5 * (y0 - y2)) / den;
  return { r: r[k] + x * (r[k + 1] - r[k]), g: y1 - 0.25 * (y0 - y2) * x };
}
/**
 * T67 metrics of one row over snapshots with frame ≥ `equil`, or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t67Metrics(row, { box = T67_BOX, equil = T67_EQUIL } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const snaps = trajAtoms(traj).filter((_, k) => traj.frames[k].frame >= equil);
  if (!snaps.length) return { error: `no traj snapshot at frame ≥ ${equil}` };
  const w = waterRdfs(snaps, box);
  const oh = peakBelow(w.OH, 120, T67_INTER_RMAX.OH), hh = peakBelow(w.HH, 120, T67_INTER_RMAX.HH);
  return {
    pos: w.OO.peak?.r ?? null, height: w.OO.peak?.g ?? null,
    cn: coordinationNumber(w.OO, T67_CN_RCUT), cnMin: w.OO.cn, rMin: w.OO.min?.r ?? null,
    ohPos: oh?.r ?? null, ohG: oh?.g ?? null, hhPos: hh?.r ?? null, hhG: hh?.g ?? null,
    cnOH: coordinationNumber(w.OH, T67_INTER_RMAX.OH), cnHH: coordinationNumber(w.HH, T67_INTER_RMAX.HH),
    snaps: snaps.length,
  };
}
/** T67 check over the seed rows. @param {Record<string, any>[]} rows */
export function checkT67(rows) {
  const refs = { pos: refEntry(T67_REFS.pos), height: refEntry(T67_REFS.height), cn: refEntry(T67_REFS.cn) };
  const bands = { pos: bandOf(refs.pos), height: bandOf(refs.height), cn: bandOf(refs.cn) };
  const win = `frames ${T67_EQUIL}–${T67_FRAMES}, every ${T67_STRIDE}`;
  const expected = {
    [refs.pos.id]: `${bands.pos.text} (g_OO first peak, ${win})`,
    [refs.height.id]: `${bands.height.text} (g_OO first-peak height)`,
    [refs.cn.id]: `${bands.cn.text} (n_OO to ${T67_CN_RCUT} pm, the source's integration limit)`,
    g_OH_g_HH: 'pending',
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
    const m = t67Metrics(r);
    if ('error' in m) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL ${m.error}` };
    }
    const bad = [
      !withinBand(/** @type {number} */ (m.pos), bands.pos) && `r_OO ${fmt(m.pos)} outside ${bands.pos.text}`,
      !withinBand(/** @type {number} */ (m.height), bands.height) && `g_OO max ${fmt(m.height, 2)} outside ${bands.height.text}`,
      !withinBand(/** @type {number} */ (m.cn), bands.cn) && `n_OO(330) ${fmt(m.cn, 2)} outside ${bands.cn.text}`,
    ].filter(Boolean).join('; ');
    metrics[key] =
      `r_OO:${fmt(m.pos)} pm g_OO:${fmt(m.height, 2)} n_OO(330):${fmt(m.cn, 2)} n_OO(min ${fmt(m.rMin, 0)}):${fmt(m.cnMin, 2)}` +
      ` r_OH:${m.ohPos == null ? 'no peak <240' : `${fmt(m.ohPos)} g:${fmt(m.ohG, 2)}`} n_OH(240):${fmt(m.cnOH, 2)}` +
      ` r_HH:${m.hhPos == null ? 'no peak <295' : `${fmt(m.hhPos)} g:${fmt(m.hhG, 2)}`} n_HH(295):${fmt(m.cnHH, 2)}` +
      ` (${m.snaps} snapshots)`;
    return { pass: !bad, text: `${key}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[key]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return { pass: passed === lines.length, metrics, expected, detail: [...lines.map((l) => l.text), `${T67_PENDING}; reported, not gating`].join('\n  ') };
}
/** T67 definition: one block over the six seeds of `water_liquid`. */
export const T67 = {
  id: 'T67',
  kind: /** @type {const} */ ('target'),
  name: 'liquid water partial RDFs vs diffraction (water_liquid)',
  expected_products: 'H2O',
  matrix: [
    block('run', { scene: 'water_liquid', frames: T67_FRAMES, seed: T67_SEEDS }, { detail: [`traj:${T67_STRIDE}`] }),
  ],
  check: checkT67,
};
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([T67]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
