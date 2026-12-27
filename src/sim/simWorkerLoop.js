/**
 * Sim_Worker stepping loop and message handling (split from simWorker.js).
 *
 * Loop: while running, step frames in slices of ≤ SLICE_MS, at most as many
 * as the speed allows (speed × BASE_RATE steps/s, Infinity = as fast as the
 * kernel goes), then yield so incoming commands are applied at a frame
 * boundary. The worker never waits on the renderer.
 * Relative imports only (worker scope has no import map).
 * @module sim/simWorkerLoop
 */

/** Steps per second at speed 1× (one frame per 60 Hz display tick, as before 24.7). */
export const BASE_RATE = 60;
const SLICE_MS = 8;
/** Commands after which a snapshot is published at once and stats are posted. */
const RESETS = new Set(['loadScene', 'init', 'clear']);

/** Structured-clone-safe reply value. @param {any} v */
const cloneable = (v) => (v === undefined ? null : v);

/**
 * @param {{ core: any, port: { post: (m: any) => void }, pub: any, now: () => number, isNode: boolean }} deps
 * @returns {{ onMessage: (m: any) => void, schedule: (delayMs: number) => void }}
 */
export function createLoop({ core, port, pub, now, isNode }) {
  // Rate control: steps owed since the run (re)started; steps/s measurement.
  const rate = { runT0: now(), runSteps: 0, t0: now(), steps: 0 };
  const resetRate = () => {
    rate.runT0 = now();
    rate.runSteps = 0;
  };

  function measure() {
    const t = now();
    const dt = t - rate.t0;
    if (dt >= 500) {
      core.st.stepsPerSec = (rate.steps * 1000) / dt;
      rate.t0 = t;
      rate.steps = 0;
    }
  }

  /** Zero-delay yield (setTimeout(0) is clamped to 4 ms after nesting). */
  const channel = new MessageChannel();
  let scheduled = false;
  channel.port1.onmessage = () => {
    scheduled = false;
    tick();
  };
  if (isNode) channel.port1.unref?.();
  let timer = null;
  function schedule(delayMs) {
    if (delayMs <= 0) {
      if (!scheduled) {
        scheduled = true;
        channel.port2.postMessage(0);
      }
    } else if (timer === null) {
      timer = setTimeout(() => {
        timer = null;
        tick();
      }, delayMs);
    }
  }

  function tick() {
    const st = core.st;
    const r = st.speed * st.slowmo * BASE_RATE;
    let wait = 0;
    if (!st.paused && r > 0) {
      const t0 = now();
      const owed = Number.isFinite(r)
        ? Math.floor(((t0 - rate.runT0) * r) / 1000) - rate.runSteps
        : Infinity;
      if (owed > r) resetRate(); // fell behind by > 1 s: do not try to catch up
      let budget = Math.min(owed, Number.isFinite(r) ? Math.max(1, Math.ceil(r / 30)) : Infinity);
      while (budget > 0 && !st.paused && now() - t0 < SLICE_MS) {
        core.stepOnce();
        rate.runSteps++;
        rate.steps++;
        budget--;
        pub.dirty = true;
      }
      if (Number.isFinite(r) && owed <= 0) wait = Math.max(1, Math.min(50, 1000 / r));
    } else {
      wait = 50;
      rate.steps = 0;
    }
    measure();
    if (st.paused) st.stepsPerSec = 0;
    if (pub.dirty) pub.publish();
    pub.stats();
    schedule(wait);
  }

  /** @param {any} m */
  function onMessage(m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'snapAck') return pub.ack();
    if (m.type === 'transport') return pub.setTransport(m.shared);
    const wasPaused = core.st.paused;
    const speed = core.st.speed * core.st.slowmo;
    try {
      core.submit(m, (value) => {
        pub.dirty = true;
        // State changes the page waits on (load, step, reset) publish at once,
        // before the reply, so the snapshot is there when the reply resolves.
        if (RESETS.has(m.type) || m.type === 'step' || core.st.paused) pub.publish(true);
        if (m.rid !== undefined) port.post({ type: 'reply', rid: m.rid, value: cloneable(value) });
      });
    } catch (e) {
      port.post({ type: 'error', message: String(e?.message ?? e), rid: m.rid });
      if (m.rid !== undefined)
        port.post({ type: 'reply', rid: m.rid, error: String(e?.message ?? e) });
    }
    if (wasPaused !== core.st.paused || speed !== core.st.speed * core.st.slowmo) resetRate();
    if (RESETS.has(m.type)) pub.stats(true);
    schedule(0);
  }

  return { onMessage, schedule };
}
