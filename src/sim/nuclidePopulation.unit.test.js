/**
 * Unit examples for the Nuclide_Population accumulator and series selection
 * (subatomic-expansion task 15.16; Req 59.1, 59.2). Property 45 remains the
 * separate task 15.17.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './nuclidePopulation.js';
import { populationColour, populationSeries } from './radiationPopulationDraw.js';

const snap = (frame, comps, epoch = 1) => ({
  epoch,
  frame,
  nAtoms: comps.length,
  comp: Float64Array.from(comps.flatMap(([z, n]) => [z, n, z, 0, 0])),
});

test('countNuclides counts repeated and distinct Snapshot compositions', () => {
  const counts = P.countNuclides(
    snap(0, [
      [53, 74],
      [53, 74],
      [53, 75],
      [54, 74],
      [0, 1],
    ]),
  );
  assert.deepEqual(
    [...counts],
    [
      ['53:74', 2],
      ['53:75', 1],
      ['54:74', 1],
      ['0:1', 1],
    ],
  );
  assert.deepEqual([...P.countNuclides({ nAtoms: 3, comp: null })], []);
  assert.deepEqual(P.populationNuclide(P.populationKey(118, 176)), { z: 118, n: 176 });
});

test('the bounded ring samples at four hertz, resets by epoch, and disposes while hidden', () => {
  const p = P.createPopulation(2, 15);
  assert.equal(P.samplePopulation(p, snap(0, [[53, 74]])), true);
  assert.equal(P.samplePopulation(p, snap(10, [[53, 75]])), false, 'too soon');
  assert.equal(P.samplePopulation(p, snap(15, [[53, 75]])), true);
  assert.equal(P.samplePopulation(p, snap(30, [[54, 74]])), true);
  assert.deepEqual(
    P.populationSamples(p).map((s) => s.frame),
    [15, 30],
  );
  assert.equal(p.shortened, true);
  assert.deepEqual(
    P.populationWindow(p, { frames: 10, now: 30, since: { epoch: 1, frame: 0 } }).map(
      (s) => s.frame,
    ),
    [30],
  );
  assert.equal(P.samplePopulation(p, snap(0, [[79, 118]], 2)), true, 'a new epoch starts fresh');
  assert.deepEqual(
    P.populationSamples(p).map((s) => [s.epoch, s.frame]),
    [[2, 0]],
  );
  P.disposePopulation(p);
  assert.deepEqual(
    [p.ring, p.size, P.samplePopulation(p, snap(15, [[79, 119]], 2))],
    [null, 0, false],
  );
});

test('series selection ranks the nuclides over the window and uses element colours', () => {
  const p = P.createPopulation(8, 1);
  P.samplePopulation(
    p,
    snap(0, [
      [53, 74],
      [53, 74],
      [53, 75],
    ]),
  );
  P.samplePopulation(
    p,
    snap(1, [
      [53, 75],
      [54, 74],
    ]),
  );
  const series = populationSeries(P.populationSamples(p));
  assert.deepEqual(
    series.map((s) => [s.label, s.sum, s.latest, s.peak]),
    [
      ['¹²⁷I', 2, 0, 2],
      ['¹²⁸I', 2, 1, 1],
      ['¹²⁸Xe', 1, 1, 1],
    ],
  );
  assert.equal(series[0].color, populationColour(53));
  assert.notDeepEqual(series[0].dash, series[1].dash, 'iodine isotopes also differ by pattern');
});
