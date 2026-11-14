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
import { openElementPicker } from '#sim/elementPicker.js';

const DOUBLE_TAP_MS = 300;
const DRAG_THRESHOLD = 6; // px movement before a tap becomes a drag

/** Walk bonds to collect all atom ids in the same connected cluster as `startId`. */
function clusterIds(startId) {
  const visited = new Set([startId]);
  const queue = [startId];
  while (queue.length) {
    const id = queue.shift();
    for (const b of SimState.bonds) {
      const other = b.a === id ? b.b : b.b === id ? b.a : null;
      if (other !== null && !visited.has(other)) {
        visited.add(other);
        queue.push(other);
      }
    }
  }
  return visited;
}

/** Refresh selectedMoleculeIds from current bond graph — called each frame by renderer. */
export function refreshMoleculeSelection() {
  if (!SimState.selectedMoleculeIds.size) return;
  const anchor = SimState.selectedAtomId;
  if (anchor == null) return;
  const fresh = clusterIds(anchor);
  // if anchor is now isolated, collapse to single-atom selection
  if (fresh.size === 1) SimState.selectedMoleculeIds.clear();
  else SimState.selectedMoleculeIds = fresh;
}

export function bindFieldEvents() {
  const sim = document.getElementById('simCanvas');

  function coords(e) {
    const r = sim.getBoundingClientRect(),
      cx = e.touches ? e.touches[0].clientX : e.clientX,
      cy = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: cx - r.left, y: cy - r.top };
  }

  function nearestAtom(p, maxDist = 48) {
    let pick = null,
      min = maxDist;
    for (const a of SimState.atoms) {
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d < min) {
        min = d;
        pick = a;
      }
    }
    return pick;
  }

  let tapDownPos = null;
  let lastPointerPos = null;
  let pointerVel = { x: 0, y: 0 };

  sim.addEventListener('pointerdown', (e) => {
    const p = coords(e);
    SimState.pointerX = p.x;
    SimState.pointerY = p.y;
    tapDownPos = p;
    const pick = nearestAtom(p);
    if (!pick) {
      SimState.selectedMoleculeIds.clear();
      return;
    }

    const now = Date.now();
    const isDoubleTap =
      pick.id === SimState.lastTapAtomId && now - SimState.lastTapTime < DOUBLE_TAP_MS;
    SimState.lastTapAtomId = pick.id;
    SimState.lastTapTime = now;

    const ids = clusterIds(pick.id);
    const isBonded = ids.size > 1;

    if (isDoubleTap && isBonded) {
      SimState.selectedMoleculeIds.clear();
      SimState.selectedAtomId = pick.id;
      SimState.draggingAtomId = pick.id;
    } else if (isBonded) {
      SimState.selectedMoleculeIds = ids;
      SimState.selectedAtomId = pick.id;
      SimState.draggingAtomId = null; // wait for movement past threshold
    } else {
      SimState.selectedMoleculeIds.clear();
      SimState.selectedAtomId = pick.id;
      SimState.draggingAtomId = null; // wait for movement past threshold
    }
    updateInspectorUI();
  });

  window.addEventListener('pointermove', (e) => {
    const p = coords(e);
    if (lastPointerPos) {
      pointerVel.x = p.x - lastPointerPos.x;
      pointerVel.y = p.y - lastPointerPos.y;
    }
    lastPointerPos = p;
    SimState.pointerX = p.x;
    SimState.pointerY = p.y;
    if (!tapDownPos) return;
    const moved = Math.hypot(p.x - tapDownPos.x, p.y - tapDownPos.y);
    if (moved > DRAG_THRESHOLD && SimState.selectedAtomId !== null)
      SimState.draggingAtomId = SimState.selectedAtomId;
  });

  window.addEventListener('pointerup', () => {
    const THROW_SCALE = 2.0;
    if (SimState.draggingAtomId !== null) {
      const ids =
        SimState.selectedMoleculeIds.size > 1
          ? SimState.selectedMoleculeIds
          : new Set([SimState.draggingAtomId]);
      for (const id of ids) {
        const a = SimState.atoms.find((x) => x.id === id);
        if (a) {
          a.vx += (pointerVel.x * THROW_SCALE) / Math.sqrt(Math.max(1, a.mass));
          a.vy += (pointerVel.y * THROW_SCALE) / Math.sqrt(Math.max(1, a.mass));
        }
      }
    }
    SimState.draggingAtomId = null;
    tapDownPos = null;
    lastPointerPos = null;
    pointerVel = { x: 0, y: 0 };
  });

  // morseScale slider
  const sliderMorse = document.getElementById('sliderMorseScale');
  const labelMorse = document.getElementById('labelMorseScale');
  if (sliderMorse) {
    sliderMorse.addEventListener('input', () => {
      const v = Number(sliderMorse.value);
      SimState.morseScale = v * 0.00001;
      labelMorse.textContent = `×${(v / 18).toFixed(2)}`;
    });
  }

  document.getElementById('btnOpenPicker')?.addEventListener('click', openElementPicker);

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
