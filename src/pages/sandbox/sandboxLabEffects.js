/**
 * Lab_Engine effect handlers: gate, progress, complete, layer effects.
 * Split from sandboxLab.js to stay within the 150-line gate.
 * @module pages/sandbox/sandboxLabEffects
 */
import { markStep, markDone } from '#sim/labProgress.js';
import { showHighlight, hideHighlight } from './sandboxLabHighlight.js';

/**
 * Apply a list of Lab_Engine effects.
 * @param {object[]} effects
 * @param {{ state: object, progress: object, coach: Element|null }} ctx
 * @returns {{ progress: object }}
 */
export function applyEffects(effects, ctx) {
  let { progress } = ctx;
  for (const eff of effects) {
    if (eff.kind === 'coach') {
      // caller syncs coach after applyEffects
    } else if (eff.kind === 'gate') {
      progress = _applyGate(eff, ctx.state, progress);
    } else if (eff.kind === 'progress') {
      progress = _saveProgress(eff, ctx.state, progress);
    } else if (eff.kind === 'complete') {
      progress = _onComplete(eff, ctx.state, progress);
    } else if (eff.kind === 'effect') {
      _applyLayerEffect(eff.effect);
    }
  }
  return { progress };
}

function _applyGate(eff, state, progress) {
  document.dispatchEvent(
    new CustomEvent('lab-gate', {
      detail: { allow: eff.allow, why: eff.why },
      bubbles: true,
    }),
  );
  const layout = {
    toolbar: document.getElementById('appToolbar'),
    handle: document.getElementById('toolbarHandle'),
  };
  if (eff.allow) {
    const highlights = state.lab?.steps?.[state.step]?.tools?.highlight ?? [];
    if (highlights.length) showHighlight(highlights[0], layout);
    else hideHighlight();
  } else {
    hideHighlight();
  }
  return progress;
}

function _saveProgress(eff, state, progress) {
  if (!state.lab) return progress;
  const id = state.lab.id;
  const stepId = eff.done[eff.done.length - 1] ?? '';
  return markStep(progress, id, stepId, {});
}

function _onComplete(_eff, state, progress) {
  if (!state.lab) return progress;
  const next = markDone(progress, state.lab.id, {});
  document.dispatchEvent(
    new CustomEvent('lab-complete', {
      detail: { lab: state.lab },
      bubbles: true,
    }),
  );
  return next;
}

function _applyLayerEffect(effect) {
  document.dispatchEvent(
    new CustomEvent('lab-layer-effect', {
      detail: { effect },
      bubbles: true,
    }),
  );
}
