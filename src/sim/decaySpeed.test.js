/**
 * The Decay_Speed_Control's rules and text (subatomic-expansion task 13.5;
 * design Component 24): the Auto_Clock of the design's table, clamped at 1
 * and 10³⁰; Auto's factor-of-2 window; the menu entries with "Scene ×…"
 * only for a scene with its own clock; the button, the half-life and the
 * note with its Illustrative_Marker reason (Req 42.8, 9.4, 23.3).
 * **Validates: Requirements 42.1, 42.3, 42.4, 42.8, 9.4, 23.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from './decaySpeed.js';
import { SIM_S_PER_S, shownSeconds } from './decayClock.js';
import { forgetFullTier, setFullTier } from './nuclideFull.js';

const f32 = (/** @type {number} */ x) => Math.fround(x);
const YEAR = 31556926;

test('the Auto_Clock shows the shortest half-life as about 1 s, clamped at 1 and 10³⁰', () => {
  const rows = [
    [f32(7e-4), 7.8e9], // ²⁹⁴Og (a Full_Tier f32)
    [f32(9e-3), 1e11], // ²⁹⁰Lv
    [f32(0.13), 1.4e12], // ²⁸⁶Fl
    [1499.4, 1.7e16], // ¹²⁸I
    [12.32 * 365.24219878 * 86400, 4.3e21], // ³H
    [4.463e9 * YEAR, 1e30], // ²³⁸U, clamped
    [8.19e-17, 1], // ⁸Be, clamped
  ];
  for (const [t, want] of rows) {
    assert.equal(D.autoClock(t), want, `t½ ${t} s`);
    const shown = shownSeconds(t, D.autoClock(t));
    if (!D.autoClamped(t)) assert.ok(shown > 0.95 && shown < 1.06, `${t} s shows ${shown} s`);
  }
  assert.ok(Math.abs(shownSeconds(4.463e9 * YEAR, 1e30) - 1.6) < 0.05, '²³⁸U shows 1.6 s');
  assert.deepEqual([D.autoClamped(4.463e9 * YEAR), D.autoClamped(8.19e-17)], [true, true]);
  assert.ok(Number.isNaN(D.autoTarget(0)) && Number.isNaN(D.autoTarget(Infinity)));
  assert.equal(D.autoTarget(f32(7e-4)), f32(7e-4) / SIM_S_PER_S, 'unrounded');
});

test('Auto sends only outside a factor of 2, or with no usable factor', () => {
  const t = 7.8e9;
  const cases = [
    [7.8e9, false],
    [4e9, false],
    [1.56e10, false],
    [3.8e9, true],
    [1.6e10, true],
    [1, true],
    [0, true],
    [null, true],
    [NaN, true],
  ];
  for (const [current, want] of cases) assert.equal(D.autoSend(current, t), want, `${current}`);
});

test('the menu offers the presets, Auto, and the scene’s own clock', () => {
  assert.deepEqual(D.PRESETS, [1, 1e6, 1e12, 1e18, 1e24]);
  const plain = D.choices(null);
  assert.deepEqual(
    plain.map((c) => c.text),
    ['×1', '×10⁶', '×10¹²', '×10¹⁸', '×10²⁴', 'Auto'],
  );
  assert.deepEqual(
    plain.map((c) => Number(c.key)).slice(0, 5),
    D.PRESETS,
    'each key reads back as its factor',
  );
  assert.deepEqual(D.choices(4.32e20).at(-1), { key: 'scene', text: 'Scene ×4.3×10²⁰' });
  const v = (mode, factor) => ({ mode, factor, sceneFactor: null, shortest: null });
  assert.deepEqual(
    [D.checkedKey(v('fixed', 1e24)), D.checkedKey(v('auto', 7.8e9)), D.checkedKey(v('scene', 1))],
    ['1e+24', 'auto', 'scene'],
  );
  assert.deepEqual(
    [v('fixed', 1e12), v('auto', 7.8e9), v('scene', 4.32e20), v('auto', null), v('fixed', 1)].map(
      D.buttonText,
    ),
    ['Decay ×10¹²', 'Decay · Auto ×7.8×10⁹', 'Decay · Scene ×4.3×10²⁰', 'Decay · Auto', 'Decay ×1'],
  );
});

test('the note names the shortest, its real half-life and what it shows at 1×', () => {
  const og = { halfLifeS: f32(7e-4), nuclide: 4376, count: 1, z: 118, n: 176, isomer: 0 };
  const h3 = {
    halfLifeS: 12.32 * 365.24219878 * 86400,
    nuclide: 3,
    count: 2,
    z: 1,
    n: 2,
    isomer: 0,
  };
  const u = { halfLifeS: 4.463e9 * YEAR, nuclide: 1, count: 1, z: 92, n: 146, isomer: 0 };
  const v = (mode, factor, shortest) => ({ mode, factor, sceneFactor: null, shortest });
  const shownOg = ' · shown ≈ 1 s (clock ×7.8×10⁹)';
  assert.equal(D.noteView(v('auto', 7.8e9, og)).text, `shortest: ²⁹⁴Og, t½ 700 µs${shownOg}`);
  setFullTier(JSON.parse(readFileSync(new URL('../data/nuclidesFull.json', import.meta.url), 'utf8'))); // prettier-ignore
  const auto = D.noteView(v('auto', 7.8e9, og));
  forgetFullTier();
  assert.equal(auto.text, `shortest: ²⁹⁴Og, t½ 0.7 ms${shownOg}`, 'NUBASE2020’s text, as the Inspector'); // prettier-ignore
  assert.equal(auto.illustrative, true);
  assert.match(auto.why, /7\.8×10⁹ times faster than in nature.*illustrative/);
  assert.deepEqual(D.noteView(v('fixed', 1, h3)), {
    text: 'shortest: ³H (2 atoms), t½ 12.32 y · real half-life',
    illustrative: false,
    why: '',
  });
  assert.equal(D.noteView(v('auto', 1.4e12, null)).text, 'no decaying nuclide here');
  assert.equal(D.noteView(v('auto', 1.4e12, null)).illustrative, true, 'the factor is not 1');
  assert.match(D.noteView(v('auto', 1e30, u)).text, /t½ 4\.463 Gy · shown ≈ 1\.6 s .* · Auto clamped at ×10³⁰$/); // prettier-ignore
  assert.deepEqual(D.noteView(v('auto', null, og)), { text: '', illustrative: false, why: '' });
  assert.deepEqual([433036.8125, 1499.4, 0.13, 2e-7, 3e-12].map(D.halfLifeText), [
    '5.012 d',
    '24.99 min',
    '130 ms',
    '200 ns',
    '0.003 ns',
  ]);
});
