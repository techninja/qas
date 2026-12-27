/**
 * Sim_Worker core: owns the Wasm kernel, the slot ↔ atom-id map, the frame counter and the
 * command queue. With no timers or messaging, `simWorker.js` and node tests drive it directly.
 *
 * Commands are applied only between `step_frame` calls (frame boundaries).
 * A command with `atFrame: N` waits until N frames have been stepped since
 * the last load/reset and is applied before frame N+1 is stepped, so a run
 * with the same scene, seed, preset and timestamped commands steps the same
 * sequence as the CLI (`qas_sim --spark-at N` fires before frame N+1).
 *
 * Command handlers live in `simCoreSceneCmds.js` / `simCoreControlCmds.js`, for the
 * Subatomic_Layer `simCoreCompCmds.js` / `simCoreDecayCmds.js` / `simCoreParticleCmds.js`,
 * Z_Placement `simCoreAddAtomZ.js`, the log forms `simCoreLogForms.js`; the snapshot builder
 * in `simCoreSnapshot.js`, read-only queries in `simCoreReads.js`; they share the context
 * object `c`. Relative imports only (worker scope has no import map).
 * @module sim/simCore
 */
import { SCENE_COMMANDS, stripLarge } from './simCoreSceneCmds.js';
import { CONTROL_COMMANDS } from './simCoreControlCmds.js';
import { COMP_COMMANDS } from './simCoreCompCmds.js';
import { DECAY_COMMANDS, DECAY_READS } from './simCoreDecayCmds.js';
import { PARTICLE_COMMANDS, PARTICLE_READS } from './simCoreParticleCmds.js';
import { ADD_ATOM_Z_COMMANDS } from './simCoreAddAtomZ.js';
import { LOG_FORMS } from './simCoreLogForms.js';
import { snapshot } from './simCoreSnapshot.js';
import { products, stateHash, status } from './simCoreReads.js';
import { initialState, afterStep } from './simCoreState.js';
export { EL_SYMBOLS } from './simCoreReads.js';

const MAX_LOG = 20000;
/** Commands that read state only; they are not recorded in the event log. */
const READS = new Set([
  'hash',
  'products',
  'eventLog',
  'listConfigs',
  'status',
  'compEvents',
  'ledger',
  ...DECAY_READS,
  ...PARTICLE_READS,
]);
const LAYER_COMMANDS = { ...COMP_COMMANDS, ...DECAY_COMMANDS, ...PARTICLE_COMMANDS };
const COMMANDS = { ...SCENE_COMMANDS, ...CONTROL_COMMANDS, ...LAYER_COMMANDS, ...ADD_ATOM_Z_COMMANDS }; // prettier-ignore

/**
 * @typedef {{ type: string, atFrame?: number, [k: string]: any }} Command
 */

/**
 * @param {any} wasm  The wasm-bindgen module (exports), already initialised.
 * @param {() => {buffer: ArrayBufferLike}} memory  Wasm memory getter.
 */
export function createSimCore(wasm, memory) {
  const st = initialState(wasm);
  /** @type {Command[]} */
  const deferred = [];
  const c = {
    wasm,
    memory,
    st,
    /** @type {Map<number, number>} */
    slotToId: new Map(),
    /** @type {Map<number, number>} */
    idToSlot: new Map(),
    /** @type {{frame: number, cmd: Command}[]} */
    log: [],
    /** @type {number[]} */
    events: [],
    slotOf: (id) => c.idToSlot.get(id),
    clearScene() {
      c.slotToId.clear();
      c.idToSlot.clear();
      deferred.length = 0;
      c.log.length = 0;
      c.events = [];
      Object.assign(st, { frame: 0, formed: 0, broken: 0, pauseAt: -1, sparkAt: -1, born: 0 });
      st.epoch++;
    },
    stepOnce,
    products: () => products(wasm),
    stateHash: () => stateHash(wasm),
    status: () => status(st, deferred.length),
  };

  /** Apply one command now. @param {Command} cmd */
  function applyNow(cmd) {
    if (!READS.has(cmd.type) && c.log.length < MAX_LOG)
      c.log.push({ frame: st.frame, cmd: (LOG_FORMS[cmd.type] ?? stripLarge)(cmd) });
    if (!Object.hasOwn(COMMANDS, cmd.type)) throw new Error(`unknown sim command: ${cmd.type}`);
    return COMMANDS[cmd.type](c, cmd);
  }

  /**
   * Apply a command now, or queue it when it carries a future `atFrame`.
   * @param {Command} cmd
   * @param {(value: any) => void} [done]  Called with the result when applied.
   */
  function submit(cmd, done) {
    st.cmdSeq = Math.max(st.cmdSeq, cmd.seq ?? st.cmdSeq);
    if (Number.isInteger(cmd.atFrame) && cmd.atFrame > st.frame) {
      deferred.push({ ...cmd, _done: done });
      return;
    }
    const v = applyNow(cmd);
    done?.(v);
  }

  /** Apply queued commands whose frame has come, in arrival order. */
  function applyDue() {
    if (!deferred.length) return;
    for (let k = 0; k < deferred.length;) {
      const d = deferred[k];
      if (d.atFrame <= st.frame) {
        deferred.splice(k, 1);
        const v = applyNow(d);
        d._done?.(v);
      } else k++;
    }
  }

  /** Step one frame at a boundary: due commands, armed spark, step, events. */
  function stepOnce() {
    applyDue();
    if (st.sparkAt === st.frame) {
      wasm.wasm_fire_ignition();
      st.sparkAt = -1;
    }
    afterStep(c, wasm.step_frame()); // kernel-born atoms' ids (task 3.21), bond events
    st.frame++;
    if (st.pauseAt >= 0 && st.frame >= st.pauseAt) {
      st.paused = true;
      st.pauseAt = -1;
    }
    applyDue();
  }

  return {
    st,
    submit,
    applyDue,
    stepOnce,
    snapshot: () => snapshot(c),
    products: c.products,
    stateHash: c.stateHash,
    status: c.status,
    slotToId: c.slotToId,
    idToSlot: c.idToSlot,
  };
}
