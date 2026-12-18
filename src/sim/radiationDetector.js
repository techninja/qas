/**
 * The Detector_Plot's data (subatomic-expansion task 13.20; Req 46.1–46.5;
 * design Component 26 "Detector_Plot"). Pure; radiationAnalysisDetector.js feeds it.
 * - Bins: the `onGeigerHit` frames in 1 s bins on the absolute frame grid
 *   (bin b holds [60b, 60b + 60)), so a count is a rate per second at 1×;
 *   a ring keeps the 120 whole bins and the current one.
 * - Anchor: t₀ is an event's frame rounded up to the next bin edge, so the
 *   R₀ window is the 5 whole bins after the plot opening, the last source or
 *   the scene beam (task 15.5) stopping, a Decay_Clock change, a scene load,
 *   a Re-anchor press or (a decision) a detector placement.
 * - R₀: the rate at t₀ of a decay whose 5 s mean is the measured one
 *   (`unbiasedR0`; a curve through the mean itself runs 28 % low at
 *   T = 5 s; the maintainer's choice over Req 46.3's wording).
 * - Expected_Curve: R(t) = R₀·2^(−(t − t₀)/T_shown), t in frames, drawn
 *   from t₀ + 5 s. A Decay_Clock change within an epoch is marked and
 *   re-anchors (`trackClock`, Req 46.5); an epoch's first factor is the load's.
 * - Attribution (task 15.6, Req 53): `attributedHit` (radiationDetectorFrom.js).
 * @module sim/radiationDetector
 */
import { FRAMES_PER_S } from '#pages/sandbox/sandboxFieldUnits.js';

export { attributedHit } from '#sim/radiationDetectorFrom.js';

/** Frames per bin (1 s at 1×), whole bins plotted (120 s), the R₀ window's bins (5 s), the ring (120 + 1). */
export const [BIN_FRAMES, N_BINS, ANCHOR_BINS, RING] = [FRAMES_PER_S, 120, 5, 121];

/**
 * @typedef {{ frame: number, factor: number }} ClockMark
 * @typedef {{ epoch: number, counts: Int32Array, slot: Float64Array, now: number,
 *   total: number, dropped: number, t0: number, at: number, why: string,
 *   mean: number | null, marks: ClockMark[], clock: number | null, clockEpoch: number }} Detector
 * @typedef {{ r0: number, mean: number, t0: number, tShownS: number, from: number }} ExpectedCurve
 */

/** The bin of `frame`. @param {number} frame */
export const binOf = (frame) => Math.floor(frame / BIN_FRAMES);

/** A Detector_Plot at `frame` of `epoch`, anchored there ('open'). @returns {Detector} */
export function createDetector(frame = 0, epoch = NaN) {
  const d = { epoch, counts: new Int32Array(RING), slot: new Float64Array(RING).fill(-1) };
  const rest = { now: frame, total: 0, dropped: 0, t0: 0, at: 0, why: '', mean: null, marks: [] };
  const out = /** @type {Detector} */ ({ ...d, ...rest, clock: null, clockEpoch: NaN });
  return anchorAt(out, frame, 'open');
}

/** A new epoch (a load, reset or clear): no bins or marks, anchored at `frame` ('load'). @param {Detector} d @param {number} frame @param {number} epoch */
export function resetDetector(d, frame, epoch) {
  [d.epoch, d.now, d.total, d.dropped, d.marks] = [epoch, frame, 0, 0, []];
  d.slot.fill(-1);
  d.counts.fill(0);
  return anchorAt(d, frame, 'load');
}

/** The hits in bin `b`, 0 for a bin outside the ring or never held. @param {Detector} d @param {number} b */
export function countAt(d, b) {
  const last = binOf(d.now);
  if (b <= last - RING || b > last) return 0;
  const i = ((b % RING) + RING) % RING;
  return d.slot[i] === b ? d.counts[i] : 0;
}

