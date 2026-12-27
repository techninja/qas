/**
 * Unit tests for T42 and T44 (`phaseB.js`) and the `--relax` parser.
 * **Validates: Requirements 24.1, 24.2, 24.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRelax } from '../parse.js';
import {
  checkDipole,
  checkT43,
  checkT44,
  parabolaVertex,
  scanT43,
  T42_MOLECULES,
  T43_A_REF,
  T43_COARSE,
  T43_U_REF,
  T44_R_OO_REF,
  t44RooApproved,
  TESTS,
} from './phaseB.js';
import { refEntry } from './baselineT3.js';
import { readUpgradeTodo } from '../thresholdApprovals.js';
const UPGRADE_TODO = readUpgradeTodo();

/** A `--relax` report in the format of `relax.rs`. */
const report = ({ scene = 'mol_h2o', model = 'sqe', converged = 1, e = -1164.7, atoms, mols }) =>
  [
    `# relax scene=${scene} config=sqe-dsf charge_model=${model} atoms=${atoms.length} max_steps=20000 f_tol=0.0001`,
    ...(model === 'none' ? [] : ['# charge_detail elements=- pairs=H-F']),
    `# steps=81 converged=${converged} fmax_kj_pm=7.7e-5 e_tot_kj=${e}`,
    'atom\ti\tel\tx_pm\ty_pm\tz_pm\tq_e',
    ...atoms.map((a, i) => `atom\t${i}\t${a[0]}\t${a[1]}\t${a[2]}\t${a[3]}\t${a[4]}`),
    'molecule\tformula\tatoms\tq_e\tdipole_D',
    ...mols.map((m) => `molecule\t${m[0]}\t${m[1]}\t0.000000\t${m[2]}`),
    '',
  ].join('\n');

test('parseRelax reads the header, charge detail, atoms and molecules', () => {
  const r = parseRelax(
    report({
      atoms: [
        ['O', 2000, 2001.6, 0, -0.684],
        ['H', 2077.5, 2058, 0, 0.342],
      ],
      mols: [['H2O', '0,1,2', 1.85063]],
    }),
  );
  assert.equal(r.header.charge_model, 'sqe');
  assert.equal(r.chargeDetail, 'elements=- pairs=H-F');
  assert.equal(r.converged, true);
  assert.equal(r.eKj, -1164.7);
  assert.deepEqual(r.atoms[0], { i: 0, el: 'O', x: 2000, y: 2001.6, z: 0, q: -0.684 });
  assert.deepEqual(r.molecules, [{ formula: 'H2O', atoms: [0, 1, 2], q: 0, dipoleD: 1.85063 }]);
});

test('T42 molecule check: band, convergence, and the fallback label', () => {
  const h2o = T42_MOLECULES[0];
  const ok = checkDipole(h2o, parseRelax(report({ atoms: [], mols: [['H2O', '0,1,2', 1.85]] })));
  assert.equal(ok.pass, true);
  assert.match(ok.text, /mol_h2o: PASS dipole_D=1\.85 ref=1\.847/);
  const far = checkDipole(h2o, parseRelax(report({ atoms: [], mols: [['H2O', '0,1,2', 0.755]] })));
  assert.equal(far.pass, false);
  const stuck = checkDipole(
    h2o,
    parseRelax(report({ converged: 0, atoms: [], mols: [['H2O', '0,1,2', 1.85]] })),
  );
  assert.equal(stuck.pass, false);
  assert.match(stuck.text, /not converged/);
  const hf = checkDipole(
    T42_MOLECULES[1],
    parseRelax(
      report({ scene: 'mol_hf', model: 'qeq-fallback', atoms: [], mols: [['HF', '0,1', 5.67]] }),
    ),
  );
  assert.equal(hf.pass, false);
  assert.equal(hf.model, 'qeq-fallback (elements=- pairs=H-F)');
  assert.equal(checkDipole(h2o, parseRelax(report({ atoms: [], mols: [] }))).pass, false);
});

test('T44: D_e = 2 E(monomer) − E(dimer) gates; R_OO gates only with the approval row', () => {
  const mono = parseRelax(report({ e: -1000, atoms: [], mols: [] }));
  const atoms = [
    ['O', 1000, 2000, 0, -0.7],
    ['O', 1291, 2000, 0, -0.7],
  ];
  const good = checkT44(
    parseRelax(report({ scene: 'water_dimer', e: -2020.9, atoms, mols: [] })),
    mono,
  );
  assert.equal(good.pass, true);
  assert.equal(good.metrics.D_e_kj, 20.9);
  assert.equal(good.metrics.R_OO_pm, 291);
  assert.equal(refEntry(T44_R_OO_REF).value, 291.2);
  assert.match(good.expected[T44_R_OO_REF], /^291\.2 ± /);
  assert.match(good.detail, /R_OO=291 pm ref=291\.2 band=.* → PASS \(approved Threshold_Update\)/);
  // Bound at the reference D_e but 20 pm short of the band (± 0.5 + 5 %).
  const short = [
    ['O', 1000, 2000, 0, -0.7],
    ['O', 1271, 2000, 0, -0.7],
  ];
  const dimerShort = parseRelax(
    report({ scene: 'water_dimer', e: -2020.9, atoms: short, mols: [] }),
  );
  // With the approval row (the repo's UPGRADE_TODO.md): R_OO gates, T44 fails.
  const gated = checkT44(dimerShort, mono);
  assert.equal(gated.pass, false);
  assert.equal(gated.metrics.D_e_kj, 20.9);
  assert.equal(gated.metrics.R_OO_pm, 271);
  assert.match(gated.detail, /D_e=20\.9 kJ\/mol .* → PASS/);
  assert.match(gated.detail, /R_OO=271 pm ref=291\.2 band=.* → FAIL \(approved Threshold_Update\)/);
  assert.ok(gated.expected[T44_R_OO_REF] && gated.expected['water_dimer.D_e']);
  // Without the row the old definition applies: reported out of band, T44 passes.
  const deE = refEntry('water_dimer.D_e');
  const rE = refEntry(T44_R_OO_REF);
  const noRow = UPGRADE_TODO.replace(/^\| T44 \| definition \|.*$/m, '');
  assert.equal(t44RooApproved(UPGRADE_TODO, 291.2), true);
  assert.equal(t44RooApproved(noRow, 291.2), false);
  const old = checkT44(dimerShort, mono, deE, rE, noRow);
  assert.equal(old.pass, true);
  assert.match(old.detail, /R_OO=271 pm .* → out of band; reported, not gating/);
  assert.equal(checkT44(dimerShort, mono, deE, rE, '').pass, true);
  const unbound = checkT44(
    parseRelax(report({ scene: 'water_dimer', e: -2000.1, atoms, mols: [] })),
    mono,
  );
  assert.equal(unbound.pass, false);
  const stuck = checkT44(
    parseRelax(report({ scene: 'water_dimer', converged: 0, e: -2020.9, atoms, mols: [] })),
    mono,
  );
  assert.equal(stuck.pass, false);
  assert.match(stuck.detail, /not converged/);
});

