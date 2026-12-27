/**
 * The committed Full_Tier (subatomic-expansion task 11.1, Req 26.1–26.6,
 * 27.1, 7.5, 7.6): the blob, its include and the Nuclide_Page_Data are the
 * generated projections of the committed JSON, the JSON passes its checks
 * and agrees with the Detailed_Tier, the iodine and hydrogen entries are the
 * NUBASE2020 ones, each kind of defect is reported with the entry name, and
 * every file is within its size budget.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fullOutputs } from './fullTier.js';
import { validateFull } from './fullValidate.js';
import { JSON_PATH } from './sources.js';
import { FULL_BIN_PATH, FULL_INC_PATH, FULL_JSON_PATH, FULL_PAGE_PATH } from './sourcesFull.js';

const text = readFileSync(FULL_JSON_PATH, 'utf8');
const fresh = () => JSON.parse(text);
const detailed = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
const row = (/** @type {any} */ doc, /** @type {string} */ name) =>
  doc.nuclides.find((/** @type {any[]} */ r) => r[3] === name);

test('the committed files are generated from the committed JSON, which passes its checks', () => {
  const doc = fresh();
  assert.deepEqual(validateFull(doc, detailed), []);
  const out = fullOutputs(doc, detailed);
  assert.ok(readFileSync(FULL_BIN_PATH).equals(out.bin));
  assert.equal(readFileSync(FULL_INC_PATH, 'utf8'), out.inc);
  assert.equal(readFileSync(FULL_PAGE_PATH, 'utf8'), out.page);
  assert.equal(text.split('\n').filter((l) => l.startsWith('[')).length, doc.nuclides.length);
});

test('every NUBASE2020 ground state, the isomers of at least 1 ms, and 108 unbound', () => {
  const c = fresh().counts;
  assert.deepEqual([c.ground_states, c.isomers, c.unbound, c.entries], [3558, 820, 108, 4378]);
  const doc = fresh();
  assert.deepEqual(doc.unbound.slice(0, 9), [
    '4H',
    '5H',
    '6H',
    '7H',
    '5He',
    '7He',
    '9He',
    '10He',
    '3Li',
  ]);
  assert.equal(doc.unbound.at(-1), '168Au');
  assert.ok(!doc.unbound.includes('105Sb') && !doc.unbound.includes('8Be'));
});

test('iodine 127 and 128, xenon 128 and hydrogen 4 are the NUBASE2020 entries', () => {
  const doc = fresh();
  const i127 = row(doc, '127I');
  assert.deepEqual([i127[4], i127[7][0], i127[8], i127[10]], ['S', 'stbl', [1, null], 'I-127']);
  const i128 = row(doc, '128I');
  assert.deepEqual(i128[7], ['24.99', 'm', '0.02', 1499.4]);
  assert.deepEqual(
    i128[9].map((/** @type {any[]} */ m) => m.slice(0, 5)),
    [
      ['B-', '93.1', '0.8', 54, 74],
      ['B+', '6.9', '0.8', 52, 76],
    ],
  );
  assert.equal(row(doc, '128Xe')[4], 'S');
  const h4 = row(doc, '4H');
  assert.deepEqual(
    [h4[4], h4[7].slice(0, 2), h4[9][0].slice(0, 2)],
    ['U', ['139', 'ys'], ['n', '100']],
  );
});

test('defects are reported with the entry name', () => {
  const broken = (/** @type {(d: any) => void} */ edit) => {
    const d = fresh();
    edit(d);
    return validateFull(d, detailed);
  };
  const has = (/** @type {string[]} */ errs, /** @type {RegExp} */ re) =>
    assert.ok(
      errs.some((e) => re.test(e)),
      errs.join('\n'),
    );
  has(
    broken((d) => (row(d, '128I')[9][0][3] = 55)),
    /^128I B-: daughter .* conserve/,
  );
  has(
    broken((d) => (row(d, '128I')[6] = null)),
    /^128I: mass or its uncertainty missing/,
  );
  // ³H: Q_β⁻ = 18.59202(6) keV, so 2 eV is beyond 1 eV plus the uncertainty.
  has(
    broken((d) => (row(d, '3H')[9][0][5] += 0.002)),
    /^3H B-: Q .* differs from the mass difference/,
  );
  has(
    broken((d) => (row(d, '128I')[9][1][6] = null)),
    /^128I B\+: Q-value or its uncertainty missing/,
  );
  has(
    broken((d) => (row(d, '3H')[5] += 1e-9)),
    /^H-3 \(Detailed_Tier\): mass differs/,
  );
  has(
    broken((d) => (row(d, '40K')[9][0][1] = '89.29')),
    /^K-40 \(Detailed_Tier\): branch to 20-20/,
  );
  has(
    broken((d) => (row(d, '4H')[4] = '')),
    /^unbound: the header list differs/,
  );
  has(
    broken((d) => (d.sources.nubase2020.sha256 = null)),
    /^source nubase2020: no SHA-256/,
  );
  has(
    broken((d) => (d.nuclides = d.nuclides.filter((/** @type {any[]} */ r) => r[3] !== '130I'))),
    /^Z 53: ground-state N 53–94 has gaps/,
  );
});

test('the files are within the size budgets (Req 26.5, 26.6)', () => {
  const bin = readFileSync(FULL_BIN_PATH);
  const page = readFileSync(FULL_PAGE_PATH);
  assert.ok(Buffer.byteLength(text) <= 700_000, `JSON ${Buffer.byteLength(text)} B`);
  assert.ok(bin.length <= 176 * 1024, `blob ${bin.length} B`);
  assert.ok(gzipSync(bin).length <= 72 * 1024, `blob gzip ${gzipSync(bin).length} B`);
  assert.ok(page.length <= 192_000, `page data ${page.length} B`);
  assert.ok(gzipSync(page).length <= 48_000, `page data gzip ${gzipSync(page).length} B`);
});
