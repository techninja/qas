/**
 * The Detector_Plot's wait for the free neutrons (subatomic-expansion task 15.6; design Component
 * 28, OD31; the maintainer's decision after the task's live check). radiationAnalysisDetector.js
 * holds the wait on its counts (`Counts.wait`, radiationDetectorCounts.js), so Freeze copies it.
 *
 * - Why: neutrons still in flight after a stop keep activating atoms (¹²⁷I to ¹²⁸I in
 *   neutron_activation), and the Expected_Curve is a pure decay from t₀, so a curve anchored at
 *   the stop runs low.
 * - Rule: a stop of something that emits neutrons (a neutron scene beam, or the last source when
 *   a Neutron_Source was among them) anchors at the first Snapshot with no free neutron, not at
 *   the stop. With none at the stop it anchors at once, so a Radioactive_Source stop is unchanged.
 * - Free neutrons: the mirrored Snapshot's Radiation_Particles (`particleMirror.js`, `[id, kind,
 *   x, y, z, ke]` records) of kind neutron. The kernel removes a neutron it captures, lets escape
 *   or decays, so these are the ones still in flight. Nothing here calls the kernel.
 * - Timeout: `WAIT_FRAMES` (1800, 30 s at 1×) after the stop it anchors anyway, and the note says
 *   neutrons were still in flight.
 * - Every other anchor (Re-anchor, a Decay_Clock change, a detector placed or moved, a load)
 *   anchors at once and ends a wait; a later stop starts the wait again from its own frame.
 * @module sim/radiationDetectorWait
 */
import { PARTICLE_F, PARTICLE_KINDS, PARTICLE_STRIDE } from '#sim/simProtocolLayout.js';
import { mirroredParticles } from '#sim/particleMirror.js';
import { nuclideText } from '#sim/nuclideFormat.js';
import { BIN_FRAMES, anchorAt } from '#sim/radiationDetector.js';

/** The longest wait, frames from the stop: 30 s at 1×. */
export const WAIT_FRAMES = 1800;
/** What `settleWait` returns when only the count of free neutrons changed. */
export const WAITING = 'wait';
const NEUTRON = PARTICLE_KINDS.indexOf('neutron');
const WAIT_S = WAIT_FRAMES / BIN_FRAMES;

/**
 * @typedef {{ why: string, from: number, left: number }} NeutronWait  `from`: the stop's frame;
 *   `left`: the free neutrons at the last look
 * @typedef {{ all: import('#sim/radiationDetector.js').Detector, wait: NeutronWait | null }} Waits
 * @typedef {{ buf: ArrayLike<number>, n: number }} Particles  `n` particle records in `buf`
 */

/** The free neutrons among the particle records `m` (the page's mirror by default). @param {Particles} [m] */
export function freeNeutrons(m = mirroredParticles()) {
  let k = 0;
  for (let i = 0; i < m.n; i++) if (m.buf[i * PARTICLE_STRIDE + PARTICLE_F.KIND] === NEUTRON) k++;
  return k;
}

/**
 * The anchor event `why` at `frame`. A stop that emits neutrons (`neutrons`) while free neutrons
 * remain in `m` starts the wait on `c` and returns false. Any other event, or such a stop with
 * none left, ends a wait, anchors `c.all` at `frame` and returns true.
 * @param {Waits} c @param {string} why @param {number} frame @param {boolean} [neutrons] @param {Particles} [m]
 */
export function anchorOrWait(c, why, frame, neutrons = false, m = mirroredParticles()) {
  const left = neutrons ? freeNeutrons(m) : 0;
  c.wait = left > 0 ? { why, from: frame, left } : null;
  if (!c.wait) anchorAt(c.all, frame, why);
  return !c.wait;
}

/**
 * Look at the wait of `c` at `frame`: the anchor's why once no free neutron is left in `m`
 * ('beam-clear') or `cap` frames after the stop ('beam-timeout'); `WAITING` when the count
 * changed; '' otherwise and with no wait.
 * @param {Waits} c @param {number} frame @param {Particles} [m] @param {number} [cap]
 */
export function settleWait(c, frame, m = mirroredParticles(), cap = WAIT_FRAMES) {
  const w = c.wait;
  if (!w) return '';
  const left = freeNeutrons(m);
  const changed = left !== w.left;
  w.left = left;
  if (left === 0) return `${w.why}-clear`;
  if (frame - w.from >= cap) return `${w.why}-timeout`;
  return changed ? WAITING : '';
}

/** Why t₀ was set after a wait, for the note (radiationAnalysisDetectorDom.js `WHY`). */
export const WAIT_WHY = Object.freeze({
  'beam-clear': 'the scene beam stopped and the free neutrons cleared',
  'source-clear': 'the last source stopped and the free neutrons cleared',
  'beam-timeout': `the scene beam stopped; free neutrons were still in flight ${WAIT_S} s later`,
  'source-timeout': `the last source stopped; free neutrons were still in flight ${WAIT_S} s later`,
});

/** The plot's line while it waits. @param {number} left */
export const waitShort = (left) => `Waiting for the free neutrons to clear (${left} left)…`;

/**
 * The note while it waits, and why: the neutrons in flight keep making the curve's nuclide `c`
 * (new radioactive nuclei for ¹n or none).
 * @param {number} left @param {{ z: number, n: number } | null} c
 */
export function waitNote(left, c) {
  const made = c && c.z > 0 ? `new ${nuclideText(c.z, c.n)}` : 'new radioactive nuclei';
  return `${waitShort(left)} Neutrons in flight keep making ${made}, so the decay curve starts once they are gone (at most ${WAIT_S} s after the stop).`; // prettier-ignore
}
