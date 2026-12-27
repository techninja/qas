/**
 * Spectrometer page interaction (subatomic task 5.10; Req 17.6, 17.8,
 * 48.2): a tap chooses the whole scene; a one-pointer drag chooses an x/y
 * region through the box depth. It opens Radiation_Analysis Spectrum mode
 * and sends no Command. The pointer router keeps two-finger Camera gestures.
 * @module pages/sandbox/sandboxFieldSpectrometer
 */
import {
  setSpectrometerDraft,
  setSpectrometerRegion,
  spectrometerDraft,
} from '#sim/spectrometerRegion.js';

let openPanel = () => {};
/** Bind the page's Spectrum-mode opener without importing DOM components here. */
export const setSpectrumPanel = (fn) => {
  openPanel = fn;
};

/**
 * @param {(p: {x:number,y:number}) => {x:number,y:number,z:number}} toSlab
 * @param {() => boolean} layerOn
 * @param {() => unknown} [open]
 */
export function createSpectrometer(toSlab, layerOn, open = () => openPanel()) {
  return {
    tap() {
      if (!layerOn()) return false;
      setSpectrometerRegion(null);
      open();
      return true;
    },
    begin(p) {
      setSpectrometerDraft(layerOn() ? { p0: { ...p }, p: { ...p } } : null);
    },
    move(p) {
      const a = spectrometerDraft();
      if (a) a.p = { ...p };
    },
    release() {
      const a = spectrometerDraft();
      setSpectrometerDraft(null);
      if (!a || !layerOn()) return;
      const [p0, p1] = [toSlab(a.p0), toSlab(a.p)];
      setSpectrometerRegion({ x0: p0.x, x1: p1.x, y0: p0.y, y1: p1.y });
      open();
    },
    cancel() {
      setSpectrometerDraft(null);
    },
  };
}
