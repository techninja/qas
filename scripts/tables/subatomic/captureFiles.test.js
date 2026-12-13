/**
 * The Capture_Table (subatomic-expansion task 3.22, Req 31.3, 7.4, 7.5): the
 * readers of the NCNR page and its absorption cells, the committed JSON with
 * its counts, channels and spot values, the include as its generated
 * projection, and each kind of defect reported with the entry it names.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { captureOutputs, groundStateKeys, readFull } from './capture.js';
import { assembleCapture } from './captureAssemble.js';
import { validateCapture } from './captureValidate.js';
import { CAPTURE_FLAG } from './emitCaptureInc.js';
import { NCNR_HEADERS, parseAbs, parseConc, parseNcnr } from './parseCapture.js';
import { CAPTURE_INC_PATH, CAPTURE_JSON_PATH, canonicalNcnr } from './sourcesCapture.js';

const text = readFileSync(CAPTURE_JSON_PATH, 'utf8');
const fresh = () => JSON.parse(text);
const full = readFull();
const keys = groundStateKeys(full);
const row = (/** @type {any} */ d, /** @type {number} */ z, /** @type {number} */ a) =>
  d.nuclides.find((/** @type {any[]} */ r) => r[0] === z && r[1] === a);
const td = (/** @type {string[]} */ c) => `<td>\t${c.join('\t<td>\t')}\t<tr>`;
const page = (/** @type {string[]} */ lines) =>
  [
    '<table border=4>',
    '<th colspan=8> Neutron scattering lengths and cross sections<tr>',
    `<th>\t${NCNR_HEADERS.join('\t<th>\t')}\t<tr>`,
    ...lines,
    '</table>',
  ].join('\n');

test('the absorption cell: value, uncertainty in barns, limit, none', () => {
  assert.deepEqual(parseAbs('0.3326'), { value: '0.3326', unc: null, limit: '' });
  assert.deepEqual(parseAbs('5333.(7.)'), { value: '5333', unc: '7', limit: '' });
  assert.deepEqual(parseAbs('18.1(1.5)'), { value: '18.1', unc: '1.5', limit: '' });
  assert.deepEqual(parseAbs('89.7(1.)'), { value: '89.7', unc: '1', limit: '' });
  assert.deepEqual(parseAbs('<8.'), { value: '8', unc: null, limit: '<' });
  assert.deepEqual(parseAbs('<8'), { value: '8', unc: null, limit: '<' });
  assert.equal(parseAbs('---'), null);
  assert.throws(() => parseAbs('7.7(7)'), /last-digit/);
  assert.throws(() => parseAbs('<8(1.)'), /limit with an uncertainty/);
  assert.throws(() => parseAbs('6.15 b'), /unknown form/);
  assert.deepEqual(parseConc('(2.3E5 a)'), { kind: 'half_life', years: 230000 });
  assert.deepEqual(parseConc('100'), { kind: 'abundance', pct: 100 });
  assert.deepEqual(parseConc('---'), { kind: 'none' });
  assert.throws(() => parseConc('12 y'));
});

