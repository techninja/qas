/**
 * Target_Test promotion candidates (Req 12.11).
 *
 * The Check_Command appends one `{runId, targetResults}` entry per run to
 * `.check/history.json` (see `scripts/check/report.js`). A Target_Test is a
 * promotion candidate iff it passed in each of the `n` (default 3) most
 * recent runs. A test that is absent from one of those runs did not pass it.
 *
 * `promotionCandidates`, `targetResultsOf` and `withCurrentRun` are pure;
 * `readHistory` and `candidatesFromFile` read the history file.
 * @module scripts/validate/promotion
 */
import { readFile } from 'node:fs/promises';
/** Consecutive passing runs needed for promotion. */
export const PROMOTION_RUNS = 3;
/** History file written by the Check_Command, relative to the repo root. */
export const HISTORY_PATH = '.check/history.json';
/** @typedef {{ runId: string, targetResults: Record<string, boolean> }} HistoryEntry */
/**
 * Target_Tests that passed in each of the `n` most recent runs, sorted by id.
 * Fewer than `n` runs yields no candidates.
 * @param {HistoryEntry[]} history - Oldest first.
 * @param {number} [n]
 * @returns {string[]}
 */
export function promotionCandidates(history, n = PROMOTION_RUNS) {
  if (!Array.isArray(history) || n < 1 || history.length < n) return [];
  const recent = history.slice(-n).map((e) => e?.targetResults ?? {});
  return Object.keys(recent[0])
    .filter((id) => recent.every((r) => Object.hasOwn(r, id) && r[id] === true))
    .sort();
}
/**
 * `{id: pass}` for the Target_Test results of one Validation_Suite run.
 * @param {{ id: string, kind: string, pass: boolean }[]} results
 * @returns {Record<string, boolean>}
 */
export function targetResultsOf(results) {
  /** @type {Record<string, boolean>} */
  const out = {};
  for (const r of results ?? []) if (r.kind === 'target') out[r.id] = r.pass === true;
  return out;
}
/**
 * History plus the run in progress. The Check_Command appends the current
 * run only after the validate stage finishes, so the summary of run k counts
 * runs k-2, k-1 and k.
 * @param {HistoryEntry[]} history
 * @param {{ id: string, kind: string, pass: boolean }[]} results
 * @returns {HistoryEntry[]}
 */
export const withCurrentRun = (history, results) => [
  ...history,
  { runId: 'current', targetResults: targetResultsOf(results) },
];
/**
 * Parse a history document; a missing file or bad JSON gives `[]`.
 * @param {string} [path]
 * @returns {Promise<HistoryEntry[]>}
 */
export async function readHistory(path = HISTORY_PATH) {
  try {
    const doc = JSON.parse(await readFile(path, 'utf8'));
    return Array.isArray(doc) ? doc : [];
  } catch {
    return [];
  }
}
/**
 * Promotion candidates for a Validation_Suite run, counting that run.
 * @param {{ id: string, kind: string, pass: boolean }[]} results
 * @param {string} [path]
 * @returns {Promise<string[]>}
 */
export async function candidatesFromFile(results, path = HISTORY_PATH) {
  return promotionCandidates(withCurrentRun(await readHistory(path), results));
}
