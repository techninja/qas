/**
 * Lab_Observer: build one Lab_Observation from a decoded Snapshot and
 * the page state. Pure — no Sim_Worker read, no kernel call.
 * Design Component 11 / guided-labs task 3.3.
 * @module sim/labObserve
 */
import { OBS } from "#sim/wasmBridgeViews.js";
import { observeMolecules } from "./labObserveMolecules.js";

/**
 * @typedef {Object} LabObservation
 * @property {number}   epoch
 * @property {number}   frame
 * @property {number}   atoms
 * @property {Map<string,number>} molecules   formula → count
 * @property {Map<string,number>} elements    symbol → count
 * @property {Map<string,number>} nuclides    "El-A" → count
 * @property {Map<number,string>} elementOf   atom id → symbol
 * @property {Set<string>}        bonds       "minId:maxId" keys
 * @property {Map<string,number>} bondPairs   "El-El" → count
 * @property {number}   formed    cumulative bond-formed counter
 * @property {number}   broken    cumulative bond-broken counter
 * @property {number}   temperature  K from OBS.T
 * @property {number[]} box       [W, H, D] pm
 * @property {string}   tool      active tool key
 * @property {object|null} selection
 * @property {{ placed: boolean, total: number }} geiger
 * @property {Map<string,number>} actions     action key → count since load
 */

/**
 * @typedef {Object} PageState
 * @property {string}   tool
 * @property {{ id: number, element: string, formula: string } | null} selection
 * @property {{ det: object|null, total: number }} geiger
 * @property {Map<string,number>} actions
 */

/**
 * Build a Lab_Observation from a decoded snapshot and page state.
 * @param {import('#sim/simProtocol.js').DecodedSnapshot} snap
 * @param {PageState} page
 * @returns {LabObservation}
 */
export function observe(snap, page) {
  const { molecules, elements, nuclides, elementOf, bonds, bondPairs } =
    observeMolecules(snap);
  return {
    epoch: snap.epoch,
    frame: snap.frame,
    atoms: snap.nAtoms,
    molecules,
    elements,
    nuclides,
    elementOf,
    bonds,
    bondPairs,
    formed: snap.formed,
    broken: snap.broken,
    temperature: snap.obs[OBS.T] ?? 0,
    box: snap.box,
    tool: page.tool ?? "explore",
    selection: page.selection ?? null,
    geiger: {
      placed: Boolean(page.geiger?.det),
      total: page.geiger?.total ?? 0,
    },
    actions: page.actions ?? new Map(),
  };
}
