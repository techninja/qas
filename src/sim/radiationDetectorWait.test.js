/**
 * The Detector_Plot's wait for the free neutrons (subatomic-expansion task 15.6, the maintainer's
 * decision after its live check; design Component 28, OD31): radiationDetectorWait.js on the
 * counts of radiationDetectorCounts.js, with particle records in the Snapshot's layout
 * (`[id, kind, x, y, z, ke]`) and the page's particle mirror:
 * - the free neutrons are the records of kind neutron;
 * - a stop that emits neutrons waits while any is in flight, and anchors at the frame none is
 *   left (t₀ at the next bin edge, which every source's Detector follows);
 * - with none in flight, or for a stop that emits none, it anchors at once;
 * - WAIT_FRAMES after the stop it anchors anyway, with its own reason;
 * - Re-anchor (and every other anchor) is immediate and ends a wait; a later stop restarts it;
 * - Freeze copies the wait and a new epoch clears it; the wait's texts.
 * **Validates: Requirements 46.3, 53.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTICLE_KINDS, PARTICLE_STRIDE } from './simProtocolLayout.js';
import { clearParticles, mirrorParticles } from './particleMirror.js';
import * as D from './radiationDetector.js';
import * as C from './radiationDetectorCounts.js';
import * as W from './radiationDetectorWait.js';

const [N, E, G] = ['neutron', 'electron', 'photon'].map((k) => PARTICLE_KINDS.indexOf(k));
/** Particle records of `kinds`, one each, as the Snapshot's particle block holds them. */
const particles = (/** @type {number[]} */ kinds) => ({
  buf: Float64Array.from(kinds.flatMap((kind, i) => [i + 1, kind, 100 * i, 50, 0, 2.5e-5])),
  n: kinds.length,
});
const counts = (frame = 600) => C.createCounts(D.createDetector(frame, 1));

test('the free neutrons are the particle records of kind neutron, read from the page mirror by default', () => {
  assert.equal(PARTICLE_STRIDE, 6);
  assert.deepEqual([W.freeNeutrons(particles([N, E, N, G, 5])), W.freeNeutrons(particles([]))], [2, 0]); // prettier-ignore
  const m = particles([N, N, N, E]);
  mirrorParticles(/** @type {any} */ ({ subatomic: true, particles: m.buf, nParticles: m.n }));
  assert.equal(W.freeNeutrons(), 3, 'the mirrored Snapshot');
  clearParticles();
  assert.equal(W.freeNeutrons(), 0);
});

test('a stop that emits neutrons waits while any is in flight and anchors at the frame none is left', () => {
  const c = counts();
  assert.equal(W.anchorOrWait(c, 'beam', 700, true, particles([N, N, N, E])), false);
  assert.deepEqual([c.wait, c.all.t0, c.all.why], [{ why: 'beam', from: 700, left: 3 }, 600, 'open'], 'not anchored at the stop'); // prettier-ignore
  assert.equal(W.settleWait(c, 710, particles([N, N, N])), '', 'the same count');
  assert.equal(W.settleWait(c, 760, particles([N, E])), W.WAITING, 'a new count repaints');
  assert.equal(c.wait?.left, 1);
  const why = W.settleWait(c, 1001, particles([E, G]));
  assert.equal(why, 'beam-clear', 'no neutron left; the electron and the photon do not count');
  assert.equal(W.anchorOrWait(c, why, 1001), true);
  assert.deepEqual([c.all.at, c.all.t0, c.all.why, c.wait], [1001, 1020, 'beam-clear', null]);
  assert.deepEqual([C.detectorOf(c, '53:75').t0, C.detectorOf(c, '53:75').why], [1020, 'beam-clear'], 'a source follows'); // prettier-ignore
  assert.equal(
    W.settleWait(c, 1100, particles([N])),
    '',
    'no wait: a later neutron changes nothing',
  );
});

test('with no neutron in flight, or for a stop that emits none, it anchors at once', () => {
  const c = counts();
  assert.equal(W.anchorOrWait(c, 'source', 1200, true, particles([E, G])), true);
  assert.deepEqual([c.all.at, c.all.t0, c.all.why, c.wait], [1200, 1200, 'source', null], 'zero frames'); // prettier-ignore
  assert.equal(
    W.anchorOrWait(c, 'source', 1290, false, particles([N, N])),
    true,
    'a Radioactive_Source stop',
  );
  assert.deepEqual([c.all.t0, c.all.why, c.wait], [1320, 'source', null]);
});

test('the timeout: WAIT_FRAMES after the stop it anchors anyway', () => {
  const c = counts();
  assert.equal(W.WAIT_FRAMES, 1800, '30 s at 1×');
  assert.equal(W.anchorOrWait(c, 'source', 2000, true, particles([N, N])), false);
  assert.equal(W.settleWait(c, 2000 + W.WAIT_FRAMES - 1, particles([N, N])), '');
  const why = W.settleWait(c, 2000 + W.WAIT_FRAMES, particles([N]));
  assert.equal(why, 'source-timeout');
  W.anchorOrWait(c, why, 2000 + W.WAIT_FRAMES);
  assert.deepEqual([c.all.t0, c.all.why, c.wait], [3840, 'source-timeout', null]);
  assert.equal(W.WAIT_WHY['source-timeout'], 'the last source stopped; free neutrons were still in flight 30 s later'); // prettier-ignore
  assert.equal(W.settleWait(c, 3000, particles([N]), 600), '', 'no wait');
});

test('Re-anchor is immediate and ends a wait; a later stop starts it again from its own frame', () => {
  const c = counts();
  assert.equal(W.anchorOrWait(c, 'source', 100, true, particles([N])), false);
  assert.equal(W.anchorOrWait(c, 'beam', 150, true, particles([N, N])), false);
  assert.deepEqual(c.wait, { why: 'beam', from: 150, left: 2 }, 'the beam stop restarts it');
  assert.equal(W.anchorOrWait(c, 'press', 160, false, particles([N, N])), true);
  assert.deepEqual([c.all.at, c.all.t0, c.all.why, c.wait], [160, 180, 'press', null]);
  assert.equal(W.settleWait(c, 400, particles([])), '', 'nothing left to anchor');
  assert.equal(c.all.why, 'press');
});

test('Freeze copies the wait, a new epoch clears it, and the texts say why it waits', () => {
  const c = counts();
  W.anchorOrWait(c, 'beam', 100, true, particles([N, N, N]));
  const f = C.frozenCounts(c);
  W.settleWait(c, 200, particles([N]));
  assert.deepEqual([f.wait, c.wait?.left], [{ why: 'beam', from: 100, left: 3 }, 1]);
  C.clearCounts(c);
  assert.equal(c.wait, null);
  assert.equal(W.waitShort(12), 'Waiting for the free neutrons to clear (12 left)…');
  assert.equal(W.waitNote(12, { z: 53, n: 75 }), 'Waiting for the free neutrons to clear (12 left)… Neutrons in flight keep making new ¹²⁸I, so the decay curve starts once they are gone (at most 30 s after the stop).'); // prettier-ignore
  assert.match(W.waitNote(1, { z: 0, n: 1 }), /keep making new radioactive nuclei, /);
  assert.match(W.waitNote(1, null), /keep making new radioactive nuclei, /);
  assert.equal(W.WAIT_WHY['beam-clear'], 'the scene beam stopped and the free neutrons cleared');
});
