/**
 * Baseline_Tests T1–T5 (split from baseline.js; see it for the case shape).
 * @module scripts/validate/tests/baselineCasesT1T5
 */
import { parseBondTypes, parseTSV } from '../parse.js';
import { isCorrectionCandidate } from '../metricsStats.js';
import { KNALL, T, WATER, broke } from './baselineHelpers.js';
import { T3_DEF, fmtBand, parseProfile, profileWell, refEntry } from './baselineT3.js';

/** @typedef {import('./baseline.js').BaselineCase} BaselineCase */

/** @type {BaselineCase[]} */
export const CASES_T1_T5 = [
  {
    id: 'T1',
    name: 'water-stable-298K',
    args: [WATER, '600'],
    expected: `bonds=${T.T1('bonds')} ke<${T.T1('ke_ratio')} break=false`,
    check(stdout) {
      const rows = parseTSV(stdout);
      if (!rows.length) return { pass: false, metric: 'no output', expected: this.expected };
      const bonds = +rows.at(-1).bonds,
        ke = +rows.at(-1).ke_ratio,
        anyBreak = broke(rows);
      const pass = bonds === T.T1('bonds') && ke < T.T1('ke_ratio') && !anyBreak;
      return {
        pass,
        metric: `bonds=${bonds} ke=${ke.toFixed(2)} break=${anyBreak}`,
        expected: this.expected,
      };
    },
  },
  {
    id: 'T2',
    name: 'water-stable-600K',
    args: [WATER, '300', '--bath', '600'],
    expected: `bonds>=${T.T2('bonds')} ke<${T.T2('ke_ratio')}`,
    check(stdout) {
      const rows = parseTSV(stdout);
      if (!rows.length) return { pass: false, metric: 'no output', expected: this.expected };
      const bonds = +rows.at(-1).bonds,
        ke = +rows.at(-1).ke_ratio;
      const pass = bonds >= T.T2('bonds') && ke < T.T2('ke_ratio');
      return { pass, metric: `bonds=${bonds} ke=${ke.toFixed(2)}`, expected: this.expected };
    },
  },
  {
    id: 'T3',
    name: 'oh-bond-energetics',
    direct: true,
    args: ['--pair-profile', 'H,O'],
    expected: `D_e ${fmtBand(refEntry(T3_DEF.refs.D), 'kJ/mol')}, r_e ${fmtBand(refEntry(T3_DEF.refs.r), 'pm')}`,
    /**
     * D_e and r_e of the two-atom H–O profile against the reference entries,
     * within uncertainty + 5 % (`isCorrectionCandidate`).
     * @param {string} stdout - `qas_sim --pair-profile H,O` output.
     */
    check(stdout) {
      const w = profileWell(parseProfile(stdout));
      if (!w) return { pass: false, metric: 'no profile', expected: this.expected };
      const D = refEntry(T3_DEF.refs.D),
        r = refEntry(T3_DEF.refs.r);
      const pass =
        !isCorrectionCandidate(w.De, D.value, D.uncertainty) &&
        !isCorrectionCandidate(w.re, r.value, r.uncertainty);
      return {
        pass,
        metric: `D_e=${w.De.toFixed(2)}kJ/mol r_e=${w.re.toFixed(1)}pm pe_well=${w.peWell.toFixed(2)}kJ/mol`,
        expected: this.expected,
      };
    },
  },
  {
    id: 'T4',
    name: 'knallgas-prespark',
    args: [KNALL, '30'],
    expected: `bonds=${T.T4('bonds')} break=false`,
    check(stdout) {
      const rows = parseTSV(stdout);
      if (!rows.length) return { pass: false, metric: 'no output', expected: this.expected };
      const bonds = +rows.at(-1).bonds,
        anyBreak = broke(rows);
      const pass = bonds === T.T4('bonds') && !anyBreak;
      return { pass, metric: `bonds=${bonds} break=${anyBreak}`, expected: this.expected };
    },
  },
  {
    id: 'T5',
    name: 'knallgas-reaction',
    args: [KNALL, '3000', '--spark', '--reaction'],
    expected: `oh>=${T.T5('oh')} oo<=${T.T5('oo')}`,
    check(_stdout, stderr) {
      const bt = parseBondTypes(stderr);
      if (!bt) return { pass: false, metric: 'no bond-type summary', expected: this.expected };
      const pass = bt.oh >= T.T5('oh') && bt.oo <= T.T5('oo');
      return { pass, metric: `oh=${bt.oh} oo=${bt.oo} hh=${bt.hh}`, expected: this.expected };
    },
  },
];
