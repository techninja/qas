/**
 * Run history `.check/history.json` that the Validation_Suite reads for
 * promotion candidates (Req 12.11). Split from report.js.
 * `readValidateDoc` and `appendHistory` have file side effects; the rest is pure.
 * @module scripts/check/history
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPORT_DIR, HISTORY_FILE } from './paths.js';

/** @typedef {import('../validate/promotion.js').HistoryEntry} HistoryEntry */
/**
 * `{id: pass}` for the Target_Tests in a Validation_Suite JSON document.
 * @param {{ results?: { id: string, kind: string, pass: boolean }[] } | null | undefined} doc
 * @returns {Record<string, boolean>}
 */
export function targetResultsFromValidate(doc) {
  /** @type {Record<string, boolean>} */
  const out = {};
  for (const r of doc?.results ?? []) if (r?.kind === 'target') out[r.id] = r.pass === true;
  return out;
}
/**
 * History with this run appended. A run without Target_Test results (the
 * validate stage did not run, or ran with `--gates-only`) is not a run for
 * promotion purposes, so the history is returned unchanged.
 * @param {unknown} history - Parsed history document; anything but an array counts as empty.
 * @param {{ runId: string, targetResults: Record<string, boolean> }} entry
 * @returns {HistoryEntry[]}
 */
export function appendHistoryEntry(history, { runId, targetResults }) {
  const prev = Array.isArray(history) ? history : [];
  if (!Object.keys(targetResults).length) return prev;
  return [...prev, { runId, targetResults: { ...targetResults } }];
}
/**
 * Read the Validation_Suite JSON written during this run (side effect: file
 * read). Returns null if the validate stage did not run, or the file is
 * missing, unparsable, or older than `since` (left over from an earlier run).
 * @param {string} path
 * @param {{ ran: boolean, since: Date }} opts
 */
export function readValidateDoc(path, { ran, since }) {
  if (!ran) return null;
  try {
    // Some Linux filesystems report mtimes below a just-captured JS timestamp
    // by one resolution tick. A previous check run is much older than 1 s.
    if (statSync(path).mtimeMs < since.getTime() - 1000) return null;
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}
/**
 * Append `{runId, targetResults}` to `<dir>/history.json` (side effect).
 * An unreadable history file starts a new history.
 * @param {{ runId: string, targetResults: Record<string, boolean> }} entry
 * @param {string} [dir]
 * @returns {boolean} Whether an entry was written.
 */
export function appendHistory(entry, dir = REPORT_DIR) {
  const path = join(dir, HISTORY_FILE);
  let prev = [];
  try {
    prev = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    prev = [];
  }
  const next = appendHistoryEntry(prev, entry);
  if (next.length === (Array.isArray(prev) ? prev.length : 0)) return false;
  mkdirSync(dir, { recursive: true });
  writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
  return true;
}
