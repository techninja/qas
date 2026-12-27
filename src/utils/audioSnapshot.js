/**
 * Snapshot → sound, once per frame (design §12, Req 23.2–23.4, 23.6, 23.8,
 * 23.9, 23.11, 23.15, 23.16, 23.18): read the frame's bond and collision
 * events, aggregate them per region, play the chosen notes, clicks and
 * strums through the engine's Voice_Budget, fire the rate-limited reaction
 * cue on an exothermic burst, and let the temperature and the element census
 * drive the Element_Chord pad (the per-species voices folded in) and the
 * coupled master level (`audioAmbience.js`). Each source sounds on its own
 * Mixer_Channel (formed, broken, clicks, strum, cue, pad; task 26.6). Every
 * pitch is quantised to the current Consonance_Scale. Before aggregation the
 * events are placed in the drawn view (`audioPan.js`, Req 23.17): those
 * outside the locality region are dropped, the rest are panned, attenuated
 * and ranked by their proximity. Reads Snapshots, the view and the Selection
 * only; sends no Command.
 * @module utils/audioSnapshot
 */
import {
  BINS_ACROSS,
  aggregate,
  createCueGate,
  createEventReader,
  isBurst,
} from '#utils/audioEvents.js';
import { bondNote, collisionClick, cueChord } from '#utils/audioNotes.js';
import { DEFAULT_KEY, DEFAULT_SCALE, isKey, isScale } from '#utils/audioScale.js';
import { createAmbience } from '#utils/audioAmbience.js';
import { createStrumGate } from '#utils/audioStrumGate.js';
import { placeEvents, spotOf, spotStart, spotTone } from '#utils/audioPan.js';
import { startTone } from '#utils/audioTone.js';

/** Bounds (s) on the audio-clock interval between two frames, for the bin rate. */
export const DT_RANGE = Object.freeze({ min: 1 / 240, max: 1 / 10 });

/**
 * `view` returns the renderer's last built view (`lastView()`), `selection`
 * the Selection's atom ids (`selectionIds(SimState)`); without them events
 * play centred and unattenuated. `curve` is the Temperature_Coupling curve
 * (the standard `COUPLING` when absent).
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 * @param {{ scale?: string, key?: string,
 *   curve?: import('#utils/audioAmbience.js').CouplingCurve,
 *   view?: () => import('#utils/audioPan.js').PanView | null | undefined,
 *   selection?: () => ReadonlySet<number> }} [opts]
 */
export function createSnapshotAudio(engine, opts = {}) {
  const reader = createEventReader();
  const gate = createCueGate();
  const ambience = createAmbience(engine, { curve: opts.curve });
  /** The busy bins' strums (`audioStrumGate.js`): which keys still roll, their recent events. */
  const strums = createStrumGate();
  let last = NaN;
  let epoch = NaN; // the last sounded Snapshot's epoch; NaN after a reset (the Soft_Start)
  let scale = isScale(opts.scale) ? opts.scale : DEFAULT_SCALE;
  let key = isKey(opts.key) ? opts.key : DEFAULT_KEY;

  /** @param {import('#utils/audioEventsBin.js').Play} p @param {number} now @param {any} snap */
  function playOne(p, now, snap) {
    const { bus, energy, proximity, spot } = p;
    if (p.kind === 'strum') return strums.play(engine, p, now, snap, { scale, key });
    const e = p.event;
    const click = e.kind === 'collision';
    const note = click ? collisionClick(e, scale, key) : bondNote(e, scale, key);
    const [tone, channel] = [spotTone(note, spot), click ? 'clicks' : e.kind]; // formed or broken
    return engine.play({
      bus,
      channel,
      energy,
      proximity,
      tone,
      start: spotStart(startTone, spot),
    });
  }

  return {
    get scale() {
      return scale;
    },
    get key() {
      return key;
    },
    /** Choose the Consonance_Scale and key (Req 23.12); unknown names are ignored. */
    setConsonance(/** @type {unknown} */ s, /** @type {unknown} */ k) {
      if (isScale(s)) scale = s;
      if (isKey(k)) key = /** @type {string} */ (k);
    },
    /** The Temperature_Coupling curve, and its runtime setter (the Calm_Preset). */
    get curve() {
      return ambience.curve;
    },
    setCurve: ambience.setCurve,
    /** The optional noise texture's level setter (0 by default: no noise source, Req 33.2). */
    setNoise: ambience.setNoise,
    /** Forget the previous Snapshot; fade the Element_Chord pad (audio toggled off). */
    reset() {
      const now = engine.context?.currentTime ?? 0;
      reader.reset();
      gate.reset();
      strums.clear();
      last = NaN;
      epoch = NaN;
      ambience.reset(now);
    },
    /**
     * Sound one new Snapshot. Silent (and returns null) while the engine is
     * off or before its first enable gesture.
     * @param {import('#sim/simProtocolDecode.js').Snapshot} [snap]
     */
    frame(snap) {
      const ctx = engine.context;
      if (!snap || !engine.enabled || !ctx || !engine.bus) return null;
      const now = ctx.currentTime;
      const step = now - last;
      const dt = step > 0 ? Math.min(DT_RANGE.max, Math.max(DT_RANGE.min, step)) : undefined;
      last = now;
      strums.prune(now);
      const read = reader.read(snap);
      // Soft_Start (Req 33.25): the first Snapshot after a reset (an enable) or of a new epoch
      // (a scene load or reset) sounds no event, and the reaction cue waits out the window.
      const fresh = snap.epoch !== epoch;
      epoch = snap.epoch;
      if (fresh) gate.hold(now + engine.bus.softStart);
      const cell = Math.max(snap.box[0] || 0, snap.box[1] || 0) / BINS_ACROSS;
      const events = fresh ? [] : [...read.bonds, ...read.collisions];
      const { audible, spots, muted } = placeEvents(events, opts.view?.(), opts.selection?.());
      const proximity = (/** @type {any} */ e) => spots.get(e)?.proximity ?? 0;
      const budget = engine.pool.budget;
      const room = strums.room(engine.pool, now);
      const { bins, plays } = aggregate(audible, { cell, dt, budget, proximity, ...room });
      strums.saw(bins, now);
      let played = 0;
      for (const p of plays) {
        p.spot = spotOf(p, spots);
        if (playOne(p, now, snap)) played++;
      }
      const cued = isBurst(read) && gate.burst(now);
      const cue = engine.bus.input('cue', 'events'); // outside the Voice_Budget
      if (cued) for (const t of cueChord(scale, key)) startTone(ctx, cue, t, now);
      const ambient = ambience.frame(snap, now, dt, { scale, key });
      engine.update();
      return { read, bins, plays, played, muted, cued, ambient };
    },
  };
}
