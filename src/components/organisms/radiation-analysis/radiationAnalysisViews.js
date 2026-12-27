/**
 * Lifetime of Radiation_Analysis mode views (subatomic task 15.16, Req 59.2).
 * Modes such as Nuclide_Population release their buffer as soon as hidden.
 * @module components/organisms/radiation-analysis/radiationAnalysisViews
 */
import { modeOf } from './radiationAnalysisModes.js';

/**
 * Release views whose buffers must not survive hiding.
 * @param {{ mode: string, layerOn: boolean }} host
 * @param {Map<string, import('./radiationAnalysisModes.js').ModeView>} views
 */
export function releaseHiddenViews(host, views) {
  const shown = host.layerOn ? modeOf(host.mode).key : '';
  for (const [key, view] of views) {
    if (key === shown || !modeOf(key).releaseWhenHidden) continue;
    view.destroy();
    views.delete(key);
  }
}
