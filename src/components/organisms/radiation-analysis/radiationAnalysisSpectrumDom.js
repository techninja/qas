/** Spectrum mode markup and accessible text (subatomic task 5.10; Req 48). */
import { SPECTRUM_STYLE } from "#sim/radiationSpectrumDraw.js";
import { spectrumScopeText } from "#sim/spectrometerRegion.js";

const swatch = (color, dash = false) =>
  `<svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke="${color}" stroke-width="2"${dash ? ' stroke-dasharray="4 3"' : ""}/></svg>`;
const axis = (key, label) =>
  `<button type="button" class="ra-btn" data-ra-spectrum-axis="${key}" aria-pressed="${key === "linear"}" aria-label="${label} intensity axis">${label}</button>`;

export const SPECTRUM_MARKUP =
  '<div class="ra-spectrum"><canvas class="ra-spectrum-canvas" role="img" data-ra-spectrum-canvas></canvas>' +
  '<p class="ra-energy-note" data-ra-spectrum-note role="status"></p>' +
  '<div class="ra-spectrum-bar"><div class="ra-spectrum-legend" aria-label="Spectrum series">' +
  `<span>${swatch(SPECTRUM_STYLE.emitted)} Emitted photons</span>` +
  `<span>${swatch(SPECTRUM_STYLE.absorbed, true)} Absorbed photons</span></div>` +
  `<div class="ra-axis" role="group" aria-label="Intensity axis">${axis("linear", "Linear")}${axis("log", "Log")}</div>` +
  '<button type="button" class="ra-btn" data-ra-spectrum-scene aria-label="Use the whole scene">Whole scene</button></div></div>';

/** Fill the scope/count note. */
export function paintSpectrumNote(el, drawn, region) {
  const scope = spectrumScopeText(region);
  const words =
    drawn.emitted || drawn.absorbed
      ? `${drawn.emitted} emitted and ${drawn.absorbed} absorbed photons in the ${scope}`
      : `No emitted or absorbed photons in this window for the ${scope}`;
  el.textContent = `${words}. Intensity is photon count; the colour strip marks visible wavelengths. Infrared, ultraviolet, X-ray photons and gamma photons are invisible; their rays use the labelled stand-in palette.`;
}
