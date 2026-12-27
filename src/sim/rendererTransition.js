/**
 * Transition_Pair rendering (Req 16.1). A Transition_Pair is an unreported
 * pair with OFF ≤ BO ≤ ON; it is drawn as a dashed line whose opacity rises
 * linearly from 0 at OFF to 1 at ON. Reported bonds keep the solid path in
 * `renderer.js` (Req 16.2).
 * @module sim/rendererTransition
 */

/** Stride of the kernel Transition_Pair buffer: `[i, j, bo]`. */
const STRIDE = 3;
const DASH = [5, 4];
/** Stroke width (px): drawn over atom discs, so it must read against them. */
export const LINE_WIDTH = 2.5;

/**
 * Dashed-line opacity for a Transition_Pair: clamp((bo − off)/(on − off), 0, 1).
 * A NaN `bo` gives 0. When `on ≤ off` the ramp has no width, so the result is
 * a step: 1 for `bo ≥ on`, else 0.
 * @param {number} bo   Bond order of the pair.
 * @param {number} off  Bond_Reporter OFF threshold.
 * @param {number} on   Bond_Reporter ON threshold.
 * @returns {number} Opacity in [0, 1].
 */
export function transitionOpacity(bo, off, on) {
  if (Number.isNaN(bo)) return 0;
  const span = on - off;
  if (!(span > 0)) return bo >= on ? 1 : 0;
  const t = (bo - off) / span;
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

/**
 * @typedef {object} TransitionFrame
 * @property {Float64Array | ArrayLike<number>} view  `[i, j, bo]` × count.
 * @property {number} count  Number of pairs in `view`.
 * @property {number} off    Bond_Reporter OFF threshold.
 * @property {number} on     Bond_Reporter ON threshold.
 */

/**
 * Draw one dashed line per Transition_Pair.
 * @param {CanvasRenderingContext2D} ctx
 * @param {TransitionFrame | null | undefined} frame
 * @param {(slot: number) => ({x: number, y: number} | undefined)} atomAt
 *   Resolves a kernel slot to the JS atom, or undefined if it has none.
 * @param {(a: {x: number, y: number}, b: {x: number, y: number}) => void} segment
 *   Strokes the minimum-image line from `a` to `b` (path set-up and stroke).
 * @returns {number} Number of lines drawn.
 */
export function drawTransitions(ctx, frame, atomAt, segment) {
  if (!frame || !(frame.count > 0)) return 0;
  const { view, count, off, on } = frame;
  let drawn = 0;
  ctx.save();
  ctx.setLineDash(DASH);
  ctx.lineWidth = LINE_WIDTH;
  ctx.lineCap = 'round';
  for (let t = 0; t < count; t++) {
    const k = t * STRIDE;
    const alpha = transitionOpacity(view[k + 2], off, on);
    if (alpha <= 0) continue;
    const a = atomAt(view[k]);
    const b = atomAt(view[k + 1]);
    if (!a || !b) continue;
    ctx.strokeStyle = `rgba(250,204,21,${alpha.toFixed(3)})`;
    segment(a, b);
    drawn++;
  }
  ctx.restore();
  return drawn;
}
