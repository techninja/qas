/**
 * Render one recorded clip in the clip page (`audioClipsPage.js`,
 * canvas-first-ui task 17.6): the Audio_Engine (`audioEngine.js`) on an
 * injected stereo OfflineAudioContext, enabled with the default mixer levels
 * (or with the Calm_Preset set through the Audio_Mixer, `audioMixer.js`),
 * and the Snapshot reader (`audioSnapshot.js`) fed one
 * recorded Snapshot per 1/60 s of audio time. The context is suspended at
 * each frame time, the frame is sounded, and rendering resumes, so every
 * voice starts at its frame's `currentTime` exactly as it would live.
 * Returns the rendered channels and per-second counts of what was heard.
 * @module scripts/diag/audioClipsRender
 */
import { float32FromBase64 } from './audioClipsWav.js';

/** In the page: render clip `name` from its Snapshot bytes. */
async function inPage({ name, offsets, view, rate, fps, tail, calm }) {
  const [E, S, P, D] = await Promise.all([
    import('/utils/audioEngine.js'),
    import('/utils/audioSnapshot.js'),
    import('/utils/audioPrefs.js'),
    import('/sim/simProtocol.js'),
  ]);
  const M = calm ? await import('/utils/audioMixer.js').catch((e) => ({ error: e })) : null;
  if (calm && !M.createAudioMixer) return { missing: `no Audio_Mixer yet (${M.error ?? '?'})` };
  const data = new Float64Array(await (await fetch(`/__clip/${name}.bin`)).arrayBuffer());
  const n = offsets.length - 1;
  const ctx = new OfflineAudioContext(2, Math.ceil((n / fps + tail) * rate), rate);
  let prefs = P.AUDIO_DEFAULTS;
  const engine = E.createAudioEngine({ createContext: () => ctx, prefs });
  if (!engine.enable()) throw new Error('the Audio_Engine did not enable');
  const { scale, key } = prefs;
  const audio = S.createSnapshotAudio(engine, { scale, key, view: () => view });
  if (calm) {
    // The mixer's own Calm_Preset path (the Developer_Drawer control), over a memory ui.audio.
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    prefs = M.createAudioMixer({ engine, reader: () => audio, storage }).set({ preset: true });
  }
  const preset = calm ? 'Calm_Preset' : 'defaults';
  const [secs, cues, errors] = [[], [], []];
  const span = { T: [Infinity, -Infinity], level: [Infinity, -Infinity] };
  const widen = (k, v) => (span[k] = [Math.min(span[k][0], v), Math.max(span[k][1], v)]);
  const zero = (t) => ({ t, formed: 0, broken: 0, hits: 0, notes: 0, clicks: 0, textures: 0 });
  const second = (t) => (secs[t] ??= { ...zero(t), played: 0, muted: 0, voices: 0 });
  const run = (i) => {
    const r = audio.frame(D.decodeSnapshot(data.subarray(offsets[i], offsets[i + 1])));
    if (!r) return;
    const s = second(Math.floor(i / fps));
    for (const e of r.read.bonds) s[e.kind]++;
    s.hits += r.read.collisions.length;
    for (const p of r.plays) {
      if (p.kind === 'texture') s.textures++;
      else if (p.event.kind === 'collision') s.clicks++;
      else s.notes++;
    }
    s.played += r.played;
    s.muted += r.muted;
    const voices = engine.pool.count('events') + engine.pool.count('collisions');
    s.voices = Math.max(s.voices, voices);
    if (r.cued) cues.push(Math.round(ctx.currentTime * 1000) / 1000);
    if (!r.ambient) return;
    [s.T, s.level] = [Math.round(r.ambient.temp), Math.round(r.ambient.level * 1000) / 1000];
    widen('T', s.T);
    widen('level', s.level);
  };
  run(0);
  for (let i = 1; i < n; i++) {
    ctx
      .suspend(i / fps)
      .then(() => {
        try {
          run(i);
        } catch (e) {
          errors.push(`frame ${i}: ${e?.stack ?? e}`);
        } finally {
          ctx.resume();
        }
      })
      .catch((e) => errors.push(`suspend ${i}: ${e?.message ?? e}`));
  }
  const out = await ctx.startRendering();
  const b64 = (f32) => {
    const u8 = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000)
      s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const channels = [0, 1].map((c) => b64(out.getChannelData(c)));
  const levels = { ...engine.levels(), curve: audio.curve ?? null };
  return { channels, rate: out.sampleRate, secs, span, cues, errors, preset, levels, prefs };
}

/**
 * Render recording `rec` (`recordClip`) in `page`.
 * @param {import('playwright').Page} page
 * @param {ReturnType<typeof import('./audioClipsScenes.js').recordClip>} rec
 * @param {{ rate?: number, fps: number, tail?: number, calm?: boolean }} o
 *   `tail`: seconds rendered after the last frame, so the last voices release
 */
export async function renderClip(page, rec, { rate = 48000, fps, tail = 0.5, calm = false }) {
  const { name } = rec.clip;
  const { offsets, view } = rec;
  const r = await page.evaluate(inPage, { name, offsets, view, rate, fps, tail, calm });
  if (r.missing) return r;
  return { ...r, channels: r.channels.map(float32FromBase64) };
}
