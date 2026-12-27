/**
 * Fold verdicts (known-failure "not worse" rules) and the preset × test
 * table (split from fold.js).
 * @module scripts/validate/foldVerdict
 */
import { parseBondTypes } from './parse.js';

/**
 * "Not worse" rules for Baseline_Tests that are accepted known failures under
 * the reference preset. Arguments are the captured stderr of the single run.
 * @type {Record<string, (ref: string, cand: string) => boolean>}
 */
export const KNOWN_FAILURES = {
  // T5 (knallgas reaction): no fewer O–H and no more O–O bonds than the reference.
  T5(ref, cand) {
    const a = parseBondTypes(ref),
      b = parseBondTypes(cand);
    return !!a && !!b && b.oh >= a.oh && b.oo <= a.oo;
  },
};
/**
 * Fold verdict of one candidate preset against the reference: every test that
 * passes under the reference passes, and every reference failure listed in
 * `known` is not worse. A reference failure with no rule is ignored.
 * @param {Record<string, any>} ref - Test id → result for the reference preset.
 * @param {Record<string, any>} cand - Test id → result for the candidate.
 * @returns {{ fold: boolean, regressions: string[] }}
 */
export function verdict(ref, cand, known = KNOWN_FAILURES) {
  const regressions = [];
  for (const [id, r] of Object.entries(ref)) {
    const c = cand[id];
    if (!c) {
      regressions.push(id);
      continue;
    }
    if (r.pass) {
      if (!c.pass) regressions.push(id);
      continue;
    }
    if (c.pass) continue;
    const rule = known[id];
    if (rule && !rule(r.stderr[0] ?? '', c.stderr[0] ?? '')) regressions.push(id);
  }
  return { fold: regressions.length === 0, regressions };
}

/** Plain-text preset × test table. @param {Awaited<ReturnType<typeof import('./fold.js').foldCheck>>} r */
export function formatTable(r, single = null) {
  const ids = Object.keys(r.results[r.reference]);
  const lines = [`preset\t${ids.join('\t')}\tfold`];
  for (const p of r.presets) {
    const row = ids.map((id) => {
      const x = r.results[p][id];
      return `${x.pass ? 'PASS' : 'FAIL'} ${x.metric}`;
    });
    const v = r.verdicts[p];
    lines.push(
      `${p}\t${row.join('\t')}\t${v ? (v.fold ? 'yes' : `no (${v.regressions.join(',')})`) : 'reference'}`,
    );
  }
  if (single) {
    const diffs = [];
    for (const p of r.presets)
      for (const id of ids) {
        const m = r.results[p][id],
          s = single[p]?.[id];
        if (s && (s.pass !== m.pass || s.metric !== m.metric))
          diffs.push(
            `${p} ${id}: matrix ${m.pass ? 'PASS' : 'FAIL'} ${m.metric} | single ${s.pass ? 'PASS' : 'FAIL'} ${s.metric}`,
          );
      }
    lines.push(
      '',
      diffs.length
        ? `matrix vs single-run differences:\n${diffs.join('\n')}`
        : 'matrix and single-run results agree',
    );
  }
  return lines.join('\n');
}
