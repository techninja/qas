/**
 * Shared pointer aim for radioactive, photon, electron, and spectrometer tools.
 * @module pages/sandbox/sandboxFieldRadiationAim
 */
import { DRAG_THRESHOLD_PX } from "#pages/sandbox/sandboxFieldGesture.js";
import {
  EMIT_ELECTRON,
  EMIT_PHOTON,
  MEASURE_SPECTRUM,
} from "#pages/sandbox/sandboxFieldRadiation.js";
import * as src from "#pages/sandbox/sandboxFieldRadiationSource.js";

/** @typedef {import('#pages/sandbox/sandboxFieldRadiationToolPage.js').Pt} Pt */

/** Build the one active aim shared by the Radiation Tools. */
export function createRadiationAim(
  toSlab,
  page,
  emitPhoton,
  emitElectron,
  spectrometer,
) {
  let [photonAim, electronAim, spectrumAim] = [false, false, false];
  return {
    begin: (
      /** @type {unknown} */ _id,
      /** @type {unknown} */ _ids,
      /** @type {Pt} */ p,
      intent,
    ) => {
      photonAim = intent === EMIT_PHOTON;
      electronAim = intent === EMIT_ELECTRON;
      spectrumAim = intent === MEASURE_SPECTRUM;
      if (spectrumAim) spectrometer.begin(p);
      else
        src.setSourceAim(page.layerOn() ? { p0: { ...p }, p: { ...p } } : null);
    },
    move(/** @type {unknown} */ _id, /** @type {Pt} */ p) {
      if (spectrumAim) spectrometer.move(p);
      else {
        const aim = src.sourceAim();
        if (aim) aim.p = { ...p };
      }
    },
    release() {
      if (spectrumAim) return void spectrometer.release();
      const aim = src.sourceAim();
      src.setSourceAim(null);
      if (!aim || !page.layerOn()) return;
      const [dx, dy] = [aim.p.x - aim.p0.x, aim.p.y - aim.p0.y];
      const len = Math.hypot(dx, dy);
      /** @type {[number, number, number] | null} */
      const dir = len > DRAG_THRESHOLD_PX ? [dx / len, dy / len, 0] : null;
      const at = toSlab(aim.p0);
      if (photonAim) emitPhoton(at, dir);
      else if (electronAim) emitElectron(at, dir ?? [1, 0, 0]);
      else src.placeSource(at, dir, page.frame());
    },
    cancel() {
      src.setSourceAim(null);
      spectrometer.cancel();
    },
  };
}
