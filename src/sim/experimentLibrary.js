/**
 * Experiment library drawer — searchable in-canvas panel, no modal.
 * Reads from the unified EXPERIMENT_CATALOG — no duplicate metadata.
 * @module sim/experimentLibrary
 */

import { EXPERIMENT_CATALOG } from '#data/experimentCatalog.js';
import { renderCards, tagCls } from '#sim/experimentLibraryCards.js';
import { loadClassicExperiment } from '#sim/experiments.js';

const ALL_TAGS = [...new Set(EXPERIMENT_CATALOG.flatMap((e) => e.tags))];

export function bindLabDrawer() {
  const drawer = document.getElementById('labDrawer');
  const toggle = document.getElementById('btnToggleLab');
  const search = document.getElementById('labSearch');
  if (!drawer || !toggle) return;

  let activeTag = '';
  const refresh = () => renderCards(search?.value ?? '', activeTag);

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
          b.classList.toggle('ring-2', b.dataset.tag === activeTag);
          b.classList.toggle('scale-110', b.dataset.tag === activeTag);
          b.classList.toggle('opacity-50', !!(activeTag && b.dataset.tag !== activeTag));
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
      b.classList.remove('ring-2', 'scale-110', 'opacity-50');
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
    const stage = e.target.closest('.lab-stage-btn');
    const trigger = e.target.closest('.lab-trigger-btn');
    if (!stage && !trigger) return;
    const id = stage ? stage.dataset.labKey : trigger.dataset.labTrigger;
    loadClassicExperiment(id, { autoTrigger: !!trigger });
    drawer.classList.add('hidden');
    toggle.textContent = '🧪 Lab ▾';
  });
}
