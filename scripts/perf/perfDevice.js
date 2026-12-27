/**
 * Reference_Device record of a perf run (Req 18.1): the host machine, OS,
 * CPU and memory from node, and the browser, GPU, viewport, canvas and
 * snapshot transport as the page sees them.
 * @module scripts/perf/perfDevice
 */
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** Hardware model id ("MacBookPro18,3"), or why it is unknown. */
function machineModel() {
  try {
    if (process.platform === 'darwin') {
      return execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim();
    }
    if (process.platform === 'linux') {
      return readFileSync('/sys/devices/virtual/dmi/id/product_name', 'utf8').trim();
    }
    return `unknown (${process.platform})`;
  } catch (e) {
    return `unknown (${e instanceof Error ? e.message : e})`;
  }
}

/**
 * @param {import('playwright').Browser} browser @param {import('playwright').Page} page
 * @param {{ headed: boolean }} o
 * @returns {Promise<Record<string, string>>}
 */
export async function referenceDevice(browser, page, { headed }) {
  const p = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const c = /** @type {HTMLCanvasElement} */ (document.getElementById('simCanvas'));
    return {
      gpu: gl
        ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
        : 'no WebGL',
      webgpu: 'gpu' in navigator,
      cores: navigator.hardwareConcurrency,
      dpr: devicePixelRatio,
      viewport: `${innerWidth}×${innerHeight}`,
      canvas: `${c.width}×${c.height}`,
      isolated: crossOriginIsolated,
    };
  });
  const cpus = os.cpus();
  return {
    machine: machineModel(),
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    cpu: `${cpus[0]?.model ?? 'unknown'} × ${cpus.length} (page sees ${p.cores})`,
    memory: `${Math.round(os.totalmem() / 2 ** 30)} GiB`,
    browser: `${browser.browserType().name()} ${browser.version()} (${headed ? 'headed' : 'headless'}, Playwright)`,
    gpu: `${p.gpu}${p.webgpu ? '' : ' (no navigator.gpu)'}`,
    viewport: `${p.viewport} CSS px @${p.dpr}x, canvas ${p.canvas}`,
    transport: p.isolated
      ? 'SharedArrayBuffer triple buffer'
      : 'postMessage (not cross-origin isolated)',
  };
}
