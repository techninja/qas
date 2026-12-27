/**
 * DOM UI — inspector refresh, molecule catalog, reaction log.
 * The Inspector itself is `inspectorPanel.js`; the active-molecules
 * histogram is in `uiMoleculesPanel.js`.
 * @module sim/ui
 */

import SimState from '#store/SimState.js';
import { MOLECULE_CATALOG } from '#data/moleculeCatalog.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import { updateMacroscopicReadouts } from '#sim/uiReadouts.js';
import { renderActiveMoleculesPanel } from '#sim/uiMoleculesPanel.js';
export { renderActiveMoleculesPanel };

/**
 * Refresh the Inspector from the Selection (canvas-first-ui Req 5.4), the
 * species list, and the header readouts after a Selection or atom edit.
 * Reads the Selection only; an empty Selection stays empty.
 */
export function updateInspectorUI() {
  renderSelectionInspector(true);
  renderActiveMoleculesPanel();
  updateMacroscopicReadouts();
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
  const latest = document.getElementById('reactionLogLatest');
  if (latest) latest.textContent = SimState.reactionLog[0]?.text ?? 'No reactions yet';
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
