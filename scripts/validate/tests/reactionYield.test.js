/**
 * Task 5.40 yield definitions: approval switch, pinned expectations, blocks,
 * and the check on synthetic rows, including the negative controls (no
 * ignition, wrong product, lost reactants).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T5_DEF, T9_DEF, T24_DEFS, T29_DEF } from './reactionDefs.js';
import {
  YIELD_SEEDS,
  checkYield,
  definitionApproved,
  expectation,
  splitRows,
  useProposed,
  yieldBlocks,
} from './reactionYield.js';

/** `UPGRADE_TODO.md` text with one row under `heading`. */
const approvalMd = (
  /** @type {string} */ test,
  /** @type {number} */ value,
  heading = 'Approved Threshold Updates',
) =>
  `### ${heading}\n\n| Test | Key | Old | New | Reference | Approved by |\n|---|---|---|---|---|---|\n` +
  `| ${test} | definition | old | \`${value}\` frames after the ignition | derivation | maintainer, 2026-12-01 |\n`;

/** Synthetic Matrix_Rows of one block over the six seeds. */
const rows = (
  /** @type {string} */ blockId,
  /** @type {(k: number) => Record<string, number>} */ products,
) =>
  YIELD_SEEDS.map((_, k) => ({
    block: blockId,
    seed: 11 + k,
    status: 'ok',
    overflow: 0,
    products: products(k),
  }));

test('definitionApproved needs the definition row with New = the window, under the approval heading', () => {
  assert.equal(definitionApproved(approvalMd('T29', 20000), 'T29', 20000), true);
  assert.equal(definitionApproved(approvalMd('T29', 20000), 'T29', 40000), false);
  assert.equal(definitionApproved(approvalMd('T5', 20000), 'T29', 20000), false);
  assert.equal(
    definitionApproved(approvalMd('T29', 20000, 'Proposed Threshold Updates'), 'T29', 20000),
    false,
  );
  assert.equal(useProposed(T29_DEF, {}, ''), false);
  assert.equal(useProposed(T29_DEF, { proposed: true }, ''), true);
  assert.equal(useProposed(T5_DEF, {}, approvalMd('T5', T5_DEF.frames)), true);
});

test('expectations and floors are pinned (sourced mechanisms, 6 seeds, α = 1 %)', () => {
  const got = [T5_DEF, T9_DEF, ...T24_DEFS, T29_DEF].map((d) => {
    const e = expectation(d);
    return [d.id, d.scene, +e.lambda.toFixed(1), e.floor];
  });
  assert.deepEqual(got, [
    ['T5', 'knallgas', 12.1, 5],
    ['T9', 'h2_f2', 16.0, 8],
    ['T24', 'knallgas', 12.1, 5],
    ['T24', 'knallgas_3d_ign', 19.2, 10],
    ['T29', 'h2_cl2', 185.9, 155],
  ]);
});

test('yieldBlocks: ignited run at the bath, and a no-ignition block with the same frames', () => {
  const [run, ctl] = yieldBlocks(T29_DEF);
  assert.deepEqual(run.axes, {
    scene: ['h2_cl2'],
    frames: [20010],
    bath: [1500],
    seed: [...YIELD_SEEDS],
    spark: [10],
  });
  assert.deepEqual(ctl.axes, {
    scene: ['h2_cl2'],
    frames: [20010],
    bath: [1500],
    seed: [...YIELD_SEEDS],
    spark: ['off'],
  });
  const [f2] = yieldBlocks(T9_DEF);
  assert.deepEqual(f2.axes.photon, [420]);
  assert.equal(yieldBlocks(T9_DEF).length, 1);
  assert.deepEqual(
    yieldBlocks(T24_DEFS[1], 'k3d_').map((b) => b.id),
    ['k3d_run', 'k3d_ctl'],
  );
});

