/**
 * Layer-to-Command mapping: Scene_Ref and Layer_Settings to the fixed
 * Command sequence the Lab_Engine sends at load and reset.
 * Design Component 9 / guided-labs task 3.8.
 * @module sim/labLayers
 */

/**
 * @typedef {{ type: string, args: object }} Cmd
 * @typedef {{ kind: 'cmd', cmd: Cmd } | { kind: 'op', op: string, args: object }} Effect
 */

/** @param {string} type @param {object} [args] @returns {Effect} */
const cmd = (type, args = {}) => ({ kind: "cmd", cmd: { type, args } });
/** @param {string} op @param {object} [args] @returns {Effect} */
const op = (op, args = {}) => ({ kind: "op", op, args });

/**
 * Produce the ordered list of Effects for a Scene_Ref and Layer_Settings.
 * The page adapter carries out `op` effects; the walkthrough shim does the same.
 * @param {{ builtin?: string, seed?: number, empty?: object }} scene
 * @param {object} [layers]
 * @returns {Effect[]}
 */
export function layerEffects(scene, layers = {}) {
  const effects = [];

  // 1. Scene load
  if (scene.builtin) {
    effects.push(
      cmd("loadScene", {
        id: scene.builtin,
        ...(scene.seed !== undefined ? { seed: scene.seed } : {}),
      }),
    );
  } else if (scene.empty) {
    const {
      box_pm: [w, h, d],
      bath_k,
      gamma,
    } = scene.empty;
    effects.push(cmd("clear"));
    effects.push(cmd("setBounds", { w, h, d }));
    effects.push(cmd("bath", { t: bath_k }));
    effects.push(cmd("gamma", { g: gamma }));
  }

  // 2. Layer settings in fixed order
  if (layers.config !== undefined)
    effects.push(cmd("config", { name: layers.config }));
  if (layers.subatomic !== undefined)
    effects.push(cmd("subatomic", { on: layers.subatomic }));
  if (layers.decayClock !== undefined) {
    if (layers.decayClock === "auto") {
      effects.push(op("decayMode", { mode: "auto" }));
    } else {
      effects.push(cmd("decayScale", { scale: layers.decayClock }));
    }
  }
  if (layers.crossSection !== undefined)
    effects.push(cmd("crossSectionScale", { scale: layers.crossSection }));
  if (layers.rangeScale !== undefined)
    effects.push(cmd("rangeScale", { scale: layers.rangeScale }));

  // 3. Beam setting last (page op — Beam_Control's own path)
  if (layers.beam !== undefined) effects.push(op("beam", layers.beam));

  return effects;
}
