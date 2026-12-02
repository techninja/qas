/**
 * Sandbox spawn events — atom/ion/molecule spawn buttons, and the clear
 * handler the toolbar runs.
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

export function bindSpawnEvents() {
  document.querySelectorAll('.spawn-btn').forEach((b) =>
    b.addEventListener('click', () => {
      const c = document.getElementById('simCanvas');
      const a = createAtom(
        b.dataset.spawn,
        120 + Math.random() * Math.max(150, c.width - 240),
        90 + Math.random() * Math.max(120, c.height - 180),
        (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 1.2,
        parseInt(b.dataset.mass, 10),
        0,
      );
      SimState.selectedAtomId = a.id;
      updateInspectorUI();
      updateMacroscopicReadouts();
    }),
  );
  document.getElementById('btnSpawnProton').addEventListener('click', () => {
    const a = createAtom(
      'H',
      140 + Math.random() * 260,
      100 + Math.random() * 180,
      0.8,
      0.6,
      1,
      +1,
    );
    SimState.selectedAtomId = a.id;
    addReactionLog('Injected H⁺: lowers pH.', 0, 'Ion');
    updateInspectorUI();
    updateMacroscopicReadouts();
  });
  document.getElementById('btnSpawnHydroxide').addEventListener('click', () => {
    const cx = 180 + Math.random() * 240,
      cy = 120 + Math.random() * 180;
    const o = createAtom('O', cx, cy, -0.4, 0.3, 16, -1),
      h = createAtom('H', cx + 44, cy, -0.4, 0.3);
    createBond(o, h, true);
    SimState.selectedAtomId = o.id;
    addReactionLog('Injected OH⁻: raises pH.', 0, 'Ion');
    updateInspectorUI();
    updateMacroscopicReadouts();
  });
  document.getElementById('moleculeCatalogList').addEventListener('click', (e) => {
    const b = e.target.closest('.spawn-mol-btn');
    if (b) spawnCatalogMolecule(b.dataset.spawnMol);
  });
}
