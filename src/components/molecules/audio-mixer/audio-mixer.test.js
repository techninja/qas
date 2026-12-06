/**
 * Browser tests for <audio-mixer> (canvas-first-ui tasks 17.5 and 26.6; Req
 * 17.1, 17.5, 23.5, 23.12, 23.19, 33.32–33.35): one row per level, every
 * control named and 44 px; each fader sets its engine level and channel
 * gain, the master mute silences the master and a channel mute its channel;
 * Reset mix restores the defaults; the meters refresh only while the section
 * is open; and the scale, key and Temperature_Coupling controls reach the
 * reader and the engine. The engine runs on the fake AudioContext.
 */
import { expect } from '@open-wc/testing';
import { CHANNEL_NAMES } from '#utils/audioChannels.js';
import { lastTarget } from '#utils/audioTestKit.js';
import {
  FADERS,
  STANDARD,
  frame,
  kit,
  loadMixerCss,
  mountMixer,
  nameOf,
} from './audioMixerTestKit.js';

const { $, set, press, pressed } = kit;
/** Each row's fader then its mute, then the buttons and the choices. */
const NAMES = [
  ...FADERS.flatMap((n) => [n, n === 'master' ? 'mute' : `mute-${n}`]),
  ...['calm', 'reset', 'scale', 'key', 'tempCoupling'],
];

describe('audio-mixer', () => {
  before(loadMixerCss);
  afterEach(() => kit.unmount());

  it('shows one row per level and names every control with a 44 px target', async () => {
    await mountMixer();
    const rows = [...kit.el.querySelectorAll('.am-ch')].map((r) => r.dataset.ch);
    expect(rows).to.deep.equal(FADERS);
    const controls = [...kit.el.querySelectorAll('input, select, button')];
    expect(controls.map((c) => c.name)).to.deep.equal(NAMES);
    for (const c of controls) {
      const target = c.type === 'checkbox' ? c.closest('label') : c;
      const { width, height } = target.getBoundingClientRect();
      expect(Math.min(width, height), c.name).to.be.at.least(44);
      expect(nameOf(c), c.name).to.not.equal('');
    }
    expect(nameOf($('[name="mute-pad"]'))).to.equal('Mute pad');
    expect(+$('[name="formed"]').max).to.equal(1.4, 'about 6 dB of headroom');
    expect($('.am-hint').textContent).to.contain('speaker button');
  });

  it('each fader sets its level and channel gain; the mutes silence the master or one channel', async () => {
    const { engine } = await mountMixer();
    await set('clicks', 0.25);
    await set('master', 0.4);
    await set('strum', 1.3);
    expect(engine.levels()).to.deep.equal({ ...STANDARD, master: 0.4, clicks: 0.25, strum: 1.3 });
    const { channel, master } = engine.bus;
    expect([lastTarget(channel.clicks.gain), lastTarget(channel.strum.gain)]).to.deep.equal([
      0.25, 1.3,
    ]);
    expect($('[name="clicks"]').closest('label').nextElementSibling.textContent).to.contain('25%');
    await press('mute');
    expect([engine.muted, lastTarget(master.gain), pressed('mute')]).to.deep.equal([
      true,
      0,
      'true',
    ]);
    await press('mute');
    expect([lastTarget(master.gain), pressed('mute')]).to.deep.equal([0.4, 'false']);
    await press('mute-pad');
    expect([lastTarget(channel.pad.gain), pressed('mute-pad'), engine.muted]).to.deep.equal([
      0,
      'true',
      false,
    ]);
    await press('mute-pad');
    expect([lastTarget(channel.pad.gain), pressed('mute-pad')]).to.deep.equal([
      STANDARD.pad,
      'false',
    ]);
  });

  it('Reset mix restores every default level and unmutes the channels', async () => {
    const { engine } = await mountMixer();
    await set('pad', 0.1);
    await set('noise', 0.8);
    await press('mute-clicks');
    await press('reset');
    expect(engine.levels()).to.deep.equal(STANDARD);
    expect([+$('[name="pad"]').value, +$('[name="noise"]').value]).to.deep.equal([STANDARD.pad, 0]);
    expect(CHANNEL_NAMES.map((n) => pressed(`mute-${n}`)).every((p) => p === 'false')).to.equal(
      true,
    );
  });

  it('the meters refresh only while the section is open, once per frame at most', async () => {
    const { engine } = await mountMixer(undefined, { section: 'closed' });
    engine.bus.meter.formed.level = 0.1; // the fake analyser's signal: −20 dBFS
    const reads = () => engine.bus.meter.formed.reads;
    const bar = () => $('[data-meter="formed"] > span').style.transform;
    for (let i = 0; i < 4; i++) await frame();
    expect([reads(), bar()]).to.deep.equal([0, ''], 'closed: nothing read or painted');
    kit.section.open = true;
    const frames = 6;
    for (let i = 0; i < frames; i++) await frame();
    expect(reads()).to.be.within(frames - 2, frames, 'one read per render frame');
    expect(bar()).to.match(/scaleX\(0\.66/, '−20 dBFS on a −60…0 dB meter');
    kit.section.open = false;
    await frame();
    const stopped = reads();
    for (let i = 0; i < 4; i++) await frame();
    expect(reads()).to.equal(stopped, 'closed again: the loop stops');
  });

  it('the scale and key reach the reader, and the coupling checkbox reaches the engine', async () => {
    const { engine, reader } = await mountMixer();
    await set('scale', 'dorian', 'change');
    await set('key', 'D', 'change');
    expect([reader.scale, reader.key]).to.deep.equal(['dorian', 'D']);
    const g = engine.bus.master.gain;
    engine.couple(0.25);
    expect(lastTarget(g)).to.be.closeTo(0.8 * 0.25, 1e-12);
    await set('tempCoupling', false, 'change');
    expect([lastTarget(g), $('[name="tempCoupling"]').checked]).to.deep.equal([0.8, false]);
  });
});
