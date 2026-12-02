/**
 * Sandbox field events — canvas pointer, sliders, spawn, spark.
 *
 * Split by responsibility: pointer selection (`sandboxFieldPointer.js`),
 * slingshot aim and drag (`sandboxFieldAim.js`), sliders
 * (`sandboxFieldSliders.js`), cluster selection (`sandboxFieldCluster.js`)
 * and launch units (`sandboxFieldUnits.js`). This module binds them and the
 * spawn buttons, exports the spark handler the toolbar runs, and re-exports
 * the helpers other modules import.
 * @module pages/sandbox/sandboxEventsField
 */

import SimState from '#store/SimState.js';
import { addReactionLog } from '#sim/bondManager.js';
import { openElementPicker, spawnAt } from '#sim/elementPicker.js';
import { ELEMENTS } from '#data/elements.js';
import { wasmFireIgnition } from '#sim/wasmBridge.js';
import { bindPointerEvents } from '#pages/sandbox/sandboxFieldPointer.js';
import { bindFieldSliders } from '#pages/sandbox/sandboxFieldSliders.js';
export { refreshMoleculeSelection } from '#pages/sandbox/sandboxFieldCluster.js';
export { _speedToEv, _formatSpeed, _formatEv } from '#pages/sandbox/sandboxFieldUnits.js';

/** Element dropdown and the spawn / picker buttons. */
function bindSpawn() {
  const elSelect = document.getElementById('spawnElementSelect');
  if (elSelect) {
    Object.values(ELEMENTS).forEach((e) => {
      const opt = document.createElement('option');
      opt.value = e.symbol;
      opt.textContent = `${e.symbol} — ${e.name}`;
      elSelect.appendChild(opt);
    });
  }

  document.getElementById('btnSpawnSelected')?.addEventListener('click', () => {
    const sym = elSelect?.value;
    const charge = parseInt(document.getElementById('spawnChargeSelect')?.value ?? '0', 10);
    if (!sym) return;
    const canvas = document.getElementById('simCanvas');
    const cx = (canvas?.width ?? 600) * 0.5 + (Math.random() - 0.5) * 80;
    const cy = (canvas?.height ?? 400) * 0.5 + (Math.random() - 0.5) * 60;
    spawnAt(sym, cx, cy, charge);
  });

  document.getElementById('btnOpenPicker')?.addEventListener('click', openElementPicker);
}

/**
 * Spark (the toolbar's spark action): fire the scene ignition in the worker
 * and draw a wavefront at the canvas centre.
 * @param {any} [sim] - The sim canvas.
 */
export function fireSpark(sim = document.getElementById('simCanvas')) {
  const ign = SimState.currentIgnition;
  // The worker fires the scene's own ignition at the next frame boundary,
  // or a discharge spark at the box centre when no catalog scene is loaded.
  wasmFireIgnition().then((kind) => {
    if (kind === 'ignition') {
      addReactionLog(
        `Injected ${ign?.mode || 'discharge'} (${ign?.energy_kj ?? '?'} kJ/mol).`,
        0,
        'Activation',
      );
    } else if (kind === 'spark') {
      addReactionLog('Injected Activation Spark (Eₐ).', 0, 'Activation');
    }
  });
  SimState.waves.push({
    x: (sim?.width ?? 720) * 0.5,
    y: (sim?.height ?? 460) * 0.5,
    r: 8,
    maxR: 110,
    alpha: 0.85,
    color: '#f59e0b',
  });
}

export function bindFieldEvents() {
  const sim = document.getElementById('simCanvas');
  bindPointerEvents(sim);
  bindFieldSliders();
  bindSpawn();
}
