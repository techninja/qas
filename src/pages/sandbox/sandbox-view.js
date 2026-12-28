/**
 * Sandbox page bootstrap — canvas resize (ResizeObserver, `sandboxCanvas.js`),
 * the persisted Camera (`ui.view`), event bindings (`sandboxEvents.js`:
 * toolbar, panels, Developer_Drawer, Lab_Gallery, pointer and camera), and
 * the render loop (rAF). The sim runs in the Sim_Worker on its own loop; this
 * page only renders snapshots, and the Energy_Readout refreshes on the
 * snapshot tick. Each frame draws the Canvas_Renderer and the orbital clouds
 * layer behind it (`sandboxOrbitals.js`: WebGPU splats, the splat Canvas
 * fallback, or the canvas glow, task 15.2). HUDs over the canvas mount in
 * `sandboxCanvas.js` (`mountHud`). The sandbox has no page header (task
 * 29.2, Req 39): it collapsed into the toolbar's Brand_Button and About_Sheet
 * (`#organisms/app-toolbar/appToolbarBrand.js`), so #appShell and the canvas
 * take the full viewport height from the first resize and Zoom_Fit on. The boot reports the
 * `app`, `worker`, `kernel`, `scene` and `frame` Boot_Stages to the Startup_Loader
 * (`sandboxBootReport.js`, task 36.1), which shows the page at Page_Ready.
 * @module pages/sandbox/sandbox-view
 */

import SimState from '#store/SimState.js';
import { stepPhysics } from '#sim/physics.js';
import { renderSimulation } from '#sim/renderer.js';
import { renderInspectors } from '#sim/inspectorMolecule.js';
import { loadPreset } from '#sim/presets.js';
import { updateThermalBathUI } from '#sim/uiReadouts.js';
import { renderMoleculeCatalog } from '#sim/ui.js';
import { refreshPanels } from '#pages/sandbox/sandboxPanels.js';
import { bindEvents } from '#pages/sandbox/sandboxEvents.js';
import { initWasm, rehydrateWasm, noteRenderFrame } from '#sim/wasmBridge.js';
import { initPhysicsDebug } from '#sim/physicsDebug.js';
import { debugDumpBonds } from '#sim/wasmBridge.js';
import { PHYSICS_DEBUG_AUTOSTART } from '/debug-config.js';
import { loadedSceneId } from '#sim/experiments.js';
import { persistView, restoreView } from '#pages/sandbox/sandboxViewPersist.js';
import { mountHud, resizeCanvases, watchResize } from '#pages/sandbox/sandboxCanvas.js';
import { mountOrbitals, pageOrbitals } from '#pages/sandbox/sandboxOrbitals.js';
import * as boot from '#pages/sandbox/sandboxBootReport.js';
import { probeFrameStart, probeFrameEnd } from '#pages/sandbox/sandboxDeviceProbe.js';
// The Developer_Drawer mounts physics-controls, thermo-readout and thermo-plot (task 9.6).
import '#organisms/developer-drawer/index.js';
import '#molecules/sim-hud/index.js';
import '#molecules/experiment-chip/experiment-chip.js';
import '#molecules/experiment-details/experiment-details.js';
import '#organisms/lab-picker/lab-picker.js';

console.log('[qas] sandbox-view.js module parsed');

let _firstTick = true;
let _histogramTick = 0;
const _badge = () => document.getElementById('speedBadge');
/** Draw one frame: the orbital clouds layer and the Canvas_Renderer, or the latter alone. */
function renderFrame() {
  const orbitals = pageOrbitals();
  if (orbitals) orbitals.frame();
  else renderSimulation();
}
function loop() {
  const c = document.getElementById('simCanvas');
  if (c) {
    if (_firstTick) {
      console.log(
        '[qas] loop first tick — canvas:',
        c.width,
        'x',
        c.height,
        '| atoms:',
        SimState.atoms.length,
      );
      _firstTick = false;
    }
    // Mirror the newest Sim_Worker snapshot, then draw it. Neither call
    // steps the sim; a slow frame here only skips snapshots.
    stepPhysics(c.width, c.height);
    probeFrameStart();
    renderFrame();
    probeFrameEnd();
    noteRenderFrame();
    boot.reportFrame(); // the `frame` Boot_Stage, then Page_Ready (task 36.1)
    renderInspectors();

    // Update the species histogram and reaction log panels every 30 frames
    // (~0.5s at 60fps) — smooth enough to track reactions without thrashing the DOM.
    if (++_histogramTick >= 30) {
      _histogramTick = 0;
      refreshPanels();
      persistView(); // `ui.view`, written only when the Camera or view changed
    }

    // Slow-motion badge — show when timeScale drops below 0.95
    const badge = _badge();
    if (badge) {
      const ts = SimState.timeScale;
      if (ts < 0.95) {
        badge.textContent = `⏱ ${ts.toFixed(2)}×`;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }
  }
  requestAnimationFrame(loop);
}

document.addEventListener('DOMContentLoaded', () => {
  console.log('[qas] DOMContentLoaded');
  resizeCanvases();
  restoreView();
  renderMoleculeCatalog();
  updateThermalBathUI();
  // Toolbar, panels, drawer, Lab_Gallery, pointer and camera handlers (sandboxEvents.js).
  bindEvents();
  mountHud();
  // behind #simCanvas; the canvas glow draws until a splat renderer is built
  boot.watchOrbitals(mountOrbitals());
  boot.reportApp(); // the `app` Boot_Stage (task 36.1, sandboxBootReport.js)
  loadPreset('hf_water');
  initWasm(() => {
    console.info('[qas] Wasm ready —', SimState.atoms.length, 'atoms pending rehydrate');
    // If loadPreset resolved before Wasm was ready, atoms exist but were never
    // registered — rehydrate now. If loadPreset hasn't resolved yet, it will
    // call rehydrateWasm() itself at the end of loadClassicExperiment.
    if (SimState.atoms.length > 0) rehydrateWasm();
    // The boot preset bails out while Wasm is loading; load it now so the
    // field starts with a catalog scene that Reset can return to.
    else if (!loadedSceneId()) return boot.reportScene(loadPreset('hf_water'));
    boot.reportScene();
  }, boot.bootHooks);
  initPhysicsDebug(PHYSICS_DEBUG_AUTOSTART);
  // Shift+B: dump current Wasm bond list
  window.addEventListener('keydown', (e) => {
    if (e.shiftKey && e.key === 'B') debugDumpBonds();
  });
  console.log('[qas] boot: atoms:', SimState.atoms.length, '| bonds:', SimState.bonds.length);
  loop();
  watchResize(renderFrame);
});
