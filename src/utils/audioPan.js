/**
 * Spatial and focus attenuation of the event voices (design §12, Req 23.17;
 * task 17.4). Each frame's sound events are placed in the view the renderer
 * last drew (`lastView()`, `renderView.js`) with the renderer's own math: the
 * minimum-image wrap and locality cull of `cullAtoms` about `view.center`,
 * the projection `worldToScreen(view.xf, …)`, and the Focal_Slab factor
 * `slabFactor(z, view.slab)`. So an event sounds where its atoms are drawn:
 *
 * - outside the locality region (an atom there is not drawn) it is muted, and
 *   dropped before Event_Aggregation so it takes no voice;
 * - its pan is its screen x, PAN_SPREAD·clamp((sx − cx)/cx, −1, 1) for a
 *   canvas centre cx, played through a StereoPannerNode (equal power);
 * - its focus gain is 1/(1 + (d/FOCUS_HALF)²), d its screen distance from the
 *   canvas centre (where the Camera focus is drawn) in canvas half-diagonals;
 * - its slab gain is 1 − dim, the alpha the renderer keeps for an atom at its
 *   depth: 1 in the slab and in the 2D view, 0.15–0.65 out of the slab;
 * - an event of the Selection is ×SELECT_BOOST louder and has proximity 1.
 *
 * The attenuation, focus × slab gain in [0, 1], is also the event's proximity
 * for the Voice_Budget priority, so near, in-focus events keep their voices.
 * Reads the view and the Selection only: it sends no Command and changes
 * neither. With no drawn view yet, events play centred and unattenuated.
 * @module utils/audioPan
 */
import { cullAtoms, LOD } from '#sim/renderCull.js';
import { worldToScreen } from '#sim/renderTransform.js';
import { slabFactor } from '#sim/renderSlab.js';

/** Pan at the canvas edges (and beyond): wide, but short of hard left or right. */
export const PAN_SPREAD = 0.8;
/** Screen distance (canvas half-diagonals) at half the focus gain: a canvas corner. */
export const FOCUS_HALF = 1;
/** Loudness emphasis of the Selection's events: ×1.4, about +3 dB. */
export const SELECT_BOOST = 1.4;

/** The slab of a view without one: inactive, every depth in it. */
const FLAT = Object.freeze({ active: false, depth: 0, thickness: 0, half: 0 });

/**
 * The parts of a built view (`buildView`, `renderView.js`) read here.
 * @typedef {{ xf: import('#sim/renderTransform.js').ViewTransform, center: number[],
 *   box: number[], radius: number, slab?: import('#sim/renderSlab.js').FocalSlab }} PanView
 */
/**
 * Where a voice sits. `placed` is false with no drawn view (no panner); `pan`
 * is in [−PAN_SPREAD, PAN_SPREAD]; `gain` = attenuation × emphasis is in
 * [0, SELECT_BOOST]; `proximity` in [0, 1] feeds the Voice_Budget priority.
 * @typedef {{ placed: boolean, sx: number, pan: number, gain: number, proximity: number,
 *   selected: boolean }} Spot
 */
/** @typedef {import('#utils/audioEvents.js').SoundEvent} SoundEvent */

/**
 * Pan of screen x `sx` (px) on a canvas centred at `cx` (px): non-decreasing
 * in `sx`, 0 at the centre, ±PAN_SPREAD at the edges and beyond; 0 for NaN.
 * @param {number} sx @param {number} cx
 */
export function panOf(sx, cx) {
  const u = (sx - cx) / cx;
  return cx > 0 && !Number.isNaN(u) ? PAN_SPREAD * Math.min(1, Math.max(-1, u)) : 0;
}

/** Focus gain at screen distance `d` (canvas half-diagonals): 1 at 0, falling to 0. @param {number} d */
export const focusGain = (d) => (d > 0 ? 1 / (1 + (d / FOCUS_HALF) ** 2) : 1);

/**
 * Attenuation in [0, 1]: the focus gain at `d` times the slab alpha 1 − `dim`.
 * @param {number} d @param {number} [dim]  `slabFactor(…).dim`
 */
