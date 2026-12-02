/**
 * Cached `Float64Array` views over wasm memory for the Observables and the
 * Transition_Pair buffer (Req 9.5, 11.5). A view is rebuilt only when
 * `memory.buffer` changes identity (memory growth detaches the old buffer)
 * or the kernel pointer changes (`wasm_init` / scene load builds a new State).
 * @module sim/wasmBridgeViews
 */
import { OBS_LEN, OBS_EXT_WORK } from '#sim/simProtocolLayout.js';

export { OBS_LEN };

/** Observables layout, matching `OBS_*` in wasm-kernel/src/physics/types.rs. */
export const OBS = Object.freeze({
  FRAME: 0,
  T: 1,
  P: 2,
  KE: 3,
  PE: 4,
  ETOT: 5,
  NTRANS: 6,
  NBONDS: 7,
  OVERFLOW: 8,
  QEQ_FAIL: 9,
  FRAG_CHANGES: 10,
  /** External_Work, kJ/mol (canvas-first-ui Req 10.1). */
  EXT_WORK: OBS_EXT_WORK,
});
/** Transition_Pair stride `[i, j, bo]` and capacity (`MAX_TRANSITIONS`). */
export const TRANSITION_STRIDE = 3;
export const MAX_TRANSITIONS = 512;

/**
 * @typedef {object} ViewExports
 * @property {() => number} obs_ptr
 * @property {() => number} transitions_ptr
 * @property {() => number} transitions_len
 */

/**
 * @typedef {object} WasmViews
 * @property {() => Float64Array} obs  Observables view (length OBS_LEN).
 * @property {() => {view: Float64Array, count: number}} transitions
 *   Full-capacity Transition_Pair view and the pair count of the last frame.
 */

/**
 * Create a cached view reader.
 * @param {() => {buffer: ArrayBuffer} | null | undefined} getMemory
 * @param {ViewExports} exports
 * @returns {WasmViews}
 */
export function createViews(getMemory, exports) {
  const obsCache = { buffer: null, ptr: -1, view: null };
  const trCache = { buffer: null, ptr: -1, view: null };

  /**
   * @param {{buffer: any, ptr: number, view: Float64Array|null}} c
   * @param {number} ptr
   * @param {number} len
   */
  const viewOf = (c, ptr, len) => {
    const buffer = getMemory().buffer;
    if (c.view === null || c.buffer !== buffer || c.ptr !== ptr) {
      c.view = new Float64Array(buffer, ptr, len);
      c.buffer = buffer;
      c.ptr = ptr;
    }
    return c.view;
  };

  return {
    obs: () => viewOf(obsCache, exports.obs_ptr(), OBS_LEN),
    transitions: () => {
      const view = viewOf(trCache, exports.transitions_ptr(), MAX_TRANSITIONS * TRANSITION_STRIDE);
      const count = Math.min(exports.transitions_len(), MAX_TRANSITIONS);
      return { view, count };
    },
  };
}
