// Node stand-in for `#wasm-kernel`: the vendored wasm, initialised synchronously.
import { readFileSync } from 'node:fs';
import { initSync } from '../../src/vendor/wasm-kernel/wasm_kernel.js';
export * from '../../src/vendor/wasm-kernel/wasm_kernel.js';
const bytes = readFileSync(
  new URL('../../src/vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url),
);
export default async function init() {
  return initSync({ module: bytes });
}
