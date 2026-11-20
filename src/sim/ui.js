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

// EMA state for histogram bar smoothing — keyed by formula
const _pctEma = {};
const EMA_ALPHA = 0.15; // lower = smoother, higher = more responsive

// R in kJ/mol/K
const R_KJ = 0.0083144626;

/** Internal KE of a cluster in kJ/mol (translational + vibrational, 3 DOF per atom). */
function _clusterKe(atoms) {
  let ke = 0;
  for (const a of atoms) ke += 0.5 * a.mass * ((a.vx ?? 0) ** 2 + (a.vy ?? 0) ** 2 + (a.vz ?? 0) ** 2);
  return ke; // already in kJ/mol units (mass in u, v in pm/fs)
}

/** Bath equipartition KE for N atoms at T: (3/2)·N·R·T kJ/mol */
function _bathKe(nAtoms, T) {
  return 1.5 * nAtoms * R_KJ * T;
}

export function renderActiveMoleculesPanel(clustersIn) {
  const clusters = clustersIn || detectMolecules();
  const list = document.getElementById('activeMoleculesList'),
    badge = document.getElementById('activeMolCountBadge');
  if (!list || !badge) return;

  // Group by formula (not macroName) so free radicals stay distinct
  const grouped = {};
  clusters.forEach((c) => {
    const key = c.info.formula;
    if (!grouped[key]) grouped[key] = { count: 0, info: c.info, totalKe: 0, totalAtoms: 0 };
    grouped[key].count++;
    grouped[key].totalKe += _clusterKe(c.atoms);
    grouped[key].totalAtoms += c.atoms.length;
  });

  const entries = Object.values(grouped).sort((a, b) => b.count - a.count);
  const total = entries.reduce((s, g) => s + g.count, 0);
  badge.textContent = `${clusters.length} clusters · ${entries.length} species`;

  // Decay absent formulas toward 0, advance present ones
  for (const key of Object.keys(_pctEma)) {
    if (!grouped[key]) _pctEma[key] *= (1 - EMA_ALPHA);
  }
  entries.forEach((g) => {
    const raw = total > 0 ? (g.count / total) * 100 : 0;
    _pctEma[g.info.formula] = _pctEma[g.info.formula] === undefined
      ? raw
      : _pctEma[g.info.formula] + EMA_ALPHA * (raw - _pctEma[g.info.formula]);
  });

  list.innerHTML = '';
  entries.forEach((g) => {
    const pct = _pctEma[g.info.formula] ?? 0;
    // Bar colour: known molecules cyan, free atoms amber, radicals rose
    const nSymbols = g.info.formula.match(/[A-Z]/g)?.length ?? 1;
    const barCls = nSymbols === 1
      ? 'bg-amber-400/70'
      : g.info.macroName === g.info.formula
        ? 'bg-rose-400/70'
        : 'bg-cyan-400/70';

    // Thermal differential: T_internal - T_bath
    // T_internal = KE_avg / (1.5 · n_atoms · R)
    const T = SimState.bathTemp ?? 298;
    const avgKe   = g.totalAtoms > 0 ? g.totalKe / g.count : 0;
    const bathKe  = _bathKe(g.totalAtoms / g.count, T);
    const dT      = bathKe > 0 ? Math.round((avgKe / bathKe - 1) * T) : 0;
    const dTSign  = dT >= 0 ? '+' : '';
    const dTCls   = dT > 50  ? 'text-rose-400'
                  : dT > 10  ? 'text-amber-400'
                  : dT < -10 ? 'text-sky-400'
                  : 'text-slate-500';

    const row = document.createElement('div');
    row.className = 'flex flex-col gap-0.5';
    row.innerHTML =
      `<div class="flex items-center justify-between gap-2 text-[11px]">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="mono font-bold text-white shrink-0">${g.count}×</span>
          <span class="mono text-emerald-300 shrink-0">${g.info.formula}</span>
          <span class="text-slate-400 truncate">${g.info.macroName !== g.info.formula ? g.info.macroName : ''}</span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="mono ${dTCls} text-[10px]">${dTSign}${dT}K</span>
          <span class="mono text-slate-500 text-[10px]">${pct.toFixed(0)}%</span>
        </div>
      </div>
      <div class="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
        <div class="h-full rounded-full transition-all duration-300 ${barCls}" style="width:${pct.toFixed(1)}%"></div>
      </div>`;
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
