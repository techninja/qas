/**
 * Sim_Worker: runs the Wasm kernel in a dedicated worker with its own
 * stepping loop, independent of the page's requestAnimationFrame.
 *
 * The loop (`simWorkerLoop.js`) steps frames in short slices at the speed's
 * rate and applies incoming commands at frame boundaries. Snapshots
 * (`simWorkerPublish.js`) are published at most PUBLISH_HZ times per second
 * into a SharedArrayBuffer triple buffer (when the page is cross-origin
 * isolated) or posted as a transferable ArrayBuffer, one in flight at a time.
 * The worker never waits on the renderer.
 *
 * Messages in:  `{ type, seq, rid?, atFrame?, ...args }` (see simCore.js),
 *               `{ type: 'transport', shared }`, `{ type: 'snapAck' }`.
 * Messages out: `{ type: 'booting' }` (browser only, before the Wasm_Build loads),
 *               `{ type: 'ready', status }`, `{ type: 'reply', rid, value }`,
 *               `{ type: 'sab', sab }`, `{ type: 'snap', buf }`,
 *               `{ type: 'stats', status, products }`, `{ type: 'error', message }`.
 *
 * Runs in a browser module worker or in node `worker_threads`
 * (workerData.wasmPath = path of wasm_kernel_bg.wasm).
 * @module sim/simWorker
 */
import { createSimCore } from './simCore.js';
import { createPublisher } from './simWorkerPublish.js';
import { createLoop } from './simWorkerLoop.js';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
export { BASE_RATE } from './simWorkerLoop.js';

const isNode =
  typeof process !== 'undefined' &&
  process.versions?.node &&
  typeof WorkerGlobalScope === 'undefined';

// Messages that arrive while the kernel loads are buffered, not dropped
// (a module worker with top-level await has no listener until it resolves).
/** @type {any[]} */
const early = [];
/** @type {(m: any) => void} */
let handler = (m) => early.push(m);
if (!isNode) self.addEventListener('message', (e) => handler(e.data));

/** @type {{ post: (m: any, t?: Transferable[]) => void, on: (cb: (m: any) => void) => void }} */
let port;
let memory;
if (isNode) {
  const { parentPort, workerData } = await import('node:worker_threads');
  const { readFileSync } = await import('node:fs');
  parentPort.on('message', (m) => handler(m));
  const out = kernel.initSync({ module: readFileSync(workerData.wasmPath) });
  memory = out.memory;
  port = { post: (m, t) => parentPort.postMessage(m, t), on: (cb) => (handler = cb) };
} else {
  // Boot_Stage `worker` done, `kernel` next (canvas-first-ui task 36.1); a failed Wasm_Build
  // fetch or instantiate is posted before the module fails, so the page can name it.
  self.postMessage({ type: 'booting' });
  const out = await kernel.default().catch((e) => {
    self.postMessage({
      type: 'error',
      message: `the physics kernel did not load: ${e?.message ?? e}`,
    });
    throw e;
  });
  memory = out.memory;
  port = { post: (m, t) => self.postMessage(m, t ?? []), on: (cb) => (handler = cb) };
}

const core = createSimCore(kernel, () => memory);
const now = () => performance.now();
const pub = createPublisher(core, port, now);
const { onMessage, schedule } = createLoop({ core, port, pub, now, isNode });

port.on(onMessage);
port.post({
  type: 'ready',
  status: core.status(),
  isolated: Boolean(globalThis.crossOriginIsolated),
});
for (const m of early.splice(0)) onMessage(m);
schedule(0);
