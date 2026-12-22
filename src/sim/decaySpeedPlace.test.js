/**
 * The nuclide a placement puts in and its Auto_Clock (subatomic-expansion
 * task 15.1; design Component 27, OD27), against the real vendored
 * Wasm_Build through the Sim_Worker core: for every element, a Z_Placement
 * with its Placement_Default N and one in Natural_Mode (N −1) gets the
 * nuclide the kernel places, and the Auto_Clock of the kernel's own shortest
 * Decaying_Nuclide, or none where the kernel has none; an `addAtom` of each
 * page element at its default mass, and of H at 2.014 and 3.016 u, too.
 * Before the Nuclide_Page_Data is loaded the answer is unknown.
 * **Validates: Requirements 49.1, 49.2, 49.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { ELEMENTS } from '#data/elements.js';
import { placementNeutrons } from '#data/elementPlacement.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { autoClock } from '#sim/decaySpeed.js';
import { forgetFullTier, setFullTier } from '#sim/nuclideFull.js';
import { addAtomNeutrons, placedNeutrons, placementClock } from '#sim/decaySpeedPlace.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const DOC = JSON.parse(readFileSync(new URL('../data/nuclidesFull.json', import.meta.url), 'utf8'));

/** atom_builder emptied, with the layer on: `place` returns what the kernel made of one atom. */
function field() {
  const core = createSimCore(kernel, () => out.memory);
  /** @param {any} m */
  const ask = (m) => {
    /** @type {any} */
    let r;
    core.submit(m, (v) => (r = v));
    return r;
  };
  ask({ type: 'loadScene', id: 'atom_builder', idBase: 100 });
  for (const id of [...core.idToSlot.keys()]) ask({ type: 'removeAtom', id });
  let id = 9000;
  /** @param {any} cmd  `{ protons, neutrons }` (addAtomZ) or `{ el, mass }` (addAtom) */
  return function place(cmd) {
    const at = { id: ++id, x: 1000, y: 600, z: 0 };
    const code = 'protons' in cmd ? ask({ type: 'addAtomZ', ...at, ...cmd }).code : (ask({ type: 'addAtom', ...at, ...cmd }), 0); // prettier-ignore
    const k = Array.from(kernel.get_active_slots()).indexOf(core.idToSlot.get(id) ?? -1);
    const comp = kernel.get_composition();
    const sh = ask({ type: 'decayInfo' }).shortest;
    ask({ type: 'removeAtom', id });
    return { code, z: comp[k * 5], n: comp[k * 5 + 1], scale: sh ? autoClock(sh.halfLifeS) : null };
  };
}

test('before the page data loads the nuclide and its clock are unknown, but not for an abundant element', () => {
  forgetFullTier();
  assert.equal(placedNeutrons(118, -1), undefined, 'Og has no primordial isotope');
  assert.equal(placementClock(118, 176), undefined);
  assert.deepEqual([placedNeutrons(11, -1), placedNeutrons(118, 176), placedNeutrons(0, -1)], [12, 176, null]); // prettier-ignore
});

test('every element placed by Z gets the kernel’s nuclide and its Auto_Clock', () => {
  setFullTier(DOC);
  const place = field();
  const rows = [];
  for (let z = 1; z <= 118; z++) {
    for (const n of new Set([placementNeutrons(z) ?? -1, -1])) {
      const k = place({ protons: z, neutrons: n });
      assert.equal(k.code, 0, `Z ${z} N ${n}`);
      const page = placementClock(z, n);
      rows.push([z, n, placedNeutrons(z, n), page ? page.scale : null]);
      assert.deepEqual(rows.at(-1), [z, n, k.n, k.scale], `Z ${z} N ${n}`);
    }
  }
  const og = rows.filter(([z]) => z === 118);
  assert.deepEqual(og, [[118, 176, 176, 7.8e9], [118, -1, 177, 7.6e12]], '²⁹⁴Og, and ²⁹⁵Og natural'); // prettier-ignore
  assert.deepEqual(
    rows.find(([z]) => z === 92),
    [92, -1, 146, 1e30],
    '²³⁸U, clamped',
  );
  const clocked = (/** @type {(z: number) => number} */ nOf) =>
    rows.filter(([z, n, , s]) => n === nOf(z) && s !== null).length;
  const counts = [clocked((z) => placementNeutrons(z) ?? -1), clocked(() => -1)];
  assert.deepEqual(
    counts,
    [36, 38],
    'Placement_Defaults and Natural_Mode nuclides that decay here',
  );
});

test('an addAtom of a page element gets the kernel’s nuclide and its Auto_Clock', () => {
  setFullTier(DOC);
  const place = field();
  const cases = [...EL_SYMBOLS.map((sym) => [sym, ELEMENTS[sym].defaultMass]), ['H', 2.014], ['H', 3.016]]; // prettier-ignore
  for (const [sym, mass] of /** @type {[string, number][]} */ (cases)) {
    const z = ELEMENTS[sym].Z;
    const n = addAtomNeutrons(z, mass);
    const k = place({ el: EL_SYMBOLS.indexOf(sym), mass });
    assert.deepEqual([placedNeutrons(z, n), placementClock(z, n)?.scale ?? null], [k.n, k.scale], `${sym} ${mass}`); // prettier-ignore
  }
  assert.deepEqual([addAtomNeutrons(1, 3.016), placementClock(1, 2)?.scale], [2, 4.3e21], '³H');
  assert.equal(addAtomNeutrons(35, 79.904), -1, '⁸⁰Br has no Detailed_Tier row: natural ⁷⁹Br');
});
