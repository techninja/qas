/**
 * Thermo-plot molecule — canvas plot of the last 300 frames of temperature
 * and total energy (Req 14.7). Samples the Wasm observables once per new
 * kernel frame into two ring buffers and redraws on the frame scheduler.
 *
 * `source` and `scheduler` are injectable for tests:
 * - `source`: `() => ArrayLike<number> | null` (default `wasmObs`)
 * - `scheduler`: `{ request(cb): id, cancel(id) }` (default requestAnimationFrame)
 * @module components/molecules/thermo-plot
 */
import { html, define } from 'hybrids';
import { wasmObs } from '#sim/wasmBridge.js';
import { createPlotState, sampleObs, drawPlot } from './thermoPlotDraw.js';

/**
 * @typedef {object} FrameScheduler
 * @property {(cb: () => void) => number} request
 * @property {(id: number) => void} cancel
 */

/**
 * @typedef {Object} ThermoPlotHost
 * @property {() => (ArrayLike<number> | null)} source Observables provider.
 * @property {FrameScheduler} scheduler Frame scheduler.
 * @property {number} capacity Frames retained per series (default 300).
 * @property {import('./thermoPlotDraw.js').PlotState} plot Plot buffers (read-only).
 * @property {undefined} loop Lifecycle hook driving the frame loop.
 */

/** @type {FrameScheduler} */
const RAF_SCHEDULER = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
};

/** @type {WeakMap<HTMLElement, import('./thermoPlotDraw.js').PlotState>} */
const states = new WeakMap();

/** @param {ThermoPlotHost & HTMLElement} host */
function stateOf(host) {
  let s = states.get(host);
  const cap = Math.max(1, Math.floor(host.capacity) || 300);
  if (!s || s.t.capacity !== cap) {
    s = createPlotState(cap);
    states.set(host, s);
  }
  return s;
}

/** @param {HTMLElement} host */
function readColors(host) {
  const cs = getComputedStyle(host);
  const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  return {
    t: v('--color-danger', '#d33'),
    e: v('--color-info', '#36c'),
    text: v('--color-text-muted', '#888'),
    grid: v('--color-border', '#ccc'),
  };
}

/**
 * One scheduler tick: sample a new frame, then redraw if needed and visible.
 * @param {ThermoPlotHost & HTMLElement} host
 */
export function tick(host) {
  const s = stateOf(host);
  sampleObs(s, host.source());
  if (typeof document !== 'undefined' && document.hidden) return;
  const canvas = host.querySelector('canvas');
  if (!canvas) return;
  const dpr = globalThis.devicePixelRatio || 1;
  // Resize or DPR change (zoom, monitor move) needs a redraw even while paused.
  if (
    canvas.width !== Math.round(canvas.clientWidth * dpr) ||
    canvas.height !== Math.round(canvas.clientHeight * dpr)
  ) {
    s.dirty = true;
  }
  if (!s.dirty) return;
  drawPlot(canvas, s, readColors(host), dpr);
}

/** @type {import('hybrids').Component<ThermoPlotHost>} */
export default define({
  tag: 'thermo-plot',
  capacity: 300,
  source: (host, v) => v ?? wasmObs,
  scheduler: (host, v) => v ?? RAF_SCHEDULER,
  plot: { value: (host) => stateOf(host) },
  loop: {
    value: undefined,
    connect(host) {
      let id = 0;
      let live = true;
      let sched = host.scheduler;
      const frame = () => {
        if (!live) return;
        tick(host);
        sched = host.scheduler;
        id = sched.request(frame);
      };
      const onVisible = () => {
        if (!document.hidden) stateOf(host).dirty = true;
      };
      document.addEventListener('visibilitychange', onVisible);
      id = sched.request(frame);
      return () => {
        live = false;
        sched.cancel(id);
        document.removeEventListener('visibilitychange', onVisible);
      };
    },
  },
  render: {
    value: () => html`
      <canvas
        class="thermo-plot-canvas"
        role="img"
        aria-label="Temperature and total energy, last 300 frames"
      ></canvas>
    `.css`
      :host { display: block; block-size: 120px; }
      .thermo-plot-canvas { display: block; inline-size: 100%; block-size: 100%; }
    `,
    shadow: false,
  },
});
