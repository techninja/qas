/**
 * Thermo readout molecule — shows T (K), P (bar) and E_tot (kJ/mol) from the
 * kernel Observables, refreshed every 250 ms (4 per second, Req 14.6).
 *
 * The data source and the timer are properties so tests can inject a fake
 * Observables array and fake timers:
 *   el.source = () => new Float64Array([...]);
 *   el.timer  = { setInterval: fakeSet, clearInterval: fakeClear };
 * Both must be set before the element connects; the interval starts on
 * connect and is cleared on disconnect.
 * @module components/molecules/thermo-readout
 */
import { html, define } from 'hybrids';
import { wasmObs } from '#sim/wasmBridge.js';
import { snapshotObs, formatSnapshot } from './thermoFormat.js';

/** Refresh period in ms (Req 14.6: at least 4 updates per second). */
export const REFRESH_MS = 250;

/**
 * @typedef {object} ThermoTimer
 * @property {(fn: () => void, ms: number) => unknown} setInterval
 * @property {(id: unknown) => void} clearInterval
 */

/** @type {ThermoTimer} */
const realTimer = {
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(/** @type {any} */ (id)),
};

/**
 * @typedef {Object} ThermoReadoutHost
 * @property {() => ArrayLike<number> | null} source  Observables provider
 * @property {ThermoTimer} timer                      Interval implementation
 * @property {number} interval                        Refresh period (ms)
 * @property {import('./thermoFormat.js').ThermoSnapshot | null} reading
 */

/**
 * Read the source once and store a copied snapshot on the host.
 * @param {ThermoReadoutHost & HTMLElement} host
 */
export function refresh(host) {
  host.reading = snapshotObs(host.source());
}

/** @type {import('hybrids').Component<ThermoReadoutHost>} */
export default define({
  tag: 'thermo-readout',
  // Arity 2 keeps these writable in hybrids; undefined falls back to the default.
  source: (host, value) => value ?? wasmObs,
  timer: (host, value) => value ?? realTimer,
  interval: REFRESH_MS,
  reading: {
    value: null,
    connect(host) {
      const { timer } = host;
      refresh(host);
      const id = timer.setInterval(() => refresh(host), host.interval);
      return () => timer.clearInterval(id);
    },
  },
  render: {
    value: ({ reading }) => {
      const v = formatSnapshot(reading);
      return html`
        <dl class="thermo-readout">
          <div class="thermo-item">
            <dt>T</dt>
            <dd data-field="T">${v.T} <span class="unit">K</span></dd>
          </div>
          <div class="thermo-item">
            <dt>P</dt>
            <dd data-field="P">${v.P} <span class="unit">bar</span></dd>
          </div>
          <div class="thermo-item">
            <dt>E<sub>tot</sub></dt>
            <dd data-field="etot">${v.etot} <span class="unit">kJ/mol</span></dd>
          </div>
        </dl>
        ${
          v.overflow > 0 &&
          html`<p class="thermo-warning" role="status" data-field="overflow">
            ⚠ Neighbour grid overflow (${v.overflow})
          </p>`
        }
      `;
    },
    shadow: false,
  },
});
