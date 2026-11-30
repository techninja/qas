/**
 * Phase A Target_Test T32, registered by `phaseA2.js` (its TESTS list);
 * split out to keep `phaseA2.js` within its line budget. This module
 * registers nothing itself.
 *
 * - T32 (Req 15.3, 15.4): `caf2_precipitate` (8 Ca²⁺ +2 + 16 F⁻ −1 +
 *   120 H₂O) and `caf2_control` (8 Na⁺ +1 + 8 Cl⁻ −1 + 120 H₂O), both
 *   ions dispersed at random in a 1564 pm periodic cube, 298 K, seeds
 *   +0..+5, 20000 frames, `traj` every 1000 frames. Per seed:
 *   - f_CaF: fraction of Ca²⁺ with ≥ 2 F⁻ within 300 pm (minimum image),
 *   - f_NaCl: fraction of Na⁺ with ≥ 1 Cl⁻ within 350 pm (the contact pair),
 *   each the mean over the `traj` frames of the second half of the window
 *   (frames ≥ 10000, 11 frames); the final-frame values are reported too.
 *   The cutoffs are fixed first-shell minima: Ca–F contact is 236 pm in
 *   CaF₂ (fluorite) and Na–Cl 282 pm in rock salt; 300 pm and 350 pm sit
 *   below the next shells (a water-separated pair is ≥ ~450 pm).
 *   Precipitate and control rows are paired by seed offset (row seed minus
 *   the scene's layout seed). A seed passes when f_CaF − f_NaCl ≥ 0.3;
 *   T32 passes when every seed does.
 * @module scripts/validate/tests/phaseA2T32
 */
import { block } from '../matrixTests.js';
import { micDist } from '../metrics.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
/** Seed offsets of T32. */
export const T32_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of each T32 run (design Phase A table). */
export const T32_FRAMES = 20000;
/** `traj` stride (frames). */
export const T32_STRIDE = 1000;
/** First frame of the averaging window (second half). */
export const T32_FROM = T32_FRAMES / 2;
/** Periodic box of both scenes (pm). */
export const T32_BOX = /** @type {[number, number, number]} */ ([1564, 1564, 1564]);
/** Required f_CaF − f_NaCl on every seed (Req 15.4). */
export const T32_MARGIN = 0.3;
/**
 * Per scene: block id, layout seed (catalog `seed` in `scenes.rs`), cation,
 * anion, first-shell cutoff (pm), and the anions a cation needs in it.
 */
export const T32_SCENES = Object.freeze({
  precip: Object.freeze({ scene: 'caf2_precipitate', layout: 32, cat: 'Ca', an: 'F', cut: 300, need: 2 }),
  control: Object.freeze({ scene: 'caf2_control', layout: 33, cat: 'Na', an: 'Cl', cut: 350, need: 1 }),
});
const fmt = (/** @type {number | null | undefined} */ x, d = 3) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toFixed(d));
/**
 * Fraction of `cat` atoms with at least `need` `an` atoms within `cut` pm
 * in one snapshot; null when there is no `cat` atom.
 * @param {import('../metrics.js').Atom[]} atoms
 * @param {{ cat: string, an: string, cut: number, need: number }} s
 */
export function shellFraction(atoms, { cat, an, cut, need }, box = T32_BOX) {
  const cs = atoms.filter((a) => a.el === cat);
  if (!cs.length) return null;
  const as = atoms.filter((a) => a.el === an);
  const hit = cs.filter((c) => as.filter((a) => micDist(c, a, box) < cut).length >= need).length;
  return hit / cs.length;
}
/**
 * `{ mean, final, frames, n }` of one row for scene spec `s`, or `{ error }`.
 * @param {Record<string, any>} row
 * @param {{ cat: string, an: string, cut: number, need: number }} s
 */
