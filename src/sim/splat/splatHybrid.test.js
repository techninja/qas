/**
 * Hybridization detection of Orbitals_Mode (canvas-first-ui task 21.3,
 * Req 30.16, 30.17): the Lewis bond orders read from a bond graph, the
 * hybrid of each atom from its coordination and bond orders, the electrons
 * each lobe draws, and the noble-gas shells drawn spherical.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { ELEMENTS } from '#data/elements.js';
import { bondOrders, covalence, hybridization } from '#sim/splat/splatHybrid.js';
import { lobeElectrons, nobleShell } from '#sim/splat/splatHybrid.js';

/**
 * Molecules as atomic numbers and bond pairs (0-based).
 * @type {Record<string, [number[], [number, number][]]>}
 */
const MOLECULES = {
  'H₂O': [[8, 1, 1], [[0, 1], [0, 2]]],
  'NH₃': [[7, 1, 1, 1], [[0, 1], [0, 2], [0, 3]]],
  'CH₄': [[6, 1, 1, 1, 1], [[0, 1], [0, 2], [0, 3], [0, 4]]],
  'CO₂': [[6, 8, 8], [[0, 1], [0, 2]]],
  'N₂': [[7, 7], [[0, 1]]],
  'O₂': [[8, 8], [[0, 1]]],
  HF: [[9, 1], [[0, 1]]],
  HCN: [[1, 6, 7], [[0, 1], [1, 2]]],
  'C₂H₄': [[6, 6, 1, 1, 1, 1], [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5]]],
}; // prettier-ignore
/** Neighbour lists of a bond list over n atoms. @param {number} n @param {[number, number][]} bonds */
const graph = (n, bonds) => {
  const nb = Array.from({ length: n }, () => /** @type {number[]} */ ([]));
  for (const [a, b] of bonds) (nb[a].push(b), nb[b].push(a));
  return nb;
};
/** The hybrid kind and bond orders of every atom of a molecule. @param {string} name */
const perceive = (name) => {
  const [Z, bonds] = MOLECULES[name];
  const ord = bondOrders(Z, graph(Z.length, bonds));
  return { ord, h: Z.map((z, k) => hybridization(z, ord[k])) };
};

test('covalence: the usual number of bonds of each element', () => {
  const want = { H: 1, C: 4, N: 3, O: 2, F: 1, Na: 1, Mg: 2, P: 3, S: 2, Cl: 1, Ar: 0, Br: 1 };
  for (const [s, c] of Object.entries(want)) assert.equal(covalence(ELEMENTS[s].Z), c, s);
  assert.equal(covalence(26), 0, 'Fe (a d shell): no multiple bonds read');
});

test('bond orders from the graph: N≡N, O=O, O=C=O, H–C≡N, C=C, single bonds elsewhere', () => {
  assert.deepEqual(perceive('N₂').ord, [[3], [3]]);
  assert.deepEqual(perceive('O₂').ord, [[2], [2]]);
  assert.deepEqual(perceive('CO₂').ord, [[2, 2], [2], [2]]);
  assert.deepEqual(perceive('HCN').ord, [[1], [1, 3], [3]]);
  assert.deepEqual(perceive('C₂H₄').ord.slice(0, 2), [
    [2, 1, 1],
    [2, 1, 1],
  ]);
  for (const name of ['H₂O', 'NH₃', 'CH₄', 'HF'])
    assert.ok(
      perceive(name)
        .ord.flat()
        .every((o) => o === 1),
      name,
    );
  // Benzene (C 0–5 in a ring, H 6–11) gets a Kekulé structure: each C with one double bond.
  const ring = [0, 1, 2, 3, 4, 5].flatMap((k) => [[k, (k + 1) % 6], [k, k + 6]]); // prettier-ignore
  const kek = bondOrders(
    [6, 6, 6, 6, 6, 6, 1, 1, 1, 1, 1, 1],
    graph(12, /** @type {any} */ (ring)),
  );
  const carbons = kek.slice(0, 6);
  assert.ok(
    carbons.every((o) => o.filter((x) => x === 2).length === 1),
    JSON.stringify(kek),
  );
  assert.ok(
    kek.flat().every((x) => x <= 2),
    'no triple bonds',
  );
});

