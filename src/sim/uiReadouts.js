/**
 * Thermal bath UI and macroscopic readouts (pH, bond energy, ΔH).
 * @module sim/uiReadouts
 */

import SimState from '#store/SimState.js';
import { getAtomBonds } from '#sim/atomManager.js';
import { getThermalDomain, formatTempUnits } from '#utils/thermalDomain.js';
import { formatChipKj } from '#sim/energyFormat.js';

export function updateThermalBathUI() {
  const t = SimState.targetBathTemp,
    dom = getThermalDomain(t);
  const lbl = document.getElementById('labelTemp');
  if (lbl) lbl.textContent = formatTempUnits(t);
  const badge = document.getElementById('thermalDomainBadge');
  const desc = document.getElementById('thermalDomainDesc');
  const wiki = document.getElementById('thermalDomainWiki');
  if (badge) {
    badge.className = dom.badgeClass;
    badge.textContent = dom.name;
  }
  if (desc) desc.textContent = dom.desc;
  if (wiki) wiki.href = dom.wikiUrl;
}

export function updateMacroscopicReadouts() {
  let totalE = 0;
  SimState.bonds.forEach((b) => {
    totalE -= b.De;
  });

  let acid = 0,
    base = 0;
  SimState.atoms.forEach((a) => {
    if (a.symbol === 'H' && a.charge > 0) acid += 1.2;
    if (a.symbol === 'O') {
      const bl = getAtomBonds(a.id).length;
      if (bl >= 3) acid += 1.0;
      if (bl === 1 && a.charge < 0) base += 1.1;
    }
  });
  const ph = Math.max(1, Math.min(13.5, 7 - acid * 1.45 + base * 1.45));

  const phEl = document.getElementById('readoutPh'),
    phLbl = document.getElementById('readoutPhLabel');
  if (phEl) phEl.textContent = ph.toFixed(2);
  if (phLbl) {
    if (ph < 6.4) {
      phEl.className = 'text-xs sm:text-sm font-semibold mono text-rose-400';
      phLbl.className = 'text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300';
      phLbl.textContent = 'Acidic (H₃O⁺/H⁺)';
    } else if (ph > 7.6) {
      phEl.className = 'text-xs sm:text-sm font-semibold mono text-indigo-400';
      phLbl.className = 'text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300';
      phLbl.textContent = 'Basic (OH⁻)';
    } else {
      phEl.className = 'text-xs sm:text-sm font-semibold mono text-emerald-400';
      phLbl.className = 'text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300';
      phLbl.textContent = 'Neutral';
    }
  }
  const eEl = document.getElementById('readoutEnergy');
  if (eEl) eEl.textContent = `${formatChipKj(totalE)} kJ/mol`;
  const dhEl = document.getElementById('readoutDeltaH');
  if (dhEl) {
    dhEl.textContent = `${formatChipKj(SimState.lastDeltaH, true)} kJ/mol`;
    dhEl.className =
      SimState.lastDeltaH <= 0
        ? 'text-xs sm:text-sm font-semibold mono text-emerald-400'
        : 'text-xs sm:text-sm font-semibold mono text-rose-400';
  }
}
