/**
 * Controls-shaped kernel facade over the Sim_Worker client, for
 * `createControls` (wasmBridgeControls.js). Split from simClient.js.
 * Relative imports only, so node tests can drive it over `worker_threads`.
 * @module sim/simClientProxy
 */

/**
 * @param {{ send: Function, request: Function, onError: (m: string) => void,
 *           local: { config: string, configs: string[], align: boolean, configPending: number } }} c
 */
export function createKernelProxy({ send, request, onError, local }) {
  return {
    wasm_set_bath: (t, morseScale) => void send('bath', { t, morseScale }),
    wasm_set_gamma: (g) => void send('gamma', { g }),
    wasm_set_volume_scale: (sx, sy, sz) => {
      if (![sx, sy, sz].every((v) => Number.isFinite(v) && v > 0)) return false;
      request('volume', { sx, sy, sz }).then((ok) => {
        if (!ok) onError(`volume scale (${sx}, ${sy}, ${sz}) rejected by the kernel`);
      });
      return true;
    },
    wasm_set_config: (name) => {
      const n = String(name);
      if (local.configs.length && !local.configs.includes(n)) {
        throw new Error(`unknown kernel config "${n}"; valid: ${local.configs.join(', ')}`);
      }
      local.config = n;
      local.configPending++;
      request('config', { name: n })
        .then((r) => {
          local.config = r.config;
          local.align = r.align;
          if (!r.ok) onError(r.error);
        })
        .finally(() => local.configPending--);
    },
    wasm_get_config: () => local.config,
    wasm_list_configs: () => JSON.stringify(local.configs),
    wasm_set_align: (on) => {
      local.align = Boolean(on);
      local.configPending++;
      request('align', { on: Boolean(on) })
        .then((v) => (local.align = v))
        .finally(() => local.configPending--);
    },
    wasm_get_align: () => local.align,
    step_frame: () => send('step', { n: 1 }),
  };
}
