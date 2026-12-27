/**
 * Element_Note and Isotope_Step (tasks 26.1, 26.2): the design §26 table in
 * the default C major-pentatonic, the period and column order on every scale
 * and key across every group (the d/f column between groups 2 and 13), a
 * heavier isotope strictly lower, every note in scale, and the block →
 * timbre lookup.
 *
 * **Validates: Requirements 33.10, 33.11, 33.12, 33.13, 33.14, 33.15**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENTS } from '#data/elements.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { KEYS, SCALES, isInScale, quantise } from './audioScale.js';
import {
  BLOCK_TIMBRE,
  COL,
  DF_COLUMN,
  REG_STEP,
  SYMBOLS,
  elementMidi,
  elementNote,
  elementPosition,
  elementSemis,
  elementTimbre,
  elementVoice,
  isotopeStep,
  noteColumn,
  positionOf,
} from './audioElement.js';

const SCALE_KEYS = Object.keys(SCALES).flatMap((scale) => KEYS.map((key) => ({ scale, key })));
/** Each element's Element_Note (MIDI, most common isotope) on every scale and key. */
const NOTES = SCALE_KEYS.map(({ scale, key }) => ({
  scale,
  key,
  at: new Map(SYMBOLS.map((s) => [s, elementMidi(s, undefined, scale, key)])),
}));
const pos = (/** @type {string} */ s) => /** @type {any} */ (positionOf(s));
const byPeriod = Map.groupBy(SYMBOLS, (s) => pos(s).period);
/** The kernel Element_Table and the periodic-table tour. */
const SOUNDED = [...EL_SYMBOLS, 'He', 'Li', 'Ne', 'Al', 'Si'];

test('the design table reproduces in the default C major-pentatonic', () => {
  const table =
    'H -12 262, He 0 523, Li -17 196, C -12 262, N -10 294, O -8 330, F -7 330, Ne -5 392, Na -22 147, Mg -20 165, Al -18 196, Si -17 196, P -15 220, S -13 262, Cl -12 262, Ar -10 294, K -27 110, Fe -24 131, Br -17 196, I -22 147';
  for (const row of table.split(', ')) {
    const [sym, semis, hz] = row.split(' ');
    assert.equal(elementSemis(sym), +semis, `${sym} semis`);
    assert.equal(Math.round(elementNote(sym)), +hz, `${sym} Hz`);
  }
  const o = EL_SYMBOLS.indexOf('O');
  assert.equal(elementNote(o, 15.999), elementNote('O'), 'a Snapshot index names the element too');
});

test('across a whole period, d and f blocks included, the note never goes down left to right', () => {
  // Z order is the left-to-right order of the long-form table: s, then f, d, p.
  for (const [period, syms] of byPeriod) {
    const gas = /** @type {string} */ (syms.at(-1));
    assert.deepEqual([pos(gas).group, elementSemis(gas)], [18, REG_STEP * (1 - period)]);
    for (let i = 1; i < syms.length; i++)
      assert.ok(elementSemis(syms[i]) >= elementSemis(syms[i - 1]), `${syms[i]} semis`);
    for (const { scale, key, at } of NOTES)
      for (let i = 1; i < syms.length; i++)
        assert.ok(at.get(syms[i]) >= at.get(syms[i - 1]), `${syms[i]} in ${scale} ${key}`);
  }
  assert.ok(COL[2] < COL[DF_COLUMN] && COL[DF_COLUMN] < COL[13], 'd/f between groups 2 and 13');
  for (const [a, b] of 'Ca Sc,Zn Ga,Ba La,Hg Tl'.split(',').map((p) => p.split(' ')))
    assert.ok(elementSemis(b) > elementSemis(a), `the d/f column steps up: ${a} < ${b}`);
});

test('a later period is never higher than an earlier one in the same column', () => {
  const column = (/** @type {string} */ s) => noteColumn(pos(s));
  for (const a of SYMBOLS)
    for (const b of SYMBOLS) {
      const gap = pos(b).period - pos(a).period;
      if (gap <= 0 || column(a) !== column(b)) continue;
      assert.equal(elementSemis(a) - elementSemis(b), REG_STEP * gap, `${b} under ${a}`);
      for (const { scale, key, at } of NOTES)
        assert.ok(at.get(b) <= at.get(a), `${b} under ${a} in ${scale} ${key}`);
    }
});

