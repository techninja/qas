/**
 * Browser tests for the <audio-mixer> state (canvas-first-ui tasks 17.5 and
 * 26.6; Req 17.4, 23.1, 23.19, 33.36, 33.38): Calm sets and restores the
 * gentle levels and curve on every channel; a reload shows the stored
 * `ui.audio`, with the master and channels unmuted and audio off; and under
 * Reduced_Motion the page's own mixer leaves audio off, creating no
 * AudioContext, whatever its controls do.
 */
import { expect } from '@open-wc/testing';
import { emulateMedia } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { COUPLING } from '#utils/audioAmbience.js';
import { CALM_CURVE, CALM_LEVELS } from '#utils/audioMixer.js';
import { audioEngine } from '#utils/audioSynth.js';
import {
  FADERS,
  STANDARD,
  kit,
  loadMixerCss,
  memoryStorage,
  mountMixer,
} from './audioMixerTestKit.js';

const { $, set, press, pressed } = kit;

describe('audio-mixer state', () => {
  before(loadMixerCss);
  afterEach(async () => {
    kit.unmount();
    await emulateMedia({ reducedMotion: 'no-preference' });
  });

  it('Calm sets the gentle levels and curve, and turning it off restores both', async () => {
    const { engine, reader } = await mountMixer();
    await press('calm');
    const calm = [{ ...CALM_LEVELS }, CALM_CURVE, 'true'];
    expect([engine.levels(), reader.curve, pressed('calm')]).to.deep.equal(calm);
    const shown = FADERS.map((n) => +$(`[name="${n}"]`).value);
    expect(shown).to.deep.equal(FADERS.map((n) => CALM_LEVELS[n]));
    await press('calm');
    expect([engine.levels(), reader.curve, pressed('calm')]).to.deep.equal([
      STANDARD,
      COUPLING,
      'false',
    ]);
  });

  it('a reload shows the stored ui.audio, unmuted and with audio off', async () => {
    const storage = memoryStorage();
    await mountMixer(storage);
    await set('pad', 0.1); // under the pad's Calm cap, so Calm keeps it
    await set('scale', 'lydian', 'change');
    await press('mute');
    await press('mute-cue');
    await press('calm');
    kit.unmount();
    const { engine } = await mountMixer(storage, { enable: false });
    const shown = [+$('[name="pad"]').value, $('[name="scale"]').value];
    expect(shown).to.deep.equal([0.1, 'lydian']);
    const buttons = ['mute', 'mute-cue', 'calm'].map(pressed);
    expect(buttons).to.deep.equal(['false', 'false', 'true'], 'unmuted after a reload');
    expect([engine.enabled, engine.context, engine.muted]).to.deep.equal([false, null, false]);
  });

  it('under Reduced_Motion the page mixer leaves audio off: no context, nothing enabled', async () => {
    await emulateMedia({ reducedMotion: 'reduce' });
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    localStorage.removeItem('ui.audio');
    try {
      await mountMixer(undefined, { page: true }); // the page's own mixer and engine
      await set('master', 0.5);
      await press('calm');
      await press('mute');
      await set('tempCoupling', false, 'change');
      const e = audioEngine();
      const audio = [SimState.audioEnabled, e.enabled, e.context, SimState.audioCtx];
      expect(audio).to.deep.equal([false, false, null, null]);
      expect(e.levels().master, 'the faders still reach the engine').to.equal(0.5);
    } finally {
      localStorage.removeItem('ui.audio');
    }
  });
});
