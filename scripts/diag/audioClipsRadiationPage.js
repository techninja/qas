/**
 * The page side of the radiation review clips (`audioClipsRadiationRender.js`,
 * subatomic-expansion task 13.16; Req 40; design Component 21), served at
 * `/__diag/` by the clip page (`audioClipsPage.js`), whose import map
 * resolves the `#` aliases. One Audio_Engine on an OfflineAudioContext at
 * the default levels (or the Calm_Preset set through the Audio_Mixer), the
 * per-channel recorder (`audioClipsTaps.js`), and the page's two radiation
 * readers on the radiation Mixer_Channel: the Radiation_Voices and
 * Radiation_Textures (`audioRadiation.js`) and the Decay_Motifs and
 * transmutation sounds (`audioTransmuteAudio.js`), in the default
 * Consonance_Scale and key.
 *
 * - A synthetic clip's steps (`audioClipsRadiation.js`) are all scheduled
 *   before the render, each delivery and Snapshot at its own audio time
 *   (`deliver(d, at)`, `snapshot(snap, at)` ahead of the clock), with no
 *   drawn view, so every voice plays centred.
 * - A scene clip (superheavy-chain) is sounded as the page sounds it, as
 *   `audioClipsRender.js` sounds a scene: the render is suspended at each
 *   frame, and the frame's recorded Radiation_Delivery (if any) and
 *   Snapshot are read at `currentTime`, in the scene's fitted view, by the
 *   two readers and by the Snapshot reader (`audioSnapshot.js`). As in
 *   `bindRadiationAudio`, the first delivery after the load plays nothing
 *   (its decays and their changes are absorbed), and the first Snapshot is
 *   the one the next is compared with.
 * The render sums every node input in a fixed order (`audioClipsSum.js`),
 * so two renders of one clip give the same bytes.
 * @module scripts/diag/audioClipsRadiationPage
 */
import { createAudioEngine } from '#utils/audioEngine.js';
import { AUDIO_DEFAULTS } from '#utils/audioPrefs.js';
import { SOFT_START_S } from '#utils/audioSoftStart.js';
import { createAudioMixer } from '#utils/audioMixer.js';
import { createSnapshotAudio } from '#utils/audioSnapshot.js';
import { createRadiationAudio } from '#utils/audioRadiation.js';
import { createTransmuteAudio } from '#utils/audioTransmuteAudio.js';
import { compSnapshot, decayRow, delivery } from '#utils/audioTransmuteKit.js';
import { decodeSnapshot } from '#sim/simProtocol.js';
import { TAP_CHANNELS, TRACKS, mixStats, tapChannels, toBase64 } from './audioClipsTaps.js';
import { limiterReduction } from './audioClipsGr.js';
import { fixSummation } from './audioClipsSum.js';

const ZERO = { formed: 0, broken: 0, hits: 0, notes: 0, clicks: 0, strums: 0, played: 0, muted: 0, voices: 0, radiation: 0, gestures: 0 }; // prettier-ignore
/** A Map-backed `ui.audio` store, so the mixer's Calm_Preset leaves the page's storage alone. */
const memory = () => {
  const m = new Map();
  return { getItem: (/** @type {string} */ k) => m.get(k) ?? null, setItem: (/** @type {string} */ k, /** @type {string} */ v) => void m.set(k, v) }; // prettier-ignore
};
/** A recorded delivery's arrays back as Float64Arrays (no track vertices: the audio reads none). @param {any} x */
const typed = (x) => ({ ...x, trackVerts: new Float64Array(0), nTrackVerts: 0, ...Object.fromEntries(['births', 'decayEvents', 'photonRays'].map((k) => [k, Float64Array.from(x[k])])) }); // prettier-ignore

/**
 * Render one radiation clip.
 * @param {{ name: string, steps: any[], scene: { offsets: number[], deliveries: any[] } | null,
 *   view: any, rate: number, fps: number, seconds: number, calm: boolean }} o
 */
export async function renderInPage(o) {
  const restore = fixSummation();
  try {
    return await render(o);
  } finally {
    restore();
  }
}

