/**
 * Browser tests for <thermo-readout> (Req 14.6): refresh at ≥ 4 Hz, driven
 * by a fake timer and a fake Observables source.
 */
import { expect } from '@open-wc/testing';
import { OBS, OBS_LEN } from '#sim/wasmBridgeViews.js';
import './thermo-readout.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

/** Fake setInterval/clearInterval that only fires when `fire()` is called. */
function fakeTimer() {
  const t = {
    fn: null,
    ms: 0,
    cleared: false,
    setInterval: (fn, ms) => ((t.fn = fn), (t.ms = ms), 42),
    clearInterval: (id) => (t.cleared = id === 42),
    fire: () => t.fn(),
  };
  return t;
}

function obs(frame, T, P, etot, overflow = 0) {
  const a = new Float64Array(OBS_LEN);
  a[OBS.FRAME] = frame;
  a[OBS.T] = T;
  a[OBS.P] = P;
  a[OBS.ETOT] = etot;
  a[OBS.OVERFLOW] = overflow;
  return a;
}

const field = (el, name) => el.querySelector(`[data-field="${name}"]`).textContent;

describe('thermo-readout', () => {
  let el;
  let timer;
  let current;

  beforeEach(async () => {
    timer = fakeTimer();
    current = null;
    el = document.createElement('thermo-readout');
    el.source = () => current;
    el.timer = timer;
    document.body.appendChild(el);
    // hybrids runs connect callbacks deferred; wait for the interval to start.
    await nextFrame();
  });

  afterEach(() => el.remove());

  it('schedules a refresh period of at most 250 ms (≥ 4 Hz)', () => {
    expect(timer.fn).to.be.a('function');
    expect(timer.ms).to.be.at.most(250);
  });

  it('shows dashes before the kernel is ready', async () => {
    await nextFrame();
    expect(field(el, 'T')).to.contain('—');
    expect(field(el, 'P')).to.contain('—');
    expect(field(el, 'etot')).to.contain('—');
  });

  it('updates the DOM on each of 4 ticks in one simulated second', async () => {
    const ticks = Math.ceil(1000 / timer.ms);
    expect(ticks).to.be.at.least(4);
    for (let i = 1; i <= ticks; i++) {
      current = obs(i, 300 + i, 1.5 * i, -100 - i);
      timer.fire();
      await nextFrame();
      expect(field(el, 'T')).to.contain((300 + i).toFixed(1));
      expect(field(el, 'P')).to.contain((1.5 * i).toFixed(1));
      expect(field(el, 'etot')).to.contain((-100 - i).toFixed(1));
    }
  });

  it('shows the overflow warning when cells overflow', async () => {
    current = obs(1, 300, 1, -10, 3);
    timer.fire();
    await nextFrame();
    expect(field(el, 'overflow')).to.contain('3');
  });

  it('clears the interval on disconnect', () => {
    el.remove();
    expect(timer.cleared).to.equal(true);
  });
});
