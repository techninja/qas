/**
 * Sim HUD molecule — overlay on the sandbox canvas showing the active
 * KernelConfig_Preset, the sim rate (steps/s, measured in the Sim_Worker),
 * the render rate (fps, measured on the page) and the kernel frame, so the
 * two loops can be compared at a glance (task 24.7).
 *
 * `source` (default `wasmStatus`) and `timer` are properties so tests can
 * inject fakes before the element connects.
 * @module components/molecules/sim-hud
 */
import { html, define } from 'hybrids';
import { wasmStatus } from '#sim/wasmBridge.js';

export const REFRESH_MS = 250;

/** @typedef {{ config: string, stepsPerSec: number, renderFps: number, frame: number, paused?: boolean }} HudStatus */

/** @type {{ setInterval: (fn: () => void, ms: number) => unknown, clearInterval: (id: unknown) => void }} */
const realTimer = {
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(/** @type {any} */ (id)),
};

/** @param {HudStatus | null} s */
export function formatHud(s) {
  if (!s) return { preset: '–', sim: '–', render: '–', frame: '–' };
  return {
    preset: s.config || '–',
    sim: s.paused ? 'paused' : `${Math.round(s.stepsPerSec)} steps/s`,
    render: `${Math.round(s.renderFps)} fps`,
    frame: String(s.frame ?? 0),
  };
}

export default define({
  tag: 'sim-hud',
  source: (host, value) => value ?? wasmStatus,
  timer: (host, value) => value ?? realTimer,
  reading: {
    value: null,
    connect(host) {
      const { timer } = host;
      const pull = () => (host.reading = { ...host.source() });
      pull();
      const id = timer.setInterval(pull, REFRESH_MS);
      return () => timer.clearInterval(id);
    },
  },
  render: {
    value: ({ reading }) => {
      const v = formatHud(reading);
      return html`
        <div class="sim-hud" role="status">
          <span data-field="preset" title="Active kernel preset">⚙ ${v.preset}</span>
          <span data-field="sim" title="Sim_Worker steps per second">sim ${v.sim}</span>
          <span data-field="render" title="Render frames per second">render ${v.render}</span>
          <span data-field="frame" title="Kernel frame">f ${v.frame}</span>
        </div>
      `;
    },
    shadow: false,
  },
});
