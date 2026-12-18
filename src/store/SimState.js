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
 * @property {number} kernelBathTemp  the kernel's Bath_Target in K from the newest Snapshot, NaN without one
 * @property {boolean} paused
 * @property {boolean} showGaussian
 * @property {boolean} showMonteCarlo
 * @property {boolean} showDipoles
 * @property {boolean} showMolLabels
 * @property {boolean} showSizeRings  the Size_Reference rings at ⟨r⟩ (rendererSizeRing.js), off by default
 * @property {boolean} showLobeLabels  the selected atom's per-lobe labels at close zoom (rendererLobeHints.js), on by default
 * @property {any[]} detectedClusters
 * @property {string|null} activeExperiment
 * @property {boolean} experimentCompleted
 * @property {'NONE'|'PARTIAL'|'COMPLETE'} experimentHighestVerdict
 * @property {import('#sim/hudVerdict.js').ProductRow[]} experimentProducts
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
  showSizeRings: false,
  showLobeLabels: true,
  detectedClusters: [],
  activeExperiment: null,
  activeExperimentSpec: null,
  experimentCompleted: false,
  experimentHighestVerdict: 'NONE', // running max for the Experiment_HUD (Req 13.4)
  experimentProducts: [], // ProductRow[] from sim/hudVerdict.js evaluateProducts
  pendingIgnition: null, // { type:'spark'|'thermal', frame? } — consumed by physics.js
  lastDeltaH: 0,
  audioEnabled: false,
  audioCtx: null,
  reactionLog: [],
  morseScale: 1.0,
  gamma: 0.05, // Langevin friction fs⁻¹ — 0.05 single molecule, 0.30 dense cluster
  pxPerPm: 0.56,
  // PBC domain size in pm — kept in sync with Wasm state by wasmBridge.
  // Renderer uses these (not canvas size) to draw ghost atoms at wrap edges.
  domainW: 2000.0,
  domainH: 1200.0,
  domainDepth: 600.0,
  domainPad: 75.0,
  // Isotropic confinement stiffness (kJ/mol/pm²). 0 = pure PBC.
  k_iso: 0.0,
  currentIgnition: null, // ignition block from current experiment spec
  atomDensity: null,
  bondOrders: new Map(),
  orbitalCoeffs: null,
  ehtAtomIds: [],
  ehtStep: 0,
  /** The Subatomic_Layer is on in the newest Snapshot (subatomic task 1.13). */
  subatomic: false,
  /**
   * The kernel's Bath_Target in K from the newest Snapshot (`snap.bathTemp`,
   * subatomic task 15.23), NaN until a version-3 Snapshot carries one. Only
   * the Snapshot mirror writes it; `bathTemp` and `targetBathTemp` stay the
   * page's control values.
   */
  kernelBathTemp: NaN,
  /** Sequence number of the last Command the newest Snapshot has applied. */
  cmdSeq: 0,
  /** 0..1 — 1=realtime, <1=slow-motion when step_frame() exceeds budget */
  timeScale: 1.0,
  /** EMA of step_frame() wall time in ms — updated each physics tick */
  stepMs: 0,
  /** Maximum launch speed in pm/fs at full aim-circle drag. Log-scaled slider.
   * Default 62 pm/fs ≈ 20 eV for H, 800 eV for Ar (slider=33 on 6-decade range). */
  launchMaxSpeedPmFs: 62.0,
  /**
   * Non-null while user is aiming a throw.
   * @type {{ids:Set<number>, comPx:{x:number,y:number}, curPx:{x:number,y:number}, radiusPx:number}|null}
   */
  aimState: null,
};

export default SimState;
console.log('[qas] SimState.js loaded');
