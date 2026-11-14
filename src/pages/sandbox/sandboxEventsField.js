/**
 * Sandbox field events — canvas pointer, presets, experiments, spark.
 * @module pages/sandbox/sandboxEventsField
 */

import SimState from '#store/SimState.js';
import { addReactionLog } from '#sim/bondManager.js';
import { checkAndRunActivatedReactions } from '#sim/reactions.js';
import { loadPreset } from '#sim/presets.js';
import { loadClassicExperiment } from '#sim/experiments.js';
import { updateInspectorUI } from '#sim/ui.js';

export function bindFieldEvents() {
  const sim = document.getElementById('simCanvas');
  function coords(e) {
    const r = sim.getBoundingClientRect(),
      cx = e.touches ? e.touches[0].clientX : e.clientX,
      cy = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: cx - r.left, y: cy - r.top };
  }
  sim.addEventListener('pointerdown', (e) => {
    const p = coords(e);
    SimState.pointerX = p.x;
    SimState.pointerY = p.y;
    let pick = null,
      min = 48;
    for (const a of SimState.atoms) {
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d < min) {
        min = d;
        pick = a;
      }
    }
    if (pick) {
      SimState.selectedAtomId = pick.id;
      SimState.draggingAtomId = pick.id;
      updateInspectorUI();
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (!SimState.draggingAtomId) return;
    const p = coords(e);
    SimState.pointerX = p.x;
    SimState.pointerY = p.y;
  });
  window.addEventListener('pointerup', () => {
    SimState.draggingAtomId = null;
  });

  document
    .querySelectorAll('.preset-btn')
    .forEach((b) => b.addEventListener('click', () => loadPreset(b.dataset.preset)));
  document
    .querySelectorAll('.exp-btn')
    .forEach((b) => b.addEventListener('click', () => loadClassicExperiment(b.dataset.exp)));

  document.getElementById('btnSparkIgnition').addEventListener('click', () => {
    if (!checkAndRunActivatedReactions(true)) {
      const cx = sim.width * 0.5,
        cy = sim.height * 0.5;
      SimState.atoms.forEach((a) => {
        if (a.symbol === 'Ar') return;
        a.vx += (cx - a.x) * 0.035 + (Math.random() - 0.5) * 2.5;
        a.vy += (cy - a.y) * 0.035 + (Math.random() - 0.5) * 2.5;
      });
      SimState.waves.push({ x: cx, y: cy, r: 8, maxR: 110, alpha: 0.85, color: '#f59e0b' });
      addReactionLog('Injected Activation Spark (Eₐ).', 0, 'Activation');
    }
  });
}
