/**
 * The Radiation_Analysis while it is open (subatomic-expansion task 13.17;
 * Req 44.6, 44.7, 42.1; design Component 26 "Panel", D27, OD26): from
 * connect to disconnect, which the page binding makes the panel's open and
 * close (`sandboxRadiationAnalysis.js` adds and removes the element).
 *
 * - It holds the store (`holdRadiationStore('panel')`), so the store
 *   subscribes to the Radiation_Deliveries only while a panel is open (or
 *   the chamber view is on), and releases it on close.
 * - It reads the layer from each Snapshot (`subatomicOn`) into `layerOn`.
 * - It redraws at most once per `REDRAW_MS`, on a delivery the store took,
 *   a control change, or a Snapshot on which the shown view's `tick` asks
 *   for one (task 13.18): the counts the placeholders show and the shown
 *   mode's view (radiationAnalysisModes.js). Nothing is scheduled while
 *   closed.
 * - It mounts the shared Decay_Speed_Control (task 13.5) in the header's
 *   `[data-ra-speed]` and destroys it on close. That control sends the one
 *   Command the panel can send, a `decayScale`; `bindDecaySpeed`, run at
 *   boot, keeps the one Auto_Clock loop.
 * @module components/organisms/radiation-analysis/radiationAnalysisSession
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { onSnapshot } from '#sim/snapshotTick.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { mountDecaySpeed } from '#sim/decaySpeedControl.js';
import { holdRadiationStore, onRadiationStore, radiationStore } from '#sim/radiationStore.js';
import { releaseRadiationStore } from '#sim/radiationStore.js';
import { REDRAW_MS, countsOf, modeOf, windowOf } from './radiationAnalysisModes.js';
import { releaseHiddenViews } from './radiationAnalysisViews.js';

/** The store's hold reason while a panel is open. */
export const PANEL_HOLD = 'panel';

/**
 * @typedef {HTMLElement & { mode: string, span: string, frozen: boolean, layerOn: boolean,
 *   counts: import('./radiationAnalysisModes.js').PanelCounts }} AnalysisHost
 * @typedef {{ last: number, timer: ReturnType<typeof setTimeout> | 0, redraws: number,
 *   views: Map<string, import('./radiationAnalysisModes.js').ModeView>,
 *   speed: import('#sim/decaySpeedControl.js').DecaySpeedMount | null,
 *   base: { epoch: number, births: number, kinds: number[] } | null,
 *   opened: { epoch: number, frame: number } }} Session
 */

/** @type {WeakMap<AnalysisHost, Session>} */
const sessions = new WeakMap();

/** The open session of `host`, or null while it is closed (tests). @param {AnalysisHost} host */
export const sessionOf = (host) => sessions.get(host) ?? null;

/** What a mode view is given now. @param {AnalysisHost} host @param {Session} s */
const contextOf = (host, s) => ({
  store: radiationStore(),
  frozen: host.frozen,
  span: host.span,
  frames: windowOf(host.span).frames,
  layerOn: host.layerOn,
  opened: s.opened,
});

/** Mount the Decay_Speed_Control once the header has rendered. @param {AnalysisHost} host */
export function ensureSpeed(host) {
  const s = sessions.get(host);
  const slot = host.querySelector('[data-ra-speed]');
  if (!s || s.speed || !(slot instanceof HTMLElement)) return;
  s.speed = mountDecaySpeed(slot);
}

/** Handle a tab change immediately, before the throttled redraw. @param {AnalysisHost} host */
export function modeChanged(host) {
  const s = sessions.get(host);
  if (s) releaseHiddenViews(host, s.views);
  scheduleRedraw(host);
}

/** Redraw now: the counts, then the shown mode's view while the layer is on. @param {AnalysisHost} host */
export function redraw(host) {
  const s = sessions.get(host);
  if (!s) return;
  releaseHiddenViews(host, s.views);
  [s.last, s.timer] = [performance.now(), 0];
  s.redraws++;
  const counts = countsOf(radiationStore(), s.base);
  if (JSON.stringify(counts) !== JSON.stringify(host.counts)) host.counts = counts;
  const mode = modeOf(host.mode);
  const el = host.querySelector(`[data-ra-mount="${mode.key}"]`);
  if (!host.layerOn || !mode.mount || !(el instanceof HTMLElement)) return;
  const ctx = contextOf(host, s);
  const view = s.views.get(mode.key) ?? mode.mount(el, ctx);
  s.views.set(mode.key, view);
  view.draw(ctx);
}

/** Redraw within `REDRAW_MS` of the last one; one redraw is pending at a time. @param {AnalysisHost} host */
export function scheduleRedraw(host) {
  const s = sessions.get(host);
  if (!s || s.timer) return;
  const wait = Math.max(0, REDRAW_MS - (performance.now() - s.last));
  s.timer = setTimeout(() => redraw(host), wait);
}

/**
 * Open: hold the store, follow the deliveries and the layer, take the
 * "since open" base. Returns the close.
 * @param {AnalysisHost} host
 */
export function openSession(host) {
  holdRadiationStore(PANEL_HOLD);
  const store = radiationStore();
  /** @type {Session} */
  const s = { last: -Infinity, timer: 0, redraws: 0, views: new Map(), speed: null,
    base: store && { epoch: store.epoch, births: store.total, kinds: [...store.kinds] },
    opened: { epoch: bridge.lastEpoch, frame: SimState.simFrame ?? 0 } }; // prettier-ignore
  sessions.set(host, s);
  const layer = () => {
    const on = subatomicOn();
    if (host.layerOn === on) return;
    host.layerOn = on;
    releaseHiddenViews(host, s.views);
    s.speed?.render();
  };
  layer();
  const offStore = onRadiationStore(() => scheduleRedraw(host));
  // On each Snapshot: the layer, and the shown view's `tick` (a window sliding with no delivery).
  const offSnap = onSnapshot((snap) => {
    layer();
    if (s.views.get(modeOf(host.mode).key)?.tick?.(snap)) scheduleRedraw(host);
  });
  ensureSpeed(host);
  return () => {
    offStore();
    offSnap();
    clearTimeout(s.timer);
    for (const v of s.views.values()) v.destroy();
    s.speed?.destroy();
    sessions.delete(host);
    releaseRadiationStore(PANEL_HOLD);
  };
}
