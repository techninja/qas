/**
 * Browser test for <audio-mixer> at the tablet reference viewports
 * (canvas-first-ui task 26.6; Req 17.1, 17.2, 17.5, 33.40, 33.41): in a
 * Developer_Drawer-wide section at 1024×768 and 768×1024, every row's fader
 * and mute, and every button and choice, is a 44×44 CSS px target with an
 * accessible name, inside the viewport and not covered once scrolled to;
 * Tab walks the rows in order, the arrow keys move a fader, and Space and
 * Enter press a mute and Reset mix.
 */
import { expect } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import { lastTarget } from '#utils/audioTestKit.js';
import { STANDARD, kit, loadMixerCss, mountMixer, nameOf, settle } from './audioMixerTestKit.js';

const { $, pressed } = kit;
const VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
];

describe('audio-mixer at the tablet viewports', () => {
  before(loadMixerCss);
  afterEach(() => kit.unmount());
  after(() => setViewport({ width: 800, height: 600 }));

  for (const vp of VIEWPORTS) {
    it(`${vp.width}×${vp.height}: every control is a named, reachable 44 px target`, async () => {
      await setViewport(vp);
      await mountMixer(undefined, { section: 'open' });
      const controls = [...kit.el.querySelectorAll('input, select, button')];
      expect(controls.length).to.equal(27, 'eleven rows of fader and mute, then five');
      for (const c of controls) {
        const target = c.type === 'checkbox' ? c.closest('label') : c;
        target.scrollIntoView({ block: 'center' });
        const r = target.getBoundingClientRect();
        expect(Math.min(r.width, r.height), c.name).to.be.at.least(44);
        expect(r.left >= 0 && r.right <= innerWidth, `${c.name} inside the viewport`).to.equal(
          true,
        );
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        expect(target.contains(hit) || hit?.contains(target), `${c.name} not covered`).to.equal(
          true,
        );
        expect(nameOf(c), c.name).to.not.equal('');
      }
    });

    it(`${vp.width}×${vp.height}: Tab walks the rows; arrows move a fader; Space and Enter press`, async () => {
      await setViewport(vp);
      const { engine } = await mountMixer(undefined, { section: 'open' });
      $('[name="master"]').focus();
      await sendKeys({ press: 'Tab' });
      expect(document.activeElement.name).to.equal('mute');
      await sendKeys({ press: 'Tab' });
      expect(document.activeElement.name).to.equal('pad');
      $('[name="formed"]').focus();
      await sendKeys({ press: 'ArrowRight' });
      await settle();
      expect(engine.levels().formed).to.be.closeTo(STANDARD.formed + 0.01, 1e-9);
      $('[name="mute-clicks"]').focus();
      await sendKeys({ press: 'Space' });
      await settle();
      expect([pressed('mute-clicks'), lastTarget(engine.bus.channel.clicks.gain)]).to.deep.equal([
        'true',
        0,
      ]);
      $('[name="reset"]').focus();
      await sendKeys({ press: 'Enter' });
      await settle();
      expect([engine.levels().formed, pressed('mute-clicks')]).to.deep.equal([
        STANDARD.formed,
        'false',
      ]);
    });
  }
});
