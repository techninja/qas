/**
 * Browser test for the <audio-mixer> Tool_Channel row (canvas-first-ui task
 * 32.2; Req 42.8, 42.12, 42.14): at the 1024×768 and 768×1024 tablet
 * viewports, a "Tools" row with a fader from 0 to its +6 dB top at its 0.5
 * default, an activity meter painted from the tool channel's analyser, and
 * a mute; the fader and mute are named, 44 px, reachable and uncovered, and
 * work from the keyboard; the mute silences the tool channel alone; Calm
 * caps it at 0.3 and Reset mix restores 0.5.
 */
import { expect } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import { lastTarget } from '#utils/audioTestKit.js';
import {
  STANDARD,
  frame,
  kit,
  loadMixerCss,
  mountMixer,
  nameOf,
  settle,
} from './audioMixerTestKit.js';

const { $, set, press, pressed } = kit;
const VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
];

describe('audio-mixer Tool_Channel row', () => {
  before(loadMixerCss);
  afterEach(() => kit.unmount());
  after(() => setViewport({ width: 800, height: 600 }));

  for (const vp of VIEWPORTS) {
    it(`${vp.width}×${vp.height}: a named fader, meter and mute, reachable and keyboard-operable`, async () => {
      await setViewport(vp);
      const { engine } = await mountMixer(undefined, { section: 'open' });
      const [fader, mute] = [$('[name="tool"]'), $('button[name="mute-tool"]')];
      expect($('.am-ch[data-ch="tool"]').textContent).to.contain('Tools');
      expect([+fader.min, +fader.max, +fader.value]).to.deep.equal([0, 1, 0.5]);
      expect([nameOf(fader), nameOf(mute)]).to.deep.equal(['Tools', 'Mute tools']);
      for (const c of [fader, mute]) {
        c.scrollIntoView({ block: 'center' });
        const r = c.getBoundingClientRect();
        expect(Math.min(r.width, r.height), c.name).to.be.at.least(44);
        expect(r.left >= 0 && r.right <= innerWidth, `${c.name} inside`).to.equal(true);
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        expect(c.contains(hit) || hit?.contains(c), `${c.name} not covered`).to.equal(true);
      }
      engine.bus.meter.tool.level = 0.1; // the fake analyser's signal: −20 dBFS
      for (let i = 0; i < 3; i++) await frame();
      expect($('[data-meter="tool"] > span').style.transform).to.match(/scaleX\(0\.66/);
      fader.focus();
      await sendKeys({ press: 'ArrowLeft' });
      await settle();
      expect(engine.levels().tool).to.be.closeTo(0.49, 1e-9);
      mute.focus();
      await sendKeys({ press: 'Space' });
      await settle();
      const { tool, formed } = engine.bus.channel;
      expect([pressed('mute-tool'), lastTarget(tool.gain), lastTarget(formed.gain)]).to.deep.equal(
        ['true', 0, STANDARD.formed],
        'the tool channel alone is silent',
      );
    });
  }

  it('Calm caps the tool channel at 0.3; Reset mix restores 0.5', async () => {
    const { engine } = await mountMixer();
    await press('calm');
    expect([engine.levels().tool, +$('[name="tool"]').value]).to.deep.equal([0.3, 0.3]);
    await press('calm');
    await set('tool', 0.8);
    await press('reset');
    expect([engine.levels().tool, lastTarget(engine.bus.channel.tool.gain)]).to.deep.equal([
      0.5, 0.5,
    ]);
  });
});
