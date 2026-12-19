/**
 * Enlarged `nucleus-view` Floating_Panel and the Inspector's enlarge control
 * (subatomic-expansion task 15.18; Req 60.2, 60.7).
 * @module sim/nucleusViewPanel
 */
import "#molecules/floating-panel/index.js";
import { REOPEN_STATE, loadPanel, savePanel } from "#utils/panelState.js";

export const NUCLEUS_PANEL_ID = "nucleus-view";
const bound = new WeakSet();
const MARKUP = `
  <floating-panel panel-id="${NUCLEUS_PANEL_ID}" label="Nucleus view" icon="panel-inspector"
    closable state="window" x="24" y="72" style="--fp-width:min(34rem,calc(100vw - 2rem))"
    reopen-hint="the Inspector's enlarge nucleus button">
    <p data-fp-summary class="nucleus-panel-summary">Illustrative proton and neutron view</p>
    <div data-fp-detail data-nucleus-root class="nucleus-view nucleus-view-large">
      <div class="nucleus-view-head">
        <span data-nucleus-count>Select an atom</span>
        <span class="illustrative-tag" role="note"
          title="Teaching picture, not a solved nuclear structure. Up to 320 markers; 1.5 ms frame target.">illustrative · ≤1.5 ms/frame</span>
      </div>
      <canvas data-nucleus-canvas role="img" tabindex="0" title="Tap a nucleon to see its quarks"></canvas>
      <p data-nucleus-zoom-note class="nucleus-zoom-note" hidden>Valence-quark rest masses are about 1% of a nucleon’s mass; the rest is gluon-field and sea energy. <a href="https://pdg.lbl.gov/2024/tables/rpp2024-sum-quarks.pdf" target="_blank" rel="noopener noreferrer">PDG</a>: u ≈ 2.16 MeV, d ≈ 4.70 MeV; p 938.272 MeV, n 939.565 MeV.</p>
      <p data-nucleus-status class="nucleus-view-status" aria-live="polite"></p>
    </div>
  </floating-panel>`;

/** The enlarged panel, if open. */
export const nucleusPanel = (doc = document) =>
  doc.querySelector(
    `#panelLayer > floating-panel[panel-id="${NUCLEUS_PANEL_ID}"]`,
  );

function focusButton(doc) {
  requestAnimationFrame(() =>
    doc.querySelector("[data-open-nucleus]")?.focus(),
  );
}

/** Open or reveal the enlarged Nucleus_View. */
export function openNucleusPanel(doc = document) {
  const existing = nucleusPanel(doc);
  if (existing) {
    existing.closed = false;
    existing.state = REOPEN_STATE;
    return existing;
  }
  const layer = doc.getElementById("panelLayer");
  if (!layer) return null;
  const rec = loadPanel(NUCLEUS_PANEL_ID, {
    state: REOPEN_STATE,
    x: 24,
    y: 72,
  });
  if (rec.closed)
    savePanel(NUCLEUS_PANEL_ID, { ...rec, state: REOPEN_STATE, closed: false });
  layer.insertAdjacentHTML("beforeend", MARKUP);
  const panel = nucleusPanel(doc);
  panel?.addEventListener("close", (event) => {
    event.stopPropagation();
    panel.remove();
    if (event.detail?.keyboard) focusButton(doc);
  });
  return panel;
}

/** Bind the Inspector button once for this document. */
export function bindNucleusViewPanel(doc = document) {
  if (bound.has(doc)) return;
  bound.add(doc);
  doc.addEventListener("click", (event) => {
    if (event.target?.closest?.("[data-open-nucleus]")) openNucleusPanel(doc);
  });
}
