/**
 * Inspector charges and dipoles (task 5.26): the JS dipole of
 * `moleculeCharge.js` matches the CLI `--molecules` dipole lines, the
 * snapshot carries partial and formal charges, the worker lists every
 * Phase B preset from `wasm_list_configs`, and the display text formats.
 * **Validates: Requirements 9.2, 9.3, 9.4, 9.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { decodeSnapshot, ATOM_STRIDE, ATOM_F, BOND_STRIDE } from './simProtocol.js';
import { moleculeCharges, moleculeChargeOf, E_PM_PER_DEBYE } from './moleculeCharge.js';
import { formatPartial, formatFormal, formatNet, formatDipole } from './chargeFormat.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });

/** Water with q_H = 0.33 e at 96 pm and θ = 104.5° (the `mol_h2o` geometry). */
function water(x0 = 1000, y0 = 1000) {
  const h = (52.25 * Math.PI) / 180;
  return [
    { id: 0, x: x0, y: y0, z: 0, qPartial: -0.66 },
    { id: 1, x: x0 + 96 * Math.sin(h), y: y0 + 96 * Math.cos(h), z: 0, qPartial: 0.33 },
    { id: 2, x: x0 - 96 * Math.sin(h), y: y0 + 96 * Math.cos(h), z: 0, qPartial: 0.33 },
  ];
}
const WATER_BONDS = [
  { a: 0, b: 1 },
  { a: 0, b: 2 },
];
const WANT_D = (2 * 0.33 * 96 * Math.cos((52.25 * Math.PI) / 180)) / E_PM_PER_DEBYE;

test('point-charge water gives 2·q·r·cos(θ/2) and survives periodic wrapping', () => {
  const box = [4000, 4000, 4000];
  const m = moleculeChargeOf(0, water(), WATER_BONDS, box);
  assert.deepEqual(m.ids, [0, 1, 2]);
  assert.ok(Math.abs(m.q) < 1e-12);
  assert.ok(Math.abs(m.dipoleD - WANT_D) < 1e-9, `${m.dipoleD} vs ${WANT_D}`);
  // O at 3990 pm: one H wraps to x ≈ 66 pm. |μ| is unchanged.
  const wrapped = water(3990).map((a) => ({ ...a, x: a.x % 4000 }));
  assert.ok(wrapped.some((a) => a.x < 100));
  const w = moleculeChargeOf(2, wrapped, WATER_BONDS, box);
  assert.ok(Math.abs(w.dipoleD - m.dipoleD) < 1e-9);
  // A lone ion is its own molecule with |μ| = 0; unknown ids give null.
  const ion = [{ id: 9, x: 5, y: 5, z: 0, qPartial: 1 }];
  assert.deepEqual(moleculeCharges(ion, [], box), [{ ids: [9], q: 1, dipoleD: 0 }]);
  assert.equal(moleculeChargeOf(4, ion, [], box), null);
});

/** Snapshot of the core decoded into Inspector atoms and bonds. */
function snapAtoms(core) {
  const { len, fill } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  const s = decodeSnapshot(buf);
  const atoms = [];
  for (let k = 0; k < s.nAtoms; k++) {
    const o = k * ATOM_STRIDE;
    const [x, y, z] = s.atoms.subarray(o + ATOM_F.X, o + ATOM_F.X + 3);
    atoms.push({ id: s.atoms[o], x, y, z, qPartial: s.atoms[o + ATOM_F.Q] });
    atoms[k].formal = s.atoms[o + ATOM_F.FORMAL];
  }
  const bonds = [];
  for (let b = 0; b < s.nBonds; b++) {
    bonds.push({ a: s.bonds[b * BOND_STRIDE], b: s.bonds[b * BOND_STRIDE + 1] });
  }
  return { atoms, bonds, box: s.box };
}

