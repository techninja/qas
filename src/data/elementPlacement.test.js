/**
 * What a Z_Placement sends for each element, on the vendored Wasm_Build
 * (subatomic-expansion task 13.7; design Components 23 and 25, OD21): with
 * `placementNeutrons(z)` every one of the 118 elements lands on its
 * Placement_Default nuclide; the kernel's own Natural_Mode (N omitted) gives
 * the same nuclide for all 84 `abundant` defaults and for 24 of the 34
 * `measured` ones, and differs for exactly the 10 the design lists, ²⁹⁵Og
 * against ²⁹⁴Og among them. The tooltip reason reads from the record.
 * **Validates: Requirements 43.1, 43.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { PLACE } from './elementsAll.js';
import {
  NATURAL_N,
  isPlacementDefault,
  placementNeutrons,
  placementWhy,
} from './elementPlacement.js';
import { COMP_F, COMP_FLAG, COMP_STRIDE } from '../sim/simProtocolLayout.js';
import { SYMBOLS } from '../sim/nuclideFormat.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
kernel.initSync({ module: readFileSync(WASM) });

/** Place Z 1–118 with `neutrons(z)` in a fresh atom_builder; the composition rows of the 118. */
function placeAll(/** @type {(z: number) => number} */ neutrons) {
  assert.ok(kernel.wasm_load_scene('atom_builder'));
  const before = kernel.get_composition().length / COMP_STRIDE;
  for (let z = 1; z <= 118; z++) {
    const [x, y] = [100 + (z % 12) * 150, 100 + Math.floor(z / 12) * 100];
    const slot = kernel.wasm_add_atom_z(x, y, 0, 0, 0, 0, z, neutrons(z), 0, 298);
    assert.ok(slot >= 0, `Z ${z}: placed (${slot})`);
  }
  const comp = kernel.get_composition();
  return Array.from({ length: 118 }, (_, i) => {
    const o = (before + i) * COMP_STRIDE;
    return { z: comp[o + COMP_F.Z], n: comp[o + COMP_F.N], flags: comp[o + COMP_F.FLAGS] };
  });
}

test('placementNeutrons lands every element on its Placement_Default', () => {
  const rows = placeAll((z) => /** @type {number} */ (placementNeutrons(z)));
  rows.forEach((r, i) => {
    const p = PLACE[i];
    assert.deepEqual([r.z, r.n], [i + 1, p.n], `Z ${i + 1}`);
    const natural = (r.flags & COMP_FLAG.NATURAL) !== 0;
    assert.equal(
      natural,
      p.reason === 'abundant',
      `Z ${i + 1}: Natural_Mode only for an abundant default`,
    );
    assert.ok(isPlacementDefault(r.z, r.n));
  });
  assert.equal(placementNeutrons(0), null);
  assert.equal(placementNeutrons(118), 176);
  assert.equal(placementNeutrons(1), NATURAL_N);
});

test('the kernel’s Natural_Mode differs from the record for 10 measured defaults only', () => {
  const rows = placeAll(() => NATURAL_N);
  const differ = rows
    .map((r, i) => ({ ...r, p: PLACE[i] }))
    .filter((r) => r.n !== r.p.n)
    .map((r) => `${r.z + r.n}${SYMBOLS[r.z]}≠${r.p.a}${SYMBOLS[r.z]}`);
  assert.deepEqual(differ, [
    ...['261No≠259No', '266Rf≠267Rf', '269Hs≠270Hs', '279Mt≠277Mt', '282Ds≠281Ds'],
    ...['282Rg≠281Rg', '285Cn≠281Cn', '289Nh≠286Nh', '292Mc≠290Mc', '295Og≠294Og'],
  ]);
  assert.ok(PLACE.filter((p) => p.reason === 'abundant').length === 84);
});

test('the reason the tooltip gives', () => {
  assert.equal(
    placementWhy(118),
    'the longest-lived oganesson isotope with a measured half-life and decay energy',
  );
  assert.equal(placementWhy(1), 'the most abundant hydrogen isotope in nature');
  assert.equal(placementWhy(43), 'the longest-lived technetium isotope with a measured half-life and decay energy'); // prettier-ignore
  assert.equal(placementWhy(0), '');
});
