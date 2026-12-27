/**
 * Browser tests for <sim-hud> (task 24.7): the active KernelConfig_Preset
 * label and the separate sim/render rates, from an injected status source.
 */
import { expect } from '@open-wc/testing';
import './sim-hud.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

describe('sim-hud', () => {
  let el;
  let status;
  let tick;

  async function mount() {
    el = document.createElement('sim-hud');
    el.source = () => status;
    el.timer = { setInterval: (fn) => ((tick = fn), 1), clearInterval: () => {} };
    document.body.appendChild(el);
    await nextFrame();
  }

  afterEach(() => el?.remove());

  it('shows the active preset and both rates', async () => {
    status = { config: 'water-fix', stepsPerSec: 812.6, renderFps: 59.9, frame: 1200 };
    await mount();
    expect(el.querySelector('[data-field="preset"]').textContent).to.contain('water-fix');
    expect(el.querySelector('[data-field="sim"]').textContent).to.contain('813 steps/s');
    expect(el.querySelector('[data-field="render"]').textContent).to.contain('60 fps');
    expect(el.querySelector('[data-field="frame"]').textContent).to.contain('1200');
  });

  it('follows a preset change on the next refresh', async () => {
    status = { config: 'baseline', stepsPerSec: 60, renderFps: 60, frame: 1 };
    await mount();
    status = { config: 'legacy-40a8639', stepsPerSec: 0, renderFps: 60, frame: 2, paused: true };
    tick();
    await nextFrame();
    expect(el.querySelector('[data-field="preset"]').textContent).to.contain('legacy-40a8639');
    expect(el.querySelector('[data-field="sim"]').textContent).to.contain('paused');
  });
});