test(
  'JS dipole from the worker snapshot matches qas_sim --molecules (mol_h2o, sqe-dsf)',
  { skip: !existsSync(BIN) && 'qas_sim not built' },
  () => {
    const FRAMES = 50;
    const cli = spawnSync(
      BIN,
      ['mol_h2o', String(FRAMES), '--config', 'sqe-dsf', '--molecules', '--no-timing'],
      { encoding: 'utf8' },
    );
    // The `── Summary` block (with the dipole lines) goes to stderr.
    const lines = [
      ...(cli.stdout + cli.stderr).matchAll(/dipole\s+\S+ atoms=([\d,]+) q=(\S+) dipole_D=(\S+)/g),
    ];
    assert.ok(lines.length > 0, `no dipole lines in:\n${cli.stdout}${cli.stderr}`);
    const core = createSimCore(kernel, () => out.memory);
    core.submit({ type: 'config', name: 'sqe-dsf' });
    core.submit({ type: 'loadScene', id: 'mol_h2o', idBase: 0 });
    core.submit({ type: 'step', n: FRAMES });
    const { atoms, bonds, box } = snapAtoms(core);
    // The Charge_Model moved the charges off the scene's fixed ±0.33/−0.66.
    assert.ok(atoms.some((a) => Math.abs(Math.abs(a.qPartial) - 0.33) > 1e-3));
    assert.ok(
      atoms.every((a) => a.formal === 0),
      'water: every Formal_Charge is 0',
    );
    const js = moleculeCharges(atoms, bonds, box);
    assert.equal(js.length, lines.length);
    js.forEach((m, k) => {
      const [, ids, q, d] = lines[k];
      assert.equal(m.ids.join(','), ids);
      assert.ok(Math.abs(m.q - Number(q)) < 1e-6, `q ${m.q} vs ${q}`);
      assert.ok(Math.abs(m.dipoleD - Number(d)) < 1e-5, `μ ${m.dipoleD} vs ${d}`);
    });
  },
);

test('Formal_Charge is NaN in the snapshot after an atom edit until a Charge_Model solve', () => {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'mol_h2o', idBase: 0 });
  assert.ok(snapAtoms(core).atoms.every((a) => a.formal === 0));
  core.submit({ type: 'addAtom', id: 50, x: 100, y: 100, z: 0, mass: 1, el: 0 });
  assert.ok(snapAtoms(core).atoms.every((a) => Number.isNaN(a.formal)));
});

/** KernelConfig_Presets added by realism-expansion (Phase B) that the selector must offer. */
const NEW_PRESETS = [
  'g15-lj', 'g17-excl', 'g18-cells', 'g19-bo-dyn', 'coul-dsf', 'dsf-long', 'coul-ewald',
  'qeq-dsf', 'qeq-ewald', 'qeq-dsf-sub1', 'sqe-dsf', 'sqe-ewald', 'sqe-dsf-sub1',
  'eeqbc-dsf', 'eeqbc-ewald',
]; // prettier-ignore

test('the worker lists every preset of wasm_list_configs, the new ones included (Req 9.2)', () => {
  const core = createSimCore(kernel, () => out.memory);
  let list;
  core.submit({ type: 'listConfigs' }, (v) => (list = v));
  assert.deepEqual(list, JSON.parse(kernel.wasm_list_configs()));
  for (const n of NEW_PRESETS) assert.ok(list.includes(n), `${n} missing`);
});

test('Inspector text: signed charges, pending formal, debye', () => {
  assert.equal(formatPartial(0.33), '+0.330 e');
  assert.equal(formatPartial(-0.6604), '−0.660 e');
  assert.equal(formatPartial(-0.0001), '0.000 e');
  assert.equal(formatPartial(NaN), '—');
  assert.equal(formatFormal(0), '0');
  assert.equal(formatFormal(1), '+1');
  assert.equal(formatFormal(-2), '−2');
  assert.equal(formatFormal(NaN), 'pending');
  assert.equal(formatFormal(undefined), '—');
  assert.equal(formatNet(1), '+1.00 e');
  assert.equal(formatDipole(1.942372), '1.94 D');
});
