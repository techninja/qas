/**
 * Browser tests for <focal-depth-gauge> (canvas-first-ui task 14.2, Req
 * 9.3, 20.4): absent in the 2D view and shown in 3D; a press and drag on the
 * track, a scroll over it, and its keys move the focal depth; + and − set
 * the slab thickness; 44 px targets; no fade-in under reduced motion; and
 * no Command is sent. Loads the component CSS, since size and motion are styling.
 */
import { expect } from '@open-wc/testing';
import { emulateMedia, sendKeys, sendMouse } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { KEY_STEP, THICKNESS_STEP } from '#sim/focalDepth.js';
import './focal-depth-gauge.js';

const D = 2000;
const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
describe('focal-depth-gauge', () => {
  let box, el, tick;
  const $ = (s) => el.querySelector(s);
  const settle = async () => (tick(), await frame(), await frame());
  before(async () => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
    link.href = '/src/components/molecules/focal-depth-gauge/focal-depth-gauge.css';
    await new Promise(
      (ok, fail) => (
        Object.assign(link, { onload: ok, onerror: fail }),
        document.head.append(link)
      ),
    );
  });
  beforeEach(async () => {
    SimState.domainDepth = D;
    SimState.view = { mode: 'persp', locality: 1, slabDepth: 0, slabThickness: 400 };
    box = Object.assign(document.createElement('div'), { id: 'gaugeBox' });
    box.style.cssText = 'position: relative; width: 900px; height: 640px';
    el = document.createElement('focal-depth-gauge');
    el.frame = { request: (fn) => ((tick = fn), 1), cancel: () => {} };
    box.append(el);
    document.body.append(box);
    await frame(); // hybrids connects on the next frame, then the poll can be driven
    await settle();
  });
  afterEach(async () => {
    box.remove();
    await emulateMedia({ reducedMotion: 'no-preference' });
  });

  it('is absent in the 2D view and shows the slab with the focal-depth icon in 3D', async () => {
    SimState.view.mode = 'ortho';
    await settle();
    expect($('.fdg'), '2D: no gauge').to.equal(null);
    SimState.view.mode = 'persp';
    await settle();
    const track = $('[data-fdg-track]');
    expect($('app-icon').getAttribute('name')).to.equal('focal-depth');
    expect(
      ['aria-valuemin', 'aria-valuemax', 'aria-valuenow'].map((a) => track.getAttribute(a)),
    ).to.deep.equal(['-1000', '1000', '0']);
    const band = $('.fdg-band').style;
    // The 400 pm slab about the midplane of a 2000 pm box: 40 % to 60 % down the track.
    expect([band.top, band.height].map(parseFloat)).to.deep.equal([40, 20]);
  });

  it('press, drag, scroll and keys on the track move the focal depth and send no Command', async () => {
    const posted = [];
    bridge.client = createSimClient(
      { post: (m) => posted.push(m), on: () => {} },
      { shared: false },
    );
    try {
      const r = $('[data-fdg-track]').getBoundingClientRect();
      const at = (u) => [Math.round(r.left + r.width / 2), Math.round(r.top + u * r.height)];
      const near = (z, msg) =>
        expect(Math.abs(SimState.view.slabDepth - z), msg).to.be.below(D / r.height + 1);
      await sendMouse({ type: 'move', position: at(0.1) });
      await sendMouse({ type: 'down' });
      near(0.4 * D, 'pressed near the top: the front');
      await sendMouse({ type: 'move', position: at(0.75) });
      near(-0.25 * D, 'dragged down: deeper');
      await sendMouse({ type: 'move', position: at(1.6) });
      expect(SimState.view.slabDepth, 'held past the end').to.equal(-D / 2);
      await sendMouse({ type: 'up' });
      await settle();
      expect(parseFloat($('.fdg-focus').style.top), 'the focal line at the bottom').to.equal(100);

      const wheel = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
      $('[data-fdg-track]').dispatchEvent(wheel);
      expect([wheel.defaultPrevented, SimState.view.slabDepth]).to.deep.equal([true, -D / 2 + 100]);
      $('[data-fdg-track]').focus();
      await sendKeys({ press: 'Home' });
      expect(SimState.view.slabDepth).to.equal(D / 2);
      await sendKeys({ press: 'ArrowDown' });
      expect(SimState.view.slabDepth).to.equal(D / 2 - KEY_STEP * D);
      await sendKeys({ press: 'End' });
      expect(SimState.view.slabDepth).to.equal(-D / 2);
    } finally {
      bridge.client = null;
    }
    expect(posted).to.deep.equal([]);
  });

  it('+ and − make the slab thicker and thinner', async () => {
    $('[data-fdg-thicker]').click();
    expect(SimState.view.slabThickness).to.equal(400 * THICKNESS_STEP);
    await settle();
    $('[data-fdg-thinner]').click();
    $('[data-fdg-thinner]').click();
    expect(SimState.view.slabThickness).to.equal(400 / THICKNESS_STEP);
    await settle();
    expect($('.fdg-readout').textContent.trim()).to.equal('320 pm');
  });

  it('gives every control a 44 px target and drops the fade-in under reduced motion', async () => {
    for (const s of ['[data-fdg-thicker]', '[data-fdg-track]', '[data-fdg-thinner]']) {
      const { width, height } = $(s).getBoundingClientRect();
      expect(Math.min(width, height), s).to.be.at.least(44);
    }
    expect(getComputedStyle($('.fdg')).animationName).to.equal('fdg-in');
    await emulateMedia({ reducedMotion: 'reduce' });
    expect(getComputedStyle($('.fdg')).animationName).to.equal('none');
  });
});
