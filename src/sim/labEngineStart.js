/**
 * Lab_Engine start helpers: idle state and the start function.
 * Split from labEngine.js to stay within the 150-line gate.
 * @module sim/labEngineStart
 */
import { layerEffects } from './labLayers.js';

/**
 * @typedef {'idle'|'loading'|'running'|'completing'|'summary'} EngineStatus
 * @typedef {{ lab: object|null, status: EngineStatus, step: number,
 *   baseline: object|null, epoch: number, done: string[],
 *   doneBefore: string[], startedAt: number }} EngineState
 * @typedef {{ kind: string, [k: string]: unknown }} Effect
 */

/** @returns {EngineState} */
export const idle = () => ({
  lab: null,
  status: 'idle',
  step: 0,
  baseline: null,
  epoch: -1,
  done: [],
  doneBefore: [],
  startedAt: 0,
});

/**
 * Start a lab: emit load effects, gate and coach for step 1.
 * @param {object} lab
 * @param {object} scene  Scene_Ref
 * @param {object} [layers]
 * @param {{ doneBefore?: string[] }} [opts]
 * @returns {{ state: EngineState, effects: Effect[] }}
 */
export function start(lab, scene, layers = {}, { doneBefore = [] } = {}) {
  const state = {
    lab,
    status: 'loading',
    step: 0,
    baseline: null,
    epoch: -1,
    done: [],
    doneBefore,
    startedAt: Date.now(),
  };
  const effects = [
    ...layerEffects(scene, layers).map((e) => ({ kind: 'effect', effect: e })),
    {
      kind: 'gate',
      allow: lab.steps[0]?.tools?.only ?? null,
      why: lab.steps[0]?.tools?.why,
    },
    { kind: 'coach', step: 0, lab },
  ];
  return { state, effects };
}