test('hybridization: sp³ for H₂O, NH₃, CH₄ and HF; sp² for O₂ and the O of CO₂; sp for N₂ and the C of CO₂', () => {
  const kind = (/** @type {string} */ name) => perceive(name).h.map((h) => h?.kind ?? null);
  assert.deepEqual(kind('H₂O'), ['sp3', null, null], 'H draws its 1s');
  assert.deepEqual(kind('NH₃'), ['sp3', null, null, null]);
  assert.deepEqual(kind('CH₄'), ['sp3', null, null, null, null]);
  assert.deepEqual(kind('HF'), ['sp3', null]);
  assert.deepEqual(kind('O₂'), ['sp2', 'sp2']);
  assert.deepEqual(kind('CO₂'), ['sp', 'sp2', 'sp2']);
  assert.deepEqual(kind('N₂'), ['sp', 'sp']);
  assert.deepEqual(kind('HCN'), [null, 'sp', 'sp']);
  assert.deepEqual(kind('C₂H₄').slice(0, 2), ['sp2', 'sp2']);
  const [o] = perceive('H₂O').h;
  assert.deepEqual(o, { kind: 'sp3', sigma: 2, lone: 2, radical: 0, pi: 0 });
  assert.deepEqual(perceive('NH₃').h[0], { kind: 'sp3', sigma: 3, lone: 1, radical: 0, pi: 0 });
  assert.deepEqual(perceive('HF').h[0], { kind: 'sp3', sigma: 1, lone: 3, radical: 0, pi: 0 });
  assert.deepEqual(perceive('N₂').h[0], { kind: 'sp', sigma: 1, lone: 1, radical: 0, pi: 2 });
  assert.deepEqual(perceive('O₂').h[0], { kind: 'sp2', sigma: 1, lone: 2, radical: 0, pi: 1 });
  assert.deepEqual(perceive('CO₂').h[0], { kind: 'sp', sigma: 2, lone: 0, radical: 0, pi: 2 });
  // The same from the orders alone, as the user would read them off the bond list.
  assert.equal(hybridization(6, [1, 1, 1, 1])?.kind, 'sp3', 'C with 4 single bonds');
  assert.equal(hybridization(8, [1, 1])?.kind, 'sp3', 'O with 2');
  assert.equal(hybridization(6, [2, 1, 1])?.kind, 'sp2', 'a double bond');
  assert.equal(hybridization(6, [3, 1])?.kind, 'sp', 'a triple bond');
  assert.deepEqual(
    hybridization(8, [1]),
    { kind: 'sp3', sigma: 1, lone: 2, radical: 1, pi: 0 },
    'OH•',
  );
});

test('isolated atoms, H, Na and d shells draw no hybrid', () => {
  for (const s of EL_SYMBOLS) assert.equal(hybridization(ELEMENTS[s].Z, []), null, `${s} alone`);
  assert.equal(hybridization(1, [1]), null, 'H: 1s');
  assert.equal(hybridization(11, [1]), null, 'Na: steric number 1');
  assert.equal(hybridization(26, [1, 1]), null, 'Fe: d valence shell');
  assert.equal(hybridization(6, [1, 1, 1, 1, 1]), null, 'more than 4 neighbours');
  assert.equal(hybridization(12, [1, 1])?.kind, 'sp', 'Mg in MgCl₂ (its p orbitals empty)');
  assert.equal(hybridization(12, [1, 1])?.pi, 0);
});

test('lobe electrons: 1 per σ lobe, 2 per lone pair, 1 per π; a charge state shifts the shared lobes', () => {
  const water = /** @type {import('#sim/splat/splatHybrid.js').Hybrid} */ (
    hybridization(8, [1, 1])
  );
  const per = (/** @type {any} */ h, /** @type {any} */ e) =>
    h.sigma * e.sigma + h.lone * e.lone + h.radical * e.radical + h.pi * e.pi;
  const o0 = lobeElectrons(water, 6);
  assert.deepEqual([o0.sigma, o0.lone], [1, 2], 'O in water');
  const o1 = lobeElectrons(water, 7);
  assert.deepEqual([o1.sigma, o1.lone], [1.5, 2], 'O⁻: the extra electron in the O–H lobes');
  const co2 = /** @type {any} */ (hybridization(6, [2, 2]));
  const c1 = lobeElectrons(co2, 3);
  assert.deepEqual([c1.sigma, c1.pi], [0.75, 0.75], 'C⁺ of CO₂: one electron fewer over σ and π');
  const oh = /** @type {any} */ (hybridization(8, [1]));
  assert.equal(lobeElectrons(oh, 7).radical, 2, 'OH⁻ state: the radical lobe fills first');
  for (const [h, e] of [
    [water, 6],
    [water, 7],
    [water, 5],
    [co2, 4],
    [co2, 3],
    [oh, 7],
    [oh, 6],
  ])
    assert.ok(Math.abs(per(h, lobeElectrons(/** @type {any} */ (h), +e)) - +e) < 1e-12, `${e}`);
});

test('noble-gas shells (drawn as their spherical average)', () => {
  for (const [Z, q] of [[18, 0], [11, 1], [17, -1], [9, -1], [1, -1], [8, -2], [2, 0]])
    assert.equal(nobleShell(Z, q), true, `${Z} ${q}`);
  for (const [Z, q] of [[8, 0], [8, -1], [12, 0], [1, 0], [26, 0], [11, 0]])
    assert.equal(nobleShell(Z, q), false, `${Z} ${q}`);
}); // prettier-ignore
