/**
 * Lab page adapter: subscribes to snapshot ticks and experiment-change,
 * feeds the Lab_Engine, and carries out its effects.
 * Design Components 12, 13, 15 / guided-labs task 3.21.
 * @module pages/sandbox/sandboxLab
 */
import { idle, start, onObservation, onEpoch, stop } from '#sim/labEngine.js';
import { observe } from '#sim/labObserve.js';
import { hint, tick, initHints, showMePrimary } from '#sim/labHints.js';
import { loadProgress } from '#sim/labProgress.js';
import { resetActionCounts, actionCounts } from './sandboxLabEvents.js';
import { hideHighlight } from './sandboxLabHighlight.js';
import { applyEffects } from './sandboxLabEffects.js';
import { stopDemo } from './sandboxLabDemo.js';

let _state = idle();
let _hints = initHints();
let _progress = loadProgress();
let _coach = null;
let _lastEpoch = -1;

/** Wire the lab adapter to the page. Call once after DOM ready. */
export function initLab() {
  _coach = document.querySelector('lab-coach');
  document.addEventListener('experiment-change', _onEntryChange);
  document.addEventListener('lab-coach:hint', _onHint);
  document.addEventListener('lab-coach:show-me', _onShowMe);
  document.addEventListener('lab-coach:skip', _onSkip);
}

/** Feed a new decoded snapshot (call from the snapshot tick). */
export function labTick(snap, pageState) {
  if (_state.status === 'idle') return;

  if (snap.epoch !== _lastEpoch && _lastEpoch !== -1) {
    const { state, effects } = onEpoch(_state, snap.epoch);
    _state = state;
    _lastEpoch = snap.epoch;
    resetActionCounts();
    _hints = initHints();
    ({ progress: _progress } = applyEffects(effects, {
      state: _state,
      progress: _progress,
      coach: _coach,
    }));
    _syncCoach();
    return;
  }
  _lastEpoch = snap.epoch;

  const page = {
    tool: pageState.tool,
    selection: pageState.selection,
    geiger: pageState.geiger,
    actions: actionCounts(),
  };
  const obs = observe(snap, page);
  _hints = tick(_hints, 1);

  const { state, effects } = onObservation(_state, obs);
  _state = state;
  ({ progress: _progress } = applyEffects(effects, {
    state: _state,
    progress: _progress,
    coach: _coach,
  }));
  _syncCoach();
}

function _syncCoach() {
  if (!_coach) return;
  const { lab, step, done } = _state;
  _coach.lab = lab ?? null;
  _coach.step = step;
  _coach.done = done;
  _coach.hints = _hints;
  _coach.showMePrimary = showMePrimary(_hints, lab?.steps?.[step]?.hints?.length ?? 0);
}

function _onEntryChange(e) {
  if (!e.detail?.lab && _state.status !== 'idle') {
    const { state, effects } = stop(_state, 'entry-change');
    _state = state;
    ({ progress: _progress } = applyEffects(effects, {
      state: _state,
      progress: _progress,
      coach: _coach,
    }));
    hideHighlight();
    _syncCoach();
  }
}

function _onHint() {
  const total = _state.lab?.steps?.[_state.step]?.hints?.length ?? 0;
  _hints = hint(_hints, total);
  _syncCoach();
}

function _onShowMe() {
  const step = _state.lab?.steps?.[_state.step];
  if (!step?.showMe) return;
  stopDemo();
  document.dispatchEvent(
    new CustomEvent('lab-show-me', {
      detail: { actions: step.showMe },
      bubbles: true,
    }),
  );
}

function _onSkip() {
  const { state, effects } = stop(_state, 'skip');
  _state = state;
  ({ progress: _progress } = applyEffects(effects, {
    state: _state,
    progress: _progress,
    coach: _coach,
  }));
  hideHighlight();
  _syncCoach();
}

/** Start a lab from a package. */
export function startLab(pkg) {
  _hints = initHints();
  resetActionCounts();
  _lastEpoch = -1;
  const doneBefore = _progress.labs[pkg.lab?.id ?? pkg.id]?.doneSteps ?? [];
  const { state, effects } = start(pkg.lab, pkg.scene, pkg.layers ?? {}, { doneBefore });
  _state = state;
  ({ progress: _progress } = applyEffects(effects, {
    state: _state,
    progress: _progress,
    coach: _coach,
  }));
  _syncCoach();
}
