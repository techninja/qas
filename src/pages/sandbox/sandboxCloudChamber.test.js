/**
 * The Cloud_Chamber_View toggle (subatomic-expansion task 3.28; Req 34.9):
 * off by default; the toolbar's `chamber` action flips `SimState.view.cloudChamber`
 * (which `persistView` writes to `ui.view`) and mirrors it into every
 * `<app-toolbar>`'s `cloudChamber`; other actions do nothing; the view is in
 * effect only with the Subatomic_Layer on; the unbind stops it; while on it
 * holds the Radiation_Analysis store (task 13.17, OD26).
 * **Validates: Requirements 34.9, 44.7**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { chamberView } from '#sim/rendererTracks.js';
import { CHAMBER_ACTION, bindCloudChamber, cloudChamberOn } from './sandboxCloudChamber.js';
import { CHAMBER_HOLD, setCloudChamber, syncCloudChamber } from './sandboxCloudChamber.js';
import { radiationStoreStatus } from '#sim/radiationStore.js';
import { trackListenerCount } from '#sim/snapshotTick.js';

/** A document with `n` toolbars that hears bubbling `toolbar-action` events. */
function page(n = 2) {
  const doc = /** @type {any} */ (new EventTarget());
  const bars = Array.from({ length: n }, () => ({ cloudChamber: false, writes: 0 }));
  const tracked = bars.map((b) => {
    let v = b.cloudChamber;
    return Object.defineProperty(b, 'cloudChamber', {
      get: () => v,
      set: (x) => ((v = x), b.writes++),
    });
  });
  doc.querySelectorAll = (/** @type {string} */ s) => (s === 'app-toolbar' ? tracked : []);
  const act = (/** @type {string} */ action) =>
    doc.dispatchEvent(new CustomEvent('toolbar-action', { detail: { action } }));
  return { doc, bars, act };
}

beforeEach(() => {
  SimState.view = { mode: 'ortho', locality: 1 };
  SimState.subatomic = true;
});

test('off by default; the chamber action flips it and every toolbar shows it pressed', () => {
  const { doc, bars, act } = page();
  const unbind = bindCloudChamber(doc);
  assert.deepEqual([cloudChamberOn(), chamberView(), bars.map((b) => b.cloudChamber)], [false, false, [false, false]]); // prettier-ignore
  act(CHAMBER_ACTION);
  assert.deepEqual([SimState.view.cloudChamber, chamberView()], [true, true]);
  assert.deepEqual(
    bars.map((b) => b.cloudChamber),
    [true, true],
  );
  act('pause');
  assert.equal(cloudChamberOn(), true, 'another action leaves it');
  act(CHAMBER_ACTION);
  assert.deepEqual([cloudChamberOn(), bars.map((b) => b.cloudChamber)], [false, [false, false]]);
  unbind();
  act(CHAMBER_ACTION);
  assert.equal(cloudChamberOn(), false, 'unbound');
});

test('a restored "on" shows at bind; with the layer off it stays stored but is not in effect', () => {
  SimState.view = { mode: 'ortho', locality: 1, cloudChamber: true };
  const { doc, bars } = page(1);
  bindCloudChamber(doc)();
  assert.equal(bars[0].cloudChamber, true);
  SimState.subatomic = false;
  assert.deepEqual([cloudChamberOn(), chamberView()], [true, false]);
  const writes = bars[0].writes;
  assert.equal(syncCloudChamber(doc), true);
  assert.equal(bars[0].writes, writes, 'an unchanged value is not written');
  assert.equal(setCloudChamber(false, doc), false);
  assert.equal(SimState.view.cloudChamber, false);
});

test('the toggle holds the Radiation_Analysis store while on, and releases it when off (task 13.17)', () => {
  const { doc } = page(1);
  const before = trackListenerCount();
  assert.equal(radiationStoreStatus().subscribed, false);
  setCloudChamber(true, doc);
  assert.deepEqual([radiationStoreStatus().reasons, trackListenerCount()], [[CHAMBER_HOLD], before + 1]); // prettier-ignore
  setCloudChamber(true, doc);
  assert.equal(trackListenerCount(), before + 1, 'held once');
  setCloudChamber(false, doc);
  assert.deepEqual([radiationStoreStatus().subscribed, trackListenerCount()], [false, before]);
});
