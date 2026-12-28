/**
 * Hint_Ladder reducer: reveal hints in order, promote Show_Me when exhausted,
 * set the nudge once after the Nudge_Delay of unpaused frames.
 * Design Component 13 / guided-labs task 3.12.
 * @module sim/labHints
 */

/** Unpaused frames before the nudge fires (~25 s at 60 fps × 1×). */
export const NUDGE_FRAMES = 1500;

/**
 * @typedef {{ revealed: number, nudged: boolean, frames: number }} HintState
 */

/** Initial state for a step with `n` hints. @returns {HintState} */
export const initHints = () => ({ revealed: 0, nudged: false, frames: 0 });

/**
 * Reveal the next hint. Returns the same state when all hints are revealed.
 * @param {HintState} s @param {number} total  number of hints in the step
 * @returns {HintState}
 */
export function hint(s, total) {
  if (s.revealed >= total) return s;
  return { ...s, revealed: s.revealed + 1 };
}

/**
 * Advance the frame counter; set nudge once after NUDGE_FRAMES.
 * @param {HintState} s @param {number} frames  unpaused frames since last tick
 * @returns {HintState}
 */
export function tick(s, frames = 1) {
  const next = s.frames + frames;
  if (!s.nudged && next >= NUDGE_FRAMES)
    return { ...s, frames: next, nudged: true };
  return s.frames === next ? s : { ...s, frames: next };
}

/**
 * True when Show_Me should be the primary control (no hints left to reveal).
 * @param {HintState} s @param {number} total
 */
export const showMePrimary = (s, total) => s.revealed >= total;
