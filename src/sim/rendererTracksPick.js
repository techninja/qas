/**
 * The held track pick and its highlight (subatomic-expansion task 13.22; Req
 * 47.3, 47.4; design Component 26 "Track inspection"). The pick is what the
 * Radiation_Analysis Tracks mode shows: the entry its details describe, its
 * Track_Index record, whether that track is highlighted, and the store
 * epoch it was made in.
 *
 * - State: `holdPick` (a canvas tap, `sandboxTrackPick.js`, or a list row),
 *   `releasePick` (the details' Close, the panel closing, a new epoch),
 *   `heldPick`, and `onPick` listeners.
 * - Highlight: `drawTracks` (rendererTracks.js) draws it after the tracks,
 *   while the pick is lit and its epoch is the Track_Buffer's: the record's kept
 *   polyline as drawn (trackPick.js `drawnSegments`), a halo
 *   `TRACK_WIDTH + HALO_PX` wide in the kind's sprite colour under a 1 px
 *   white core, at full opacity whatever its age. So it stays after the
 *   fade (Req 47.4) until another pick or the close; `drawTracks` runs it
 *   even when no other track is visible.
 * @module sim/rendererTracksPick
 */
import { HALO_PX, TRACK_WIDTH, kindSlot } from '#sim/trackStyle.js';
import { KIND_STYLES } from '#sim/radiationHistogramKinds.js';
import { drawnSegments } from '#sim/trackPick.js';

/** The highlight's core colour. */
export const HIGHLIGHT_CORE = '#ffffff';

/**
 * The entry the details show, its Track_Index record (null for none),
 * whether that track is highlighted (`lit`: a list pick lights only a
 * track still visible, Req 47.3), and the store epoch.
 * @typedef {import('#sim/trackIndex.js').TrackRecord} TrackRecord
 * @typedef {{ entry: any, rec: TrackRecord | null, lit: boolean, epoch: number }} TrackPick
 */
/** @type {TrackPick | null} */
let held = null;
/** @type {Set<(p: TrackPick | null) => void>} */
const listeners = new Set();
const tell = () => listeners.forEach((fn) => fn(held));

/** The held pick, or null. */
export const heldPick = () => held;

/** Hold `pick` (replacing any other) and tell the listeners. @param {TrackPick} pick */
export function holdPick(pick) {
  held = pick;
  tell();
}

/** Drop the held pick; false when none was held. */
export function releasePick() {
  if (!held) return false;
  held = null;
  tell();
  return true;
}

/** Run `fn` on each pick and release; returns the unsubscribe. @param {(p: TrackPick | null) => void} fn */
export function onPick(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** The record to highlight while the Track_Buffer is of `epoch`, or null. @param {number} epoch */
export const heldTrack = (epoch) => (held?.rec && held.lit && held.epoch === epoch ? held.rec : null); // prettier-ignore

/**
 * Draw `rec` highlighted through the frame `f` (rendererTracksView.js);
 * returns the segments drawn.
 * @param {CanvasRenderingContext2D} ctx @param {import('#sim/trackPick.js').TrackProjection} f
 * @param {TrackRecord | null} rec
 */
export function drawHeldTrack(ctx, f, rec) {
  if (!rec) return 0;
  const path = new Path2D();
  let [lx, ly] = [NaN, NaN];
  const n = drawnSegments(rec, f, (ax, ay, bx, by) => {
    if (ax !== lx || ay !== ly) path.moveTo(ax, ay);
    path.lineTo((lx = bx), (ly = by));
  });
  if (!n) return 0;
  ctx.globalAlpha = 1;
  ctx.lineWidth = TRACK_WIDTH[Math.max(0, kindSlot(rec.kind))] + HALO_PX;
  ctx.strokeStyle = KIND_STYLES[rec.kind]?.color ?? HIGHLIGHT_CORE;
  ctx.stroke(path);
  ctx.lineWidth = 1;
  ctx.strokeStyle = HIGHLIGHT_CORE;
  ctx.stroke(path);
  return n;
}
