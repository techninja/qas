/**
 * Sandbox page bootstrap — canvas resize, render loop (rAF). The sim runs in
 * the Sim_Worker on its own loop; this page only renders snapshots.
 * @module pages/sandbox/sandbox-view
 */

import SimState from '#store/SimState.js';
import { stepPhysics } from '#sim/physics.js';
import { renderSimulation } from '#sim/renderer.js';
import { renderQuarkInspector, renderMorseCurve } from '#sim/inspectors.js';
import { loadPreset } from '#sim/presets.js';
import { updateThermalBathUI } from '#sim/uiReadouts.js';
import { renderMoleculeCatalog, renderActiveMoleculesPanel } from '#sim/ui.js';
import { bindEvents } from '#pages/sandbox/sandboxEvents.js';
import { initWasm, rehydrateWasm, noteRenderFrame } from '#sim/wasmBridge.js';
import { initPhysicsDebug } from '#sim/physicsDebug.js';
import { debugDumpBonds } from '#sim/wasmBridge.js';
import { PHYSICS_DEBUG_AUTOSTART } from '/debug-config.js';
import { resetExperiment, loadedSceneId } from '#sim/experiments.js';
import '#molecules/physics-controls/index.js';
import '#molecules/thermo-readout/index.js';
import '#molecules/thermo-plot/index.js';
import '#molecules/sim-hud/index.js';

console.log('[qas] sandbox-view.js module parsed');

/**
 * Mount the kernel controls, Observables readout and T/E_tot plot into
 * #physicsPanel (Req 14.1–14.7). Each element reads the Wasm bridge itself.
 */
function mountPhysicsPanel() {
  const panel = document.getElementById('physicsPanel');
  if (!panel || panel.childElementCount) return;
  const left = document.createElement('div');
  left.className = 'flex flex-col gap-2';
  left.append(document.createElement('thermo-readout'), document.createElement('physics-controls'));
  const plot = document.createElement('thermo-plot');
  plot.title = 'Temperature (red, left axis) and total energy (blue, right axis)';
  panel.append(left, plot);
  const cont = document.getElementById('canvasContainer');
  if (cont && !cont.querySelector('sim-hud')) cont.append(document.createElement('sim-hud'));
}

/** Reset reloads the scene by Scene_Catalog id with its catalog seed (Req 14.9). */
function bindReset() {
  document.getElementById('btnResetScene')?.addEventListener('click', () => {
    if (!resetExperiment()) console.warn('[qas] reset: no catalog scene loaded');
  });
}

function resizeCanvases() {
  const cont = document.getElementById('canvasContainer'),
    sim = document.getElementById('simCanvas');
  if (cont && sim) {
    sim.width = cont.clientWidth || 720;
    sim.height = cont.clientHeight || 460;
    console.log('[qas] simCanvas sized:', sim.width, 'x', sim.height);
  } else {
    console.warn('[qas] resizeCanvases: missing cont or sim', { cont, sim });
  }
  const qc = document.getElementById('quarkCanvas');
  if (qc?.parentElement) {
    qc.width = qc.parentElement.clientWidth || 300;
    qc.height = qc.parentElement.clientHeight || 176;
  }
  const mc = document.getElementById('morseCanvas');
  if (mc?.parentElement) {
    mc.width = mc.parentElement.clientWidth || 300;
    mc.height = mc.parentElement.clientHeight || 192;
  }
}

let _firstTick = true;
let _histogramTick = 0;
const _badge = () => document.getElementById('speedBadge');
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
    renderSimulation();
    noteRenderFrame();
    renderQuarkInspector();
    renderMorseCurve();

    // Update species histogram every 30 frames (~0.5s at 60fps) — smooth enough
    // to track reactions without thrashing the DOM every frame.
    if (++_histogramTick >= 30) {
      _histogramTick = 0;
      renderActiveMoleculesPanel();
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
  renderMoleculeCatalog();
  updateThermalBathUI();
  bindEvents();
  bindReset();
  mountPhysicsPanel();
  loadPreset('hf_water');
  initWasm(() => {
    console.info('[qas] Wasm ready —', SimState.atoms.length, 'atoms pending rehydrate');
    // If loadPreset resolved before Wasm was ready, atoms exist but were never
    // registered — rehydrate now. If loadPreset hasn't resolved yet, it will
    // call rehydrateWasm() itself at the end of loadClassicExperiment.
    if (SimState.atoms.length > 0) rehydrateWasm();
    // The boot preset bails out while Wasm is loading; load it now so the
    // field starts with a catalog scene that Reset can return to.
    else if (!loadedSceneId()) loadPreset('hf_water');
  });
  initPhysicsDebug(PHYSICS_DEBUG_AUTOSTART);
  // Shift+B: dump current Wasm bond list
  window.addEventListener('keydown', (e) => {
    if (e.shiftKey && e.key === 'B') debugDumpBonds();
  });
  console.log('[qas] boot: atoms:', SimState.atoms.length, '| bonds:', SimState.bonds.length);
  loop();
  window.addEventListener('resize', resizeCanvases);
});