test('T42–T48 are Phase B targets with Reference_Dataset entries', () => {
  assert.deepEqual(
    TESTS.map((t) => [t.id, t.kind]),
    ['T42', 'T43', 'T44', 'T45', 'T46', 'T47', 'T48'].map((id) => [id, 'target']),
  );
  for (const m of T42_MOLECULES) assert.equal(refEntry(m.ref).unit, 'D');
  assert.equal(refEntry('water_dimer.D_e').unit, 'kJ/mol');
  assert.equal(refEntry(T43_U_REF).value, 785.13);
  assert.equal(refEntry(T43_A_REF).value, 564.02);
});

/**
 * Fake `run` for the T43 scan: E(a)/N = eMin + k·(a − a*)² per formula
 * unit, `e_ion_ref` per formula unit `ref`; `fail(s)` marks a charge failure.
 */
const fakeScan = ({
  aStar = 560,
  eMin = -780,
  k = 0.05,
  ref = 0,
  fail = (/** @type {number} */ _s) => false,
}) => {
  /** @type {number[]} */ const calls = [];
  const run = async (/** @type {string[]} */ argv) => {
    const s = Number(argv[argv.indexOf('--box-scale') + 1]);
    calls.push(s);
    const w = 2256.08 * s;
    const a = w / 4;
    const e = 256 * (eMin + k * (a - aStar) ** 2);
    const f = fail(s);
    return {
      stdout: [
        `# relax scene=nacl_crystal config=coul-ewald charge_model=none atoms=512 max_steps=2000 f_tol=0.0001`,
        `# box box_scale=${s} width_pm=${w} height_pm=${w} depth_pm=${w}`,
        `# steps=3 converged=${f ? 0 : 1} fmax_kj_pm=1e-5 e_tot_kj=${e}`,
        `# reference e_ion_ref_kj=${256 * ref} charge_failed=${f ? 1 : 0}`,
        'atom\ti\tel\tx_pm\ty_pm\tz_pm\tq_e',
        'atom\t0\tNa\t1\t1\t1\t0.9',
        'atom\t1\tCl\t2\t2\t2\t-0.9',
        '',
      ].join('\n'),
      stderr: '',
    };
  };
  return { run, calls };
};

test('T43 parabola vertex of exact quadratic data', () => {
  const v = parabolaVertex([540, 550, 560, 570].map((a) => ({ a, e: 3 + 0.5 * (a - 553.3) ** 2 })));
  assert.ok(v && Math.abs(v.a - 553.3) < 1e-6 && Math.abs(v.e - 3) < 1e-6);
  assert.equal(parabolaVertex([1, 2, 3].map((a) => ({ a, e: -(a * a) }))), null);
});

test('T43 scan finds the E(a) minimum and compares U and a with their bands', async () => {
  const { run, calls } = fakeScan({ ref: 5 });
  const r = checkT43(await scanT43({ config: 'coul-ewald' }, run));
  assert.equal(r.pass, true, r.detail);
  assert.equal(calls.length, T43_COARSE.length + 5);
  assert.ok(Math.abs(r.metrics.lattice_constant_pm - 560) < 1e-3);
  assert.ok(Math.abs(r.metrics.lattice_energy_kj - 785) < 1e-3);
  assert.equal(r.metrics.q_na_e, 0.9);
  // Far from the reference: a 450 pm minimum is outside the coarse grid, so it is not bracketed.
  const off = checkT43(await scanT43({}, fakeScan({ aStar: 450 }).run));
  assert.equal(off.pass, false);
  assert.match(off.detail, /not bracketed/);
  // Bound too weakly: U = 300 kJ/mol fails the lattice-energy band only.
  const weak = checkT43(await scanT43({}, fakeScan({ eMin: -300 }).run));
  assert.equal(weak.pass, false);
  assert.match(weak.detail, /U_lattice=300 .*FAIL\n {2}a=560 .*PASS/);
});

test('T43 fails and stops at a failed Charge_Model solve', async () => {
  const { run, calls } = fakeScan({ fail: (s) => s === 1 });
  const r = checkT43(await scanT43({}, run));
  assert.equal(r.pass, false);
  assert.equal(calls.length, T43_COARSE.length);
  assert.match(r.detail, /Charge_Model solve failed at box_scale 1/);
  assert.equal(r.metrics.lattice_energy_kj, null);
});
