/**
 * The Inspector's ionization line and `unboundAnion` reason (subatomic-
 * expansion task 3.17, Req 30.4–30.8): the page copy of the Ionization_Table
 * reads every stage and electron affinity of the committed JSON, the Slater
 * estimate fills the stages NIST does not list with the values the kernel
 * pins (`physics::ionization` tests), and the line, tooltip, marker and
 * refusal text for the cases the e⁻ buttons meet.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RYDBERG_EV, slaterIe } from '#sim/ionizationEstimate.js';
import { anionReason, eaOf, energyText, ieOf, ionizationView } from '#sim/inspectorCompIon.js';
import { tickleReason } from '#sim/inspectorComp.js';

const doc = JSON.parse(
  readFileSync(new URL('../../reference/ionization.subatomic.v1.json', import.meta.url), 'utf8'),
);
const view = (/** @type {number} */ z, /** @type {number} */ ne) => ionizationView({ z, ne });

test('the page copy reads every NIST stage and Ning–Lu affinity of the JSON', () => {
  const listed = new Map(doc.ie.map((/** @type {any[]} */ r) => [`${r[0]}-${r[1]}`, r]));
  let estimated = 0;
  for (let z = 1; z <= 118; z++)
    for (let q = 0; q < z; q++) {
      const r = listed.get(`${z}-${q}`);
      const got = ieOf(z, q);
      if (r?.[2]) assert.deepEqual(got, { ev: Number(r[2]), text: r[2], mark: r[4] }, `${z}+${q}`);
      else {
        estimated++;
        assert.deepEqual(got, { ev: slaterIe(z, q), text: '', mark: 'est' }, `${z}+${q}`);
      }
    }
  assert.equal(estimated, 1174);
  assert.equal(ieOf(1, 1), null, 'a bare proton has no electron');
  for (const r of doc.ea) {
    const kind = r[2] === 'bound' ? (r[5] ? 'limit' : r[6]) : r[2];
    assert.deepEqual(eaOf(r[0]), { ev: r[3] && Number(r[3]), text: r[3] ?? '', kind }, r[1]);
  }
});

test('the Slater estimate pins the kernel values', () => {
  assert.equal(slaterIe(1, 0), RYDBERG_EV);
  const close = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) <= 1e-12 * b;
  assert.ok(close(slaterIe(7, 0), 12.925408466844338), 'N⁰ (NIST 14.534)');
  assert.ok(close(slaterIe(118, 0), 20.655354979263883), 'Og⁰');
  assert.ok(close(slaterIe(104, 14), 271.0254070100167), 'Rf¹⁴⁺, a blank NIST row');
  assert.ok(close(slaterIe(118, 117), RYDBERG_EV * 118 * 118), 'hydrogen-like Og');
});

test('the line names what − e and + e book, with the marker where a value is not measured', () => {
  assert.equal(energyText(13.598434599702, '13.598434599702'), '13.60 eV');
  assert.equal(energyText(131816.2, '131816.2'), '131.8 keV');
  assert.equal(energyText(0.095, '0.095'), '0.095 eV');
  const h = view(1, 1);
  assert.equal(h.ionization, 'next ionization 13.60 eV · electron affinity 0.7542 eV');
  assert.equal(
    h.ionizationTitle,
    '− e costs 13.598434599702 eV (NIST ASD ver. 5.12). + e releases 0.754203832 eV (Ning and Lu 2022).',
  );
  assert.ok(h.ionIllustrative && /calculation \( \)/.test(h.ionWhy), 'NIST marks H ( )');
  const i = view(53, 53);
  assert.deepEqual(
    [i.ionization, i.ionIllustrative],
    ['next ionization 10.45 eV · electron affinity 3.059 eV', false],
  );
  assert.equal(view(7, 7).ionization, 'next ionization 14.53 eV · no bound anion');
  const na = view(11, 10);
  assert.equal(na.ionization, 'next ionization 47.29 eV');
  assert.match(
    na.ionizationTitle,
    /\+ e releases 5\.13907696 eV, the ionization energy of the stage/,
  );
  assert.equal(view(17, 18).ionization, 'electron affinity 3.613 eV', 'Cl⁻: − e costs EA');
  assert.equal(view(1, 0).ionization, 'no electrons');
  const og = view(118, 118);
  assert.equal(og.ionization, 'next ionization ≈ 20.7 eV · electron affinity 0.095 eV');
  assert.match(og.ionWhy, /estimated with Slater’s rules/);
  assert.match(view(104, 104).ionization, /electron affinity not known$/);
  assert.equal(view(67, 67).ionization, 'next ionization 6.021 eV · electron affinity < 0.005 eV');
  assert.deepEqual(
    [view(8, 10).ionization, view(8, 10).ionIllustrative],
    ['extra electron unbound', true],
  );
});

test('an unboundAnion refusal names the anion and why', () => {
  const comp = (/** @type {number} */ z, /** @type {number} */ ne) => ({
    z,
    n: z,
    ne,
    net: z - ne,
    flags: 0,
  });
  assert.equal(anionReason(comp(7, 7)), 'N⁻ is unbound: nitrogen doesn’t hold an extra electron');
  assert.equal(
    tickleReason('unboundAnion', comp(18, 18), '+e'),
    'Ar⁻ is unbound: argon doesn’t hold an extra electron',
  );
  assert.equal(
    anionReason(comp(17, 18)),
    'Cl²⁻ is unbound: no free atom holds a second extra electron',
  );
  // A queued + e already made Cl⁻, so the refusal is for Cl²⁻.
  assert.equal(
    anionReason(comp(17, 17)),
    'Cl²⁻ is unbound: no free atom holds a second extra electron',
  );
  assert.equal(
    tickleReason('unboundAnion', null, '+e'),
    'This atom does not hold another electron',
  );
});
