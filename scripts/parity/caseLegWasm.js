/**
 * The raw Wasm_Build leg of a parity case (split from caseLegs.js, which runs
 * it in a child process): the kernel exports called in a loop, the P3/P4
 * style, with no JS modules between frames. Case commands apply by kernel
 * slot (`wasmApply`, caseCommands.js) in frame order before their frame.
 * @module scripts/parity/caseLegWasm
 */
import { wasmApply } from './caseCommands.js';

/** Commands stable-sorted by frame (the order the worker and `--commands` apply them). */
const byFrame = (cmds) =>
  cmds
    .map((c, i) => [c, i])
    .sort((a, b) => a[0].atFrame - b[0].atFrame || a[1] - b[1])
    .map(([c]) => c);

/** Child: the raw Wasm_Build, no JS modules between frames. */
export async function wasmLeg(c) {
  const { loadWasm, wasmStateHash } = await import('../validate/tests/parityWasm.js');
  const { products } = await import('../../src/sim/simCoreReads.js');
  const w = await loadWasm();
  if (!w) throw new Error('Wasm_Build missing');
  w.wasm_init();
  if (c.preset) w.wasm_set_config(c.preset);
  const ok =
    c.seed === null
      ? w.wasm_load_scene(c.scene)
      : w.wasm_load_scene_seeded(c.scene, BigInt(c.seed));
  if (!ok) throw new Error(`load ${c.scene} failed`);
  const cmds = byFrame(c.commands);
  let next = 0;
  for (let k = 0; k < c.frames; k++) {
    for (; next < cmds.length && cmds[next].atFrame <= k; next++) wasmApply(w, cmds[next]);
    if (k === c.sparkAt) w.wasm_fire_ignition();
    w.step_frame();
  }
  return { hash: wasmStateHash(w), products: products(w) };
}
