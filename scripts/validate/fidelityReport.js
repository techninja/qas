/**
 * Markdown rendering of a Fidelity_Report sidecar (Req 19.3, 19.7, 20.4).
 * @module scripts/validate/fidelityReport
 */
import { benchSection } from './fidelityBench.js';
/** Short number. @param {unknown} v */
const f = (v) =>
  typeof v !== 'number' || !Number.isFinite(v)
    ? '—'
    : Math.abs(v) !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5)
      ? v.toExponential(3)
      : String(+v.toFixed(4));
const pct = (/** @type {number | null} */ e) =>
  typeof e === 'number' ? `${(e * 100).toFixed(2)}%` : '—';
const res = (/** @type {any} */ r) =>
  r ? `${r.pass ? 'PASS' : 'FAIL'} ${r.metric ?? ''}`.trim().replace(/\|/g, '/') : '—';

/** Words of a metrics object or string. @param {unknown} m */
const words = (m) =>
  (m && typeof m === 'object'
    ? Object.entries(m)
        .map(([k, v]) => `${k}=${typeof v === 'number' ? f(v) : v}`)
        .join(' ')
    : String(m ?? '')
  ).replace(/\|/g, '/');
/** `--phase` sections: budgets, timings, phase Target_Tests, Seed_Sweep. @param {any} s */
function phaseSection(s) {
  const p = s.phase,
    [b, c] = [s.baseline, s.candidate];
  const L = ['', `## Phase ${p.phase}`, ''];
  L.push(...(p.blockers.length ? p.blockers.map((x) => `- ${x}`) : ['- No budget exceeded.']));
  if (p.missingModules.length)
    L.push(`- Phase registry files not present yet: ${p.missingModules.join(', ')}`);
  L.push(
    '',
    `### Timings (single-process \`--bench\`, ${c})`,
    '',
    '| Test | Status | Measured | Budget |',
    '|---|---|---|---|',
  );
  for (const t of p.timings)
    L.push(
      `| ${t.id} | ${t.status === 'measured' ? (t.pass ? 'PASS' : t.budget.approved ? 'EXCEEDED (approved)' : 'EXCEEDED') : t.status} | ${words(t.metrics ?? t.detail ?? '')} | ${t.expected ?? '—'} |`,
    );
  if (p.chargeModelBench) L.push(...benchSection(p.chargeModelBench));
  L.push('', '### Target_Tests', '');
  if (!p.targets.length) L.push(`No Target_Tests registered for phase ${p.phase}.`);
  else {
    L.push(`| Test | ${b} | ${c} |`, '|---|---|---|');
    const r = (/** @type {any} */ x) =>
      `${x.pass ? 'PASS' : 'FAIL'} ${words(x.metrics ?? x.detail)}`.trim();
    for (const t of p.targets)
      L.push(
        `| ${t.id}${t.secondary ? ' (secondary)' : ''} | ${r(t.results[b])} | ${r(t.results[c])} |`,
      );
  }
  L.push(
    '',
    '### Seed_Sweep (grid_fill scenes, seeds +0..+5)',
    '',
    `| Test | ${b} | ${c} |`,
    '|---|---|---|',
  );
  const seeds = (/** @type {any[]} */ rs) =>
    (rs ?? []).map((x) => `${x.seed}${x.pass ? '✓' : '✗'}`).join(' ') || '—';
  for (const id of Object.keys(p.seedSweep[c] ?? {}))
    L.push(`| ${id} | ${seeds(p.seedSweep[b]?.[id])} | ${seeds(p.seedSweep[c][id])} |`);
  return L;
}
/** @param {any} s - Sidecar object written by `fidelity.js`. @returns {string} */
export function renderMarkdown(s) {
  const L = [];
  L.push(
    `# Fidelity_Report: ${s.item} (${s.canonicalItem})`,
    '',
    `Generated ${s.generated} by \`npm run fidelity -- --item ${s.item} --baseline ${s.baseline} --candidate ${s.candidate}${s.phase ? ` --phase ${s.phase.phase}` : ''}\`.`,
    '',
    `- Baseline_Variant: \`${s.baseline}\``,
    `- Candidate_Variant: \`${s.candidate}\``,
    `- Matrix_Sweep: ${s.sweep.cells} cells in one run; rows in \`${s.sweep.jsonlPath}\``,
    `- Reference_Dataset: \`${s.referenceVersion}\`; entries used: ${s.referenceIds.map((x) => `\`${x}\``).join(', ')}`,
    '',
    `## Verdict: **${s.verdict}**`,
    '',
    `- Realism_Gain: ${s.realismGain ? 'yes' : 'no'} (Fidelity_Score ${f(s.score.base)} → ${f(s.score.cand)})`,
    `- Baseline_Tests${s.baselineTests.required.length ? ` + required ${s.baselineTests.required.join(', ')}` : ''} passing: baseline ${s.baselineTests.base}, candidate ${s.baselineTests.cand}`,
    `- Failing: ${s.baselineTests.failing.join(', ') || 'none'}`,
    `- Unapproved Threshold_Updates: ${s.baselineTests.unapproved.join(', ') || 'none'}`,
    `- Missing required tests: ${s.baselineTests.missing.join(', ') || 'none'}`,
  );
  if (s.baselineTests.knownFailures.length)
    L.push(
      `- Known failures not worse than baseline (\`fold.KNOWN_FAILURES\`): ${s.baselineTests.knownFailures.join(', ')}`,
    );
  L.push(
    '',
    '## Realism_Metrics',
    '',
    '| Metric | Reference | Baseline | err | Candidate | err |',
    '|---|---|---|---|---|---|',
  );
  for (const m of s.metrics) {
    const ref = m.refValue === null ? m.note : `${f(m.refValue)} ± ${f(m.uncertainty)} ${m.unit}`;
    L.push(
      `| \`${m.id}\`${m.ref && m.ref !== m.id ? ` (\`${m.ref}\`)` : ''} | ${ref} | ${f(m.baseValue)} | ${pct(m.base)} | ${f(m.candValue)} | ${pct(m.cand)} |`,
    );
  }
  const miss = s.metrics.filter((m) => m.missing?.length);
  if (miss.length)
    L.push(
      '',
      `Not measurable (error counted as 100%): ${miss.map((m) => `\`${m.id}\` (${m.missing.join(', ')})`).join(', ')}.`,
    );
  if (s.unmeasured.length)
    L.push(
      '',
      `Reference entries that affect the item with no simulated metric in this report (table-only quantities, identical for both variants): ${s.unmeasured.length} (${s.unmeasured.slice(0, 12).join(', ')}${s.unmeasured.length > 12 ? ', …' : ''}).`,
    );
  L.push('', '## Baseline_Tests', '', `| Test | ${s.baseline} | ${s.candidate} |`, '|---|---|---|');
  for (const id of Object.keys(s.baselineTests.results.cand))
    L.push(
      `| ${id} | ${res(s.baselineTests.results.base[id])} | ${res(s.baselineTests.results.cand[id])} |`,
    );
  if (s.failingDetails.length) {
    L.push(
      '',
      `## Failing Baseline_Tests (Req 19.7)${s.realismGain ? '' : ' — no Realism_Gain, for information'}`,
      '',
    );
    for (const d of s.failingDetails) {
      const ref = d.reference
        ? `\`${d.reference.id}\` = ${d.reference.value} ${d.reference.unit} (${d.reference.kind}; ${d.reference.citation})`
        : 'no Reference_Dataset entry';
      L.push(
        `- **${d.test}**: measured \`${d.measured}\`; old threshold \`${d.oldThreshold.expected}\`${d.oldThreshold.records.length ? ` (${d.oldThreshold.records.map((r) => `${r.key} ${r.direction} ${r.value}`).join(', ')})` : ''}; contradicted reference ${ref}.`,
      );
      if (d.suggestedUpdates.length)
        L.push(
          `  Suggested Threshold_Update (needs a row in "Approved Threshold Updates" of UPGRADE_TODO.md): ${d.suggestedUpdates.map((u) => `${d.test}.${u.key} ${u.old} → ${u.new}`).join(', ')}; ${d.approved ? 'approved' : 'not approved, previous threshold kept'}.`,
        );
    }
  }
  if (s.phase) L.push(...phaseSection(s));
  L.push('', '## Method', '', ...s.method.map((x) => `- ${x}`), '');
  return L.join('\n');
}
