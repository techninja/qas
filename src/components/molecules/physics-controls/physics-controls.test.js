/**
 * Browser tests for <physics-controls> (Req 14.1, 14.2, 14.5, 15.5).
 * A fake controls object records every call so the tests check what the
 * component sends to the kernel without loading Wasm.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import './physics-controls.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

/** Fake of `wasmControls()` that records calls in order. */
function fakeControls() {
  const calls = [];
  let align = false;
  return {
    calls,
    setBath: (k) => (calls.push(['setBath', k]), k),
    setGamma: (g) => (calls.push(['setGamma', g]), g),
    setVolumeScale: (f) => (calls.push(['setVolumeScale', f]), f),
    setAlign: (on) => (calls.push(['setAlign', on]), (align = on)),
    getAlign: () => align,
    stepOnce: () => (calls.push(['stepOnce']), SimState.paused),
    // Task 24.7: preset selector, sim speed, rates readout.
    config: 'baseline',
    listConfigs: () => ['baseline', 'legacy-40a8639', 'water-fix'],
    getConfig() {
      return this.config;
    },
    setConfig(name) {
      calls.push(['setConfig', name]);
      if (!this.listConfigs().includes(name)) throw new Error(`unknown kernel config "${name}"`);
      this.config = name;
      return { config: name, align: name === 'legacy-40a8639' };
    },
    setSpeed: (m) => (calls.push(['setSpeed', m]), m),
    rates: () => ({ stepsPerSec: 1234.4, renderFps: 59.6 }),
  };
}

const KEYS = ['bathTemp', 'targetBathTemp', 'gamma', 'paused'];

describe('physics-controls', () => {
  let saved;
  let el;
  let ctl;

  /** Create the element with the fake controls set before it connects. */
  async function mount({ paused = false } = {}) {
    SimState.paused = paused;
    ctl = fakeControls();
    el = document.createElement('physics-controls');
    el.controls = ctl;
    document.body.appendChild(el);
    await nextFrame();
    await nextFrame();
  }

  beforeEach(() => {
    saved = Object.fromEntries(KEYS.map((k) => [k, SimState[k]]));
    SimState.bathTemp = 300;
    SimState.targetBathTemp = 300;
    SimState.gamma = 0.1;
  });

  afterEach(() => {
    el?.remove();
    el = null;
    Object.assign(SimState, saved);
  });

  it('sends bath temperature synchronously, before the next frame (Req 14.1)', async () => {
    await mount();
    let framed = false;
    requestAnimationFrame(() => (framed = true));
    const input = el.querySelector('input[name="bath"]');
    input.value = '1200';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(framed).to.equal(false);
    expect(ctl.calls).to.deep.include(['setBath', 1200]);
    expect(SimState.bathTemp).to.equal(1200);
  });

  it('sends γ synchronously and labels it in fs⁻¹ (Req 14.2)', async () => {
    await mount();
    let framed = false;
    requestAnimationFrame(() => (framed = true));
    const input = el.querySelector('input[name="gamma"]');
    input.value = '0.5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(framed).to.equal(false);
    expect(ctl.calls).to.deep.include(['setGamma', 0.5]);
    await nextFrame();
    const label = input.closest('.pc-row').querySelector('.pc-value');
    expect(label.textContent).to.contain('fs⁻¹');
    expect(label.textContent).to.contain('0.50');
  });

  it('disables Step while running (Req 14.5)', async () => {
    await mount({ paused: false });
    const btn = el.querySelector('.pc-step button');
    expect(btn.disabled).to.equal(true);
    btn.click();
    expect(ctl.calls.filter(([n]) => n === 'stepOnce')).to.have.length(0);
  });

  it('Step advances exactly one frame while paused (Req 14.5)', async () => {
    await mount({ paused: true });
    const btn = el.querySelector('.pc-step button');
    expect(btn.disabled).to.equal(false);
    btn.click();
    expect(ctl.calls.filter(([n]) => n === 'stepOnce')).to.have.length(1);
    expect(el.error).to.equal('');
  });

  it('align toggle calls setAlign with the checkbox state (Req 15.5)', async () => {
    await mount();
    const box = el.querySelector('input[name="align"]');
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ctl.calls).to.deep.include(['setAlign', true]);
    expect(el.align).to.equal(true);
    box.checked = false;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ctl.calls).to.deep.include(['setAlign', false]);
    expect(el.align).to.equal(false);
  });

  it('shows a setter error inline and snaps the slider back', async () => {
    await mount();
    ctl.setBath = () => {
      throw new Error('bath out of range');
    };
    const input = el.querySelector('input[name="bath"]');
    input.value = '4000';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(input.value).to.equal('300');
    await nextFrame();
    expect(el.querySelector('.pc-error').textContent).to.contain('bath out of range');
  });

  it('preset selector lists the kernel presets and sends the choice (task 24.7)', async () => {
    await mount();
    const sel = el.querySelector('select[name="config"]');
    const names = [...sel.options].map((o) => o.value);
    // Grouped: baseline unlabelled, then experimental, then diagnostic presets.
    expect(names).to.deep.equal(['baseline', 'water-fix', 'legacy-40a8639']);
    const groups = [...sel.querySelectorAll('optgroup')].map((g) => [
      g.label,
      [...g.querySelectorAll('option')].map((o) => o.value),
    ]);
    expect(groups).to.deep.equal([
      ['Experimental', ['water-fix']],
      ['Diagnostic', ['legacy-40a8639']],
    ]);
    expect(sel.querySelector('option[value="baseline"]').parentElement).to.equal(sel);
    expect(sel.value).to.equal('baseline');
    sel.value = 'legacy-40a8639';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ctl.calls).to.deep.include(['setConfig', 'legacy-40a8639']);
    expect(el.config).to.equal('legacy-40a8639');
    expect(el.align).to.equal(true);
  });

  it('sim speed control sends the multiplier, max as Infinity (task 24.7)', async () => {
    await mount();
    const sel = el.querySelector('select[name="speed"]');
    const labels = [...sel.options].map((o) => o.textContent.trim());
    expect(labels).to.include('1×');
    expect(labels.at(-1)).to.equal('max');
    sel.value = String(labels.indexOf('4×'));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ctl.calls).to.deep.include(['setSpeed', 4]);
    sel.value = String(labels.length - 1);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ctl.calls).to.deep.include(['setSpeed', Infinity]);
    expect(el.speed).to.equal(Infinity);
  });

  it('shows sim steps/s and render fps separately (task 24.7)', async () => {
    await mount();
    const rates = el.querySelector('.pc-rates');
    expect(rates.textContent).to.contain('sim 1234 steps/s');
    expect(rates.textContent).to.contain('render 60 fps');
  });
});
