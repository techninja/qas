/**
 * Browser tests for <thermo-plot> (Req 14.7): samples from a fake source
 * fill the plot buffers and draw onto the canvas.
 */
import { expect } from '@open-wc/testing';
import { OBS, OBS_LEN } from '#sim/wasmBridgeViews.js';
import { tick } from './thermo-plot.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

/** Fake frame scheduler that only runs callbacks when `run()` is called. */
function fakeScheduler() {
  const s = {
    queue: new Map(),
    next: 1,
    request: (cb) => (s.queue.set(s.next, cb), s.next++),
    cancel: (id) => s.queue.delete(id),
    run: () => {
      const cbs = [...s.queue.values()];
      s.queue.clear();
      cbs.forEach((cb) => cb());
    },
  };
  return s;
}

function obs(frame, T, etot) {
  const a = new Float64Array(OBS_LEN);
  a[OBS.FRAME] = frame;
  a[OBS.T] = T;
  a[OBS.ETOT] = etot;
  return a;
}

/** True when any pixel of the canvas has non-zero alpha. */
function painted(canvas) {
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
  return false;
}

describe('thermo-plot', () => {
  let el;
  let sched;
  let current;

  beforeEach(async () => {
    sched = fakeScheduler();
    current = null;
    el = document.createElement('thermo-plot');
    el.style.cssText = 'display:block;width:300px;height:120px';
    el.source = () => current;
    el.scheduler = sched;
    el.capacity = 50;
    document.body.appendChild(el);
    await nextFrame();
  });

  afterEach(() => el.remove());

  it('fills the plot buffers through tick and draws a non-empty canvas', () => {
    for (let f = 1; f <= 20; f++) {
      current = obs(f, 300 + 10 * Math.sin(f), -50 + f);
      tick(el);
    }
    expect(el.plot.t.length).to.equal(20);
    expect(el.plot.e.length).to.equal(20);
    const canvas = el.querySelector('canvas');
    expect(canvas.width).to.be.greaterThan(0);
    expect(painted(canvas)).to.equal(true);
    expect(el.plot.dirty).to.equal(false);
  });

  it('samples once per new frame via the injected scheduler', () => {
    current = obs(1, 300, -10);
    sched.run();
    sched.run(); // same frame (paused): no new sample
    current = obs(2, 310, -11);
    sched.run();
    expect(el.plot.t.length).to.equal(2);
    expect(sched.queue.size).to.equal(1);
  });

  it('keeps at most `capacity` samples', () => {
    for (let f = 1; f <= 80; f++) {
      current = obs(f, 300 + f, -f);
      tick(el);
    }
    expect(el.plot.t.length).to.equal(50);
  });

  it('cancels the scheduled frame on disconnect', () => {
    expect(sched.queue.size).to.equal(1);
    el.remove();
    expect(sched.queue.size).to.equal(0);
  });
});
