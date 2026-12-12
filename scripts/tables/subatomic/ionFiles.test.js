/**
 * The Ionization_Table (subatomic-expansion task 3.17, Req 30.1–30.3, 7.5):
 * the readers of the NIST ASD CSV and the Ning–Lu transcription, the
 * committed JSON with its counts and spot values, the include and page
 * modules as its generated projections, and each kind of defect reported
 * with the entry it names.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ionOutputs } from './ionTier.js';
import { validateIon } from './ionValidate.js';
import { NIST_HEADER, paperValue, parseEaCsv, parseNist } from './parseIon.js';
import { EA_CSV_PATH, ION_JSON_PATH } from './sourcesIon.js';

const text = readFileSync(ION_JSON_PATH, 'utf8');
const fresh = () => JSON.parse(text);
const cell = (/** @type {string} */ s) => `"=""${s}"""`;
const nistLine = (/** @type {string[]} */ c) => `${c.map(cell).join(',')},`;

test('the NIST ASD reader keeps the decimal text, the mark and blank rows', () => {
  const csv = [
    NIST_HEADER,
    nistLine(['1', '0', '(', '13.598434599702', ')', '0.000000000012']),
    nistLine(['11', '+2', '[', '71.6200', ']', '0.0012']),
    nistLine(['35', '+1', '', '21.591', '', '']),
    nistLine(['104', '+14', '', '', '', '']),
    'Notes:',
  ].join('\n');
  assert.deepEqual(parseNist(csv), [
    { z: 1, q: 0, ev: '13.598434599702', unc: '0.000000000012', mark: '()' },
    { z: 11, q: 2, ev: '71.6200', unc: '0.0012', mark: '[]' },
    { z: 35, q: 1, ev: '21.591', unc: null, mark: '' },
    { z: 104, q: 14, ev: null, unc: null, mark: '' },
  ]);
  assert.throws(() => parseNist('At. num,Ion Charge\n'), /header/);
  assert.throws(() => parseNist(`${NIST_HEADER}\n${nistLine(['1', '0', '(', '13.6', ']', '1'])}`));
  assert.throws(() => parseNist(`${NIST_HEADER}\n${nistLine(['1', '0', '', '13.6 eV', '', '1'])}`));
});

test('the paper notation: the parenthesis is the uncertainty in the last digits', () => {
  const v = (/** @type {string} */ s) => paperValue(s);
  assert.deepEqual(v('0.754203832(4)'), { value: '0.754203832', unc: '0.000000004', limit: '' });
  assert.deepEqual(v('10179.705(10)'), { value: '10179.705', unc: '0.010', limit: '' });
  assert.deepEqual(v('1059.1(64)'), { value: '1059.1', unc: '6.4', limit: '' });
  assert.deepEqual(v('1712(240)'), { value: '1712', unc: '240', limit: '' });
  assert.deepEqual(v('0.636'), { value: '0.636', unc: null, limit: '' });
  assert.deepEqual(v('<0.005'), { value: '0.005', unc: null, limit: '<' });
  assert.equal(v(''), null);
  assert.throws(() => v('0.75 eV'));
  const rows = parseEaCsv(readFileSync(EA_CSV_PATH, 'utf8'));
  assert.equal(rows.length, 118);
  assert.deepEqual(rows[54], {
    ...{ z: '55', symbol: 'Cs', status: 'bound', ea_ev: '0.471626(25)', ea_cm: '3803.92(20)' },
    ...{ method: 'LPT', refs: '3, 217, and 218', where: 'Table 3' },
  });
});

