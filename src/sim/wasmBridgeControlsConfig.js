/**
 * Wasm bridge controls: named KernelConfig_Preset, sim speed, rates,
 * Plane_Alignment toggle and single step (split from wasmBridgeControls.js).
 * @module sim/wasmBridgeControlsConfig
 */

/**
 * Config / loop members of the controls object.
 * @param {import('#sim/wasmBridgeControls.js').ControlsWasm & { step_frame?: () => number, wasm_list_configs?: () => string }} wasm
 * @param {import('#sim/wasmBridgeControls.js').ControlsOptions} opts
 */
export function configControls(wasm, opts) {
  const step = opts.step ?? (() => wasm.step_frame?.());
  const onFrame = opts.onFrame ?? (() => {});
  const isPaused = opts.isPaused ?? (() => false);
  return {
    /**
     * Select a KernelConfig_Preset by name (Req 19.6). The kernel resets
     * Plane_Alignment to the preset's value; the returned `align` lets the
     * UI sync its toggle. Unknown names throw an Error whose message lists
     * the valid names; the active config is then unchanged.
     * @param {string} name
     * @returns {{ config: string, align: boolean }}
     */
    setConfig(name) {
      try {
        wasm.wasm_set_config(String(name));
      } catch (e) {
        throw e instanceof Error ? e : new Error(String(e));
      }
      return { config: wasm.wasm_get_config(), align: wasm.wasm_get_align() };
    },

    /** @returns {string} */
    getConfig: () => wasm.wasm_get_config(),

    /** KernelConfig_Preset names in `PRESETS` order (`wasm_list_configs`). @returns {string[]} */
    listConfigs() {
      try {
        return JSON.parse(wasm.wasm_list_configs?.() ?? '[]');
      } catch {
        return [];
      }
    },

    /**
     * Sim speed as a multiple of 60 steps/s; Infinity runs the Sim_Worker as
     * fast as the kernel goes. Throws for values that are not > 0.
     * @param {number} mult
     */
    setSpeed(mult) {
      const m = Number(mult);
      if (!(m > 0)) throw new RangeError(`Sim speed must be > 0, got ${mult}`);
      opts.setSpeed?.(m);
      return m;
    },

    /** Sim steps/s and render fps, or null when unknown. */
    rates: () => opts.rates?.() ?? null,

    /** Enable or disable Plane_Alignment (Req 15.5). @param {boolean} on */
    setAlign(on) {
      wasm.wasm_set_align(Boolean(on));
      return wasm.wasm_get_align();
    },

    /** @returns {boolean} */
    getAlign: () => wasm.wasm_get_align(),

    /**
     * Advance exactly one frame while paused, then refresh render and
     * Observables (Req 14.5). Does nothing while running.
     * @param {() => void} [refresh]  Overrides `onFrame` for this call.
     * @returns {boolean} true when a frame was stepped
     */
    stepOnce(refresh = onFrame) {
      if (!isPaused()) return false;
      step();
      refresh();
      return true;
    },
  };
}
