/**
 * Sim_Worker core: interaction (drag, trap, impulse), thermostat, the
 * Scene_Beam_Switch, loop-control and read commands (split from simCore.js).
 * Each handler takes the core context `c` and the command. Commands address
 * atoms by id and the handlers map ids → kernel slots; `trap`, `impulse` and
 * `sceneBeam` with `atFrame: f` are applied by `simCore.js` `applyDue` before
 * frame f+1 is stepped, as the CLI `--commands` replay applies them.
 * Relative imports only (worker scope has no import map).
 * @module sim/simCoreControlCmds
 */
import { applyConfig } from './simCoreSceneCmds.js';

/** Kernel `MAX_TRAPS` (`wasm-kernel/src/physics/types.rs`): trap ids are 0..15. */
export const MAX_TRAPS = 16;

/** Kernel slots of `ids` in list order; ids that map to no slot are dropped. */
function slotsOf(c, ids) {
  const out = [];
  for (const id of ids) {
    const s = c.slotOf(id);
    if (s !== undefined) out.push(s);
  }
  return out;
}

/**
 * Set, update or clear Trap `trapId` (canvas-first-ui Req 12.3, 12.5), as
 * the CLI Commands_File `trap` does by slot. Single by `id` (`id < 0`
 * clears); group by `ids` (a molecule), mapped to slots in list order.
 * A removed atom (an id with no slot) clears the trap; a group drops its
 * unmapped ids and clears when none is left. The target is `x`, `y` in pm
 * (the Commands_File names `tx`, `ty` are accepted too). The optional
 * damping `c` and target velocity `vx`, `vy` (Commands_File `vtx`, `vty`;
 * Req 12.7, the Force_Hand) pass as 0 when absent, the undamped trap. A
 * `trapId` outside 0..MAX_TRAPS-1, or an `ids` that is not a non-empty
 * array, is ignored with no kernel call (the CLI rejects such an entry).
 * Returns true when the kernel set the trap; false after a clear or when it
 * rejected the values.
 */
function trap(c, cmd) {
  const id = cmd.trapId;
  if (!Number.isInteger(id) || id < 0 || id >= MAX_TRAPS) return false;
  if (cmd.ids !== undefined && (!Array.isArray(cmd.ids) || cmd.ids.length === 0)) return false;
  const [tx, ty] = [cmd.x ?? cmd.tx ?? 0, cmd.y ?? cmd.ty ?? 0];
  const damp = [cmd.c ?? 0, cmd.vx ?? cmd.vtx ?? 0, cmd.vy ?? cmd.vty ?? 0];
  const group = cmd.ids !== undefined;
  const slots = group ? slotsOf(c, cmd.ids) : cmd.id < 0 ? [] : slotsOf(c, [cmd.id]);
  if (slots.length === 0) {
    c.wasm.wasm_clear_trap(id);
    return false;
  }
  const { k, cap } = cmd;
  const set = group
    ? c.wasm.wasm_set_group_trap(id, Uint32Array.from(slots), k, cap, tx, ty, ...damp)
    : c.wasm.wasm_set_trap(id, slots[0], k, cap, tx, ty, ...damp);
  return Boolean(set);
}

function volume(c, cmd) {
  const { st } = c;
  const ok = c.wasm.wasm_set_volume_scale(cmd.sx, cmd.sy ?? cmd.sx, cmd.sz ?? cmd.sy ?? cmd.sx);
  if (ok) {
    st.box = [
      st.box[0] * cmd.sx,
      st.box[1] * (cmd.sy ?? cmd.sx),
      st.box[2] * (cmd.sz ?? cmd.sy ?? cmd.sx),
    ];
  }
  return ok;
}

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const CONTROL_COMMANDS = {
  drag(c, cmd) {
    const slot = cmd.id < 0 ? -1 : (c.slotOf(cmd.id) ?? -1);
    c.wasm.wasm_set_drag(slot, cmd.x ?? 0, cmd.y ?? 0);
    return slot >= 0;
  },
  trap,
  /**
   * Velocity impulse (pm/fs) on atom `id`, or on each of `ids` in list
   * order (the Commands_File `slots` form); ids with no slot are skipped.
   */
  impulse(c, cmd) {
    const slots = slotsOf(c, Array.isArray(cmd.ids) ? cmd.ids : [cmd.id]);
    for (const s of slots) c.wasm.wasm_add_impulse(s, cmd.dvx, cmd.dvy);
    return slots.length > 0;
  },
  bath(c, cmd) {
    c.wasm.wasm_set_bath(cmd.t, cmd.morseScale ?? 1);
    return true;
  },
  gamma(c, cmd) {
    c.wasm.wasm_set_gamma(cmd.g);
    return true;
  },
  volume,
  config: (c, cmd) => applyConfig(c, cmd.name),
  align(c, cmd) {
    c.wasm.wasm_set_align(Boolean(cmd.on));
    c.st.align = Boolean(c.wasm.wasm_get_align());
    return c.st.align;
  },
  fireIgnition: (c) => Boolean(c.wasm.wasm_fire_ignition()),
  /**
   * Scene_Beam_Switch (task 15.5): the scene beam from the next boundary on, `on` as the logged
   * boolean (`simCoreLogForms.js`); `{ on, beam }`, `beam` whether the scene has one.
   */
  sceneBeam(c, cmd) {
    const on = Boolean(cmd.on);
    return { on, beam: Boolean(c.wasm.wasm_scene_beam(on)) };
  },
  spark(c, cmd) {
    if (c.wasm.wasm_fire_ignition()) return 'ignition';
    c.wasm.wasm_spark(cmd.cx ?? c.st.box[0] / 2, cmd.cy ?? c.st.box[1] / 2);
    return 'spark';
  },
  inject(c, cmd) {
    c.wasm.wasm_inject_energy(cmd.mode, cmd.elA ?? 255, cmd.elB ?? 255, cmd.energy ?? 0);
    return true;
  },
  pause(c, cmd) {
    c.st.paused = Boolean(cmd.on);
    return c.st.paused;
  },
  step(c, cmd) {
    const n = Math.max(0, Math.floor(cmd.n ?? 1));
    for (let k = 0; k < n; k++) c.stepOnce();
    return c.st.frame;
  },
  speed(c, cmd) {
    c.st.speed = cmd.value === null || cmd.value === undefined ? Infinity : Number(cmd.value);
    return c.st.speed;
  },
  slowmo(c, cmd) {
    c.st.slowmo = Number(cmd.factor) > 0 ? Number(cmd.factor) : 1;
    return c.st.slowmo;
  },
  pauseAt(c, cmd) {
    const { st } = c;
    st.pauseAt = Number.isInteger(cmd.frame) ? cmd.frame : -1;
    if (st.pauseAt >= 0 && st.frame >= st.pauseAt) st.paused = true;
    return st.pauseAt;
  },
  hash: (c) => c.stateHash(),
  products: (c) => c.products(),
  eventLog: (c) => c.log.slice(),
  listConfigs: (c) => c.st.configs.slice(),
  status: (c) => c.status(),
};