export function t32Fraction(row, s, box = T32_BOX) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const snaps = trajAtoms(traj);
  const win = snaps.filter((_, k) => traj.frames[k].frame >= T32_FROM);
  if (!win.length) return { error: `no traj frame at or after ${T32_FROM}` };
  const fs = win.map((a) => shellFraction(a, s, box));
  if (fs.some((f) => f == null)) return { error: `no ${s.cat} atom` };
  const last = snaps[snaps.length - 1];
  return {
    mean: /** @type {number[]} */ (fs).reduce((x, y) => x + y, 0) / fs.length,
    final: shellFraction(last, s, box),
    frames: win.length,
    n: last.filter((a) => a.el === s.cat).length,
  };
}
/** Row problem text, or '' for an `ok` row without overflow. @param {Record<string, any> | undefined} r */
const rowBad = (r) =>
  !r ? 'missing row' : r.status !== 'ok' || Number(r.overflow) > 0
    ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}` : '';
/**
 * T32 check: pair the `precip` and `control` rows by seed offset; every
 * pair must be `ok` with no overflow and have f_CaF − f_NaCl ≥ 0.3.
 * @param {Record<string, any>[]} rows
 */
export function checkT32(rows) {
  const { precip: P, control: C } = T32_SCENES;
  const expected = {
    diff: `f_CaF − f_NaCl >= ${T32_MARGIN} on every seed (mean over traj frames ${T32_FROM}–${T32_FRAMES})`,
    f_CaF: `Ca²⁺ with >= ${P.need} F⁻ within ${P.cut} pm`,
    f_NaCl: `Na⁺ with >= ${C.need} Cl⁻ within ${C.cut} pm`,
  };
  /** @type {(id: 'precip' | 'control') => Map<number, Record<string, any>>} */
  const byOff = (id) =>
    new Map(rows.filter((r) => r.block === id).map((r) => [Number(r.seed) - T32_SCENES[id].layout, r]));
  const [pr, cr] = [byOff('precip'), byOff('control')];
  const offs = [...new Set([...pr.keys(), ...cr.keys()])].sort((a, b) => a - b);
  if (!offs.length) return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for blocks precip/control' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = offs.map((k) => {
    const [p, c] = [pr.get(k), cr.get(k)];
    const rb = [rowBad(p) && `precip ${rowBad(p)}`, rowBad(c) && `control ${rowBad(c)}`].filter(Boolean).join('; ');
    const mp = rb ? null : t32Fraction(/** @type {any} */ (p), P);
    const mc = rb ? null : t32Fraction(/** @type {any} */ (c), C);
    const err = rb || (mp?.error && `precip ${mp.error}`) || (mc?.error && `control ${mc.error}`) || '';
    const d = err ? null : /** @type {number} */ (mp?.mean) - /** @type {number} */ (mc?.mean);
    const bad = err || (/** @type {number} */ (d) + 1e-12 < T32_MARGIN ? `diff ${fmt(d)} < ${T32_MARGIN}` : '');
    const key = `seed +${k}`;
    metrics[key] = err
      ? 'n/a'
      : `f_CaF:${fmt(mp?.mean)} (final ${fmt(mp?.final)}, ${mp?.n} Ca) f_NaCl:${fmt(mc?.mean)} (final ${fmt(mc?.final)}, ${mc?.n} Na) diff:${fmt(d)} (${mp?.frames} frames)`;
    return { pass: !bad, text: `${key}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[key]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return { pass: passed === lines.length, metrics, expected, detail: lines.map((l) => l.text).join('\n  ') };
}
const run = (/** @type {'precip' | 'control'} */ id) =>
  block(id, { scene: T32_SCENES[id].scene, frames: T32_FRAMES, seed: T32_SEEDS }, { detail: [`traj:${T32_STRIDE}`] });
/** T32 definition: the precipitate and its control over the same six seed offsets. */
export const T32 = {
  id: 'T32',
  kind: /** @type {const} */ ('target'),
  name: 'CaF₂ precipitation vs NaCl control (caf2_precipitate, caf2_control)',
  matrix: [run('precip'), run('control')],
  check: checkT32,
};