test('a heavier isotope is strictly lower: H > D > T, ¹²C > ¹³C, ³⁵Cl > ³⁷Cl', () => {
  const runs = [
    { sym: 'H', masses: [1.008, 2.014, 3.016] },
    { sym: 'H', masses: [1, 2, 3] },
    { sym: 'C', masses: [12.011, 13.003] },
    { sym: 'Cl', masses: [34.969, 36.966] },
  ];
  for (const { scale, key } of SCALE_KEYS)
    for (const { sym, masses } of runs) {
      const f = masses.map((m) => elementNote(sym, m, scale, key));
      assert.ok(f.every((x) => isInScale(x, scale, key)));
      for (let i = 1; i < f.length; i++)
        assert.ok(f[i] < f[i - 1], `${sym} ${masses[i]} in ${scale} ${key}`);
    }
  // Every listed isotope of a kernel element: one degree per rank, the most common on the table note.
  for (const [sym, rec] of Object.entries(ELEMENTS)) {
    assert.equal(elementNote(sym, rec.defaultMass), elementNote(sym), `${sym} default mass`);
    const steps = rec.isotopes.map((m) => isotopeStep(sym, m));
    assert.deepEqual(
      steps,
      steps.map((_, i) => steps[0] + i),
      `${sym} ranks`,
    );
    const f = rec.isotopes.map((m) => elementNote(sym, m));
    for (let i = 1; i < f.length; i++) assert.ok(f[i] < f[i - 1], `${sym} isotope ${i}`);
  }
  assert.equal(isotopeStep('Ar', 39.948), 0, 'the kernel atomic weight is the most common isotope');
  assert.equal(isotopeStep('He', 3), 0, 'no isotope list outside the kernel table');
});

test('every Element_Note is in scale, and quantising it changes nothing', () => {
  for (const { scale, key } of SCALE_KEYS)
    for (const sym of SYMBOLS) {
      const f = elementNote(sym, undefined, scale, key);
      assert.ok(isInScale(f, scale, key), `${sym} in ${scale} ${key}`);
      assert.equal(quantise(f, scale, key), f);
      if (SOUNDED.includes(sym)) assert.ok(f > 100 && f < 1000, `${sym} ${f} Hz, ${scale} ${key}`);
    }
});

test('the block sets the timbre; a d- or f-block element takes the d/f column', () => {
  assert.deepEqual(BLOCK_TIMBRE, { s: 'sine', p: 'triangle', d: 'bell', f: 'softBell' });
  assert.deepEqual(
    ['H', 'He', 'O', 'Fe', 'Ce'].map((s) => elementTimbre(s)),
    ['sine', 'sine', 'triangle', 'bell', 'softBell'],
  );
  for (const sym of SYMBOLS.filter((s) => pos(s).block === 'd' || pos(s).block === 'f'))
    assert.equal(elementSemis(sym), -REG_STEP * (pos(sym).period - 1) + COL[DF_COLUMN], sym);
  assert.deepEqual(elementVoice('Fe'), { freq: elementNote('Fe'), timbre: 'bell' });
  assert.deepEqual(elementVoice('O', 18), { freq: elementNote('O', 18), timbre: 'triangle' });
  assert.deepEqual([elementVoice('Xx'), elementVoice(99), elementNote('Xx')], [null, null, NaN]);
});

test('positions follow the filling order for Z 1…118', () => {
  const want =
    '1 1 1 s, 2 1 18 s, 5 2 13 p, 10 2 18 p, 19 4 1 s, 21 4 3 d, 26 4 8 d, 30 4 12 d, 31 4 13 p, 53 5 17 p, 57 6 - f, 70 6 - f, 71 6 3 d, 86 6 18 p, 103 7 3 d, 118 7 18 p';
  for (const row of want.split(', ')) {
    const [Z, period, group, block] = row.split(' ');
    const g = group === '-' ? null : +group;
    assert.deepEqual(elementPosition(+Z), { period: +period, group: g, block }, `Z ${Z}`);
  }
  assert.deepEqual([0, 119, 1.5, NaN].map(elementPosition), [null, null, null, null]);
  assert.equal(SYMBOLS.length, 118);
  for (const rec of Object.values(ELEMENTS)) assert.equal(SYMBOLS[rec.Z - 1], rec.symbol);
  const lengths = [...byPeriod.values()].map((s) => s.length);
  assert.deepEqual(lengths, [2, 8, 8, 18, 18, 32, 32]);
});
