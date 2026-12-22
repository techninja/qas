/**
 * Proposed `definition` Threshold_Updates of the reaction tests (realism-
 * expansion task 5.40; derivations and sources in docs/test-redefinition.md).
 * Each is a laser-photolysis experiment in a heated gas, the way the cited
 * rate constants were measured (Kumaran, Lim & Michael 1994 for Cl + H₂;
 * the Baulch et al. 2005 evaluation for H₂/O₂): radicals made by a photon in
 * a measured absorption band at frame `spark`, then a fixed window at the
 * bath temperature. Counts after the ignition are the mechanism start.
 * Not applied until approved (`reactionYield.js` `useProposed`).
 * @module scripts/validate/tests/reactionDefs
 */
import { H2_CL2_STEPS, H2_F2_STEPS, H2_O2_STEPS } from '../rates/sourcedMechanisms.js';

/** @typedef {import('./reactionYield.js').YieldDef} YieldDef */

/** Box volume (pm³) of the reaction scenes (`scenes.rs` width × height × depth). */
export const VOLUME_PM3 = Object.freeze({
  knallgas: 1800 * 1200 * 800,
  knallgas_3d_ign: 2400 ** 3,
  h2_f2: 1400 * 900 * 600,
  h2_cl2: 1600 ** 3,
});

/**
 * `knallgas` (8 H₂ + 4 O₂, seed 11, γ 0.005) at 1500 K: the scene's photon
 * spark at frame 10 (600 kJ/mol ≈ 199 nm, below the 242 nm O₂ dissociation
 * limit) breaks all 4 O₂ on every seed (`.check/t540/p-kspark.tsv`), then
 * 40000 frames (60 ps). Shared by T5 and the T24 `knallgas` row.
 * @type {Omit<YieldDef, 'id' | 'control'>}
 */
const KNALLGAS = {
  scene: 'knallgas',
  bath: 1500,
  spark: 10,
  frames: 40000,
  product: 'H2O',
  reactants: { H2: 8, O2: 4 },
  photolysed: 4,
  mech: { steps: H2_O2_STEPS, counts: { H2: 8, O: 8 }, volumePm3: VOLUME_PM3.knallgas },
};

/**
 * T5 (gate): knallgas water yield. No no-ignition block: at 1500 K without
 * ignition `baseline` and `baseline+leps-block=off` lose reactants on the
 * same two seeds with the same products (H₂O₂, G49), so the old block adds
 * no thermal reaction here (`.check/t540/p-k60.tsv`).
 */
export const T5_DEF = /** @type {YieldDef} */ (
  Object.freeze({ id: 'T5', ...KNALLGAS, control: false })
);

/**
 * T9 (gate): `h2_f2` (4 H₂ + 4 F₂, seed 11, 298 K, γ 0.05) with the photon
 * spark at frame 40 raised to 420 kJ/mol (≈ 285 nm, inside the F₂ continuum
 * near 300 nm; the scene's 250 kJ/mol ≈ 479 nm is in its weak tail), which
 * kicks every F₂, then 6000 frames (9 ps). At 298 K no preset reacts
 * without ignition (`.check/t540/p-f2.tsv`), so no control block.
 * @type {YieldDef}
 */
export const T9_DEF = Object.freeze({
  id: 'T9',
  scene: 'h2_f2',
  bath: 298,
  spark: 40,
  photon: 420,
  frames: 6000,
  product: 'HF',
  reactants: { H2: 4, F2: 4 },
  photolysed: 4,
  control: false,
  mech: { steps: H2_F2_STEPS, counts: { H2: 4, F: 8 }, volumePm3: VOLUME_PM3.h2_f2 },
});

/**
 * T24 rows: `knallgas` (as T5) and `knallgas_3d_ign` (64 H₂ + 32 O₂, seed
 * 24, γ 0.005; Photolysis of exactly 4 O₂ at frame 10, 600 kJ/mol) at
 * 1500 K for 40000 frames, each with a no-ignition block. It gates only for
 * `knallgas_3d_ign`, where the old block forms H₂O without ignition
 * (`baseline` seed +3: 51, `baseline-pre-b` +0: 47, `baseline+leps-block=off`
 * ≤ 5); for `knallgas` it is reported only (as T5).
 * @type {readonly YieldDef[]}
 */
export const T24_DEFS = Object.freeze([
  Object.freeze({ id: 'T24', ...KNALLGAS, control: /** @type {const} */ ('report') }),
  Object.freeze({
    id: 'T24',
    scene: 'knallgas_3d_ign',
    bath: 1500,
    spark: 10,
    frames: 40000,
    product: 'H2O',
    reactants: { H2: 64, O2: 32 },
    photolysed: 4,
    control: /** @type {const} */ ('gate'),
    mech: {
      steps: H2_O2_STEPS,
      counts: { H2: 64, O2: 28, O: 8 },
      volumePm3: VOLUME_PM3.knallgas_3d_ign,
    },
  }),
]);

/**
 * T29: `h2_cl2` (32 H₂ + 32 Cl₂, seed 29, γ 0.005; Photolysis of exactly
 * 8 Cl₂ at frame 10, 360 kJ/mol ≈ 332 nm, the Cl₂ absorption maximum near
 * 330 nm) with the no-ignition block: the old block forms 46–50 HCl in 30 ps
 * at 1500 K without photolysis (`.check/t540/p-cl2.tsv`).
 * @type {YieldDef}
 */
export const T29_DEF = Object.freeze({
  id: 'T29',
  scene: 'h2_cl2',
  bath: 1500,
  spark: 10,
  frames: 20000,
  product: 'HCl',
  reactants: { H2: 32, Cl2: 32 },
  photolysed: 8,
  control: /** @type {const} */ ('gate'),
  mech: { steps: H2_CL2_STEPS, counts: { H2: 32, Cl2: 24, Cl: 16 }, volumePm3: VOLUME_PM3.h2_cl2 },
});
