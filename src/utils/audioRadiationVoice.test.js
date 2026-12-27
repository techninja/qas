/**
 * The Radiation_Timbres, the Bell_Pair and the Energy_Pitch_Map's anchors
 * (subatomic-expansion task 13.10; design Component 21) over the fake
 * AudioContext: each kind's voice has its timbre's oscillators, filter,
 * envelope and peak against the Bond_Note; the Bell_Pair is two FM bells
 * 70 ms apart at the 511 keV ping pitch, each through its own panner; no
 * voice builds a buffer source; and the design's example pitches hold in
 * the default key, follow the key, and stay in the band in any scale.
 *
 * **Validates: Requirements 36.3, 36.4, 36.5, 36.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';
import { freqToNote, isInScale, SCALES } from './audioScale.js';
import { BOND_E_REF, NOTE_PEAK } from './audioNotes.js';
import { MIN_RELEASE } from './audioTone.js';
import * as M from './audioRadiationMap.js';
import * as V from './audioRadiationVoice.js';

/** A Bond_Note's peak at D_e = 400 kJ/mol on its channel (0.7): the level reference. */
const BOND = (NOTE_PEAK.min + (NOTE_PEAK.max - NOTE_PEAK.min) / 2) * 0.7;
const note = (/** @type {number} */ hz) => Math.round(freqToNote(hz));
const T0 = 1;

/** Start `kind` at `keV` into a fresh context. */
function voice(/** @type {string} */ kind, /** @type {number} */ keV) {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const dest = ctx.createGain();
  const tone = /** @type {V.RadiationTone} */ (V.radiationTone(kind, keV));
  const v = V.startRadiation(ctx, dest, tone, T0);
  const by = (/** @type {string} */ k) => nodesOf(ctx, k);
  return {
    ctx,
    dest,
    tone,
    v,
    oscs: by('oscillator'),
    lps: by('biquad'),
    srcs: by('buffersource'),
  };
}

test('one timbre per kind: its oscillators, filter, envelope and peak against the Bond_Note', () => {
  assert.ok(Math.abs(BOND - 0.07) < 1e-12 && BOND_E_REF === 400, 'the 0.07 reference');
  const want = {
    alpha: [['triangle', 'triangle'], [500], 0.015, 0.16, -6],
    electron: [['sine'], [], 0.002, 0.05, -10],
    positron: [['sine'], [], 0.002, 0.05, -10],
    photon: [['sine'], [], 0.003, 0.3, -8],
    neutron: [['sine'], [800], 0.025, 0.15, -24],
    proton: [['triangle'], [1200], 0.004, 0.12, -9],
  };
  for (const [kind, [types, cutoffs, attack, decay, db]] of Object.entries(want)) {
    const { v, oscs, lps, srcs, dest, tone } = voice(kind, kind === 'alpha' ? 2000 : 100);
    assert.deepEqual(
      oscs.map((o) => o.type),
      types,
      `${kind}: oscillators`,
    );
    assert.deepEqual(lps.map((f) => [f.type, f.frequency.calls[0][1]]), cutoffs.map((c) => ['lowpass', c]), kind); // prettier-ignore
    assert.equal(srcs.length, 0, `${kind}: no buffer source, no noise`);
    assert.equal(v.amp.outputs[0], dest);
    const calls = v.amp.gain.calls;
    assert.deepEqual(calls[2], ['linear', tone.peak, T0 + attack], `${kind}: attack`);
    assert.ok(Math.abs(calls[3][2] - (T0 + attack + decay)) < 1e-12, `${kind}: decay`);
    assert.equal(calls[3][0], kind === 'photon' ? 'exp' : 'linear', `${kind}: decay shape`);
    assert.deepEqual(calls.at(-1), ['linear', 0, T0 + attack + decay + MIN_RELEASE]);
    const vsBond = 20 * Math.log10((0.5 * tone.peak) / BOND);
    assert.ok(Math.abs(vsBond - db) < 1e-9, `${kind}: ${vsBond.toFixed(2)} dB`);
    assert.ok(oscs.every((o) => o.started === T0 && o.stops[0] === v.end + MIN_RELEASE));
  }
});

