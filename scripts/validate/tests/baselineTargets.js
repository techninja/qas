/** Baseline-runner Target_Tests split from baseline.js. */
import { WATER } from './baselineHelpers.js';
import {
  T26_FRAMES,
  T26_N_HI,
  T26_N_LO,
  T26_P,
  T26_PAIR,
  T26_RANGE,
  T26_TEMPS,
  brokeOH,
  expectedBreaks,
} from './baselineT26.js';

/** @typedef {{ id: string, name: string, kind?: 'gate' | 'target', args: string[] | string[][],
 * expected: string, check: (stdout: any, stderr: any) => { pass: boolean, metric: string, expected: string } }} BaselineCase */
/** Bind checks so callers may detach them. @param {BaselineCase[]} cs */
const bound = (cs) => cs.map((c) => Object.freeze({ ...c, check: c.check.bind(c) }));

/**
 * Target_Tests that reuse the Baseline_Test runner. T26 is the former T3
 * onset: lowest bath temperature whose `T26_FRAMES`-frame `water_cluster` run
 * has a BROKEN `--events` line for an `H-O` pair (H–H, O–O ignored). Expected:
 * no break below `T26_RANGE[0]` and a break by `T26_RANGE[1]` (Arrhenius,
 * `expectedBreaks` between `T26_N_LO` and `T26_N_HI`). With the reference
 * well that is ~4.8–9.4 kK, so "none" in 500–3500 K passes.
 * @type {readonly BaselineCase[]}
 */
export const TARGETS = bound([
  {
    id: 'T26',
    name: 'water-oh-onset',
    kind: 'target',
    temps: T26_TEMPS,
    args: T26_TEMPS.map((t) => [WATER, String(T26_FRAMES), '--bath', String(t), '--events']),
    expected: `first ${T26_PAIR} break ${T26_RANGE.map((t) => Math.round(t)).join('–')}K or none ≤ ${T26_TEMPS.at(-1)}K (${T26_FRAMES} frames, Arrhenius n=${T26_N_LO}…${T26_N_HI})`,
    /** @param {string[]} _stdouts @param {string[]} stderrs - One per temperature, in `temps` order. */
    check(_stdouts, stderrs) {
      const i = (stderrs ?? []).findIndex((s) => brokeOH(s));
      const k = i < 0 ? null : T26_TEMPS[i];
      const [lo, hi] = T26_RANGE;
      const pass = k === null ? T26_TEMPS.at(-1) < hi : k >= lo && k <= hi;
      const n = k === null ? null : expectedBreaks(k, T26_P);
      return {
        pass,
        metric: `first_break=${k ?? 'none'}K${n === null ? '' : ` n_expected=${n.toExponential(1)}`}`,
        expected: this.expected,
      };
    },
  },
]);
