/**
 * The verdict of a Phase B half-life Target_Test case (subatomic-expansion
 * task 3.15): the pooled account of its runs (`subBRuns.js`) fitted against
 * the Nuclide_Table (`subBFit.js`), with its metrics and its report line.
 *
 * A case passes when its fitted half-life is in the 3σ binomial band, it
 * pooled at least `MIN_ATOMS` atoms, every run ran at the one clock `s`, no
 * log lost an event or applied an EC to an atom with no electron, and the
 * accounting explained every atom. The share of the table's main branch is
 * measured against its 3σ band too; the caller decides whether it counts.
 * @module scripts/validate/tests/subBJudge
 */
import { branchCheck, fitHalfLife, tableEntry } from './subBFit.js';

/** The fewest pooled atoms a fit accepts (Property 12's scene size). */
export const MIN_ATOMS = 1000;

/** `x` to `d` significant digits, a number for the metrics. @param {number} x */
export const g = (x, d = 4) => (Number.isFinite(x) ? +x.toPrecision(d) : x);
/** `x` to `d` significant digits, as text for the report. @param {number} x */
const p = (x, d = 4) => (Number.isFinite(x) ? x.toPrecision(d) : String(x));

/**
 * Judge case `c` from its pooled runs `r` at clock `s`:
 * `{ pass, br, metrics, expected, detail }`, `br` the branch check.
 * @param {any} c @param {any} r @param {number} s
 */
export function judge(c, r, s) {
  const k = c.name;
  const t = tableEntry(c.target.z, c.target.n);
  if (!t) return { pass: false, metrics: {}, expected: {}, detail: `${k}: no table half-life` };
  const fit = fitHalfLife(r, t.halfLifeS, s);
  const br = branchCheck(r.modes, r.decays, t.mode, t.branch);
  const clean = r.lost === 0 && r.anomalies === 0 && r.scales.length === 1 && r.scales[0] === s;
  const pass = fit.pass && clean && r.atoms >= MIN_ATOMS;
  const metrics = {
    [`${k}_fit_s`]: g(fit.fitS),
    [`${k}_z`]: g(fit.z, 3),
    [`${k}_atoms`]: r.atoms,
    [`${k}_decays`]: r.decays,
    [`${k}_${br.mode}_share`]: g(br.f),
  };
  const band = `${p(fit.band[0])}–${p(fit.band[1])} s`;
  const modes = Object.entries(r.modes)
    .map(([m, n]) => `${m} ${n}`)
    .join(', ');
  const detail =
    `${k} (${t.tier}, t½ ${t.text} = ${p(t.halfLifeS, 6)} s): ${c.scene}, clock ${p(s)}, ` +
    `${r.runs} seeds from ${c.seeds[0]} × ${c.frames} frames, ${r.atoms} atoms, ` +
    `${r.decays} decays (${modes}), ${r.censored} censored, ${r.exposure} atom-frames; ` +
    `fitted t½ ${p(fit.fitS)} s = ${p(fit.shownFrames)} frames shown ` +
    `(ratio ${p(fit.fitS / t.halfLifeS)}, z ${p(fit.z, 3)}), 3σ band ${band}; ` +
    `${br.mode} share ${p(br.f)} vs ${p(br.p)} (z ${p(br.z, 3)}); ` +
    `lost ${r.lost}, anomalies ${r.anomalies}; ${p(r.seconds, 3)} s → ${pass ? 'ok' : 'FAIL'}`;
  const expected = { [`${k}_half_life_s`]: `${p(t.halfLifeS)} (band ${band})` };
  return { pass, br, metrics, expected, detail };
}

/**
 * One Target_Test result from its case verdicts, timed from `t0` (ms).
 * @param {{ pass: boolean, metrics: object, expected: object, detail: string }[]} parts
 * @param {number} t0
 */
export function combine(parts, t0) {
  const seconds = g((performance.now() - t0) / 1000, 3);
  const cases = `${parts.filter((x) => x.pass).length}/${parts.length}`;
  return {
    pass: parts.every((x) => x.pass),
    metrics: Object.assign({ cases, seconds }, ...parts.map((x) => x.metrics)),
    expected: Object.assign({}, ...parts.map((x) => x.expected)),
    detail: parts.map((x) => x.detail).join('\n  '),
  };
}
