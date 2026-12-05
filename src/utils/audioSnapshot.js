/**
 * Snapshot → sound, once per frame (design §12, Req 23.2–23.4, 23.6, 23.8,
 * 23.9, 23.11, 23.15, 23.16, 23.18): read the frame's bond and collision
 * events, aggregate them per region, play the chosen notes, clicks and
 * textures through the engine's Voice_Budget, fire the rate-limited reaction
 * cue on an exothermic burst, keep the per-species voices current, and let
 * the temperature drive the Ambient_Bed and the coupled master level. Every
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
import { bondNote, collisionClick, cueChord, textureGrain } from '#utils/audioNotes.js';
import { DEFAULT_KEY, DEFAULT_SCALE, isKey, isScale } from '#utils/audioScale.js';
import { createSpeciesBank, speciesCensus, speciesVoices } from '#utils/audioSpecies.js';
import { createAmbience } from '#utils/audioAmbience.js';
import { startGrain } from '#utils/audioGrain.js';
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
  /** Texture bin key → the time its grain starts to release (no retrigger before). */
  const busy = new Map();
  /** @type {ReturnType<typeof createSpeciesBank> | null} */
  let bank = null;
  let last = NaN;
  let scale = isScale(opts.scale) ? opts.scale : DEFAULT_SCALE;
  let key = isKey(opts.key) ? opts.key : DEFAULT_KEY;

  /** @param {import('#utils/audioEventsBin.js').Play} p @param {number} now */
  function playOne(p, now) {
    const { bus, energy, proximity, spot } = p;
    if (p.kind === 'texture') {
      if ((busy.get(p.bin.key) ?? -Infinity) > now) return null;
      const tone = spotTone(textureGrain(p.bin, scale, key), spot);
      const v = engine.play({ bus, energy, proximity, tone, start: spotStart(startGrain, spot) });
      const { attack, decay, hold } = tone.env;
      if (v) busy.set(p.bin.key, now + attack + decay + hold);
      return v;
    }
    const e = p.event;
    const note = e.kind === 'collision' ? collisionClick(e, scale, key) : bondNote(e, scale, key);
    const tone = spotTone(note, spot);
    return engine.play({ bus, energy, proximity, tone, start: spotStart(startTone, spot) });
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
    /** Forget the previous Snapshot; fade the species voices and the bed (audio toggled off). */
    reset() {
      const now = engine.context?.currentTime ?? 0;
      reader.reset();
      gate.reset();
      busy.clear();
      last = NaN;
      bank?.stop(now);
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
      for (const [k, t] of busy) if (t <= now) busy.delete(k);
      const read = reader.read(snap);
      const cell = Math.max(snap.box[0] || 0, snap.box[1] || 0) / BINS_ACROSS;
      const events = [...read.bonds, ...read.collisions];
      const { audible, spots, muted } = placeEvents(events, opts.view?.(), opts.selection?.());
      const proximity = (/** @type {any} */ e) => spots.get(e)?.proximity ?? 0;
      const budget = engine.pool.budget;
      const { bins, plays } = aggregate(audible, { cell, dt, budget, proximity });
      let played = 0;
      for (const p of plays) {
        p.spot = spotOf(p, spots);
        if (playOne(p, now)) played++;
      }
      const cued = isBurst(read) && gate.burst(now);
      if (cued)
        for (const t of cueChord(scale, key)) startTone(ctx, engine.bus.submix.events, t, now);
      bank ??= createSpeciesBank(ctx, engine.bus.submix.ambience);
      bank.update(speciesVoices(speciesCensus(snap)), now);
      const ambient = ambience.frame(snap, now, dt);
      engine.update();
      return { read, bins, plays, played, muted, cued, ambient };
    },
  };
}
