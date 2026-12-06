/**
 * The periodic-table tour clip (task 26.7, Req 33.28): the sixteen
 * elements H … Ar in order, one note each TOUR_GAP s apart inside the clip,
 * each the element's Element_Note and block timbre in the default
 * pentatonic C (the design §26 table), and the note names.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elementNote, elementTimbre } from '#utils/audioElement.js';
import { TOUR, TOUR_ENV, TOUR_GAP, TOUR_SECONDS, noteName, tourNotes } from './audioClipsTour.js';

test('the tour plays H … Ar in order, one Element_Note each, 0.4 s apart', () => {
  const notes = tourNotes();
  const order = 'H He Li C N O F Ne Na Mg Al Si P S Cl Ar'.split(' ');
  assert.deepEqual(TOUR, order);
  assert.deepEqual(
    notes.map((n) => n.el),
    order,
  );
  assert.equal(TOUR_GAP, 0.4);
  notes.forEach((n, i) => {
    if (i) assert.ok(Math.abs(n.at - notes[i - 1].at - TOUR_GAP) < 1e-9, `${n.el} spacing`);
    assert.equal(n.freq, elementNote(n.el), `${n.el} is its Element_Note`);
    assert.equal(n.timbre, elementTimbre(n.el), `${n.el} is in its block timbre`);
  });
  const length = TOUR_ENV.attack + TOUR_ENV.decay + TOUR_ENV.hold + TOUR_ENV.release;
  assert.ok(length < TOUR_GAP, 'one note at a time');
  assert.ok(notes.at(-1).at + length <= TOUR_SECONDS, 'the last note ends inside the clip');
});

test('the tour notes match the design table in pentatonic C', () => {
  const table = 'C4 C5 G3 C4 D4 E4 E4 G4 D3 E3 G3 G3 A3 C4 C4 D4'.split(' ');
  assert.deepEqual(
    tourNotes().map((n) => n.note),
    table,
  );
  const s = tourNotes()
    .filter((n) => n.timbre === 'sine')
    .map((n) => n.el);
  assert.deepEqual(s, ['H', 'He', 'Li', 'Na', 'Mg'], 'the s-block sings sines, He included');
  assert.deepEqual(
    [noteName(60), noteName(69), noteName(61), noteName(48)],
    ['C4', 'A4', 'C#4', 'C3'],
  );
});
