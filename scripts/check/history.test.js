/**
 * Unit tests for the Check_Command run history (`.check/history.json`).
 * **Validates: Requirements 12.11**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../check.js';
import { appendHistory, appendHistoryEntry, targetResultsFromValidate } from './report.js';

const DOC = {
  results: [
    { id: 'T1', kind: 'gate', pass: true },
    { id: 'T12', kind: 'target', pass: true },
    { id: 'T13', kind: 'target', pass: false },
  ],
};

test('targetResultsFromValidate keeps only Target_Tests', () => {
  assert.deepEqual(targetResultsFromValidate(DOC), { T12: true, T13: false });
  assert.deepEqual(targetResultsFromValidate(null), {});
});

test('appendHistoryEntry appends, and skips runs without target results', () => {
  const e = { runId: 'r1', targetResults: { T12: true } };
  assert.deepEqual(appendHistoryEntry([], e), [e]);
  assert.deepEqual(appendHistoryEntry({ bad: 1 }, e), [e]);
  const prev = [e];
  assert.equal(appendHistoryEntry(prev, { runId: 'r2', targetResults: {} }), prev);
});

test('appendHistory writes history.json and keeps earlier entries', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qas-hist-'));
  try {
    assert.equal(appendHistory({ runId: 'a', targetResults: { T12: true } }, dir), true);
    assert.equal(appendHistory({ runId: 'b', targetResults: {} }, dir), false);
    assert.equal(appendHistory({ runId: 'c', targetResults: { T12: false } }, dir), true);
    const hist = JSON.parse(readFileSync(join(dir, 'history.json'), 'utf8'));
    assert.deepEqual(
      hist.map((h) => h.runId),
      ['a', 'c'],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** Run check `main` with only a fake validate stage that optionally writes the JSON. */
async function runCheck(dir, { writeDoc }) {
  const validateJson = join(dir, 'validate.json');
  const stages = [{ name: 'validate', deps: [], cmd: () => ['node', 'x'] }];
  const spawn = async () => {
    if (writeDoc) writeFileSync(validateJson, JSON.stringify(DOC));
    return { ok: true, lines: [] };
  };
  await main([], { spawn, log: () => {}, error: () => {}, reportDir: dir, stages, validateJson });
  try {
    return JSON.parse(readFileSync(join(dir, 'history.json'), 'utf8'));
  } catch {
    return null;
  }
}

test("check main appends this run's target results to the history", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qas-hist-'));
  try {
    const hist = await runCheck(dir, { writeDoc: true });
    assert.equal(hist.length, 1);
    assert.deepEqual(hist[0].targetResults, { T12: true, T13: false });
    assert.match(hist[0].runId, /^\d{4}-\d\d-\d\dT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check main ignores a validate.json left over from an earlier run', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qas-hist-'));
  try {
    const validateJson = join(dir, 'validate.json');
    writeFileSync(validateJson, JSON.stringify(DOC));
    utimesSync(validateJson, new Date(0), new Date(0));
    assert.equal(await runCheck(dir, { writeDoc: false }), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
