/**
 * Browser tests for <audio-mixer> (canvas-first-ui task 17.5; Req 17.1,
 * 17.5, 23.5, 23.12, 23.19): every control named and 44 px; the faders set
 * the engine levels, each on its own submix, and the mute silences the
 * master; the scale, key and Temperature_Coupling controls reach the reader
 * and the engine. The engine runs on the fake AudioContext.
 */
import { expect } from '@open-wc/testing';
import { lastTarget } from '#utils/audioTestKit.js';
import { FADERS, kit, loadMixerCss, mountMixer } from './audioMixerTestKit.js';

const { $, set, press, pressed } = kit;

describe('audio-mixer', () => {
  before(loadMixerCss);
  afterEach(() => kit.unmount());

  it('names every control and gives each a 44 px target', async () => {
    await mountMixer();
    const controls = [...kit.el.querySelectorAll('input, select, button')];
    const names = [...FADERS, 'mute', 'calm', 'scale', 'key', 'tempCoupling'];
    expect(controls.map((c) => c.name)).to.deep.equal(names);
    for (const c of controls) {
      const target = c.type === 'checkbox' ? c.closest('label') : c;
      const { width, height } = target.getBoundingClientRect();
      expect(Math.min(width, height), c.name).to.be.at.least(44);
      expect((c.closest('label') ?? c).textContent.trim(), c.name).to.not.equal('');
    }
    expect($('.am-hint').textContent).to.contain('speaker button');
  });

  it('the faders set the engine levels, each on its own submix, and mute silences the master', async () => {
    const { engine } = await mountMixer();
    await set('collisions', 0.25);
    await set('master', 0.4);
    const levels = { master: 0.4, ambience: 0.5, events: 0.7, collisions: 0.25 };
    expect(engine.levels()).to.deep.equal(levels);
    expect(lastTarget(engine.bus.submix.collisions.gain)).to.equal(0.25);
    expect($('[name="collisions"]').closest('label').textContent).to.contain('25%');
    await press('mute');
    const g = engine.bus.master.gain;
    expect([engine.muted, lastTarget(g), pressed('mute')]).to.deep.equal([true, 0, 'true']);
    await press('mute');
    expect([lastTarget(g), pressed('mute')]).to.deep.equal([0.4, 'false']);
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
