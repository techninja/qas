/**
 * Sandbox page bootstrap — canvas resize, RAF loop.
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
import { initWasm, wasmReady, rehydrateWasm } from '#sim/wasmBridge.js';
import { initPhysicsDebug } from '#sim/physicsDebug.js';
import { debugDumpBonds } from '#sim/wasmBridge.js';
import { PHYSICS_DEBUG_AUTOSTART } from '/debug-config.js';

console.log('[qas] sandbox-view.js module parsed');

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

let raf = null;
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
    stepPhysics(c.width, c.height);
    renderSimulation();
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
  raf = requestAnimationFrame(loop);
}

document.addEventListener('DOMContentLoaded', () => {
  console.log('[qas] DOMContentLoaded');
  resizeCanvases();
  renderMoleculeCatalog();
  updateThermalBathUI();
  bindEvents();
  loadPreset('hf_water');
  initWasm(() => {
    console.info('[qas] Wasm ready —', SimState.atoms.length, 'atoms pending rehydrate');
    // If loadPreset resolved before Wasm was ready, atoms exist but were never
    // registered — rehydrate now. If loadPreset hasn't resolved yet, it will
    // call rehydrateWasm() itself at the end of loadClassicExperiment.
    if (SimState.atoms.length > 0) rehydrateWasm();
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
