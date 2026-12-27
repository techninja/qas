/**
 * Experiment HUD DOM updater.
 * Shows each expected product's live count against its min_count and the
 * highest verdict reached so far (Req 13.4).
 * @module sim/experimentHud
 */

import SimState from '#store/SimState.js';
import { CLASSIC_EXPERIMENTS } from '#sim/experiments.js';
import { getExperiment } from '#data/experimentCatalog.js';
import { stagedBadge } from '#sim/experimentBadge.js';

const VERDICT_CLS = {
  NONE: 'text-slate-400',
  PARTIAL: 'text-amber-300',
  COMPLETE: 'text-emerald-300',
};

let _lastSig = '';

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
    const best = SimState.experimentHighestVerdict;
    badge.textContent = best && best !== 'NONE' ? `Reaction · ${best}` : 'Reaction Triggered!';
    badge.className =
      'text-[10px] mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 border border-emerald-500/50';
    dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
    prompt.textContent = spec.doneText;
  } else {
    // A chemistry scene waits for Eₐ; a subatomic one decays or captures on its own (task 3.16).
    const face = stagedBadge(getExperiment(SimState.activeExperiment));
    badge.textContent = face.text;
    badge.className = `text-[10px] mono uppercase px-1.5 py-0.5 rounded ${face.cls}`;
    dot.className = `w-2 h-2 rounded-full ${face.dot}`;
    prompt.textContent = spec.prompt;
  }
  _lastSig = '';
  updateProductHud();
}

/** Rows to show: live rows if polled, else the expected list at count 0. */
function currentRows() {
  if (SimState.experimentProducts?.length) return SimState.experimentProducts;
  return (SimState.activeExperimentSpec?.expected_products ?? []).map((p) => ({
    formula: p.formula,
    count: 0,
    min_count: p.min_count,
    verdict: p.verdict,
    met: false,
  }));
}

/** Find or create the product panel inside #expGuideHud. */
function productPanel(hud) {
  let el = document.getElementById('expProductsHud');
  if (!el) {
    el = document.createElement('div');
    el.id = 'expProductsHud';
    el.className = 'mt-1.5 pt-1.5 border-t border-slate-800 text-[11px] mono flex flex-col gap-0.5';
    hud.appendChild(el);
  }
  return el;
}

/** Refresh product counts and highest verdict. Cheap no-op when nothing changed. */
export function updateProductHud() {
  const hud = document.getElementById('expGuideHud');
  if (!hud) return;
  const rows = currentRows();
  const best = SimState.experimentHighestVerdict ?? 'NONE';
  const sig = best + '|' + rows.map((r) => `${r.formula}:${r.count}`).join(',');
  if (sig === _lastSig && document.getElementById('expProductsHud')) return;
  _lastSig = sig;

  const panel = productPanel(hud);
  panel.classList.toggle('hidden', rows.length === 0);
  panel.replaceChildren();
  for (const r of rows) {
    const line = document.createElement('div');
    line.className = 'flex justify-between gap-3';
    const name = document.createElement('span');
    name.className = r.met ? 'text-emerald-300' : 'text-slate-300';
    name.textContent = `${r.met ? '✓' : '·'} ${r.formula}  ${r.count}/${r.min_count}`;
    const tier = document.createElement('span');
    tier.className = 'text-slate-500 uppercase';
    tier.textContent = r.verdict;
    line.append(name, tier);
    panel.appendChild(line);
  }
  const summary = document.createElement('div');
  summary.className = 'flex justify-between gap-3 mt-0.5';
  const label = document.createElement('span');
  label.className = 'text-slate-400';
  label.textContent = 'Highest verdict';
  const value = document.createElement('span');
  value.id = 'expHighestVerdict';
  value.className = `${VERDICT_CLS[best] ?? VERDICT_CLS.NONE} font-semibold uppercase`;
  value.textContent = best;
  summary.append(label, value);
  panel.appendChild(summary);
}
