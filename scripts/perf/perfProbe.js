/**
 * In-page instruments of the perf harness (`simFps.js`), installed with
 * Playwright `page.evaluate` on the served sandbox; src/ is not changed.
 * - Drawn frames: an accessor on `bridge.rates.frames`, which
 *   `noteRenderFrame()` bumps right after `renderSimulation()` inside the
 *   page's rAF loop, logs `{ t, begin, cmdSeq, sel, aim }` per drawn frame
 *   (`begin` = the frame's `document.timeline.currentTime`). With
 *   `slowMs` > 0 it busy-waits that long there: the slowed renderer.
 * - Commands: `bridge.client.send` is wrapped to log `{ t, type, seq, id }`.
 * - Snapshots: `bridge.client.latest` is wrapped to keep the `cmdSeq` (last
 *   Command the worker applied) of the snapshot each frame mirrors.
 * - Input: capture-phase pointer listeners log `{ type, t, at }`
 *   (`t` = event.timeStamp, `at` = when the page handled it).
 * - Slingshot: an accessor on `SimState.aimState` logs when an aim starts.
 * @module scripts/perf/perfProbe
 */

/** Wait for the worker, a first drawn view (as the task 11.1 live check) and Page_Ready (task 36.1). @param {import('playwright').Page} page */
export const waitReady = (page) =>
  page.waitForFunction(
    async () =>
      document.documentElement.hasAttribute('data-ready') &&
      (await import('/sim/wasmBridge.js')).wasmReady() &&
      (await import('/sim/renderPick.js')).lastView()?.atoms.length > 0,
    null,
    { timeout: 30000 },
  );

/** Install the instruments once per page. @param {import('playwright').Page} page */
export const installProbe = (page) =>
  page.evaluate(async () => {
    const { bridge } = await import('/sim/wasmBridgeState.js');
    const S = (await import('/store/SimState.js')).default;
    const P = { slowMs: 0, cmdSeq: 0, frames: [], cmds: [], input: [], aims: [] };
    /** @type {any} */ (window).__perf = P;
    const c = bridge.client;
    const { send, latest } = c;
    c.send = (type, args = {}, o) => {
      const seq = send(type, args, o);
      P.cmds.push({ t: performance.now(), type, seq, id: args.id ?? null });
      return seq;
    };
    c.latest = () => {
      const s = latest();
      if (s) P.cmdSeq = s.cmdSeq;
      return s;
    };
    let n = bridge.rates.frames;
    Object.defineProperty(bridge.rates, 'frames', {
      get: () => n,
      set(v) {
        if (v > n) {
          const t = performance.now();
          const begin = Number(document.timeline.currentTime ?? t);
          P.frames.push({
            t,
            begin,
            cmdSeq: P.cmdSeq,
            sel: S.selectedAtomId,
            aim: Boolean(S.aimState),
          });
          if (P.slowMs > 0) while (performance.now() - t < P.slowMs);
        }
        n = v;
      },
    });
    let aim = S.aimState;
    Object.defineProperty(S, 'aimState', {
      enumerable: true,
      get: () => aim,
      set(v) {
        if (v && !aim) P.aims.push(performance.now());
        aim = v;
      },
    });
    for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
      const log = (e) => P.input.push({ type, t: e.timeStamp, at: performance.now() });
      window.addEventListener(type, log, { capture: true });
    }
  });

/** Empty the logs. @param {import('playwright').Page} page */
export const clearLog = (page) =>
  page.evaluate(() => {
    const P = /** @type {any} */ (window).__perf;
    for (const k of ['frames', 'cmds', 'input', 'aims']) P[k].length = 0;
  });

/** Copy of the logs since the last clear. @param {import('playwright').Page} page */
export const takeLog = (page) =>
  page.evaluate(() => {
    const P = /** @type {any} */ (window).__perf;
    return {
      frames: P.frames.slice(),
      cmds: P.cmds.slice(),
      input: P.input.slice(),
      aims: P.aims.slice(),
    };
  });

/** Resolve after `n` animation frames. @param {import('playwright').Page} page @param {number} [n] */
export const waitFrames = (page, n = 3) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const tick = () => (--n > 0 ? requestAnimationFrame(tick) : done(undefined));
        requestAnimationFrame(tick);
      }),
    n,
  );

/**
 * Load catalog scene `id` (Lab_Gallery path) and return its atom count.
 * @param {import('playwright').Page} page @param {string} id
 */
export const loadScene = (page, id) =>
  page.evaluate(async (id) => {
    await (await import('/sim/experiments.js')).loadClassicExperiment(id);
    return (await import('/store/SimState.js')).default.atoms.length;
  }, id);

/**
 * Sim speed `speed` (1 = 60 steps/s, 'max' = unlimited) and render
 * busy-wait `slowMs`; after a 1 s settle, the worker frame counter (read
 * from the newest snapshot) and the drawn frames over `seconds`. Speed and
 * render load are restored after.
 * @param {import('playwright').Page} page
 * @param {{ seconds: number, speed?: number | 'max', slowMs?: number }} o
 */
export const measureWindow = (page, { seconds, speed = 1, slowMs = 0 }) =>
  page.evaluate(
    async ({ seconds, speed, slowMs }) => {
      const { bridge } = await import('/sim/wasmBridgeState.js');
      const P = /** @type {any} */ (window).__perf;
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const c = bridge.client;
      c.setSpeed(speed === 'max' ? Infinity : speed);
      P.slowMs = slowMs;
      await sleep(1000);
      const [f0, t0, k0] = [c.latest()?.frame ?? 0, performance.now(), P.frames.length];
      await sleep(seconds * 1000);
      const [f1, t1] = [c.latest()?.frame ?? 0, performance.now()];
      const frames = P.frames.slice(k0).map(({ t, begin }) => ({ t, begin }));
      P.slowMs = 0;
      c.setSpeed(1);
      return { seconds: (t1 - t0) / 1000, steps: f1 - f0, frames };
    },
    { seconds, speed, slowMs },
  );
