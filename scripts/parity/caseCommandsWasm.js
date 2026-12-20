/**
 * The raw Wasm_Build leg of one parity case command (canvas-first-ui task
 * 5.2, Req 13.4, 13.5): the case command applied by kernel slot through the
 * export the worker handler calls (`simCoreControlCmds.js`). The case
 * command, its CLI Commands_File entry, its Sim_Worker message and the
 * export each type calls are in `caseCommands.js`.
 * @module scripts/parity/caseCommandsWasm
 */
import { TICKLE_OPS } from "../../src/sim/simCoreCompCmds.js";
import { damping, isClear } from "./caseCommands.js";
import { wasmSpawn } from "./particles.js";
import { wasmAddAtom } from "./addAtoms.js";

/**
 * Apply case command `m` to the raw Wasm_Build by kernel slot, through the
 * export the worker handler calls (`simCoreControlCmds.js`).
 */
export function wasmApply(w, m) {
  switch (m.type) {
    case "bath":
      return w.wasm_set_bath(m.t, m.morseScale ?? 1);
    case "gamma":
      return w.wasm_set_gamma(m.g);
    case "config":
      return w.wasm_set_config(m.name);
    case "spark":
      return w.wasm_fire_ignition();
    case "trap":
      if (isClear(m)) return w.wasm_clear_trap(m.trapId);
      return m.slots
        ? w.wasm_set_group_trap(
            m.trapId,
            Uint32Array.from(m.slots),
            m.k,
            m.cap,
            m.x,
            m.y,
            ...damping(m),
          )
        : w.wasm_set_trap(
            m.trapId,
            m.slot,
            m.k,
            m.cap,
            m.x,
            m.y,
            ...damping(m),
          );
    case "impulse":
      for (const s of m.slots ?? [m.slot]) w.wasm_add_impulse(s, m.dvx, m.dvy);
      return true;
    case "tickle":
      return w.wasm_tickle(m.slot, TICKLE_OPS.indexOf(m.op));
    case "subatomic":
      w.wasm_set_subatomic(m.on === true);
      return w.wasm_get_subatomic();
    case "decayScale":
      return w.wasm_set_decay_scale(m.scale);
    case "crossSectionScale":
      return w.wasm_set_cross_section_scale(m.scale);
    case "rangeScale": // task 3.15's fixed case: a track that continues across frames
      return w.wasm_set_range_scale(m.scale);
    case "particle":
    case "emitPhoton": // task 5.12: Photon_Source Commands_File parity
    case "emitElectron": // task 7.3: Electron_Gun Commands_File parity
    case "emitNucleon": // task 3.32: `wasmSpawn` takes a beam to `wasm_emit_nucleon`
      return wasmSpawn(w, m);
    case "addAtom": // task 13.3, Z_Placement
      return wasmAddAtom(w, m);
    case "sceneBeam": // task 15.5, the Scene_Beam_Switch: whether the scene has a beam
      return w.wasm_scene_beam(m.on === true);
    default:
      throw new Error(`unknown command ${m.type}`);
  }
}
