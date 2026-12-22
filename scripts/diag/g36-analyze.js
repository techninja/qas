#!/usr/bin/env node
/**
 * G36 diagnosis summary (realism-expansion task 3.15).
 *
 *   node scripts/diag/g36-analyze.js .check/sweeps/diag-g36-<ts>.jsonl [fromFrame=1000]
 *
 * Reads the `traj` detail of each `water_liquid` row, keeps frames ≥ fromFrame,
 * and prints per preset (seeds pooled):
 * - g_OO with 5 pm bins: `rdfFirstPeak` (the `g1` Fidelity metric), the
 *   maximum in 230–400 pm and its height, g at 262/282/302/317 pm;
 * - `waterRdfs` (2 pm bins): g_OO fitted peak, height, first minimum,
 *   coordination number; intermolecular g_OH peak (the H···O contact);
 * - nearest intermolecular H···O distance per H (median, p10, p90, fraction
 *   < 250 pm) and nearest O···O per O (median);
 * - mean intramolecular O–H, H–O–H angle, fraction of O with two H < 125 pm.
 * Molecules: each H belongs to its nearest O. Then the 5 pm g_OO curves.
 * Diagnostic only.
 */
import { readFileSync } from 'node:fs';
import { rdf, rdfFirstPeak, waterRdfs } from '../validate/metricsRdf.js';
import { micDist, micVec } from '../validate/metrics.js';

const [path, from = '1000'] = process.argv.slice(2);
if (!path) {
  console.error('usage: g36-analyze.js <sweep.jsonl> [fromFrame]');
  process.exit(1);
}
const BOX = /** @type {[number, number, number]} */ ([1564, 1564, 1564]);
const rows = readFileSync(path, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l));
/** @param {any} f */
const atomsOf = (f) =>
  f.i.map((/** @type {number} */ i, /** @type {number} */ k) => ({
    i,
    el: f.el[k],
    x: f.pos[3 * k],
    y: f.pos[3 * k + 1],
    z: f.pos[3 * k + 2],
  }));
const q = (/** @type {number[]} */ a, /** @type {number} */ p) =>
  [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];
const mean = (/** @type {number[]} */ a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const f1 = (/** @type {number | null | undefined} */ x, d = 1) =>
  x === null || x === undefined ? '-' : x.toFixed(d);
/** @type {Map<string, any[][]>} */
const byPreset = new Map();
for (const r of rows) {
  const fs = (r.traj?.frames ?? []).filter((/** @type {any} */ f) => f.frame >= Number(from));
  byPreset.set(r.preset, [...(byPreset.get(r.preset) ?? []), ...fs.map(atomsOf)]);
}
/** Nearest-O assignment, H···O / O···O nearest distances, intramolecular geometry. */
function contacts(/** @type {any[][]} */ frames) {
  const s = { hoNear: [], ooNear: [], rOH: [], hoh: [], intact: 0, nO: 0, molFrames: [] };
  for (const atoms of frames) {
    const Os = atoms.filter((a) => a.el === 'O'),
      Hs = atoms.filter((a) => a.el === 'H');
    /** @type {Map<number, number>} */ const own = new Map();
    for (const h of Hs) {
      const ds = Os.map((o) => micDist(h, o, BOX));
      const k = ds.indexOf(Math.min(...ds));
      own.set(h.i, Os[k].i);
      s.rOH.push(ds[k]);
      s.hoNear.push(Math.min(...ds.filter((_, j) => j !== k)));
    }
    for (const o of Os) {
      s.nO++;
      const hs = Hs.filter((h) => micDist(h, o, BOX) < 125);
      if (hs.length === 2) {
        s.intact++;
        const [u, v] = hs.map((h) => micVec(o, h, BOX));
        const c = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v));
        s.hoh.push((Math.acos(c) * 180) / Math.PI);
      }
      s.ooNear.push(Math.min(...Os.filter((p) => p !== o).map((p) => micDist(o, p, BOX))));
    }
    s.molFrames.push(atoms.map((a) => ({ ...a, mol: a.el === 'O' ? a.i : own.get(a.i) })));
  }
  return /** @type {any} */ (s);
}
const cols =
  'preset nfr g1_pk gOO5_pk gOO5_h g@262 g@282 g@302 g@317 gOO_pk gOO_h gOO_min nOO ' +
  'gOH_pk gOH_h HO_med HO_p10 HO_p90 HO<250 OO_nn_med rOH HOH intact';
console.log(cols.split(' ').join('\t'));
/** @type {string[]} */ const curves = [];
for (const [preset, frames] of byPreset) {
  const s = contacts(frames);
  const w = waterRdfs(s.molFrames, BOX);
  // 5 pm bins: the 2 pm fit can latch onto a single noisy bin above 1 when
  // the first peak is low and broad, so also report the 5 pm maximum.
  const g5 = rdf(s.molFrames, 'O', 'O', BOX, { dr: 5 });
  let k5 = -1;
  g5.r.forEach((r, k) => {
    if (r > 230 && r < 400 && (k5 < 0 || g5.g[k] > g5.g[k5])) k5 = k;
  });
  const gAt = (/** @type {number} */ r) => f1(g5.g[Math.floor(r / 5)], 2);
  curves.push(
    `${preset}\t${g5.g
      .slice(44, 90)
      .map((x) => x.toFixed(2))
      .join(' ')}`,
  );
  const hb = s.hoNear.filter((/** @type {number} */ d) => d < 250).length / (s.hoNear.length || 1);
  const out = [preset, frames.length, f1(rdfFirstPeak(g5)), f1(g5.r[k5]), f1(g5.g[k5], 2)];
  out.push(gAt(262), gAt(282), gAt(302), gAt(317));
  out.push(f1(w.OO.peak?.r), f1(w.OO.peak?.g, 2), f1(w.OO.min?.r), f1(w.OO.cn, 2));
  out.push(f1(w.OH.peak?.r), f1(w.OH.peak?.g, 2));
  out.push(f1(q(s.hoNear, 0.5)), f1(q(s.hoNear, 0.1)), f1(q(s.hoNear, 0.9)), f1(hb, 3));
  out.push(f1(q(s.ooNear, 0.5)), f1(mean(s.rOH)), f1(mean(s.hoh)), f1(s.intact / (s.nO || 1), 3));
  console.log(out.join('\t'));
}
console.log('\n# g_OO, 5 pm bins, r = 222.5 … 447.5 pm');
for (const c of curves) console.log(c);
