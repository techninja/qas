/**
 * Experiment library drawer — searchable in-canvas panel, no modal.
 * @module sim/experimentLibrary
 */

import { loadPreset } from '#sim/presets.js';
import { loadClassicExperiment } from '#sim/experiments.js';

const CATALOG = [
  {
    key: 'water_cluster',
    loader: 'preset',
    icon: '🫧',
    name: 'Water Cluster (15 H₂O)',
    equation: '15 H₂O → polar network',
    dH: '0',
    tags: ['polar', 'h-bond', 'stress-test'],
    desc: '15 water molecules at 298K. Watch H-bond clustering and test angle force stability.',
  },
  {
    loader: 'preset',
    icon: '💧',
    name: 'HF + Water Ionization',
    equation: 'HF + H₂O ⇌ H₃O⁺ + F⁻',
    dH: '−565',
    tags: ['acid-base', 'polar'],
    desc: 'Strongest H-bond. HF donates H⁺ to water → hydronium. Ar bath included.',
  },
  {
    key: 'h2_f2',
    loader: 'preset',
    icon: '⚡',
    name: 'H₂ + F₂ Reaction',
    equation: 'H₂ + F₂ → 2HF',
    dH: '−543',
    tags: ['combustion', 'halogen'],
    desc: 'Explosive at room temp. Weak F–F (155) vs strong H–F (565 kJ/mol).',
  },
  {
    key: 'nacl_water',
    loader: 'preset',
    icon: '🧂',
    name: 'NaCl Ionic + Water',
    equation: 'Na⁺Cl⁻ + H₂O',
    dH: '−412',
    tags: ['ionic', 'salt'],
    desc: 'Ionic vs covalent. Watch Coulomb forces and dipole alignment.',
  },
  {
    key: 'isotope_ch4',
    loader: 'preset',
    icon: '⚖️',
    name: 'Isotope Inertia CH₂D₂',
    equation: 'C + 2¹H + 2²D',
    dH: '−1644',
    tags: ['isotope', 'inertia'],
    desc: '²D vibrates slower than ¹H — same bond, double the mass.',
  },
  {
    key: 'knallgas',
    loader: 'exp',
    icon: '🔥',
    name: 'Knallgas — Oxyhydrogen',
    equation: '2H₂ + O₂ → 2H₂O',
    dH: '−484',
    tags: ['combustion', 'spark'],
    desc: 'Metastable at 298K. Spark or heat >700K breaks bonds — atoms recombine into water.',
  },
  {
    key: 'methane_burn',
    loader: 'exp',
    icon: '💥',
    name: 'Methane Combustion',
    equation: 'CH₄ + 2O₂ → CO₂ + 2H₂O',
    dH: '−802',
    tags: ['combustion', 'carbon'],
    desc: 'Natural gas burning. Strong C–H bonds need high activation energy.',
  },
  {
    key: 'neutralization',
    loader: 'exp',
    icon: '🧪',
    name: 'Acid-Base Neutralization',
    equation: 'HCl + NaOH → NaCl + H₂O',
    dH: '−57',
    tags: ['acid-base', 'ionic'],
    desc: 'H⁺ from HCl transfers to OH⁻. Drag molecules together or Spark.',
  },
  {
    key: 'sodium_water',
    loader: 'exp',
    icon: '💦',
    name: 'Sodium + Water',
    equation: '2Na + 2H₂O → 2NaOH + H₂↑',
    dH: '−368',
    tags: ['redox', 'alkali'],
    desc: 'Na displaces H from water, ejecting H₂ gas. Violent in real life.',
  },
  {
    key: 'peroxide_decomp',
    loader: 'exp',
    icon: '🫧',
    name: 'H₂O₂ Decomposition',
    equation: '2H₂O₂ → 2H₂O + O₂↑',
    dH: '−196',
    tags: ['decomposition', 'oxygen'],
    desc: 'Weak O–O single bond breaks thermally. Warm >420K or Spark.',
  },
];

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

const ALL_TAGS = [...new Set(CATALOG.flatMap((e) => e.tags))];

function tagCls(t) {
  return `text-[10px] mono px-1.5 py-0.5 rounded border ${TAG_CLS[t] ?? 'bg-slate-700/40 text-slate-400 border-slate-600/30'}`;
}