/** @param {Parameters<typeof renderInPage>[0]} o */
async function render({ name, steps, scene, view, rate, fps, seconds, calm }) {
  const ctx = new OfflineAudioContext(TAP_CHANNELS, Math.ceil(seconds * rate), rate);
  const engine = createAudioEngine({ createContext: () => ctx, prefs: AUDIO_DEFAULTS, softStart: 0 }); // prettier-ignore
  if (!engine.enable()) throw new Error('the Audio_Engine did not enable');
  tapChannels(ctx, engine);
  engine.bus.softStart = SOFT_START_S; // a scene load's reaction-cue hold, as audioClipsRender.js
  const { scale, key } = AUDIO_DEFAULTS;
  const reader = scene ? createSnapshotAudio(engine, { scale, key, view: () => view }) : null;
  const opts = { view: () => view, consonance: () => reader ?? { scale, key } };
  const [voice, trans] = [createRadiationAudio(engine, opts), createTransmuteAudio(engine, opts)];
  const mixer = calm ? createAudioMixer({ engine, reader: () => reader, storage: memory() }) : null;
  const prefs = mixer ? mixer.set({ preset: true }) : AUDIO_DEFAULTS;
  const [secs, cues, errors] = [/** @type {any[]} */ ([]), /** @type {number[]} */ ([]), /** @type {string[]} */ ([])]; // prettier-ignore
  const span = { T: /** @type {number[]} */ ([]), level: /** @type {number[]} */ ([]) };
  const widen = (/** @type {'T' | 'level'} */ k, /** @type {number} */ v) => (span[k] = [Math.min(span[k][0] ?? v, v), Math.max(span[k][1] ?? v, v)]); // prettier-ignore
  const second = (/** @type {number} */ at) => (secs[Math.floor(at)] ??= { t: Math.floor(at), ...ZERO }); // prettier-ignore
  /** Count what a reader started at `at` under `k`. @param {number} at @param {any[] | null} list @param {string} k */
  const tally = (at, list, k) => {
    if (!list?.length) return;
    const s = second(at);
    s[k] += list.length;
    s.played += list.length;
  };
  /** A synthetic step at its time: the delivery, then the Snapshot. @param {any} s */
  const step = (s) => {
    if (s.births || s.decays) {
      const rows = (s.decays ?? []).map((r) => decayRow({ frame: s.frame, ...r }));
      const d = delivery(rows, { frame: s.frame, births: s.births ?? [] });
      tally(s.at, voice.deliver(d, s.at), 'radiation');
      tally(s.at, trans.deliver(d, s.at), 'gestures');
    }
    if (s.atoms) tally(s.at, trans.snapshot(compSnapshot(s.atoms, s.frame), s.at), 'gestures');
  };
  /** The Snapshot reader's frame result, counted as `audioClipsRender.js` counts it. @param {number} at @param {any} r */
  const sounded = (at, r) => {
    if (!r) return;
    const s = second(at);
    for (const e of r.read.bonds) s[e.kind]++;
    s.hits += r.read.collisions.length;
    for (const p of r.plays) s[p.kind === 'strum' ? 'strums' : p.event.kind === 'collision' ? 'clicks' : 'notes']++; // prettier-ignore
    [s.played, s.muted] = [s.played + r.played, s.muted + r.muted];
    s.voices = Math.max(s.voices, engine.pool.count('events') + engine.pool.count('collisions'));
    if (r.cued) cues.push(Math.round(ctx.currentTime * 1000) / 1000);
    if (!r.ambient) return;
    [s.T, s.level] = [Math.round(r.ambient.temp), Math.round(r.ambient.level * 1000) / 1000];
    widen('T', s.T);
    widen('level', s.level);
  };
  if (scene) {
    const data = new Float64Array(await (await fetch(`/__clip/${name}.bin`)).arrayBuffer());
    const by = new Map(scene.deliveries.map((/** @type {any} */ x) => [x.i, x]));
    let first = true;
    /** Frame `i` at `currentTime`, as the page reads it. @param {number} i */
    const frame = (i) => {
      const at = i / fps;
      const x = by.get(i);
      if (x) {
        const d = typed(x);
        if (first) voice.reset();
        else tally(at, voice.deliver(d), 'radiation');
        tally(at, trans.deliver(d, undefined, first), 'gestures');
        first = false;
      }
      const snap = decodeSnapshot(data.subarray(scene.offsets[i], scene.offsets[i + 1]));
      sounded(at, reader?.frame(snap));
      tally(at, trans.snapshot(snap), 'gestures');
    };
    frame(0);
    for (let i = 1; i < scene.offsets.length - 1; i++)
      ctx
        .suspend(i / fps)
        .then(() => {
          try {
            frame(i);
          } catch (e) {
            errors.push(`frame ${i}: ${/** @type {any} */ (e)?.stack ?? e}`);
          } finally {
            ctx.resume();
          }
        })
        .catch((e) => errors.push(`suspend ${i}: ${e?.message ?? e}`));
  } else for (const s of steps) step(s);
  const out = await ctx.startRendering();
  const ch = (/** @type {number} */ c) => out.getChannelData(c);
  const sum = 2 * (TRACKS.length - 1);
  const limiter = limiterReduction([ch(0), ch(1)], [ch(sum), ch(sum + 1)], out.sampleRate);
  return {
    channels: [0, 1].map((c) => toBase64(ch(c))),
    rate: out.sampleRate,
    ...{ secs, span, cues, errors, prefs, limiter, mix: mixStats(out) },
    preset: calm ? 'Calm_Preset' : 'defaults',
    levels: engine.levels(),
    radiation: { voice: voice.stats(), trans: trans.stats() },
  };
}
