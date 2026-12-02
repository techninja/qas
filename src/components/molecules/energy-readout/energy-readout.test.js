/**
 * Browser tests for <energy-readout> (canvas-first-ui Req 10.2, 10.4): the
 * External_Work of each Snapshot, read through the page's Snapshot mirror
 * (`wasmExtWork`) on the snapshot tick, shown live in kJ/mol under a
 * plain-language label.
 */
import { expect } from '@open-wc/testing';
import { OBS, OBS_LEN } from '#sim/wasmBridgeViews.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifySnapshot, snapshotListenerCount } from '#sim/snapshotTick.js';
import './energy-readout.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

/** Fake setInterval/clearInterval that only fires when `fire()` is called. */
function fakeTimer() {
  const t = {
    fn: null,
    ms: 0,
    cleared: false,
    setInterval: (fn, ms) => ((t.fn = fn), (t.ms = ms), 7),
    clearInterval: (id) => (t.cleared = id === 7),
    fire: () => t.fn(),
  };
  return t;
}

/**
 * Copy one Snapshot's Observables into the bridge, as the snapshot mirror
 * does (`mirrorScalars` in wasmBridgeMirror.js).
 * @param {number} frame
 * @param {number} extWork - External_Work, kJ/mol
 */
function mirrorSnapshot(frame, extWork) {
  const obs = new Float64Array(OBS_LEN);
  obs[OBS.FRAME] = frame;
  obs[OBS.EXT_WORK] = extWork;
  bridge.ready = true;
  if (!bridge.obs) bridge.obs = new Float64Array(OBS_LEN);
  bridge.obs.set(obs);
}

const shown = (el) =>
  el.querySelector('[data-field="ext-work"]').textContent.replace(/\s+/g, ' ').trim();

describe('energy-readout', () => {
  let el;
  let timer;
  let saved;

  beforeEach(async () => {
    saved = { ready: bridge.ready, obs: bridge.obs };
    bridge.ready = false;
    bridge.obs = null;
    timer = fakeTimer();
    el = document.createElement('energy-readout');
    el.timer = timer;
    document.body.append(el);
    await nextFrame();
  });

  afterEach(() => {
    el.remove();
    Object.assign(bridge, saved);
  });

  it('labels the value in plain language and subscribes a refresh', () => {
    expect(el.querySelector('.er-label').textContent).to.equal("Energy you've added");
    expect(el.querySelector('[data-fp-detail]').textContent).to.contain('since the scene loaded');
    expect(timer.fn).to.be.a('function');
  });

  it('by default refreshes on each Snapshot the page mirrors, with no timer of its own', async () => {
    const before = snapshotListenerCount();
    const d = document.createElement('energy-readout');
    document.body.append(d);
    await nextFrame();
    expect(snapshotListenerCount(), 'subscribed to the snapshot tick').to.equal(before + 1);
    mirrorSnapshot(9, 42.5);
    await nextFrame();
    expect(shown(d), 'no refresh between Snapshots').to.equal('— kJ/mol');
    notifySnapshot();
    await nextFrame();
    expect(shown(d)).to.equal('42.5 kJ/mol');
    d.remove();
    expect(snapshotListenerCount(), 'unsubscribed on disconnect').to.equal(before);
  });

  it('shows a dash before the first Snapshot', () => {
    expect(shown(el)).to.equal('— kJ/mol');
  });

  it('updates from each Snapshot and returns to zero when a scene load resets it', async () => {
    const steps = [
      [1, 0, '0.00'],
      [2, 3.14159, '3.14'],
      [3, 512.34, '512.3'],
      [4, 1834.6, '1,835'],
      [1, 0, '0.00'],
    ];
    for (const [frame, work, want] of steps) {
      mirrorSnapshot(frame, work);
      timer.fire();
      await nextFrame();
      expect(shown(el), `frame ${frame}`).to.equal(`${want} kJ/mol`);
    }
  });

  it('clears its interval on disconnect', () => {
    el.remove();
    expect(timer.cleared).to.equal(true);
  });
});
