/**
 * Experiment library cards and tag styles (split from experimentLibrary.js).
 * @module sim/experimentLibraryCards
 */

import { EXPERIMENT_CATALOG } from '#data/experimentCatalog.js';

const TAG_CLS = {
  combustion: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  'acid-base': 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  ionic: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  decomposition: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  isotope: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
  redox: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  polar: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  halogen: 'bg-lime-500/20 text-lime-300 border-lime-500/30',
  salt: 'bg-slate-400/20 text-slate-300 border-slate-400/30',
  spark: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
  alkali: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
  carbon: 'bg-green-500/20 text-green-300 border-green-500/30',
  oxygen: 'bg-red-500/20 text-red-300 border-red-500/30',
  inertia: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
  'h-bond': 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  'stress-test': 'bg-violet-500/20 text-violet-300 border-violet-500/30',
};

export function tagCls(t) {
  return `text-[10px] mono px-1.5 py-0.5 rounded border ${TAG_CLS[t] ?? 'bg-slate-700/40 text-slate-400 border-slate-600/30'}`;
}

function ignitionBadge(spec) {
  // ignition type is stored in the scene JSON, not the catalog.
  // Use tags as a proxy: 'spark' tag → spark badge.
  if (spec.tags.includes('spark'))
    return '<span class="text-[10px] mono px-1 py-0.5 rounded bg-yellow-500/15 text-yellow-300 border border-yellow-500/30">⚡ spark</span>';
  if (spec.tags.includes('thermal'))
    return '<span class="text-[10px] mono px-1 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30">🌡 thermal</span>';
  return '';
}

export function renderCards(q = '', activeTag = '') {
  const list = document.getElementById('labCardList');
  if (!list) return;
  const lq = q.toLowerCase();
  const hits = EXPERIMENT_CATALOG.filter(
    (e) =>
      (!activeTag || e.tags.includes(activeTag)) &&
      (!lq ||
        e.name.toLowerCase().includes(lq) ||
        e.equation.toLowerCase().includes(lq) ||
        e.tags.some((t) => t.includes(lq)) ||
        e.desc.toLowerCase().includes(lq)),
  );
  list.innerHTML =
    hits
      .map((e) => {
        const tagHtml = e.tags.map((t) => `<span class="${tagCls(t)}">${t}</span>`).join('');
        const dHNeg = e.dH.toString().startsWith('−');
        return `<div class="bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1.5 hover:border-slate-600 transition">
  <div class="flex items-start justify-between gap-1">
    <div class="flex items-center gap-1.5 min-w-0">
      <span class="text-base leading-none shrink-0">${e.icon}</span>
      <div class="min-w-0">
        <div class="text-xs font-bold text-white truncate">${e.name}</div>
        <div class="text-[11px] mono text-cyan-300">${e.equation}</div>
      </div>
    </div>
    <span class="text-[11px] mono font-semibold shrink-0 ${dHNeg ? 'text-emerald-400' : 'text-amber-400'}">${e.dH} kJ</span>
  </div>
  <p class="text-[11px] text-slate-400 leading-snug">${e.desc}</p>
  <div class="flex items-center justify-between gap-1 mt-0.5">
    <div class="flex flex-wrap gap-1">${tagHtml} ${ignitionBadge(e)}</div>
    <button data-lab-key="${e.id}"
      class="lab-stage-btn shrink-0 px-2.5 py-0.5 rounded text-xs font-semibold transition
        bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-500/40">
      ⚗️ Stage
    </button>
    ${
      e.trigger
        ? `<button data-lab-trigger="${e.id}"
      class="lab-trigger-btn shrink-0 px-2.5 py-0.5 rounded text-xs font-semibold transition
        bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 border border-rose-500/40">
      ▶ Trigger
    </button>`
        : ''
    }
  </div>
</div>`;
      })
      .join('') || '<p class="text-xs text-slate-500 col-span-2 text-center py-3">No matches.</p>';
}
