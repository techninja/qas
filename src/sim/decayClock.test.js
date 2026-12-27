/**
 * The Decay_Clock on the page (subatomic-expansion task 3.16; Req 9.4, 23.1,
 * 23.3): a NUBASE2020 half-life in seconds, the time it shows at 1× under
 * the scene's factor, the Inspector's stability line with the clock next to
 * the half-life and its Illustrative_Marker (nothing added at s = 1, for a
 * stable nuclide, or before the worker answers), the note next to a count,
 * and the `decayInfo` read: asked once while fresh, again for a new scene.
 * **Validates: Requirements 9.4, 23.1, 23.3**
 */
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { COMP_FLAG } from './simProtocol.js';
import { compositionView } from './inspectorComp.js';
import { halfLifeSeconds } from './nuclideFormat.js';
import * as C from './decayClock.js';

afterEach(() => {
  bridge.client = null;
  SimState.subatomic = false;
  SimState.activeExperiment = null;
});

test('half-lives in seconds and the time they show at 1×', () => {
  const Y = 365.24219878 * 86400;
  assert.equal(halfLifeSeconds('12.32 y'), 12.32 * Y);
  assert.equal(halfLifeSeconds('24.99 m'), 24.99 * 60);
  assert.equal(halfLifeSeconds('~2# ms'), 2e-3);
  assert.equal(halfLifeSeconds('1.5e-5 s'), 1.5e-5);
  assert.ok([null, 'p-unst', '3 parsecs'].every((t) => Number.isNaN(halfLifeSeconds(t))));
  assert.ok(Math.abs(C.SIM_S_PER_S / 9e-14 - 1) < 1e-12, '60 frames of 1.5 fs a second');
  // The catalog clocks (task 3.11, 3.33): ³H 10 s, ²¹⁰Po 10 s, ²²Na 69 s, ²¹⁰Bi 0.36 s, ¹²⁸I 5 s.
  const shown = [
    ['12.32 y', 4.32e20],
    ['138.376 d', 1.33e19],
    ['2.6019 y', 1.33e19],
    ['5.012 d', 1.33e19],
    ['24.99 m', 3.33e15],
  ].map(([t, s]) => C.durationText(C.shownSeconds(halfLifeSeconds(String(t)), Number(s))));
  assert.deepEqual(shown, ['10 s', '10 s', '69 s', '0.36 s', '5 s']);
  assert.deepEqual([300, 5000, 1e5, 4e6, 1e9, 1e-3, NaN].map(C.durationText), [
    '5 min',
    '83 min',
    '28 h',
    '46 d',
    '32 y',
    'under a frame',
    '—',
  ]);
});

test('the stability line shows the clock next to the half-life, marked illustrative', () => {
  const t = compositionView({ z: 1, n: 2, ne: 1, net: 0, flags: COMP_FLAG.RADIOACTIVE }); // ³H
  assert.equal(t.stability, 'radioactive · β⁻ · t½ 12.32 y');
  const v = C.clockFields(t, 4.32e20);
  assert.equal(v.stability, 'radioactive · β⁻ · t½ 12.32 y · shown ≈ 10 s (clock ×4.3×10²⁰)');
  assert.match(v.stabilityTitle, /^Half-life 12\.32 y.*Decay clock ×4\.3×10²⁰\. At 1× speed it shows as about 10 s\.$/); // prettier-ignore
  assert.equal(v.stabilityIllustrative, true);
  assert.match(v.stabilityWhy, /4\.3×10²⁰ times faster than in nature.*illustrative.*NUBASE2020/);
  assert.equal(C.clockFields(t, 1), t, 'real half-lives: nothing added');
  assert.equal(C.clockFields(t, null), t, 'no reply yet');
  assert.match(C.clockFields(t, 0).stability, /decays stopped \(clock 0\)$/);
  const stable = compositionView({ z: 1, n: 0, ne: 1, net: 0, flags: 0 });
  assert.equal(C.clockFields(stable, 4.32e20), stable, 'a stable nuclide has no clock');
  // An estimate's reason is kept beside the clock's.
  const est = { ...t, stabilityIllustrative: true, stabilityWhy: 'NUBASE2020 estimates t½.' };
  assert.match(C.clockFields(est, 1e10).stabilityWhy, /^NUBASE2020 estimates t½\. The decay clock/);
  assert.deepEqual(
    [C.clockNote(4.32e20), C.clockNote(1), C.clockNote(null)],
    [' · decay clock ×4.3×10²⁰', '', ''],
  );
});

test('decayScale reads decayInfo once while fresh and again for a new scene', async () => {
  const asked = [];
  let scale = 4.32e20;
  bridge.client = /** @type {any} */ ({ request: async (/** @type {string} */ type) => (asked.push(type), { scale }) }); // prettier-ignore
  assert.equal(C.decayScale(), null, 'the layer off: no read');
  SimState.subatomic = true;
  SimState.activeExperiment = 'tritium_decay';
  let renders = 0;
  assert.equal(
    C.decayScale(() => renders++),
    null,
    'asked, not answered yet',
  );
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([C.decayScale(), asked, renders], [4.32e20, ['decayInfo'], 1]);
  assert.equal(C.decayScale(), 4.32e20, 'fresh: not asked again');
  assert.equal(asked.length, 1);
  scale = 3.33e15;
  SimState.activeExperiment = 'neutron_activation';
  assert.equal(C.decayScale(), null, 'another scene: the old factor is not shown');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([C.decayScale(), asked.length], [3.33e15, 2]);
});
