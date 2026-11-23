// Resolve hook: map the browser import-map entry `#wasm-kernel` to the node shim.
export async function resolve(specifier, context, next) {
  if (specifier === '#wasm-kernel') {
    return { url: new URL('./wasmShim.js', import.meta.url).href, shortCircuit: true };
  }
  return next(specifier, context);
}
