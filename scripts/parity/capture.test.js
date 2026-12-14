/**
 * The Capture_Event readers of the parity scripts (subatomic-expansion task
 * 3.23): the CLI `NC` line, the flat kernel read, the first difference, the
 * leg comparison that carries it, and the scales of a layer-on CLI run.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XS_SCALE, captureMismatch, captureRows, cliCaptures } from './capture.js';
import { compMismatch } from './compareComp.js';
import { cliCompArgs } from './composition.js';
import { DECAY_AT, DECAY_SCALE, parityDecayScale } from './decay.js';
import {
  CAPTURE_COLUMNS,
  CAPTURE_READS,
  CAPTURE_STRIDE,
} from '../../src/sim/simCoreCaptureCmds.js';
import { PARTICLE_READS } from '../../src/sim/simCoreParticleCmds.js';

// The script's thermal neutron (id 1) captured by the lone ¹H in slot 2:
// ¹H(n,γ)²H, E* 2224.566 keV, one photon (id 3) of 2223.25 keV, capped and scaled.
const row = [
  0, 1, 4, 2, 1, 0, 1, 1, 3.0362, 3.2847e-3, 0.3326, 1, 2224.566, 2224.566, 1, 3, 2223.25, 0, 0,
  2.348e-3, 1.314, 17,
];
const nc =
  'NC\t0\t1\tneutron\t2\t1\t0\t1\t1\t3.0362e0\t3.2847e-3\t3.326e-1\t1e0\t2.224566e3\t2.224566e3\t1\t3\t2.22325e3\t0e0\t0e0\t2.348e-3\t1.314e0\t17';

test('the NC line reads back to the kernel row and a difference names its column', () => {
  assert.equal(CAPTURE_STRIDE, 22);
  assert.equal(CAPTURE_COLUMNS.length, CAPTURE_STRIDE);
  assert.ok(CAPTURE_READS.every((r) => PARTICLE_READS.includes(r)), 'the reads are not logged');
  const err = ['A\t1\t0\tH', 'CE\t0\t2\t1\t0\t1\t1\t1\t1\tnucleonCapture\t-2.1463801130524084e8', nc].join('\n');
  assert.deepEqual(cliCaptures(err), [row]);
  assert.deepEqual(captureRows(Float64Array.from([...row, ...row])), [row, row]);
  assert.deepEqual(captureRows(undefined), [], 'an older build has no log');
  assert.equal(captureMismatch([row], err), null);
  const off = [[...row.slice(0, 16), 2223.2, ...row.slice(17)]];
  assert.equal(captureMismatch(off, err), 'capture row 0 (1 vs 1 rows) e1_kev: 2223.2 ≠ CLI 2223.25');
  assert.match(captureMismatch([], err), /^capture row 0 \(0 vs 1 rows\)/);
  const leg = { comp: [[0, 1, 0, 1, 0, 0]], events: [], rejections: [], captures: off };
  const cli = `A\t1\t0\tH\t0\t0\t0\t0\t0\t0\t0\t1\t0\t1\t0\t1H\t0\n${nc}`;
  assert.match(compMismatch(leg, cli), /^capture row 0 .* e1_kev/);
  assert.equal(compMismatch({ ...leg, captures: [row] }, cli), null);
}); // prettier-ignore

test('a layer-on CLI run sets the Cross_Section_Scale and the Decay_Clock at its frame', () => {
  const args = cliCompArgs([], []);
  const at = (flag) => args[args.indexOf(flag) + 1];
  assert.equal(at('--cross-section-scale'), String(XS_SCALE));
  assert.equal(at('--decay-scale'), `${DECAY_AT}:${DECAY_SCALE}`);
  assert.ok(XS_SCALE >= 1e12 && DECAY_AT >= 1);
  // Task 3.11: a scene with its own clock keeps it; the real half-lives get DECAY_SCALE.
  assert.deepEqual([parityDecayScale(1), parityDecayScale(4.32e20)], [DECAY_SCALE, null]);
  const own = cliCompArgs([], [], null);
  assert.ok(!own.includes('--decay-scale') && own.includes('--cross-section-scale'));
});
