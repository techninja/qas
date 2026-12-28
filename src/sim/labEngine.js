/**
 * Lab_Engine: pure step reducer driven by the page adapter.
 * Design Component 12 / guided-labs task 3.10.
 * @module sim/labEngine
 */
import { evalCondition } from "./labConditionEval.js";
export { idle, start } from "./labEngineStart.js";

/**
 * Feed a new observation. Returns updated state and any effects.
 * @param {import('./labEngineStart.js').EngineState} state
 * @param {import('./labObserve.js').LabObservation} obs
 * @returns {{ state: import('./labEngineStart.js').EngineState, effects: import('./labEngineStart.js').Effect[] }}
 */
export function onObservation(state, obs) {
  if (state.status === "idle" || state.status === "summary")
    return { state, effects: [] };

  // First observation after load → start running
  if (state.status === "loading") {
    const next = {
      ...state,
      status: "running",
      step: 0,
      baseline: obs,
      epoch: obs.epoch,
    };
    return {
      state: next,
      effects: [{ kind: "coach", step: 0, lab: state.lab }],
    };
  }

  if (state.status !== "running" && state.status !== "completing")
    return { state, effects: [] };

  // Discard observations from a different epoch
  if (obs.epoch !== state.epoch) return { state, effects: [] };

  const { lab, step, done, baseline } = state;
  const steps = lab?.steps ?? [];
  if (step >= steps.length) return { state, effects: [] };

  const currentStep = steps[step];
  if (!evalCondition(currentStep.success, baseline, obs))
    return { state, effects: [] };

  // Step complete
  const newDone = [...done, currentStep.id];
  const nextStep = step + 1;
  const effects = [{ kind: "progress", done: newDone, step: nextStep }];

  if (nextStep >= steps.length) {
    effects.push({ kind: "complete", lab });
    return {
      state: { ...state, status: "completing", step: nextStep, done: newDone },
      effects,
    };
  }

  const ns = steps[nextStep];
  effects.push(
    { kind: "gate", allow: ns.tools?.only ?? null, why: ns.tools?.why },
    { kind: "coach", step: nextStep, lab },
  );
  return {
    state: { ...state, step: nextStep, done: newDone, baseline: obs },
    effects,
  };
}

/**
 * Handle a new epoch (reset/reload/clear) while running → restart at step 1.
 * @param {import('./labEngineStart.js').EngineState} state
 * @param {number} epoch
 */
export function onEpoch(state, epoch) {
  if (state.status === "idle" || !state.lab) return { state, effects: [] };
  const next = {
    ...state,
    status: "loading",
    step: 0,
    baseline: null,
    epoch,
    done: [],
  };
  return { state: next, effects: [{ kind: "coach", step: 0, lab: state.lab }] };
}

/**
 * Stop the lab (skip, exit, other entry loaded).
 * @param {import('./labEngineStart.js').EngineState} state
 * @param {string} _reason
 */
export function stop(state, _reason) {
  const effects = [
    { kind: "gate", allow: null },
    { kind: "coach", step: -1, lab: null },
  ];
  if (state.done.length > 0)
    effects.push({ kind: "progress", done: state.done, step: state.step });
  return {
    state: {
      lab: null,
      status: "idle",
      step: 0,
      baseline: null,
      epoch: -1,
      done: [],
      doneBefore: state.done,
      startedAt: 0,
    },
    effects,
  };
}