test('checkYield passes at the floor and reports per-seed counts, the ratio and the chain length', () => {
  // T29 floor 155: 26 × 5 + 25 = 155.
  const runs = rows('run', (k) => ({ HCl: k === 5 ? 25 : 26, H2: 19, Cl2: 19 }));
  const ctls = rows('ctl', () => ({ H2: 32, Cl2: 32 }));
  const r = checkYield(T29_DEF, runs, ctls);
  assert.equal(r.pass, true, r.detail);
  assert.equal(r.metrics.HCl_total, 155);
  assert.equal(r.metrics.HCl_per_seed, '26,26,26,26,26,25');
  assert.equal(r.metrics.control_intact, '6/6');
  assert.equal(r.metrics.HCl_per_photolysed, 3.23);
  assert.equal(
    checkYield(
      T29_DEF,
      runs.map((x, k) => (k ? x : { ...x, products: { HCl: 25 } })),
      ctls,
    ).pass,
    false,
  );
});

test('negative controls fail: no ignition, wrong product, reactants lost without ignition, error rows', () => {
  const ctls = rows('ctl', () => ({ H2: 8, O2: 4 }));
  const knall = T24_DEFS[0];
  // No ignition: the reactants stay, no H2O.
  assert.equal(
    checkYield(
      knall,
      rows('run', () => ({ H2: 8, O2: 4 })),
      ctls,
    ).pass,
    false,
  );
  // Wrong product: O₂ lost to O₈ clusters, no H₂O (the leps-cons knallgas_3d_ign failure at 298 K).
  const clusters = checkYield(
    knall,
    rows('run', () => ({ H2: 8, O8: 1 })),
    ctls,
  );
  assert.equal(clusters.pass, false);
  assert.match(clusters.detail, /H2O 0 < 5/);
  // Product formed, but the no-ignition run reacted (old-block thermal reaction):
  // fails where the control gates (`knallgas_3d_ign`), reported where it does not (`knallgas`).
  const ok = rows('run', () => ({ H2O: 2, H2: 6, O2: 3 }));
  assert.equal(checkYield(knall, ok, ctls).pass, true);
  const hotCtl = rows('ctl', (k) => (k ? { H2: 8, O2: 4 } : { H2: 7, H2O2: 1, O2: 3 }));
  const reported = checkYield(knall, ok, hotCtl);
  assert.equal(reported.pass, true, reported.detail);
  assert.equal(reported.metrics.control_intact, '5/6');
  assert.match(reported.detail, /no ignition \(reported, not gating\) seed 11: REACTED/);
  const k3d = T24_DEFS[1];
  const k3dOk = rows('run', () => ({ H2O: 2, H2: 62, O2: 31 }));
  const k3dCtl = (/** @type {number} */ lost) =>
    rows('ctl', (k) => (k < lost ? { H2: 63, H2O2: 1, O2: 31 } : { H2: 64, O2: 32 }));
  assert.equal(checkYield(k3d, k3dOk, k3dCtl(0)).pass, true);
  const hot = checkYield(k3d, k3dOk, k3dCtl(1));
  assert.equal(hot.pass, false);
  assert.match(hot.detail, /no-ignition reactants lost on 1 seed/);
  // HF counted as molecules: H₂F complexes and F₂ left do not count.
  assert.equal(
    checkYield(
      T9_DEF,
      rows('run', () => ({ H2F: 2, F2: 3, H2: 2 })),
    ).pass,
    false,
  );
  assert.equal(
    checkYield(
      T9_DEF,
      rows('run', (k) => ({ HF: k < 4 ? 2 : 0, F2: 3 })),
    ).pass,
    true,
  );
  assert.equal(
    checkYield(knall, [{ ...ok[0], status: 'error', error: 'x' }, ...ok.slice(1)], ctls).pass,
    false,
  );
  assert.equal(checkYield(knall, ok.slice(1), ctls).pass, false);
  assert.equal(checkYield(knall, ok, ctls.slice(1)).pass, false);
});

test('splitRows groups by block id and sorts by seed', () => {
  const mixed = [...rows('k_ctl', () => ({})), ...rows('k_run', () => ({})).reverse()];
  const { runs, ctls } = splitRows(mixed, 'k_');
  assert.deepEqual(
    runs.map((r) => r.seed),
    [11, 12, 13, 14, 15, 16],
  );
  assert.equal(ctls.length, 6);
});
