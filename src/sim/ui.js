/**
 * DOM UI — inspector panel, molecule panels, reaction log.
 * @module sim/ui
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { MOLECULE_CATALOG } from '#data/moleculeCatalog.js';
import { getAtomById } from '#sim/atomManager.js';
import { detectMolecules } from '#sim/bondManager.js';
import { updateMacroscopicReadouts } from '#sim/uiReadouts.js';

export function updateInspectorUI() {
  const atom = getAtomById(SimState.selectedAtomId) || SimState.atoms[0];
  if (!atom) return;
  SimState.selectedAtomId = atom.id;
  const el = ELEMENTS[atom.symbol];
  document.getElementById('inspMassSup').textContent = atom.mass;
  document.getElementById('inspSymbol').textContent =
    atom.symbol === 'H' && atom.mass === 2 ? 'D' : atom.symbol;
  document.getElementById('inspName').textContent =
    el.isotopeNames?.[atom.mass] || `${el.name}-${atom.mass}`;
  document.getElementById('inspChargeBadge').textContent =
    `q = ${atom.charge > 0 ? '+' : ''}${atom.charge}`;
  document.getElementById('inspConfig').textContent =
    `${el.config} · χ = ${el.chi > 0 ? el.chi.toFixed(2) : 'Inert'}`;
  document.getElementById('inspMassVal').textContent = `${atom.mass.toFixed(1)} u`;
  document.getElementById('inspNeutronCount').textContent = `${atom.neutrons} n⁰`;
  document.getElementById('inspElectronCount').textContent = `${atom.electrons} e⁻`;
  const stable =
    el.isotopes.includes(atom.mass) && atom.mass !== 3 && atom.mass !== 14 && atom.mass !== 18;
  const stabEl = document.getElementById('inspStability');
  if (stabEl) {
    stabEl.textContent = stable ? 'Stable Isotope' : 'Radioisotope / Unstable';
    stabEl.className = stable
      ? 'text-[10px] mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
      : 'text-[10px] mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30';
  }
  const clusters = detectMolecules(),
    mine = clusters.find((c) => c.atomIds.includes(atom.id));
  if (mine?.info) {
    document.getElementById('inspMolName').textContent = mine.info.macroName;
    document.getElementById('inspMolFormula').textContent = `(${mine.info.formula})`;
    document.getElementById('inspMolDesc').textContent = mine.info.description;
    document.getElementById('inspMolWiki').href = mine.info.wikiUrl;
  }
  renderActiveMoleculesPanel(clusters);
  updateMacroscopicReadouts();
}

export function renderActiveMoleculesPanel(clustersIn) {
  const clusters = clustersIn || detectMolecules();
  const list = document.getElementById('activeMoleculesList'),
    badge = document.getElementById('activeMolCountBadge');
  if (!list || !badge) return;
  badge.textContent = `${clusters.length} species`;
  const grouped = {};
  clusters.forEach((c) => {
    const k = c.info.macroName;
    if (!grouped[k]) grouped[k] = { count: 0, info: c.info };
    grouped[k].count++;
  });
  list.innerHTML = '';
  Object.values(grouped).forEach((g) => {
    const row = document.createElement('div');
    row.className =
      'bg-slate-950/90 border border-slate-800/90 rounded-lg p-2 flex items-start justify-between gap-2';
    row.innerHTML = `<div class="flex-1 min-w-0"><div class="flex items-center gap-1.5"><span class="text-xs font-bold text-cyan-300 mono">${g.count}×</span><span class="text-xs font-semibold text-white truncate">${g.info.macroName}</span><span class="text-[11px] mono text-emerald-400">(${g.info.formula})</span></div><p class="text-[10px] text-slate-400 leading-snug mt-0.5">${g.info.description}</p></div><a href="${g.info.wikiUrl}" target="_blank" rel="noopener noreferrer" class="text-[10px] mono text-cyan-400 hover:text-cyan-300 underline shrink-0">Wiki ↗</a>`;
    list.appendChild(row);
  });
}

export function renderMoleculeCatalog() {
  const catList = document.getElementById('moleculeCatalogList'),
    rawPre = document.getElementById('rawMolJsonView');
  if (!catList) return;
  const clean = MOLECULE_CATALOG.map((m) => ({
    key: m.key,
    formula: m.formula,
    macroName: m.macroName,
    description: m.description,
    wikipediaUrl: m.wikiUrl,
  }));
  if (rawPre) rawPre.textContent = JSON.stringify(clean, null, 2);
  catList.innerHTML = '';
  MOLECULE_CATALOG.forEach((mol) => {
    const card = document.createElement('div');
    card.className = 'bg-slate-950/85 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-1';
    card.innerHTML = `<div class="flex items-center justify-between gap-2"><div class="flex items-center gap-1.5"><span class="text-xs font-bold text-white">${mol.macroName}</span><span class="text-xs mono text-emerald-300">(${mol.formula})</span></div><div class="flex items-center gap-1.5"><a href="${mol.wikiUrl}" target="_blank" rel="noopener noreferrer" class="text-[10px] mono text-cyan-400 hover:text-cyan-300 underline">Wikipedia ↗</a><button type="button" data-spawn-mol="${mol.key}" class="spawn-mol-btn px-2 py-0.5 rounded text-[10px] mono bg-cyan-600/25 hover:bg-cyan-600/40 text-cyan-200 border border-cyan-500/40">+Spawn</button></div></div><p class="text-[11px] text-slate-400 leading-snug">${mol.description}</p>`;
    catList.appendChild(card);
  });
}

export function renderReactionLog() {
  const list = document.getElementById('reactionLogList');
  if (!list) return;
  list.innerHTML = '';
  SimState.reactionLog.forEach((item) => {
    const div = document.createElement('div');
    div.className = 'bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-1';
    const exo = item.deltaH <= 0;
    div.innerHTML = `<div class="flex items-center justify-between text-[10px] text-slate-400"><span>${item.time} · ${item.tag}</span><span class="${exo ? 'text-emerald-400' : 'text-rose-400'} font-semibold">ΔH = ${exo ? '' : '+'}${item.deltaH} kJ/mol</span></div><div class="text-slate-200 text-[11px]">${item.text}</div>`;
    list.appendChild(div);
  });
}
