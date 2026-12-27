/**
 * Realism_Metric scenes and Matrix_Blocks of the Fidelity_Report (split from
 * fidelityMetrics.js).
 *
 * Scene and frame choices (the whole report must run in a few minutes; rayon
 * runs the cells in parallel, but one `water_liquid` trajectory cannot be
 * split, and it costs 105 ms/frame under `baseline`, 135 under
 * `uff-geometric`, more once the lattice melts; a 1800-frame cell made a G1
 * report take 9.5 minutes):
 * - `water`: `water_liquid` (128 H₂O, 1564 pm cube, 298 K), one cell at 300
 *   frames (0.45 ps equilibration from the BCC start) and one at 900.
 *   Per-cell determinism (Property 41) makes the 300-frame final the
 *   900-frame cell's state at frame 300, so diffusion uses MSD(O) between the
 *   two finals over 600 frames = 0.9 ps (≈ 110 pm RMS at 2.3e-9 m²/s, well
 *   below L/2 = 782 pm). The short window still includes some of the
 *   sub-picosecond caging regime, so D is a comparative value between the
 *   two variants more than a converged one. RDF g_OO, O–H length, and
 *   H–O–H angle pool both finals.
 * - `argon`: there is no Ar₂ scene, so the dimer is read from the dilute
 *   `argon_cluster` gas (64 Ar, ρσ³ ≈ 0.08) at 150 K over 128 seeds (64 Ar
 *   cells cost a few seconds in total). At this density g(r) ≈ exp(−u(r)/RT),
 *   so the potential of mean force w(r) = −RT·ln g(r) is the kernel's actual
 *   Ar–Ar pair potential (LJ set, Noble_Wall, any Morse term) to first order
 *   in density: r_e = argmin w, well depth = −min w (see `argonPmf` for the
 *   noise rule). 150 K makes ε/RT ≈ 1 for the reference well. Final frames
 *   only (frame 0 is the fill).
 * - `vel` (BAOAB only): `water_liquid` 400 frames with `--atoms`, frames
 *   200..400 every 10th. `--atoms` prints vx, vy only, so the speed sample
 *   is the in-plane speed, whose Maxwell–Boltzmann marginal is the Rayleigh
 *   law with σ² = RT/m; per-element T = m·⟨vx² + vy²⟩/(2R).
 * - `drift` (D3, BAOAB): the T15 scene, `water_cluster` 1000 frames, γ = 0.
 * @module scripts/validate/fidelityScenes
 */
import { block } from './matrixTests.js';
import { stats } from './metrics.js';
import { T15_FRAMES } from './tests/thermo.js';
import { VAL_BLOCKS } from './fidelityVal.js';
/** @typedef {Record<string, any>} Row */
export const R_KJ = 0.0083144626;
/** Periodic boxes [W, H, D] in pm (`wasm-kernel/src/scenes.rs`). */
export const BOXES = Object.freeze({
  water_liquid: [1564, 1564, 1564],
  argon_cluster: [3200, 3200, 3200],
});
/** g/mol, as in the T8 check. */
export const MASS = Object.freeze({ H: 1.008, O: 15.999 });
export const WATER = Object.freeze({ scene: 'water_liquid', bath: 298, frames: [300, 900] });
export const ARGON = Object.freeze({
  scene: 'argon_cluster',
  bath: 150,
  frames: 1000,
  seeds: 128,
  dr: 10,
  rMin: 150,
  rMax: 800,
});
export const VEL = Object.freeze({
  scene: 'water_liquid',
  bath: 298,
  frames: 400,
  from: 200,
  every: 10,
});
export const DRIFT = Object.freeze({ scene: 'water_cluster', frames: T15_FRAMES, gamma: 0 });
/** Matrix_Blocks by key, for presets `presets`. @param {string[]} presets */
export const BLOCKS = {
  water: (presets) =>
    block(
      'water',
      { scene: WATER.scene, preset: presets, bath: WATER.bath, frames: [...WATER.frames] },
      { detail: ['atoms', 'bond_list'] },
    ),
  argon: (presets) =>
    block(
      'argon',
      {
        scene: ARGON.scene,
        preset: presets,
        bath: ARGON.bath,
        frames: ARGON.frames,
        seed: Array.from({ length: ARGON.seeds }, (_, k) => `+${k}`),
      },
      { detail: ['atoms'] },
    ),
  vel: (presets) =>
    block(
      'vel',
      { scene: VEL.scene, preset: presets, bath: VEL.bath, frames: VEL.frames },
      { output: ['atoms'], detail: ['output'] },
    ),
  drift: (presets) =>
    block('drift', {
      scene: DRIFT.scene,
      preset: presets,
      frames: DRIFT.frames,
      gamma: DRIFT.gamma,
    }),
  ...VAL_BLOCKS,
};
/** Ok rows of block `id`, sorted by frames. @param {Row[]} rows @param {string} id */
export const ok = (rows, id) =>
  rows.filter((r) => r.block === id && r.status === 'ok').sort((a, b) => a.frames - b.frames);
/** Final snapshots of the `water` cells. @param {Row[]} rows */
export const finals = (rows) =>
  ok(rows, 'water')
    .filter((r) => r.atoms?.final)
    .map((r) => ({ atoms: r.atoms.final, bonds: r.bond_list ?? [], frames: r.frames }));
export const meanOf = (/** @type {number[]} */ xs) => stats(xs).mean;
/** Realism_Metrics per canonical Protected_Item. */
export const ITEM_METRICS = Object.freeze({
  g1: [
    'h2o.r_oh',
    'h2o.theta_hoh',
    'water.rdf_oo_peak',
    'water.self_diffusion',
    'ar2.r_e',
    'ar2.well_depth',
  ],
  d3a: ['ar2.r_e', 'ar2.well_depth'],
  d3: ['h2o.r_oh', 't15.drift'],
  baoab: ['water.self_diffusion', 'mb.ks.H', 'mb.ks.O', 'baoab.t.H', 'baoab.t.O', 't15.drift'],
  bond_table: ['h2o.r_oh'],
  ionic_pct: ['h2o.theta_hoh', 'water.rdf_oo_peak', 'water.self_diffusion'],
  // Path_Profile barriers only (`fidelityLeps.js`, added as extra metrics).
  leps: [],
  // Path_Profile barriers and reaction energies (`fidelitySo.js`, extra metrics).
  so: [],
  // Phase B fold item (task 5.27): the G1 nonbonded set plus the T15 drift,
  // for the force-defect, Electrostatics_Solver and Charge_Model presets.
  polarity: [
    'h2o.r_oh',
    'h2o.theta_hoh',
    'water.rdf_oo_peak',
    'water.self_diffusion',
    'ar2.r_e',
    'ar2.well_depth',
    't15.drift',
  ],
  // B-HB fold item (task 5.31): the liquid-water metrics and the T15 drift;
  // the relaxed water-dimer D_e and R_OO are extra metrics (`fidelityHb.js`).
  hb: ['h2o.r_oh', 'h2o.theta_hoh', 'water.rdf_oo_peak', 'water.self_diffusion', 't15.drift'],
  // B-VAL fold item (task 5.32): O₃, NH₃ and N₂ geometry of the T34-T36
  // scenes (`fidelityVal.js`); the Phase A Target_Tests come with `--phase A`.
  val: ['o3.r_oo', 'o3.theta_ooo', 'nh3.r_nh', 'nh3.theta_hnh', 'n2.r_nn'],
});
