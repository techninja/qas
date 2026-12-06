/**
 * The per-Mixer_Channel table and the oddity checks of the audio feedback
 * clips (`audioClips.js`, canvas-first-ui task 26.7), from the recorder's
 * track levels (`audioClipsTaps.js`): each channel's RMS, loudest half
 * second, peak (dBFS), share of the summed channel energy and RMS frequency,
 * so the sources can be compared by number; and the measurements that look
 * wrong for the maintainer's complaint ("a lot of white noise drowning out
 * the rest"): a broadband channel, a channel louder than the bond notes,
 * clipping, the limiter at work, a clip peaking far under the ceiling,
 * silence where voices play, and a reaction cue at the load.
 * @module scripts/diag/audioClipsMix
 */
import { CHANNEL_NAMES } from '#utils/audioChannels.js';
import { CEILING_DB } from '#utils/audioBus.js';
import { SOFT_START_S } from '#utils/audioSoftStart.js';

/** Peak (dBFS) under which a track counts as silent. */
export const SILENT_DB = -60;
/** RMS frequency (Hz) above which a sounding track reads as broadband (white noise: 12 kHz). */
export const BROAD_HZ = 5000;
/** RMS the limiter and ceiling may take off the pre-limiter sum (dB) before it is flagged. */
export const LIMIT_DB = 0.5;
/** An output peak (dBFS) under which a clip is flagged as quiet. */
export const QUIET_DB = -20;

/** @typedef {{ rmsDb: number, loudDb: number, peakDb: number, hz: number }} Track */

/** Whether track `t` is silent (missing, or its peak under SILENT_DB). @param {Track} [t] */
export const silent = (t) => !t || !(t.peakDb >= SILENT_DB);

/**
 * Each channel's share (%) of the summed channel energy, by name.
 * @param {Record<string, Track>} mix
 */
export function shares(mix) {
  const e = CHANNEL_NAMES.map((n) =>
    Number.isFinite(mix[n]?.rmsDb) ? 10 ** (mix[n].rmsDb / 10) : 0,
  );
  const total = e.reduce((a, b) => a + b, 0);
  return Object.fromEntries(CHANNEL_NAMES.map((n, i) => [n, total ? (100 * e[i]) / total : 0]));
}

const num = (/** @type {number} */ x, w = 6) =>
  (Number.isFinite(x) ? x.toFixed(1) : '-').padStart(w);

/** The per-channel table lines of clip summary `c` (`c.mix`, the recorder's tracks). */
export function mixLines(c) {
  const { mix } = c;
  if (!mix) return [];
  const share = shares(mix);
  const head = '    channel   RMS  loud 0.5 s   peak  share  RMS freq   (dBFS before the limiter)';
  const rows = CHANNEL_NAMES.map((n) => {
    const t = mix[n];
    if (silent(t)) return `    ${n.padEnd(7)} silent`;
    const hz = Number.isFinite(t.hz) ? `${t.hz} Hz` : '-';
    const cols = `${num(t.rmsDb)} ${num(t.loudDb, 11)} ${num(t.peakDb)}`;
    return `    ${n.padEnd(7)}${cols} ${share[n].toFixed(0).padStart(5)} % ${hz.padStart(9)}`;
  });
  const { sum, output } = mix;
  const cut = Math.round((sum.rmsDb - output.rmsDb) * 10) / 10;
  const stages = c.softStart ? 'limiter, ceiling and fade' : 'limiter and ceiling';
  const tail =
    `    sum    ${num(sum.rmsDb)} ${num(sum.loudDb, 11)} ${num(sum.peakDb)}  ` +
    `-> output RMS ${num(output.rmsDb, 0)}, peak ${num(output.peakDb, 0)} dBFS, ` +
    `${output.hz} Hz (${stages}: ${cut > 0 ? -cut : 0} dB)`;
  const g = c.limiter;
  const gr = g
    ? [
        `  limiter and ceiling gain reduction: at most ${g.maxDb} dB; over 0.5 dB for ${g.overS} s` +
          ` and over 3 dB for ${g.over3S} s of ${g.soundingS} s sounding`,
      ]
    : [];
  return ['  per Mixer_Channel:', head, ...rows, tail, ...gr];
}

/**
 * What measures oddly in clip summary `c` (with `c.mix`, `c.counts`,
 * `c.cuesS`, `c.perSecond` and `c.rmsTimeline`), as sentences.
 * @param {any} c
 * @returns {string[]}
 */
export function oddities(c) {
  const out = [];
  const { mix, counts: n } = c;
  if (c.overCeiling > 0) out.push(`${c.overCeiling} samples at the ${CEILING_DB} dBFS ceiling`);
  if (c.peakDb < QUIET_DB)
    out.push(`quiet: the peak is ${(CEILING_DB - c.peakDb).toFixed(1)} dB under the ceiling`);
  if (mix) {
    const cut = mix.sum.rmsDb - mix.output.rmsDb;
    if (cut > LIMIT_DB && !c.softStart)
      out.push(`the limiter takes ${cut.toFixed(1)} dB RMS off the mix`);
    for (const name of [...CHANNEL_NAMES, 'output']) {
      const t = mix[name];
      if (!silent(t) && t.hz > BROAD_HZ) out.push(`${name} reads ${t.hz} Hz: broadband?`);
    }
    if (!silent(mix.noise)) out.push(`the noise channel sounds (RMS ${mix.noise.rmsDb} dBFS)`);
    const bloop = Math.max(mix.formed?.rmsDb ?? -Infinity, mix.broken?.rmsDb ?? -Infinity);
    if (Number.isFinite(bloop))
      for (const name of CHANNEL_NAMES.filter((x) => x !== 'formed' && x !== 'broken'))
        if (mix[name]?.rmsDb > bloop)
          out.push(`${name} (RMS ${mix[name].rmsDb}) is louder than the bond notes (${bloop})`);
    const quiet = (/** @type {boolean} */ played, /** @type {string[]} */ names, what) =>
      played && names.every((x) => silent(mix[x])) && out.push(`${what} played, channel silent`);
    quiet(n.notes > 0 && !c.tour, ['formed', 'broken'], `${n.notes} bond notes`);
    quiet(n.notes > 0 && !!c.tour, ['pad'], `${n.notes} tour notes`);
    quiet(n.clicks > 0, ['clicks'], `${n.clicks} clicks`);
    quiet(n.strums > 0, ['strum'], `${n.strums} strums`);
    quiet(n.cues > 0, ['cue'], `${n.cues} reaction cues`);
  }
  const win = c.rmsTimeline;
  for (const s of c.perSecond ?? []) {
    if (!s?.played) continue;
    const per = Math.round(1 / win.windowS);
    const w = win.dbfs.slice(s.t * per, (s.t + 1) * per).map((x) => x ?? -Infinity);
    if (w.length && Math.max(...w) < SILENT_DB)
      out.push(`silent at ${s.t} s, where ${s.played} voices play`);
  }
  for (const t of c.cuesS ?? [])
    if (t < SOFT_START_S) out.push(`a reaction cue at ${t} s, inside the load's Soft_Start window`);
  return out;
}
