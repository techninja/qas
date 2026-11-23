/**
 * Check_Report building, serialization, and summary table (Req 3.7, 3.8, 3.11).
 * Also keeps the run history `.check/history.json` that the Validation_Suite
 * reads for promotion candidates (Req 12.11); that part is in `history.js`
 * and re-exported here.
 * Everything except `writeReport`, `readValidateDoc` and `appendHistory` is pure.
 * @module scripts/check/report
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPORT_DIR, REPORT_FILE } from './paths.js';
export { REPORT_DIR, REPORT_FILE, HISTORY_FILE } from './paths.js';
export {
  targetResultsFromValidate,
  appendHistoryEntry,
  readValidateDoc,
  appendHistory,
} from './history.js';
export { formatSummary, printSummary } from './summary.js';

export const REPORT_VERSION = 1;
export const TAIL_LINES = 50;

/**
 * @typedef {'passed' | 'failed' | 'skipped'} StageStatus
 * @typedef {object} StageResult
 * @property {string} name
 * @property {StageStatus} status
 * @property {number} durationS
 * @property {string | string[]} [output] - Captured output (text or lines); only kept for failed stages.
 * @property {string} [skippedBecause] - Name of the failed/skipped dependency.
 * @typedef {object} StageEntry
 * @property {string} name
 * @property {StageStatus} status
 * @property {number} durationS
 * @property {string[]} [tail]
 * @property {string} [skippedBecause]
 * @typedef {{ stages: string[], quick: boolean }} ReportOptions
 * @typedef {object} CheckReport
 * @property {number} version
 * @property {string} startedAt - ISO-8601.
 * @property {number} durationS
 * @property {boolean} ok
 * @property {ReportOptions} options
 * @property {StageEntry[]} stages
 */

/**
 * Split output into lines, dropping the single empty line after a trailing newline.
 * @param {string | string[]} output
 * @returns {string[]}
 */
export function toLines(output) {
  if (Array.isArray(output)) return output;
  if (output === '') return [];
  const lines = output.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * The last min(n, lines) lines of the output.
 * @param {string | string[] | undefined} output
 * @param {number} [n]
 * @returns {string[]}
 */
export function tailLines(output, n = TAIL_LINES) {
  const lines = toLines(output ?? []);
  return n > 0 ? lines.slice(-n) : [];
}

/**
 * One report entry per stage result. Failed stages get `tail`; skipped stages keep `skippedBecause`.
 * @param {StageResult} r
 * @returns {StageEntry}
 */
export function stageEntry(r) {
  /** @type {StageEntry} */
  const entry = { name: r.name, status: r.status, durationS: r.durationS };
  if (r.status === 'failed') entry.tail = tailLines(r.output);
  if (r.status === 'skipped' && r.skippedBecause) entry.skippedBecause = r.skippedBecause;
  return entry;
}

/**
 * Build the Check_Report. `ok` is true only when every stage passed.
 * @param {{ startedAt: string | Date, durationS: number, options?: Partial<ReportOptions>, results: StageResult[] }} input
 * @returns {CheckReport}
 */
export function buildReport({ startedAt, durationS, options = {}, results }) {
  const stages = results.map(stageEntry);
  return {
    version: REPORT_VERSION,
    startedAt: startedAt instanceof Date ? startedAt.toISOString() : startedAt,
    durationS,
    ok: stages.every((s) => s.status === 'passed'),
    options: {
      stages: options.stages?.length ? [...options.stages] : ['all'],
      quick: Boolean(options.quick),
    },
    stages,
  };
}

/**
 * @param {CheckReport} report
 * @returns {string}
 */
export function serializeReport(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}

/**
 * @param {string} text
 * @returns {CheckReport}
 */
export function parseReport(text) {
  const report = JSON.parse(text);
  if (!report || typeof report !== 'object' || !Array.isArray(report.stages)) {
    throw new Error('Invalid Check_Report: missing stages array');
  }
  return report;
}

/**
 * Write the report to `<dir>/report.json` (side effect).
 * @param {CheckReport} report
 * @param {string} [dir]
 * @returns {string} The written path.
 */
export function writeReport(report, dir = REPORT_DIR) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, REPORT_FILE);
  writeFileSync(path, serializeReport(report));
  return path;
}
