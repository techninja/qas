/**
 * The committed Nuclide_Table passes its checks, its Rust include is the
 * generated one, and each kind of defect is reported with the entry id
 * (subatomic-expansion task 1.4, Req 7.4, 7.5, 7.6).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INC_PATH, JSON_PATH } from './sources.js';
import { emitRust } from './emitRust.js';
import { validate } from './validate.js';
const text = readFileSync(JSON_PATH, 'utf8');
const fresh = () => JSON.parse(text);
const entry = (/** @type {any} */ doc, /** @type {string} */ id) =>
  doc.nuclides.find((e) => e.id === id);
test('the committed table is valid and its include is generated from it', () => {
  const doc = fresh();
  assert.deepEqual(validate(doc), []);
  assert.equal(readFileSync(INC_PATH, 'utf8'), emitRust(doc));
});
test('the committed set: Element_Table stable isotopes, scene nuclides, daughters', () => {
  const doc = fresh();
  const ids = doc.nuclides.map((e) => e.id);
  for (const id of [
    'H-1',
    'H-2',
    'He-3',
    'He-4',
    'Li-7',
    'Be-9',
    'B-11',
    'Ne-20',
    'Fe-56',
    'I-127',
    'Pb-206',
  ]) {
    assert.ok(ids.includes(id), id);
  }
  const radioactive = doc.nuclides.filter((e) => !e.stable).map((e) => e.id);
  assert.deepEqual(radioactive, [
    'H-3',
    'Be-8',
    'C-14',
    'Na-22',
    'Na-24',
    'Na-24m',
    'K-40',
    'Po-210',
    'Te-128',
    'I-128',
  ]);
  assert.ok(doc.nuclides.every((e) => e.used_by.length > 0));
  // Task 3.33 appends ¹²⁸Te, ¹²⁸I and ¹²⁸Xe after the first 57 entries; ¹²⁸Te's
  // only mode, 2β⁻, is listed as unmodelled, with its daughter in the table.
  assert.deepEqual(
    doc.nuclides.slice(57).map((e) => e.id),
    ['Te-128', 'I-128', 'Xe-128'],
  );
  const te = entry(doc, 'Te-128');
  assert.deepEqual(
    [te.modes, te.unmodelled_modes.map((m) => [m.mode, m.daughter, m.branch])],
    [[], [['2beta-', 'Xe-128', 1]]],
  );
  assert.deepEqual(
    entry(doc, 'I-128').modes.map((m) => [m.mode, m.daughter]),
    [
      ['beta-', 'Xe-128'],
      ['beta+', 'Te-128'],
      ['ec', 'Te-128'],
    ],
  );
  const t = entry(doc, 'H-3');
  assert.deepEqual(
    [t.half_life.value, t.half_life.unit, t.modes[0].q_kev],
    ['12.32', 'y', 18.59202],
  );
});
test('a missing source or uncertainty is reported with the entry id', () => {
  const cases = [
    [(d) => delete entry(d, 'C-12').source, /^C-12: missing source/],
    [
      (d) => (entry(d, 'He-4').source.url = entry(d, 'He-4').source.doi = ''),
      /^He-4: missing source/,
    ],
    [(d) => delete entry(d, 'O-16').mass_unc_u, /^O-16: missing mass uncertainty/],
    [(d) => (entry(d, 'K-40').half_life_unc_s = null), /^K-40: missing half-life uncertainty/],
    [(d) => delete entry(d, 'Na-22').modes[1].q_unc_kev, /^Na-22 ec: missing Q-value uncertainty/],
  ];
  for (const [mutate, want] of cases) {
    const doc = fresh();
    mutate(doc);
    const errs = validate(doc);
    assert.ok(
      errs.some((e) => want.test(e)),
      `${want}: ${errs.join(' | ')}`,
    );
  }
});
test('a missing daughter or a broken conservation law is reported', () => {
  let doc = fresh();
  doc.nuclides = doc.nuclides.filter((e) => e.id !== 'He-3');
  assert.ok(validate(doc).includes('H-3 beta-: daughter He-3 not in the table'));
  doc = fresh();
  entry(doc, 'C-14').modes[0].daughter = 'C-13';
  const errs = validate(doc);
  assert.ok(
    errs.some((e) => /^C-14 beta-: charge not conserved/.test(e)),
    errs.join(' | '),
  );
  assert.ok(
    errs.some((e) => /^C-14 beta-: nucleon number not conserved/.test(e)),
    errs.join(' | '),
  );
  doc = fresh();
  entry(doc, 'Po-210').modes[0].emitted = ['e-'];
  assert.ok(validate(doc).some((e) => /^Po-210 alpha: charge not conserved/.test(e)));
});
test('a Q-value that disagrees with the masses or a bad spectrum is reported', () => {
  let doc = fresh();
  entry(doc, 'H-3').modes[0].q_kev = 19.5;
  assert.ok(validate(doc).some((e) => /^H-3 beta-: Q-value 19.5 keV differs/.test(e)));
  doc = fresh();
  entry(doc, 'C-14').modes[0].levels[0].cdf[10] = 2;
  assert.ok(validate(doc).some((e) => /^C-14 beta- level 0 keV: beta CDF/.test(e)));
});
test('the include reflects the JSON values bit for bit', () => {
  const doc = fresh();
  const inc = emitRust(doc);
  const k40 = entry(doc, 'K-40');
  assert.ok(inc.includes(`half_life_s: ${String(k40.half_life_s)}`));
  entry(doc, 'K-40').mass_u += 1e-9;
  assert.notEqual(emitRust(doc), inc);
});
