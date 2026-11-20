/**
 * Sandbox field events — canvas pointer, presets, experiments, spark.
 *
 * Interaction model:
 *   pointerdown  → select nearest atom/molecule (no movement yet)
 *   pointermove  → once past DRAG_THRESHOLD, enter AIM mode:
 *                  sim slows to AIM_TIME_SCALE, aim arrow drawn by renderer
 *   pointerup    → fire impulse; restore timeScale
 *
 * Energy model:
 *   A fixed aim circle of radius AIM_RADIUS_PX is drawn around the cluster CoM.
 *   Dragging to the edge = SimState.launchMaxSpeedPmFs pm/fs launch speed.
 *   Log scale within that circle: v(frac) = exp(frac × ln(maxSpeed+1)) − 1 pm/fs.
 *   Displayed energy = ½mv² in eV for the actual cluster mass — so Ar shows
 *   40× more eV than H at the same drag distance (same speed, more mass).
 *   Slingshot convention: drag direction reversed for fire vector.
 *
 * @module pages/sandbox/sandboxEventsField
 */

import SimState from '#store/SimState.js';
import { addReactionLog } from '#sim/bondManager.js';
import { updateInspectorUI } from '#sim/ui.js';
import { openElementPicker, spawnAt } from '#sim/elementPicker.js';
import { ELEMENTS } from '#data/elements.js';
import { sx, sy, pxToPm } from '#utils/coords.js';
import { wasmAddImpulse, wasmSpark, wasmInjectEnergy, wasmSetDrag, wasmSetBath, wasmSetGamma } from '#sim/wasmBridge.js';

const DOUBLE_TAP_MS  = 300;
const DRAG_THRESHOLD = 8;    // px before tap becomes aim
const AIM_TIME_SCALE = 0.08; // sim speed while aiming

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

