/**
 * Experiment test definitions T6, T12–T14, T17–T21 (split from experiments.js).
 * @module scripts/validate/tests/experimentsList
 */
import { meanNearest, meanPairDist } from '../metrics.js';
import { BOXES, SPARK_D, bondsWith, initFinal, maxHPerF, n } from './experimentsHelpers.js';

/** @typedef {Record<string, any>} Row */
/** @typedef {{ pass: boolean, metrics: Record<string, unknown>, expected: Record<string, unknown>, detail?: string }} Result */
/** @type {{ id: string, name: string, kind: 'gate' | 'target', axes: Record<string, unknown>,
 *           detail?: string[], check: (row: Row) => Result }[]} */
export const EXPERIMENTS = [
  {
    id: 'T6',
    name: 'ar-inertness',
    kind: 'gate',
    axes: { scene: 'argon_water', frames: 300, bath: 298 },
    check(row) {
      const ar = bondsWith(row.bonds, 'Ar');
      return { pass: ar === 0, metrics: { ar_bonds: ar }, expected: { ar_bonds: '== 0' } };
    },
  },
  {
    id: 'T12',
    name: 'peroxide-oo-break',
    kind: 'target',
    axes: { scene: 'peroxide_decomp', frames: 1500, bath: 450 },
    check(row) {
      const oo = n(row.broken, 'O-O');
      return { pass: oo >= 1, metrics: { oo_broken: oo }, expected: { oo_broken: '>= 1' } };
    },
  },
  {
    id: 'T13',
    name: 'nacl-dissolve',
    kind: 'target',
    axes: { scene: 'nacl_water', frames: 500, bath: 298 },
    detail: ['atoms'],
    check(row) {
      const expected = { d_final_pm: '> d0_pm' };
      const r = initFinal(
        row,
        (a) => meanPairDist(a, 'Na', 'Cl', BOXES.nacl_water),
        'Na/Cl',
        expected,
      );
      if ('pass' in r) return r;
      return { pass: r.m1 > r.m0, metrics: { d0_pm: r.m0, d_final_pm: r.m1 }, expected };
    },
  },
  {
    id: 'T14',
    name: 'argon-condense-77K',
    kind: 'target',
    axes: { scene: 'argon_cluster', frames: 1500, bath: 77 },
    detail: ['atoms'],
    check(row) {
      const expected = { nn_final_pm: '< nn0_pm' };
      const r = initFinal(
        row,
        (a) => meanNearest(a, 'Ar', BOXES.argon_cluster),
        'Ar pairs',
        expected,
      );
      if ('pass' in r) return r;
      return { pass: r.m1 < r.m0, metrics: { nn0_pm: r.m0, nn_final_pm: r.m1 }, expected };
    },
  },
  {
    id: 'T17',
    name: 'methane-burn',
    kind: 'target',
    axes: { scene: 'methane_burn', frames: 3000 + SPARK_D, spark: SPARK_D },
    check(row) {
      const co = n(row.formed, 'C-O'),
        oh = n(row.formed, 'H-O');
      return {
        pass: co >= 1,
        metrics: { co_formed: co, oh_formed: oh },
        expected: { co_formed: '>= 1' },
      };
    },
  },
  {
    id: 'T18',
    name: 'neutralization-water',
    kind: 'target',
    axes: { scene: 'neutralization', frames: 1500 },
    check(row) {
      const h2o = n(row.products, 'H2O');
      const r = { pass: h2o >= 1, metrics: { h2o }, expected: { h2o: '>= 1' } };
      if (h2o >= 1) return r;
      // Req 14.4: no H₂O formed → report the final H3O, HO, H2O counts.
      const counts = ['H3O', 'HO', 'H2O'].map((k) => `${k}:${n(row.products, k)}`).join(' ');
      return { ...r, detail: `no H2O formed; final products ${counts}` };
    },
  },
  {
    id: 'T19',
    name: 'sodium-water',
    kind: 'target',
    axes: { scene: 'sodium_water', frames: 1500 + SPARK_D, spark: SPARK_D },
    check(row) {
      const nao = n(row.bonds, 'Na-O');
      return { pass: nao >= 1, metrics: { nao_bonds: nao }, expected: { nao_bonds: '>= 1' } };
    },
  },
  {
    id: 'T20',
    name: 'hf-water',
    kind: 'target',
    axes: { scene: 'hf_water', frames: 500, bath: 298 },
    detail: ['atoms', 'bond_list'],
    check(row) {
      const hf = n(row.bonds, 'F-H'),
        ho = n(row.bonds, 'H-O'),
        maxH = maxHPerF(row);
      return {
        pass: maxH <= 1,
        metrics: { hf_bonds: hf, ho_bonds: ho, max_h_per_f: maxH },
        expected: { max_h_per_f: '<= 1' },
      };
    },
  },
  {
    id: 'T21',
    name: 'knallgas-complete',
    kind: 'target',
    axes: { scene: 'knallgas', frames: 3000 + SPARK_D, spark: SPARK_D },
    check(row) {
      const oh = n(row.bonds, 'H-O');
      return { pass: oh === 8, metrics: { oh_bonds: oh }, expected: { oh_bonds: '== 8' } };
    },
  },
];
