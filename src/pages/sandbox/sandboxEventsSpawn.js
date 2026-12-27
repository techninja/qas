/**
 * Sandbox spawn events — the Developer_Drawer's Molecule JSON catalog
 * +Spawn buttons (`.spawn-mol-btn`, the hydroxide ion OH⁻ included), and the
 * clear handler the toolbar runs. Single atoms are added through the
 * Place_Tool and its Element_Palette (task 34.1).
 * @module pages/sandbox/sandboxEventsSpawn
 */

import SimState from '#store/SimState.js';
import { MOLECULE_BY_KEY } from '#data/moleculeCatalog.js';
import { createAtom } from '#sim/atomManager.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';
import { updateInspectorUI, renderActiveMoleculesPanel } from '#sim/ui.js';
import { updateMacroscopicReadouts } from '#sim/uiReadouts.js';
import { clearField } from '#sim/presets.js';
import { updateExperimentHud } from '#sim/experimentHud.js';

function spawnCatalogMolecule(key) {
  const spec = MOLECULE_BY_KEY[key];
  if (!spec) return;
  const c = document.getElementById('simCanvas'),
    w = c?.width || 720,
    h = c?.height || 460;
  const bx = 140 + Math.random() * Math.max(120, w - 280),
    by = 110 + Math.random() * Math.max(100, h - 220);
  const created = spec.atoms.map((a) =>
    createAtom(
      a.s,
      bx + a.dx,
      by + a.dy,
      (Math.random() - 0.5) * 0.6,
      (Math.random() - 0.5) * 0.6,
      a.m || null,
      a.q || 0,
    ),
  );
  spec.bonds.forEach(([i, j]) => {
    if (created[i] && created[j]) createBond(created[i], created[j], true);
  });
  if (created.length) SimState.selectedAtomId = created[0].id;
  addReactionLog(`Spawned ${spec.macroName} (${spec.formula}) from catalog.`, 0, 'Catalog');
  updateMacroscopicReadouts();
  updateInspectorUI();
}

/** Clear the field (the toolbar's clear action). */
export function clearAll() {
  // Through the Sim_Worker: clearing SimState alone is undone by the next snapshot.
  clearField();
  updateExperimentHud(false);
  updateMacroscopicReadouts();
  updateInspectorUI();
  renderActiveMoleculesPanel([]);
}

/** Bind the drawer catalog's +Spawn buttons (delegated on `#moleculeCatalogList`). */
export function bindSpawnEvents() {
  document.getElementById('moleculeCatalogList').addEventListener('click', (e) => {
    const b = e.target.closest('.spawn-mol-btn');
    if (b) spawnCatalogMolecule(b.dataset.spawnMol);
  });
}
