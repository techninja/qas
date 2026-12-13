/**
 * Track vertex and Photon_Ray parity helpers (subatomic-expansion task
 * 3.27): the TV and PR readers return the kernel rows bit for bit, a
 * differing row is named, `compMismatch` and `legsCompMismatch` compare the
 * two parts, and the worker reads are not logged.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cliRays, cliTracks, rayMismatch, rayRows, trackMismatch, trackRows } from './tracks.js';
import { compMismatch, legsCompMismatch } from './compareComp.js';
import { PARTICLE_READS } from '../../src/sim/simCoreParticleCmds.js';

const vert = [
  7, 1.9999446992344352e2, 1.0067049555064406e2, -5.347607759451876e-1, 4.299203493569724e3, 0,
];
const ray = [
  1.5208411779867888e3, 1.0677613033493471e3, 165.2, 2e3, 675.36, 97.2, 5.1099895000014745e5, 9,
];
const tv = `TV\t3\t7\t${vert
  .slice(1, 5)
  .map((x) => x.toExponential())
  .join('\t')}\t0`;
const pr = `PR\t3\t${ray
  .slice(0, 7)
  .map((x) => x.toExponential())
  .join('\t')}\t9`;

test('the TV and PR lines read back to the kernel rows; a difference is named', () => {
  const err = ['A\t1\t0\tH', tv, pr, 'HASH\t00ff'].join('\n');
  assert.deepEqual(cliTracks(err), [[3, ...vert]]);
  assert.deepEqual(cliRays(err), [[3, ...ray]]);
  assert.deepEqual(trackRows(3, Float64Array.from([...vert, ...vert])), [
    [3, ...vert],
    [3, ...vert],
  ]);
  assert.deepEqual(
    [trackRows(3, undefined), rayRows(1, [])],
    [[], []],
    'an older build has no rows',
  );
  assert.equal(trackMismatch([[3, ...vert]], err), null);
  assert.equal(rayMismatch(rayRows(3, ray), err), null);
  const off = [[3, ...vert.slice(0, 4), 4299.2, 0]];
  assert.match(trackMismatch(off, err), /^track vertex row 0 \(1 vs 1 rows\)/);
  assert.match(rayMismatch([], err), /^Photon_Ray row 0 \(0 vs 1 rows\)/);
  const leg = { comp: [[0, 1, 0, 1, 0, 0]], events: [], rejections: [], tracks: off };
  const cli = `A\t1\t0\tH\t0\t0\t0\t0\t0\t0\t0\t1\t0\t1\t0\t1H\t0\n${tv}\n${pr}`;
  assert.match(compMismatch(leg, cli), /^track vertex row 0/);
  assert.match(
    compMismatch({ ...leg, tracks: [[3, ...vert]], rays: [] }, cli),
    /^Photon_Ray row 0/,
  );
  assert.equal(compMismatch({ ...leg, tracks: [[3, ...vert]], rays: [[3, ...ray]] }, cli), null);
  assert.match(legsCompMismatch({ tracks: [[3, ...vert]] }, { Wasm_Build: { tracks: off } }), /^Wasm_Build tracks row 0/); // prettier-ignore
  for (const r of ['trackVerts', 'photonRays', 'trackInfo'])
    assert.ok(PARTICLE_READS.includes(r), r);
});
