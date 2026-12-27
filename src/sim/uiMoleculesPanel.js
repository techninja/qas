/**
 * Active molecules panel: species histogram with smoothed shares and the
 * thermal differential to the bath (split from ui.js).
 * @module sim/uiMoleculesPanel
 */

import SimState from '#store/SimState.js';
import { detectMolecules } from '#sim/bondManager.js';

// EMA state for histogram bar smoothing — keyed by formula
const _pctEma = {};
const EMA_ALPHA = 0.15; // lower = smoother, higher = more responsive

// R in kJ/mol/K
const R_KJ = 0.0083144626;

/** Internal KE of a cluster in kJ/mol (translational + vibrational, 3 DOF per atom). */
function _clusterKe(atoms) {
  let ke = 0;
  for (const a of atoms)
    ke += 0.5 * a.mass * ((a.vx ?? 0) ** 2 + (a.vy ?? 0) ** 2 + (a.vz ?? 0) ** 2);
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
  // Compact `bar` row of the species Floating_Panel: the three most common species.
  const top = document.getElementById('activeMolTop');
  if (top) {
    top.textContent = entries
      .slice(0, 3)
      .map((g) => `${g.count}× ${g.info.formula}`)
      .join(' · ');
  }

  // Decay absent formulas toward 0, advance present ones
  for (const key of Object.keys(_pctEma)) {
    if (!grouped[key]) _pctEma[key] *= 1 - EMA_ALPHA;
  }
  entries.forEach((g) => {
    const raw = total > 0 ? (g.count / total) * 100 : 0;
    _pctEma[g.info.formula] =
      _pctEma[g.info.formula] === undefined
        ? raw
        : _pctEma[g.info.formula] + EMA_ALPHA * (raw - _pctEma[g.info.formula]);
  });

  list.innerHTML = '';
  entries.forEach((g) => {
    const pct = _pctEma[g.info.formula] ?? 0;
    // Bar colour: known molecules cyan, free atoms amber, radicals rose
    const nSymbols = g.info.formula.match(/[A-Z]/g)?.length ?? 1;
    const barCls =
      nSymbols === 1
        ? 'bg-amber-400/70'
        : g.info.macroName === g.info.formula
          ? 'bg-rose-400/70'
          : 'bg-cyan-400/70';

    // Thermal differential: T_internal - T_bath
    // T_internal = KE_avg / (1.5 · n_atoms · R)
    const T = SimState.bathTemp ?? 298;
    const avgKe = g.totalAtoms > 0 ? g.totalKe / g.count : 0;
    const bathKe = _bathKe(g.totalAtoms / g.count, T);
    const dT = bathKe > 0 ? Math.round((avgKe / bathKe - 1) * T) : 0;
    const dTSign = dT >= 0 ? '+' : '';
    const dTCls =
      dT > 50
        ? 'text-rose-400'
        : dT > 10
          ? 'text-amber-400'
          : dT < -10
            ? 'text-sky-400'
            : 'text-slate-500';

    const row = document.createElement('div');
    row.className = 'flex flex-col gap-0.5';
    row.innerHTML = `<div class="flex items-center justify-between gap-2 text-[11px]">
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
