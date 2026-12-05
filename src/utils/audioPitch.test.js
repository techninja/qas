/**
 * Vibrational pitch and event notes (task 17.2): the Morse bond wavenumber,
 * the audible map, a heavier isotope sounding lower, bond notes pitched by
 * the bond and loud by its energy, clicks loud by the impact speed, textures
 * brighter and denser with the bin rate, and every event pitch on the scale.
 *
 * **Validates: Requirements 23.2, 23.3, 23.4, 23.9, 23.11**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { AUDIBLE, bondWavenumber, speciesPitch, toAudible, WAVENUMBERS } from './audioPitch.js';
import { bondNote, collisionClick, cueChord, textureGrain } from './audioNotes.js';
import { KEYS, SCALES, isInScale } from './audioScale.js';

const H = 1.008;
const D = 2.014;

test('the H–H Morse bond rings near its real 4400 cm⁻¹, and D–D a factor √2 lower', () => {
  const hh = bondWavenumber(432, 1.94, H, H);
  assert.ok(hh > 4000 && hh < 4500, `${hh}`);
  assert.ok(Math.abs(hh / bondWavenumber(432, 1.94, D, D) - Math.sqrt(D / H)) < 1e-9);
  assert.equal(bondWavenumber(432, 1.94, 0, H), 0, 'no mass, no frequency');
});

test('the audible map is clamped to the band and increasing inside it', () => {
  assert.equal(toAudible(WAVENUMBERS.lo), AUDIBLE.lo);
  assert.ok(Math.abs(toAudible(WAVENUMBERS.hi) - AUDIBLE.hi) < 1e-9);
  assert.deepEqual([toAudible(1), toAudible(NaN), toAudible(1e6)], [110, 110, AUDIBLE.hi]);
  assert.ok(toAudible(1000) < toAudible(1001));
});

test('a heavier isotope sounds lower: H > D > T, ³⁵Cl > ³⁷Cl, and any +1 u or more', () => {
  assert.ok(speciesPitch(H) > speciesPitch(D) && speciesPitch(D) > speciesPitch(3.016));
  assert.ok(speciesPitch(34.969) > speciesPitch(36.966));
  fc.assert(
    fc.property(
      fc.double({ min: 1, max: 250, noNaN: true }),
      fc.double({ min: 1, max: 20 }),
      (m, dm) => assert.ok(speciesPitch(m + dm) < speciesPitch(m)),
    ),
  );
  const note = (/** @type {number} */ m) =>
    bondNote({ kind: 'formed', wn: bondWavenumber(432, 1.94, m, m), energy: 432 });
  assert.ok(note(D).freq < note(H).freq, 'the D–D bond note is lower than H–H');
});

test('bond notes: pitched by the bond, louder with energy, a break an octave-ish lower', () => {
  const ev = (/** @type {string} */ kind, /** @type {number} */ energy) => ({
    kind,
    wn: 3000,
    energy,
  });
  assert.ok(bondNote(ev('formed', 100)).peak < bondNote(ev('formed', 500)).peak);
  assert.ok(bondNote(ev('broken', 400)).freq < bondNote(ev('formed', 400)).freq);
  assert.notEqual(bondNote(ev('broken', 400)).type, bondNote(ev('formed', 400)).type);
  assert.ok(
    bondNote({ kind: 'formed', wn: 1000, energy: 1 }).freq < bondNote(ev('formed', 1)).freq,
  );
});

test('clicks grow louder with impact speed; textures grow brighter and denser with rate', () => {
  const click = (/** @type {number} */ speed) => collisionClick({ wn: 700, speed });
  assert.deepEqual([click(0).peak, click(-1).peak], [0, 0]);
  assert.ok(click(0.5).peak < click(2).peak && click(2).peak < click(8).peak);
  const [lo, hi] = [textureGrain({ rate: 180 }), textureGrain({ rate: 2000 })];
  assert.ok(lo.freq < hi.freq && lo.env.hold < hi.env.hold && lo.peak < hi.peak);
});

test('every event pitch lands on the chosen scale and key', () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...Object.keys(SCALES)),
      fc.constantFrom(...KEYS),
      fc.double({ min: 0, max: 8000, noNaN: true }),
      fc.double({ min: 0, max: 1e5, noNaN: true }),
      (s, k, wn, rate) => {
        const freqs = [
          bondNote({ kind: 'formed', wn, energy: 300 }, s, k).freq,
          bondNote({ kind: 'broken', wn, energy: 300 }, s, k).freq,
          collisionClick({ wn, speed: 2 }, s, k).freq,
          textureGrain({ rate }, s, k).freq,
          ...cueChord(s, k).map((t) => t.freq),
        ];
        for (const f of freqs) assert.ok(isInScale(f, s, k), `${f} in ${k} ${s}`);
      },
    ),
  );
});
