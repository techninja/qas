/**
 * Audio_Mixer molecule (canvas-first-ui task 17.5; Req 23.5, 23.12, 23.19;
 * design §12): the Developer_Drawer's "Audio mixer" section, opened with the
 * Toolbar's developer button. It shows and sets the mixer state of
 * `#utils/audioMixer.js`:
 * - the master, ambience, events and collisions faders (engine levels),
 * - the master mute (for the session) and the Calm_Preset,
 * - the Consonance_Scale and its key (the event-pitch quantiser), and
 * - the Temperature_Coupling on/off ("Volume follows temperature").
 * Every change but the mute is stored as `ui.audio`. The mixer never enables
 * audio: the Toolbar's Audio toggle is the master enable, off on every load,
 * so the mixer leaves audio off and unchanged while Reduced_Motion is active.
 * It has no motion of its own to drop.
 *
 * `mixer` defaults to the page's Audio_Mixer (`audioMixer()`); tests set
 * their own before the element connects. Light DOM, styled by audio-mixer.css.
 * @module components/molecules/audio-mixer
 */
import { define } from 'hybrids';
import '#atoms/app-icon/index.js';
import { audioMixer } from '#utils/audioSynth.js';
import { mixerTemplate } from './audioMixerTemplate.js';

/** @typedef {ReturnType<typeof import('#utils/audioMixer.js').createAudioMixer>} Mixer */
/** @typedef {HTMLElement & { mixer: Mixer, mix: import('#utils/audioMixer.js').MixerState | null }} MixerHost */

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
  calm: (host) => update(host, { preset: !host.mix.preset }),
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
  render: { value: (host) => mixerTemplate(host, handlers), shadow: false },
});
