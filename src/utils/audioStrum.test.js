/**
 * The tonal aggregation strum (task 26.3): three to five notes, all on the
 * Consonance_Scale and each an octave of one of the bin's elements'
 * Element_Notes; more notes as the bin's rate rises; an upward roll (down
 * for a mostly-broken bin) over STRUM_SPREAD; quieter than a bond note; and
 * its voice is built from oscillators only, with no noise source.
 *
 * **Validates: Requirements 33.2, 33.8, 33.16**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  STRUM_NOTES,
  STRUM_PEAK,
  STRUM_SPREAD,
  strumNotes,
  strumSize,
  strumTone,
} from './audioStrum.js';
import { atomElements, binElements } from './audioStrumGate.js';
import { startStrum } from './audioStrumVoice.js';
import { elementMidi, elementTimbre } from './audioElement.js';
import { KEYS, SCALES, freqToNote, isInScale } from './audioScale.js';
import { bondNote } from './audioNotes.js';
import { MIN_RELEASE, STEAL_FADE, envelopeLength, makeAdsr } from './audioTone.js';
import { fakeAudioContext, nodesOf, paramAt } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

/** A bin's census: kernel element indices (EL_SYMBOLS, H … I) and one unknown (99). */
const census = fc.uniqueArray(
  fc.record({
    el: fc.oneof(fc.integer({ min: 0, max: 15 }), fc.constant(99)),
    mass: fc.constantFrom(1.008, 2.014, 12, 16, 35.45),
    count: fc.integer({ min: 1, max: 9 }),
  }),
  { maxLength: 6, selector: (e) => `${e.el}:${e.mass}` },
);
const pc = (/** @type {number} */ midi) => ((Math.round(midi) % 12) + 12) % 12;

test('a strum has 3–5 distinct ascending notes, all on the scale, drawn from its elements', () => {
  const scales = fc.constantFrom(...Object.keys(SCALES));
  const n = fc.integer({ min: 0, max: 8 });
  fc.assert(
    fc.property(census, n, scales, fc.constantFrom(...KEYS), (els, size, s, k) => {
      const notes = strumNotes(els, size, s, k);
      assert.equal(notes.length, Math.min(STRUM_NOTES.max, Math.max(STRUM_NOTES.min, size)));
      const known = els.filter((e) => Number.isFinite(elementMidi(e.el, e.mass, s, k)));
      for (const [i, note] of notes.entries()) {
        assert.ok(isInScale(note.freq, s, k), `${note.freq} Hz on ${k} ${s}`);
        assert.equal(Math.round(freqToNote(note.freq)), note.midi);
        if (i) assert.ok(note.midi > notes[i - 1].midi, 'distinct and ascending');
        const from = (/** @type {any} */ e) =>
          pc(elementMidi(e.el, e.mass, s, k)) === pc(note.midi) &&
          elementTimbre(e.el) === note.timbre;
        if (known.length)
          assert.ok(known.some(from), 'an octave of an element’s note, in its timbre');
        else assert.equal(pc(note.midi), KEYS.indexOf(k), 'no known element: the key tonic');
      }
    }),
  );
});

test('the strum grows with the rate and rolls up, or down for broken bonds, over 80 ms', () => {
  assert.deepEqual([60, 120, 239, 240, 480, 1e6].map(strumSize), [3, 3, 3, 4, 5, 5]);
  const H2O = [{ el: 0, mass: 1.008, count: 4 }, { el: 3, mass: 15.999, count: 2 }]; // prettier-ignore
  const formed = Array.from({ length: 4 }, () => ({ kind: 'formed' }));
  const up = strumTone({ rate: 240, events: formed }, H2O);
  assert.deepEqual(
    up.notes.map((n) => n.midi),
    [60, 64, 72, 76],
    'H C4, O E4, then C5, E5',
  );
  assert.deepEqual(
    up.notes.map((n) => n.timbre),
    ['sine', 'triangle', 'sine', 'triangle'],
  );
  assert.deepEqual(
    up.notes.map((n) => Math.round(n.at * 1000)),
    [0, 27, 53, 80],
  );
  const broken = formed.map(() => ({ kind: 'broken' }));
  const down = strumTone({ rate: 120, events: broken }, H2O);
  assert.deepEqual(down.notes.map((n) => [n.midi, n.at]), [[72, 0], [64, STRUM_SPREAD / 2], [60, STRUM_SPREAD]]); // prettier-ignore
  assert.ok(
    Math.abs(
      envelopeLength(makeAdsr(up.env)) - (STRUM_SPREAD + envelopeLength(makeAdsr(up.noteEnv))),
    ) < 1e-12,
    'its voice spans the roll',
  );
  const bloop = bondNote({ kind: 'formed', wn: 4000, energy: 400 });
  assert.ok(up.peak === STRUM_PEAK && STRUM_PEAK < 0.75 * bloop.peak, 'quieter than a bond note');
});

test('a bin names its atoms’ elements from the Snapshot', () => {
  const snap = fakeSnapshot({ atoms: [{ id: 5, el: 3, mass: 16 }, { id: 9 }, { id: 2, el: 0, mass: 2.014 }] }); // prettier-ignore
  const atoms = atomElements(snap);
  const got = binElements([{ ids: [5, 9] }, { ids: [9, 2] }, { ids: [7] }], atoms);
  assert.deepEqual(got, [
    { el: 3, mass: 16, count: 1 },
    { el: 0, mass: 1.008, count: 2 },
    { el: 0, mass: 2.014, count: 1 },
  ]);
});

test('the strum voice is oscillators only: each note at its offset, no noise source', () => {
  const ctx = fakeAudioContext();
  let buffers = 0;
  const make = ctx.createBuffer;
  ctx.createBuffer = (...a) => (buffers++, make(...a));
  const HFe = [{ el: 0, mass: 1.008, count: 1 }, { el: 13, mass: 55.85, count: 1 }]; // prettier-ignore
  const tone = strumTone({ rate: 480, events: [] }, HFe);
  assert.deepEqual(tone.notes.map((n) => [n.midi, n.timbre]), [[36, 'bell'], [48, 'bell'], [60, 'sine'], [72, 'sine'], [84, 'sine']]); // prettier-ignore
  const voice = startStrum(/** @type {any} */ (ctx), /** @type {any} */ (ctx.destination), tone, 2);
  assert.deepEqual([nodesOf(ctx, 'buffersource').length, buffers], [0, 0], 'no noise');
  const amps = voice.notes.map((n) => n.amp);
  assert.equal(amps.length, 5);
  for (const [i, amp] of amps.entries()) {
    const at = 2 + tone.notes[i].at;
    assert.equal(paramAt(amp.gain, at), 0);
    assert.ok(Math.abs(paramAt(amp.gain, at + 0.004) - STRUM_PEAK / 5) < 1e-12, 'an equal share');
  }
  const oscs = nodesOf(ctx, 'oscillator');
  assert.ok(oscs.every((o) => o.started >= 2 && o.stops[0] <= voice.end + MIN_RELEASE));
  voice.fade(2.05);
  const gone = 2.05 + STEAL_FADE;
  for (const { gain } of amps) {
    assert.deepEqual([gain.calls.at(-2)[0], gain.calls.at(-1)], ['hold', ['linear', 0, gone]]);
  }
  assert.ok(
    oscs.every((o) => o.stops.at(-1) === gone + MIN_RELEASE),
    'stolen: faded and stopped',
  );
});
