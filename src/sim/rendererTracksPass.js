/**
 * The Track_Renderer's bucketed strokes (subatomic-expansion task 3.28, Req
 * 34.4–34.7, 34.11; split from rendererTracks.js). The visible segments of
 * the ring are sorted by (kind, opacity step, colour bin) with a counting
 * sort into scratch arrays allocated on the first frame with a track; each
 * non-empty bucket is one Path2D of `moveTo`/`lineTo`, a track's consecutive
 * segments sharing their joints. At most 4·8·16 = 512 buckets.
 *
 * - Core: 1 px strokes, a proton's laid three times and an α's five times a
 *   px apart (`CORE_OFFSETS`), so α reads thick (≈3 px), a proton medium
 *   (≈2 px) and e± thin (1 px). Measured on the Reference_Device, whose
 *   canvas rasterises in software, a 1 px stroke costs a small part of a 2–3
 *   px one, so the offset copies keep a full ring at 60 fps where wide
 *   strokes drew it at 38 fps (`.check/subatomic-3.28/bench-*.out`).
 * - Glow: a soft stroke `HALO_PX` wider at `HALO_ALPHA` of the step's opacity
 *   under each core, drawn while at most `GLOW_MAX` segments show (a glow
 *   under a full ring cost the Reference_Device 40 fps); above that the cores
 *   alone carry the picture.
 * @module sim/rendererTracksPass
 */
import { SEG_STRIDE, ringSpan } from '#sim/trackBuffer.js';
import { BIN_COLOURS, COLOUR_BINS, FADE_TAU_S, HALO_ALPHA, HALO_PX } from '#sim/trackStyle.js';
import { OPACITY_STEPS, TRACK_WIDTH, colourBin, kindSlot, stepAlpha } from '#sim/trackStyle.js';

const BUCKETS = TRACK_WIDTH.length * OPACITY_STEPS * COLOUR_BINS;
/** The glow draws while at most this many segments show. */
export const GLOW_MAX = 3000;
/** The 1 px core copies by kind slot (e⁻, e⁺, α, p), px offsets: the drawn widths 1, 1, 3, 2. */
export const CORE_OFFSETS = Object.freeze([
  [[0, 0]],
  [[0, 0]],
  [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]], // prettier-ignore
  [[0, 0], [0.9, 0], [0, 0.9]], // prettier-ignore
]);
/** How many copies overlap on a core's centre line (a line along x or y), by kind slot. */
const CORE_OVERLAP = Object.freeze([1, 1, 3, 2]);

/** @type {{ pts: Float32Array, key: Int16Array, order: Int32Array, n: Int32Array, at: Int32Array } | null} */
let scratch = null;

/**
 * Sort the segments of `b` visible at fade-clock `now` into buckets, projected
 * by `f` (rendererTracksView.js); returns the count to draw.
 * @param {import('#sim/trackBuffer.js').TrackBuffer} b @param {any} f @param {number} now
 */
export function bucketTracks(b, f, now) {
  const s = (scratch ??= {
    pts: new Float32Array(b.cap * 4),
    key: new Int16Array(b.cap),
    order: new Int32Array(b.cap),
    n: new Int32Array(BUCKETS),
    at: new Int32Array(BUCKETS + 1),
  });
  s.n.fill(0);
  const d = /** @type {Float32Array} */ (b.data);
  const { first, n } = ringSpan(b);
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    const j = (first + i) % b.cap;
    const o = j * SEG_STRIDE;
    const step = Math.floor((2 * Math.max(0, now - d[o + 7])) / FADE_TAU_S + d[o + 9]);
    s.key[j] = -1;
    if (step >= OPACITY_STEPS || !f.segment(d, o, s.pts, j * 4)) continue;
    const k = (kindSlot(d[o + 8]) * OPACITY_STEPS + step) * COLOUR_BINS + colourBin(d[o + 6]);
    s.key[j] = k;
    s.n[k]++;
    drawn++;
  }
  for (let k = 0; k < BUCKETS; k++) s.at[k + 1] = s.at[k] + s.n[k];
  s.n.fill(0);
  for (let i = 0; i < n; i++) {
    const j = (first + i) % b.cap;
    const k = s.key[j];
    if (k >= 0) s.order[s.at[k] + s.n[k]++] = j;
  }
  return drawn;
}

/** The path of bucket segments `s.order[a … z)`. */
function bucketPath(s, a, z) {
  const path = new Path2D();
  let [lx, ly] = [NaN, NaN];
  for (let q = a; q < z; q++) {
    const p = s.order[q] * 4;
    if (s.pts[p] !== lx || s.pts[p + 1] !== ly) path.moveTo(s.pts[p], s.pts[p + 1]);
    path.lineTo((lx = s.pts[p + 2]), (ly = s.pts[p + 3]));
  }
  return path;
}

/**
 * Stroke every non-empty bucket of the last `bucketTracks` (`drawn` segments):
 * the glow while at most GLOW_MAX show, then the core copies.
 * @param {CanvasRenderingContext2D} ctx @param {number} drawn
 * @returns {[number, number]} the buckets used and the strokes made
 */
export function strokeTracks(ctx, drawn) {
  const s = /** @type {NonNullable<typeof scratch>} */ (scratch);
  const glow = drawn <= GLOW_MAX;
  let [used, strokes] = [0, 0];
  for (let k = 0; k < BUCKETS; k++) {
    const [a, z] = [s.at[k], s.at[k + 1]];
    if (a === z) continue;
    used++;
    const bin = k % COLOUR_BINS;
    const alpha = stepAlpha(Math.floor(k / COLOUR_BINS) % OPACITY_STEPS);
    const slot = Math.floor(k / (COLOUR_BINS * OPACITY_STEPS));
    const path = bucketPath(s, a, z);
    if (glow) {
      ctx.globalAlpha = alpha * HALO_ALPHA;
      ctx.lineWidth = TRACK_WIDTH[slot] + HALO_PX;
      ctx.strokeStyle = BIN_COLOURS[bin].halo;
      ctx.stroke(path);
      strokes++;
    }
    // The copies overlap about CORE_OVERLAP deep along the core: each takes the opacity that
    // compounds to the step's there, so the Bragg brightening survives the thickness.
    ctx.globalAlpha = 1 - (1 - alpha) ** (1 / CORE_OVERLAP[slot]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = BIN_COLOURS[bin].core;
    for (const [dx, dy] of CORE_OFFSETS[slot]) {
      ctx.translate(dx, dy);
      ctx.stroke(path);
      ctx.translate(-dx, -dy);
      strokes++;
    }
  }
  return [used, strokes];
}
