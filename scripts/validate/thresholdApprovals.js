/**
 * Strictness rule and "Approved Threshold Updates" rows of `UPGRADE_TODO.md`
 * (Req 6.1, 19.8, 19.9). Split from thresholds.js.
 * @module scripts/validate/thresholdApprovals
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../toolchain/probe.js';

/** @typedef {import('./thresholds.js').Direction} Direction */
/** @typedef {import('./thresholds.js').Threshold} Threshold */
/** @typedef {import('./thresholds.js').Approval} Approval */

export const UPGRADE_TODO_PATH = join(ROOT, 'UPGRADE_TODO.md');
export const APPROVAL_HEADING = 'Approved Threshold Updates';

/**
 * True when `value` is equal to or stricter than `baseline` in `direction`.
 * @param {Direction} direction @param {number} baseline @param {number} value
 */
export function isAtLeastAsStrict(direction, baseline, value) {
  if (!Number.isFinite(value) || !Number.isFinite(baseline)) return false;
  if (direction === 'min') return value >= baseline;
  if (direction === 'max') return value <= baseline;
  if (direction === 'eq') return value === baseline;
  throw new Error(`unknown direction ${direction}`);
}

/** @param {string} line */
const cells = (line) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
/** @param {string} s */
const num = (s) => {
  const m = String(s)
    .replace(/`/g, '')
    .match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/i);
  return m ? Number(m[0]) : null;
};

/**
 * Rows of every "Approved Threshold Updates" table in `UPGRADE_TODO.md`.
 * Columns are found by header name (case-insensitive): `test`, optional
 * `key`/`metric`, `old`, `new`, `reference`, `maintainer`/`approved by`.
 * Rows without a test id, a numeric new value, or a maintainer are ignored.
 * @param {string} md - Text of `UPGRADE_TODO.md`.
 * @returns {Approval[]}
 */
export function parseApprovals(md) {
  /** @type {Approval[]} */
  const out = [];
  const lines = String(md ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!/^#{1,6}\s/.test(lines[i]) || !lines[i].includes(APPROVAL_HEADING)) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim().startsWith('|')) {
      if (/^#{1,6}\s/.test(lines[j])) break;
      j++;
    }
    if (j >= lines.length || !lines[j].trim().startsWith('|')) continue;
    const head = cells(lines[j]).map((h) => h.toLowerCase());
    const col = (/** @type {RegExp} */ re) => head.findIndex((h) => re.test(h));
    const c = {
      test: col(/^test/),
      key: col(/^(key|metric)/),
      old: col(/^old/),
      val: col(/^new/),
      ref: col(/^ref/),
      who: col(/maintainer|approv/),
    };
    for (j += 1; j < lines.length && lines[j].trim().startsWith('|'); j++) {
      const row = cells(lines[j]);
      if (row.every((x) => /^:?-{3,}:?$/.test(x))) continue;
      const get = (/** @type {number} */ k) => (k >= 0 ? (row[k] ?? '').replace(/`/g, '') : '');
      const value = num(get(c.val));
      const test = get(c.test).trim();
      const maintainer = get(c.who).trim();
      if (!test || value === null || (c.who >= 0 && !maintainer)) continue;
      out.push({
        test,
        key: c.key >= 0 ? get(c.key).trim() || null : null,
        old: num(get(c.old)),
        value,
        reference: get(c.ref).trim(),
        maintainer,
      });
    }
    i = j - 1;
  }
  return out;
}

/**
 * Accept `value` for `record` iff it is equal to or stricter than the frozen
 * `baseline40a8639`, or an approval row for that test (and key, when the row
 * names one) and value exists.
 * @param {Threshold} record @param {number} value
 * @param {string} upgradeTodo - Text of `UPGRADE_TODO.md`.
 * @returns {{ ok: boolean, reason: string, approval?: Approval }}
 */
export function checkThreshold(record, value, upgradeTodo) {
  const { test, key, baseline40a8639: base, direction } = record;
  if (isAtLeastAsStrict(direction, base, value)) return { ok: true, reason: 'not looser' };
  const approval = parseApprovals(upgradeTodo).find(
    (a) => a.test === test && (a.key === null || a.key === key) && a.value === value,
  );
  if (approval) return { ok: true, reason: `approved by ${approval.maintainer}`, approval };
  return {
    ok: false,
    reason: `${test}.${key}: ${value} is looser than ${base} (${direction}) and has no row in "${APPROVAL_HEADING}"`,
  };
}

/**
 * Check every record's current `value`; returns the rejected ones.
 * @param {readonly Threshold[]} records @param {string} upgradeTodo
 * @returns {{ record: Threshold, reason: string }[]}
 */
export function thresholdViolations(records, upgradeTodo) {
  return records
    .map((record) => ({ record, r: checkThreshold(record, record.value, upgradeTodo) }))
    .filter(({ r }) => !r.ok)
    .map(({ record, r }) => ({ record, reason: r.reason }));
}

/** Text of `UPGRADE_TODO.md`, or `''` when it does not exist. */
export function readUpgradeTodo(path = UPGRADE_TODO_PATH) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}
