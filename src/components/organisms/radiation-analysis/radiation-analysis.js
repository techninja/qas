/**
 * Radiation_Analysis organism (subatomic-expansion task 13.17; Req 44.1,
 * 44.2, 44.6–44.8, 42.1; design Component 26 "Panel", D27, OD26): the
 * content of the Floating_Panel the Radiation group's `analysis` toggle
 * opens (`#pages/sandbox/sandboxRadiationAnalysis.js` makes the panel and
 * this element on open and removes both on close).
 *
 *   <floating-panel panel-id="radiation-analysis" label="Radiation analysis" …>
 *     <radiation-analysis></radiation-analysis>
 *   </floating-panel>
 *
 * - Modes: Energy, Detector, Tracks and Population tabs, and Spectrum,
 *   disabled with its reason until Phase C. Each mode's tab panel has a
 *   mount point (`[data-ra-mount]`) and a placeholder until its task fills it
 *   (radiationAnalysisModes.js). Arrow keys, Home and End move between the
 *   tabs and choose an enabled one; a tap on the disabled tab shows why.
 * - Header: the Decay_Speed_Control (task 13.5, the same shared state as
 *   the Inspector's), Freeze (`frozen`) and the Analysis_Window (`span`:
 *   10 s, 60 s or since the panel opened), which the modes read.
 * - While open (connected) it holds the store and redraws at most 10 times
 *   a second; closed, nothing of it runs (radiationAnalysisSession.js).
 * - With the Subatomic_Layer off it shows no data and says so (Req 44.8).
 * - It reads deliveries and Snapshots only and sends no Command; the
 *   Decay_Speed_Control sends its `decayScale` (Req 44.6, D27).
 * Light DOM, styled by radiation-analysis.css.
 * @module components/organisms/radiation-analysis
 */
import { define } from 'hybrids';
import { analysisTemplate } from './radiationAnalysisTemplate.js';
import { MODES, countsOf, modeOf, selectable } from './radiationAnalysisModes.js';
import {
  ensureSpeed,
  modeChanged,
  openSession,
  scheduleRedraw,
} from './radiationAnalysisSession.js';

/** @typedef {import('./radiationAnalysisSession.js').AnalysisHost & { why: string }} Host */

/** Choose the mode `key` when it is selectable, else show why not. @param {Host} host @param {string} key */
function choose(host, key) {
  if (selectable(key)) [host.mode, host.why] = [key, ''];
  else host.why = modeOf(key).disabledWhy ?? '';
}

/** The arrow-key step of each key over the tabs, or the index for Home and End. */
const STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** @type {import('./radiationAnalysisTemplate.js').Handlers} */
const handlers = {
  tab: (host, e) => choose(host, e.currentTarget.dataset.raTab),
  tabKey: (host, e) => {
    const tabs = /** @type {HTMLElement[]} */ ([...e.currentTarget.querySelectorAll('[role=tab]')]);
    const i = tabs.indexOf(e.target);
    const n = tabs.length;
    const step = /** @type {Record<string, number>} */ (STEP)[e.key];
    const to = step ? (i + step + n) % n : { Home: 0, End: n - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    tabs[to].focus();
    choose(host, tabs[to].dataset.raTab ?? '');
  },
  freeze: (host) => void (host.frozen = !host.frozen),
  span: (host, e) => void (host.span = e.currentTarget.dataset.raWindow),
};

/** Redraw after a control change. @param {any} host */
const changed = (host) => scheduleRedraw(host);

export default define({
  tag: 'radiation-analysis',
  /** The shown mode: a `MODES` key. */
  mode: { value: MODES[0].key, observe: modeChanged },
  /** Freeze: the modes keep their counts while set (Req 45.3). */
  frozen: { value: false, observe: changed },
  /** The Analysis_Window: `10s`, `60s` or `open` (Req 45.2). */
  span: { value: '10s', observe: changed },
  /** The scene has the Subatomic_Layer on (the newest Snapshot's). */
  layerOn: { value: false, observe: changed },
  /** The counts the placeholders show (radiationAnalysisModes.js `countsOf`). */
  counts: { value: (_host, v) => v ?? countsOf(null, null) },
  /** Why the tapped tab cannot be chosen, '' otherwise. */
  why: '',
  /** The open session: connected is open, disconnected closed. */
  session: { value: undefined, connect: (host) => openSession(/** @type {any} */ (host)) },
  render: {
    value: (host) => analysisTemplate(host, handlers),
    shadow: false,
    observe: (host) => ensureSpeed(/** @type {any} */ (host)),
  },
});
