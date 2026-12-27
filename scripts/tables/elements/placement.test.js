/**
 * The Placement_Defaults (subatomic-expansion task 13.7; design Component
 * 25, OD21): the three rules on hand-made rows, and on the committed
 * Full_Tier the 84 abundant and 34 measured defaults, the notable ones (¹H,
 * ⁹⁷Tc, ¹⁴⁵Pm, ²³⁸U, ²⁹⁴Og) and the 10 elements whose default differs from
 * the kernel's `natural_index`, as the design's research lists them. The
 * committed `PLACE` records are these.
 * **Validates: Requirements 43.1, 43.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLACE, placeOf } from '#data/elementsAll.js';
import { SYMBOLS } from '#sim/nuclideFormat.js';
import {
  branchValue,
  dominantMode,
  measuredDecay,
  placementDefaults,
  readFullTier,
} from './placement.js';

const doc = readFullTier();
const { places, errors } = placementDefaults(doc);
const label = (/** @type {number} */ z) => `${z + places[z - 1].n}${SYMBOLS[z]}`;

/** The kernel's `natural_index`: the most abundant isotope, else the longest-lived bound ground state. */
function naturalIndex(/** @type {number} */ z) {
  const gs = doc.nuclides.filter((/** @type {any[]} */ r) => r[0] === z && r[2] === 0);
  const best = (/** @type {any[][]} */ rs, /** @type {(r: any[]) => number} */ k) =>
    rs.reduce((b, r) => (!b || k(r) > k(b) ? r : b), null);
  const t = (/** @type {any[]} */ r) => (r[4].includes('S') ? Infinity : (r[7][3] ?? NaN));
  return (best(
    gs.filter((r) => r[8]?.[0] > 0),
    (r) => r[8][0],
  ) ??
    best(
      gs.filter((r) => !r[4].includes('U') && !Number.isNaN(t(r))),
      t,
    ))[1];
}

test('the dominant mode and the measured-decay test', () => {
  assert.deepEqual(
    ['~100', '?', '<10', '>50', '8.3#', '59'].map(branchValue),
    [100, 0, 5, 25, 8.3, 59],
  );
  const cn282 = [['SF', '~100', null, null, null, null, null, ''], ['A', '?', null, 110, 168, 10150, 200, '1#']]; // prettier-ignore
  assert.equal(dominantMode(cn282)?.[0], 'SF', 'fission ~100 % against α ?');
  assert.equal(
    dominantMode([
      ['A', '?'],
      ['SF', '?'],
    ])?.[0],
    'A',
    'a tie goes to the first listed',
  );
  assert.ok(measuredDecay(cn282[0]), 'fission has no Q and counts as measured');
  assert.ok(!measuredDecay(cn282[1]), 'Q_α from an estimated mass');
  assert.ok(measuredDecay(['A', '~100', null, 116, 174, 11867.3266, 31.3, '1']), '²⁹⁴Og α');
  assert.ok(!measuredDecay(null));
});

test('a made-up element: abundance first, then a measured decay, then the natural rule', () => {
  const row = (
    /** @type {number} */ n,
    /** @type {string} */ flags,
    /** @type {number | null} */ t,
    /** @type {any} */ ab,
    /** @type {any[]} */ modes,
  ) => [
    // prettier-ignore
    1,
    n,
    0,
    `x${n}`,
    flags,
    1 + n,
    1,
    [t === null ? null : String(t), 's', null, t],
    ab,
    modes,
    null,
  ];
  const alpha = (/** @type {string} */ src) => [['A', '100', null, 0, 0, 5000, 1, src]];
  const pick = (/** @type {any[][]} */ rows) => placementDefaults({ nuclides: rows }).places[0];
  const measured = row(3, '', 10, null, alpha('1'));
  const estimated = row(4, 'e', 1e6, null, alpha('1'));
  const estimatedQ = row(5, '', 1e5, null, alpha('1#'));
  assert.deepEqual(pick([measured, estimated, estimatedQ]), { n: 3, a: 4, reason: 'measured' });
  assert.deepEqual(pick([row(2, '', null, [0.9, 0.01], []), measured]), {
    n: 2,
    a: 3,
    reason: 'abundant',
  });
  assert.deepEqual(pick([estimated, estimatedQ]), { n: 4, a: 5, reason: 'natural' });
  const unbound = placementDefaults({ nuclides: [row(6, 'U', 1, null, alpha('1'))] });
  assert.match(unbound.errors[0], /^Z 1: no bound ground state/);
});

test('the committed Full_Tier: 84 abundant, 34 measured, ²⁹⁴Og for oganesson', () => {
  assert.deepEqual(errors, []);
  assert.equal(places.length, 118);
  const count = (/** @type {string} */ k) => places.filter((p) => p.reason === k).length;
  assert.deepEqual([count('abundant'), count('measured'), count('natural')], [84, 34, 0]);
  const notable = [1, 43, 61, 84, 92, 118].map((z) => [label(z), places[z - 1].reason]);
  assert.deepEqual(notable, [
    ['1H', 'abundant'],
    ['97Tc', 'measured'],
    ['145Pm', 'measured'],
    ['209Po', 'measured'],
    ['238U', 'abundant'],
    ['294Og', 'measured'],
  ]);
  // OD21: these 10 differ from the kernel's natural nuclide; every other Z keeps it.
  const differ = places
    .map((p, i) => [i + 1, p.n])
    .filter(([z, n]) => naturalIndex(z) !== n)
    .map(([z, n]) => `${z + naturalIndex(z)}${SYMBOLS[z]}→${z + n}${SYMBOLS[z]}`);
  assert.deepEqual(differ, [
    ...['261No→259No', '266Rf→267Rf', '269Hs→270Hs', '279Mt→277Mt', '282Ds→281Ds'],
    ...['282Rg→281Rg', '285Cn→281Cn', '289Nh→286Nh', '292Mc→290Mc', '295Og→294Og'],
  ]);
  // The generated records are the rules' (check.js compares the text too).
  assert.deepEqual(PLACE, places);
  assert.deepEqual(placeOf(118), { n: 176, a: 294, reason: 'measured' });
  assert.equal(placeOf(119), null);
});
