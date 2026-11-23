/**
 * Sim_Worker core: interaction, thermostat, loop-control and read commands
 * (split from simCore.js). Each handler takes the core context `c` and the
 * command. Relative imports only (worker scope has no import map).
 * @module sim/simCoreControlCmds
 */
import { applyConfig } from './simCoreSceneCmds.js';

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
  impulse(c, cmd) {
    const slot = c.slotOf(cmd.id);
    if (slot === undefined) return false;
    c.wasm.wasm_add_impulse(slot, cmd.dvx, cmd.dvy);
    return true;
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
