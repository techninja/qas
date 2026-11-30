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
  evaluateArrhenius,
  referenceValue,
  sourceErrors,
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

/** A schema-valid rate entry added to a copy of the dataset (affects an existing item). */
const rateEntry = (over = {}) => ({
  id: 'test.d_h2.k',
  quantity: 'rate_constant',
  species: 'D + H2 -> HD + H',
  basis: 'reaction',
  arrhenius: { A: 1e-10, n: 0, Ea_over_R_K: 4000, T_min: 200, T_max: 2000 },
  unit: 'cm^3/(molecule s)',
  uncertainty: 0,
  kind: 'k_T',
  conditions: { T_K: 1000, P_bar: 1, phase: 'gas', isotopes: 'D + H2' },
  source: { citation: 'Test citation', doi: '10.1000/test' },
  affects: [doc.entries[0].affects[0]],
  ...over,
});
const withEntry = (e) => {
  const d = clone();
  d.entries.push(e);
  return d;
};

test('extended schema accepts Req 7.2 quantities, kinds, units, bases and conditions', () => {
  assert.deepEqual(checkReference(withEntry(rateEntry()), schema, BOND_TABLE), []);
  const dipole = rateEntry({
    id: 'test.h2o.mu',
    quantity: 'dipole_moment',
    basis: 'polyatomic',
    arrhenius: undefined,
    value: 1.8546,
    unit: 'D',
    uncertainty: 0.0004,
    kind: 'mu_0',
  });
  delete dipole.arrhenius;
  assert.deepEqual(checkReference(withEntry(dipole), schema, BOND_TABLE), []);
  const theory = rateEntry({
    id: 'test.h_h2.theory',
    kind: 'theory_k_T',
    conditions: { T_K: 200, method: 'quantum dynamics', surface: 'CCI', spin_orbit: false },
    derived: true,
    derivation: 'Boltzmann sum over initial j',
  });
  assert.deepEqual(checkReference(withEntry(theory), schema, BOND_TABLE), []);
});

test('Arrhenius form: evaluated at T, rejected outside [T_min, T_max]', () => {
  const e = rateEntry();
  const k = referenceValue(e, { T_K: 1000 });
  assert.ok(Math.abs(k - 1e-10 * Math.exp(-4)) < 1e-24, String(k));
  const e2 = rateEntry({ arrhenius: { ...e.arrhenius, n: 2, T_ref_K: 300 } });
  assert.ok(Math.abs(referenceValue(e2, { T_K: 600 }) - 4e-10 * Math.exp(-4000 / 600)) < 1e-22);
  assert.equal(evaluateArrhenius(e.arrhenius, 200), 1e-10 * Math.exp(-20));
  assert.throws(() => referenceValue(e, { T_K: 199 }), /test\.d_h2\.k.*outside/);
  assert.throws(() => referenceValue(e, { T_K: 2001 }), /test\.d_h2\.k.*outside/);
  assert.throws(() => referenceValue(e), /test\.d_h2\.k.*temperature/);
  assert.equal(referenceValue(doc.entries[0]), doc.entries[0].value);
});

test('Arrhenius entries: not with value, only for rates, T_min <= T_max', () => {
  const bad = [
    rateEntry({ value: 1e-12 }),
    rateEntry({ quantity: 'density', unit: 'kg/m^3' }),
    rateEntry({ arrhenius: { A: 1, n: 0, Ea_over_R_K: 0, T_min: 500, T_max: 400 } }),
    rateEntry({ arrhenius: { A: 0, n: 0, Ea_over_R_K: 0, T_min: 200, T_max: 400 } }),
  ];
  for (const e of bad)
    assert.ok(
      checkReference(withEntry(e), schema, BOND_TABLE).some((m) => m.includes('test.d_h2.k')),
      JSON.stringify(e),
    );
  const none = rateEntry();
  delete none.arrhenius;
  assert.ok(
    checkReference(withEntry(none), schema, BOND_TABLE).some(
      (m) => m.includes('test.d_h2.k') && m.includes('single value or an Arrhenius form'),
    ),
  );
});

test('derived entries need a derivation; theory_k_T needs method and surface', () => {
  const cases = [
    rateEntry({ derived: true }),
    rateEntry({ quantity: 'rate_ratio', kind: 'k_ratio', unit: '1', arrhenius: undefined }),
    rateEntry({ kind: 'theory_k_T', conditions: { T_K: 200, method: 'QD' } }),
  ];
  delete cases[1].arrhenius;
  cases[1].value = 7.5;
  for (const e of cases) {
    const errs = checkReference(withEntry(e), schema, BOND_TABLE);
    assert.ok(errs.some((m) => m.includes('test.d_h2.k')), `${JSON.stringify(e)}: ${errs}`);
  }
});

test('a missing source or uncertainty fails with the entry id (Req 7.5)', () => {
  for (const [i, e] of doc.entries.entries()) {
    for (const drop of ['source', 'uncertainty', 'doi_and_url']) {
      const d = clone();
      if (drop === 'doi_and_url') {
        delete d.entries[i].source.doi;
        delete d.entries[i].source.url;
      } else delete d.entries[i][drop];
      const errs = checkReference(d, schema, BOND_TABLE);
      const want = drop === 'uncertainty' ? 'missing uncertainty' : 'missing source';
      assert.ok(
        errs.some((m) => m.startsWith(`${e.id}: ${want}`)),
        `${e.id} ${drop}: ${errs[0]}`,
      );
    }
  }
  const errs = sourceErrors([{ id: 'x.y', source: { citation: 'abc', url: 'https://x' } }]);
  assert.deepEqual(errs, ['x.y: missing uncertainty']);
});

