/**
 * DOM stubs for the parity harness: the sim modules only touch the DOM for
 * display (split from knallgas.js).
 * @module scripts/parity/domStubs
 */

/**
 * Install the stubs on globalThis and quiet the sim's own logging.
 * @returns {(...a: any[]) => void} the original console.log, for the harness report
 */
export function installDomStubs() {
  const el = () =>
    new Proxy(function () {}, {
      get: (_, k) =>
        k === 'style' || k === 'classList' || k === 'dataset'
          ? el()
          : k === Symbol.toPrimitive
            ? () => 0
            : el(),
      apply: () => el(),
      set: () => true,
    });
  globalThis.document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => el(),
    addEventListener() {},
    dispatchEvent() {},
  };
  globalThis.CustomEvent = class {
    constructor(t) {
      this.type = t;
    }
  };
  globalThis.window = globalThis;
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.requestAnimationFrame = () => 0;
  // Quiet the sim's own logging; the harness prints its own report.
  const log = console.log;
  for (const k of ['log', 'info', 'group', 'groupEnd', 'warn']) console[k] = () => {};
  return log;
}
