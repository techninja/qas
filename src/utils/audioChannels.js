/**
 * The Mixer_Channel set (design §26, Req 33.29–33.39; task 26.6): one gain per
 * sound-producing source, ahead of its submix in the Master_Bus graph
 *
 *   source ─▶ channel gain ─▶ submix (√N on events/collisions) ─▶ master × coupling ─▶ limiter
 *
 * Each channel has a default level, a headroom ceiling (its fader's top,
 * HEADROOM_DB above the default, and 1 for the silent noise channel so it
 * can still be raised), a Calm_Preset cap (CALM_SCALE of the default for
 * every channel, so Calm keeps the balance) and a submix. The per-species
 * voices were folded into the pad at task 26.2 (Req 33.30), so there is no
 * species channel. The master is the master fader, not a channel.
 *
 * Also here: the per-channel gain targets (a muted channel is 0) and the
 * migration of a stored four-fader `ui.audio` record (Req 33.39, 42.12, 19.1, 37.5). Pure: the
 * Web Audio nodes are in `audioChannelBus.js`.
 * @module utils/audioChannels
 */

/** A fader's top over its default (dB): about ×2. */
export const HEADROOM_DB = 6;

/** `x` on the faders' 0.01 grid. @param {number} x */
const step = (x) => Math.round(x * 100) / 100;

/** The fader top of a channel at default `level`: +HEADROOM_DB, rounded to 0.01; 1 for a 0 default. */
export const headroom = (/** @type {number} */ level) =>
  level > 0 ? step(level * 10 ** (HEADROOM_DB / 20)) : 1;

/** The Calm_Preset's cap on every channel: this fraction of its default (about −4.4 dB). */
export const CALM_SCALE = 0.6;

/**
 * @typedef {{ submix: 'ambience' | 'events' | 'collisions', level: number, calm: number,
 *   ceiling: number }} Channel
 */
/** A channel at default `level`, its Calm cap CALM_SCALE of it. @returns {Readonly<Channel>} */
const channel = (/** @type {Channel['submix']} */ submix, /** @type {number} */ level) =>
  Object.freeze({ submix, level, calm: step(level * CALM_SCALE), ceiling: headroom(level) });

/**
 * The Mixer_Channels, in mixer order. The bond notes lead at 0.7; the pad
 * sits 6 dB under the four-fader ambience (0.25), under the notes; the
 * clicks keep 0.5 (their peaks already about 4–6 dB under the notes'); the
 * strum is raised to 1.3, about 5 dB under the notes; the cue is a little
 * under the notes, and the noise texture is off (Req 33.31). The
 * Geiger_Channel (subatomic task 3.14, Req 19.1), one tick per particle the
 * Geiger_Counter detects (`audioGeiger.js`), sits at a modest 0.5, and the
 * Radiation_Channel (subatomic task 13.10, Req 36.1), a voice per particle by
 * kind and energy (`audioRadiation.js`), beside it at 0.5. The Tool_Channel
 * (task 32.2, Req 42.8, 42.12), the user's own sounds (`audioTool.js`), sits last at 0.5.
 */
export const CHANNELS = Object.freeze({
  pad: channel('ambience', 0.25),
  formed: channel('events', 0.7),
  broken: channel('events', 0.7),
  clicks: channel('collisions', 0.5),
  strum: channel('events', 1.3),
  cue: channel('events', 0.6),
  noise: channel('ambience', 0),
  geiger: channel('events', 0.5),
  radiation: channel('events', 0.5),
  tool: channel('events', 0.5),
});
/** @typedef {keyof typeof CHANNELS} ChannelName */
/** The channel names, in mixer order. */
export const CHANNEL_NAMES = /** @type {readonly ChannelName[]} */ (
  Object.freeze(Object.keys(CHANNELS))
);
/** The master fader: default 0.8, Calm cap 0.7, top 1. */
export const MASTER = Object.freeze({ level: 0.8, calm: 0.7, ceiling: 1 });

/** @param {(c: { level: number, calm: number }) => number} f */
const byName = (f) =>
  Object.freeze({
    master: f(MASTER),
    ...Object.fromEntries(CHANNEL_NAMES.map((n) => [n, f(CHANNELS[n])])),
  });
/** The default mix: the master and each channel's default level (what Reset mix restores). */
export const MIX_DEFAULTS = byName((c) => c.level);
/** The Calm_Preset's caps: the master and each channel (Req 33.36). */
export const CALM_CAPS = byName((c) => c.calm);

/** The fader top of `name` (the master or a channel); 1 for any other name. @param {string} name */
export const levelCeiling = (name) => CHANNELS[name]?.ceiling ?? MASTER.ceiling;

/** `v` clamped to [0, the fader top of `name`]. @param {string} name @param {number} v */
export const clampLevel = (name, v) => Math.min(levelCeiling(name), Math.max(0, v));

/**
 * Each channel's gain target: its level, or 0 while it is muted (Req 33.32).
 * @param {Record<string, number>} levels
 * @param {Record<string, boolean>} [mutes]
 * @returns {Record<ChannelName, number>}
 */
export function channelGains(levels, mutes = {}) {
  const out = /** @type {Record<ChannelName, number>} */ ({});
  for (const n of CHANNEL_NAMES) out[n] = mutes[n] ? 0 : (levels[n] ?? 0);
  return out;
}

/** The channel a source without one sounds on, per submix. */
export const DEFAULT_CHANNEL = Object.freeze({
  ambience: 'pad',
  events: 'formed',
  collisions: 'clicks',
});

/**
 * The four-fader key each channel's level migrates from (Req 33.39): the
 * ambience to the pad, the events to the bond notes and the strum, and the
 * collisions to the clicks. The master keeps its own key; the cue, the
 * noise, the geiger, the radiation and the tool channels take their
 * defaults, so a record from before task 32.2, subatomic task 3.14 or 13.10
 * loads `tool`, `geiger` and `radiation` at 0.5.
 */
export const MIGRATE_FROM = Object.freeze({
  pad: 'ambience',
  formed: 'events',
  broken: 'events',
  strum: 'events',
  clicks: 'collisions',
});
/** The four-fader defaults (task 17.5) the migration scales from. */
export const FOUR_FADER_DEFAULTS = Object.freeze({ ambience: 0.5, events: 0.7, collisions: 0.5 });

/**
 * A stored record with each channel missing a level filled from its
 * four-fader key (Property 38), scaled by the channel's default over the old
 * fader's and put on the 0.01 grid: a fader at its old default lands on the
 * channel's default, and one at half its old default on half the channel's.
 * A channel that has a level keeps it, so migrating a migrated record
 * changes nothing. The old keys stay; the sanitiser drops them and clamps.
 * @param {Record<string, unknown>} rec
 * @returns {Record<string, unknown>}
 */
export function migrateLevels(rec) {
  const out = { ...rec };
  for (const [name, old] of Object.entries(MIGRATE_FROM)) {
    const v = out[old];
    if (Number.isFinite(out[name]) || !Number.isFinite(v)) continue;
    out[name] = step((+v * CHANNELS[name].level) / FOUR_FADER_DEFAULTS[old]);
  }
  return out;
}
