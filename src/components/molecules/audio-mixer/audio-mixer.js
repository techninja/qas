/**
 * Audio_Mixer molecule (canvas-first-ui tasks 17.5 and 26.6; Req 23.5, 23.12,
 * 23.19, 33.29–33.41; design §12, §26): the Developer_Drawer's "Audio mixer"
 * section, opened with the Toolbar's developer button. It shows and sets the
 * mixer state of `#utils/audioMixer.js`:
 * - one row for the master and one per Mixer_Channel (pad, formed, broken,
 *   clicks, strum, cue, noise, the Geiger_Channel `geiger`, subatomic task
 *   3.14, the Radiation_Channel `radiation`, subatomic task 13.10, and the
 *   Tool_Channel `tool`, task 32.2): a
 *   fader, a mute (for the session) and an activity meter, refreshed once
 *   per render frame while the section is open (audioMixerMeters.js);
 * - the Calm_Preset and Reset mix buttons;
 * - the Consonance_Scale and its key (the event-pitch quantiser), and
 * - the Temperature_Coupling on/off ("Volume follows temperature").
 * Every change but the mutes is stored as `ui.audio`. The mixer never enables
 * audio: the Toolbar's Audio toggle is the master enable, off on every load,
 * so the mixer leaves audio off and unchanged while Reduced_Motion is active.
 * It has no motion of its own to drop (the meters show levels, not motion).
 *
 * `mixer` defaults to the page's Audio_Mixer (`audioMixer()`); tests set
 * their own before the element connects. Light DOM, styled by audio-mixer.css.
 * @module components/molecules/audio-mixer
 */
import { define } from 'hybrids';
import '#atoms/app-icon/index.js';
import { audioMixer } from '#utils/audioSynth.js';
import { mixerTemplate } from './audioMixerTemplate.js';
import { watchMeters } from './audioMixerMeters.js';

/** @typedef {ReturnType<typeof import('#utils/audioMixer.js').createAudioMixer>} Mixer */
/**
 * @typedef {HTMLElement & { mixer: Mixer, mix: import('#utils/audioMixer.js').MixerState | null,
 *   meters?: undefined }} MixerHost
 */

/**
 * Apply a change through the mixer and show the state it returns.
 * @param {MixerHost} host
 * @param {import('#utils/audioMixer.js').MixerPatch} patch
 */
const update = (host, patch) => void (host.mix = host.mixer.set(patch));

/** @type {import('./audioMixerTemplate.js').Handlers} */
export const handlers = {
  /** A fader: its `name` is the level. */
  level: (host, e) => update(host, { [e.target.name]: Number(e.target.value) }),
  mute: (host) => update(host, { mute: !host.mix.mute }),
  /** A channel's mute: its `data-ch` is the channel. */
  chMute: (host, e) => {
    const ch = e.currentTarget.dataset.ch;
    update(host, { mutes: { [ch]: !host.mix.mutes?.[ch] } });
  },
  calm: (host) => update(host, { preset: !host.mix.preset }),
  reset: (host) => void (host.mix = host.mixer.reset()),
  scale: (host, e) => update(host, { scale: e.target.value }),
  key: (host, e) => update(host, { key: e.target.value }),
  coupling: (host, e) => update(host, { tempCoupling: e.target.checked }),
};

/** @type {import('hybrids').Component<MixerHost>} */
export default define({
  tag: 'audio-mixer',
  mixer: (host, value) => value ?? audioMixer(),
  mix: {
    value: null,
    connect: (host) => void (host.mix = host.mixer.state()),
  },
  meters: { value: undefined, connect: (host) => watchMeters(host) },
  render: { value: (host) => mixerTemplate(host, handlers), shadow: false },
});
