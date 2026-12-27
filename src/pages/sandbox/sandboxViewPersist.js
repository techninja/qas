/**
 * Camera and view persistence (canvas-first-ui design "UI state", key
 * `ui.view`): the projection mode, the locality, the Camera zoom and pan, and
 * the Focal_Slab (`slabDepth`, `slabThickness`, pm; task 14.1) are restored
 * from local storage on load and written back when they change. The slab is
 * stored as set; `focalSlab` (renderSlab.js) clamps it to each scene's box.
 * The Cloud_Mode (`cloudMode`, Req 30.24, 31.22, tasks 21.5 and 23.5) is
 * stored too: a stored 'orbitals', 'density' or 'combined' is kept, and an
 * absent or unknown value restores as the default, Combined (Req 31.21,
 * 31.23), so a record saved before task 23.5 keeps its mode. The Lobe_Style
 * (`lobeStyle`, task 25.1, Req 32.11, 32.12) is kept when it is 'faithful' or
 * 'textbook' and restores as 'faithful', the default, otherwise. The
 * Cloud_Chamber_View (`cloudChamber`, subatomic-expansion task 3.28, Req 34.9)
 * restores on only from a stored `true`; off is the default. Of the
 * Photon_Ray options (task 3.29, Req 35.2, 35.5), `photonRays` restores off
 * only from a stored `false` and `raySquiggle` on only from a stored `true`.
 *
 * Restore runs once at boot, before the first frame; `persistView` runs on
 * the page's slow tick (about twice a second) and writes only a changed
 * record, so camera gestures, the wheel, and the Developer_Drawer's view
 * controls are all saved without hooks in each. View settings are render-only
 * (design Property 10): nothing here sends a Command.
 *
 * The stored zoom is "times the Zoom_Fit" (task 28.4, design §29), so it
 * carries across devices and orientations. A restored Camera is settled
 * (Req 36.16): its zoom is at least 1, the Zoom_Fit, and on the page its pan
 * is clamped to the soft pan limit of the scene's box framed in #simCanvas
 * (`fitScene`); with no record it is the default, the Zoom_Fit centred.
 * @module pages/sandbox/sandboxViewPersist
 */
import { uiGet, uiSet } from '#utils/uiPersist.js';
import { viewSettings } from '#sim/renderView.js';
import { clampSlabDepth, clampSlabThickness, SLAB_DEFAULT_PM } from '#sim/renderSlab.js';
import { cameraOf } from '#pages/sandbox/sandboxFieldCamera.js';
import { settleView } from '#pages/sandbox/sandboxFieldCameraRubber.js';
import { fitScene } from '#pages/sandbox/sandboxFieldFit.js';
import { DEFAULT_CLOUD_MODE, cloudModeOf } from '#sim/splat/splatCloudMode.js';
import { DEFAULT_LOBE_STYLE, lobeStyleOf } from '#sim/splat/splatLobeStyle.js';

/** Record name inside the `ui.` namespace. */
export const VIEW_KEY = 'view';

/** Defaults, which also fix the stored record's shape. */
export const VIEW_DEFAULTS = Object.freeze({
  mode: 'ortho',
  locality: 1,
  zoom: 1,
  panX: 0,
  panY: 0,
  slabDepth: 0,
  slabThickness: SLAB_DEFAULT_PM,
  cloudMode: DEFAULT_CLOUD_MODE,
  lobeStyle: DEFAULT_LOBE_STYLE,
  cloudChamber: false,
  photonRays: true,
  raySquiggle: false,
});

/**
 * @typedef {{ mode: 'ortho'|'persp', locality: number, zoom: number, panX: number, panY: number,
 *   slabDepth: number, slabThickness: number,
 *   cloudMode: import('#sim/splat/splatCloudMode.js').CloudMode,
 *   lobeStyle: import('#sim/splat/splatLobeStyle.js').LobeStyle, cloudChamber: boolean,
 *   photonRays: boolean, raySquiggle: boolean }} ViewRecord
 */
/** @typedef {import('#utils/uiPersist.js').UiStorage} UiStorage */

/**
 * The persisted part of view settings `vs`: a known mode, a locality in
 * (0, 1], the Camera with its zoom clamped (`cameraOf`), and the slab with a
 * finite depth and a thickness of at least SLAB_MIN_PM (no box bound here),
 * a known Cloud_Mode (`cloudModeOf`) and a known Lobe_Style (`lobeStyleOf`).
 * @param {Partial<ViewRecord> | null | undefined} vs
 * @returns {ViewRecord}
 */
export function viewRecord(vs) {
  const loc = Number(vs?.locality);
  return {
    mode: vs?.mode === 'persp' ? 'persp' : 'ortho',
    locality: loc > 0 && loc <= 1 ? loc : 1,
    ...cameraOf(vs),
    slabDepth: clampSlabDepth(vs?.slabDepth, Infinity),
    slabThickness: clampSlabThickness(vs?.slabThickness, Infinity),
    cloudMode: cloudModeOf(vs?.cloudMode),
    lobeStyle: lobeStyleOf(vs?.lobeStyle),
    cloudChamber: /** @type {any} */ (vs)?.cloudChamber === true,
    photonRays: /** @type {any} */ (vs)?.photonRays !== false,
    raySquiggle: /** @type {any} */ (vs)?.raySquiggle === true,
  };
}

/** JSON of the record last read or written, to skip unchanged writes. */
let lastJson = '';

/**
 * Restore `ui.view` into `SimState.view` (a corrupt or absent record gives
 * the defaults), settle its Camera (zoom at least the Zoom_Fit; with a
 * #simCanvas in `doc`, the pan inside the soft pan limit), and mirror mode
 * and locality into the drawer's `<physics-controls>`, whose view select and
 * slider start at the defaults.
 * @param {{ storage?: UiStorage | null, doc?: Document | null }} [opts]  storage
 *   defaults to the page's local storage
 * @returns {ViewRecord} the record in effect
 */
export function restoreView({ storage, doc = globalThis.document ?? null } = {}) {
  Object.assign(viewSettings(), viewRecord(uiGet(VIEW_KEY, VIEW_DEFAULTS, storage)));
  const canvas = /** @type {any} */ (doc?.getElementById?.('simCanvas') ?? null);
  if (!(canvas && fitScene(canvas))) settleView(null, { animate: false });
  const rec = viewRecord(viewSettings());
  lastJson = JSON.stringify(rec);
  doc?.querySelectorAll('physics-controls').forEach((pc) => {
    Object.assign(pc, { viewMode: rec.mode, locality: rec.locality });
  });
  return rec;
}

/**
 * Write the current view settings to `ui.view` when they changed since the
 * last read or write.
 * @param {UiStorage | null} [storage]  defaults to the page's local storage
 * @returns {boolean} true when a record was written
 */
export function persistView(storage) {
  const rec = viewRecord(viewSettings());
  const json = JSON.stringify(rec);
  if (json === lastJson) return false;
  const ok = uiSet(VIEW_KEY, rec, storage);
  // A failed write (no storage, quota) is not retried every tick; uiSet has warned.
  lastJson = json;
  return ok;
}
