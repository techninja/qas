/**
 * Property 5: Check_Report round trip with bounded tail.
 * **Validates: Requirements 3.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  TAIL_LINES,
  buildReport,
  formatSummary,
  parseReport,
  serializeReport,
  tailLines,
  toLines,
} from './report.js';

/** A single output line: no line terminators. */
const lineArb = fc.string({ maxLength: 20 }).map((s) => s.replace(/[\r\n]/g, ''));

/** n-line output as both the line array and a newline-terminated text form. */
const outputArb = fc.array(lineArb, { maxLength: 120 }).chain((lines) =>
  fc.record({
    lines: fc.constant(lines),
    asText: fc.boolean(),
  }),
);

const resultArb = fc.record({
  name: fc.string({ minLength: 1, maxLength: 12 }),
  status: fc.constantFrom('passed', 'failed', 'skipped'),
  durationS: fc.double({ min: 0, max: 1e4, noNaN: true }).map((d) => d + 0),
  out: outputArb,
  skippedBecause: fc.option(fc.string({ minLength: 1, maxLength: 12 }), { nil: undefined }),
});

/** @param {string[]} lines @param {boolean} asText */
const render = (lines, asText) => (asText ? lines.map((l) => `${l}\n`).join('') : lines);

test('Property 5: Check_Report round trip with bounded tail', () => {
  fc.assert(
    fc.property(fc.array(resultArb, { maxLength: 10 }), fc.boolean(), (specs, quick) => {
      const results = specs.map((s) => ({
        name: s.name,
        status: s.status,
        durationS: s.durationS,
        output: render(s.out.lines, s.out.asText),
        skippedBecause: s.skippedBecause,
      }));
      const report = buildReport({
        startedAt: new Date(0),
        durationS: 1.5,
        options: { quick },
        results,
      });
      const parsed = parseReport(serializeReport(report));

      assert.equal(parsed.stages.length, specs.length);
      specs.forEach((s, i) => {
        const entry = parsed.stages[i];
        assert.equal(entry.name, s.name);
        assert.equal(entry.status, s.status);
        assert.equal(entry.durationS, s.durationS);
        if (s.status === 'failed') {
          const n = s.out.lines.length;
          assert.deepEqual(entry.tail, s.out.lines.slice(n - Math.min(TAIL_LINES, n)));
          assert.ok(entry.tail.length <= TAIL_LINES);
        } else {
          assert.equal(entry.tail, undefined);
        }
      });
      assert.equal(
        parsed.ok,
        specs.every((s) => s.status === 'passed'),
      );
      assert.deepEqual(parsed, report);
    }),
    { numRuns: 200 },
  );
});

test('toLines drops only the empty line after a trailing newline', () => {
  assert.deepEqual(toLines(''), []);
  assert.deepEqual(toLines('a\nb\n'), ['a', 'b']);
  assert.deepEqual(toLines('a\r\nb'), ['a', 'b']);
  assert.deepEqual(toLines('a\n\n'), ['a', '']);
});

test('tailLines keeps the last 50 lines of a 60-line output', () => {
  const text = Array.from({ length: 60 }, (_, i) => `l${i}`).join('\n');
  const tail = tailLines(text);
  assert.equal(tail.length, 50);
  assert.equal(tail[0], 'l10');
  assert.equal(tail[49], 'l59');
  assert.deepEqual(tailLines(undefined), []);
});

test('skipped stages keep skippedBecause and appear in the summary', () => {
  const report = buildReport({
    startedAt: '2024-01-01T00:00:00.000Z',
    durationS: 3,
    results: [
      { name: 'lint', status: 'failed', durationS: 1, output: 'boom\n' },
      { name: 'unit', status: 'skipped', durationS: 0, skippedBecause: 'lint' },
    ],
  });
  assert.equal(report.ok, false);
  assert.deepEqual(report.options, { stages: ['all'], quick: false });
  assert.deepEqual(report.stages[0].tail, ['boom']);
  assert.equal(report.stages[1].skippedBecause, 'lint');
  const summary = formatSummary(report);
  assert.match(summary, /needs lint/);
  assert.match(summary, /FAILED in 3\.0 s$/);
});
