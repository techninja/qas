/**
 * Focal-depth gauge molecule (canvas-first-ui task 14.2, Req 9.3, 20.1,
 * 20.4; design §10): a narrow vertical gauge at the left edge of the canvas,
 * shown in the 3D view only, drawing the Focal_Slab as a band within the
 * box depth with its focal plane as a line. The top of the track is the
 * front face (nearest the viewer) and the bottom the back face.
 * - The track is a vertical slider: press or drag it (mouse, pen, or finger)
 *   to put the focal plane there, scroll over it, or focus it and use the
 *   arrow, Page Up/Down, and Home/End keys.
 * - The + and − buttons make the slab thicker or thinner (`stepThickness`).
 * Every control is at least 44 × 44 CSS px, and the fade-in is dropped under
 * prefers-reduced-motion (focal-depth-gauge.css). Input is in
 * `focalDepthGaugeInput.js`; it writes the view settings only.
 *
 * The gauge polls the view settings once per animation frame and re-renders
 * only on a change, so canvas gestures, the wheel, and the Developer_Drawer's
 * view select all show at once. `frame` is a property so tests can drive it.
 * @module components/molecules/focal-depth-gauge
 */
import { html, define } from 'hybrids';
import '#atoms/app-icon/index.js';
import { gaugeBand } from '#sim/focalDepth.js';
import * as input from './focalDepthGaugeInput.js';

/** @typedef {import('./focalDepthGaugeInput.js').GaugeReading} GaugeReading */
/** @typedef {{ request: (fn: () => void) => unknown, cancel: (id: unknown) => void }} FrameSource */

/** @type {FrameSource} */
const realFrame = {
  request: (fn) => globalThis.requestAnimationFrame(fn),
  cancel: (id) => globalThis.cancelAnimationFrame(/** @type {number} */ (id)),
};
const pct = (u) => `${(100 * u).toFixed(2)}%`;

/** The gauge markup for a reading; nothing outside the 3D view. @param {{ reading: GaugeReading | null }} host */
function gaugeTemplate({ reading: r }) {
  if (!r) return html``;
  const b = gaugeBand(r, r.D);
  const [z, t, h] = [Math.round(r.depth), Math.round(r.thickness), Math.round(r.D / 2)];
  const hint = 'Focal depth: drag or scroll here, or Shift+scroll on the canvas (top = front)';
  return html`
    <div class="fdg" role="group" aria-label="Focal slab">
      <span class="fdg-head" title="Focal slab (3D view)"
        ><app-icon name="focal-depth" size="sm"></app-icon
      ></span>
      <button
        type="button"
        class="fdg-btn"
        data-fdg-thicker
        aria-label="Thicker focal slab"
        title="Thicker slab"
        onclick="${input.onThicker}"
      >
        +
      </button>
      <div
        class="fdg-track"
        data-fdg-track
        role="slider"
        tabindex="0"
        aria-label="Focal depth"
        aria-orientation="vertical"
        aria-valuemin="${-h}"
        aria-valuemax="${h}"
        aria-valuenow="${z}"
        aria-valuetext="${`${z} pm, slab ${t} pm thick`}"
        title="${hint}"
        onpointerdown="${input.onPointerDown}"
        onpointermove="${input.onPointerMove}"
        onpointerup="${input.onPointerUp}"
        onpointercancel="${input.onPointerUp}"
        onwheel="${input.onWheel}"
        onkeydown="${input.onKey}"
      >
        <span class="fdg-band" style="${{ top: pct(b.top), height: pct(b.height) }}"></span>
        <span class="fdg-focus" style="${{ top: pct(b.focus) }}"></span>
      </div>
      <button
        type="button"
        class="fdg-btn"
        data-fdg-thinner
        aria-label="Thinner focal slab"
        title="Thinner slab"
        onclick="${input.onThinner}"
      >
        −
      </button>
      <span class="fdg-readout" aria-hidden="true">${t} pm</span>
    </div>
  `;
}

export default define({
  tag: 'focal-depth-gauge',
  frame: (host, value) => value ?? realFrame,
  reading: {
    value: null,
    connect(host) {
      const { frame } = host;
      /** @type {unknown} */
      let id;
      const tick = () => {
        input.refresh(host);
        id = frame.request(tick);
      };
      tick();
      return () => frame.cancel(id);
    },
  },
  render: { value: gaugeTemplate, shadow: false },
});
