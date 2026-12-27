/**
 * Physics controls molecule — bath temperature (K), Langevin γ (fs⁻¹),
 * uniform volume scale, single-step while paused, Plane_Alignment, the
 * KernelConfig_Preset selector, the sim speed, the view projection and
 * locality, and the sim steps/s vs render fps readout (task 24.7).
 *
 * Every change calls `sim/wasmBridgeControls.js` synchronously from the
 * input event, so the kernel has the new value before the next frame
 * (Req 14.1, 14.2, 14.3, 14.5, 15.5). Setter errors (e.g. a box that exceeds
 * the cell-list capacity) are shown inline and the control snaps back.
 *
 * Values are polled from SimState and the kernel 4× per second so the
 * sliders follow scene loads and the paused state set elsewhere.
 * Event handlers: `physicsControlsHandlers.js`; rows: `physicsControlsTemplate.js`.
 * @module components/molecules/physics-controls
 */
import { html, define } from 'hybrids';
import SimState from '#store/SimState.js';
import '#atoms/app-button/app-button.js';
import { pull } from './physicsControlsHandlers.js';
import { selectRows, sliderRows } from './physicsControlsTemplate.js';

/**
 * @typedef {Object} PhysicsControlsHost
 * @property {number} bath  Bath temperature in K.
 * @property {number} gamma  Langevin friction in fs⁻¹.
 * @property {number} volume  Box scale relative to the loaded scene.
 * @property {boolean} align  Plane_Alignment on/off.
 * @property {boolean} paused  Mirror of SimState.paused.
 * @property {boolean} ready  Whether the Wasm controls are bound.
 * @property {string} error  Last setter error, '' when none.
 * @property {string} config  Active KernelConfig_Preset.
 * @property {string} configList  Preset names for the selector, newline-separated.
 * @property {number} speed  Sim speed multiplier (Infinity = max).
 * @property {string} rates  Sim steps/s vs render fps label.
 * @property {'ortho'|'persp'} viewMode  Renderer projection.
 * @property {number} locality  Locality radius as a fraction of the box half-diagonal (1 = whole box).
 * @property {ReturnType<typeof import('#sim/wasmBridgeControls.js').wasmControls>} controls  Override for tests; defaults to wasmControls().
 * @property {number} sync  Poll timer slot (internal).
 */

/** @type {import('hybrids').Component<PhysicsControlsHost>} */
export default define({
  tag: 'physics-controls',
  bath: 0,
  gamma: 0,
  volume: 1,
  align: false,
  paused: false,
  ready: false,
  error: '',
  config: '',
  configList: '',
  speed: 1,
  rates: '',
  viewMode: 'ortho',
  locality: 1,
  controls: null,
  sync: {
    value: 0,
    connect(host) {
      let scene = SimState.activeExperimentSpec;
      pull(host);
      const id = setInterval(() => {
        const next = SimState.activeExperimentSpec;
        pull(host, next !== scene);
        scene = next;
      }, 250);
      return () => clearInterval(id);
    },
  },
  render: {
    value: (host) => html`
      <div class="physics-controls">
        ${selectRows(host)} ${sliderRows(host)}
        ${host.error && html`<p class="pc-error" role="alert">${host.error}</p>`}
      </div>
    `,
    shadow: false,
  },
});
