/**
 * Track vertex and Photon_Ray parity helpers (subatomic-expansion task
 * 3.27): the TV and PR readers return the kernel rows bit for bit, a
 * differing row is named, `compMismatch` and `legsCompMismatch` compare the
 * two parts, and the worker reads are not logged. Task 13.1 adds the PB
 * reader and the births part, task 15.8 the PH reader and the photolysis part.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cliRays, cliTracks, rayMismatch, rayRows, trackMismatch, trackRows } from './tracks.js';
import { birthMismatch, birthRows, cliBirths } from './tracks.js';
import { cliPhotolysis, photolysisMismatch, photolysisRows } from './tracks.js';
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
  for (const r of ['trackVerts', 'photonRays', 'particleBirths', 'trackInfo'])
    assert.ok(PARTICLE_READS.includes(r), r);
});

// Task 13.1: the births part. A birth row is [frame, id, kind code, ke, x, y, z].
const birth = [5, 4, 2.53e-5, 999.8000000000001, 377.2, -0.4];
const pb = `PB\t2\t5\tneutron\t${birth
  .slice(2)
  .map((x) => x.toExponential())
  .join('\t')}`;

test('the PB lines read back to the kernel rows with the kind by code; a difference is named', () => {
  const err = ['A\t1\t0\tH', tv, pb, 'HASH\t00ff'].join('\n');
  assert.deepEqual(cliBirths(err), [[2, ...birth]]);
  assert.deepEqual(birthRows(2, Float64Array.from(birth)), [[2, ...birth]]);
  assert.deepEqual(birthRows(1, undefined), [], 'an older build has no rows');
  assert.equal(birthMismatch(birthRows(2, birth), err), null);
  const late = [[3, ...birth]];
  assert.match(birthMismatch(late, err), /^Particle_Birth row 0 \(1 vs 1 rows\): 3 5 4/);
  const leg = { comp: [[0, 1, 0, 1, 0, 0]], events: [], rejections: [], births: late };
  const cli = `A\t1\t0\tH\t0\t0\t0\t0\t0\t0\t0\t1\t0\t1\t0\t1H\t0\n${pb}`;
  assert.match(compMismatch(leg, cli), /^Particle_Birth row 0/);
  assert.equal(compMismatch({ ...leg, births: [[2, ...birth]] }, cli), null);
  assert.match(legsCompMismatch({ births: [[2, ...birth]] }, { Sim_Worker: { births: late } }), /^Sim_Worker births row 0/); // prettier-ignore
});

// Task 15.8: the photolysis part. A row is [frame, i, j, e_kj, source code, fired].
const hit = [32, 33, 984, 1, 10];
const ph = 'PH\t11\t32\t33\t9.84e2\tphotolysis\t10';

test('the PH lines read back to the kernel rows with the source by code; a difference is named', () => {
  const err = ['A\t1\t0\tH', ph, 'PH\t11\t2\t3\t6e2\tphoton\t10', 'HASH\t00ff'].join('\n');
  assert.deepEqual(cliPhotolysis(err), [
    [11, ...hit],
    [11, 2, 3, 600, 2, 10],
  ]);
  assert.deepEqual(photolysisRows(11, Float64Array.from(hit)), [[11, ...hit]]);
  assert.deepEqual(photolysisRows(1, undefined), [], 'an older build has no rows');
  assert.equal(
    photolysisMismatch(
      [
        [11, ...hit],
        [11, 2, 3, 600, 2, 10],
      ],
      err,
    ),
    null,
  );
  assert.match(photolysisMismatch([[11, ...hit]], err), /^photolysis hit row 1 \(1 vs 2 rows\)/);
  const leg = { comp: [[0, 1, 0, 1, 0, 0]], events: [], rejections: [], photolysis: [] };
  const cli = `A\t1\t0\tH\t0\t0\t0\t0\t0\t0\t0\t1\t0\t1\t0\t1H\t0\n${ph}`;
  assert.match(compMismatch(leg, cli), /^photolysis hit row 0 \(0 vs 1 rows\)/);
  assert.equal(compMismatch({ ...leg, photolysis: [[11, ...hit]] }, cli), null);
  assert.match(legsCompMismatch({ photolysis: [[11, ...hit]] }, { Wasm_Build: {} }), /^Wasm_Build photolysis row 0/); // prettier-ignore
  for (const r of ['photolysisHits', 'photolysisInfo']) assert.ok(PARTICLE_READS.includes(r), r);
});
