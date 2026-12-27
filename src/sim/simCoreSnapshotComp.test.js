/**
 * Snapshot v2 composition block (subatomic-expansion task 1.11, Req 2.7,
 * 5.1, 5.2) on the real vendored wasm: the worker core writes one
 * `[z, n, ne, net, flags]` record per atom record, in the same order, from
 * `get_composition`; the decoder returns it as `comp`, through a plain
 * buffer and through the SharedArrayBuffer triple buffer. Scenes: a deuterium
 * (isotope_ch4), the Na⁺ and Cl⁻ of mol_nacl, a Composition op that turns the
 * D into ³He⁺, two that turn Na⁺ into an Unsupported_Element (Al) whose
 * Product_Counts name and species-census element follow its Z (task 11.7),
 * and atom edits that reorder the kernel slots.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { speciesCensus } from '#utils/audioSpecies.js';
import { createSimCore } from './simCore.js';
import { createTripleBuffer, tripleReader, tripleWriter } from './simProtocol.js';
import { decodeSnapshot, ATOM_STRIDE, COMP_STRIDE, COMP_F, COMP_FLAG, VERSION } from './simProtocol.js'; // prettier-ignore

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const BASE = 300;
const NAT = COMP_FLAG.NATURAL;

/** The core's next snapshot, decoded from a plain buffer. */
function snap(core) {
  const { len, fill } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  return decodeSnapshot(buf);
}
/** Atom id → its composition record, read through the decoded snapshot. */
function byId(s) {
  assert.equal(s.version, VERSION);
  assert.equal(s.comp.length, s.nAtoms * COMP_STRIDE);
  const m = new Map();
  for (let k = 0; k < s.nAtoms; k++)
    m.set(s.atoms[k * ATOM_STRIDE], [...s.comp.subarray(k * COMP_STRIDE, (k + 1) * COMP_STRIDE)]);
  return m;
}
/** A core with scene `id` loaded at id base BASE. */
function loaded(id) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id, idBase: BASE });
  return core;
}

test('a deuterium and two ions round-trip through the Snapshot', () => {
  const ch4 = byId(snap(loaded('isotope_ch4')));
  assert.deepEqual(
    [...ch4.values()],
    [[6, 6, 6, 0, NAT], [1, 0, 1, 0, NAT], [1, 0, 1, 0, NAT], [1, 1, 1, 0, NAT], [1, 1, 1, 0, NAT], [18, 22, 18, 0, NAT]], // prettier-ignore
    'C, H, H, D, D, Ar in atom-record order',
  );
  const core = loaded('mol_nacl');
  core.submit({ type: 'step', n: 5 });
  const s = snap(core);
  assert.deepEqual(
    [...byId(s).values()],
    [
      [11, 12, 10, 1, NAT],
      [17, 18, 18, -1, NAT],
    ],
  );
  assert.deepEqual([...s.comp], [...kernel.get_composition()], 'the block is the kernel read');
  assert.deepEqual([s.atoms[3], s.atoms[ATOM_STRIDE + 3]], [1, -1], 'the partial charge stays');
  assert.deepEqual([s.nParticles, s.particles.length], [0, 0], 'no Radiation_Particle yet');
});

test('a Composition op shows in the next Snapshot: D + p → ³He⁺', () => {
  const core = loaded('isotope_ch4');
  kernel.wasm_set_subatomic(true);
  const d = BASE + 3;
  assert.equal(byId(snap(core)).get(d)[COMP_F.FLAGS], NAT);
  core.submit({ type: 'tickle', id: d, op: '+p' }, (r) => assert.equal(r, 'ok'));
  core.submit({ type: 'step', n: 1 });
  assert.deepEqual(byId(snap(core)).get(d), [2, 1, 1, 1, 0], 'explicit N, stable ³He');
  core.submit({ type: 'tickle', id: d, op: '+n' }, (r) => assert.equal(r, 'ok'));
  core.submit({ type: 'tickle', id: d, op: '-p' }, (r) => assert.equal(r, 'ok'));
  core.submit({ type: 'step', n: 1 });
  const t = byId(snap(core)).get(d);
  assert.deepEqual(t, [1, 2, 1, 0, COMP_FLAG.RADIOACTIVE], '³He + n − p: tritium');
});

test('an Unsupported_Element is named and voiced by its Z: Na⁺ + p + p → ²⁵Al (task 11.7)', () => {
  const core = loaded('mol_nacl');
  assert.deepEqual(core.products(), { ClNa: 1 });
  assert.deepEqual(
    speciesCensus(snap(core)).map((c) => c.el),
    [5, 9],
    'element indices',
  );
  kernel.wasm_set_subatomic(true);
  for (const op of ['+p', '+p']) core.submit({ type: 'tickle', id: BASE, op }, (r) => assert.equal(r, 'ok')); // prettier-ignore
  core.submit({ type: 'step', n: 1 });
  const s = snap(core);
  assert.deepEqual(byId(s).get(BASE).slice(0, 2), [13, 12]);
  assert.equal(byId(s).get(BASE)[COMP_F.FLAGS] & COMP_FLAG.UNSUPPORTED, COMP_FLAG.UNSUPPORTED);
  const names = Object.keys(core.products()).join(' ');
  assert.match(names, /Al/, 'Product_Counts name it Al');
  assert.doesNotMatch(names, /Ne/, 'not by its Ne host row');
  assert.ok(
    speciesCensus(s).some((c) => c.el === 'Al'),
    'the Element_Note gets Al',
  );
  kernel.wasm_set_subatomic(false);
});

test('atom edits keep each record with its atom; the triple buffer carries the block', () => {
  const core = loaded('isotope_ch4');
  core.submit({ type: 'removeAtom', id: BASE + 1 });
  core.submit({ type: 'addAtom', id: 9, x: 400, y: 400, z: 0, mass: 22.99, el: 5, charge: 1 });
  core.submit({ type: 'step', n: 2 });
  const want = new Map([
    [BASE, [6, 6, 6, 0, NAT]],
    [BASE + 3, [1, 1, 1, 0, NAT]],
    [9, [11, 12, 10, 1, NAT]],
  ]);
  const plain = byId(snap(core));
  for (const [id, row] of want) assert.deepEqual(plain.get(id), row, `atom ${id}`);
  assert.equal(plain.size, 6);
  const sab = createTripleBuffer(4096, true);
  const [w, r] = [tripleWriter(sab), tripleReader(sab)];
  for (let k = 0; k < 3; k++) {
    const { len, fill } = core.snapshot();
    assert.ok(w.write(len, fill) > 0);
  }
  assert.deepEqual(byId(decodeSnapshot(r.read())), plain, 'the published slot decodes the same');
});