/** Screen-space center of mass for a set of atom ids. */
function clusterCoMPx(ids) {
  const ppm  = SimState.pxPerPm;
  const dw   = SimState.domainW ?? 2000;
  const dh   = SimState.domainH ?? 1200;
  const canvas = document.getElementById('simCanvas');
  const offX = canvas ? (canvas.width  - dw * ppm) * 0.5 : 0;
  const offY = canvas ? (canvas.height - dh * ppm) * 0.5 : 0;
  let wx = 0, wy = 0, totalM = 0;
  for (const id of ids) {
    const a = SimState.atoms.find((x) => x.id === id);
    if (!a) continue;
    wx += (a.x * ppm + offX) * a.mass;
    wy += (a.y * ppm + offY) * a.mass;
    totalM += a.mass;
  }
  return totalM > 0 ? { x: wx / totalM, y: wy / totalM } : { x: 0, y: 0 };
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

/**
 * Compute aim radius in px — fixed visual circle, always reachable from center.
 * Capped so it fits even on small canvases.
 */
function aimRadiusPx() {
  const canvas = document.getElementById('simCanvas');
  if (!canvas) return 120;
  return Math.min(140, Math.min(canvas.width, canvas.height) * 0.32);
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
    const ppm  = SimState.pxPerPm;
    const dw   = SimState.domainW ?? 2000;
    const dh   = SimState.domainH ?? 1200;
    const offX = (sim.width  - dw * ppm) * 0.5;
    const offY = (sim.height - dh * ppm) * 0.5;
    let pick = null, min = maxDist;
    for (const a of SimState.atoms) {
      const d = Math.hypot(a.x * ppm + offX - p.x, a.y * ppm + offY - p.y);
      if (d < min) { min = d; pick = a; }
    }
    return pick;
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
      SimState.selectedMoleculeIds.clear();
      SimState.selectedAtomId = pick.id;
    }

    SimState.aimState = null;
    SimState.draggingAtomId = null;
    updateInspectorUI();
  });

  sim.addEventListener('pointermove', (e) => {
    if (!tapDownPos || SimState.selectedAtomId === null) return;
    const p = coords(e);

    const ids = SimState.selectedMoleculeIds.size > 1
      ? SimState.selectedMoleculeIds
      : new Set([SimState.selectedAtomId]);
    const com = clusterCoMPx(ids);
    const rPx = aimRadiusPx();

    // Drag vector from CoM (not from tapDownPos) — circle is always centered on atom
    const dvx = p.x - com.x;
    const dvy = p.y - com.y;
    const lenFromCom = Math.hypot(dvx, dvy);

    if (!aiming && lenFromCom > DRAG_THRESHOLD) {
      aiming = true;
      SimState.timeScale = AIM_TIME_SCALE;
    }

    if (aiming) {
      // Clamp drag to aim circle boundary so energy is bounded
      const clampedLen = Math.min(lenFromCom, rPx);
      const ux = lenFromCom > 0 ? dvx / lenFromCom : 1;
      const uy = lenFromCom > 0 ? dvy / lenFromCom : 0;
      SimState.aimState = {
        ids,
        comPx: com,
        // curPx is the clamped drag point (for arrow tail display)
        curPx: { x: com.x + ux * clampedLen, y: com.y + uy * clampedLen },
        radiusPx: rPx,
        frac: clampedLen / rPx,
      };
    } else if (SimState.selectedMoleculeIds.size <= 1) {
      // Single atom direct drag — sync position into Wasm
      // Convert canvas px → domain pm (account for domain centering offset)
      const atom = SimState.atoms.find((a) => a.id === SimState.selectedAtomId);
      if (atom) {
        const ppm  = SimState.pxPerPm;
        const dw   = SimState.domainW ?? 2000;
        const dh   = SimState.domainH ?? 1200;
        const offX = (sim.width  - dw * ppm) * 0.5;
        const offY = (sim.height - dh * ppm) * 0.5;
        const xPm  = (p.x - offX) / ppm;
        const yPm  = (p.y - offY) / ppm;
        wasmSetDrag(atom.id, xPm, yPm);
        SimState.draggingAtomId = atom.id;
      }
    }
  });

  sim.addEventListener('pointerup', (e) => {
    sim.releasePointerCapture(e.pointerId);
    SimState.timeScale = 1.0;

    if (aiming && SimState.aimState) {
      const { ids, comPx, curPx, frac } = SimState.aimState;

      if (frac > 0.01) {
        // Log-scale speed: 0→1 maps 0→launchMaxSpeedPmFs pm/fs
        const maxV = SimState.launchMaxSpeedPmFs;
        const speed = Math.exp(frac * Math.log(maxV + 1)) - 1; // pm/fs

        // Slingshot: fire direction is OPPOSITE to drag direction from CoM
        const dvx = curPx.x - comPx.x;
        const dvy = curPx.y - comPx.y;
        const len = Math.hypot(dvx, dvy);
        if (len > 0) {
          const ux = -dvx / len;
          const uy = -dvy / len;
          for (const id of ids) {
            wasmAddImpulse(id, ux * speed, uy * speed);
          }
        }
      }
    }

    aiming = false;
    tapDownPos = null;
    SimState.aimState = null;
    SimState.draggingAtomId = null;
    wasmSetDrag(-1, 0, 0);
  });

  sim.addEventListener('pointercancel', () => {
    SimState.timeScale = 1.0;
    SimState.aimState = null;
    SimState.draggingAtomId = null;
    wasmSetDrag(-1, 0, 0);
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
      wasmSetBath(SimState.bathTemp, SimState.morseScale);
    });
  }

  // Friction γ slider — log scale: v=0→0.001 fs⁻¹, v=14→0.05, v=75→0.30, v=100→0.60
  // gamma = 10^(-3 + v * 3.78 / 100)
  const sliderGamma = document.getElementById('sliderGamma');
  const labelGamma  = document.getElementById('labelGamma');
  const gammaFromSlider = (v) => Math.pow(10, -3 + v * 3.78 / 100);
  const sliderFromGamma = (g) => Math.round((Math.log10(g) + 3) / 3.78 * 100);
  if (sliderGamma) {
    const updateGamma = () => {
      const g = gammaFromSlider(Number(sliderGamma.value));
      SimState.gamma = g;
      wasmSetGamma(g);
      const tau = 1 / g;
      labelGamma.textContent = `${g < 0.1 ? g.toFixed(3) : g.toFixed(2)} fs⁻¹ (τ=${tau < 10 ? tau.toFixed(1) : Math.round(tau)}fs)`;
    };
    sliderGamma.addEventListener('input', updateGamma);
    // Don't call updateGamma() here — scene load sets gamma via loadScene.
    // Only sync the label display.
    (() => {
      const g = gammaFromSlider(Number(sliderGamma.value));
      SimState.gamma = g;
      const tau = 1 / g;
      labelGamma.textContent = `${g < 0.1 ? g.toFixed(3) : g.toFixed(2)} fs⁻¹ (τ=${tau < 10 ? tau.toFixed(1) : Math.round(tau)}fs)`;
    })();
  }

  // Sync slider position when preset changes gamma
  document.addEventListener('preset-loaded', () => {
    if (sliderGamma) {
      sliderGamma.value = sliderFromGamma(SimState.gamma);
      const g = SimState.gamma;
      const tau = 1 / g;
      labelGamma.textContent = `${g < 0.1 ? g.toFixed(3) : g.toFixed(2)} fs⁻¹ (τ=${tau < 10 ? tau.toFixed(1) : Math.round(tau)}fs)`;
    }
  });

  // Launch speed slider — 6 decades: ~2meV nudge (H) → ~2GeV cosmic ray
  // spd = 10^(-0.21 + v*6/100) pm/fs  (shifted +0.15 from previous to double energy at every point)
  // v=0: 0.62 pm/fs (H: 2meV)  v=33: 62 pm/fs (H: 20eV)  v=67: 6200 pm/fs (H: 200keV)  v=100: 617k pm/fs (H: 2GeV)
  const sliderLaunch = document.getElementById('sliderLaunchEnergy');
  const labelLaunch  = document.getElementById('labelLaunchEnergy');
  if (sliderLaunch) {
    const updateLaunch = () => {
      const v = Number(sliderLaunch.value);
      const spd = Math.pow(10, -0.21 + v * 6 / 100);
      SimState.launchMaxSpeedPmFs = spd;
      const evH = _speedToEv(spd, 1);
      labelLaunch.textContent = `${_formatSpeed(spd)} · H:${_formatEv(evH)}`;
    };
    sliderLaunch.addEventListener('input', updateLaunch);
    updateLaunch();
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
    const ign = SimState.currentIgnition;
    const cxPm = (SimState.domainW ?? 2000) * 0.5;
    const cyPm = (SimState.domainH ?? 1200) * 0.5;
    if (ign?.mode && ign.mode !== 'discharge') {
      wasmInjectEnergy(ign.mode, ign.el_a ?? null, ign.el_b ?? null, ign.energy_kj ?? 0);
      addReactionLog(`Injected ${ign.mode} (${ign.energy_kj ?? '?'} kJ/mol).`, 0, 'Activation');
    } else {
      wasmSpark(cxPm, cyPm);
      addReactionLog('Injected Activation Spark (Eₐ).', 0, 'Activation');
    }
    SimState.waves.push({ x: sim.width*0.5, y: sim.height*0.5, r: 8, maxR: 110, alpha: 0.85, color: '#f59e0b' });
  });
}

