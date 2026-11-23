/**
 * Sim_Worker core: initial loop state and bond-event collection (split from
 * simCore.js). Relative imports only (worker scope has no import map).
 * @module sim/simCoreState
 */
import { EVENT_STRIDE, MAX_EVENTS } from './simProtocol.js';

const KERNEL_EVENT_STRIDE = 3;

/** Fresh loop state; reads the kernel's config list and active config. */
export function initialState(wasm) {
  const st = {
    epoch: 0,
    frame: 0,
    cmdSeq: 0,
    formed: 0,
    broken: 0,
    paused: false,
    speed: 1,
    slowmo: 1,
    pauseAt: -1,
    sparkAt: -1,
    stepsPerSec: 0,
    box: [2000, 1200, 600],
    align: false,
    config: '',
    configs: /** @type {string[]} */ ([]),
  };
  try {
    st.configs = JSON.parse(wasm.wasm_list_configs?.() ?? '[]');
  } catch {
    st.configs = [];
  }
  st.config = wasm.wasm_get_config?.() ?? '';
  st.align = Boolean(wasm.wasm_get_align?.());
  return st;
}

/** Record the kernel's bond events of the last step (ids, not slots). */
export function collectEvents(c, n) {
  const ev = c.wasm.get_bond_events();
  for (let e = 0; e < n; e++) {
    const kind = ev[e * KERNEL_EVENT_STRIDE + 2];
    if (kind === 1) c.st.formed++;
    else c.st.broken++;
    if (c.events.length < MAX_EVENTS * EVENT_STRIDE) {
      c.events.push(
        c.slotToId.get(ev[e * KERNEL_EVENT_STRIDE]) ?? -1,
        c.slotToId.get(ev[e * KERNEL_EVENT_STRIDE + 1]) ?? -1,
        kind,
      );
    }
  }
}