export const attenuation = (d, dim = 0) => focusGain(d) * (1 - Math.min(1, Math.max(0, dim || 0)));

/**
 * The Selection's atom ids: the selected molecule and the marked atom.
 * @param {{ selectedMoleculeIds?: Iterable<number>, selectedAtomId?: number | null }} [sel]
 */
export function selectionIds(sel) {
  const ids = new Set(sel?.selectedMoleculeIds ?? []);
  if (Number.isFinite(sel?.selectedAtomId)) ids.add(/** @type {number} */ (sel.selectedAtomId));
  return ids;
}

/** @param {SoundEvent} e @param {ReadonlySet<number> | undefined} sel */
const ofSelection = (e, sel) => !!sel?.size && (e.ids ?? []).some((id) => sel.has(id));

/** @param {boolean} placed @param {number} sx @param {number} pan @param {number} att @param {boolean} sel @returns {Spot} */
const spot = (placed, sx, pan, att, sel) => ({
  ...{ placed, sx, pan, gain: att * (sel ? SELECT_BOOST : 1) },
  ...{ proximity: sel ? 1 : placed ? att : 0, selected: sel },
});

/**
 * Place one frame's events in the drawn view: drop those outside the
 * locality region and give every other its Spot.
 * @param {readonly SoundEvent[]} events
 * @param {PanView | null | undefined} view  the renderer's last built view, or none
 * @param {ReadonlySet<number>} [selected]  `selectionIds(SimState)`
 * @returns {{ audible: SoundEvent[], spots: Map<SoundEvent, Spot>, muted: number }}
 */
export function placeEvents(events, view, selected) {
  /** @type {Map<SoundEvent, Spot>} */
  const spots = new Map();
  if (!view?.xf) {
    for (const e of events) spots.set(e, spot(false, NaN, 0, 1, ofSelection(e, selected)));
    return { audible: [...events], spots, muted: 0 };
  }
  const n = events.length;
  const pos = new Float64Array(n * 3);
  events.forEach((e, i) => pos.set([e.x || 0, e.y || 0, e.z || 0], i * 3));
  const { xf, center, box, radius = Infinity, slab = FLAT } = view;
  const { lod, wrapped } = cullAtoms(pos, n, { center, box, radius });
  const half = Math.hypot(xf.cx, xf.cy);
  const audible = [];
  for (let i = 0; i < n; i++) {
    if (lod[i] === LOD.SKIP) continue;
    const [wx, wy, wz] = wrapped.subarray(i * 3, i * 3 + 3);
    const [sx, sy] = worldToScreen(xf, wx, wy, wz);
    const d = half > 0 ? Math.hypot(sx - xf.cx, sy - xf.cy) / half : 0;
    const att = attenuation(d, slabFactor(wz, slab).dim);
    spots.set(events[i], spot(true, sx, panOf(sx, xf.cx), att, ofSelection(events[i], selected)));
    audible.push(events[i]);
  }
  return { audible, spots, muted: n - audible.length };
}

/** The Spot of no view and no Selection. */
export const CENTRE = Object.freeze(spot(false, NaN, 0, 1, false));

/**
 * The Spot of one play: its event's, or for a textured bin the centroid of
 * its events' Spots (the mean pan and gain, the highest proximity).
 * @param {import('#utils/audioEventsBin.js').Play} p
 * @param {Map<SoundEvent, Spot>} spots
 * @returns {Spot}
 */
export function spotOf(p, spots) {
  if (p.kind !== 'texture') return spots.get(p.event) ?? CENTRE;
  const list = p.bin.events.map((e) => spots.get(e)).filter((s) => !!s);
  if (!list.length) return CENTRE;
  const mean = (/** @type {(s: Spot) => number} */ f) =>
    list.reduce((sum, s) => sum + f(s), 0) / list.length;
  return {
    ...{ placed: list.some((s) => s.placed), sx: mean((s) => s.sx), pan: mean((s) => s.pan) },
    ...{ gain: mean((s) => s.gain), proximity: Math.max(...list.map((s) => s.proximity)) },
    selected: list.some((s) => s.selected),
  };
}

export { pannedStart, spotStart, spotTone } from '#utils/audioPanNode.js';
