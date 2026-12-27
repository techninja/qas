/**
 * Render one recorded clip in the clip page (`audioClipsPage.js`,
 * canvas-first-ui tasks 17.6, 26.7): the Audio_Engine (`audioEngine.js`) on
 * an injected OfflineAudioContext, enabled with the default mixer levels
 * (or with the Calm_Preset set through the Audio_Mixer, `audioMixer.js`),
 * and the Snapshot reader (`audioSnapshot.js`) fed one recorded Snapshot
 * per 1/60 s of audio time. The context is suspended at each frame time, the
 * frame is sounded, and rendering resumes, so every voice starts at its
 * frame's `currentTime` exactly as it would live.
 *
 * A clip is heard as with audio already on when the scene loads: no
 * Soft_Start fade-in (`softStart: 0`), but the reaction cue held for the
 * Soft_Start window from the load, as a live scene load holds it. `soft`
 * renders an enable at the load instead (the default fade-in and hold).
 * The per-channel recorder (`audioClipsTaps.js`) renders each
 * Mixer_Channel's share alongside the output. A clip with a Force_Hand drag
 * also sounds the Tool_Channel (`audioTool.js`, task 32.2): the grab tick at
 * the grab frame, the tether hum from the recorded |F|/cap while it holds,
 * and the release tick. Returns the output channels,
 * the per-track levels, the limiter's gain reduction (`audioClipsGr.js`,
 * the output against the pre-limiter sum) and per-second counts of what
 * was heard.
 * @module scripts/diag/audioClipsRender
 */
import { float32FromBase64 } from './audioClipsWav.js';

/** In the page: render clip `name` from its Snapshot bytes. */
async function inPage({ name, offsets, view, rate, fps, tail, calm, soft, hand }) {
  const [E, S, P, D, F, K, G, T] = await Promise.all([
    import('/utils/audioEngine.js'),
    import('/utils/audioSnapshot.js'),
    import('/utils/audioPrefs.js'),
    import('/sim/simProtocol.js'),
    import('/utils/audioSoftStart.js'),
    import('/__diag/audioClipsTaps.js'),
    import('/__diag/audioClipsGr.js'),
    import('/utils/audioTool.js'),
  ]);
  const M = calm ? await import('/utils/audioMixer.js').catch((e) => ({ error: e })) : null;
  if (calm && !M.createAudioMixer) return { missing: `no Audio_Mixer yet (${M.error ?? '?'})` };
  const data = new Float64Array(await (await fetch(`/__clip/${name}.bin`)).arrayBuffer());
  const n = offsets.length - 1;
  const ctx = new OfflineAudioContext(K.TAP_CHANNELS, Math.ceil((n / fps + tail) * rate), rate);
  let prefs = P.AUDIO_DEFAULTS;
  const softStart = soft ? F.SOFT_START_S : 0;
  const engine = E.createAudioEngine({ createContext: () => ctx, prefs, softStart });
  if (!engine.enable()) throw new Error('the Audio_Engine did not enable');
  K.tapChannels(ctx, engine);
  engine.bus.softStart = F.SOFT_START_S; // a scene load's reaction-cue hold
  const { scale, key } = prefs;
  const audio = S.createSnapshotAudio(engine, { scale, key, view: () => view });
  if (calm) {
    // The mixer's own Calm_Preset path (the Developer_Drawer control), over a memory ui.audio.
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    prefs = M.createAudioMixer({ engine, reader: () => audio, storage }).set({ preset: true });
  }
  const preset = calm ? 'Calm_Preset' : 'defaults';
  const tool = hand ? T.createToolAudio(engine, { consonance: () => audio }) : null;
  const toolFrame = (i) => {
    if (i === hand.grab) tool.grabTick();
    if (i === hand.release) tool.releaseTick();
    tool.tetherHum(i >= hand.grab && i < hand.release ? (hand.fracs[i] ?? 0) : null);
  };
  const [secs, cues, errors] = [[], [], []];
  const span = { T: [Infinity, -Infinity], level: [Infinity, -Infinity] };
  const widen = (k, v) => (span[k] = [Math.min(span[k][0], v), Math.max(span[k][1], v)]);
  const zero = (t) => ({ t, formed: 0, broken: 0, hits: 0, notes: 0, clicks: 0, strums: 0 });
  const second = (t) => (secs[t] ??= { ...zero(t), played: 0, muted: 0, voices: 0 });
  const run = (i) => {
    const r = audio.frame(D.decodeSnapshot(data.subarray(offsets[i], offsets[i + 1])));
    if (tool) toolFrame(i);
    if (!r) return;
    const s = second(Math.floor(i / fps));
    for (const e of r.read.bonds) s[e.kind]++;
    s.hits += r.read.collisions.length;
    for (const p of r.plays) {
      if (p.kind === 'strum') s.strums++;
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
  const channels = [0, 1].map((c) => K.toBase64(out.getChannelData(c)));
  const levels = { ...engine.levels(), curve: audio.curve ?? null };
  const mix = K.mixStats(out);
  const [ch, s] = [(c) => out.getChannelData(c), 2 * (K.TRACKS.length - 1)];
  const limiter = G.limiterReduction([ch(0), ch(1)], [ch(s), ch(s + 1)], out.sampleRate);
  const o = { channels, rate: out.sampleRate, secs, span, cues, errors, preset, levels, prefs };
  return { ...o, mix, limiter };
}

/**
 * Render recording `rec` (`recordClip`) in `page`.
 * @param {import('playwright').Page} page
 * @param {ReturnType<typeof import('./audioClipsScenes.js').recordClip>} rec
 * @param {{ rate?: number, fps: number, tail?: number, calm?: boolean, soft?: boolean }} o
 *   `tail`: seconds rendered after the last frame, so the last voices release;
 *   `soft`: fade in over the Soft_Start, as an enable at the load would
 */
export async function renderClip(page, rec, { rate = 48000, fps, tail = 0.5, calm, soft }) {
  const { name } = rec.clip;
  const { offsets, view } = rec;
  const h = rec.hand;
  const hand =
    h?.grabFrame >= 0 ? { grab: h.grabFrame, release: h.releaseFrame, fracs: rec.fracs } : null;
  const o = { name, offsets, view, rate, fps, tail, calm: !!calm, soft: !!soft, hand };
  const r = await page.evaluate(inPage, o);
  if (r.missing) return r;
  return { ...r, softStart: !!soft, channels: r.channels.map(float32FromBase64) };
}