test('Phase A entries (task 3.1): present, REF1 barriers spin-orbit-free, rates evaluate in range', () => {
  const byId = new Map(doc.entries.map((e) => [e.id, e]));
  const PHASE_A = [
    'rxn.oh_h2.barrier', 'rxn.oh_h2.reaction_energy', 'rxn.cl_h2.barrier', 'rxn.cl_h2.reaction_energy',
    'rxn.o_h2.barrier', 'rxn.o_h2.reaction_energy', 'rxn.h_h2.barrier', 'rxn.h_h2.reaction_energy',
    'rxn.h_cl2.activation_energy', 'rxn.oh_h2.k', 'rxn.cl_h2.k_low', 'rxn.cl_h2.k_high', 'rxn.h2o2.k_inf',
    'o3.r_oo', 'o3.theta_ooo', 'nh3.r_nh', 'nh3.theta_hnh', 'na_aq.r_nao', 'na_aq.n_hyd',
    'water.density', 'ar_l.density', 'ar_l.rdf_peak', 'ar_l.p_sat', 'ar_l.self_diffusion',
  ];
  for (const id of PHASE_A) {
    const e = byId.get(id);
    assert.ok(e, id);
    assert.ok(e.conditions, `${id}.conditions`);
  }
  assert.equal(byId.get('rxn.oh_h2.barrier').value, 20.5);
  for (const id of ['oh_h2', 'cl_h2', 'o_h2'].flatMap((r) => [`rxn.${r}.barrier`, `rxn.${r}.reaction_energy`])) {
    const e = byId.get(id);
    assert.equal(e.conditions.spin_orbit, false, id);
    assert.ok(e.uncertainty >= Math.round(0.2 * 4.184 * 100) / 100, `${id} uncertainty floor`);
  }
  // k(298 K) of Cl + H2 from the two Kumaran forms; KIE design row uses 1.496e-14.
  const kLow = referenceValue(byId.get('rxn.cl_h2.k_low'), { T_K: 298 });
  assert.ok(Math.abs(kLow / 1.496e-14 - 1) < 0.01, String(kLow));
  const kLowEdge = referenceValue(byId.get('rxn.cl_h2.k_low'), { T_K: 354 });
  const kHighEdge = referenceValue(byId.get('rxn.cl_h2.k_high'), { T_K: 354 });
  assert.ok(Math.abs(kHighEdge / kLowEdge - 1) < 0.2, `${kLowEdge} vs ${kHighEdge}`);
  assert.throws(() => referenceValue(byId.get('rxn.h2o2.k_inf'), { T_K: 450 }), /rxn\.h2o2\.k_inf.*outside/);
  assert.equal(resolveItem(doc, 'leps-oh'), 'leps');
  assert.equal(resolveItem(doc, 'so-quench'), 'so');
});

test('spin-orbit entries (task 3.17): ε from levels, REF2 = REF1 + ε of the reactant centre', () => {
  const byId = new Map(doc.entries.map((e) => [e.id, e]));
  const K = 0.011962657; // kJ/mol per cm^-1
  const levels = { Cl: [[4, 0], [2, 882.3515]], O: [[5, 0], [3, 158.265], [1, 226.977]] };
  for (const [el, lv] of Object.entries(levels)) {
    const g = lv.reduce((s, [w]) => s + w, 0);
    const eps = (lv.reduce((s, [w, E]) => s + w * E, 0) / g) * K;
    assert.equal(byId.get(`so.${el}.eps`).value, Math.round(eps * 1e4) / 1e4, el);
  }
  assert.equal(byId.get('so.OH.eps').value, Math.round((139.21 / 2) * K * 1e4) / 1e4);
  for (const el of ['Cl', 'O', 'F', 'S', 'C', 'Br', 'I', 'OH']) {
    const e = byId.get(`so.${el}.eps`);
    assert.ok(e && e.kind === 'eps_SO' && e.quantity === 'spin_orbit_stabilization' && e.derivation, el);
  }
  const ref2 = { cl_h2: [36.4, 12.55, 'Cl'], oh_h2: [21.34, -67.36, 'OH'], o_h2: [54.81, 10.04, 'O'] };
  for (const [r, [b, de, c]] of Object.entries(ref2)) {
    const eb = byId.get(`rxn.${r}.barrier_so`);
    const er = byId.get(`rxn.${r}.reaction_energy_so`);
    for (const e of [eb, er]) {
      assert.equal(e.conditions.spin_orbit, true, e.id);
      assert.equal(e.kind, 'V_classical_SO', e.id);
    }
    assert.equal(eb.value, b, r);
    assert.equal(er.value, de, r);
    const d = eb.value - byId.get(`rxn.${r}.barrier`).value;
    assert.ok(Math.abs(d - byId.get(`so.${c}.eps`).value) < 0.05, `${r}: ${d}`);
  }
});
