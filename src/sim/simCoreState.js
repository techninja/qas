/**
 * Sim_Worker core: initial loop state, bond-event collection, the ids of
 * kernel-born atoms and the watched breakups (split from simCore.js).
 * Relative imports only (worker scope has no import map).
 * @module sim/simCoreState
 */
import { EVENT_STRIDE, MAX_EVENTS } from './simProtocol.js';
import { captureBreakups } from './simCoreBreakup.js';
import { collectTracks } from './simCoreTracks.js';
import { collectRadiation } from './simCoreEvents.js';
import { collectPhotolysis } from './simCorePhotolysis.js';

const KERNEL_EVENT_STRIDE = 3;
/**
 * Page id of an atom the kernel made from Radiation_Particle `pid` (a
 * stopped proton or α, subatomic task 3.21): `BORN_ID_BASE + pid`. The page
 * ids (`SimState.nextId`, 2¹⁶ per scene load) stay far below it, and f64
 * holds it exactly.
 */
export const BORN_ID_BASE = 2 ** 48;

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
    born: 0,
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

/**
 * Give every atom the kernel made since the last check its page id (task
 * 3.21): the kernel counts them (`wasm_atoms_born`), so the list is read
 * only when the count changes. A born slot without an id gets
 * `BORN_ID_BASE + particle id`, a pure function of the kernel state, so the
 * Snapshot, the bond events and every id Command name it the same way in
 * every run. `c.st.born` is the count seen, reset by a load.
 */
export function adoptBorn(c) {
  const n = c.wasm.wasm_atoms_born?.() ?? 0;
  if (n === c.st.born) return;
  c.st.born = n;
  const rows = c.wasm.get_born_atoms();
  for (let k = 0; k + 1 < rows.length; k += 2) {
    if (c.slotToId.has(rows[k])) continue;
    const id = BORN_ID_BASE + rows[k + 1];
    c.slotToId.set(rows[k], id);
    c.idToSlot.set(id, rows[k]);
  }
}

/**
 * After a step: adopt the kernel-born atoms, keep the watched breakups
 * (task 3.19), the frame's track vertices and Photon_Rays (task 3.27) and
 * its Particle_Births and Decay, Capture and Interaction_Events (task
 * 13.1, by page id) and its photolysis hits, the layer on or off (task
 * 15.8, by page id), then collect the `n` bond events.
 */
export function afterStep(c, n) {
  adoptBorn(c);
  captureBreakups(c);
  collectTracks(c);
  collectRadiation(c);
  collectPhotolysis(c);
  if (n > 0) collectEvents(c, n);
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