function renderCards(q = '', activeTag = '') {
  const list = document.getElementById('labCardList');
  if (!list) return;
  const lq = q.toLowerCase();
  const hits = CATALOG.filter(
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
        const isExp = e.loader === 'exp';
        const tagHtml = e.tags.map((t) => `<span class="${tagCls(t)}">${t}</span>`).join('');
        return `<div class="bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1.5 hover:border-slate-600 transition">
      <div class="flex items-start justify-between gap-1">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="text-base leading-none shrink-0">${e.icon}</span>
          <div class="min-w-0">
            <div class="text-xs font-bold text-white truncate">${e.name}</div>
            <div class="text-[11px] mono text-cyan-300">${e.equation}</div>
          </div>
        </div>
        <span class="text-[11px] mono font-semibold shrink-0 ${e.dH.startsWith('−') ? 'text-emerald-400' : 'text-amber-400'}">${e.dH} kJ</span>
      </div>
      <p class="text-[11px] text-slate-400 leading-snug">${e.desc}</p>
      <div class="flex items-center justify-between gap-1 mt-0.5">
        <div class="flex flex-wrap gap-1">${tagHtml}</div>
        <button data-lab-key="${e.key}" data-lab-loader="${e.loader}"
          class="lab-stage-btn shrink-0 px-2.5 py-0.5 rounded text-xs font-semibold transition
            ${
              isExp
                ? 'bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-500/40'
                : 'bg-cyan-600/20 hover:bg-cyan-600/35 text-cyan-200 border border-cyan-500/40'
            }">
          ${isExp ? '⚗️ Stage' : '🔬 Load'}
        </button>
      </div>
    </div>`;
      })
      .join('') || '<p class="text-xs text-slate-500 col-span-2 text-center py-3">No matches.</p>';
}

export function bindLabDrawer() {
  const drawer = document.getElementById('labDrawer');
  const toggle = document.getElementById('btnToggleLab');
  const search = document.getElementById('labSearch');
  if (!drawer || !toggle) return;

  let activeTag = '';

  function refresh() {
    renderCards(search?.value ?? '', activeTag);
  }

  // Build tag pills
  const tagBar = document.getElementById('labTagBar');
  if (tagBar) {
    ALL_TAGS.forEach((t) => {
      const btn = document.createElement('button');
      btn.dataset.tag = t;
      btn.className = `lab-tag-btn ${tagCls(t)} transition`;
      btn.textContent = t;
      btn.addEventListener('click', () => {
        activeTag = activeTag === t ? '' : t;
        tagBar.querySelectorAll('.lab-tag-btn').forEach((b) => {
          const sel = b.dataset.tag === activeTag;
          b.classList.toggle('ring-2', sel);
          b.classList.toggle('scale-110', sel);
          b.classList.toggle('opacity-50', !sel && activeTag !== '');
        });
        refresh();
      });
      tagBar.appendChild(btn);
    });
  }

  document.getElementById('labClearSearch')?.addEventListener('click', () => {
    if (search) search.value = '';
    activeTag = '';
    drawer.querySelectorAll('.lab-tag-btn').forEach((b) => {
      b.classList.remove('ring-2');
      b.classList.remove('opacity-100');
      b.classList.remove('opacity-60');
    });
    refresh();
  });

  toggle.addEventListener('click', () => {
    const open = !drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', open);
    toggle.textContent = open ? '🧪 Lab ▾' : '🧪 Lab ▴';
    if (!open) {
      search?.focus();
      refresh();
    }
  });

  document.getElementById('labDrawerClose')?.addEventListener('click', () => {
    drawer.classList.add('hidden');
    toggle.textContent = '🧪 Lab ▾';
  });

  search?.addEventListener('input', refresh);

  drawer.addEventListener('click', (e) => {
    const btn = e.target.closest('.lab-stage-btn');
    if (!btn) return;
    const { labKey, labLoader } = btn.dataset;
    if (labLoader === 'preset') loadPreset(labKey);
    else loadClassicExperiment(labKey);
    drawer.classList.add('hidden');
    toggle.textContent = '🧪 Lab ▾';
  });
}
