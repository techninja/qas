/**
 * `<audio-mixer>` markup (split from audio-mixer.js; design §12, §26): the
 * hint that the Toolbar's speaker button is the master enable; one row for
 * the master and one per Mixer_Channel, each a label, a fader (0 to the
 * channel's headroom top), its value, an activity meter and a mute toggle;
 * the Calm_Preset and Reset mix buttons; the Consonance_Scale and key
 * selectors; and the Temperature_Coupling checkbox. Every control has an
 * accessible name; the stylesheet gives each a 44 px target. The meters are
 * decoration (aria-hidden), painted by audioMixerMeters.js.
 * @module components/molecules/audio-mixer/audioMixerTemplate
 */
import { html } from 'hybrids';
import { levelCeiling } from '#utils/audioChannels.js';
import { LEVEL_NAMES } from '#utils/audioPrefs.js';
import { KEYS, SCALES } from '#utils/audioScale.js';
import { LEVEL_LABELS, LEVEL_TITLES, MIXER_HINT, SCALE_LABELS } from './audioMixerLabels.js';

export { LEVEL_LABELS, LEVEL_TITLES, MIXER_HINT, SCALE_LABELS } from './audioMixerLabels.js';

/** @typedef {import('#utils/audioMixer.js').MixerState} MixerState */
/**
 * @typedef {Record<'level' | 'mute' | 'chMute' | 'calm' | 'reset' | 'scale' | 'key' | 'coupling',
 *   (host: any, e: any) => void>} Handlers
 */

/** A level as a percentage. @param {number} v */
const pct = (v) => `${Math.round(v * 100)}%`;

/** One row: label, fader, value, meter, mute. @param {MixerState} m @param {string} name @param {Handlers} h */
const row = (m, name, h) => {
  const master = name === 'master';
  const label = LEVEL_LABELS[name];
  const muted = master ? m.mute : !!m.mutes?.[name];
  return html`
    <div class="am-ch" data-ch="${name}" title="${LEVEL_TITLES[name]}">
      <label class="am-fader">
        <span class="am-label">${label}</span>
        <input
          type="range"
          name="${name}"
          min="0"
          max="${levelCeiling(name)}"
          step="0.01"
          value="${m[name]}"
          aria-valuetext="${pct(m[name])}"
          oninput="${h.level}"
        />
      </label>
      <span class="am-value" aria-hidden="true">${pct(m[name])}</span>
      <span class="am-meter" data-meter="${name}" aria-hidden="true"><span></span></span>
      <button
        type="button"
        class="am-btn am-mute"
        name="${master ? 'mute' : `mute-${name}`}"
        data-ch="${name}"
        aria-pressed="${String(muted)}"
        aria-label="Mute ${label.toLowerCase()}"
        onclick="${master ? h.mute : h.chMute}"
      >
        <app-icon name="audio-mute" aria-hidden="true"></app-icon>
      </button>
    </div>
  `;
};

/**
 * @param {{ mix: MixerState | null }} host - The `<audio-mixer>` host.
 * @param {Handlers} h - Event handlers from audio-mixer.js.
 */
export function mixerTemplate({ mix: m }, h) {
  if (!m) return html``;
  const calmTitle = 'Calm preset: every level capped lower, a gentler temperature swell';
  return html`
    <div class="audio-mixer" role="group" aria-label="Audio mixer">
      <p class="am-hint">${MIXER_HINT}</p>
      ${LEVEL_NAMES.map((name) => row(m, name, h))}
      <div class="am-row am-buttons">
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
        <button
          type="button"
          class="am-btn"
          name="reset"
          title="Every level back to its default, every channel unmuted"
          onclick="${h.reset}"
        >
          <app-icon name="reset" aria-hidden="true"></app-icon><span>Reset mix</span>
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
