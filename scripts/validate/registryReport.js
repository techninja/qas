/**
 * Validation_Suite exit code, JSON document and table (split from registry.js).
 * @module scripts/validate/registryReport
 */

/** @typedef {import('./registry.js').TestDef} TestDef */
/** @typedef {import('./registry.js').RunContext} RunContext */
/** @typedef {import('./registry.js').Result} Result */
/** @typedef {import('./registry.js').Kind} Kind */
/** @typedef {import('./registry.js').Seeds} Seeds */
/** @typedef {import('./registry.js').Options} Options */
/** @typedef {import('./registry.js').MatrixRunner} MatrixRunner */

import { checkpointLines, checkpoints } from './registryPhase.js';
export const DEFAULT_CONFIG = 'baseline';

/** 1 iff any Gate_Test failed (Req 7.4, 7.5). @param {Pick<Result, 'kind' | 'pass'>[]} results */
export const exitCode = (results) => (results.some((r) => r.kind === 'gate' && !r.pass) ? 1 : 0);

/** @param {Result[]} results @param {Kind} kind */
const tally = (results, kind) => {
  const of = results.filter((r) => r.kind === kind);
  const passed = of.filter((r) => r.pass).length;
  return { passed, failed: of.length - passed };
};

/**
 * The `--json` document (design "Validation output").
 * @param {Result[]} results
 * @param {{ config?: string | null, promotionCandidates?: string[] }} [meta]
 */
export function buildJson(results, { config = null, promotionCandidates = [] } = {}) {
  return {
    config: config ?? DEFAULT_CONFIG,
    results: results.map(({ id, kind, pass, metrics, expected, detail, phase, secondary }) => ({
      id,
      kind,
      pass,
      metrics,
      expected,
      detail,
      ...(phase !== undefined ? { phase } : {}),
      ...(secondary !== undefined ? { secondary } : {}),
    })),
    gates: tally(results, 'gate'),
    targets: tally(results, 'target'),
    checkpoints: checkpoints(results),
    promotionCandidates: [...promotionCandidates],
  };
}

/**
 * Human-readable table, with the promotion candidates (Req 12.11) last.
 * @param {Result[]} results @param {string[]} [promotionCandidates]
 */
export function formatTable(results, promotionCandidates = []) {
  const fmt = (/** @type {Record<string, unknown>} */ o) =>
    Object.entries(o)
      .map(([k, v]) =>
        k === 'summary'
          ? String(v)
          : typeof v === 'string' && /^[<>=!]/.test(v)
            ? `${k} ${v}`
            : `${k}=${typeof v === 'number' ? +v.toFixed(3) : v}`,
      )
      .join(' ');
  const pad = (/** @type {unknown} */ s, /** @type {number} */ n) => String(s).padEnd(n);
  const rule = '─'.repeat(96);
  const lines = [
    '',
    pad('Test', 8) + pad('Kind', 8) + pad('Pass', 6) + pad('Metric', 40) + 'Expected',
    rule,
  ];
  for (const r of results) {
    lines.push(
      pad(r.id, 8) +
        pad(r.secondary ? `${r.kind}*` : r.kind, 8) +
        pad(r.pass ? '✓' : '✗', 6) +
        pad(fmt(r.metrics), 40) +
        fmt(r.expected),
    );
    if (r.detail) lines.push(`  ${r.detail}`);
  }
  const g = tally(results, 'gate'),
    t = tally(results, 'target');
  lines.push(
    rule,
    `gates ${g.passed}/${g.passed + g.failed} passed, targets ${t.passed}/${t.passed + t.failed} passed`,
  );
  if (results.some((r) => r.secondary))
    lines.push('* secondary target: reported at its checkpoint, not a blocker');
  lines.push(...checkpointLines(results));
  if (promotionCandidates.length)
    lines.push(`promotion candidates: ${promotionCandidates.join(', ')}`);
  lines.push('');
  return lines.join('\n');
}
