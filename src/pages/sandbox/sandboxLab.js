/**
 * Lab page adapter: subscribes to snapshot ticks and experiment-change,
 * feeds the Lab_Engine, and carries out its effects.
 * Design Components 12, 13, 15 / guided-labs task 3.21.
 * @module pages/sandbox/sandboxLab
 */
import { idle, start, onObservation, onEpoch, stop } from '#sim/labEngine.js';
import { observe } from '#sim/labObserve.js';
import { hint, tick, initHints, showMePrimary } from '#sim/labHints.js';
import { loadProgress, saveProgress, touchProgress } from '#sim/labProgress.js';
import { noteLab } from '#sim/experimentState.js';
import { resetActionCounts, actionCounts } from './sandboxLabEvents.js';
import { hideHighlight } from './sandboxLabHighlight.js';
import { applyEffects } from './sandboxLabEffects.js';
import { stopDemo } from './sandboxLabDemo.js';

let _state = idle();
let _hints = initHints();
let _progress = loadProgress();
let _coach = null;
let _lastEpoch = -1;

const _fx = (effects) => {
  ({ progress: _progress } = applyEffects(effects, {
    state: _state,
    progress: _progress,
    coach: _coach,
  }));
};

/** Wire the lab adapter to the page. Call once after DOM ready. */
export function initLab() {
  _coach = document.querySelector('lab-coach');
  for (const [ev, fn] of [
    ['experiment-change', _onEntryChange],
    ['lab-coach:hint', _onHint],
    ['lab-coach:show-me', _onShowMe],
    ['lab-coach:skip', () => _stopLab('skip')],
    ['lab-restart', _onRestart],
    ['lab-exit-guide', () => _stopLab('exit')],
    ['lab-reset-progress', _onResetProgress],
  ])
    document.addEventListener(ev, fn);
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
    _fx(effects);
    _syncCoach();
    return;
  }
  _lastEpoch = snap.epoch;

  const obs = observe(snap, {
    tool: pageState.tool,
    selection: pageState.selection,
    geiger: pageState.geiger,
    actions: actionCounts(),
  });
  _hints = tick(_hints, 1);
  const { state, effects } = onObservation(_state, obs);
  _state = state;
  _fx(effects);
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
  noteLab(
    lab
      ? { id: lab.id, step, steps: lab.steps?.length ?? 0, done: done.length, doneIds: done, lab }
      : null,
  );
}

function _onEntryChange(e) {
  if (!e.detail?.lab && _state.status !== 'idle') _stopLab('entry-change');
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

function _stopLab(reason) {
  const { state, effects } = stop(_state, reason);
  _state = state;
  _fx(effects);
  hideHighlight();
  _syncCoach();
}

function _onRestart() {
  if (!_state.lab) return;
  startLab({ lab: _state.lab, scene: _state.lab.scene ?? {}, layers: _state.lab.layers ?? {} });
}

function _onResetProgress() {
  if (!_state.lab?.id) return;
  _progress = {
    ..._progress,
    labs: Object.fromEntries(Object.entries(_progress.labs).filter(([k]) => k !== _state.lab.id)),
  };
  saveProgress(_progress);
}

/** Start a lab from a package. */
export function startLab(pkg) {
  _hints = initHints();
  resetActionCounts();
  _lastEpoch = -1;
  const labId = pkg.lab?.id ?? pkg.id;
  const lab = pkg.lab?.id ? pkg.lab : { ...pkg.lab, id: labId };
  const doneBefore = _progress.labs[labId]?.doneSteps ?? [];
  _progress = touchProgress(_progress, labId, pkg.meta?.title ?? pkg.lab?.goal ?? labId);
  const { state, effects } = start(lab, pkg.scene, pkg.layers ?? {}, { doneBefore });
  _state = state;
  _fx(effects);
  _syncCoach();
}