test('the page reader and the element rows', () => {
  const html = page([
    td(['B', '---', '5.30-0.213<i>i</i>', '---', '3.54', '1.7', '5.24', '767.(8.)']),
    td(['10B', '20', '-0.1', '-4.7', '0.144', '3', '3.1', '3835.(9.)']),
    td(['Tc', '(2.3E5 a)', '6.8', '---', '5.8', '0.5', '6.3', '20.(1.)']),
    td(['I', '100', '5.28', '1.58', '3.5', '0.31', '3.81', '6.15']),
    td(['Po', '---', '---', '0.259', '0', '---', '---', '---']),
  ]);
  const rows = parseNcnr(html);
  assert.deepEqual(
    rows.map((r) => [r.a, r.symbol, r.conc, r.abs]),
    [
      [null, 'B', '---', '767.(8.)'],
      [10, 'B', '20', '3835.(9.)'],
      [null, 'Tc', '(2.3E5 a)', '20.(1.)'],
      [null, 'I', '100', '6.15'],
      [null, 'Po', '---', '---'],
    ],
  );
  const meta = { url: 'u', retrieved: '2026-12-13', sha256: 'a'.repeat(64) };
  const doc = assembleCapture({ html, meta, full });
  assert.deepEqual(
    doc.nuclides.map((r) => r.slice(0, 8)),
    [
      [5, 10, 'B', '3835', '9', '', 'na', 'isotope'],
      [43, 99, 'Tc', '20', '1', '', 'ng', 'element'],
      [53, 127, 'I', '6.15', null, '', 'ng', 'element'],
    ],
  );
  assert.deepEqual(doc.elements, [
    [5, 'B', '767', '8', '', '767.(8.)'],
    [84, 'Po', null, null, '', '---'],
  ]);
  assert.throws(() => parseNcnr(page([td(['B', '---', '1', '2', '3', '4', '5'])])), /7 cells/);
  assert.throws(() => parseNcnr(page([td(['B-10', '20', '', '', '', '', '', '1'])])), /isotope/);
  assert.throws(() => parseNcnr('<table border=4>\n<th>\tIsotope\t<tr>\n</table>'), /headers/);
  const bad = page([td(['Xx', '100', '', '', '', '', '', '1'])]);
  assert.throws(() => assembleCapture({ html: bad, meta, full }), /unknown element/);
});

test('the cache form drops only the Cloudflare per-request tokens', () => {
  const a = `<a href="/cdn-cgi/l/email-protection#0f6e63"><span data-cfemail="91f0fd">x</span></a>`;
  const s = `window.__CF$cv$params={r:'a691f74f',t:'MTc5NzE='};var u='/main.js?ray=a691f74f'`;
  assert.equal(
    canonicalNcnr(`${a}\n${s}\n<td>\t6.15\t<tr>`),
    `<a href="/cdn-cgi/l/email-protection#"><span data-cfemail="">x</span></a>\n` +
      `window.__CF$cv$params={r:'',t:''};var u='/main.js?ray='\n<td>\t6.15\t<tr>`,
  );
});

test('the committed JSON passes its checks and capture.inc is its projection', () => {
  const doc = fresh();
  assert.deepEqual(validateCapture(doc, keys), []);
  for (const [path, want] of captureOutputs(doc)) assert.equal(readFileSync(path, 'utf8'), want);
  const c = doc.counts;
  assert.deepEqual(
    [c.nuclides, c.isotope_rows, c.element_rows, c.with_uncertainty, c.no_uncertainty, c.limits],
    [302, 275, 27, 97, 201, 4],
  );
  assert.deepEqual(c.channels, { ng: 294, np: 2, na: 3, nf: 3 });
  assert.deepEqual([c.natural_elements, c.natural_without_value, c.zero], [69, 7, 2]);
  const spot = (/** @type {number} */ z, /** @type {number} */ a) => row(doc, z, a).slice(3, 8);
  assert.deepEqual(spot(53, 127), ['6.15', null, '', 'ng', 'element'], '127I');
  assert.deepEqual(spot(1, 1), ['0.3326', null, '', 'ng', 'isotope'], '1H');
  assert.deepEqual(spot(5, 10), ['3835', '9', '', 'na', 'isotope'], '10B');
  assert.deepEqual(spot(48, 113), ['20600', '400', '', 'ng', 'isotope'], '113Cd');
  assert.deepEqual(spot(2, 3), ['5333', '7', '', 'np', 'isotope'], '3He');
  assert.deepEqual(spot(3, 6), ['940', '4', '', 'na', 'isotope'], '6Li');
  assert.deepEqual(spot(7, 14), ['1.91', null, '', 'np', 'isotope'], '14N');
  assert.deepEqual(spot(8, 17), ['0.236', null, '', 'na', 'isotope'], '17O');
  assert.deepEqual(spot(92, 235), ['680.9', '1.1', '', 'nf', 'isotope'], '235U');
  assert.deepEqual(spot(64, 157), ['259000', '700', '', 'ng', 'isotope'], '157Gd');
  assert.deepEqual(spot(54, 128), ['8', null, '<', 'ng', 'isotope'], '128Xe');
  assert.deepEqual(spot(1, 3).slice(0, 2), ['0', null], '3H');
  const fromElement = doc.nuclides.filter((/** @type {any[]} */ r) => r[7] === 'element');
  const radio = fromElement.filter((/** @type {any[]} */ r) => r[9].startsWith('('));
  assert.deepEqual(
    radio.map((/** @type {any[]} */ r) => `${r[1]}${r[2]}`),
    ['99Tc', '147Pm', '226Ra', '231Pa', '237Np', '243Am'],
  );
});

