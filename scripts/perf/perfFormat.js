/**
 * Human-readable report of the perf harness (`simFps.js`): the
 * Reference_Device block and the Performance_Budget table. Pure.
 * @module scripts/perf/perfFormat
 */

/** @typedef {import('./perfBudgets.js').BudgetRow} BudgetRow */

const UNIT = { fps: ' fps', ms: ' ms', '%': ' %', frames: ' frame' };

/**
 * `value` with its unit ("60.0 fps", "1 frame", "2 frames"), or "—" when null.
 * @param {number | null} value @param {string} unit
 */
export function formatValue(value, unit) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const v = unit === 'frames' ? String(value) : value.toFixed(1);
  const u = UNIT[unit] ?? ` ${unit}`;
  return `${v}${u}${unit === 'frames' && value !== 1 ? 's' : ''}`;
}

/** "≥ 60.0 fps" / "≤ 1 frame". @param {'>=' | '<='} op @param {number} target @param {string} unit */
export const formatTarget = (op, target, unit) =>
  `${op === '>=' ? '≥' : '≤'} ${formatValue(target, unit)}`;

/**
 * The Reference_Device as aligned "key  value" lines.
 * @param {Record<string, unknown>} device
 */
export function formatDevice(device) {
  const keys = Object.keys(device);
  const w = Math.max(0, ...keys.map((k) => k.length));
  return ['Reference_Device', ...keys.map((k) => `  ${k.padEnd(w)}  ${device[k]}`)].join('\n');
}

/**
 * The budget rows as a fixed-width table, each followed by its note.
 * @param {BudgetRow[]} rows
 */
export function formatTable(rows) {
  const head = ['Budget', 'Req', 'Target', 'Measured', 'Result'];
  const cells = rows.map((r) => [
    r.label,
    r.req,
    formatTarget(r.op, r.target, r.unit),
    formatValue(r.value, r.unit),
    r.pass ? 'pass' : 'FAIL',
  ]);
  const w = head.map((h, i) => Math.max(h.length, ...cells.map((c) => c[i].length)));
  const line = (c) =>
    c
      .map((s, i) => s.padEnd(w[i]))
      .join('  ')
      .trimEnd();
  const out = [line(head), line(w.map((n) => '─'.repeat(n)))];
  cells.forEach((c, i) => {
    out.push(line(c));
    if (rows[i].note) out.push(`    ${rows[i].note}`);
  });
  return out.join('\n');
}

/**
 * The whole report: device block, table, and the verdict line.
 * @param {Record<string, unknown>} device @param {BudgetRow[]} rows @param {boolean} pass
 */
export function formatReport(device, rows, pass) {
  const failed = rows.filter((r) => !r.pass).length;
  const verdict = pass ? 'all budgets met' : `${failed} of ${rows.length} budget(s) failed`;
  return `${formatDevice(device)}\n\n${formatTable(rows)}\n\n${verdict}`;
}