test('the committed JSON passes its checks and the generated files are its projections', () => {
  const doc = fresh();
  assert.deepEqual(validateIon(doc), []);
  for (const [path, want] of ionOutputs(doc)) assert.equal(readFileSync(path, 'utf8'), want, path);
  const c = doc.counts;
  assert.deepEqual(
    [c.stages, c.nist_rows, c.nist_values, c.nist_blank, c.estimated, c.no_uncertainty],
    [7021, 6019, 5847, 172, 1174, 14],
  );
  assert.deepEqual(
    [c.semi_empirical, c.theoretical, c.ea_bound, c.ea_unbound, c.ea_unlisted],
    [919, 4617, 93, 17, 8],
  );
  const ie = (/** @type {number} */ z, /** @type {number} */ q) =>
    doc.ie.find((/** @type {any[]} */ r) => r[0] === z && r[1] === q);
  assert.deepEqual(ie(1, 0), [1, 0, '13.598434599702', '0.000000000012', '()']);
  assert.deepEqual(ie(11, 0), [11, 0, '5.13907696', '0.00000025', '']);
  assert.deepEqual(ie(53, 0), [53, 0, '10.451236', '0.000025', '']);
  assert.equal(ie(111, 0), undefined, 'Z 111–118 are not in NIST ASD');
  const ea = (/** @type {number} */ z) => doc.ea[z - 1];
  assert.deepEqual(ea(17).slice(2, 7), ['bound', '3.612725', '0.000028', '', 'measured']);
  assert.deepEqual(ea(1).slice(2, 7), ['bound', '0.754203832', '0.000000004', '', 'calculated']);
  assert.deepEqual(
    ea(67).slice(2, 7),
    ['bound', '0.005', null, '<', 'measured'],
    'Ho: an upper limit',
  );
  const unbound = doc.ea.filter((/** @type {any[]} */ r) => r[2] === 'unbound').map((r) => r[1]);
  assert.deepEqual(unbound, [
    ...['He', 'Be', 'N', 'Ne', 'Mg', 'Ar', 'Mn', 'Zn', 'Kr', 'Cd', 'Xe', 'Yb', 'Hg', 'Rn'],
    ...['Fm', 'No', 'Fl'],
  ]);
  const unlisted = doc.ea.filter((/** @type {any[]} */ r) => r[2] === 'unlisted').map((r) => r[1]);
  assert.deepEqual(unlisted, ['Rf', 'Db', 'Sg', 'Bh', 'Hs', 'Mt', 'Ds', 'Cn']);
});

test('each kind of defect is reported with its entry', () => {
  const broken = (/** @type {(d: any) => void} */ edit) => {
    const d = fresh();
    edit(d);
    return validateIon(d).join('\n');
  };
  assert.match(
    broken((d) => (d.sources.nist_asd.sha256 = '')),
    /nist_asd: URL, retrieval date or SHA-256/,
  );
  assert.match(
    broken((d) => (d.ie[0][4] = '{}')),
    /IE 1\+0: mark/,
  );
  assert.match(
    broken((d) => (d.ie[1][3] = null)),
    /15 values without an uncertainty.*2\+0/,
  );
  assert.match(
    broken((d) => (d.ie[2] = d.ie[1])),
    /IE 2\+0: out of \(Z, q\) order/,
  );
  assert.match(
    broken((d) => (d.ea[16][3] = '-3.6')),
    /EA 17 Cl: bound EA -3.6 not positive/,
  );
  assert.match(
    broken((d) => (d.ea[16][3] = '13.1')),
    /EA 17 Cl: EA 13.1 ≥ first ionization/,
  );
  assert.match(
    broken((d) => (d.ea[16][3] = '3.612752')),
    /EA 17 Cl: 29138.59\(22\) cm⁻¹ is 3\.61272\d+ eV, not 3\.612752/,
  );
  assert.match(
    broken((d) => (d.ea[6][2] = 'bound')),
    /EA 7: expected unbound/,
  );
  assert.match(
    broken((d) => (d.ea[1][3] = '0.1')),
    /EA 2 He: unbound with a value/,
  );
  assert.match(
    broken((d) => (d.ea[2][4] = null)),
    /EA 3 Li: measured EA without an uncertainty/,
  );
  assert.match(
    broken((d) => (d.counts.ea_bound = 1)),
    /counts.ea_bound 1 ≠ 93/,
  );
});
