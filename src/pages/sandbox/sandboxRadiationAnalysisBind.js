/** Toolbar and canvas bindings for the Radiation_Analysis panel. */
import { setTrackPanel } from '#pages/sandbox/sandboxTrackPick.js';
import { setSpectrumPanel } from '#pages/sandbox/sandboxFieldSpectrometer.js';
import {
  ANALYSIS_ACTION,
  showSpectrum,
  showTracks,
  syncAnalysis,
  toggleAnalysis,
  tracksShown,
} from '#pages/sandbox/sandboxRadiationAnalysis.js';

/** Bind the toolbar action and track/spectrum panel openers. Returns the unbind. */
export function bindRadiationAnalysis(doc = document) {
  const onAction = (/** @type {Event} */ e) => {
    if (/** @type {CustomEvent} */ (e).detail?.action === ANALYSIS_ACTION) toggleAnalysis(doc);
  };
  doc.addEventListener('toolbar-action', onAction);
  setTrackPanel({ shown: () => tracksShown(doc), show: () => void showTracks(doc) });
  setSpectrumPanel(() => void showSpectrum(doc));
  syncAnalysis(doc);
  return () => {
    doc.removeEventListener('toolbar-action', onAction);
    setTrackPanel({ shown: () => false, show: () => {} });
    setSpectrumPanel(() => {});
  };
}
