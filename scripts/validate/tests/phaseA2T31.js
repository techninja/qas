/**
 * Phase A Target_Test T31, registered by `phaseA2.js` (its TESTS list);
 * split out to keep `phaseA2.js` within its line budget. This module
 * registers nothing itself.
 *
 * - T31 (Req 15.1, 15.2): `nacl_dissolve_3d` (4×4×1 rock-salt NaCl sheet,
 *   Na⁺ +1 / Cl⁻ −1 per design D9, + 120 H₂O in a 1600 pm periodic cube)
 *   over seeds +0..+5 for 40000 frames at 298 K, with `traj` every 1000
 *   frames. Per seed it reports:
 *   - left: Na⁺ that left the sheet at the final frame. A Na⁺ has left when
 *     no Cl is within 350 pm (minimum image). In the sheet every Na⁺ has a
 *     Cl at 282 pm and the next Cl at 282·√5 ≈ 631 pm, so 350 pm sits
 *     between the first Na–Cl shell (282 pm) and the Na–O target (243 pm +
 *     a water radius).
 *   - r_NaO: first-peak position of the Na–O Partial_RDF (all 8 Na, all O,
 *     5 pm bins, parabola fit) averaged over the `traj` frames of the second
 *     half of the window (frames ≥ 20000, 21 frames), against `na_aq.r_nao`.
 *   - n_hyd: the Na–O coordination number of that RDF, integrated to its
 *     first minimum (mean O per Na over all 8 Na⁺), against `na_aq.n_hyd`.
 *   A seed passes when r_NaO and n_hyd are both inside Reference_Tolerance;
 *   T31 passes when every seed does. `left` is reported, not gated.
 * @module scripts/validate/tests/phaseA2T31
 */
import { block } from '../matrixTests.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { micDist } from '../metrics.js';
import { partialRdf } from '../metricsRdf.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { refEntry } from './baselineT3.js';
/** Seed offsets of T31. */
export const T31_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T31 run (design Phase A table). */
export const T31_FRAMES = 40000;
/** `traj` stride (frames). */
export const T31_STRIDE = 1000;
/** First frame of the RDF average (second half of the window). */
export const T31_FROM = T31_FRAMES / 2;
/** Periodic box of `nacl_dissolve_3d` (pm). */
export const T31_BOX = /** @type {[number, number, number]} */ ([1600, 1600, 1600]);
/** Na⁺ with no Cl within this distance (pm) has left the sheet. */
export const T31_LEFT_PM = 350;
/** Na–O RDF bin width (pm). */
export const T31_DR = 5;
/** Reference_Dataset entries of T31. */
export const T31_REFS = Object.freeze({ r: 'na_aq.r_nao', n: 'na_aq.n_hyd' });
const fmt = (/** @type {number | null | undefined} */ x, d = 1) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : x.toFixed(d);
/** Na with no Cl within `T31_LEFT_PM` in one atom snapshot. @param {import('../metrics.js').Atom[]} atoms */
export function naLeft(atoms, box = T31_BOX) {
  const cl = atoms.filter((a) => a.el === 'Cl');
  return atoms.filter((a) => a.el === 'Na' && !cl.some((c) => micDist(a, c, box) < T31_LEFT_PM))
    .length;
}
/**
 * T31 metrics of one row: `{ left, n_na, r, cn, frames }`, or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t31Metrics(row, box = T31_BOX) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const snaps = trajAtoms(traj);
  const last = snaps[snaps.length - 1];
  const win = snaps.filter((_, k) => traj.frames[k].frame >= T31_FROM);
  if (!win.length) return { error: `no traj frame at or after ${T31_FROM}` };
  const rdf = partialRdf(win, 'Na', 'O', box, { dr: T31_DR });
  return {
    left: naLeft(last, box),
    n_na: last.filter((a) => a.el === 'Na').length,
    r: rdf.peak?.r ?? null,
    cn: rdf.cn,
    frames: win.length,
  };
}
/**
 * T31 check: every seed's row must be `ok` with no overflow and have both
 * the Na–O first peak and the hydration number inside their bands.
 * @param {Record<string, any>[]} rows
 */
export function checkT31(rows) {
  const refs = { r: refEntry(T31_REFS.r), n: refEntry(T31_REFS.n) };
  const bands = { r: bandOf(refs.r), n: bandOf(refs.n) };
  const expected = {
    [refs.r.id]: bands.r.text,
    [refs.n.id]: bands.n.text,
    left: `reported (Na⁺ with no Cl within ${T31_LEFT_PM} pm at frame ${T31_FRAMES})`,
  };
  const runs = rows.filter((r) => r.block === 'run');
  if (!runs.length)
    return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const m = r.status === 'ok' && !(Number(r.overflow) > 0) ? t31Metrics(r) : null;
    const okR = !!m && !m.error && withinBand(/** @type {number} */ (m.r), bands.r);
    const okN = !!m && !m.error && withinBand(/** @type {number} */ (m.cn), bands.n);
    const bad = !m
      ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`
      : m.error
        ? m.error
        : [
            okR ? '' : `r_NaO ${fmt(m.r)} outside ${bands.r.text}`,
            okN ? '' : `n_hyd ${fmt(m.cn, 2)} outside ${bands.n.text}`,
          ]
            .filter(Boolean)
            .join('; ');
    metrics[`seed ${r.seed}`] =
      m && !m.error
        ? `left:${m.left}/${m.n_na} r_NaO:${fmt(m.r)} n_hyd:${fmt(m.cn, 2)} (${m.frames} frames)`
        : 'n/a';
    return {
      pass: !bad,
      text: `seed ${r.seed}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[`seed ${r.seed}`]}`,
    };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return {
    pass: passed === lines.length,
    metrics,
    expected,
    detail: lines.map((l) => l.text).join('\n  '),
  };
}
/** T31 definition: one block over the six seeds of `nacl_dissolve_3d`. */
export const T31 = {
  id: 'T31',
  kind: /** @type {const} */ ('target'),
  name: 'NaCl dissolution (nacl_dissolve_3d)',
  matrix: [
    block(
      'run',
      { scene: 'nacl_dissolve_3d', frames: T31_FRAMES, seed: T31_SEEDS },
      { detail: [`traj:${T31_STRIDE}`] },
    ),
  ],
  check: checkT31,
};
