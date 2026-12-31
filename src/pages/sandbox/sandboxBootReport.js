/**
 * The sandbox page's Boot_Stage reports to the Startup_Loader (canvas-first-ui task 36.1,
 * Req 44.4, 44.9; design §38), called from `sandbox-view.js`:
 * - `app` once the page is bound and its custom elements are defined (`reportApp`);
 * - `worker` and `kernel` through the hooks `initWasm` takes (`bootHooks`), so `src/sim/`
 *   never imports a page module;
 * - `scene` once the boot load has mirrored its scene (`reportScene`), on either boot path;
 * - `frame` from the render loop after a drawn frame with atoms, once the orbital layer's
 *   renderer is built or `ORBITAL_WAIT_MS` has passed since the scene (`reportFrame`). After
 *   Page_Ready (or a failure) a frame report costs one boolean test.
 * @module pages/sandbox/sandboxBootReport
 */
import { bootDone, bootFail, bootSettled } from '#pages/sandbox/sandboxBoot.js';
import { lastView } from '#sim/renderPick.js';
import { loadedSceneId } from '#sim/experiments.js';

/** The longest the first frame waits for the orbital layer's renderer after the scene (ms). */
export const ORBITAL_WAIT_MS = 2000;
/** The custom elements the shell needs before `app` is done. */
export const APP_TAGS = Object.freeze([
  'app-toolbar',
  'floating-panel',
  'developer-drawer',
  'lab-gallery',
  'lab-picker',
]);
/** The `initWasm` hooks: `worker` and `kernel` done, or the stage that failed. */
export const bootHooks = Object.freeze({ onStage: bootDone, onFail: bootFail });

let sceneAt = -1;
let clouds = false;
let settled = false;

/** Report `app`: the page bound, and the shell's custom elements defined. */
export function reportApp() {
  const missing = APP_TAGS.filter((t) => !customElements.get(t));
  if (missing.length) bootFail('app', `not defined: ${missing.join(', ')}`);
  else bootDone('app');
}

/**
 * Note when the orbital layer's renderer is built (or failed to build).
 * @param {{ ready(): Promise<unknown> } | null} layer
 */
export function watchOrbitals(layer) {
  const settle = () => void (clouds = true);
  if (layer) layer.ready().then(settle, settle);
  else settle();
}

/**
 * Report `scene` once `load` (the boot `loadPreset`) has loaded a scene; with no `load` the
 * scene is already in place (the rehydrate path).
 * @param {Promise<unknown>} [load]
 */
export function reportScene(load) {
  const ok = () => {
    sceneAt = performance.now();
    bootDone('scene');
  };
  if (!load) return ok();
  load.then(
    () => (loadedSceneId() ? ok() : bootFail('scene', 'the boot scene did not load')),
    (e) => bootFail('scene', e?.message ?? e),
  );
}

/** Report `frame` after a drawn frame (the render loop, after `renderFrame()`). */
export function reportFrame() {
  if (settled || sceneAt < 0 || !(lastView()?.atoms.length > 0)) return;
  if (!clouds && performance.now() - sceneAt < ORBITAL_WAIT_MS) return;
  bootDone('frame');
  settled = bootSettled();
}
