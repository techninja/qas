/**
 * The Cloud_Modes (canvas-first-ui task 23.5; design §24 "Combined view and
 * the default"): three modes with Combined the default, the Toolbar cycle
 * Combined → Orbitals → Density → Combined (design Property 21), and the
 * mixture set each pass draws.
 * **Validates: Requirements 31.20, 31.21, 31.25**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  CLOUD_CYCLE,
  CLOUD_MODES,
  DEFAULT_CLOUD_MODE,
  cloudModeOf,
  drawsDensity,
  drawsLobes,
  mixtureModeOf,
  nextCloudMode,
} from '#sim/splat/splatCloudMode.js';

test('three Cloud_Modes, Combined the default; anything else is the default', () => {
  assert.deepEqual([...CLOUD_MODES], ['density', 'orbitals', 'combined']);
  assert.equal(DEFAULT_CLOUD_MODE, 'combined');
  for (const m of CLOUD_MODES) assert.equal(cloudModeOf(m), m);
  for (const v of [undefined, null, '', 'Combined', 'blobs', 3, ['orbitals'], { m: 'density' }])
    assert.equal(cloudModeOf(v), 'combined', JSON.stringify(v));
});

test('Property 21: the Toolbar cycle steps combined → orbitals → density and three steps return', () => {
  assert.deepEqual(
    CLOUD_CYCLE.map((m) => nextCloudMode(m)),
    ['orbitals', 'density', 'combined'],
  );
  assert.deepEqual([...CLOUD_CYCLE].sort(), [...CLOUD_MODES].sort(), 'every mode once');
  fc.assert(
    fc.property(fc.constantFrom(...CLOUD_MODES), fc.nat(30), (m, k) => {
      let x = m;
      for (let i = 0; i < k; i++) {
        x = nextCloudMode(x);
        if (!CLOUD_MODES.includes(x)) return false;
      }
      const three = nextCloudMode(nextCloudMode(nextCloudMode(m)));
      return three === m && x === CLOUD_CYCLE[(CLOUD_CYCLE.indexOf(m) + k) % 3];
    }),
  );
  fc.assert(
    fc.property(fc.anything(), (v) =>
      CLOUD_MODES.includes(v) ? true : nextCloudMode(v) === 'orbitals',
    ),
    { numRuns: 200 },
  );
});

test('Combined draws both passes: the lobes with the Orbitals mixtures, the backdrop with the Density ones', () => {
  assert.deepEqual(
    CLOUD_MODES.map((m) => [drawsLobes(m), drawsDensity(m)]),
    [
      [false, true],
      [true, false],
      [true, true],
    ],
  );
  assert.deepEqual(CLOUD_MODES.map(mixtureModeOf), ['density', 'orbitals', 'orbitals']);
  assert.equal(mixtureModeOf(undefined), 'orbitals', 'the mixtures’ default is unchanged');
});
