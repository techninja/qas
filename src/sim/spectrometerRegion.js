/**
 * Page-side Spectrometer scope (subatomic-expansion task 5.10; Req 14.5,
 * 17.6, 48.2). A null region means the whole scene. A dragged region is an
 * axis-aligned x/y rectangle in box pm and spans the box depth. The draft is
 * in canvas CSS pixels so the renderer can show the drag without a Command.
 * @module sim/spectrometerRegion
 */
import { RING_F } from '#sim/radiationIngest.js';

/** @typedef {{ x0: number, x1: number, y0: number, y1: number }} SpectrumRegion */
/** @typedef {{ p0: {x:number,y:number}, p: {x:number,y:number} }} SpectrumDraft */

let region = /** @type {SpectrumRegion | null} */ (null);
let draft = /** @type {SpectrumDraft | null} */ (null);
const listeners = new Set();

/** The selected region, or null for the whole scene. */
export const spectrometerRegion = () => region;
/** The drag being drawn, or null. */
export const spectrometerDraft = () => draft;

/** Set the whole-scene or normalized region scope. @param {SpectrumRegion | null} next */
export function setSpectrometerRegion(next) {
  region = next && {
    x0: Math.min(next.x0, next.x1),
    x1: Math.max(next.x0, next.x1),
    y0: Math.min(next.y0, next.y1),
    y1: Math.max(next.y0, next.y1),
  };
  for (const fn of listeners) fn(region);
  return region;
}

/** Set or clear the in-progress canvas drag. @param {SpectrumDraft | null} next */
export function setSpectrometerDraft(next) {
  draft = next;
}

/** Listen for a committed scope change. @param {(r: SpectrumRegion | null) => void} fn */
export function onSpectrometerRegion(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Stable accumulator key for a scope. @param {SpectrumRegion | null} [r] */
export const spectrumScopeKey = (r = region) =>
  r ? `${r.x0}:${r.x1}:${r.y0}:${r.y1}` : 'scene';
/** Accessible scope text. @param {SpectrumRegion | null} [r] */
export const spectrumScopeText = (r = region) =>
  r ? 'selected region' : 'whole scene';

/** True when the ring record at `o` lies in `r`; every record is in the whole scene. */
export function recordInRegion(r, ring, o) {
  if (!r) return true;
  const [x, y] = [ring[o + RING_F.X], ring[o + RING_F.Y]];
  return x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
}
