/**
 * Slingshot reference energies: the browser barrier rows equal the
 * Reference_Dataset entries, and the bonds and barriers chosen for a
 * molecule, a free atom and an atom inside a molecule.
 * **Validates: Requirements 8.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REFERENCE_BARRIERS } from '#data/referenceBarriers.js';
import {
  aimReferences,
  bondLabel,
  formatKj,
  formulaOfString,
  formulaOfSymbols,
} from '#pages/sandbox/sandboxFieldAimEnergy.js';

const dataset = JSON.parse(
  readFileSync(new URL('../../../reference/realism.v1.json', import.meta.url), 'utf8'),
);

test('every browser barrier row is the Reference_Dataset entry of the same id', () => {
  const byId = new Map(dataset.entries.map((e) => [e.id, e]));
  assert.ok(REFERENCE_BARRIERS.length >= 4);
  for (const r of REFERENCE_BARRIERS) {
    const e = byId.get(r.id);
    assert.ok(e, `${r.id} is in reference/realism.v1.json`);
    assert.deepEqual([r.species, r.kj, 'kJ/mol'], [e.species, e.value, e.unit], r.id);
    assert.equal(r.kind, e.quantity === 'barrier_height' ? 'barrier' : 'Ea', r.id);
  }
});

test('formula keys and labels', () => {
  assert.equal(formulaOfSymbols(['O', 'H']), 'HO');
  assert.equal(formulaOfSymbols(['H', 'O', 'O', 'H']), 'H2O2');
  assert.equal(formulaOfString('OH'), 'HO');
  assert.equal(formulaOfString('O(3P)'), 'O');
  assert.equal(formulaOfString('Cl2'), 'Cl2');
  assert.deepEqual(
    [bondLabel('H', 'O'), bondLabel('H', 'H'), bondLabel('Cl', 'H')],
    ['O–H', 'H–H', 'Cl–H'],
  );
  assert.deepEqual(
    [formatKj(20.5), formatKj(459.4), formatKj(34596), formatKj(NaN)],
    ['20.5', '459', '34596', '—'],
  );
});

// Knallgas-like scene: H₂ (1–2), O₂ (3–4), OH (5–6), a free H (7).
const atoms = [
  [1, 'H'],
  [2, 'H'],
  [3, 'O'],
  [4, 'O'],
  [5, 'O'],
  [6, 'H'],
  [7, 'H'],
].map(([id, symbol]) => ({ id, symbol, mass: symbol === 'H' ? 1.008 : 15.999 }));
const bonds = [
  { a: 1, b: 2, De: 432 },
  { a: 3, b: 4, De: 498 },
  { a: 5, b: 6, De: 459 },
];

test('molecule: its own bonds and the barriers of reactions it starts, with partners in the scene', () => {
  const h2 = aimReferences([1, 2], atoms, bonds);
  assert.deepEqual(h2.bonds, [{ label: 'H–H', kj: 432 }]);
  // OH + H₂ (20.5) and H + H₂ (40.17); Cl + H₂ (32.89) is left out, no Cl in the scene.
  assert.deepEqual(
    h2.barriers.map((b) => [b.id, b.label, b.kj]),
    [
      ['rxn.oh_h2.barrier', 'OH + H₂', 20.5],
      ['rxn.h_h2.barrier', 'H + H₂', 40.17],
    ],
  );
  const oh = aimReferences([5, 6], atoms, bonds, { max: 3 });
  assert.deepEqual(
    oh.barriers.map((b) => b.id),
    ['rxn.oh_h2.barrier'],
  );
});

test('free atom: the scene bonds it can hit; atom inside a molecule: its bonds, no barriers', () => {
  const h = aimReferences([7], atoms, bonds);
  assert.deepEqual(h.bonds, [
    { label: 'H–H', kj: 432 },
    { label: 'O–H', kj: 459 },
  ]);
  assert.deepEqual(
    h.barriers.map((b) => b.id),
    ['rxn.h_h2.barrier'],
  );
  const o = aimReferences([3], atoms, bonds);
  assert.deepEqual(o, { bonds: [{ label: 'O–O', kj: 498 }], barriers: [] });
  assert.deepEqual(aimReferences([], atoms, []), { bonds: [], barriers: [] });
});
