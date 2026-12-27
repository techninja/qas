/**
 * Check_Report summary table (Req 3.8). Split from report.js.
 * @module scripts/check/summary
 */

/** @typedef {import('./report.js').CheckReport} CheckReport */

/**
 * Summary table with one row per stage, plus a total line.
 * @param {CheckReport} report
 * @returns {string}
 */
export function formatSummary(report) {
  const header = ['Stage', 'Status', 'Time (s)', 'Note'];
  const rows = report.stages.map((s) => [
    s.name,
    s.status.toUpperCase(),
    s.durationS.toFixed(1),
    s.status === 'skipped' && s.skippedBecause ? `needs ${s.skippedBecause}` : '',
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (/** @type {string[]} */ cells) =>
    cells
      .map((c, i) => (i === 2 ? c.padStart(widths[i]) : c.padEnd(widths[i])))
      .join('  ')
      .trimEnd();
  const rule = widths.map((w) => '-'.repeat(w)).join('  ');
  const verdict = report.ok ? 'PASSED' : 'FAILED';
  const total = `${verdict} in ${report.durationS.toFixed(1)} s`;
  return [line(header), rule, ...rows.map(line), rule, total].join('\n');
}

/**
 * Print the summary table to stdout.
 * @param {CheckReport} report
 * @param {(s: string) => void} [log]
 */
export function printSummary(report, log = console.log) {
  log(formatSummary(report));
}
