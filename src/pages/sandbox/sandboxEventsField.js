/**
 * Sandbox field events — canvas pointer, presets, experiments, spark.
 *
 * Interaction model:
 *   pointerdown  → select nearest atom/molecule (tap = select, no immediate drag)
 *   pointermove  → once past DRAG_THRESHOLD, enter AIM mode:
 *                  sim slows to timeScale=AIM_TIME_SCALE, aim arrow drawn by renderer
 *   pointerup    → if aiming: fire impulse proportional to aim vector; restore timeScale
 *                  if no drag: confirm selection only
 *
 * @module pages/sandbox/sandboxEventsField
 */

import SimState from '#store/SimState.js';
import { addReactionLog } from '#sim/bondManager.js';
import { updateInspectorUI } from '#sim/ui.js';
import { openElementPicker, spawnAt } from '#sim/elementPicker.js';
import { ELEMENTS } from '#data/elements.js';
import { sx, sy, pxToPm } from '#utils/coords.js';

const DOUBLE_TAP_MS    = 300;
const DRAG_THRESHOLD   = 8;   // px before tap becomes aim
const AIM_TIME_SCALE   = 0.08; // sim speed while aiming (≈8% realtime)

// Max launch energy in kJ/mol — maps to full arrow length (canvas diagonal)
// 1 kJ/mol ≈ 0.01036 eV/molecule; we display in eV for single-particle feel
const MAX_LAUNCH_KJ    = 8000; // ~83 eV — well above bond dissociation, below nuclear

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
    let pick = null, min = maxDist;
    for (const a of SimState.atoms) {
      const d = Math.hypot(sx(a.x) - p.x, sy(a.y) - p.y);
      if (d < min) { min = d; pick = a; }
    }
    return pick;
  }

  /** Total mass of a set of atom ids (u). */
  function clusterMass(ids) {
    let m = 0;
    for (const id of ids) {
      const a = SimState.atoms.find((x) => x.id === id);
      if (a) m += a.mass;
    }
    return Math.max(1, m);
  }

  let tapDownPos = null;
  let aiming = false;

  sim.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sim.setPointerCapture(e.pointerId);
    const p = coords(e);
    tapDownPos = p;
    aiming = false;

    // Shift+click: spawn armed element at cursor
    if (e.shiftKey) {
      const sym = document.getElementById('spawnElementSelect')?.value;
      const charge = parseInt(document.getElementById('spawnChargeSelect')?.value ?? '0', 10);
      if (sym) spawnAt(sym, p.x, p.y, charge);
      return;
    }

    const pick = nearestAtom(p);
    if (!pick) {
      SimState.selectedMoleculeIds.clear();
      SimState.selectedAtomId = null;
      SimState.aimState = null;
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
      // Double-tap bonded → select individual atom within molecule
      SimState.selectedMoleculeIds.clear();
      SimState.selectedAtomId = pick.id;
    } else if (isBonded) {
      // Single tap bonded → select whole molecule
      SimState.selectedMoleculeIds = ids;
      SimState.selectedAtomId = pick.id;
    } else {
      // Lone atom
      SimState.selectedMoleculeIds.clear();
      SimState.selectedAtomId = pick.id;
    }

    // Clear any previous aim
    SimState.aimState = null;
    SimState.draggingAtomId = null;
    updateInspectorUI();
  });

  sim.addEventListener('pointermove', (e) => {
    if (!tapDownPos || SimState.selectedAtomId === null) return;
    const p = coords(e);
    const moved = Math.hypot(p.x - tapDownPos.x, p.y - tapDownPos.y);

    if (!aiming && moved > DRAG_THRESHOLD) {
      aiming = true;
      SimState.timeScale = AIM_TIME_SCALE;
    }

    if (aiming) {
      const ids = SimState.selectedMoleculeIds.size > 1
        ? SimState.selectedMoleculeIds
        : new Set([SimState.selectedAtomId]);
      SimState.aimState = {
        ids,
        startPx: tapDownPos,
        curPx: p,
      };
    }
  });

  sim.addEventListener('pointerup', (e) => {
    sim.releasePointerCapture(e.pointerId);
    SimState.timeScale = 1.0;

    if (aiming && SimState.aimState) {
      const { ids, startPx, curPx } = SimState.aimState;

      // Aim vector: from release point BACK to start (slingshot convention —
      // drag right → fires left; more intuitive for "pull back and release")
      const dvx = startPx.x - curPx.x; // px
      const dvy = startPx.y - curPx.y;
      const lenPx = Math.hypot(dvx, dvy);

      if (lenPx > 2) {
        const canvas = document.getElementById('simCanvas');
        const diagPx = Math.hypot(canvas.width, canvas.height);

        // Log-scale energy: 0→1 fraction of canvas diagonal maps 1→MAX_LAUNCH_KJ
        const frac = Math.min(1, lenPx / (diagPx * 0.5));
        const launchKJ = Math.exp(frac * Math.log(MAX_LAUNCH_KJ)); // 1..MAX_LAUNCH_KJ kJ/mol

        // KE = ½mv² → v = sqrt(2·KE/m)  (pm/fs, u, kJ/mol)
        // R_GAS not needed here — KE in kJ/mol, mass in u, v in pm/fs
        // 1 kJ/mol / 1 u = 1 pm²/fs² (unit system is consistent)
        const totalMass = clusterMass(ids);
        const speed = Math.sqrt(2 * launchKJ / totalMass); // pm/fs for whole cluster CoM

        const ux = dvx / lenPx, uy = dvy / lenPx;

        for (const id of ids) {
          const a = SimState.atoms.find((x) => x.id === id);
          if (!a) continue;
          // Each atom gets the same velocity impulse (rigid-body approximation for throw)
          a.vx += ux * speed;
          a.vy += uy * speed;
        }
      }
    }

    aiming = false;
    tapDownPos = null;
    SimState.aimState = null;
    SimState.draggingAtomId = null;
  });

  // Cancel aim on pointer leave
  sim.addEventListener('pointercancel', () => {
    SimState.timeScale = 1.0;
    SimState.aimState = null;
    SimState.draggingAtomId = null;
    aiming = false;
    tapDownPos = null;
  });

  // morseScale slider
  const sliderMorse = document.getElementById('sliderMorseScale');
  const labelMorse = document.getElementById('labelMorseScale');
  if (sliderMorse) {
    sliderMorse.addEventListener('input', () => {
      const v = Number(sliderMorse.value);
      SimState.morseScale = v * 0.0000178;
      labelMorse.textContent = `×${(v / 18).toFixed(2)}`;
    });
  }

  // Populate element dropdown
  const elSelect = document.getElementById('spawnElementSelect');
  if (elSelect) {
    Object.values(ELEMENTS).forEach((e) => {
      const opt = document.createElement('option');
      opt.value = e.symbol;
      opt.textContent = `${e.symbol} — ${e.name}`;
      elSelect.appendChild(opt);
    });
  }

  // Spawn button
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

  document.getElementById('btnSparkIgnition').addEventListener('click', () => {
    const cx = pxToPm(sim.width * 0.5),
      cy = pxToPm(sim.height * 0.5);
    SimState.atoms.forEach((a) => {
      if (a.symbol === 'Ar') return;
      a.vx += (cx - a.x) * 0.035 + (Math.random() - 0.5) * (2.5 / SimState.pxPerPm);
      a.vy += (cy - a.y) * 0.035 + (Math.random() - 0.5) * (2.5 / SimState.pxPerPm);
    });
    SimState.waves.push({ x: sx(cx), y: sy(cy), r: 8, maxR: 110, alpha: 0.85, color: '#f59e0b' });
    addReactionLog('Injected Activation Spark (Eₐ).', 0, 'Activation');
  });
}