test('capture.inc decodes to the JSON rows', () => {
  const doc = fresh();
  const inc = readFileSync(CAPTURE_INC_PATH, 'utf8');
  const tuples = [...inc.matchAll(/^ {4}\((\d+), (\d+), ([\d.]+), (\d), (\d)\), \/\/ (\w+)$/gm)];
  assert.equal(tuples.length, doc.nuclides.length);
  const ch = ['ng', 'np', 'na', 'nf'];
  for (const [i, m] of tuples.entries()) {
    const r = doc.nuclides[i];
    const flags = Number(m[5]);
    assert.deepEqual([Number(m[1]), Number(m[1]) + Number(m[2])], [r[0], r[1]], m[6]);
    assert.equal(Number(m[3]), Number(r[3]), m[6]);
    assert.equal(ch[Number(m[4])], r[6], m[6]);
    assert.equal(Boolean(flags & CAPTURE_FLAG.LIMIT), r[5] === '<', m[6]);
    assert.equal(Boolean(flags & CAPTURE_FLAG.NO_UNC), r[4] === null && r[5] !== '<', m[6]);
    assert.equal(Boolean(flags & CAPTURE_FLAG.ELEMENT_ROW), r[7] === 'element', m[6]);
  }
  assert.match(inc, /^pub const CAPTURE_ROWS: usize = 302;$/m);
});

test('each kind of defect is reported with its entry', () => {
  const broken = (/** @type {(d: any) => void} */ edit) => {
    const d = fresh();
    edit(d);
    return validateCapture(d, keys).join('\n');
  };
  const at = (/** @type {any} */ d, /** @type {number} */ z, /** @type {number} */ a) =>
    d.nuclides.indexOf(row(d, z, a));
  assert.match(
    broken((d) => (d.sources.ncnr_sears1992.sha256 = '')),
    /ncnr_sears1992: URL, DOI/,
  );
  assert.match(
    broken((d) => (row(d, 2, 3)[4] = null)),
    /3He: uncertainty null ≠ "7" from "5333.\(7.\)"/,
  );
  assert.match(
    broken((d) => (row(d, 53, 127)[3] = '6.2')),
    /127I: value "6.2" ≠ "6.15"/,
  );
  assert.match(
    broken((d) => (row(d, 5, 10)[6] = 'ng')),
    /10B: channel ng, expected na/,
  );
  assert.match(
    broken((d) => d.nuclides.splice(at(d, 7, 14), 1)),
    /marked 14N: no row/,
  );
  assert.match(
    broken((d) => (row(d, 53, 127)[1] = 300)),
    /300I: not a NUBASE2020 ground state/,
  );
  assert.match(
    broken((d) => (row(d, 53, 127)[2] = 'Xe')),
    /127Xe: Z 53/,
  );
  assert.match(
    broken((d) => (d.nuclides[1] = d.nuclides[0])),
    /1H: out of \(Z, A\) order or repeated/,
  );
  assert.match(
    broken((d) => (d.counts.limits = 3)),
    /counts.limits 3 ≠ 4/,
  );
});
