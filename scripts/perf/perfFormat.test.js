/**
 * Unit tests for the perf harness report formatting (canvas-first-ui task 12.1).
 * **Validates: Requirements 18.1, 18.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDevice,
  formatReport,
  formatTable,
  formatTarget,
  formatValue,
} from './perfFormat.js';

const row = (o) => ({
  id: 'x',
  req: '18.2',
  label: 'render fps',
  unit: 'fps',
  op: '>=',
  target: 60,
  value: 60,
  pass: true,
  note: '',
  ...o,
});

test('formatValue: units, singular frame, missing value', () => {
  assert.equal(formatValue(59.94, 'fps'), '59.9 fps');
  assert.equal(formatValue(0.42, 'ms'), '0.4 ms');
  assert.equal(formatValue(1.25, '%'), '1.3 %');
  assert.equal(formatValue(1, 'frames'), '1 frame');
  assert.equal(formatValue(2, 'frames'), '2 frames');
  assert.equal(formatValue(1.5, 'frames'), '1.5 frames');
  assert.equal(formatValue(null, 'fps'), '—');
  assert.equal(formatValue(NaN, 'ms'), '—');
});

test('formatTarget', () => {
  assert.equal(formatTarget('>=', 60, 'fps'), '≥ 60.0 fps');
  assert.equal(formatTarget('<=', 1, 'frames'), '≤ 1 frame');
  assert.equal(formatTarget('<=', 16.7, 'ms'), '≤ 16.7 ms');
});

test('formatDevice aligns keys under a Reference_Device heading', () => {
  const s = formatDevice({ cpu: 'Apple M1 Pro × 10', viewport: '1024×768' });
  assert.equal(s, 'Reference_Device\n  cpu       Apple M1 Pro × 10\n  viewport  1024×768');
});

test('formatTable: header, aligned columns, FAIL marks, notes under rows', () => {
  const lines = formatTable([
    row({ note: 'p95 17 ms' }),
    row({ label: 'Trap', unit: 'frames', op: '<=', target: 1, value: 2, pass: false }),
  ]).split('\n');
  assert.match(lines[0], /^Budget\s+Req\s+Target\s+Measured\s+Result$/);
  assert.match(lines[1], /^─+/);
  assert.match(lines[2], /^render fps\s+18\.2\s+≥ 60\.0 fps\s+60\.0 fps\s+pass$/);
  assert.equal(lines[3], '    p95 17 ms');
  assert.match(lines[4], /^Trap\s+18\.2\s+≤ 1 frame\s+2 frames\s+FAIL$/);
  assert.equal(lines.length, 5);
  assert.equal(lines[2].indexOf('18.2'), lines[4].indexOf('18.2'));
});

test('formatReport ends with the verdict', () => {
  assert.match(formatReport({ cpu: 'x' }, [row()], true), /all budgets met$/);
  assert.match(
    formatReport({ cpu: 'x' }, [row(), row({ pass: false })], false),
    /1 of 2 budget\(s\) failed$/,
  );
});
