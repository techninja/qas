/**
 * `UPGRADE_TODO.md` texts for unit tests: the five task 5.40 `definition`
 * rows approved, and none. Tests inject these instead of reading the repo
 * file, so they cover the approved and the unapproved definitions whatever
 * the repo approves (the pattern of `phaseB.test.js` for T44).
 * @module scripts/validate/tests/approvalFixture
 */
/** @param {[string, number][]} rows `[test, window in frames]` */
export const approvalMd = (rows) =>
  [
    '### Approved Threshold Updates',
    '',
    '| Test | Key | Old | New | Reference | Approved by |',
    '|---|---|---|---|---|---|',
    ...rows.map(
      ([id, v]) => `| ${id} | definition | old | \`${v}\` frames | derivation | maintainer |`,
    ),
    '',
  ].join('\n');
/** The task 5.40 rows: T5 40000, T9 6000, T24 40000, T29 20000, T21 0. */
export const APPROVED_540 = approvalMd([
  ['T5', 40000],
  ['T9', 6000],
  ['T24', 40000],
  ['T29', 20000],
  ['T21', 0],
]);
/** No approval rows: every test keeps its old definition. */
export const NO_APPROVALS = '';
