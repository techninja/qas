/**
 * Track picking (subatomic-expansion task 13.22; Req 47.1; design Component
 * 26 "Track inspection"). Pure: the Track_Index (trackIndex.js) and the
 * Track_Renderer's projection (rendererTracksView.js `trackFrame`) are
 * passed in, nothing is drawn here.
 *
 * - Atom first: a tap with an atom within the atom pick radius (the
 *   router's `pick`, made at pointer-down) picks no track. In the
 *   Cloud_Chamber_View no atom is drawn, so the caller passes no atom.
 * - Then the nearest kept segment of a visible track within `TRACK_PICK_PX`
 *   CSS px of the tap, measured on the canvas from the segment as drawn:
 *   each pair of consecutive kept vertices (none into a `START` or a
 *   `BREAK`) is projected through the same frame the Track_Renderer strokes
 *   with, minimum image included (`drawnSegments`, which the highlight
 *   draws with too). The Range_Scale needs no term: the kernel shortens
 *   the ranges, so the vertices already lie where the track is drawn. A
 *   record of one vertex is a point.
 * - Visible: the record's last vertex arrived less than t_max
 *   (`FADE_MAX_S`, 2 s) ago on the fade clock, or the record is the held
 *   pick, whose highlight outlives the fade (Req 47.4).
 * @module sim/trackPick
 */
import { TRACK_FLAG } from './simProtocolTracks.js';
import { FADE_MAX_S } from './trackStyle.js';
import { VERT_STRIDE } from './trackIndex.js';

/** The pick distance, CSS px from the drawn track (Req 47.1). */
export const TRACK_PICK_PX = 24;
const JOIN_BREAK = TRACK_FLAG.START | TRACK_FLAG.BREAK;

/** @typedef {import('./trackIndex.js').TrackRecord} TrackRecord */
/**
 * The projection, as `trackFrame` returns it: `segment(src, o, dst, p)` writes
 * the canvas ends of `src[o … o+5]` to `dst[p … p+3]`, false off the canvas.
 * @typedef {{ segment(src: ArrayLike<number>, o: number, dst: Float32Array, p: number): boolean }} TrackProjection
 */

/**
 * Canvas px from (px, py) to the segment (ax, ay)–(bx, by).
 * @param {number} px @param {number} py @param {number} ax @param {number} ay
 * @param {number} bx @param {number} by
 */
export function segmentDistance(px, py, ax, ay, bx, by) {
  const [dx, dy] = [bx - ax, by - ay];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** True while `rec`'s track can show: its last vertex younger than t_max at `now` s. */
export const trackVisible = (/** @type {TrackRecord} */ rec, /** @type {number} */ now) =>
  now - rec.seen < FADE_MAX_S;

const pair = new Float64Array(6);
const ends = new Float32Array(4);

/**
 * Run `fn(ax, ay, bx, by)` for each kept segment of `rec` on the canvas,
 * as `f` draws it (one zero-length segment for a record of one vertex);
 * returns how many ran.
 * @param {TrackRecord} rec @param {TrackProjection} f
 * @param {(ax: number, ay: number, bx: number, by: number) => void} fn
 */
export function drawnSegments(rec, f, fn) {
  let n = 0;
  for (let k = rec.nVerts === 1 ? 0 : 1; k < rec.nVerts; k++) {
    const [oa, ob] = [Math.max(0, k - 1) * VERT_STRIDE, k * VERT_STRIDE];
    if (k > 0 && (rec.verts[ob + 3] & JOIN_BREAK) !== 0) continue;
    for (let c = 0; c < 3; c++) [pair[c], pair[c + 3]] = [rec.verts[oa + c], rec.verts[ob + c]];
    if (!f.segment(pair, 0, ends, 0)) continue;
    fn(ends[0], ends[1], ends[2], ends[3]);
    n++;
  }
  return n;
}

/**
 * Canvas px from `p` to `rec`'s kept polyline as drawn through `f`;
 * Infinity when no part of it is on the canvas.
 * @param {TrackRecord} rec @param {TrackProjection} f @param {{ x: number, y: number }} p
 */
export function trackDistance(rec, f, p) {
  let d = Infinity;
  drawnSegments(rec, f, (ax, ay, bx, by) => {
    d = Math.min(d, segmentDistance(p.x, p.y, ax, ay, bx, by));
  });
  return d;
}

/**
 * The tap's track (Req 47.1): none when an atom is under it (`atomId` ≥ 0),
 * else the visible or held record of `index` drawn nearest `p` within
 * `radius` canvas px, with its distance; null when none is that near.
 * @param {{ index: import('./trackIndex.js').TrackIndex, f: TrackProjection,
 *   p: { x: number, y: number }, radius: number, now: number, atomId?: number,
 *   held?: TrackRecord | null }} q
 * @returns {{ rec: TrackRecord, d: number } | null}
 */
export function pickTrack({ index, f, p, radius, now, atomId = -1, held = null }) {
  if (atomId >= 0) return null; // the atom first: the tap selects it
  let best = null;
  let bestD = radius;
  for (const rec of index.map.values()) {
    if (rec !== held && !trackVisible(rec, now)) continue;
    const d = trackDistance(rec, f, p);
    if (d <= bestD) [best, bestD] = [rec, d];
  }
  return best && { rec: best, d: bestD };
}
