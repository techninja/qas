/**
 * The Radiation_Analysis modes, Analysis_Windows and texts (subatomic-expansion
 * task 13.17; Req 44.2, 44.8, 45.2; design Component 26 "Panel"). Pure but
 * for the modes' `mount`s.
 *
 * Each mode is a tab and a tab panel holding a mount point,
 * `[data-ra-mount="<key>"]`. A mode with a `mount` gets it the first time
 * its tab shows while the layer is on: `mount(el, ctx)` returns a view,
 * `draw(ctx)` runs on each redraw (at most `REDRAW_MS` apart, on a delivery
 * or a control change, only while the panel is open and the mode shown)
 * and `destroy()` on close. A view's optional `tick()` runs on each
 * Snapshot while its mode shows; true asks for a redraw (task 13.18: a
 * window that slides with no delivery). Until the mount the panel shows the
 * mode's placeholder. Energy holds the Energy_Histogram (task 13.18),
 * Detector the Detector_Plot (13.20), Tracks track inspection (13.22), and
 * Population the Nuclide_Population (15.16). Population is released as
 * soon as it hides, so its sample ring exists only while shown. Spectrum,
 * disabled until then, comes in Phase C (5.10).
 * @module components/organisms/radiation-analysis/radiationAnalysisModes
 */
import { mountEnergy } from './radiationAnalysisEnergy.js';
import { mountDetector } from './radiationAnalysisDetector.js';
import { mountTracks } from './radiationAnalysisTracks.js';
import { mountPopulation } from './radiationAnalysisPopulation.js';
import { mountSpectrum } from './radiationAnalysisSpectrum.js';

/** The shortest gap between two redraws, ms: at most 10 a second. */
export const REDRAW_MS = 100;

/**
 * What a mode view is given: the store (null before the first delivery),
 * Freeze, the window, the layer, and where the panel opened (`opened.frame`
 * and `opened.epoch`, the start of the "since open" window).
 * @typedef {{ store: import('#sim/radiationStore.js').RadiationStore | null, frozen: boolean,
 *   span: string, frames: number, layerOn: boolean,
 *   opened: { epoch: number, frame: number } }} ModeContext
 * @typedef {{ draw: (ctx: ModeContext) => void, destroy: () => void,
 *   tick?: (snap?: import('#sim/simProtocolDecode.js').Snapshot) => boolean }
 *   & Record<string, any>} ModeView
 * @typedef {{ births: number, kinds: number[], tracks: number, events: number }} PanelCounts
 * @typedef {{ key: string, label: string, disabledWhy?: string, releaseWhenHidden?: boolean,
 *   placeholder: (c: PanelCounts) => string,
 *   mount?: (el: HTMLElement, ctx: ModeContext) => ModeView }} AnalysisMode
 */

/** Short names of the kind codes (`PARTICLE_KINDS`). */
export const KIND_SHORT = Object.freeze(['γ', 'e⁻', 'e⁺', 'α', 'n', 'p']);

/** "12 (α 4, γ 8)": a count and its kinds, the empty ones left out. @param {PanelCounts} c */
export function birthText(c) {
  const parts = c.kinds.flatMap((n, k) => (n > 0 ? [`${KIND_SHORT[k]} ${n}`] : []));
  return `${c.births}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

/** @type {readonly AnalysisMode[]} */
export const MODES = Object.freeze([
  {
    key: 'energy',
    label: 'Energy',
    placeholder: (c) => `Particle births since the panel opened: ${birthText(c)}.`,
    mount: mountEnergy,
  },
  {
    key: 'detector',
    label: 'Detector',
    placeholder: () =>
      'The detector plot shows a placed Geiger counter’s count rate against the expected decay curve.',
    mount: mountDetector,
  },
  {
    key: 'tracks',
    label: 'Tracks',
    placeholder: (c) =>
      `Tap a track to read what made it. Tracks indexed: ${c.tracks}; recent births, decays and captures: ${c.events}.`,
    mount: mountTracks,
  },
  {
    key: 'population',
    label: 'Population',
    releaseWhenHidden: true,
    placeholder: () => 'The nuclide population is sampled only while this tab is shown.',
    mount: mountPopulation,
  },
  {
    key: 'spectrum',
    label: 'Spectrum',
    placeholder: () =>
      'Photon intensity against wavelength for the whole scene or a Spectrometer region.',
    mount: mountSpectrum,
  },
]);

/** The mode `key`, or Energy. @param {string} key */
export const modeOf = (key) => MODES.find((m) => m.key === key) ?? MODES[0];

/** True for a mode that can be chosen now. @param {string} key */
export const selectable = (key) => MODES.some((m) => m.key === key && !m.disabledWhy);

/** The Analysis_Windows (Req 45.2): frames of simulated time at 1×, or since the panel opened. */
export const WINDOWS = Object.freeze([
  { key: '10s', label: '10 s', name: 'Window: the last 10 s', frames: 600 },
  { key: '60s', label: '60 s', name: 'Window: the last 60 s', frames: 3600 },
  { key: 'open', label: 'Since open', name: 'Window: since the panel opened', frames: Infinity },
]);

/** The window `key`, or the 10 s one. @param {string} key */
export const windowOf = (key) => WINDOWS.find((w) => w.key === key) ?? WINDOWS[0];

/** What the panel says while the scene has the Subatomic_Layer off (Req 44.8). */
export const LAYER_OFF_TEXT =
  'This scene has the subatomic layer off, so there is no radiation to analyse. Turn it on in the Developer drawer (Subatomic layer).';

/**
 * The summary line of the panel's `bar` state.
 * @param {{ mode: string, span: string, frozen: boolean, layerOn: boolean }} v
 */
export function summaryText(v) {
  if (!v.layerOn) return 'Subatomic layer off';
  const frozen = v.frozen ? ' · frozen' : '';
  return `${modeOf(v.mode).label} · ${windowOf(v.span).label}${frozen}`;
}

/**
 * The panel's counts from `store` against the `base` taken when it opened
 * (zero once the store holds a later epoch, or with no base).
 * @param {import('#sim/radiationStore.js').RadiationStore | null} store
 * @param {{ epoch: number, births: number, kinds: number[] } | null} base
 * @returns {PanelCounts}
 */
export function countsOf(store, base) {
  if (!store) return { births: 0, kinds: Array(KIND_SHORT.length).fill(0), tracks: 0, events: 0 };
  const b = base && base.epoch === store.epoch ? base : null;
  return {
    births: store.total - (b?.births ?? 0),
    kinds: store.kinds.map((n, k) => n - (b?.kinds[k] ?? 0)),
    tracks: store.index.map.size,
    events: store.events.length,
  };
}
