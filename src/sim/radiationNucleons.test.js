/**
 * The Neutron_Source's kinds (subatomic-expansion task 3.32; Req 33.1, 33.2,
 * 17.1): the thermal and Am-Be neutrons and the 0.1–20 MeV proton beam are
 * source kinds (found by `sourceKind`, not among the four decay kinds), each
 * with its kernel spectrum, rate, toggle tag and Mode_Chip text; the
 * schedule is the decay kinds'; and one emission is one `emitNucleon`
 * Command carrying the count, the point and the beam axis (zero: isotropic,
 * the kernel draws the directions).
 * **Validates: Requirements 33.1, 33.2, 17.1**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BEAM_SPECTRA } from './simCoreBeamCmds.js';
import * as N from './radiationNucleons.js';
import * as R from './radiationSources.js';
import * as S from './radiationSchedule.js';

test('the nucleon kinds: thermal and Am-Be neutrons, five proton energies', () => {
  assert.deepEqual(
    N.NUCLEON_KINDS.map((k) => [
      k.key,
      k.particle,
      k.spectrum,
      k.keV ?? null,
      k.rate,
      k.tag,
      k.mode,
    ]),
    [
      ['n-thermal', 'neutron', 'thermal', null, 4, 'kT', 'n thermal'],
      ['n-ambe', 'neutron', 'ambe', null, 4, '≈4M', 'n Am-Be'],
      ['p-0.1', 'proton', 'mono', 100, 2, '0.1M', 'p 0.1 MeV'],
      ['p-1', 'proton', 'mono', 1000, 2, '1M', 'p 1 MeV'],
      ['p-5', 'proton', 'mono', 5000, 2, '5M', 'p 5 MeV'],
      ['p-10', 'proton', 'mono', 10000, 2, '10M', 'p 10 MeV'],
      ['p-20', 'proton', 'mono', 20000, 2, '20M', 'p 20 MeV'],
    ],
  );
  assert.ok(N.NUCLEON_KINDS.every((k) => BEAM_SPECTRA.includes(String(k.spectrum))));
  assert.ok(Object.isFrozen(N.NUCLEON_KINDS) && N.NUCLEON_KINDS.every(Object.isFrozen));
  assert.equal(R.sourceKind('n-thermal'), N.NUCLEON_KINDS[0]);
  assert.equal(R.SOURCE_KINDS.length, 4, 'the decay kinds stay four');
  assert.match(N.BARRIER_HINT, /¹²⁷I: 10\.55 MeV.*Inspector/);
  assert.match(N.NUCLEON_NOTE, /^Illustrative.*ISO 8529-1/);
  assert.match(N.NUCLEON_NOTE, /neutron trails keep 0\.8 s.*not ionisation tracks/);
});

test('a nucleon source keeps the decay schedule and sends one burst per Snapshot', () => {
  const s = { id: 3, seed: 3, kind: 'n-thermal', x: 700, y: 780, z: 0, dir: null, f0: 0, n: 0 };
  let sent = 0;
  for (let f = 0; f < 600; f++) sent += S.dueEmissions({ ...s, n: sent }, f).emit;
  let due = 0;
  while (S.emissionFrame(s, due) < 600) due++;
  assert.equal(sent, due, 'every emission due in 10 s at 1× (task 3.16: at random times)');
  assert.ok(Math.abs(sent - 41) < 4 * Math.sqrt(41), `4 per second on average: ${sent}`);
  const k = /** @type {any} */ (R.sourceKind('n-thermal'));
  assert.deepEqual(N.nucleonEmission(s, k, 3), {
    ...{
      kind: 'neutron',
      x: 700,
      y: 780,
      z: 0,
      dx: 0,
      dy: 0,
      dz: 0,
      spectrum: 'thermal',
      ke: 0,
      count: 3,
    },
  });
  const p = /** @type {any} */ (R.sourceKind('p-20'));
  assert.deepEqual(N.nucleonEmission({ ...s, kind: 'p-20', dir: [1, 0, 0] }, p, 1), {
    ...{
      kind: 'proton',
      x: 700,
      y: 780,
      z: 0,
      dx: 1,
      dy: 0,
      dz: 0,
      spectrum: 'mono',
      ke: 20000,
      count: 1,
    },
  });
});
