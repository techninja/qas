/**
 * Measurement statistics of the perf harness (canvas-first-ui Req 18; split
 * from perfBudgets.js, which re-exports the public names and applies the
 * budgets): median, nearest-rank percentile, the summary of one measurement
 * window, and the first drawn frame that reflects an input. No browser, no I/O.
 * @module scripts/perf/perfStats
 */

/** Median of `xs` (mean of the two middle values when even), or null when empty. @param {number[]} xs */
export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Nearest-rank percentile `p` (0–100) of `xs`, or null when empty. @param {number[]} xs @param {number} p */
export function percentile(xs, p) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

/** `v` rounded to one decimal, null kept. @param {number | null | undefined} v */
export const r1 = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);

/**
 * Summary of one measurement window: drawn `frames` [{ t, begin }] (ms) over
 * `seconds`, and the worker frame counter moving by `steps`.
 * @param {{ seconds: number, steps: number, frames: { t: number, begin: number }[] }} m
 */
export function summarize({ seconds, steps, frames }) {
  const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t);
  const draw = frames.map((f) => f.t - f.begin).filter((d) => d >= 0);
  return {
    seconds: r1(seconds),
    simStepsPerSec: r1(steps / seconds),
    renderFps: r1(frames.length / seconds),
    frameP95Ms: r1(percentile(gaps, 95)),
    drawP50Ms: r1(percentile(draw, 50)),
    drawP95Ms: r1(percentile(draw, 95)),
  };
}

/**
 * The first drawn frame that reflects an input handled at `te` (ms): its
 * frame count is 1 + the frames that began after `te` and did not reflect it,
 * so 1 means "shown by the first frame after the event". Frames drawn before
 * `te` are skipped. Null when no frame reflects it.
 * @template {{ t: number, begin: number }} F
 * @param {F[]} frames  in draw order @param {number} te @param {(f: F) => boolean} reflects
 * @returns {{ frames: number, frame: F } | null}
 */
export function reflectAfter(frames, te, reflects) {
  let missed = 0;
  for (const f of frames) {
    if (f.t <= te) continue;
    if (reflects(f)) return { frames: missed + 1, frame: f };
    if (f.begin > te) missed++;
  }
  return null;
}
