/**
 * Simulation state — mutable singleton shared across all sim modules.
 * @module store/SimState
 */

/**
 * @typedef {Object} SimState
 * @property {import('../sim/atomManager.js').Atom[]} atoms
 * @property {import('../sim/atomManager.js').Bond[]} bonds
 * @property {{ x:number, y:number, r:number, maxR:number, alpha:number, color:string }[]} waves
 * @property {number} nextId
 * @property {number|null} selectedAtomId
 * @property {number|null} draggingAtomId
 * @property {number} pointerX
 * @property {number} pointerY
 * @property {number} bathTemp
 * @property {boolean} paused
 * @property {boolean} showGaussian
 * @property {boolean} showMonteCarlo
 * @property {boolean} showDipoles
 * @property {boolean} showMolLabels
 * @property {any[]} detectedClusters
 * @property {string|null} activeExperiment
 * @property {boolean} experimentCompleted
 * @property {number} lastDeltaH
 * @property {boolean} audioEnabled
 * @property {AudioContext|null} audioCtx
 * @property {{ time:string, text:string, deltaH:number, tag:string }[]} reactionLog
 */

/** @type {SimState} */
const SimState = {
  atoms: [],
  bonds: [],
  waves: [],
  nextId: 1,
  selectedAtomId: null,
  draggingAtomId: null,
  pointerX: 0,
  pointerY: 0,
  bathTemp: 298,
  paused: false,
  showGaussian: true,
  showMonteCarlo: true,
  showDipoles: true,
  showMolLabels: true,
  detectedClusters: [],
  activeExperiment: null,
  experimentCompleted: false,
  lastDeltaH: 0,
  audioEnabled: false,
  audioCtx: null,
  reactionLog: [],
};

export default SimState;
console.log('[qas] SimState.js loaded');
