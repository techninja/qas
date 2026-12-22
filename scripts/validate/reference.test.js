/**
 * Reference_Dataset validity and minimum entry list (Req 19.1, 19.2).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOND_TABLE } from '../../src/data/elements.js';
import {
  PAIR_QUANTITIES,
  REQUIRED_IDS,
  SCHEMA_PATH,
  checkReference,
  entriesFor,
  loadReference,
  readJson,
  resolveItem,
  validateSchema,
} from './reference.js';

const schema = readJson(SCHEMA_PATH);
const doc = loadReference();
const clone = () => structuredClone(doc);

test('realism.v1.json passes the schema and the minimum entry list', () => {
  assert.deepEqual(checkReference(doc, schema, BOND_TABLE), []);
});

test('every entry records quantity, value, unit, uncertainty, kind and a cited source (Req 19.1)', () => {
  for (const e of doc.entries) {
    for (const k of ['quantity', 'unit', 'kind', 'species']) assert.ok(e[k], `${e.id}.${k}`);
    assert.ok(typeof e.value === 'number' || e.kind === 'exact' || e.arrhenius, `${e.id}.value`);
    assert.ok(e.uncertainty >= 0, `${e.id}.uncertainty`);
    assert.ok(e.source.citation && (e.source.url || e.source.doi), `${e.id}.source`);
  }
});

test('energy entries say whether they are a well depth or a D0-type value', () => {
  const energy = doc.entries.filter((e) => e.quantity === 'dissociation_energy');
  assert.ok(energy.length >= Object.keys(BOND_TABLE).length);
  for (const e of energy) {
    assert.ok(['D_e', 'D_0', 'D_e_mean', 'D_298_mean'].includes(e.kind), e.id);
    if (e.kind === 'D_e' || e.kind === 'D_e_mean')
      assert.ok(e.conversion?.formula, `${e.id} states its conversion`);
  }
});

test('removing any required entry fails the check', () => {
  for (const id of REQUIRED_IDS) {
    const d = clone();
    d.entries = d.entries.filter((e) => e.id !== id);
    assert.ok(
      checkReference(d, schema, BOND_TABLE).some((m) => m.includes(id)),
      id,
    );
  }
  for (const q of PAIR_QUANTITIES) {
    const d = clone();
    d.entries = d.entries.filter((e) => !(e.pair === 'C-H' && e.quantity === q));
    assert.ok(
      checkReference(d, schema, BOND_TABLE).some((m) => m.includes(`C-H has no ${q}`)),
      q,
    );
  }
});

test('a BOND_TABLE pair without entries fails the check', () => {
  const errs = checkReference(doc, schema, { ...BOND_TABLE, 'Xe-Xe': {} });
  assert.equal(errs.length, PAIR_QUANTITIES.length);
});

test('schema rejects missing fields, bad enums, unknown keys and uncited sources', () => {
  const base = doc.entries[0];
  const cases = [
    (e) => delete e.uncertainty,
    (e) => (e.kind = 'D_whatever'),
    (e) => (e.extra = 1),
    (e) => (e.source = { citation: 'no link' }),
    (e) => (e.uncertainty = -1),
    (e) => (e.affects = []),
  ];
  for (const mutate of cases) {
    const d = clone();
    const e = structuredClone(base);
    mutate(e);
    d.entries[0] = e;
    assert.notDeepEqual(validateSchema(d, schema), [], mutate.toString());
  }
});

test('affects ids must exist in the item vocabulary and every item needs an entry', () => {
  const d = clone();
  d.entries[0].affects = ['nope'];
  assert.ok(checkReference(d, schema, BOND_TABLE).some((m) => m.includes('"nope"')));
  const d2 = clone();
  d2.items.extra = { description: 'x', aliases: [] };
  assert.ok(checkReference(d2, schema, BOND_TABLE).some((m) => m.includes('item extra')));
});

test('entriesFor resolves aliases and stops on unknown items', () => {
  assert.equal(resolveItem(doc, 'uff-geometric'), 'g1');
  assert.equal(resolveItem(doc, 'conservative-bo'), 'd3');
  assert.equal(resolveItem(doc, 'noble-wall'), 'd3a');
  const ids = entriesFor(doc, 'noble-wall').map((e) => e.id);
  assert.deepEqual(ids.sort(), ['ar2.r_e', 'ar2.well_depth']);
  assert.ok(entriesFor(doc, 'baoab').some((e) => e.id === 'mb.speed_distribution'));
  assert.throws(() => entriesFor(doc, 'not-an-item'), /not-an-item/);
});
