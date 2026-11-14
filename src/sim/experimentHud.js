/**
 * Experiment HUD DOM updater.
 * @module sim/experimentHud
 */

import SimState from '#store/SimState.js';
import { CLASSIC_EXPERIMENTS } from '#sim/experiments.js';

export function updateExperimentHud(completed = false) {
  const hud = document.getElementById('expGuideHud');
  if (!hud) return;
  if (!SimState.activeExperiment || !CLASSIC_EXPERIMENTS[SimState.activeExperiment]) {
    hud.classList.add('hidden');
    return;
  }
  hud.classList.remove('hidden');
  const spec = CLASSIC_EXPERIMENTS[SimState.activeExperiment];
  document.getElementById('expTitleHud').textContent = spec.title;
  const badge = document.getElementById('expStateBadge'),
    dot = document.getElementById('expStatusDot'),
    prompt = document.getElementById('expPromptHud');
  if (completed) {
    SimState.experimentCompleted = true;
    badge.textContent = 'Reaction Triggered!';
    badge.className =
      'text-[10px] mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 border border-emerald-500/50';
    dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
    prompt.textContent = spec.doneText;
  } else {
    badge.textContent = 'Metastable · Needs Eₐ';
    badge.className =
      'text-[10px] mono uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40';
    dot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-ping';
    prompt.textContent = spec.prompt;
  }
}