/** Count one hit at `frame`; false for a frame before the ring. @param {Detector} d @param {number} frame */
export function addHit(d, frame) {
  const b = binOf(frame);
  if (!(frame >= 0) || b <= binOf(Math.max(d.now, frame)) - RING) {
    d.dropped++;
    return false;
  }
  const i = b % RING;
  if (d.slot[i] !== b) [d.slot[i], d.counts[i]] = [b, 0];
  d.counts[i]++;
  d.total++;
  d.now = Math.max(d.now, frame);
  return true;
}

/** Set t₀ from an event at `frame`: the next bin edge. @param {Detector} d @param {number} frame @param {string} why */
export function anchorAt(d, frame, why) {
  [d.at, d.t0, d.why, d.mean] = [frame, Math.ceil(frame / BIN_FRAMES) * BIN_FRAMES, why, null];
  return d;
}

/** Move "now" to `frame` (a Snapshot with no hit); it never runs back. @param {Detector} d @param {number} frame */
export function advance(d, frame) {
  d.now = Math.max(d.now, frame);
  return anchorMean(d);
}

/**
 * The measured mean rate (/s at 1×) over the R₀ window, null until its last bin is whole; from
 * the bins while the ring holds them (a late hit still counts), then the kept value. @param {Detector} d
 */
export function anchorMean(d) {
  const [b0, last] = [d.t0 / BIN_FRAMES, binOf(d.now)];
  if (last < b0 + ANCHOR_BINS) return null;
  if (b0 <= last - RING) return d.mean;
  let n = 0;
  for (let b = b0; b < b0 + ANCHOR_BINS; b++) n += countAt(d, b);
  return (d.mean = n / ANCHOR_BINS);
}

/**
 * The rate at t₀ of a decay with shown half-life `tShownS` (s) whose mean over the first `windowS` s
 * is `mean`; `mean` itself when it does not decay. @param {number} mean @param {number} tShownS @param {number} [windowS]
 */
export function unbiasedR0(mean, tShownS, windowS = ANCHOR_BINS) {
  const x = windowS / tShownS;
  if (!(x > 1e-12) || !Number.isFinite(x)) return mean;
  return (mean * x * Math.LN2) / -Math.expm1(-x * Math.LN2);
}

/** The Expected_Curve at `frame`: R₀·2^(−(t − t₀)/T_shown). @param {ExpectedCurve} c @param {number} frame */
export const curveRate = (c, frame) => c.r0 * 2 ** (-(frame - c.t0) / (c.tShownS * BIN_FRAMES));

/**
 * The Expected_Curve of `d` for the shown half-life `tShownS` (s); null while R₀ is measured or
 * without a finite positive half-life. @param {Detector} d @param {number} tShownS @returns {ExpectedCurve | null}
 */
export function expectedCurve(d, tShownS) {
  const mean = anchorMean(d);
  if (mean === null || !(tShownS > 0) || !Number.isFinite(tShownS)) return null;
  const r0 = unbiasedR0(mean, tShownS);
  return { r0, mean, t0: d.t0, tShownS, from: d.t0 + ANCHOR_BINS * BIN_FRAMES };
}

/**
 * The Decay_Clock `factor` known in `epoch` at `frame`: a change within the epoch is marked and
 * re-anchors ('clock'); an epoch's first factor, or the first one known, is not. True for a change.
 * @param {Detector} d @param {number | null} factor @param {number} epoch @param {number} frame
 */
export function trackClock(d, factor, epoch, frame) {
  if (!Object.is(epoch, d.clockEpoch)) [d.clockEpoch, d.clock] = [epoch, factor];
  if (factor === null || factor === d.clock) return false;
  const was = d.clock;
  d.clock = factor;
  if (was === null) return false;
  d.marks = d.marks.filter((m) => binOf(m.frame) > binOf(d.now) - RING);
  d.marks.push({ frame, factor });
  anchorAt(d, frame, 'clock');
  return true;
}

/** The plotted bins: the `N_BINS` whole bins before the current one, oldest first. @param {Detector} d */
export function shownBins(d) {
  const last = binOf(d.now) - 1;
  const first = last - N_BINS + 1;
  return { first, last, counts: Int32Array.from({ length: N_BINS }, (_, i) => countAt(d, first + i)) }; // prettier-ignore
}
