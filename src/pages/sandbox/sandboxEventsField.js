/**
 * Sandbox field events — canvas pointer, atom spawn, spark ignition.
 * @module pages/sandbox/sandboxEventsField
 */

import SimState from '#store/SimState.js';
import { MOLECULE_BY_KEY } from '#data/moleculeCatalog.js';
import { createAtom } from '#sim/atomManager.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';
import { checkAndRunActivatedReactions } from '#sim/reactions.js';
import { loadPreset } from '#sim/presets.js';
import { loadClassicExperiment } from '#sim/experiments.js';
import { updateInspectorUI, renderActiveMoleculesPanel } from '#sim/ui.js';
import { updateMacroscopicReadouts } from '#sim/uiReadouts.js';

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
  document.getElementById('btnClearField').addEventListener('click', () => {
    SimState.atoms = [];
    SimState.bonds = [];
    SimState.waves = [];
    SimState.selectedAtomId = null;
    updateMacroscopicReadouts();
    renderActiveMoleculesPanel();
  });
  document.getElementById('moleculeCatalogList').addEventListener('click', (e) => {
    const b = e.target.closest('.spawn-mol-btn');
    if (b) spawnCatalogMolecule(b.dataset.spawnMol);
  });
}