test('the α bows with its octave at 0.35 under a cutoff that opens with energy; e± chirp up two degrees', () => {
  const lo = voice('alpha', 2000);
  const [f, f2] = lo.oscs.map((o) => o.frequency.calls[0][1]);
  assert.deepEqual([note(f), f2 / f], [45, 2], 'A2 and its octave');
  const shares = lo.oscs.map((o) => o.outputs[0].gain.value);
  assert.ok(Math.abs(shares[1] / shares[0] - V.BOW_OCTAVE) < 1e-12, 'the octave at 0.35');
  assert.ok(Math.abs(shares[0] + shares[1] - 1) < 1e-12, 'the pair peaks at the tone peak');
  assert.deepEqual([V.bowCutoff(2000), V.bowCutoff(20000), V.bowCutoff(1)], [500, 1500, 500]);
  assert.equal(voice('alpha', 20000).lps[0].frequency.calls[0][1], 1500);
  const e = voice('electron', 5.7);
  const [set, ramp] = e.oscs[0].frequency.calls;
  assert.deepEqual([note(set[1]), ramp[0], note(ramp[1]), ramp[2]], [67, 'exp', 72, T0 + 0.03]);
  assert.equal(voice('positron', 5.7).tone.freq, e.tone.freq, 'a positron chirps as an electron');
  assert.equal(voice('photon', 5.7).oscs[0].frequency.calls.length, 1, 'a ping holds its pitch');
});

test('the Bell_Pair: two FM bells (1 : 3.5, index 1.2) at C6, 70 ms apart, each panned', () => {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const dest = ctx.createGain();
  const tone = V.bellTone();
  const pair = V.startBellPair(ctx, dest, tone, T0, [-0.4, 0.3]);
  assert.equal(note(tone.freq), 84, 'C6: the 511 keV ping pitch');
  assert.equal(tone.freq, V.radiationTone('photon', M.ME_C2_KEV)?.freq);
  const oscs = nodesOf(ctx, 'oscillator');
  assert.deepEqual(oscs.map((o) => [o.type, o.started]), [['sine', T0], ['sine', T0], ['sine', T0 + 0.07], ['sine', T0 + 0.07]]); // prettier-ignore
  const [carrier, mod] = oscs;
  assert.equal(mod.frequency.calls[0][1], 3.5 * tone.freq);
  const depth = mod.outputs[0];
  assert.deepEqual([depth.gain.calls[0][1], depth.outputs[0]], [1.2 * 3.5 * tone.freq, carrier.frequency]); // prettier-ignore
  const panners = nodesOf(ctx, 'panner');
  assert.deepEqual(panners.map((p) => [p.pan.calls[0][1], p.outputs[0]]), [[-0.4, dest], [0.3, dest]]); // prettier-ignore
  const vsBond = 20 * Math.log10((0.5 * tone.peak) / BOND);
  assert.ok(Math.abs(vsBond + 12) < 1e-9 && pair.bells[0].amp.gain.calls[3][0] === 'exp');
  assert.ok(Math.abs(pair.end - (T0 + 0.07 + 0.003 + 0.4 + MIN_RELEASE)) < 1e-12, '400 ms each');
  assert.equal(nodesOf(ctx, 'buffersource').length, 0, 'no noise');
  pair.fade(T0 + 0.1);
  assert.ok(
    oscs.every((o) => o.stops.at(-1) < T0 + 0.12),
    'one voice: fade stops both',
  );
});

test("the design's pitches in C major pentatonic; another key moves them; any scale stays in band", () => {
  const gamma = [511, 661.657, 1274.537, 2224.6].map((e) => M.radiationNote('photon', e));
  assert.deepEqual(gamma, [84, 86, 88, 91], 'C6, D6, E6, G6');
  assert.deepEqual(
    [5.7, 196].map((e) => M.radiationNote('electron', e)),
    [67, 81],
    'G4, A5',
  );
  const alphas = [5485.56, 11650, 10850, 10210].map((e) => M.radiationNote('alpha', e));
  assert.deepEqual(alphas, [50, 55, 55, 52], '²⁴¹Am D3; ²⁹⁴Og, ²⁹⁰Lv G3; ²⁸⁶Fl E3');
  assert.deepEqual(
    [1e-9, 0.01, 1e9].map((e) => M.radiationNote('photon', e)),
    [36, 52, 96],
    'infrared edge C2, 124 nm ultraviolet E3, gamma edge C7',
  );
  assert.deepEqual(
    [1e-9, 1e9].map((e) => M.radiationNote('neutron', e)),
    [48, 60],
    'C3 to C4',
  );
  assert.deepEqual(
    [1, 1e9].map((e) => M.radiationNote('proton', e)),
    [48, 72],
    'C3 to C5',
  );
  assert.equal(M.radiationNote('photon', 511, 'pentatonic', 'D'), 83, 'the key moves it: B5 in D');
  assert.ok(Number.isNaN(M.radiationNote('muon', 1)) && V.radiationTone('muon', 1) === null);
  for (const scale of Object.keys(SCALES))
    for (const kind of Object.keys(M.RADIATION_BANDS)) {
      const [lo, hi] = M.pitchBand(kind);
      for (const e of [1e-6, 3, 2000, 2e4, 1e6]) {
        const f = M.radiationPitch(kind, e, scale, 'F#');
        assert.ok(f >= lo - 1e-9 && f <= hi + 1e-9 && isInScale(f, scale, 'F#'), `${kind} ${scale} ${e}`); // prettier-ignore
      }
    }
});
