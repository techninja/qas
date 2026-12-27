/**
 * Baseline_Tests T7–T11 (split from baseline.js; see it for the case shape).
 * @module scripts/validate/tests/baselineCasesT7T11
 */
import { parseBondSummary } from '../parse.js';
import { T, WATER, angleAt, angleResult, lastFrameAtoms, rng } from './baselineHelpers.js';

/** @typedef {import('./baseline.js').BaselineCase} BaselineCase */

/** @type {BaselineCase[]} */
export const CASES_T7_T11 = [
  {
    id: 'T7',
    name: 'water-angle',
    args: [WATER, '300', '--atoms'],
    expected: `${rng(T.T7, 'mean_deg')}° σ<${T.T7('sigma_deg')}°`,
    check(stdout, stderr) {
      const atoms = lastFrameAtoms(stdout, stderr);
      if (!atoms) return { pass: false, metric: 'no output', expected: this.expected };
      // water_cluster packs H,O,H triplets: O at slots 1, 4, 7, …
      const angles = [];
      for (let i = 0; i < Object.keys(atoms).length; i += 3) {
        const [h1, o, h2] = [atoms[i], atoms[i + 1], atoms[i + 2]];
        if (!h1 || !o || !h2 || o.sym !== 'O') continue;
        const a = angleAt(o, h1, h2);
        if (a !== null) angles.push(a);
      }
      return angleResult('T7', angles, this.expected, 'no angles found');
    },
  },
  {
    id: 'T8',
    name: 'ke-equipartition',
    args: [WATER, '300', '--atoms'],
    expected: `${rng(T.T8, 'ratio_h')}× each`,
    check(stdout, stderr) {
      const atoms = lastFrameAtoms(stdout, stderr);
      if (!atoms) return { pass: false, metric: 'no output', expected: this.expected };
      const mass = { H: 1.008, O: 15.999 },
        ke = { H: 0, O: 0 },
        n = { H: 0, O: 0 };
      for (const a of Object.values(atoms)) {
        if (!(a.sym in mass)) continue;
        ke[a.sym] += 0.5 * mass[a.sym] * (a.vx ** 2 + a.vy ** 2);
        n[a.sym]++;
      }
      const RT = 0.0083144626 * 298;
      const h = n.H ? ke.H / (RT * n.H) : 1,
        o = n.O ? ke.O / (RT * n.O) : 1;
      const t = T.T8,
        pass =
          h >= t('ratio_h.min') &&
          h <= t('ratio_h.max') &&
          o >= t('ratio_o.min') &&
          o <= t('ratio_o.max');
      return { pass, metric: `H=${h.toFixed(2)}× O=${o.toFixed(2)}×`, expected: this.expected };
    },
  },
  {
    id: 'T9',
    name: 'h2f2-reaction',
    args: ['h2_f2', '500', '--spark', '--bonds'],
    expected: `HF>=${T.T9('hf')} FF<=${T.T9('ff')}`,
    check(_stdout, stderr) {
      const c = parseBondSummary(stderr);
      const hf = c.FH ?? c.HF ?? 0,
        ff = c.FF ?? 0;
      return {
        pass: hf >= T.T9('hf') && ff <= T.T9('ff'),
        metric: `HF=${hf} FF=${ff}`,
        expected: this.expected,
      };
    },
  },
  {
    id: 'T10',
    name: 'ch4-geometry',
    args: ['isotope_ch4', '300', '--atoms'],
    expected: `${rng(T.T10, 'mean_deg')}° σ<${T.T10('sigma_deg')}°`,
    check(stdout, stderr) {
      const atoms = lastFrameAtoms(stdout, stderr);
      if (!atoms) return { pass: false, metric: 'no output', expected: this.expected };
      // isotope_ch4: C at slot 0, H at slots 1–4
      const angles = [],
        c = atoms[0];
      if (c && c.sym === 'C') {
        const hs = [1, 2, 3, 4].map((i) => atoms[i]).filter(Boolean);
        for (let i = 0; i < hs.length; i++)
          for (let j = i + 1; j < hs.length; j++) {
            const a = angleAt(c, hs[i], hs[j]);
            if (a !== null) angles.push(a);
          }
      }
      return angleResult('T10', angles, this.expected, 'no angles');
    },
  },
  {
    id: 'T11',
    name: 'peroxide-stable',
    args: ['peroxide_decomp', '300', '--bonds'],
    expected: `OO=${T.T11('oo')} HO>=${T.T11('ho')} at 220K`,
    check(_stdout, stderr) {
      const c = parseBondSummary(stderr);
      const oo = c.OO ?? 0,
        ho = c.HO ?? c.OH ?? 0;
      return {
        pass: oo === T.T11('oo') && ho >= T.T11('ho'),
        metric: `OO=${oo} HO=${ho}`,
        expected: this.expected,
      };
    },
  },
];