/** ½mv² in eV. mass in u, speed in pm/fs. 1 u·(pm/fs)² = 1 kJ/mol = 0.010364 eV */
export function _speedToEv(speedPmFs, massU) {
  return 0.5 * massU * speedPmFs * speedPmFs * 0.010364;
}

/** Format speed in pm/fs with fraction-of-c annotation. */
export function _formatSpeed(v) {
  const c = 299.792; // pm/fs
  const frac = v / c;
  if (frac >= 100)  return `${(frac).toFixed(0)}c`;
  if (frac >= 1)    return `${frac.toFixed(frac >= 10 ? 0 : 1)}c`;
  if (frac >= 0.01) return `${(frac * 100).toFixed(frac >= 0.1 ? 1 : 2)}%c`;
  if (v >= 1)       return `${v.toFixed(2)} pm/fs`;
  return                   `${(v * 1000).toFixed(1)} fm/fs`;
}

/** Format eV value with appropriate unit prefix. */
export function _formatEv(ev) {
  if (ev < 0.001)  return `${(ev * 1e6).toFixed(0)} μeV`;
  if (ev < 1)      return `${(ev * 1000).toFixed(1)} meV`;
  if (ev < 1000)   return `${ev < 10 ? ev.toFixed(2) : ev.toFixed(0)} eV`;
  if (ev < 1e6)    return `${(ev / 1000).toFixed(ev < 1e4 ? 2 : 0)} keV`;
  return               `${(ev / 1e6).toFixed(2)} MeV`;
}
