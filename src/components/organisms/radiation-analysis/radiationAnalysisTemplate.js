/**
 * `<radiation-analysis>` markup (subatomic-expansion task 13.17; Req 44.2,
 * 44.8, 42.1; design Component 26 "Panel"), light DOM inside its
 * Floating_Panel's body:
 * - `[data-fp-summary]`, the one line of the panel's `bar` state;
 * - `[data-fp-detail]`: the mode tabs (Energy, Detector, Tracks, and
 *   Spectrum, `aria-disabled` with its reason), the header row with the
 *   Decay_Speed_Control's slot (`[data-ra-speed]`, filled by
 *   radiationAnalysisSession.js), Freeze and the Analysis_Window choice,
 *   the layer-off message, and one tab panel per mode holding its mount
 *   point (`[data-ra-mount]`) and its placeholder. Population's mount is
 *   released whenever its panel hides; the template remains only its slot.
 * The slot and the mount points hold no template expression, so content
 * added to them survives every render. Every control is a native button of
 * at least 44 × 44 CSS px (radiation-analysis.css).
 * @module components/organisms/radiation-analysis/radiationAnalysisTemplate
 */
import { html } from 'hybrids';
import { LAYER_OFF_TEXT, MODES, WINDOWS, summaryText } from './radiationAnalysisModes.js';

/** @typedef {Record<string, (host: any, e: any) => void>} Handlers */

/** One mode tab. @param {any} host @param {import('./radiationAnalysisModes.js').AnalysisMode} m @param {Handlers} h */
const tab = (host, m, h) =>
  html`
    <button
      type="button"
      role="tab"
      class="ra-tab"
      id="${`raTab-${m.key}`}"
      data-ra-tab="${m.key}"
      aria-selected="${String(host.mode === m.key)}"
      aria-controls="${`raPanel-${m.key}`}"
      aria-disabled="${m.disabledWhy ? 'true' : null}"
      aria-describedby="${m.disabledWhy ? `raWhy-${m.key}` : null}"
      title="${m.disabledWhy ?? `${m.label} mode`}"
      tabindex="${host.mode === m.key ? 0 : -1}"
      onclick="${h.tab}"
    >
      ${m.label}${m.disabledWhy && html`<span id="${`raWhy-${m.key}`}" hidden>${m.disabledWhy}</span>`}
    </button>
  `.key(m.key);

/** One tab panel: the mount point and the placeholder. @param {any} host @param {import('./radiationAnalysisModes.js').AnalysisMode} m */
const panel = (host, m) =>
  html`
    <section
      role="tabpanel"
      class="ra-panel"
      id="${`raPanel-${m.key}`}"
      data-ra-panel="${m.key}"
      aria-labelledby="${`raTab-${m.key}`}"
      hidden="${!host.layerOn || host.mode !== m.key}"
    >
      <div class="ra-mount" data-ra-mount="${m.key}"></div>
      <p class="ra-placeholder" data-ra-placeholder>${m.placeholder(host.counts)}</p>
    </section>
  `.key(m.key);

/** One Analysis_Window button. @param {any} host @param {typeof WINDOWS[number]} w @param {Handlers} h */
const windowButton = (host, w, h) =>
  html`
    <button
      type="button"
      class="ra-btn"
      data-ra-window="${w.key}"
      aria-pressed="${String(host.span === w.key)}"
      aria-label="${w.name}"
      title="${w.name}"
      onclick="${h.span}"
    >
      ${w.label}
    </button>
  `.key(w.key);

/** @param {any} host @param {Handlers} h */
export const analysisTemplate = (host, h) => html`
  <p class="ra-summary" data-fp-summary>${summaryText(host)}</p>
  <div class="ra" data-fp-detail data-ra-root>
    <div class="ra-tabs" role="tablist" aria-label="Analysis mode" onkeydown="${h.tabKey}">
      ${MODES.map((m) => tab(host, m, h))}
    </div>
    <p id="raWhy" class="ra-why" role="status">${host.why}</p>
    <div class="ra-head">
      <div class="ra-speed" data-ra-speed></div>
      <div class="ra-row">
        <button
          type="button"
          class="ra-btn"
          data-ra-freeze
          aria-pressed="${String(host.frozen)}"
          aria-label="Freeze the counts"
          title="Freeze: keep the counts while the simulation runs; press again to go on"
          onclick="${h.freeze}"
        >
          Freeze
        </button>
        <div class="ra-window" role="group" aria-label="Analysis window">
          ${WINDOWS.map((w) => windowButton(host, w, h))}
        </div>
      </div>
    </div>
    <p class="ra-layer-off" data-ra-layer-off role="status" hidden="${host.layerOn}">
      ${LAYER_OFF_TEXT}
    </p>
    ${MODES.map((m) => panel(host, m))}
  </div>
`;
