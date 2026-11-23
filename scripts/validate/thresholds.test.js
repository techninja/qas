/**
 * Property 7: Threshold strictness rule.
 * For any threshold record and proposed value, the check accepts the value iff
 * it is equal to or stricter than `baseline40a8639` in the record's direction,
 * or an approval row for that test and value exists in `UPGRADE_TODO.md`.
 * **Validates: Requirements 6.1, 19.8**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  THRESHOLDS,
  APPROVAL_HEADING,
  checkThreshold,
  isAtLeastAsStrict,
  parseApprovals,
  readUpgradeTodo,
  threshold,
  thresholdViolations,
} from './thresholds.js';

const TESTS = ['T1', 'T2', 'T3', 'T7', 'T11'];
const KEYS = ['bonds', 'ke_ratio', 'mean_deg.min', 'sigma_deg'];
/** Hundredths keep values exact when written to and read back from markdown. */
const hundredths = (min, max) => fc.integer({ min, max }).map((n) => n / 100);

const recordArb = fc.record({
  test: fc.constantFrom(...TESTS),
  key: fc.constantFrom(...KEYS),
  direction: fc.constantFrom('min', 'max', 'eq'),
  baseline40a8639: hundredths(-10000, 10000),
});

/** A value equal to or stricter than the baseline. */
const stricter = (r, d) =>
  r.direction === 'min'
    ? r.baseline40a8639 + d
    : r.direction === 'max'
      ? r.baseline40a8639 - d
      : r.baseline40a8639;

/** A value looser than the baseline (d > 0); for 'eq' any change is looser. */
const looser = (r, d, up) =>
  r.direction === 'min'
    ? r.baseline40a8639 - d
    : r.direction === 'max'
      ? r.baseline40a8639 + d
      : up
        ? r.baseline40a8639 + d
        : r.baseline40a8639 - d;

/** One approval row; `match` rows copy the record's test/key/value. */
const rowArb = (r, value) =>
  fc.oneof(
    fc.record({
      test: fc.constant(r.test),
      key: fc.constantFrom(r.key, ''),
      newv: fc.constant(String(value)),
      who: fc.constantFrom('alice', 'bob', ''),
    }),
    fc.record({
      test: fc.constantFrom(...TESTS, ''),
      key: fc.constantFrom(...KEYS, ''),
      newv: fc.oneof(
        hundredths(-10000, 10000).map(String),
        fc.constant(String(value)),
        fc.constant('n/a'),
      ),
      who: fc.constantFrom('alice', ''),
    }),
  );

/** Render rows as an approval table, plus a decoy table under another heading. */
function renderMd(rows, decoy, withKey, whoHeader) {
  const head = withKey
    ? ['Test', 'Key', 'Old', 'New', 'Reference', whoHeader]
    : ['Test', 'Old', 'New', 'Reference', whoHeader];
  const line = (c) => `| ${c.join(' | ')} |`;
  const body = (rs) =>
    rs.map((x) =>
      line(
        withKey
          ? [x.test, x.key, '1', x.newv, 'NIST', x.who]
          : [x.test, '1', x.newv, 'NIST', x.who],
      ),
    );
  return [
    '# Upgrade TODO',
    '',
    '## Other Table',
    '',
    line(head),
    line(head.map(() => '---')),
    ...body(decoy),
    '',
    `## ${APPROVAL_HEADING}`,
    '',
    line(head),
    line(head.map(() => '---')),
    ...body(rows),
    '',
  ].join('\n');
}

/** Oracle: does any rendered approval row match the record and value? */
const hasMatch = (rows, r, value, withKey) =>
  rows.some(
    (x) =>
      x.test === r.test &&
      (!withKey || x.key === '' || x.key === r.key) &&
      x.newv !== 'n/a' &&
      Number(x.newv) === value &&
      x.who !== '',
  );

test('Property 7: equal-or-stricter values are always accepted', () => {
  fc.assert(
    fc.property(recordArb, hundredths(0, 10000), fc.string(), (r, d, md) => {
      const v = stricter(r, d);
      assert.equal(isAtLeastAsStrict(r.direction, r.baseline40a8639, v), true);
      assert.equal(checkThreshold(r, v, md).ok, true);
    }),
  );
});

test('Property 7: looser values are accepted iff a matching approval row exists', () => {
  const caseArb = recordArb.chain((r) =>
    fc.tuple(hundredths(1, 10000), fc.boolean()).chain(([d, up]) => {
      const value = looser(r, d, up);
      return fc.record({
        r: fc.constant(r),
        value: fc.constant(value),
        rows: fc.array(rowArb(r, value), { maxLength: 5 }),
        decoy: fc.array(rowArb(r, value), { maxLength: 3 }),
        withKey: fc.boolean(),
        whoHeader: fc.constantFrom('Maintainer', 'Approved by'),
      });
    }),
  );
  fc.assert(
    fc.property(caseArb, ({ r, value, rows, decoy, withKey, whoHeader }) => {
      assert.equal(isAtLeastAsStrict(r.direction, r.baseline40a8639, value), false);
      const md = renderMd(rows, decoy, withKey, whoHeader);
      const res = checkThreshold(r, value, md);
      assert.equal(res.ok, hasMatch(rows, r, value, withKey), `${res.reason}\n${md}`);
      if (res.ok) assert.equal(res.approval?.value, value);
      const bad = thresholdViolations([{ ...r, value }], md);
      assert.equal(bad.length, res.ok ? 0 : 1);
    }),
  );
});

test('parseApprovals ignores tables outside the approval heading', () => {
  const row = { test: 'T1', key: 'bonds', newv: '31', who: 'alice' };
  assert.deepEqual(parseApprovals(renderMd([], [row], true, 'Maintainer')), []);
  const [a] = parseApprovals(renderMd([row], [], true, 'Maintainer'));
  assert.deepEqual(a, {
    test: 'T1',
    key: 'bonds',
    old: 1,
    value: 31,
    reference: 'NIST',
    maintainer: 'alice',
  });
});

test('current THRESHOLDS equal their frozen baseline and are frozen', () => {
  assert.ok(Object.isFrozen(THRESHOLDS));
  for (const r of THRESHOLDS) {
    assert.ok(Object.isFrozen(r), `${r.test}.${r.key} not frozen`);
    assert.equal(r.value, r.baseline40a8639, `${r.test}.${r.key}`);
    assert.equal(threshold(r.test, r.key), r.value);
  }
  assert.throws(() => threshold('T99', 'nope'));
});

test('the real UPGRADE_TODO.md gives no threshold violations', () => {
  assert.deepEqual(thresholdViolations(THRESHOLDS, readUpgradeTodo()), []);
});
