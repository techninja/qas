/**
 * Energy_Readout molecule (canvas-first-ui Req 10.2, 10.4): the External_Work
 * of the newest Snapshot, the energy the user's Traps and Slingshots have put
 * into the atoms, in kJ/mol under the plain-language label "Energy you've
 * added". Refreshed on every new Snapshot through the page's snapshot tick
 * (`onSnapshot`, snapshotTick.js), so it runs no timer of its own.
 *
 * It reads Snapshots only (`wasmExtWork`, null before the first one) and calls
 * no kernel function. The kernel zeroes External_Work on scene load and clear,
 * so the readout returns to 0 with the next Snapshot.
 *
 * Like <thermo-readout>, the source and the timer are properties tests can
 * replace before the element connects (the default timer is the snapshot
 * tick, which ignores `interval`):
 *   el.source = () => 12.5;
 *   el.timer  = { setInterval: fakeSet, clearInterval: fakeClear };
 * Inside a Floating_Panel the explanation line is `[data-fp-detail]`, so it
 * shows in the `window` and `docked` states only.
 * @module components/molecules/energy-readout
 */
import { html, define } from 'hybrids';
import { wasmExtWork } from '#sim/wasmBridge.js';
import { onSnapshot } from '#sim/snapshotTick.js';
import { ENERGY_HINT, ENERGY_LABEL, ENERGY_UNIT, formatKjPerMol } from '#sim/energyFormat.js';

/** Refresh period in ms handed to an injected timer; the default snapshot tick ignores it. */
export const REFRESH_MS = 100;

/**
 * @typedef {object} EnergyTimer
 * @property {(fn: () => void, ms: number) => unknown} setInterval
 * @property {(id: unknown) => void} clearInterval
 */

/** The default timer: one call per new Snapshot (the snapshot tick), not a clock. @type {EnergyTimer} */
export const snapshotTimer = {
  setInterval: (fn) => onSnapshot(fn),
  clearInterval: (off) => {
    if (typeof off === 'function') off();
  },
};

/**
 * @typedef {Object} EnergyReadoutHost
 * @property {() => number | null} source  External_Work provider (kJ/mol)
 * @property {EnergyTimer} timer          Interval implementation
 * @property {number} interval            Refresh period (ms)
 * @property {number | null} reading      Last External_Work read, null before a Snapshot
 */

/**
 * Read the source once; anything but a finite number counts as no Snapshot.
 * @param {EnergyReadoutHost & HTMLElement} host
 */
export function refresh(host) {
  const v = host.source();
  host.reading = typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** @type {import('hybrids').Component<EnergyReadoutHost>} */
export default define({
  tag: 'energy-readout',
  // Arity 2 keeps these writable in hybrids; undefined falls back to the default.
  source: (host, value) => value ?? wasmExtWork,
  timer: (host, value) => value ?? snapshotTimer,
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
    value: ({ reading }) => html`
      <div class="energy-readout">
        <span class="er-label">${ENERGY_LABEL}</span>
        <span class="er-value" data-field="ext-work"
          >${formatKjPerMol(reading)} <span class="unit">${ENERGY_UNIT}</span></span
        >
      </div>
      <p class="er-hint" data-fp-detail>${ENERGY_HINT}</p>
    `,
    shadow: false,
  },
});
