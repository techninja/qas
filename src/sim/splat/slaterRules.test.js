/**
 * Slater's rules and ground-state configurations (canvas-first-ui task 15.1,
 * Req 21.1): Z_eff against the values Slater's 1930 rules give in the
 * textbooks, the configurations of the kernel elements against
 * `elements.js`, and the H 1s radii.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENTS } from '#data/elements.js';
import {
  configuration,
  meanRadius,
  nStar,
  peakRadius,
  slaterZeff,
  valenceShell,
} from '#sim/splat/slaterRules.js';

const close = (/** @type {number} */ a, /** @type {number} */ b, tol = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const zeff = (/** @type {number} */ Z, /** @type {number} */ n, /** @type {number} */ l) =>
  slaterZeff(Z, configuration(Z), n, l);

test('Slater Z_eff matches the published values', () => {
  // Slater 1930 rules; e.g. N 2p 3.90, Fe 3d 6.25, Fe 4s 3.75, Br 4p 7.60.
  const cases = [
    [1, 1, 0, 1.0],
    [6, 2, 1, 3.25],
    [7, 2, 1, 3.9],
    [8, 2, 1, 4.55],
    [9, 2, 1, 5.2],
    [11, 3, 0, 2.2],
    [17, 3, 1, 6.1],
    [19, 4, 0, 2.2],
    [26, 3, 2, 6.25],
    [26, 4, 0, 3.75],
    [35, 4, 1, 7.6],
    [53, 5, 1, 7.6],
  ];
  for (const [Z, n, l, want] of cases) close(zeff(Z, n, l), want);
  // H⁻ (1s²): the other 1s electron screens 0.30.
  close(slaterZeff(1, configuration(1, -1), 1, 0), 0.7);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(nStar), [1, 2, 3, 3.7, 4.0, 4.2]);
});

/** "[Ne] 3s² 3p⁵" → { "1s": 2, … }. @param {string} s */
function parseConfig(s) {
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const CORE = {
    '[He]': '1s² ',
    '[Ne]': '1s² 2s² 2p⁶ ',
    '[Ar]': '1s² 2s² 2p⁶ 3s² 3p⁶ ',
    '[Kr]': '1s² 2s² 2p⁶ 3s² 3p⁶ 3d¹⁰ 4s² 4p⁶ ',
  };
  const text = s.replace(/\[\w+\]/, (m) => CORE[/** @type {keyof typeof CORE} */ (m)]);
  /** @type {Record<string, number>} */
  const out = {};
  for (const [, nl, e] of text.matchAll(/(\d[spdf])([⁰-⁹¹²³]+)/g)) {
    out[nl] = Number([...e].map((c) => SUP.indexOf(c)).join(''));
  }
  return out;
}

test('configurations match elements.js for every kernel element', () => {
  for (const el of Object.values(ELEMENTS)) {
    /** @type {Record<string, number>} */
    const got = {};
    for (const s of configuration(el.Z)) got[`${s.n}${'spdf'[s.l]}`] = s.e;
    assert.deepEqual(got, parseConfig(el.config), el.symbol);
  }
});

test('ions: cations lose the highest n first, valence shells follow', () => {
  const fe2 = configuration(26, 2);
  assert.equal(
    fe2.find((s) => s.n === 4),
    undefined,
    'Fe²⁺ has no 4s',
  );
  assert.equal(fe2.find((s) => s.n === 3 && s.l === 2)?.e, 6, 'Fe²⁺ is [Ar] 3d⁶');
  const shell = (/** @type {number} */ Z, /** @type {number} */ q) =>
    valenceShell(Z, q).map((s) => `${s.n}${'spdf'[s.l]}${s.e}`);
  assert.deepEqual(shell(11, 0), ['3s1']);
  assert.deepEqual(shell(11, 1), ['2s2', '2p6'], 'Na⁺ draws its n = 2 shell');
  assert.deepEqual(shell(17, -1), ['3s2', '3p6']);
  assert.deepEqual(shell(26, 0), ['4s2', '3d6'], 'Fe draws 4s and the open 3d');
  assert.deepEqual(shell(35, 0), ['4s2', '4p5'], 'a full 3d is core');
  assert.deepEqual(shell(1, 1), [], 'H⁺ has no electrons');
});

test('H 1s: radial peak 1 a₀, mean 1.5 a₀', () => {
  const [h] = valenceShell(1);
  close(peakRadius(h.nStar, h.zeff), 1);
  close(meanRadius(h.nStar, h.zeff), 1.5);
  close(h.meanA0, 1.5);
});
