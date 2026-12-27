#!/usr/bin/env node
/** Final Size_Record plus checkpoint-8 File_Size_Gate. */
import { buildReport, writeReport } from './measure.js';
import { finish, MINUTE, run } from './runner.js';

const signed = (value) => (value === null ? 'new' : `${value >= 0 ? '+' : ''}${value}`);
const growth = (value) =>
  value ? `${signed(value.bytes)} B / ${signed(value.gzip)} B gzip` : 'new';

await finish(() => {
  const report = buildReport();
  console.log('\nSize_Record (current; growth since checkpoint 8 / checkpoint 12)');
  for (const row of report.records)
    console.log(
      `${row.path}: ${row.current.bytes} B / ${row.current.gzip} B gzip; ` +
        `${growth(row.sinceCheckpoint8)}; ${growth(row.sinceCheckpoint12)}`,
    );
  const { wasm, lazyPageData, bytes, flags } = report.ceilings;
  console.log(
    `Size_Ceilings: Wasm ${wasm}/${bytes} B gzip; Lazy_Page_Data ${lazyPageData}/${bytes} B gzip`,
  );
  if (flags.length) console.warn(`soft size flag(s): ${flags.join(', ')}`);

  const counts = Object.fromEntries(
    ['code', 'test', 'doc'].map((kind) => [
      kind,
      report.fileGate.files.filter((file) => file.kind === kind).length,
    ]),
  );
  console.log(
    `File_Size_Gate since ${report.fileGate.since}: ${counts.code} code, ` +
      `${counts.test} tests, ${counts.doc} docs; ${report.fileGate.violations.length} violation(s)`,
  );
  for (const file of report.fileGate.violations)
    console.error(`${file.path}: ${file.lines} lines (limit ${file.limit})`);
  console.log(`Report: ${writeReport(report)}`);

  for (const scope of ['code', 'tests', 'docs'])
    run(['node', 'scripts/check/specScope.js', scope], {
      label: `whole-tree File_Size_Gate: ${scope}`,
      timeoutMs: 10 * MINUTE,
    });
  if (report.fileGate.violations.length)
    throw new Error(
      `${report.fileGate.violations.length} checkpoint file(s) exceed their line limit`,
    );
});
