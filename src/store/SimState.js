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
 * @property {Set<number>} selectedMoleculeIds
 * @property {number|null} lastTapAtomId
 * @property {number} lastTapTime
 * @property {number} pointerX
 * @property {number} pointerY
 * @property {number} bathTemp
 * @property {number} targetBathTemp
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
 * @property {number} morseScale
 * @property {Float64Array|null} atomDensity
 * @property {Map<string,number>} bondOrders
 * @property {Float64Array|null} orbitalCoeffs
 * @property {number[]} ehtAtomIds
 * @property {number} ehtStep
 */

/** @type {SimState} */
const SimState = {
  atoms: [],
  bonds: [],
  waves: [],
  nextId: 1,
  selectedAtomId: null,
  draggingAtomId: null,
  selectedMoleculeIds: new Set(),
  lastTapAtomId: null,
  lastTapTime: 0,
  pointerX: 0,
  pointerY: 0,
  bathTemp: 298,
  targetBathTemp: 298,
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
  morseScale: 1.0,
  pxPerPm: 0.56,
  atomDensity: null,
  bondOrders: new Map(),
  orbitalCoeffs: null,
  ehtAtomIds: [],
  ehtStep: 0,
  /** 0..1 — 1=realtime, <1=slow-motion aiming mode */
  timeScale: 1.0,
  /** Maximum launch speed in pm/fs at full aim-circle drag. Log-scaled slider.
   * Default 44 pm/fs ≈ 10 eV for H, 400 eV for Ar (slider=33 on 6-decade range). */
  launchMaxSpeedPmFs: 44.0,
  /**
   * Non-null while user is aiming a throw.
   * @type {{ids:Set<number>, comPx:{x:number,y:number}, curPx:{x:number,y:number}, radiusPx:number}|null}
   */
  aimState: null,
};

export default SimState;
console.log('[qas] SimState.js loaded');
