/**
 * Lab_Walkthrough_Test kit: load a package, apply layer effects, translate
 * Demo_Actions into core commands, step the core, decode snapshots and build
 * Lab_Observations. Node-only; no DOM, no import map.
 * Design Component 21 / guided-labs task 3.27.
 * @module scripts/labs/walkthroughKit
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSimCore } from '../../src/sim/simCore.js';
import { decodeSnapshot } from '../../src/sim/simProtocolDecode.js';
import { layerEffects } from '../../src/sim/labLayers.js';
import { createGeigerCount } from '../../src/sim/geigerCount.js';

export { applyAction } from './walkthroughAction.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const WASM_JS = `${ROOT}/src/vendor/wasm-kernel/wasm_kernel.js`;
const WASM_BIN = `${ROOT}/src/vendor/wasm-kernel/wasm_kernel_bg.wasm`;

export async function initKernel() {
  const { initSync, ...kernel } = await import(WASM_JS);
  const out = initSync({ module: readFileSync(WASM_BIN) });
  return { kernel, memory: () => out.memory };
}

export function loadPackage(id) {
  const text = readFileSync(`${ROOT}/src/data/labs/${id}.qaslab.json`, 'utf8');
  return JSON.parse(text);
}

export function applyLayers(core, scene, layers = {}, seed) {
  const sc = seed !== undefined ? { ...scene, seed } : scene;
  for (const e of layerEffects(sc, layers)) {
    if (e.kind === 'cmd') {
      const { type, args } = e.cmd;
      core.submit({ type, ...args, idBase: 1 });
    }
  }
}

export function snap(core) {
  const { len, fill } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  return decodeSnapshot(buf);
}

export function pageState(state = {}) {
  return {
    tool: state.tool ?? 'explore',
    selection: state.selection ?? null,
    geiger: { det: state.geigerDet ? {} : null, total: state.geigerTotal ?? 0 },
    actions: state.actions ?? new Map(),
  };
}

export function createGeigerShim(x, y, box) {
  const counter = createGeigerCount({ x, y, r: 50 }, box);
  let total = 0;
  return {
    tick(decoded) {
      total += counter.take(decoded).length;
    },
    get total() {
      return total;
    },
  };
}

export { createSimCore };
