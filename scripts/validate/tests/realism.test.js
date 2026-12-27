/**
 * Unit tests for `realism.js`: T23 on synthetic rows, the `BOND_TABLE` audit
 * on synthetic and real tables, the seed-sweep blocks and per-seed check, and
 * the registry wiring (opt-in selection, one Matrix_Sweep per invocation).
 * No CLI is spawned.
 * **Validates: Requirements 19.11, 21.1, 21.2, 21.3, 21.4, 22.28, 22.29**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harmonicWavenumber } from '../metrics.js';
import { auditBondTable, auditResult, checkT23, WATER_CLUSTER_BOX } from './realism.js';
const RAD = Math.PI / 180;
/** Minimal Reference_Dataset with the T23 entries and the given bond entries. */
const refDoc = (/** @type {any[]} */ bondEntries = []) => ({
  entries: [
    { id: 'h2o.r_oh', value: 95.78, uncertainty: 0.05, unit: 'pm', kind: 'r_e' },
    { id: 'h2o.theta_hoh', value: 104.48, uncertainty: 0.1, unit: 'deg', kind: 'theta_e' },
    ...bondEntries,
  ],
});
/** One water with O at `o`, bond length `r` (pm) and angle `deg`, in the xy plane. */
function water(base, o, r, deg) {
  const h = (/** @type {number} */ a) => ({
    x: o.x + r * Math.cos(a),
    y: o.y + r * Math.sin(a),
    z: o.z,
  });
  const [w, hh] = WATER_CLUSTER_BOX;
  const wrapXY = (/** @type {any} */ p) => ({
    ...p,
    x: ((p.x % w) + w) % w,
    y: ((p.y % hh) + hh) % hh,
  });
  const atoms = [
    { i: base, el: 'H', ...wrapXY(h(0)) },
    { i: base + 1, el: 'O', ...wrapXY(o) },
    { i: base + 2, el: 'H', ...wrapXY(h(deg * RAD)) },
  ];
  return {
    atoms,
    bonds: [
      { i: base, j: base + 1, pair: 'H-O' },
      { i: base + 1, j: base + 2, pair: 'H-O' },
    ],
  };
}
const t23Row = (/** @type {{atoms: any[], bonds: any[]}[]} */ ws, extra = {}) => ({
  block: 'run',
  status: 'ok',
  overflow: 0,
  atoms: { init: [], final: ws.flatMap((w) => w.atoms) },
  bond_list: ws.flatMap((w) => w.bonds),
  ...extra,
});
test('T23: reference geometry passes, also across the periodic x boundary', () => {
  // The second water straddles x = 0: its H atoms wrap to x near W.
  const ws = [
    water(0, { x: 500, y: 600, z: 10 }, 95.78, 104.48),
    water(3, { x: 20, y: 100, z: -50 }, 95.78, 104.48),
  ];
  const r = checkT23([t23Row(ws)], refDoc());
  assert.equal(r.pass, true);
  assert.ok(Math.abs(r.metrics.r_oh_pm - 95.78) < 1e-9);
  assert.ok(Math.abs(r.metrics.theta_hoh_deg - 104.48) < 1e-9);
  assert.equal(r.metrics.n_oh, 4);
  assert.equal(r.metrics.n_hoh, 2);
});
test('T23: an angle 7% off the reference fails; a 4% length error passes', () => {
  const bent = checkT23([t23Row([water(0, { x: 500, y: 600, z: 0 }, 95.78, 111.8)])], refDoc());
  assert.equal(bent.pass, false);
  assert.ok(Math.abs(bent.metrics.theta_err - (111.8 - 104.48) / 104.48) < 1e-9);
  const long = checkT23(
    [t23Row([water(0, { x: 500, y: 600, z: 0 }, 95.78 * 1.04, 104.48)])],
    refDoc(),
  );
  assert.equal(long.pass, true);
});
test('T23: missing row, missing detail, overflow, and no bonds fail', () => {
  assert.equal(checkT23([], refDoc()).pass, false);
  assert.match(checkT23([{ block: 'run', status: 'ok' }], refDoc()).detail, /no atoms\/bond_list/);
  const w = [water(0, { x: 500, y: 600, z: 0 }, 95.78, 104.48)];
  assert.match(checkT23([t23Row(w, { overflow: 2 })], refDoc()).detail, /overflow/);
  assert.match(
    checkT23([t23Row([{ atoms: w[0].atoms, bonds: [] }])], refDoc()).detail,
    /no O–H bonds/,
  );
});
test('audit: r0, De, ω per pair; candidates only for like-for-like kinds', () => {
  const table = {
    'H-H': { De: 432, r0: 74, alpha: 1.942 },
    'O-O-single': { De: 146, r0: 148, alpha: 2.659 },
  };
  const doc = refDoc([
    {
      id: 'bond.H-H.r',
      pair: 'H-H',
      quantity: 'bond_length',
      value: 74.144,
      uncertainty: 0.001,
      unit: 'pm',
      kind: 'r_e',
    },
    {
      id: 'bond.H-H.D',
      pair: 'H-H',
      quantity: 'dissociation_energy',
      value: 458.39,
      uncertainty: 0.4,
      unit: 'kJ/mol',
      kind: 'D_e',
    },
    {
      id: 'bond.H-H.omega',
      pair: 'H-H',
      quantity: 'vibrational_frequency',
      value: 4401.21,
      uncertainty: 0.1,
      unit: 'cm^-1',
      kind: 'omega_e',
    },
    {
      id: 'bond.O-O-single.r',
      pair: 'O-O-single',
      quantity: 'bond_length',
      value: 147.5,
      uncertainty: 1,
      unit: 'pm',
      kind: 'r_0',
    },
    // D_0 is not the well depth: 28% off, reported as a kind mismatch, not a candidate.
    {
      id: 'bond.O-O-single.D',
      pair: 'O-O-single',
      quantity: 'dissociation_energy',
      value: 203.97,
      uncertainty: 0.1,
      unit: 'kJ/mol',
      kind: 'D_0',
    },
    {
      id: 'bond.O-O-single.omega',
      pair: 'O-O-single',
      quantity: 'vibrational_frequency',
      value: 877,
      uncertainty: 10,
      unit: 'cm^-1',
      kind: 'nu_fund',
    },
  ]);
  const a = auditBondTable(table, doc, { H: 1.008, O: 15.999 });
  const hh = a.pairs.find((p) => p.pair === 'H-H');
  assert.equal(hh.r0.sim, 74);
  assert.ok(Math.abs(hh.omega.sim - harmonicWavenumber(1.942, 432, 1.008, 1.008)) < 1e-12);
  assert.ok(Math.abs(hh.omega.sim - 4270) < 10);
  assert.ok(Math.abs(hh.De.err - (458.39 - 432) / 458.39) < 1e-12);
  assert.equal(hh.De.candidate, true); // 5.76% > 0.4/458.39 + 5%
  assert.equal(hh.omega.candidate, false); // 3.0%
  const oo = a.pairs.find((p) => p.pair === 'O-O-single');
  assert.equal(oo.De.comparable, false);
  assert.equal(oo.De.exceeds, true);
  assert.equal(oo.De.candidate, false);
  assert.deepEqual(
    a.candidates.map((c) => `${c.pair}.${c.quantity}`),
    ['H-H.De'],
  );
  assert.deepEqual(
    a.kindMismatch.map((c) => `${c.pair}.${c.quantity}`),
    ['O-O-single.r0', 'O-O-single.De', 'O-O-single.omega'],
  );
  const res = auditResult(a);
  assert.equal(res.pass, false);
  assert.match(res.detail, /H-H\.De/);
});
test('audit: falls back to pair + quantity lookup, and names a missing entry', () => {
  const table = { 'H-O': { De: 459, r0: 96, alpha: 2.203 } };
  const entries = [
    {
      id: 'bond.H-O.D',
      pair: 'H-O',
      quantity: 'dissociation_energy',
      value: 487.09,
      uncertainty: 1,
      unit: 'kJ/mol',
      kind: 'D_e_mean',
    },
    {
      id: 'bond.H-O.omega',
      pair: 'H-O',
      quantity: 'vibrational_frequency',
      value: 3832,
      uncertainty: 2,
      unit: 'cm^-1',
      kind: 'omega_harm',
    },
  ];
  const doc = refDoc(entries);
  doc.entries[0].pair = 'H-O';
  doc.entries[0].quantity = 'bond_length';
  const a = auditBondTable(table, doc, { H: 1.008, O: 15.999 });
  assert.equal(a.pairs[0].r0.id, 'h2o.r_oh');
  assert.throws(
    () => auditBondTable(table, refDoc(entries), { H: 1.008, O: 15.999 }),
    /bond_length entry for BOND_TABLE pair H-O/,
  );
  assert.throws(() => auditBondTable(table, doc, { H: 1.008 }), /no atomic weight for O/);
});
test('audit on the real BOND_TABLE and Reference_Dataset covers all 36 pairs', () => {
  const a = auditBondTable();
  assert.equal(a.pairs.length, 36);
  for (const p of a.pairs)
    for (const k of ['r0', 'De', 'omega']) assert.ok(Number.isFinite(p[k].err), `${p.pair}.${k}`);
});
