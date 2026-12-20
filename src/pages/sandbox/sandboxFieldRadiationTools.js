/**
 * The Radiation Tools' page side (subatomic-expansion task 3.13; Req 17.4,
 * 17.5, 17.8): what a tap and a beam aim do on the sandbox page, bound by
 * `sandboxFieldPointer.js` into the pointer router (`sandboxFieldRadiation.js`).
 *
 * - A Radioactive_Source tap removes the source drawn within the pick radius
 *   of the tap, else places an isotropic source of the armed kind on the
 *   Focal_Slab under it (`toSlab`, as the Place_Tool places).
 * - A beam aim (an `emit` press dragged past the drag threshold) shows its
 *   arrow while it runs (`setSourceAim`, drawn by `rendererRadiation.js`),
 *   and its release places a source at the down point emitting along the
 *   drag, in the box's x–y plane; a release within the threshold (after a
 *   long press) places an isotropic one. A cancel places nothing.
 * - A Geiger_Counter tap removes the detector when the tap is inside it,
 *   else places it there.
 * While the scene has the Subatomic_Layer off a tap places and removes
 * nothing, returns false (so it selects, as under Explore), and an aim
 * shows nothing. Nothing here calls the kernel; the emission is
 * `sandboxFieldRadiationBind.js`.
 * @module pages/sandbox/sandboxFieldRadiationTools
 */
import { bridge } from '#sim/wasmBridgeState.js';
import { GEIGER, PHOTON, SOURCE, SPECTROMETER } from '#sim/trapToolRegistry.js';
import { DRAG_THRESHOLD_PX } from '#pages/sandbox/sandboxFieldGesture.js';
import {
  EMIT_PHOTON,
  MEASURE_SPECTRUM,
} from '#pages/sandbox/sandboxFieldRadiation.js';
import { photonWavelength } from '#pages/sandbox/sandboxFieldRadiationPhoton.js';
import { createSpectrometer } from '#pages/sandbox/sandboxFieldSpectrometer.js';
import { PICK_RADIUS_PX } from '#pages/sandbox/sandboxFieldPointerGeom.js';
import {
  RADIATION_PAGE,
  sourceNear,
} from '#pages/sandbox/sandboxFieldRadiationToolPage.js';
import * as src from '#pages/sandbox/sandboxFieldRadiationSource.js';
export { sourceNear } from '#pages/sandbox/sandboxFieldRadiationToolPage.js';
import {
  inGeiger,
  placeGeiger,
  removeGeiger,
} from '#pages/sandbox/sandboxFieldRadiationGeiger.js';

/** @typedef {import('#pages/sandbox/sandboxFieldRadiationToolPage.js').Pt} Pt */
/** @typedef {import('#pages/sandbox/sandboxFieldRadiationToolPage.js').SlabPoint} SlabPoint */
/** @typedef {import('#pages/sandbox/sandboxFieldRadiationToolPage.js').RadiationPage} RadiationPage */

/**
 * The Radiation Tools for the router: `tap` and the beam `aim`.
 * @param {(p: Pt) => SlabPoint} toSlab  canvas px → the Focal_Slab point under it
 * @param {RadiationPage} [page]
 */
export function createRadiationTools(
  toSlab,
  page = RADIATION_PAGE,
  sendPhoton = (args) => bridge.client?.send('emitPhoton', args),
  openSpectrum,
) {
  const emitPhoton = (at, dir) =>
    sendPhoton({
      x: at.x,
      y: at.y,
      z: at.z,
      dx: dir?.[0] ?? 0,
      dy: dir?.[1] ?? 0,
      dz: dir?.[2] ?? 0,
      wavelength: photonWavelength(),
    });
  const spectrometer = createSpectrometer(toSlab, page.layerOn, openSpectrum);
  /** @type {(toolId: string, p: Pt) => boolean} */
  const tap = (toolId, p) => {
    if (!page.layerOn()) return false;
    if (toolId === PHOTON) {
      emitPhoton(toSlab(p), null); // zero direction: keyed isotropic lamp
      return true;
    }
    if (toolId === SPECTROMETER) return spectrometer.tap();
    if (toolId === GEIGER) {
      const at = toSlab(p);
      if (inGeiger(at, page.box())) removeGeiger();
      else placeGeiger(at, page.box());
      return true;
    }
    if (toolId !== SOURCE) return false;
    const near = sourceNear(p, PICK_RADIUS_PX, page.project);
    if (near) src.removeSource(near.id);
    else src.placeSource(toSlab(p), null, page.frame());
    return true;
  };
  let [photonAim, spectrumAim] = [false, false];
  const aim = {
    begin: (
      /** @type {unknown} */ _id,
      /** @type {unknown} */ _ids,
      /** @type {Pt} */ p,
      intent,
    ) => {
      photonAim = intent === EMIT_PHOTON;
      spectrumAim = intent === MEASURE_SPECTRUM;
      if (spectrumAim) spectrometer.begin(p);
      else
        src.setSourceAim(page.layerOn() ? { p0: { ...p }, p: { ...p } } : null);
    },
    move(/** @type {unknown} */ _id, /** @type {Pt} */ p) {
      if (spectrumAim) spectrometer.move(p);
      else {
        const a = src.sourceAim();
        if (a) a.p = { ...p };
      }
    },
    release() {
      if (spectrumAim) return void spectrometer.release();
      const a = src.sourceAim();
      src.setSourceAim(null);
      if (!a || !page.layerOn()) return;
      const [dx, dy] = [a.p.x - a.p0.x, a.p.y - a.p0.y];
      const len = Math.hypot(dx, dy);
      /** @type {[number, number, number] | null} */
      const dir = len > DRAG_THRESHOLD_PX ? [dx / len, dy / len, 0] : null;
      const at = toSlab(a.p0);
      if (photonAim) emitPhoton(at, dir);
      else src.placeSource(at, dir, page.frame());
    },
    cancel() {
      src.setSourceAim(null);
      spectrometer.cancel();
    },
  };
  return { tap, aim };
}
