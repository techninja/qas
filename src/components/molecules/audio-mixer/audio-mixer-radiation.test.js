/**
 * Browser test for the <audio-mixer> Radiation_Channel row
 * (subatomic-expansion task 13.10; Req 36.1; the canvas-first-ui Req 33.40,
 * 33.41 row pattern): at the 1024×768 and 768×1024 tablet viewports, a
 * "Radiation" row after Geiger with a fader from 0 to its +6 dB top at its
 * 0.5 default, an activity meter painted from the radiation channel's
 * analyser, and a mute; the fader and mute are named, 44 px, reachable and
 * uncovered, and work from the keyboard; the mute silences the radiation
 * channel alone, the Geiger_Channel keeping its level; Calm caps it at 0.3
 * and Reset mix restores 0.5.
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

describe('audio-mixer Radiation_Channel row', () => {
  before(loadMixerCss);
  afterEach(() => kit.unmount());
  after(() => setViewport({ width: 800, height: 600 }));

  for (const vp of VIEWPORTS) {
    it(`${vp.width}×${vp.height}: a named fader, meter and mute, reachable and keyboard-operable`, async () => {
      await setViewport(vp);
      const { engine } = await mountMixer(undefined, { section: 'open' });
      const [fader, mute] = [$('[name="radiation"]'), $('button[name="mute-radiation"]')];
      const rows = [...kit.el.querySelectorAll('.am-ch')].map((r) => r.dataset.ch);
      expect(rows.slice(-3)).to.deep.equal(['geiger', 'radiation', 'tool'], 'after Geiger');
      const row = $('.am-ch[data-ch="radiation"]');
      expect(row.textContent).to.contain('Radiation');
      expect(row.title).to.contain('each particle by kind and energy');
      expect([+fader.min, +fader.max, +fader.value]).to.deep.equal([0, 1, 0.5]);
      expect([nameOf(fader), nameOf(mute)]).to.deep.equal(['Radiation', 'Mute radiation']);
      for (const c of [fader, mute]) {
        c.scrollIntoView({ block: 'center' });
        const r = c.getBoundingClientRect();
        expect(Math.min(r.width, r.height), c.name).to.be.at.least(44);
        expect(r.left >= 0 && r.right <= innerWidth, `${c.name} inside`).to.equal(true);
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        expect(c.contains(hit) || hit?.contains(c), `${c.name} not covered`).to.equal(true);
      }
      const bar = () => $('[data-meter="radiation"] > span').style.transform;
      engine.bus.meter.radiation.level = 0.1; // the fake analyser's signal: −20 dBFS
      for (let i = 0; i < 3; i++) await frame();
      expect(bar()).to.match(/scaleX\(0\.66/);
      expect($('[data-meter="geiger"] > span').style.transform).to.not.match(/scaleX\(0\.66/);
      fader.focus();
      await sendKeys({ press: 'ArrowLeft' });
      await settle();
      expect(engine.levels().radiation).to.be.closeTo(0.49, 1e-9);
      mute.focus();
      await sendKeys({ press: 'Space' });
      await settle();
      const { radiation, geiger, formed } = engine.bus.channel;
      expect([
        pressed('mute-radiation'),
        lastTarget(radiation.gain),
        lastTarget(geiger.gain),
        lastTarget(formed.gain),
      ]).to.deep.equal(['true', 0, STANDARD.geiger, STANDARD.formed], 'radiation alone is silent');
    });
  }

  it('Calm caps the radiation channel at 0.3; Reset mix restores 0.5', async () => {
    const { engine } = await mountMixer();
    await press('calm');
    expect([engine.levels().radiation, +$('[name="radiation"]').value]).to.deep.equal([0.3, 0.3]);
    await press('calm');
    await set('radiation', 0.8);
    await press('reset');
    expect([
      engine.levels().radiation,
      lastTarget(engine.bus.channel.radiation.gain),
    ]).to.deep.equal([0.5, 0.5]);
  });
});
