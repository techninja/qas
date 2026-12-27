/**
 * The per-second counts of a radiation review clip's render
 * (`audioClipsRadiationPage.js`, subatomic-expansion task 13.16), page-side
 * (served at `/__diag/`), in the shape `audioClipsReport.js` reads from
 * `audioClipsRender.js`: per second the bond events, collisions and the
 * notes, clicks and strums they became, the voices played and muted, the
 * most event voices at once, the temperature and coupling level, plus the
 * radiation voices (`radiation`) and transmutation gestures (`gestures`)
 * started, which count as played; the reaction cues; and the temperature
 * and coupling spans.
 * @module scripts/diag/audioClipsRadiationTally
 */

const ZERO = { formed: 0, broken: 0, hits: 0, notes: 0, clicks: 0, strums: 0, played: 0, muted: 0, voices: 0, radiation: 0, gestures: 0 }; // prettier-ignore

/**
 * The counts over `engine` on `ctx`.
 * @param {BaseAudioContext} ctx
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 */
export function createTally(ctx, engine) {
  const [secs, cues] = [/** @type {any[]} */ ([]), /** @type {number[]} */ ([])];
  const span = { T: /** @type {number[]} */ ([]), level: /** @type {number[]} */ ([]) };
  const widen = (/** @type {'T' | 'level'} */ k, /** @type {number} */ v) => (span[k] = [Math.min(span[k][0] ?? v, v), Math.max(span[k][1] ?? v, v)]); // prettier-ignore
  const second = (/** @type {number} */ at) => (secs[Math.floor(at)] ??= { t: Math.floor(at), ...ZERO }); // prettier-ignore
  return {
    secs,
    cues,
    span,
    /** Count what a reader started at `at` under `k`. @param {number} at @param {any[] | null} list @param {'radiation' | 'gestures'} k */
    started(at, list, k) {
      if (!list?.length) return;
      const s = second(at);
      s[k] += list.length;
      s.played += list.length;
    },
    /** The Snapshot reader's frame result `r`, counted as `audioClipsRender.js` counts it. @param {number} at @param {any} r */
    sounded(at, r) {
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
    },
  };
}
