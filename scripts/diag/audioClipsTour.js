/**
 * The periodic-table tour clip of the audio feedback clips (`audioClips.js`,
 * canvas-first-ui task 26.7, Req 33.28): the Element_Notes of H, He, Li, C,
 * N, O, F, Ne, Na, Mg, Al, Si, P, S, Cl and Ar in that order, one note each,
 * TOUR_GAP s apart, so the period → register and column → degree mapping
 * can be heard end to end. No simulation: each note is `elementVoice`
 * (`audioElement.js`, its Element_Note and block timbre) in the default
 * pentatonic C, a `startTimbre` source (`audioTimbre.js`) under a held
 * envelope, played on the pad Mixer_Channel (where the Element_Notes sound
 * in the sandbox) through the engine's Master_Bus at the default levels,
 * about as loud as a typical bond note. He, Li, Ne, Al and Si are not in
 * the kernel Element_Table; `elementVoice` reads the symbol's place.
 * @module scripts/diag/audioClipsTour
 */
import { elementMidi, elementVoice } from '#utils/audioElement.js';
import { float32FromBase64 } from './audioClipsWav.js';

/** The elements of the tour, in order. */
export const TOUR = Object.freeze('H He Li C N O F Ne Na Mg Al Si P S Cl Ar'.split(' '));
/** Seconds between two notes, and before the first (the channel gains settle). */
export const TOUR_GAP = 0.4;
export const TOUR_LEAD = 0.25;
/** The tour's length (s), to the end of the last note's slot. */
export const TOUR_SECONDS = TOUR_LEAD + TOUR.length * TOUR_GAP;
/** The Mixer_Channel the notes sound on, each note's peak, and its envelope (0.36 s). */
export const TOUR_CHANNEL = 'pad';
export const TOUR_PEAK = 0.12;
export const TOUR_ENV = Object.freeze({
  attack: 0.01,
  decay: 0.08,
  sustain: 0.6,
  hold: 0.12,
  release: 0.15,
});

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** The note name of MIDI note `m` (60 is C4). @param {number} m */
export const noteName = (m) => `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;

/**
 * The tour's notes: element, start (s), MIDI note and name, Hz, timbre.
 * @returns {{ el: string, at: number, midi: number, note: string, freq: number, timbre: string }[]}
 */
export function tourNotes() {
  return TOUR.map((el, i) => {
    const { freq, timbre } = elementVoice(el);
    const midi = elementMidi(el);
    const at = Math.round((TOUR_LEAD + i * TOUR_GAP) * 1000) / 1000;
    return { el, at, midi, note: noteName(midi), freq, timbre };
  });
}

/** A tour clip's record, in place of `recordClip`'s (no Snapshots). @param {any} clip */
export const tourRecord = (clip) => ({ clip, tour: tourNotes(), hand: null, formed: 0, broken: 0 });

/** In the page: play `notes` into the engine's TOUR_CHANNEL and render. */
async function inPage({ notes, seconds, rate, soft, channel, peak, env }) {
  const [E, T, A, F, K] = await Promise.all([
    import('/utils/audioEngine.js'),
    import('/utils/audioTimbre.js'),
    import('/utils/audioTone.js'),
    import('/utils/audioSoftStart.js'),
    import('/__diag/audioClipsTaps.js'),
  ]);
  const ctx = new OfflineAudioContext(K.TAP_CHANNELS, Math.ceil(seconds * rate), rate);
  const engine = E.createAudioEngine({
    createContext: () => ctx,
    softStart: soft ? F.SOFT_START_S : 0,
  });
  if (!engine.enable()) throw new Error('the Audio_Engine did not enable');
  K.tapChannels(ctx, engine);
  const dest = engine.bus.input(channel, 'ambience');
  const shape = A.makeAdsr(env);
  for (const n of notes) {
    const amp = ctx.createGain();
    amp.gain.value = 0;
    amp.connect(dest);
    const end = A.scheduleEnvelope(amp.gain, n.at, shape, peak);
    T.startTimbre(ctx, amp, n.timbre, n.freq, n.at).stop(end + A.MIN_RELEASE);
  }
  const out = await ctx.startRendering();
  const channels = [0, 1].map((c) => K.toBase64(out.getChannelData(c)));
  return { channels, rate: out.sampleRate, mix: K.mixStats(out), levels: engine.levels() };
}

/**
 * Render the tour record `rec` (`tourRecord`) in `page`, shaped as a
 * `renderClip` result: each note counts as a note played in its second.
 * @param {import('playwright').Page} page
 * @param {ReturnType<typeof tourRecord>} rec
 * @param {{ rate?: number, tail?: number, soft?: boolean }} o
 */
export async function renderTour(page, rec, { rate = 48000, tail = 0.5, soft = false }) {
  const notes = rec.tour;
  const seconds = rec.clip.seconds + tail;
  const o = { notes, seconds, rate, soft, channel: TOUR_CHANNEL, peak: TOUR_PEAK, env: TOUR_ENV };
  const r = await page.evaluate(inPage, o);
  /** @type {any[]} */
  const secs = [];
  const none = { formed: 0, broken: 0, hits: 0, clicks: 0, strums: 0, muted: 0, voices: 0 };
  for (const { at } of notes) {
    const t = Math.floor(at);
    const s = (secs[t] ??= { t, ...none, notes: 0, played: 0 });
    s.notes = ++s.played;
  }
  const span = { T: [], level: [] };
  const extra = {
    secs,
    span,
    cues: [],
    errors: [],
    preset: 'defaults',
    tour: notes,
    softStart: soft,
  };
  return { ...r, ...extra, channels: r.channels.map(float32FromBase64) };
}
