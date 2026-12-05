/**
 * `<audio-mixer>` markup (split from audio-mixer.js): the hint that the
 * Toolbar's speaker button is the master enable, the four level faders, the
 * master mute and Calm_Preset buttons, the Consonance_Scale and key
 * selectors, and the Temperature_Coupling checkbox. Every control has an
 * accessible name; the stylesheet gives each a 44 px target.
 * @module components/molecules/audio-mixer/audioMixerTemplate
 */
import { html } from 'hybrids';
import { LEVEL_NAMES } from '#utils/audioPrefs.js';
import { KEYS, SCALES } from '#utils/audioScale.js';

/** @typedef {import('#utils/audioMixer.js').MixerState} MixerState */
/** @typedef {Record<'level' | 'mute' | 'calm' | 'scale' | 'key' | 'coupling', (host: any, e: any) => void>} Handlers */

/** Fader labels. */
export const LEVEL_LABELS = Object.freeze({
  master: 'Master',
  ambience: 'Ambience',
  events: 'Events',
  collisions: 'Collisions',
});
/** Consonance_Scale labels, in `SCALES` order. */
export const SCALE_LABELS = Object.freeze({
  pentatonic: 'Major pentatonic',
  minorPentatonic: 'Minor pentatonic',
  major: 'Major',
  minor: 'Natural minor',
  dorian: 'Dorian',
  lydian: 'Lydian',
});
/** The hint above the faders. */
export const MIXER_HINT =
  "Audio starts off on every load: the toolbar's speaker button turns it on and off.";

/** A level as a percentage. @param {number} v */
const pct = (v) => `${Math.round(v * 100)}%`;

/** One fader row. @param {MixerState} m @param {string} name @param {Handlers} h */
const fader = (m, name, h) => html`
  <label class="am-row">
    <span class="am-label">${LEVEL_LABELS[name]}</span>
    <input
      type="range"
      name="${name}"
      min="0"
      max="1"
      step="0.01"
      value="${m[name]}"
      aria-valuetext="${pct(m[name])}"
      oninput="${h.level}"
    />
    <span class="am-value" aria-hidden="true">${pct(m[name])}</span>
  </label>
`;

/**
 * @param {{ mix: MixerState | null }} host - The `<audio-mixer>` host.
 * @param {Handlers} h - Event handlers from audio-mixer.js.
 */
export function mixerTemplate({ mix: m }, h) {
  if (!m) return html``;
  const calmTitle = 'Calm preset: quieter events and collisions, a gentler temperature swell';
  return html`
    <div class="audio-mixer" role="group" aria-label="Audio mixer">
      <p class="am-hint">${MIXER_HINT}</p>
      ${LEVEL_NAMES.map((name) => fader(m, name, h))}
      <div class="am-row am-buttons">
        <button
          type="button"
          class="am-btn"
          name="mute"
          aria-pressed="${String(m.mute)}"
          title="Master mute"
          onclick="${h.mute}"
        >
          <app-icon name="audio-mute" aria-hidden="true"></app-icon><span>Mute</span>
        </button>
        <button
          type="button"
          class="am-btn"
          name="calm"
          aria-pressed="${String(m.preset)}"
          title="${calmTitle}"
          onclick="${h.calm}"
        >
          <app-icon name="audio-calm" aria-hidden="true"></app-icon><span>Calm</span>
        </button>
      </div>
      <div class="am-row">
        <label class="am-pick">
          <span class="am-label">Scale</span>
          <select name="scale" onchange="${h.scale}">
            ${Object.keys(SCALES).map(
              (s) =>
                html`<option value="${s}" selected="${s === m.scale}">${SCALE_LABELS[s]}</option>`,
            )}
          </select>
        </label>
        <label class="am-pick am-key">
          <span>Key</span>
          <select name="key" onchange="${h.key}">
            ${KEYS.map((k) => html`<option value="${k}" selected="${k === m.key}">${k}</option>`)}
          </select>
        </label>
      </div>
      <label class="am-toggle">
        <input
          type="checkbox"
          name="tempCoupling"
          checked="${m.tempCoupling}"
          onchange="${h.coupling}"
        />
        <span>Volume follows temperature</span>
      </label>
    </div>
  `;
}
