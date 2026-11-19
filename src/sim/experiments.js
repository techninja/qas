/**
 * Experiment loader — reads unified catalog spec, spawns atoms/bonds, wires ignition.
 * @module sim/experiments
 */

import SimState from '#store/SimState.js';
import { ELEMENTS, BOND_TABLE } from '#data/elements.js';
import { getBondParams } from '#data/bondHelpers.js';
import { createAtom } from '#sim/atomManager.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';
import { resetField } from '#sim/presets.js';
import { updateThermalBathUI } from '#sim/uiReadouts.js';
import { updateExperimentHud } from '#sim/experimentHud.js';
import { kToSlider } from '#utils/thermalDomain.js';
import { rehydrateWasm, wasmReady, wasmSpark } from '#sim/wasmBridge.js';
import { EXPERIMENT_CATALOG, getExperiment } from '#data/experimentCatalog.js';

export { updateExperimentHud } from '#sim/experimentHud.js';

// Re-export catalog metadata for HUD (replaces old CLASSIC_EXPERIMENTS)
export const CLASSIC_EXPERIMENTS = Object.fromEntries(
  EXPERIMENT_CATALOG.map((e) => [e.id, {
    title:    e.name,
    prompt:   e.desc,
    doneText: e.expected_products.length
      ? `${e.equation} (ΔH=${e.dH} kJ/mol)`
      : e.desc,
  }])
);

/** Gaussian random via Box-Muller */
function randn() {
  const u = Math.max(1e-10, Math.random()), v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Maxwell-Boltzmann velocity component for mass m at temp T (pm/fs) */
function mbv(mass, T) {
  return randn() * Math.sqrt(0.0083144626 * T / mass);
}

/**
 * Load any experiment from the unified catalog by id.
 * Also accepts a full spec object directly (for future dynamic experiments).
 * @param {string|object} idOrSpec
 */
export function loadClassicExperiment(idOrSpec) {
  const spec = typeof idOrSpec === 'string' ? getExperiment(idOrSpec) : idOrSpec;
  if (!spec) { console.warn('[experiments] unknown id:', idOrSpec); return; }

  resetField();
  SimState.activeExperiment      = spec.id;
  SimState.activeExperimentSpec  = spec;
  SimState.experimentCompleted   = false;

  // Physics params from spec
  const T = spec.physics.bath_temp;
  SimState.bathTemp       = T;
  SimState.targetBathTemp = T;
  SimState.gamma          = spec.physics.gamma;
  SimState.domainDepth    = spec.domain.depth_pm;
  SimState.domainW        = spec.domain.width_pm;
  SimState.domainH        = spec.domain.height_pm;
  SimState.k_iso          = spec.k_iso ?? 0.0;
  SimState.currentIgnition = spec.ignition ?? null;

  // Compute pxPerPm immediately so atom positions are correct at spawn time.
  // Scene domain is the authority — canvas is a viewport that zooms to fit.
  const canvas = document.getElementById('simCanvas');
  if (canvas) {
    SimState.pxPerPm = Math.min(
      canvas.width  / spec.domain.width_pm,
      canvas.height / spec.domain.height_pm,
    ) * 0.92;
  }

  const sl = document.getElementById('sliderTemp');
  if (sl) sl.value = kToSlider(T);
  updateThermalBathUI();

  // Atom positions are pm relative to scene domain center.
  const domCx = spec.domain.width_pm  * 0.5;
  const domCy = spec.domain.height_pm * 0.5;
  const ppm   = SimState.pxPerPm;
  const zSpread = spec.physics.z_spread_pm ?? 0;

  const spawnedAtoms = spec.atoms.map((a) => {
    const el = ELEMENTS[a.sym];
    const mass = a.mass ?? el.defaultMass;
    const z    = (a.z ?? 0) + (zSpread > 0 ? randn() * zSpread * 0.5 : 0);
    const atom = createAtom(a.sym, (domCx + a.x) * ppm, (domCy + a.y) * ppm, 0, 0, mass, a.charge ?? 0);
    atom.z  = z;
    atom.vz = 0;
    return atom;
  });

  // Spawn bonds
  for (const bd of spec.bonds) {
    const atomA = spawnedAtoms[bd.i], atomB = spawnedAtoms[bd.j];
    if (!atomA || !atomB) continue;
    const bond = createBond(atomA, atomB, true);
    if (bd.params && bond) Object.assign(bond, bd.params);
  }

  // Sync angles after all bonds exist
  if (wasmReady()) {
    // angles are rebuilt by syncAngles from the bond topology
    // (angle triplets in spec are hints; syncAngles derives ktheta from UFF)
  }

  // Ignition: thermal ramp only (user triggers spark manually via ✨ button).
  if (spec.ignition.type === 'thermal') {
    SimState.targetBathTemp = spec.ignition.temp_K ?? 450;
    const sl2 = document.getElementById('sliderTemp');
    if (sl2) sl2.value = kToSlider(SimState.targetBathTemp);
    updateThermalBathUI();
  }
  // spark ignition is user-triggered via the ✨ Spark button — not auto-fired here.

  // Highlight first non-Ar atom
  const first = spawnedAtoms.find((a) => a.symbol !== 'Ar');
  if (first) SimState.selectedAtomId = first.id;

  addReactionLog(`Loaded ${spec.name}`, 0, 'Experiment');

  document.querySelectorAll('.exp-btn,.lab-stage-btn').forEach((b) => {
    const active = b.dataset.exp === spec.id || b.dataset.labKey === spec.id;
    b.className = active
      ? b.className.replace(/bg-\S+/, 'bg-amber-500/25').replace(/text-\S+/, 'text-amber-200').replace(/border-\S+/, 'border-amber-400/60')
      : b.className;
  });

  updateExperimentHud(false);
  if (wasmReady()) rehydrateWasm();
}

/** Kept for back-compat — delegates to loadClassicExperiment */
export function loadPresetById(id) { loadClassicExperiment(id); }
