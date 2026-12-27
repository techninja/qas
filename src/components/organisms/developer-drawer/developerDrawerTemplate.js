/**
 * `<developer-drawer>` markup (split from developer-drawer.js): the header
 * with the close button, then one scrolling column of collapsible sections.
 * The drawer renders the kernel sections itself, in place of the former
 * `mountPhysicsPanel()` of sandbox-view.js:
 *
 * - `kernel`: `<physics-controls>`: the KernelConfig preset selector, sim
 *   speed and view, the bath, γ and volume sliders, plane alignment, and the
 *   single step (Req 15.1);
 * - `thermo`: `<thermo-readout>` (T, P, E_tot) and `<thermo-plot>` (T and
 *   E_tot over the last 300 frames).
 *
 * The host's own sections follow in `[data-dd-body]` (developerDrawerSlot.js).
 * Sections are `<details>`, so each opens and closes from the keyboard. The
 * `open` attributes here are static, so a re-render keeps the user's choice.
 * @module components/organisms/developer-drawer/developerDrawerTemplate
 */
import { html } from 'hybrids';
import '#atoms/app-icon/app-icon.js';
import '#molecules/physics-controls/index.js';
import '#molecules/thermo-readout/index.js';
import '#molecules/thermo-plot/index.js';

/** Accessible name of the drawer. */
export const DRAWER_LABEL = 'Developer drawer';

/** @typedef {Record<'key' | 'close', (host: any, e: any) => void>} Handlers */

/**
 * @param {{ open: boolean }} host - The `<developer-drawer>` host.
 * @param {Handlers} h - Event handlers from developer-drawer.js.
 */
export function drawerTemplate(host, h) {
  return html`
    <aside
      class="dd"
      data-dd-root
      hidden="${!host.open}"
      tabindex="-1"
      aria-label="${DRAWER_LABEL}"
      onkeydown="${h.key}"
    >
      <header class="dd-head">
        <app-icon name="developer" aria-hidden="true"></app-icon>
        <h2 class="dd-title">${DRAWER_LABEL}</h2>
        <button
          type="button"
          class="dd-btn"
          data-dd-close
          aria-label="Close the developer drawer"
          title="Close (Esc)"
          onclick="${h.close}"
        >
          <app-icon name="close" aria-hidden="true"></app-icon>
        </button>
      </header>
      <div class="dd-scroll">
        <details class="dd-section" data-dd-section="kernel" open>
          <summary>Physics controls &amp; presets</summary>
          <div id="physicsPanel" class="dd-section-body"><physics-controls></physics-controls></div>
        </details>
        <details class="dd-section" data-dd-section="thermo" open>
          <summary>Thermo plot &amp; stats</summary>
          <div class="dd-section-body">
            <thermo-readout></thermo-readout>
            <thermo-plot
              title="Temperature (red, left axis) and total energy (blue, right axis)"
            ></thermo-plot>
          </div>
        </details>
        <div class="dd-body" data-dd-body></div>
      </div>
    </aside>
  `;
}
