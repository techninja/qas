# QAS — Physics Roadmap: Toward LAMMPS ReaxFF Parity

Goal: every classic chemistry classroom demonstration reproducible with correct
emergent physics. Reactions arise from force fields, not scripts. Temperature,
pressure, and geometry mean something. The renderer makes the math directly
explorable.

LAMMPS ReaxFF is the feature-parity target. Not the codebase — the *behavior*:
stable molecules at correct geometry, correct bond dissociation energies, correct
reaction pathways, correct thermal properties. We get there by fixing the physics
in order of impact, with a CLI validation suite that runs on every kernel change.

---

## Parked: realism-expansion physics (2026-11-30)
> **Parked 2026-11-30 (maintainer decision): physics frozen at the current BASELINE; work moves to the UI spec; resume from 5.41.**

Where we stopped (spec: `.kiro/specs/realism-expansion/tasks.md`; no checkbox
or task ID changed):
- **Done:** Phases A and B up to task 5.40 (reaction tests redefined, five
  `definition` rows approved 2026-11-30 and read by `parseApprovals`: T5
  `40000`, T9 `6000`, T24 `40000`, T29 `20000`, T21 `0`). The per-seed
  floor that was added with them was withdrawn the same day (see the
  maintainer decision block under the Phase B checkpoint).
- **Open gaps** (`docs/physics-gaps.md`): **G49** (H₂ + X₂ react without
  radicals at 1500 K, so the T24 `knallgas_3d_ign` and T29 no-ignition blocks
  fail under every preset; task 5.42), **G50** (`leps-cons` has bound X–H–H
  complexes after the F + H₂ and Cl + H₂ barriers; task 5.41) and **G38**
  (Path_Profile barriers sit on PE steps; the conservative entrance channel
  is not folded; task 5.36).
- **Not started:** tasks 5.41, 5.42, 5.36, checkpoint 6, Phase C (dynamic
  composition and decay, 7–8), Phase D (quantum effects, 9–10) and the extras
  (11–12). Resume from 5.41.
- **Deferrals** (approved, each stays a reported Target_Test): Phase A,
  2026-11-24: T24 `knallgas_3d_ign` and `knallgas_3d`, T27, T28, T30–T34,
  T37–T39, T41, T66, T12, T18. Phase B, 2026-11-29: T42, T43, T45, T46, T47,
  T67, plus the T44 R_OO row. Tables under "Phase A checkpoint" and "Phase B
  checkpoint" below.
- **Confidence.** High: CLI/browser parity, the regression guards (Golden_Test,
  Properties 1–3, Gate_Tests 15/15) and electrostatics. Medium: water and
  molecule shapes. Low: reactions (the baseline keeps the non-conservative
  3D-LEPS block, G38), ionic solids (T43), proton transfer (T47), charge
  coverage (T42), and Phases C and D, which are unbuilt.
- **UI presets:** the preset selector labels every preset except `baseline`
  as experimental or diagnostic, from the name map in
  `src/sim/presetCategories.js` (no kernel change).

---
## Architecture Principles (non-negotiable)

**Physics sovereignty:** Wasm owns all forces, integration, bond events, and
boundary conditions. JS owns rendering, audio, UI, and EHT (orbital display only).
No physics logic in JS. No per-frame buffer allocations.

**Validation before features:** Every kernel change must pass the ground-truth
test suite before merging. A feature that breaks water stability is not a feature.

**3D first:** The simulation is fully 3D. The renderer projects to 2D. No z-traps,
no z-springs, no 2D approximations in the physics kernel. PBC wraps all three axes.

**Rust owns scene setup:** Scene definitions store *intent* (SMILES + ratio +
seed + domain), not *output* (xyz). Layout runs deterministically at load time in
Rust from seed. Same code path for CLI and browser — zero divergence by construction.
No JSON files, no JS geometry generation, no stored coordinates.

**CLI parity:** Every experiment in the browser catalog has a matching scene id in
`wasm-kernel/src/scenes.rs`. The CLI harness loads the same Rust catalog. Browser
is for exploration; CLI is for validation.

---

## Completed Steps

| Step | Description | Commit |
|---|---|---|
| V0 | Validation harness — `npm run validate`, 8 tests | `e3c4a08` |
| V1 | LEPS pre-filter 2.4→1.8×r0 | `a32a64b9` |
| V2 | UFF cosine angle potential, analytic kθ | `c58fe309` |
| V3 | Rayon parallel sweep — 3.5× speedup (2m51s→48s) | `8da33c5` |
| V4 | Tag `v0.1-physics-baseline` — 8/8 tests passing | `8da33c5` |
| V5 | Cell list + neighbor list, O(N) pair search | `c58fe309` |
| V6 | Slow-motion EMA scheduler, ⏱ badge | `807bc07` |
| refactor | Decompose physics.rs → physics/{types,forces,integrator,bonds}.rs | `8da33c5` |
| E1c | BO-gated angle forces (ANGLE_STRIDE 6→8, r0_ba/r0_bc, MIC fix) | `f66bce2` |
| 3D pack | 3D volumetric placement, rotateMol3D, interleaved | `c224491` |
| trap | Remove Trap struct → k_iso isotropic confinement (default 0=PBC) | `c224491` |
| validate | Parallel validate (Promise.all), T9–T11 added | `c224491` |
| gaps | docs/physics-gaps.md — systematic G1–G14 gap analysis | `c224491` |
| π BO | G5: ReaxFF π BO component, PAIR_STRIDE 4→7, pair_table.inc | `1788f8e` |
| scene unification | Rust scene catalog, `layout.rs` SMILES packer, `grid_fill`, delete scenes/*.json | current |
| G3 | Morse split: `pair::morse_split` (Pauli + BO·covalent), exact by algebra; closed | current |
| G11 | Coulomb exclusion uses the O(1) `excl_test` bitset; closed | current |
| G4 | Smooth LJ weight folded into `baseline` (`lj_smooth: true`) after the fold Matrix_Sweep (`scripts/validate/fold.js`); closed | current |
| G2 | Bond_Reporter (`physics/report.rs`, task 10.1) replaces the Schmitt trigger; `baseline` uses ON/OFF 0.55/0.25 since task 10.5 | current |
| G6 | Plane_Alignment (`physics/align.rs`, task 15.1); sandbox toggle in `physics-controls`, CLI `--align`, off by default; closed | current |
| G9 | Transition_Pair dashed bonds (`src/sim/rendererTransition.js`, task 21.11); closed | current |
| 24.8 | `water-fix-3` folded into `baseline` (conservative tapered Morse, linear overcoordination, O–O blend, H–O–H bonus, H–O D_e 487.09): `d3` and `bond_table` Fidelity_Reports accept; gates 15/15 (T3 now passes), T24 on `knallgas` passes; old `baseline` kept as preset `baseline-pre-wf3`; closes G21 (2D), G22, G23, G26, G27, G35 | current |
| G10 | Transition_Pair edges in EHT clusters (`src/sim/ehtSolver.js` `ehtClusters`/`transitionEdges`, task 21.13); closed | current |
| R1 (realism-expansion 1.1) | Root cause of `/bin/sh: wasm-pack: command not found` at `scripts/build-wasm.js:17`: a stale `execSync` copy of the script, not a defect in the current resolver. Line 17 at `d75f5c6` is `execSync('wasm-pack build …')`; at `HEAD` (`95f55a2`) it is `const kernelDir = …`. The user's watcher (`npm run watch` pid 7562 → `spec.js check watch` pid 7584, cwd `/Users/techninja/web/techninja/qas`, the only worktree) started Mon Nov 23 06:12:35, and its `PATH` has no `~/.cargo/bin`. The on-disk resolver version of `build-wasm.js` dates from 06:20:47 (committed in `7a78ee8` at 06:47). Each trigger spawns a fresh `node scripts/build-wasm.js`, so builds between 06:12 and 06:20 ran the old `execSync` file and failed. Reproduced at `HEAD`: `env -i HOME PATH=/usr/bin:/bin node scripts/build-wasm.js` builds (exit 0), and the Clearstack `runExtCmd('wasm', 'node scripts/build-wasm.js', {onProgress})` path with `PATH=<node dir>:/usr/bin:/bin` builds (`pass: true`). Both outputs are `sha256=0f51b60a`. Gaps that remain for task 1.2: `cargo`/`rustc` are not resolved by the script (R1.1), the missing-binary message has no searched-directory list (R1.3), and the watcher command depends on `node` being on `PATH` | current |
| RE 1.2, 1.3 | `scripts/toolchain/wasmTools.js` (`resolveWasmToolchain`, `missingMessage`) resolves `wasm-pack`, `cargo`, `rustc` to absolute paths; `build-wasm.js` spawns with `shell: false` and the resolved `childEnv`; `clearstack.spec.js` runs it through `process.execPath`; tests `wasmTools.test.js`, `noShellSpawn.test.js`; closes R1 | current |
| RE 1.4, 1.5 | Start-of-feature manifest `wasm-kernel/tests/golden/start/manifest.json` (`scripts/golden/capture-start.js`: every scene × preset × 2 seeds × 300 frames, `allowed_changes: []`); Property 1 regression test `wasm-kernel/tests/start_hashes.rs`; SMILES isotope/charge-bracket check | current |
| RE 1.6 | Random_Streams `wasm-kernel/src/physics/rng.rs` (`Stream`, `draw`, `uniform`, `normal`, `isotropic`), `State.rng_seed`; legacy thermostat and plasma-break paths unchanged | current |
| RE 1.8, 1.10 | Reference_Dataset schema (`reference/realism.schema.json`: kinds, units, `conditions`, `arrhenius`, `derivation`), `reference.js` Arrhenius evaluation with range check, `withinRateTolerance` (×/÷3); Rate_Estimator `scripts/validate/rates/estimator.js` (bimolecular, unimolecular, `firstOrderFromSurvival`, Garwood 95 % CI) | current |
| RE 1.12 | Fidelity_Tool `--phase A\|B\|C\|D` (phase Target_Test blocks + Seed_Sweep in one Matrix_Sweep, `--bench` timing rows), "budget exceeded" lines in `fidelityGate.js` | current |
| RE 1.14, 1.15 | Matrix_Row `traj:<stride>` detail item (`matrix/spec.rs`, `row.rs`, `parseDumps.js`); metrics modules `metricsRdf.js`, `metricsClusters.js`, `metricsHbond.js`, `metricsDipole.js`, `metricsFits.js`, `metricsMixing.js`, pressure block averages in `metricsStats.js` | current |
| RE 1.17 | Path_Profile CLI mode `--path-profile` (`qas_sim/path.rs`, `path/reactions.rs`: `oh_h2`, `h_h2`, `cl_h2`, `cl_d2`, `h_cl2`, `o_h2`; restrained ξ scan with FIRE, `# barrier_kj= reaction_kj=` line) | current |
| RE 1.19 | `Ignition::Photolysis` and `Ignition::ThermalPulse` in `scenes.rs` (count-limited, allocation-free, `Ignition` stream); `Spark` unchanged | current |
| RE 1.20 | Validation_Suite phase files `scripts/validate/tests/phaseA1–A4.js`, `phaseB.js`, `phaseB2.js`, `phaseC.js`, `phaseD.js`, `extras.js`; per-seed report helper and `secondary: true` flag | current |
| RE 2 | Setup checkpoint: `npm run build:wasm` without `~/.cargo/bin` on `PATH`, `npm run check`, Property 1 on the captured manifest | current |
| RE 3.1, 3.17 | Phase A Reference_Dataset entries (HTBH38/08 REF1 and REF2, Arrhenius forms, O₃, NH₃, Na⁺ hydration, water, liquid Ar, Troe k∞, spin–orbit ε) in `reference/realism.v1.json`; `SO_EPS` table | current |
| RE 3.2, 3.21 | T27 (`oh_h2` Path_Profile barrier, reads `barrier_nr_kj`) in `phaseA1.js`; T66 (REF2 barriers under `so-quench`) in `phaseA4.js` | current |
| RE 3.3, 3.5 | `KernelConfig.sato_o` (bitwise unchanged), preset `leps-oh`; fold item `leps` **keep-baseline** (no Sato value moves a barrier, G38) | current |
| RE 3.4 | `knallgas_3d_ign` (Photolysis k = 4, γ 0.005), `src/data/experimentCatalogPhaseA.js`, T24 row, proposed T24 `definition` Threshold_Update (approved 2026-11-24 at checkpoint 4) | current |
| RE 3.6–3.14, 3.16 | Phase A scenes and tests: `methane_burn_3d` T28, `h2_cl2` T29, `neutralization_3d` T30 (+ T18 report), `nacl_dissolve_3d` T31 (`slab_fill` in `layout.rs`), `caf2_precipitate`/`caf2_control` T32, `peroxide_hot_3d` T33, `ozone` T34, `ammonia_gas`/`n2_h2` T35/T36, `argon_liquid`/`argon_phase` T37/T38, `water_vapor` T40, T39/T41 on `water_liquid`; catalog entries for each | current |
| RE 3.15 | G36 diagnosed (`overcoord_linear` cancels the H···O attraction); new G39, G40 | current |
| RE 3.18, 3.22 | `physics/spin_orbit.rs`, preset `so-quench` (q = 0.25), Path_Profile `e_so_kj`/`_nr` columns; fold item `so` **keep-baseline**; `docs/physics-spin-orbit.md` | current |
| RE 3.23, 3.24 | `experimentCatalog.test.js` checks every Phase A entry, Lab_Drawer web test; `scripts/parity/experiments.js` (Sim_Worker vs CLI hash and Product_Counts per Phase A experiment), new presets in `scripts/diag/parity-presets.js` | current |
| RE 3.25 | Parity property test `scripts/parity/experiments.test.js` (Property 3: CLI, Wasm_Build, Sim_Worker bitwise equal; generated scenes, seeds, presets, ≤ 300 frames, user events; 32 cases) | current |
| RE 3.26 | Phase A docs: Ground-Truth rows T24/T27–T41/T66 (T12, T18 updated), gaps G38–G47 in `docs/physics-gaps.md`, Phase A checkpoint deferral proposal (approved 2026-11-24 at checkpoint 4). No gap closed in Phase A. **Deferred by the user:** the `node scripts/spec.js all` run over the Phase A JS files (Req 10.1) was not run in this task | current |
| RE 4 | Phase A checkpoint (2026-11-24). The maintainer approved every Phase A deferral, the T24 `definition` Threshold_Update (applied: `T24_SCENES` = `knallgas`, `knallgas_3d_ign`), and new tasks 5.30 B-LEPS, 5.31 B-HB, 5.32 B-VAL. Results: gates 15/15 (P3/P4 29 scenes); full `validate` (`.check/validate.json`, 4506 s): T29, T35, T36, T40 pass, and every failing Phase A Target_Test (T12, T18, T24 `knallgas_3d_ign`, T27, T28, T30–T34, T37–T39, T41, T66) has an approved deferral with unchanged metrics; Property 1 `start_hashes` passes; `capture-start.js --check`: all 960 manifest cells identical, 1360 cells for later scenes/presets are not in the frozen manifest; parity `experiments.js` 14/14, `experiments.test.js` (Property 3) and `knallgas.js` pass. Lint and spec-format checks were deferred by the user | current |
| RE 5.9 | G37 diagnosed: the `baseline` 1-3 exclusion pass (read-while-write cascade, first 8 excluded neighbours in pair-list order, G17) makes the excluded set follow cell traversal; on `peroxide_decomp` seed 526 the PE change is Coulomb + LJ only (−0.0717 + −0.0807 kJ/mol periodic, −0.1564 + 0.1149 rotation). Invariant under `g17-excl` (no `g37-*` preset); evidence `wasm-kernel/tests/g37_exclusion_order.rs`; `#[ignore]` removal left to task 5.10. New gap G48 (layout seed 0 stacks atoms) | current |
| RE 5.27 | Phase B fold (2026-11-27): 15 `--phase B` Fidelity_Reports (item `polarity`, `docs/fidelity/polarity-*-20261127.md`, `g1-uff-geometric-g15-20261127.md`). **`coul-dsf` folded into `baseline`** (0.2043 → 0.1931, 11/11, T48 1.40×); old `baseline` kept as `baseline-pre-b`, trial presets rebased on it. Charge_Model: SQE (`sqe-dsf` accepted; `eeqbc-dsf` no gain and T48 2.96×). DSF α sweep picks 0.0005 pm⁻¹ (`tests/dsf_alpha_sweep.rs`), used in the new `polar-1` (= `sqe-dsf` + swept α; accepted, 0.1968, not folded). New preset `uff-geometric-g15` (G1 keep-baseline). Keep-baseline: `g15-lj`, `g18-cells` (T5), `g17-excl`, `g19-bo-dyn` (no gain), `sqe-ewald`, `eeqbc-*` (budgets). G16, G17 and G37 closed in `docs/physics-gaps.md`; G15, G18, G19 fixed in presets only, not folded (wording corrected by task 5.28). Table: "Phase B presets (task 5.27): dispositions" | current |
| RE 5.28 | Electrostatics documented: `docs/physics-electrostatics.md` (solver forms and parameters, plain-QEq reference with constant hardness, SQE with HSTF tables, cost and long-term plan, dynamic charges 11.10, references), split into `physics-electrostatics-eeqbc.md` (EEQBC, cutoff error still unmeasured, 5.34.2 open) and `physics-electrostatics-fold.md` (5.27 decisions, 5.28 re-run) for the 500-line rule; linked from `physics-engine.md` ("Electrostatics", now the DSF form). G16 closed with the DSF form; G15, G18, G19 re-labelled open in `baseline` (preset-only fixes). Deferred Phase A tests re-run under `baseline` and `polar-1` (`.check/t528/`): all 15 still fail; the fold changed T31 (n_hyd in band), T32 (4/6 seeds), T39 (P ≈ 2300–2700 bar), T41 (0.74–0.83), T33 (O₂ 1/6), T30, T24 (`knallgas` seed +0 now 3 < 4); T27, T28, T12, T18 unchanged or negligible; T34, T37, T38, T66 identical. Gates 15/15; `node scripts/test.js node` 424/424 | current |
| RE 5.30 | B-LEPS (G38, G44): preset `leps-smooth` (`baseline` + `KernelConfig.leps_smooth` λ = 0.05: smooth two-arm LEPS gated by free valence, smooth 1-2/1-3 exclusion of LJ and Coulomb, force = −∇PE across BO_ON; `physics/leps.rs`), `--leps-scale` sweep, Path_Profiles `oh_h2o2`/`ho2_oh` with IUPAC E_a and ATcT ΔH₀ entries (kind `dH_0`). Fold item `leps`: **keep-baseline** (0.3726 → 0.3334, oh_h2 error +29.8 points; T5, T9 fail; T29 0/6), [report](docs/fidelity/leps-smooth-20261128.md). The knallgas/H₂ + F₂/H₂ + Cl₂ chemistry of `baseline` rests on the old 3D-LEPS block. G38, G44 stay open. Notes: [physics-leps-smooth.md](docs/physics-leps-smooth.md) | current |
| RE 5.31 | B-HB (G39, G40), **`hb-intermol` folded into `baseline`** (2026-11-28): `KernelConfig.hb_intermol` (`forces.rs`, `pair::hb_damp`): an H–O pair across two BO_Graph fragments, both atoms with a 1-2 bond, counts g(B) = w·B in the overcoordination sum (C² smootherstep from B = −0.05 to BO_ON, `HB_INTERMOL_LO`), with dg/dB in the force; the overcoordination force is also kept for pairs with B < 1e-4 (skipped before), so it is −∇E. Presets `hb-intermol` (= `baseline` except the name), `hb-intermol-lj` (+ G15 LJ sign, accepted, not folded), `baseline-pre-hb` (the pre-fold `baseline`; base of `leps-smooth`). Fold item `hb` (new in `reference/realism.v1.json`, metrics in `fidelityScenes.js` and `fidelityHb.js`): accept, 0.0821 → 0.0488 ([report](docs/fidelity/hb-20261128.md)); `hb-intermol-lj` accept, 0.0821 → 0.0538 ([report](docs/fidelity/hb-hb-intermol-lj-20261128.md)). New entry `water_dimer.R_OO` 291.2 ± 0.5 pm (Klopper et al. 2000); T44 reports R_OO against it (gating proposed below). Tests: `tests/diag_g36.rs` (dimer well), `tests/hb_intermol_gradient.rs`, `single.rs` H₃O sink, `alloc.rs`, `config.rs`. Manifest `allowed_changes` entry `hb-intermol` (12 new baseline cells). G39 partial, G40 open | current |
| RE 5.32 | B-VAL (G41, G42, G43, G45), **`val-pi` folded into `baseline`** (2026-11-29): `KernelConfig.valence_pi` on (Δ counts BO_π; for O–O weighted by the O–O blend's double-bond fraction F with the ∂F cross terms, `manybody::oo_pi_weight`/`oo_pi_cross`), `gen_angles` (UFF terms for the C/N/O centres of each call's BO_Graph not covered by a seeded term, θ₀ sp³ → sp² by the centre's π order, kθ faded in from BO_ON; `physics/angles.rs`, preallocated `scratch.gen_angles` of 2048 with an overflow count), `theta0` (N 106.7°, UFF N_3), `nn_triple` (N–N single + F·(N≡N − single), D_e 955.33 kJ/mol, r_e 109.768 pm, α 2.6898/Å; `manybody::nn_blend`); `parse_smiles` reads `#` (N≡N row for `N#N`, no catalog SMILES uses `#`). Presets `val-pi` (= `baseline` except the name) and `baseline-pre-val` (the pre-fold `baseline`). Fold item `val` (new in `reference/realism.v1.json` with `bond.N-N-triple.{r,D,omega}`; metrics `o3.r_oo`, `o3.theta_ooo`, `nh3.r_nh`, `nh3.theta_hnh`, `n2.r_nn` in `fidelityVal.js`): accept, 0.2121 → 0.0757, 11/11, no budget exceeded ([report](docs/fidelity/val-20261129.md)). Tests: `tests/gen_angles.rs`, `tests/val_pi_gradient.rs`, `alloc.rs`, `catalog_smiles.rs`, `config.rs`, `layout.rs`, `fidelityVal.test.js`. Manifest `allowed_changes` entry `val-pi` (37 baseline cells, all already listed by earlier entries). G43, G45 closed; G41 open for O₂ (N₂ fixed); G42 open (T34). Notes: [physics-val-pi.md](docs/physics-val-pi.md) | current |
| RE 5.37 | `hb-intermol` small-bond-order force scoped (G39), **keep-baseline** (2026-11-29): `KernelConfig.hb_scoped` (`forces.rs` overcoordination force loop): with `hb_intermol` on, the B + B_π < 1e-4 force is kept only for the damped intermolecular H–O pairs and skipped for every other pair, as before 5.31 (maintainer choice: force-only skip, so for those pairs the force is not exactly −∇E, as before 5.31). Preset `hb-scoped` (= `baseline` + `hb_scoped`). Fold item `hb`: keep-baseline, 0.0488 → 0.0501, Baseline_Tests 11/11, no budget exceeded ([report](docs/fidelity/hb-20261129.md)); T5 seed sweep 6/6 (`baseline` 5/6), T21 0/6 (`baseline` 1/6). Re-checks (`.check/t537/`): T24 `knallgas` 4,5,4,6,2,4 (`baseline` 5,5,1,4,5,4), `knallgas_3d_ign` 36,34,25,32,27,35 (`baseline` 30,32,29,36,33,38), both fail; T39 0/6 (D 1.08–1.36e-9), T41 6/6, T44 D_e 21.35 ✓ R_OO 273.74 pm, T45 0/6, T67 0/6; rigid dimer scan unchanged (18.745 kJ/mol at 287.5 pm). Tests: `tests/hb_intermol_gradient.rs` (dimer −∇ΔE under `hb-scoped`, trimer residual bounded; non-H–O B < 1e-4 force zero), `diag_g36.rs` dimer well, `alloc.rs`, `config.rs`. Manifest: 76 new `hb-scoped` cells, no `allowed_changes` entry (no fold) | current |
| RE 5.35 | B-LEPS2 (G38), **keep-baseline pending test redefinition (5.40), fold planned in 5.36** (2026-11-30; maintainer decision 2026-11-30: go conservative, see "Maintainer decision 2026-11-30" under the Phase B checkpoint). Diagnosis of the old 3D-LEPS block (`LepsBlock::Diag`, `qas_sim --leps-block off|grad|nc|nc-ab|nc-bc|all`, `scripts/diag/leps-block.js`, `.check/t535/diag/`): its force is the force of −V_LEPS − V_M(B–C), not of its energy; the non-gradient part drives T5, T9, T29 (its B–C part alone: T5 6/6, T9 4/6, T29 6/6), the energy term with its PE step does nothing (`grad`: T5 0/6, T9 0/6, T29 HCl 2–6, as `off`), and the Path_Profile barriers are the same with or without the block. Preset `leps-cons` (= `baseline` with `KernelConfig.leps_block = Cons`): conservative entrance channel E = K·W·B_AB·B_BC (`physics/leps_cons.rs`, smooth free-valence gates, force −∇E, no PE step), K per triple fitted to the references (`LEPS_CONS_K`): oh_h2 20.45, h_h2 39.96, cl_h2 32.95, h_cl2 7.09, new diagnostic profiles `f_h2` 5.91, `h_f2` 9.49 kJ/mol; o_h2 44.16 unchanged. Fold item `leps`: keep-baseline, Realism_Gain 0.3726 → 0.0625, Baseline_Tests 9/11 (T5 `oh=2 oo=3`, T9 `HF=0 FF=4`), no budget exceeded ([report](docs/fidelity/leps-20261130.md)); T27 ✓ 20.447, T29 ✗ HCl 8–21 (0/6), T24 `knallgas` H₂O 0,1,0,0,0,1, `knallgas_3d_ign` 0,2,0,0,1,1; T5 seed sweep 0/6. A conservative surface cannot keep T5, T9, T29 as defined (the scenes measure the block's energy input). Tests: `path.rs` (ΔF = −∇ΔE along oh_h2/h_h2/cl_h2/h_cl2, barriers), `tests/leps_cons_gradient.rs`, `alloc.rs`, `config.rs`, `args.rs`. Manifest: 76 new `leps-cons` cells, no `allowed_changes` entry (no fold). G38 open. Notes: [physics-leps-cons.md](docs/physics-leps-cons.md) | current |

---

## Ground-Truth Test Suite — Current Status

Source: `node scripts/validate.js --json-out .check/t248/baseline-folded.json`
(config `baseline` after the task 24.8 fold of `water-fix-3`), 2026-11-23:
**gates 15/15, targets 11/16**. The pre-fold `baseline` (now preset
`baseline-pre-wf3`) had gates 14/15 (T3 ✗ `D_e=78.71`), targets 8/16
(`.check/t245/baseline.json`). SEEDS is opt-in
(`node scripts/validate.js SEEDS`) and is not in the default run; its row
is from a separate pre-fold run. The Phase A rows (T24 `knallgas_3d_ign`,
T27–T41, T66, and the T18 report) are the latest run recorded by each
realism-expansion task (3.2–3.21), not one combined run.

**Task 5.28 (2026-11-27).** The rows of the Phase A tests deferred at
checkpoint 4 (T12, T18, T24, T27, T28, T30–T34, T37–T39, T41, T66) lead with
the re-run under the folded `baseline` (`coul-dsf`, task 5.27) and under
`polar-1` (`.check/t528/`); the older text in each row is the checkpoint-4
result, which is `baseline-pre-b`. The other rows were not re-run and are
from before the 5.27 fold. Gate_Tests under the folded `baseline`
(`node scripts/validate.js --gates-only`, `.check/t528/gates.out`): 15/15,
T1 ke=1.47, T5 `oh=11 oo=1 hh=3`, T7 106.9° σ 2.9°, T8 H 1.13× O 0.88×,
T9 HF=3 FF=0, P3/P4 38 scenes mismatched=0.

Gate_Tests must pass on every kernel change. T5 was the accepted known
failure (`oh=3 oo=3 hh=0` earlier); it passes on the folded `baseline`
(`oh=13 oo=1 hh=2`). Target_Tests are reported but do not fail the run.

| Id | Name | Class | Latest | Metric | Expected |
|---|---|---|---|---|---|
| T1 | water-stable-298K | gate | ✓ | bonds=30 ke=1.72 break=false | bonds=30 ke<2 break=false |
| T2 | water-stable-600K | gate | ✓ | bonds=30 ke=1.27 | bonds>=25 ke<4 |
| T3 | oh-bond-energetics (`qas_sim --pair-profile H,O`, no simulation) | gate | ✓ (was ✗) | D_e=486.73kJ/mol r_e=96.0pm pe_well=487.09kJ/mol (pre-fold D_e=78.71) | D_e 461.74–512.44 kJ/mol (`bond.H-O.D` 487.09 D_e_mean), r_e 90.94–100.62 pm (`h2o.r_oh` 95.78) (definition update 2026-11-23, see Approved Threshold Updates) |
| T4 | knallgas-prespark | gate | ✓ | bonds=12 break=false | bonds=12 break=false |
| T5 | knallgas-reaction | gate | ✓ (was ✗ known) | oh=13 oo=1 hh=2 | oh>=4 oo<=2 (loose: counts bonds, not molecules; passing it does not show water forms, see T24) |
| T6 | ar-inertness (`argon_water`, Matrix_Sweep) | gate | ✓ | ar_bonds=0 | ar_bonds == 0 |
| T7 | water-angle | gate | ✓ | mean=101.1° σ=21.2° | 100–109° σ<25° |
| T8 | ke-equipartition | gate | ✓ | H=1.26× O=0.97× | 0.7–1.5× each |
| T9 | h2f2-reaction | gate | ✓ | HF=2 FF=1 | HF>=2 FF<=2 |
| T10 | ch4-geometry | gate | ✓ | mean=109.2° σ=6.9° | 105–114° σ<25° |
| T11 | peroxide-stable | gate | ✓ | OO=6 HO=12 | OO=6 HO>=9 at 220K |
| P1 | experiments-have-scenes | gate | ✓ | missing=0 | 0 ids missing from Scene_Catalog |
| P2 | scenes-have-experiments | gate | ✓ | missing=0 | 0 ids missing from Experiment_Catalog |
| P3 | wasm-cli-init-parity | gate | ✓ | scenes=28 mismatched=0 | bitwise equal for every scene |
| P4 | wasm-cli-run-parity | gate | ✓ | scenes=28 mismatched=0 | state hash equal for every scene |
| T12 | peroxide-oo-break | target | ✗ (`baseline`, `polar-1`; task 5.28) | oo_broken=0 under `baseline`, `polar-1` and `baseline-pre-b` | oo_broken >= 1 |
| T13 | nacl-dissolve | target | ✓ | d0_pm=101.98 d_final_pm=198.112 | d_final_pm > d0_pm |
| T14 | argon-condense-77K | target | ✓ | nn0_pm=470.52 nn_final_pm=463.265 | nn_final_pm < nn0_pm |
| T15 | energy-conservation | target | ✓ | etot_drift_max=1.5e-5 (pre-fold 0.008) | etot_drift_max <= 0.02 |
| T16 | thermostat-mean-T | target | ✓ | t_mean_k=304.576 rel_err=0.022 | 253.3–342.7 K (±15% of 298) |
| T17 | methane-burn | target | ✓ | co_formed=8 oh_formed=1 | co_formed >= 1 |
| T18 | neutralization-water | target | ✗ (`baseline`, `polar-1`; task 5.28) | task 5.28: h2o=0 under `baseline` (final H3O:0 HO:1 H2O:0, unchanged) and `polar-1` (H3O:0 HO:0 H2O:0). Earlier: h2o=0; no-H₂O report (Req 14.4, realism-expansion task 3.8, baseline): final H3O:0 HO:1 H2O:0 (products ClNa 1, H 1, HO 1: HCl gives its H away as an atom, OH⁻ stays) | h2o >= 1; H3O, HO, H2O reported when no H₂O forms |
| T19 | sodium-water | target | ✓ (was ✗) | nao_bonds=2 | nao_bonds >= 1 |
| T20 | hf-water | target | ✓ | hf_bonds=1 ho_bonds=4 max_h_per_f=1 | max_h_per_f <= 1 |
| T21 | knallgas-complete | target | ✗ | oh_bonds=13 | oh_bonds == 8 |
| T22 | water-bench | target | ✓ | mean_ms=0.406 p95_ms=0.454 | mean_ms <= 4 |
| T23 | water-geometry | target | ✓ (was ✗) | r_oh_pm=97.152 (err 0.014) θ=105.963° (err 0.014) | r_oh 95.78±0.05 pm, θ 104.48±0.1° (err ≤ unc + 5%) |
| T24 | water-formation (`knallgas` and `knallgas_3d_ign` seeds +0..+5, Matrix_Sweep; `knallgas_3d` dropped by the `definition` update approved 2026-11-24) | target | ✗ (`baseline`: `knallgas` ✗ seed +0, `knallgas_3d_ign` ✗; `polar-1`: `knallgas` ✓, `knallgas_3d_ign` ✗; task 5.28) | task 5.28 `baseline`: H2O `knallgas` 3,7,5,4,5,6 (seed +0 3 < 4), `knallgas_3d_ign` 28,33,28,29,28,29 (1/6); `polar-1`: `knallgas` 4,4,6,4,6,5 (6/6), `knallgas_3d_ign` 17,29,26,27,27,31 (0/6). Checkpoint 4 (`baseline-pre-b`): H2O `knallgas` 5,5,4,6,5,5 (pre-fold 0 on every seed); `knallgas_3d` 15,15,13,17,14,16 (need 32; last result before the row was dropped); `knallgas_3d_ign` 28,29,33,31,32,31 (need 32, realism-expansion task 3.4); seed +0 products H2:2 H2O:5 HO:1 HO2:1 | `products` H2O >= 50% of min(H/2, O) on every seed (`knallgas` 4, `knallgas_3d_ign` 32), 3000 frames after the ignition |
| T25 | knallgas3d-bench (`knallgas_3d 200 --spark --bench`) | target | ✓ | mean_ms=2.741 p95_ms=2.977 | mean_ms <= 8 |
| T26 | water-oh-onset (`water_cluster 2000 --bath T --events`, T = 500…3500 K; the former T3) | target | ✓ (was ✗) | first_break=none (pre-fold 1500K) | first `H-O` break 4786–9376 K, or none ≤ 3500 K (Arrhenius, see T3/T26 below) |
| T27 | oh-h2-barrier (`--path-profile oh_h2 --config <ctx.config>`; realism-expansion tasks 3.2, 3.21) | target | ✗ (`baseline`, `polar-1`, so-quench) | task 5.28: `oh_h2` barrier 28.005 kJ/mol under `baseline`, 27.998 under `polar-1`; checkpoint 4: `oh_h2` barrier 27.998 kJ/mol under `baseline` (now `baseline-pre-b`; 1 unconverged point); under `so-quench` T27 reads `barrier_nr_kj` = 27.982 (full `barrier_kj` 28.81, `reaction_nr_kj` −93.40) | `rxn.oh_h2.barrier` 20.5 ± 1.865 kJ/mol (REF1, non-relativistic barrier: `barrier_nr_kj` when printed, else `barrier_kj`, Req 11.2, 39.11) |
| T28 | methane-combustion (`methane_burn_3d` seeds +0..+5, 20000 frames, Matrix_Sweep; realism-expansion task 3.6) | target | ✗ (`baseline`, task 5.32) | task 5.32 `baseline` (= `val-pi`, [report](docs/fidelity/val-20261129.md)), per seed (CO2/H2O/CO/CH4): 0/0/0/24, 0/0/0/24, 0/0/0/23, 0/0/0/24, 0/1/0/21, 0/0/0/24 (`baseline-pre-val` 0/0/0/24, 22, 23, 24, 23, 24): no change. task 5.28: CO2 0 and H2O 0 on every seed under `baseline` (CH4 24,23,23,23,22,22) and `polar-1` (CH4 23,21,22,21,23,22). Checkpoint 4 (`baseline-pre-b`), per seed (CO2/H2O/CO/CH4): 0/0/0/24, 0/0/0/24, 0/0/0/24, 0/0/0/24, 0/0/0/23, 0/0/0/22; t_mean_k ≈ 1660, t_final_k 1447–1640; leftover O2 25–34 plus O4/O6 clusters, seed +4 CH3O2, HO2, seed +5 CH2O2, CH3O4, HO2, H2; ≈ 2.4 min wall for the 6 cells | `products` CO2 >= 12 and H2O >= 24 on every seed (50 % of 24 and 48), CO and CH4 reported |
| T29 | h2-cl2-chain (`h2_cl2` seeds +0..+5, 20000 frames, Matrix_Sweep; realism-expansion task 3.7) | target | ✓ (baseline) | per seed (HCl/H2/Cl2, chain = HCl per photolysed Cl₂): 40/6/9 5.0, 48/2/5 6.0, 44/4/7 5.5, 50/1/4 6.25, 46/8/8 5.75, 44/8/9 5.5 (mean chain 5.67); reported, not gating: `cl_h2` barrier 81.12 kJ/mol (3 unconverged points) vs 32.89 ± 5.154 ✗, `h_cl2` 39.49 vs 7.11 ± 1.196 ✗; ≈ 56 s wall for the 6 cells and 2 Path_Profiles | `products` HCl >= 32 on every seed (50 % of 64); chain length and the `cl_h2`/`h_cl2` barriers reported (Req 13.4, 13.5) |
| T30 | acid–base neutralization (`neutralization_3d`: 4 H₃O⁺ + 4 OH⁻ + 120 H₂O, 1564 pm, 298 K, seeds +0..+5, 20000 frames, Matrix_Sweep with `traj`/`bond_list` detail; realism-expansion task 3.8) | target | ✗ (`baseline`, `polar-1`; task 5.28) | task 5.28 `baseline`: converted 1,2,0,2,2,2 of 4 (final H3O/HO 3/3, 2/2, 4/4, 2/2, 2/2, 2/2, no H2O2); `polar-1`: 0 of 4, not measurable as defined (SQE overwrites the −1.33 marker charge, so 2–3 OH⁻ are found at load). Checkpoint 4 (`baseline-pre-b`): OH⁻ converted per seed (an OH⁻ is its O with fixed charge −1.33, converted when that O ends in an H2O fragment): 1, 2, 0, 0, 2, 1 of 4; final H3O/HO/H2O 3/3/122, 2/2/124, 4/0/120, 4/2/120, 2/2/124, 3/3/122; seeds +2 and +3 bond OH⁻ pairs into H2O2 (2 and 1), every other unconverted OH⁻ stays HO; t_mean 298.0–298.4 K; ≈ 9.5 min wall for the 6 cells (28.4 ms/frame) | ≥ 90 % of the 4 OH⁻ in H2O on every seed, rounded up to whole ions: ceil(0.9·4) = 4 (Req 14.3) |
| T31 | NaCl dissolution (`nacl_dissolve_3d`: 4×4×1 rock-salt sheet, 8 Na⁺ +1 / 8 Cl⁻ −1 at 282 pm, + 120 H₂O, 1600 pm, 298 K, γ 0.05, seeds +0..+5, 40000 frames, Matrix_Sweep with `traj:1000`; realism-expansion task 3.9) | target | ✗ (`baseline`, `polar-1`; task 5.28) | task 5.28 `baseline` (left, r_NaO, n_hyd): +0 1/8 277.3 pm 5.98, +1 1/8 279.1 5.98, +2 2/8 283.8 5.64, +3 1/8 281.5 4.61, +4 2/8 281.1 6.34, +5 2/8 277.8 5.84 (n_hyd in band on 6/6, r_NaO out on 6/6); `polar-1` (QEq fallback): 0/8 left, r_NaO 346.7–382.4 pm, n_hyd 2.25–4.24. Checkpoint 4 (`baseline-pre-b`), per seed (left = Na⁺ with no Cl within 350 pm at frame 40000; r_NaO = Na–O Partial_RDF first peak, 5 pm bins, frames 20000–40000; n_hyd = Na–O coordination number to the first minimum, mean over all 8 Na⁺): +0 0/8 312.1 pm 1.11, +1 0/8 313.9 pm 1.97, +2 0/8 305.9 pm 0.99, +3 0/8 379.6 pm 3.96, +4 0/8 317.9 pm 1.52, +5 0/8 302.1 pm 0.70; the sheet contracts to bonded Na–Cl clusters (Na–Cl ≈ 230–260 pm, products e.g. Cl4Na3 + Cl2Na3 + Cl2Na2, seed +3 one Cl8Na8) and no water O comes closer than 273 pm to a Na⁺ (Phase B: Coulomb falls off as 1/r³ under G16); t_mean 298.1–298.3 K; 26 ms/frame, ≈ 17.4 min wall for the 6 cells | r_NaO in 243 ± 14.15 pm (`na_aq.r_nao`) and n_hyd in 6 ± 1.7 (`na_aq.n_hyd`) on every seed, Reference_Tolerance; left reported (Req 15.2) |
| T32 | CaF₂ precipitation vs NaCl control (`caf2_precipitate`: 8 Ca²⁺ +2 + 16 F⁻ −1 + 120 H₂O; `caf2_control`: 8 Na⁺ +1 + 8 Cl⁻ −1 + 120 H₂O; both dispersed by `slab_fill` with an empty sheet, ≥ 190 pm between molecules, 1564 pm, 298 K, γ 0.05, seeds +0..+5, 20000 frames, Matrix_Sweep with `traj:1000`; realism-expansion task 3.10) | target | ✗ (`baseline` 4/6 seeds, `polar-1` 0/6; task 5.28) | task 5.28 `baseline` (f_CaF/f_NaCl diff): +0 0.807/0.500 +0.307, +1 0.750/0.625 +0.125, +2 0.875/0.375 +0.500, +3 0.739/0.375 +0.364, +4 0.625/0.375 +0.250, +5 0.864/0.375 +0.489; `polar-1` (QEq fallback): diff −0.284, +0.080, −0.216, −0.273, −0.125, −0.102. Checkpoint 4 (`baseline-pre-b`), per seed offset (f_CaF = Ca²⁺ with ≥ 2 F⁻ within 300 pm, f_NaCl = Na⁺ with ≥ 1 Cl⁻ within 350 pm, both mean over traj frames 10000–20000; diff = f_CaF − f_NaCl): +0 0.364/0.625 −0.261, +1 0.409/0.625 −0.216, +2 0.295/0.375 −0.080, +3 0.239/0.625 −0.386, +4 0.477/0.625 −0.148, +5 0.318/0.375 −0.057; Ca–F contacts sit at 128–155 pm, the placeholder Ca–F pair row (310 kJ/mol, r0 135 pm, α 1.8; CaF₂ Ca–F is 236 pm), mostly one F⁻ per Ca²⁺, and Ca²⁺ keeps 0.4–1.0 water O within 300 pm; F⁻ also bond to each other (1–4 F–F < 200 pm, F2 products) and to H (HF); the control keeps 3–5 of 8 Na⁺ in Na–Cl contact at 222–274 pm (gas-phase Na–Cl Morse, 412 kJ/mol at 236 pm), so it is not a dispersed reference (Phase B: charge-blind Morse pairs and 1/r³ Coulomb under G16); t_mean 298.9–300.3 K; 39–40 ms/frame, ≈ 14 min wall for the 12 cells in parallel | f_CaF − f_NaCl >= 0.3 on every seed, rows paired by seed offset (Req 15.4) |
| T33 | hot H₂O₂ decomposition rate (`peroxide_hot_3d`: 32 H₂O₂, peroxide_decomp molecule model with O–O D_e 146 kJ/mol, 2400 pm, 2300 K bath from design D5, γ 0.005, no ignition, seeds +0..+5, 6000 frames = 9 ps, Matrix_Sweep; realism-expansion task 3.11) | target | ✗ (`baseline` 1/6, `polar-1` 0/6; task 5.28) | task 5.28 `baseline` (survivors, k/k_ref, O₂): +0 20 1.06 0, +1 17 1.43 1, +2 21 0.95 0, +3 20 1.06 0, +4 21 0.95 0, +5 24 0.65 0 (rate in band 6/6, O₂ ≥ 1 on +1 only); `polar-1`: 32/32 survive on every seed, k = 0. Checkpoint 4 (`baseline-pre-b`), per seed (H₂O₂ survivors/32 from Product_Counts; k = ln(32/n_T)/9 ps from `firstOrderFromSurvival`, Garwood 95 % CI; k/k_ref; H₂O; O₂): +0 23 3.67e10 [1.53e10, 8.48e10] 0.74 H₂O 2 O₂ 0, +1 19 5.79e10 1.18 H₂O 5 O₂ 2, +2 15 8.42e10 1.71 H₂O 6 O₂ 2, +3 23 3.67e10 0.74 H₂O 1 O₂ 0, +4 23 3.67e10 0.74 H₂O 1 O₂ 0, +5 23 3.67e10 0.74 H₂O 2 O₂ 1; the rate passes on all 6 seeds, O₂ ≥ 1 fails on +0, +3, +4 (the chain stops at OH: 13–20 HO and 1–2 HO₂ left, OH + H₂O₂ → H₂O + HO₂ and HO₂ + OH → H₂O + O₂ too slow in 9 ps); D5: N_exp = 32·k(T)·9 ps ≥ 10 needs T ≥ 2240 K, above the Troe form's 500–1500 K range (1500 K gives 0.033 events), so k_ref = 4.93e10 s⁻¹ is the form extrapolated to 2300 K (N_exp 14.2, 11.5 with depletion); t_mean 2278–2324 K; 1.8 ms/frame, ≈ 12 s wall for the 6 cells in parallel | k within ×/÷3 of `rxn.h2o2.k_inf` at 2300 K (Rate_Tolerance, extrapolated) and O₂ ≥ 1 on every seed (Req 16.3); T12 unchanged (Req 16.1) |
| T34 | ozone formation and geometry (`ozone`: 64 O₂, O=O D_e 498 kJ/mol, 2400 pm, 298 K, γ 0.05, Photolysis of 8 O₂ at frame 10 with 984 kJ/mol = Lyman-α 121.6 nm, seeds +0..+5, 6000 frames, Matrix_Sweep with `traj:6000`/`bond_list`; realism-expansion task 3.12) | target | ✗ (`baseline`, task 5.32) | task 5.32 `baseline` (= `val-pi`, [report](docs/fidelity/val-20261129.md)), per seed (O₃, r_OO, θ_OOO, O4): +0 3 148.8 pm 128.5° O4 5, +1 1 148.5 114.9° O4 2, +2 1 155.0 60.0° O4 7, +3 2 155.2 72.5° O4 11, +4 0 (O4 6), +5 5 150.9 119.5° O4 4; open O₃ on 3/6 seeds (generated angle terms), r_OO fails 6/6 (pooled 151.5 pm, θ 98.0°; `baseline-pre-val` 153.8 pm, 60.0°), O₃ ≥ 1 fails on +4; O₄–O₁₇ clusters remain (G41, G42). task 5.28: identical under `baseline` and `polar-1` to the values below (no charges in `ozone`). Checkpoint 4 (`baseline-pre-b`), per seed (O₃ = final `O3` Product_Count; r_OO, θ_OOO = mean O–O length and O–O–O angle over the 3-O fragments of the final `bond_list`; O₂ left): +0 4 153.4 pm 60.0° O₂ 18, +1 1 153.8 pm 60.0° O₂ 14, +2 4 153.5 pm 60.0° O₂ 17, +3 2 155.2 pm 60.0° O₂ 10, +4 2 154.5 pm 60.0° O₂ 18, +5 5 153.5 pm 60.0° O₂ 15; O₃ ≥ 1 passes on all 6 seeds, geometry fails on all 6: every O₃ is a ring (three O–O bonds at 153–155 pm, equilateral), never the bent open form, because the bond-order O valence lets each O hold two single-length O–O bonds; the O₂ also aggregate thermally with or without photolysis into even O₄–O₁₆ chains/clusters (inter-O₂ O–O ≈ 170–181 pm next to 117–126 pm O=O; other products e.g. O4 5–9, O6 2–5, O8 1–3, O10–O16 1–2, odd O5/O7/O9 and 1–3 free O from the photolysis), the O₄/O₆ finding of earlier tasks; photon sweep (O at frame 40, O₃ at 6000, 6 seeds): 600 kJ/mol (199 nm) breaks no O₂ at γ 0.05, 700 (171 nm) 0–4 O and no O₃, 800 (150 nm) O₃ on 2/6, 920 (130 nm) O₃ 1–3 on 6/6, 984 O₃ 1–5 on 6/6; t_mean 306–307 K; 2.0–2.2 ms/frame, ≈ 13 s wall for the 6 cells in parallel | O₃ ≥ 1 on every seed (Req 17.2) and, when an O₃ exists, r_OO in 127.17 ± 6.97 pm (`o3.r_oo`) and θ_OOO in 116.8 ± 5.94° (`o3.theta_ooo`), Reference_Tolerance (Req 17.3) |
| T35 | ammonia geometry and intactness (`ammonia_gas`: 32 NH₃, pair-table N–H 391 kJ/mol at r0 101 pm, SMILES-seeded H–N–H angle terms at the `uff_angle` 109.5° (only O has its own 104.5°), no partial charges, 2400 pm, 298 K, γ 0.05, no ignition, seeds +0..+5, 500 frames, Matrix_Sweep with `traj:50`/`bond_list`; realism-expansion task 3.13) | target | ✓ (baseline) | task 5.32 `baseline` (= `val-pi`, [report](docs/fidelity/val-20261129.md); r_NH, θ_HNH): +0 101.74 pm 108.76°, +1 101.74 108.63°, +2 101.75 108.70°, +3 101.69 109.01°, +4 101.88 108.47°, +5 101.76 108.75°; 32/32 intact, broken H-N 0 on every seed; θ₀ is now N 106.7° (G45 closed), θ_HNH 1.8–2.3° above the reference. Before (`baseline-pre-val`): per seed (NH₃ = one-N three-H fragments of the final `bond_list`; r_NH, θ_HNH = mean N–H length and H–N–H angle over those fragments, traj frames 50–500, 960 lengths and 960 angles each): +0 32/32 101.47 pm 110.94°, +1 32/32 101.45 pm 111.11°, +2 32/32 101.47 pm 110.98°, +3 32/32 101.44 pm 111.34°, +4 32/32 101.64 pm 110.66°, +5 32/32 101.46 pm 111.29°; broken.H-N 0 and formed.H-N 0 on every seed, no other product; θ_HNH sits 4.0–4.7° above the reference and 1.2–1.8° above the seeded 109.5° target, inside the band but within 0.8–1.5° of its upper edge (the seeded angle is the tetrahedral default, not 106.67°); t_mean 295–300 K; ≈ 1.1 ms/frame, ≈ 4.6 s wall for T35 + T36 (12 cells in parallel) | all 32 NH₃ intact and broken H-N = 0, r_NH in 101.2 ± 5.56 pm (`nh3.r_nh`) and θ_HNH in 106.67 ± 5.43° (`nh3.theta_hnh`) on every seed, Reference_Tolerance (Req 18.2) |
| T36 | N₂ + H₂ unreactive at 298 K (`n2_h2`: 16 N₂ + 48 H₂, N₂ seeded as a single N–N with D_e 941.2 kJ/mol = D_0(N₂) from ATcT at the pair-table r0 145 pm / α 2.1, since `parse_smiles` has no `#` and the N–N row is the 163 kJ/mol hydrazine bond; H₂ 432 kJ/mol; 2400 pm, 298 K, γ 0.05, no ignition, seeds +0..+5, 3000 frames, Matrix_Sweep; realism-expansion task 3.13) | target | ✓ (baseline) | task 5.32 `baseline` (= `val-pi`, [report](docs/fidelity/val-20261129.md)): broken.N-N 0, formed.H-N 0 on every seed; formed.N-N 0,0,0,0,0,1, N2 16,16,16,16,16,14, N4 1 on +5 only; broken.H-H 0, H2 48; N₂ is the N≡N blend (no seed; mean N–N 109.89 pm vs r_e 109.768); T_mean 311–312 K. Before (`baseline-pre-val`): per seed (reporter cumulative transitions; final products): +0 broken.N-N 0 formed.H-N 0, formed.N-N 8, N2 12 H2 48 N4 2; +1 0/0, 8, N2 12 N4 2; +2 0/0, 4, N2 14 N4 1; +3 0/0, 12, N2 9 N4 2 N6 1; +4 0/0, 16, N2 8 N4 4; +5 0/0, 18, N2 6 N4 5; broken.H-H 0 and H2 48 on every seed; N₂ also aggregates into N₄/N₆ clusters (inter-N₂ N–N on the 163 kJ/mol pair row), as O₂ does into O₄ in T34: under baseline the valence count uses the σ bond order (no `valence_pi`), and the seeded N₂ sits at 145 pm, where the π order is 0.16, so each N looks two bonds short of its valence 3; the pair-table N–N (no 941.2 seed) also keeps N₂ intact on the default seed (N2 12 N4 2); t_mean 302–305 K; ≈ 1.1 ms/frame | broken N-N = 0 and formed H-N = 0 on every seed over 3000 frames (Req 18.4) |
| T37 | liquid argon structure, pressure, diffusion (`argon_liquid`: 256 Ar at the Yarnell 85 K saturated-liquid density 0.02125 Å⁻³, L = (256/n)^(1/3) = 2292.4 pm periodic cube, 2 cells/axis, laid out by `slab_fill` with an empty sheet (random sequential addition, ≥ 300 pm apart); 85 K, γ 0.01, no ignition, seeds +0..+5, 2000 + 6000 frames, Matrix_Sweep with `traj:100`, per-frame `--obs` on stdout (`output` detail), `obs_window` [2000, 8000]; realism-expansion task 3.14) | target | ✗ (`baseline`, `polar-1`; task 5.28) | task 5.28: identical under `baseline` and `polar-1` to the values below (Ar carries no charge and G15 was not folded). Checkpoint 4 (`baseline-pre-b`), per seed over frames 2000–8000 (r_peak = fitted Ar–Ar g(r) first peak, 2 pm bins, 61 snapshots; P = 10-block average of per-frame P_bar ± SE; D = multi-origin MSD slope of the unwrapped snapshots): +0 305.2 pm (g_max 1.15) −274.6 ± 46.9 bar 1.97e-9 m²/s, +1 279.1 (1.02) −174.2 ± 52.2 1.93e-9, +2 281.1 (1.07) −312.5 ± 34.0 1.96e-9, +3 287.1 (1.06) −315.3 ± 66.9 1.86e-9, +4 291.3 (1.04) −170.9 ± 61.9 1.84e-9, +5 288.8 (1.11) −173.7 ± 63.0 1.81e-9; r_peak and P fail on every seed, D inside the band on +0..+2 only and only by coincidence: T_mean is 237–271 K against the 85 K bath (T_final 134–405 K, E_tot drift 12–15). Cause G15: Ar–Ar is LJ only (`LegacyLB` σ 188 pm, ε 1.0 kJ/mol, noble, no Morse), and with the inverted LJ sign the tail between 2^{1/6}σ = 211 pm and 3.5σ repels while the core attracts behind a 1 kJ/mol barrier, so there is no liquid: atoms pair up inside 211 pm (final frame: 14–28 pairs at 120–220 pm, the 0.7σ = 132 pm flat-force region), the released core energy heats the box faster than γ 0.01 removes it, and the pair forces make P negative; g(r) has no 370 pm shell (g_max ≈ 1.0–1.15 near 280–305 pm); ≈ 5.3 ms/frame alone (13 ms with 18 cells on 12 threads) | r_peak in 370.7 ± 21.93 pm (`ar_l.rdf_peak`), P in 0.789 ± 0.0398 bar (`ar_l.p_sat`), D in 2.07e-9 ± 1.64e-10 m²/s (`ar_l.self_diffusion`) on every seed, Reference_Tolerance (Req 19.3) |
| T38 | argon condensation and vapour (`argon_phase`: 256 Ar in a 6400 pm periodic cube, 0.98 nm⁻³, 8 cells/axis, same layout rule as `argon_liquid`; scene bath 60 K and bath axis 150 K, γ 0.05, no ignition, seeds +0..+5, 100000 frames = 150 ps, Matrix_Sweep with `traj:10000`; realism-expansion task 3.14) | target | ✗ (`baseline`, `polar-1`; 150 K half ✓; task 5.28) | task 5.28: identical under `baseline` and `polar-1` to the values below. Checkpoint 4 (`baseline-pre-b`): fraction of Ar in distance clusters of ≥ 10 atoms (link r ≤ 1.2·2^{1/6}·σ = 253.2 pm, σ_ArAr 188 pm), mean over frames 50000–100000 (6 snapshots), per seed 60 K / 150 K: 0.000 / 0.000 on all 6 seeds (largest final cluster 2–3 at 60 K, 3–4 at 150 K); the 150 K half passes only because nothing clusters at either temperature. The bath does not hold: T_mean 182–281 K at 60 K and 865–975 K at 150 K (T_final up to 1584 K, E_tot drift 530–4860), P −230 to −1518 bar. Cause G15, as T37: Ar–Ar attraction is only the inverted LJ core, so atoms that cross the 1 kJ/mol barrier collapse into dimers at 120–140 pm (≈ 0.7σ, the flat-force region; final frame 8–13 dimers at 60 K and 40–49 at 150 K) and each collapse heats the gas, which makes more collapses; no van der Waals condensation is possible until G15 is fixed. Diagnostic (seed default, bath 150 K, 20000 frames, both argon scenes): `noble-wall` stops the collapse (0 pairs < 211 pm, T_mean 151 K, P +21.7 bar gas / +1919 bar at liquid density) but leaves Ar–Ar purely repulsive, so it cannot condense either; `uff-geometric` collapses more (49 pairs, T_mean 375 K; the liquid box runs away to 77 000 K); ≈ 1.0 ms/frame alone (1.8–2.5 ms with 18 cells on 12 threads); T37 + T38 together 4 min 49 s wall | fraction > 0.5 on every seed at 60 K (Req 19.5) and < 0.1 on every seed at 150 K (Req 19.6); T6 stays a Gate_Test (Req 19.1) |
| T39 | liquid water structure, density, diffusion (`water_liquid`: 128 H₂O, 1564 pm periodic cube, 298 K, γ 0.05, seeds +0..+5 = 8..13, 1000 + 5000 frames, Matrix_Sweep with `traj:100`, per-frame `--obs` on stdout (`output` detail), `obs_window` [1000, 6000]; realism-expansion task 3.16) | target | ✗ (`baseline`, task 5.31: D) | task 5.31 `baseline` (= `hb-intermol`, [hb report](docs/fidelity/hb-20261128.md); r_peak, g_max, D, P): 8 282.9 pm 3.91 1.041e-9 659 bar, 9 280.8 3.90 1.056e-9 552, 10 279.3 4.16 1.448e-9 399, 11 279.6 3.94 1.341e-9 433, 12 281.0 3.94 1.033e-9 568, 13 281.3 3.95 1.222e-9 348 (r_peak in band 6/6; D out 6/6). Task 5.28 `baseline` (now `baseline-pre-hb`; r_peak, g_max, D, P): 8 294.3 pm 2.58 1.19e-9 2695 bar, 9 263.9 1.04 1.37e-9 2609, 10 298.9 2.63 1.29e-9 2578, 11 289.1 2.60 1.33e-9 2702, 12 298.5 2.71 1.21e-9 2318, 13 294.9 2.74 1.29e-9 2416 (r_peak out on 9, 10, 12; D out on 6/6; ρ 1000.9 by construction); `polar-1`: r_peak 301.1, 295.0, 300.8, 295.2, 297.0, 296.5 pm (out on 4/6), D 1.18–1.45e-9 (6/6 out), P 5068–5519 bar. Checkpoint 4 (`baseline-pre-b`), per seed over frames 1000–6000 (r_peak = fitted O–O g(r) first peak, 2 pm bins, 51 snapshots; ρ = final-frame intact H₂O × 18.015 g/mol / (N_A L³); D = multi-origin O MSD slope of the unwrapped snapshots; P = 10-block average of the virial P_bar, reported, not gated): 8 305.2 pm (g_max 1.99) 1000.9 kg/m³ 1.19e-9 m²/s P 7769 ± 103 bar, 9 296.3 (1.98) 1000.9 1.21e-9 7788 ± 98, 10 298.5 (2.01) 1000.9 1.58e-9 7795 ± 125, 11 302.9 (1.95) 1000.9 1.29e-9 7809 ± 78, 12 290.9 (1.85) 1000.9 1.24e-9 7696 ± 87, 13 299.1 (1.97) 1000.9 1.23e-9 7847 ± 90; T_mean 297.7–299.5 K, all 128 H₂O intact. r_peak fails on 5/6 seeds (seed 12 inside by 5 pm), D fails on 6/6 (52–69 % of the reference), ρ passes on 6/6 by construction: the kernel has no barostat, so ρ is the scene's fixed density, and P ≈ 7800 bar against the 1 bar reference state says it is not the model's 1-bar density (G40). The peak at 291–305 pm matches the task 3.15 G36 sweep (`baseline` 297.5 pm over 42 snapshots): `overcoord_linear` cancels the H···O attraction (G36 diagnosis, G39), so the first shell is packed, not H-bonded, and the missing cohesion leaves P in the thousands of bar (G40); ≈ 24 ms/frame alone | r_peak in 280 ± 16 pm (`water.rdf_oo_peak`), ρ in 997.05 ± 49.85 kg/m³ (`water.density`), D in 2.299e-9 ± 1.35e-10 m²/s (`water.self_diffusion`) on every seed, Reference_Tolerance (Req 20.1) |
| T40 | water vapour stays unclustered (`water_vapor`: 64 H₂O with `water_liquid` charges in a 12000 pm periodic cube, 15 cells/axis, 1.108 kg/m³ = 81 % of the IAPWS-95 saturated vapour density at 400 K (1.369 kg/m³), laid out by `slab_fill` with an empty sheet (≥ 300 pm apart); 400 K, γ 0.05, no ignition, seeds +0..+5 = 40..45, 6000 frames = 9 ps, Matrix_Sweep with `traj:500`; realism-expansion task 3.16) | target | ✓ (baseline) | fraction of H₂O in Luzar–Chandler H-bonded clusters of ≥ 3 molecules, maximum over the 13 snapshots (frames 0–6000): 0.000 on all 6 seeds (largest cluster ever seen 1, 2, 1, 1, 1, 1); T_mean 401.2–401.3 K. Passes with margin, but weakly informative while G39 holds: under `baseline` the H-bond has no well, so the gas has no reason to cluster; ≈ 3.7 ms/frame alone | fraction < 0.2 at every snapshot on every seed (Req 20.4) |
| T41 | liquid water H-bond network (`water_liquid` as T39, seeds 8..13, 6000 frames, Matrix_Sweep with `traj:500`; realism-expansion task 3.16) | target | ✓ (`baseline`, task 5.31) | task 5.31 `baseline` (= `hb-intermol`, [hb report](docs/fidelity/hb-20261128.md); largest, min, H-bonds/molecule): 8 0.947 0.859 2.51, 9 0.948 0.922 2.51, 10 0.965 0.930 2.47, 11 0.963 0.930 2.54, 12 0.948 0.891 2.50, 13 0.955 0.898 2.49 (6/6 pass); `hb-intermol-lj` 0.952–0.972 (6/6). Task 5.28 `baseline` (now `baseline-pre-hb`; largest, min, H-bonds/molecule): 8 0.741 0.625 1.83, 9 0.784 0.672 1.89, 10 0.770 0.688 1.85, 11 0.755 0.359 1.87, 12 0.831 0.688 1.94, 13 0.793 0.664 1.87; `polar-1`: largest 0.318–0.399, 1.41–1.49 H-bonds/molecule. Checkpoint 4 (`baseline-pre-b`): fraction of H₂O in the largest Luzar–Chandler H-bonded cluster (R_OO < 350 pm, β < 30°), mean over the 11 snapshots of frames 1000–6000 (minimum snapshot; mean H-bonds per molecule): 8 0.165 (0.078; 1.21), 9 0.112 (0.063; 1.08), 10 0.144 (0.063; 1.11), 11 0.158 (0.070; 1.13), 12 0.109 (0.047; 1.04), 13 0.157 (0.086; 1.17); fails on 6/6. About 1.1 H-bonds per molecule against ≈ 3.6 for real water with this criterion (design D25), so the network breaks into small clusters (mean largest cluster 14–21 of 128 molecules). Same cause as T39's peak: G39 (the H···O contact feeds the overcoordination sum, the linear dimer has no well under `baseline`, task 3.15 G36 diagnosis). T39 + T40 + T41 together 4 min 47 s wall (18 cells on 12 threads) | fraction > 0.9 on every seed (Req 20.5) |
| T66 | spin–orbit barriers vs REF2 (`--path-profile oh_h2/cl_h2/o_h2 --config so-quench`, always `so-quench` regardless of `--config`; realism-expansion task 3.21) | target | ✗ (so-quench; task 5.28 re-run identical) | task 5.28: identical to the values below under `--config baseline` and `--config polar-1` (T66 always runs `so-quench`). Full barrier / reaction energy (kJ/mol), `_nr` values, S at the barrier: `oh_h2` 28.81 / −92.57 (nr 27.98 / −93.40), S O0.atom 0, O0.oh 0, 1 unconverged ✗✗; `cl_h2` 83.42 / +4.00 (nr 79.90 / +0.48), S Cl0.atom 0, 3 unconverged ✗✗; `o_h2` 44.86 / −55.09 (nr 44.13 / −55.19), S O0.atom 0, O0.oh 0, 2 unconverged ✗✗; 0/3 reactions. The spin–orbit shifts (+0.83, +3.52, +0.72 kJ/mol) are as designed; the misses are the non-relativistic kernel surface (T27/T29 barriers) | `rxn.{oh_h2,cl_h2,o_h2}.barrier_so` 21.34 ± 1.907, 36.40 ± 5.33, 54.81 ± 3.701 and `.reaction_energy_so` −67.36 ± 4.208, +12.55 ± 4.138, +10.04 ± 1.342 kJ/mol (HTBH38/08 REF2, Reference_Tolerance), all six in band (Req 39.10) |
| BOND_AUDIT | bond-table-audit | target | ✗ | pairs=36 candidates=1 (H–H De) kind_mismatch=46 | candidates == 0 |
| SEEDS | seed-sweep (opt-in) | target | ✗ (pre-fold run) | T4 6/6, T5 0/6, T9 2/6 (+0, +3), T17 6/6, T21 0/6 | same outcome for every seed |

T15 also reports etot0_kj=-15167.781 and etot_final_kj=-15167.700. T22
and T25 timings depend on the host. SEEDS (pre-fold run) fails on T9: seeds +1, +2, +4, +5 give
HF ≤ 1, so the T9 gate pass depends on the catalog seed (11).

### Deferred: knallgas_3d water yield

Scope decision (project maintainer (user), 2026-11-23, task 24.10): the
24.10 checkpoint requires T24 only on `knallgas`, every seed +0..+5, in the
CLI and the browser path. `knallgas_3d` stays a reported T24 row with no
threshold change (need 32 H₂O; seed +0 gives 15) and moves to a future
experiment-set spec. Known causes of the shortfall:

- Half the O₂ breaks in the spark, so the scene starts with an O-atom
  excess instead of a chain started by a few radicals.
- The OH + H₂ → H₂O + H chain step is slow: its barrier under the current
  `baseline` is about 30 kJ/mol against a real ~22 kJ/mol, too slow for the
  3000-frame (4.5 ps) window at a 298 K bath.
- Options for the future spec: longer windows, a different ignition (fewer
  photolysed O₂, or a thermal ignition), and tuning the chain-step rate
  (barrier height) against reference rate constants.

### knallgas_3d_ign ignition choice (realism-expansion task 3.4)
One Matrix_Sweep (`.check/t34/candidates.json`, 288 cells) on the
`knallgas_3d` layout (64 H₂ + 32 O₂, 2400 pm, seed 24) over the design D4
candidates × seeds +0..+5 under `baseline`, H₂O read every 500 frames to
frame 3010 (3000 after the frame-10 ignition). `leps-oh` was not swept: it
equals `baseline` except its name (task 3.3, G38). H₂O at frame 3000 after
ignition, seeds +0..+5 (need 32 on every seed):
| Candidate | γ (fs⁻¹) | H₂O per seed | min | mean | O₂ left at ignition + 500 |
|---|---|---|---|---|---|
| Photolysis k = 2 | 0.02 | 1,7,0,1,2,0 | 0 | 1.8 | 20–30 |
| Photolysis k = 4 | 0.02 | 4,7,1,3,1,2 | 1 | 3.0 | 14–30 |
| Photolysis k = 8 | 0.02 | 10,5,6,2,3,2 | 2 | 4.7 | 11–24 |
| Photolysis k = 2 | 0.005 | 30,34,32,17,28,23 | 17 | 27.3 | 16–22 |
| **Photolysis k = 4** | **0.005** | **28,29,33,31,32,31** | **28** | **30.7** | 12–20 |
| Photolysis k = 8 | 0.005 | 26,33,31,34,34,29 | 26 | 31.2 | 8–20 |
| ThermalPulse 1500 K, 500 frames | 0.02 | 0 on every seed | 0 | 0 | 20–28 |
| ThermalPulse 1500 K, 500 frames | 0.005 | 0 on every seed | 0 | 0 | 22–30 |
No candidate passes. `knallgas_3d_ign` uses the best worst seed, Photolysis
k = 4 at γ 0.005 (2 of 6 seeds pass). Its H₂O is still rising at the end of
the window on most seeds (seed +0: 4,12,24,26,26,28 at 500…3000 frames).
The ThermalPulse runs form no H₂O; O₂ is lost to O₄–O₈ clusters instead.
### Known flaky property: `pair_gradient::conservative_force_is_neg_gradient`
Recorded during realism-expansion tasks 3.6/3.7; not a regression. The
case saved in `wasm-kernel/tests/pair_gradient.proptest-regressions` (N–Na,
r = 1.313 pm, q = (0.804, −0.416)) fails on every run: F = 0.04469, FD =
0.04467, gap 1.71e-5 against the allowed 1e-4·|F| + 1e-6 ≈ 5.5e-6. The
Coulomb term alone (−88.23 kJ/mol/pm) has an FD truncation error of
1.7135e-5 at h = 1e-3, scaling as h² (4.28e-6 at h/2, 1.07e-6 at h/4), and
the Morse + LJ repulsion cancels it to a total F ≈ 0.045. The tolerance is
relative to the net force, not to the size of the terms, so these rare
cancellation points fail. The test calls only `physics::pair` functions,
`bond_order_sigma`, and the pair/element tables, none of which changed since
`4cff580` (tasks 3.3 edits to `forces.rs`/`config.rs` are not on this path).
Follow-up: scale the relative tolerance by |F_morse| + |F_lj| + |F_coul|,
or use a smaller h near r < 5 pm.

### Proposed Threshold Updates (pending maintainer approval, not approved)
No rows are pending. The five rows proposed by realism-expansion task 5.40
(maintainer decision 2026-11-30: go conservative, G38) for T5, T9, T24,
T29 and T21 were approved by the project maintainer (user) on 2026-11-30
and moved unchanged to "Approved Threshold Updates" below (see "Maintainer
decision 2026-11-30: task 5.40 definitions approved" under the Phase B
checkpoint; two per-seed floor rows added with them were withdrawn). Derivations, sources and the full measurements are in
[docs/test-redefinition.md](docs/test-redefinition.md). The code reads the
first number of each row's New cell (the window in frames, `0` for T21)
with `parseApprovals` and applies a definition only while its row exists
(`scripts/validate/tests/reactionYield.js` `useProposed`);
`node scripts/validate.js <ids> --config <preset> --proposed` still applies
the same definitions for measurement. Cost per Validation_Suite run, from
the proposals (idle 12-core host, `/usr/bin/time -p`; one cell: `knallgas`
40000 frames ≈ 11 CPU-s, `knallgas_3d_ign` 40000 frames ≈ 200, `h2_cl2`
20000 frames ≈ 90, `h2_f2` 6000 frames 0.8; `.check/t540/cost-cells.out`):

- T5 + T9 together: 1.4 → 9.8 s wall, +54 CPU-s (T9 ≈ 5 CPU-s of it); `--gates-only` 196.8 → 193.8 s wall (no change, P3/P4 dominate), +52 CPU-s.
- T24 + T29 together: 83 → 363 s wall, +2276 CPU-s (T24's 12 `knallgas_3d_ign` cells are most of it; T29's 6 more cells +540 CPU-s); full validate ≈ +290 s of about 75 min (≤ 6.4 %).
- T21 removal: −6 CPU-s.

No scene, preset or kernel code changes, so T22/T25 and the start-hash
manifest are unaffected.

Measured with `--proposed` on seeds +0..+5 (`.check/t540/prop-t5t9-*.out`,
`prop-t24t29-*.out`, `table.out`; Σ over the six seeds, floor F, mechanism
expectation λ; "ctl" = no-ignition block, reactant-intact seeds):

| Test | F (λ) | `baseline` | `leps-cons` | `baseline-pre-b` | `baseline+leps-block=off` | Discriminates |
|---|---|---|---|---|---|---|
| T5 | 5 (12.1) | ✓ H₂O 38 | ✓ 20 | ✓ 36 | ✓ 13 | yes: no-ignition 0/0/2 H₂O fails; O₂ to O₄–O₁₄ clusters fails |
| T9 | 8 (16.0) | ✓ HF 39 | ✗ 3 (H₂F, G50) | ✓ 34 | ✗ 0 | yes: no-ignition 0 HF fails; H₂F complexes fail |
| T24 `knallgas` | 5 (12.1) | ✓ 38, ctl 4/6 reported | ✓ 20, ctl 1/6 | ✓ 36, ctl 3/6 | ✓ 13, ctl 4/6 | yes, as T5 |
| T24 `knallgas_3d_ign` | 10 (19.2) | ✗ 331, ctl 0/6 (51 H₂O on +3) | ✗ 70, ctl 0/6 | ✗ 310, ctl 0/6 | ✗ 58, ctl 0/6 | yes: the gating ctl fails the old block's thermal H₂O; it also fails G49 everywhere |
| T29 | 155 (185.9) | ✗ 290, ctl 0/6 (290 HCl without photolysis) | ✗ 82 (G50), ctl 0/6 | ✗ 272, ctl 0/6 | ✗ 46 | yes: no-ignition HCl ≥ F under `baseline`/`baseline-pre-b` is caught by the ctl |

So T5 passes under all three presets, T9 under `baseline` and
`baseline-pre-b`, and T24 (`knallgas_3d_ign` ctl) and T29 under none:
every preset reacts H₂ + O₂ and H₂ + Cl₂ at 1500 K without radicals
(G49), and `leps-cons` holds F and Cl on H₂ in a post-barrier well (G50,
F–H–H 15.9 and Cl–H–H 45.6 kJ/mol below HX + H). Both are kernel faults,
recorded in `docs/physics-gaps.md`.

Tests that lean on the old block (full surveys under `baseline`,
`leps-cons`, `baseline+leps-block=off`, `.check/t540/survey3-*.json`,
`survey-baseline_leps-block_off.json`): T5, T9, T24, T29, T21 (above);
T19 (Na–O bonds 2 → 1 → 0, passes under `leps-cons`, no change); T17 and
T27 change but pass under `leps-cons`, no change. **T32: no change
proposed.** Its `baseline` passes on 4 of 6 seeds come from the old block
acting on F⁻/Cl⁻ next to a water H–O, a non-reactive system
(`leps-cons` 0/6, block off 2/6); the solubility contrast it measures
(Req 15.4) does not depend on reaction kinetics, and its failures are the
ion model (G46). T12 and T33 are unchanged by the block (confirmed).

The T44 R_OO `definition` update proposed by realism-expansion
task 5.31 was approved by the project maintainer (user) on 2026-11-29 at
checkpoint 6 and moved to "Approved Threshold Updates" below. Task 5.39
applied it: `scripts/validate/tests/phaseB.js` `checkT44` gates on R_OO
while that row exists (read with `parseApprovals`) and falls back to the old
definition without it. Under the folded `baseline` T44 fails on R_OO
(273.69 pm vs 291.2 ± 15.06; D_e 21.35 kJ/mol passes); the failure is a
deferral row in "Phase B checkpoint: approved deferrals", pending
maintainer approval at checkpoint 6.

The T24 `definition` update proposed by realism-expansion task
3.4 (drop the `knallgas_3d` row, keep `knallgas` and `knallgas_3d_ign`) was
approved by the project maintainer (user) on 2026-11-24 at checkpoint 4 and
is in "Approved Threshold Updates" below; T24 applies it
(`scripts/validate/tests/experimentsT24.js` `T24_SCENES`).
**Promotion candidates** (target passed in the latest run): T13, T14, T15,
T16, T17, T20, T22. Promoting a target to a gate is a maintainer decision;
none has been promoted.

### Phase A checkpoint: approved deferrals (maintainer approval 2026-11-24)
Drafted by realism-expansion task 3.26 for checkpoint 4. **Every row below
was approved by the project maintainer (user) on 2026-11-24** at checkpoint 4
(Req 8.6), together with the T24 `definition` Threshold_Update and the new
Phase B tasks B-LEPS, B-HB, and B-VAL (`.kiro/specs/realism-expansion/tasks.md`
5.30, 5.31, 5.32). Each deferred Target_Test stays a reported Target_Test and
is re-run by the follow-up named in its row. Metrics are the latest results
in the Ground-Truth table above (`baseline` unless stated); no full re-run
was made for this table. Gap ids are in `docs/physics-gaps.md`.

**Task 5.28 re-run (2026-11-27).** Every deferred test was re-run under the
folded `baseline` (`coul-dsf`: DSF α 0.0025 pm⁻¹, R_c 800 pm, strict 1-2/1-3
exclusion, fixed scene charges) and under `polar-1` (`sqe-dsf` with α 0.0005
pm⁻¹, built on `baseline-pre-b`): `node scripts/validate.js T24 T27 T28 T30
T31 T32 T33 T34 T37 T38 T39 T41 T66 T12 T18 --config <preset>`, outputs
`.check/t528/baseline.{out,json}` and `.check/t528/polar-1.{out,json}`
(134 and 141 min, run concurrently). The checkpoint-4 `baseline` is today's
`baseline-pre-b`, so the "Failing metric" column is the `baseline-pre-b`
value. Every deferral still fails under both presets and stays deferred with
its follow-up; no Threshold_Update was proposed. T66 always runs
`so-quench` (built on `baseline-pre-b`), so `--config` does not change it.
| Test | Failing metric at checkpoint 4 (`baseline-pre-b`) | Cause | Follow-up | Task 5.28: `baseline` | Task 5.28: `polar-1` |
|---|---|---|---|---|---|
| T24 `knallgas_3d_ign` | H₂O 28,29,33,31,32,31 (need 32 on every seed; 2/6 pass, still rising at 3000 frames) | G38 (`oh_h2` barrier 28.0 vs 20.5 slows the chain step), G41 (O₂ lost to O₄–O₈) | Task 5.30 (B-LEPS), then re-run. Task 5.30 `leps-smooth` (2026-11-28, keep-baseline, [report](docs/fidelity/leps-smooth-20261128.md)): ✗ H₂O 0 on 6/6, and `knallgas` 0 on 6/6 (the seed +0 regression is not repaired; the chemistry rests on the old LEPS block, [physics-leps-smooth.md](docs/physics-leps-smooth.md)); still deferred; T24 `definition` Threshold_Update approved 2026-11-24. Task 5.31 re-check under the folded `baseline` (`hb-intermol`, `.check/t531/v-baseline-t24.out`): ✗ H₂O 38,28,30,27,35,20 (2/6, was 1/6); `knallgas` 8,4,6,3,3,3 (+3, +4, +5 below 4; was 3,7,5,4,5,6 with +0 below 4); still deferred. Task 5.32 re-check under the folded `baseline` (`val-pi`, `.check/t532/v-baseline.out`): ✗ H₂O 30,32,29,36,33,38 (4/6, was 2/6); `knallgas` 5,5,1,4,5,4 (only +2 below 4, was +3, +4, +5); still deferred. Task 5.35 `leps-cons` (2026-11-30, keep-baseline, [report](docs/fidelity/leps-20261130.md), `.check/t535/v-leps-cons.out`): ✗ H₂O 0,2,0,0,1,1 (H₂ 61–64 left, O₂ → O₄–O₁₄) and `knallgas` 0,1,0,0,0,1, as under `leps-smooth`: the conservative entrance channel does not drive the chain ([physics-leps-cons.md](docs/physics-leps-cons.md)); `baseline` re-check (`.check/t535/v-baseline.out`) unchanged at 30,32,29,36,33,38 and `knallgas` 5,5,1,4,5,4; still deferred | ✗ H₂O 28,33,28,29,28,29 (1/6). Changed by the fold although the scene has no charges: the strict exclusion also gates LJ. `knallgas` 3,7,5,4,5,6 (was 5,5,4,6,5,5): seed +0 now fails 3 < 4, so T24 `knallgas` no longer passes on every seed | ✗ H₂O 17,29,26,27,27,31 (0/6); `knallgas` 4,4,6,4,6,5 (6/6) |
| T24 `knallgas_3d` | H₂O 15,15,13,17,14,16 (need 32) | as above; spark photolyses every O₂ | Already deferred (task 24.10 scope decision); dropped from T24 by the `definition` update approved 2026-11-24 (the scene stays in the catalog) | not run (no longer in T24) | not run |
| T27 | `oh_h2` barrier 28.0 kJ/mol vs 20.50 ± 1.87 | G38 (LEPS gate off at the TS, PE steps ≤ 23 kJ/mol) | Task 5.30 (B-LEPS). Task 5.30 `leps-smooth` (2026-11-28, keep-baseline, [report](docs/fidelity/leps-smooth-20261128.md)): ✗ 34.113 kJ/mol (conservative surface, no unconverged point; the smooth LEPS term is ≥ 0, so it cannot lower oh_h2); still deferred. Task 5.35 `leps-cons` (2026-11-30, keep-baseline, [report](docs/fidelity/leps-20261130.md)): ✓ 20.447 kJ/mol (in band; conservative, no unconverged point), but not folded (T5, T9 fail), so `baseline` stays ✗ 28.005; still deferred | ✗ 28.005 kJ/mol (27.998 before; 1 unconverged point). Fold effect +0.007 kJ/mol (exclusion only; the profile has no charges) | ✗ 27.998 (unchanged) |
| T28 | CO₂ 0, H₂O 0 on all 6 seeds (need 12 / 24); CH₄ 22–24 of 24 left; O₄/O₆ clusters | G47 (not diagnosed), G41, G38 | Tasks 5.30 (B-LEPS) and 5.32 (B-VAL), plus `ch4_o2`/`ch4_oh` Path_Profiles. Task 5.30 `leps-smooth` (2026-11-28, keep-baseline, [report](docs/fidelity/leps-smooth-20261128.md)): ✗ CO₂ 0, H₂O 0 on 6/6 (CH₄ 22–24 left); still deferred to 5.32. Task 5.32 `val-pi` (2026-11-29, **folded**, [report](docs/fidelity/val-20261129.md)): ✗ CO₂ 0 on 6/6, H₂O 0–1 (CH₄ 21–24 left); no change, so G47 (no C–H + O₂ abstraction profile) is the remaining lead; still deferred (`ch4_o2`/`ch4_oh` Path_Profiles) | ✗ CO₂ 0, H₂O 0 on all 6 seeds; CH₄ 24,23,23,23,22,22 left. No change | ✗ CO₂ 0, H₂O 0 on all 6; CH₄ 21–23 left. No change |
| T30 | OH⁻ converted 1,2,0,0,2,1 of 4 (need 4); OH⁻ pairs → H₂O₂ | G46, G16 | 5.11–5.16 (Electrostatics_Solver, QEq), re-run in 5.28 | ✗ converted 1,2,0,2,2,2 of 4 (0/6); no H₂O₂ formed any more, every unconverted OH⁻ stays HO. Small change | ✗ 0 of 4 on every seed, not measurable as defined: T30 finds OH⁻ by the fixed charge −1.33, which SQE overwrites, so it sees 2–3 OH⁻ at load ("expected 4"); those end in H₄O₂/H₅O₃ fragments |
| T31 | 0/8 Na⁺ left on every seed; Na–O peak 302–380 pm vs 243 ± 14; n_hyd 0.7–4.0 vs 6 ± 1.7 | G46, G16 | 5.11–5.16, ionic pair rows (Na–O, Na–Cl), re-run in 5.28 | ✗ left 1,1,2,1,2,2 of 8; r_NaO 277.3–283.8 pm (band 228.9–257.2, fails 6/6); n_hyd 4.61–6.34 (in band 4.3–7.7 on 6/6). Large change: water now hydrates Na⁺, but the shell sits about 35 pm too far out | ✗ (QEq fallback: Na) left 0/8; r_NaO 346.7–382.4 pm; n_hyd 2.25–4.24. Worse than `baseline-pre-b` on r_NaO |
| T32 | f_CaF − f_NaCl −0.06…−0.39 (need ≥ +0.3) | G46 (placeholder Ca–F row, F–F/HF bonding, bonded Na–Cl control), G16 | 5.11–5.16, reference Ca–F row, re-run in 5.28 | ✗ diff +0.307, +0.125, +0.500, +0.364, +0.250, +0.489 (4/6; +1 and +4 fail); f_CaF 0.63–0.88, f_NaCl 0.38–0.63. Large change, from all negative to mostly passing | ✗ (QEq fallback: Na, Ca) diff −0.284, +0.080, −0.216, −0.273, −0.125, −0.102 (0/6) |
| T33 | rate within ×/÷3 on all seeds; O₂ ≥ 1 fails on +0, +3, +4 | G44 (chain stops at OH), G38; k_ref extrapolated to 2300 K beyond the Troe 500–1500 K range | Task 5.30 (B-LEPS) with Path_Profiles for OH + H₂O₂ and HO₂ + OH. Profiles added (`oh_h2o2` barrier 47.75 kJ/mol vs E_a 1.33, `ho2_oh` barrierless). Task 5.30 `leps-smooth` (2026-11-28, keep-baseline, [report](docs/fidelity/leps-smooth-20261128.md)): ✗ rate within ×/÷3 on 6/6 (k/k_ref 0.95–1.86), O₂ 0 on 6/6, `oh_h2o2` barrier 55.28; still deferred (G44 open). Task 5.35 `leps-cons` (2026-11-30, keep-baseline, [report](docs/fidelity/leps-20261130.md)): ✗ rate within ×/÷3 on 6/6 (k/k_ref 0.85–1.56), O₂ 0 on 6/6, as `baseline` (O₂ 0 on 6/6 in the same run); `oh_h2o2` barrier 50.26 unchanged (no O–H–O entry); still deferred (G44 open) | ✗ rate within ×/÷3 on all 6 (k/k_ref 0.65–1.43, survivors 17–24 of 32), O₂ ≥ 1 only on +1 (1/6, was 3/6). Changed (H₂O₂ carries charges) | ✗ no H₂O₂ decomposes on any seed (32/32 left, k = 0, 0/6) |
| T34 | O₃ 1–5 per seed, every one a ring: r_OO 153–155 pm vs 127.17 ± 6.97, θ 60° vs 116.8 ± 5.94 | G42, G41 (σ-only valence), G28 (no angle terms on formed fragments) | Task 5.32 (B-VAL). Task 5.32 `val-pi` (2026-11-29, **folded**, [report](docs/fidelity/val-20261129.md)): ✗ open O₃ on 3/6 seeds (θ 114.9–128.5°), rings on 2/6, no O₃ on +4; r_OO 148.5–155.2 pm on every seed (the O–O blend lengthens both bonds of an open O₃); O₄–O₁₇ remain. G28 closed, G42 and G41 (O₂) open; still deferred: next step an O–O energy for bond order 1.5 ([physics-val-pi.md](docs/physics-val-pi.md)) | ✗ identical: O₃ 4,1,4,2,2,5, every one a 60° ring at 153.4–155.2 pm (no charges in `ozone`) | ✗ identical O₃ counts and geometry |
| T37 | g(r) peak 279–305 pm vs 370.7; P −170…−315 bar vs 0.79; T 237–271 K vs 85 K bath | G15 (inverted LJ sign) | 5.1 `g15-lj`, re-run in 5.28 | ✗ identical: r_peak 279.1–305.2 pm, P −170.9…−315.3 bar, T_mean 237–271 K. Expected: Ar has no charges and no bonds, and G15 was not folded (`g15-lj` keep-baseline, T5) | ✗ identical |
| T38 | cluster fraction 0.000 at 60 K (need > 0.5); 150 K passes only because nothing clusters | G15 | 5.1 `g15-lj`, re-run in 5.28 | ✗ identical: 0.000 at 60 K on 6/6 (T_mean 182–281 K), 150 K half passes 6/6 | ✗ identical |
| T39 | g_OO peak 291–305 pm vs 280 ± 16 (5/6 fail); D 52–69 % of reference (6/6 fail); ρ passes by construction (NVT), P ≈ 7700–7850 bar | G39, G40, G36 diagnosis (`overcoord_linear`) | Task 5.31 (B-HB). Task 5.31 `hb-intermol` (2026-11-28, **folded**, [report](docs/fidelity/hb-20261128.md)), seeds 8..13: ✗ r_peak 282.9, 280.8, 279.3, 279.6, 281.0, 281.3 pm (in band on 6/6; g_max 3.90–4.16); D 1.041, 1.056, 1.448, 1.341, 1.033, 1.222e-9 m²/s (45–63 %, 6/6 fail); P 659, 552, 399, 433, 568, 348 bar (± 137–226). `hb-intermol-lj` (accepted, not folded, [report](docs/fidelity/hb-hb-intermol-lj-20261128.md)): r_peak 281.0–283.1 pm (6/6 in band), D 1.10–1.30e-9 (6/6 fail), P −495…+211 bar. Still deferred: D (the liquid is over-bound and slow, G39) and P (G40) | ✗ g_OO peak 294.3, 263.9, 298.9, 289.1, 298.5, 294.9 pm (3/6 out; g_max 2.58–2.74, seed 9 1.04); D 1.19–1.37e-9 m²/s (52–60 %, 6/6 fail); P 2318–2702 bar (was ≈ 7800). Changed: the DSF Coulomb adds cohesion | ✗ peak 295.0–301.1 pm (4/6 out); D 1.18–1.45e-9 (6/6 fail); P 5068–5519 bar |
| T41 | largest H-bonded cluster 0.11–0.17 (need > 0.9); ≈ 1.1 H-bonds/molecule vs 3.6 | G39 | Task 5.31 (B-HB). Task 5.31 `hb-intermol` (2026-11-28, **folded**, [report](docs/fidelity/hb-20261128.md)): **✓** largest 0.947, 0.948, 0.965, 0.963, 0.948, 0.955 (6/6 pass), 2.47–2.54 H-bonds/molecule; `hb-intermol-lj` ✓ 0.952–0.972 (6/6). Deferral resolved: T41 passes under `baseline` | ✗ largest cluster 0.741–0.831 (6/6 fail); 1.83–1.94 H-bonds/molecule. Large change toward the target | ✗ 0.318–0.399; 1.41–1.49 H-bonds/molecule |
| T66 | 0/3 under `so-quench`: full barriers `cl_h2` 83.4 / `oh_h2` 28.8 / `o_h2` 44.9 vs 36.4 / 21.3 / 54.8 kJ/mol | G38 (the non-relativistic surface; the SO shifts are as designed) | Task 5.30 (B-LEPS), then re-run the `so` Fidelity_Report. Task 5.30 `leps-smooth` (2026-11-28, keep-baseline, [report](docs/fidelity/leps-smooth-20261128.md)): ✗ identical (T66 always runs `so-quench`, built on `baseline-pre-b`); `so` report re-run: keep-baseline, 1.2557 → 1.2601 ([so-20261128](docs/fidelity/so-20261128.md)); still deferred. Task 5.35 `leps-cons` (2026-11-30, keep-baseline, [report](docs/fidelity/leps-20261130.md)): ✗ identical, 0/3 (T66 always runs `so-quench`); still deferred | ✗ identical, 0/3 (always `so-quench`) | ✗ identical |
| T12 | oo_broken 0 (need ≥ 1) | G38 | Task 5.30 (B-LEPS). Task 5.30 `leps-smooth` (2026-11-28, keep-baseline, [report](docs/fidelity/leps-smooth-20261128.md)): ✗ oo_broken 0; still deferred. Task 5.35 `leps-cons` (2026-11-30, keep-baseline, [report](docs/fidelity/leps-20261130.md)): ✗ oo_broken 0 (`baseline` 0); still deferred | ✗ oo_broken 0. No change | ✗ oo_broken 0 |
| T18 | H₂O 0 (need ≥ 1); HCl gives its H away as an atom, OH⁻ stays | G46, G16 | 5.11–5.16, re-run in 5.28 | ✗ H₂O 0; final H3O 0, HO 1, H2O 0. No change | ✗ H₂O 0; final H3O 0, HO 0, H2O 0 |

Passing Phase A tests with open findings (no deferral needed): T29 passes,
but its reported `cl_h2` (81.1 vs 32.9) and `h_cl2` (39.5 vs 7.1) barriers
miss (G38, task 5.30 B-LEPS; under the task 5.35 `leps-cons` both barriers
are on their references, 32.95 and 7.09, but T29 drops to 0/6, HCl 8–21, so
it was not folded); T35 passes with θ_HNH 108.5–109.0° (task 5.32: θ₀ N 106.7°, G45
closed); T36 passes without N₂ clusters (task 5.32: N≡N blend, G43 closed;
one N4 on seed +5); T40 passes
(task 5.31: also under the folded `hb-intermol` `baseline`, with a 21 kJ/mol
dimer well, so the vapour stays unclustered for a physical reason now). Fidelity items `leps` (`leps-oh`) and `so`
(`so-quench`) are both keep-baseline.

New Phase B tasks, approved by the project maintainer (user) on 2026-11-24 and
added to `.kiro/specs/realism-expansion/tasks.md` as 5.30–5.32 (no earlier
task covered G38–G45):
- **B-LEPS**, task 5.30 (G38, G44): a barrier preset that weights the LEPS correction by
  a smooth function of the attacker's free valence instead of the binary
  free-atom test, and makes the kernel force −∇PE across BO_ON (removes the PE
  steps); Path_Profiles for OH + H₂O₂ → H₂O + HO₂ and HO₂ + OH → H₂O + O₂;
  fold decision against T27, T29 barriers, T66, T12, T24, T28, T33, with T5
  and T24 `knallgas` re-checked.
- **B-HB**, task 5.31 (G39, G40): exclude or damp BO_σ of inter-fragment H···O pairs in
  the overcoordination sum, or add an explicit H-bond term; judged on T39,
  T41, T40, the G36 dimer scan and `water_liquid` pressure, with T24 re-checked
  (G27 exists to stop H₃O). Runs after 5.1 and 5.11 so LJ and Coulomb
  cohesion are in place.
- **B-VAL**, task 5.32 (G41, G42, G43, G45): count BO_π in the valence sum
  (`valence_pi` on today's `baseline`), generated angle terms for formed
  fragments, `#` in `parse_smiles` with a bond-order-dependent N–N well, and a
  per-element θ₀ (N 106.7°); judged on T34, T36, T28, T35, with T5, T11, T24
  re-checked. Done 2026-11-29: `val-pi` folded ([report](docs/fidelity/val-20261129.md)).

### Phase B checkpoint: approved deferrals (maintainer approval 2026-11-29)
**Every row below was approved by the project maintainer (user) on
2026-11-29** at the checkpoint 6 review (Req 8.6), together with the T44
R_OO `definition` Threshold_Update (moved to "Approved Threshold Updates"
below) and the new Phase B tasks 5.35–5.39
(`.kiro/specs/realism-expansion/tasks.md`), except the T44 row, added
later by task 5.39 and pending approval. Each deferred Target_Test stays
a reported Target_Test and is re-run by the follow-up named in its row.
Metrics are the latest recorded run of each test, named in the row; no new
run was made for this table. `baseline` is now `val-pi` (task 5.32), built on
`hb-intermol` (task 5.31), built on `coul-dsf` (task 5.27). T42, T43, T46 and
T47 were last run by the task 5.27 Fidelity_Reports
(`docs/fidelity/polarity-*-20261127.md`, candidate column; `.check/t522/`,
`.check/t523/`, `.check/t524/`), before the 5.31 and 5.32 folds; T45 and T67
by task 5.31 under the folded `hb-intermol` (`.check/t531/v-baseline-t24.out`),
re-run by task 5.37 under the current `baseline` and `hb-scoped` (`.check/t537/`).
Gap ids are in `docs/physics-gaps.md`.
| Test | Failing metric (latest run) | Cause | Follow-up |
|---|---|---|---|
| T42 dipoles (`mol_h2o`, `mol_hf`, `mol_hcl`, `mol_nh3`, `mol_nacl`, relaxed at 0 K) | `baseline` (fixed scene charges, `coul-dsf` report): H₂O 1.840 D ✓ (1.847 ± 0.093); HF, HCl, NH₃ 0 D (no charges in those scenes; refs 1.82, 1.08, 1.47 D); NaCl 11.339 D vs 9 ± 0.54. `sqe-dsf`: H₂O 1.851 D ✓; NH₃ 1.148 vs 1.47; HF 5.673, HCl 4.363, NaCl 14.712 D on the QEq fallback (no HSTF rows for H–F, H–Cl, Na). `eeqbc-dsf`: H₂O 0.755, HF 0.515, HCl 0.503, NH₃ 0.381, NaCl 4.995 D, 1.8–3.9× below the references (about 3× low). `polar-1`: 1.40, 3.34, 2.82, 0.86, 8.58 D. Sources: `.check/t522/t42t44-*.out`, `docs/physics-electrostatics-fold.md` | Charge_Model coverage: the fixed-charge `baseline` assigns scene charges only in `mol_h2o` and `mol_nacl`; SQE (HSTF, Verstraelen et al. 2009) has no H–F, H–Cl or Na parameters, and its QEq fallback overpolarizes (constant hardness, design R2); EEQBC charges are about 40 % of SQE's | Charge_Model coverage: SQE parameters for H–F, H–Cl and Na (and Na–Cl) from a published source, or an accepted EEQBC (task 5.34 port, rejected at 5.27 on Realism_Gain and T48); re-run T42 under the candidate. Not yet a task |
| T43 NaCl lattice (`nacl_crystal`, 512 ions) | `coul-ewald`: a = 541.701 pm ✓ (564 ± 28.25), U = 3244.91 vs 785.1 ± 39.96 kJ/mol (4.1×; 5 of 22 scan points unconverged). `baseline` (`coul-dsf`) and `eeqbc-ewald`: no bracketed minimum (5 and 7 of 17 points unconverged; EEQBC q_Na 0.313 e). `sqe-ewald`: QEq fallback (Na, Na–Cl), q_Na 6.28 e, every solve fails (17 of 17 points unconverged). Sources: `.check/t523/t43-*.out`, `docs/fidelity/polarity-*-20261127.md` | G46: the Na–Cl kernel pair terms (gas-phase covalent Morse row, 412 kJ/mol at 236 pm) overbind the lattice on top of the Coulomb term; no SQE Na parameters | Na–Cl repulsion and ionic pair terms (G46), plus SQE Na coverage (as T42); re-run T43 under `coul-ewald` and the Charge_Model candidate. Not yet a task |
| T44 water dimer (`water_dimer`, `mol_h2o`, relaxed at 0 K) | `baseline` (task 5.39, approved R_OO definition, `.check/t539/t44-baseline.out`): R_OO 273.69 pm vs 291.2 ± 15.06 pm (17.5 pm short, 2.4 pm below the band); D_e 21.35 kJ/mol ✓ (20.88 ± 1.214), both relaxations converged (dimer 206 steps) | G39 (partial): the relaxed dimer bends 26° off linear because no term favours a linear O–H···O; the isotropic `hb_intermol` attraction pulls the two O atoms closer than the CCSD(T) geometry | Directional H-bond term as a new preset, judged with T45 and T67 (and fidelity `--item hb`); re-run T44 with that candidate. Not yet a task. **Status: pending maintainer approval at checkpoint 6** |
| T45 H-bonds per molecule (`water_liquid`, seeds 8..13) | `baseline` (`hb-intermol`, task 5.31): 2.531, 2.544, 2.526, 2.550, 2.513, 2.529 vs 3.61 ± 0.10 (band ± 0.2805), 0/6 (`baseline-pre-hb` 1.85–1.90; `hb-intermol-lj` 2.52–2.59) | G39 (partial): no directional H-bond term; the relaxed dimer is bent 26° off linear, and the damped overcoordination term leaves the liquid over-bound and slow (T39 D 45–63 %) | Task 5.37 re-run (`.check/t537/v-baseline.out`, `v-hb-scoped.out`): `baseline` (now `val-pi`) unchanged at 2.513–2.550; `hb-scoped` 2.537, 2.555, 2.496, 2.540, 2.522, 2.554, 0/6, so scoping the B < 1e-4 force does not move T45 (fold `keep-baseline`, [hb-20261129](docs/fidelity/hb-20261129.md)). Next: directional H-bond term or a retuned `hb_intermol` damping as a new preset, judged with fidelity `--item hb`. Not yet a task |
| T46 oil/water separation (`oil_water`, seeds 46..51) | Like-neighbour gain < 0.10 on every preset in the 5.27 reports: `baseline` (`coul-dsf`) 0.035, 0.098, 0.039, 0.093, 0.084, 0.063 (0/6); `baseline-pre-b` −0.028…0.020; `sqe-dsf` 0.030–0.095; `eeqbc-*` −0.066…0.034; `polar-1` −0.006…0.065; `coul-ewald` and `sqe-ewald` reach 0.111 and 0.116 on one seed each (1/6) | Weak hydrophobic drive: CH₄ interacts through LJ only, with the inverted LJ sign (G15, not folded); water cohesion was low before the 5.31 fold (G39, G40) | Re-run T46 under the current `baseline` and `hb-intermol-lj` (G15 sign fix) after task 5.37; G15 fold decision. Not yet a task |
| T47 NH₃ + HCl (`nh3_hcl`, seeds 47..52) | No proton transfer: 0/32 NH₄⁺–Cl⁻ ion pairs on every seed under every preset in the 5.27 reports (NH₄⁺ 0, Cl⁻ 0 under fixed charges and EEQBC); `sqe-dsf` (QEq fallback for H–Cl): 3–9 free Cl⁻, NH₄⁺ 0–1, at most 1/32 pairs (seed 51), T_mean 427–513 K | G46: H–Cl and N–H are neutral covalent Morse rows and do not depend on charge, and the N valence 3 penalises a fourth N–H, so NH₄⁺ has no well; no SQE H–Cl parameters | Charge-dependent ionic pair terms and valence for formal charges (G46), plus SQE H–Cl coverage (as T42); an `nh3_hcl` Path_Profile for the H transfer. Not yet a task |
| T67 water structure (`water_liquid`, seeds 8..13) | `baseline` (`hb-intermol`, task 5.31): g_OO peak position 282.9, 280.8, 279.3, 279.6, 281.0, 281.3 pm ✓ (280 ± 15, 6/6); height 3.91, 3.90, 4.16, 3.94, 3.94, 3.95 vs 2.57 ± 0.05 (band ± 0.1785), 0/6; n_OO to 330 pm 5.03, 4.88, 4.97, 4.94, 4.97, 4.95 vs 4.3 ± 0.415, 0/6 (to the first minimum at 313–371 pm: 4.32–6.72); first intermolecular g_OH peak 189.7–190.9 pm and g_HH 244.7–258.7 pm, references pending | G39 (partial): over-structured, over-bound first shell (see T45); no directional term | Task 5.37 re-run: `baseline` unchanged; `hb-scoped` g_OO position 281.0–283.4 pm ✓ (6/6), height 3.82–3.95, 0/6, n_OO(330) 4.89–5.00, 0/6 (`keep-baseline`). As T45; re-run T67 with the T45 candidate. Not yet a task |

The T44 row was added by task 5.39 after the approval above and is not yet
approved: it waits for the maintainer at checkpoint 6. T44 passed the old
definition (D_e only, `.check/t531/v-baseline-t24.out`); task 5.39 applied
the approved R_OO definition and T44 now fails on R_OO alone.

Passing Phase B tests: **T48** passes
(`val` report, [val-20261129](docs/fidelity/val-20261129.md)): `val-pi`
1.1267× the pre-fold `baseline`, `sqe-dsf` 1.2224×, budget 2.0× (`eeqbc-dsf`
1.9595×, report-only).

Not a deferral: **T24 `knallgas`** must pass on every seed before Phase C
(maintainer decision 2026-11-29). Under `baseline` (`val-pi`, task 5.32,
`.check/t532/v-baseline.out`) H₂O is 5, 5, 1, 4, 5, 4 (seed +2 gives 1, need
4), and the grid_fill Seed_Sweep T5 is 5/6 (seed +2 `oh=8 oo=3`). It passed
on every seed when spec 1 closed (checkpoint 24.10). Task 5.36 restores it.
Since the maintainer decision of 2026-11-30 (below), the requirement applies
to the redefined T24 `knallgas` and T5 of task 5.40, under the folded
conservative `baseline` of task 5.36. Both were approved on 2026-11-30
as Σ H₂O ≥ 5 over seeds +0..+5 (a per-seed floor was added and withdrawn on
2026-11-30; see "Maintainer decision 2026-11-30: task 5.40 definitions
approved" below); task 5.36 now runs after tasks 5.41 and 5.42.
Task 5.35 re-check: `baseline` unchanged (`.check/t535/v-baseline.out`:
5, 5, 1, 4, 5, 4; T5 5/6); under `leps-cons` H₂O 0, 1, 0, 0, 0, 1 and T5
0/6 (`oh` 2, 2, 0, 0, 0, 2), so `leps-cons` is not a base for 5.36: the
`knallgas` chain of `baseline` needs the old block's non-gradient force
([physics-leps-cons.md](docs/physics-leps-cons.md)).

New Phase B tasks, approved by the project maintainer (user) on 2026-11-29
and added to `.kiro/specs/realism-expansion/tasks.md` as 5.35–5.39:
- **5.35** (G38, follow-up of 5.30): find which part of the old 3D-LEPS block
  (its energy term, its non-gradient force, or its PE step at BO_ON) drives
  the `knallgas`, `h2_f2` and `h2_cl2` reactions, then build a conservative
  entrance-channel preset (e.g. `leps-cons`, force = −∇E) that keeps T5, T9
  and T29 passing and lowers the T27/T29 barrier errors; fold decision with
  fidelity `--item leps --phase A`.
- **5.36**: restore T24 `knallgas` and T5 on every seed under `baseline`
  (diagnosis across `baseline-pre-b`, `baseline-pre-hb`, `baseline-pre-val`;
  preset plus fold, possibly combined with 5.35), Gate_Tests 15/15, no Phase
  B gain lost.
- **5.37**: scope the `hb-intermol` small-bond-order overcoordination force
  (B < 1e-4 kept) to the damped H···O pairs only; today it applies to every
  pair and changed 12 `baseline` manifest cells (`.check/t531/hb-fold-cells.txt`),
  among them scenes with no H–O pairs (`ammonia_gas`, `mol_nh3`,
  `isotope_ch4`, `n2_h2`, `nh3_hcl`); preset plus fold, fidelity `--item hb`
  re-run.
- **5.38**: test fixes: (a) T30 identifies OH⁻ by topology / Formal_Charge
  instead of the fixed −1.33 charge, so it works under every preset; (b) the
  Property 3 generator in `scripts/parity/experiments.test.js` filters
  presets by scene size (`dsf-long` accepts at most 128 atoms).
- **5.39** (done): apply the approved T44 R_OO Threshold_Update and record the
  expected R_OO failure as a deferral row here (T44 row above, pending
  approval).

**Maintainer decision 2026-11-30: go conservative (G38).** Decision by the
project maintainer (user) on 2026-11-30 (approver: maintainer). Reason: the
`knallgas`, `h2_f2` and `h2_cl2` reactions of `baseline` run on the old
3D-LEPS block's non-gradient force, which does work on every close
encounter; that is non-physical. Task 5.35's `leps-cons` (force = −∇E, no PE
step) puts the barriers on their references (oh_h2 20.45/20.50, h_h2
39.96/40.17, cl_h2 32.95/32.89, h_cl2 7.09/7.11, f_h2 5.91/5.94, h_f2
9.49/9.50 kJ/mol; Fidelity_Score 0.3726 → 0.0625), but T5 and T9 fail and
T29 and T24 collapse. The cause is the test conditions, not the surface: T5
runs 4.5 ps at 298 K, T9 0.75 ps, T29 needs 32 HCl in 30 ps, and T24 has
fixed windows, which is too short and cold for barrier-limited chemistry.
Real H₂/O₂, H₂/F₂ and H₂/Cl₂ mixtures need ignition (spark, heat or
photolysis) and react by chain propagation
([physics-leps-cons.md](docs/physics-leps-cons.md),
[leps-20261130](docs/fidelity/leps-20261130.md)). The 5.35 disposition is
**keep-baseline pending test redefinition (5.40), fold planned in 5.36**.
Tasks added or changed in `.kiro/specs/realism-expansion/tasks.md`:
- **5.40** (new): propose physically fair `definition` Threshold_Updates for
  T5, T9, T24 (`knallgas`, `knallgas_3d_ign`), T29 and every other test that
  leans on the old block (candidates T21, T32 ion behaviour, T12, T33; the
  task checks which): sourced Photolysis/ThermalPulse ignition, bath and
  window from transition-state or Arrhenius estimates on the reference
  barriers (Rate_Estimator), product counts per ignition or yields against
  the expectation, each still failing on a no-reaction kernel or a wrong
  product. Each is cited or derived, recorded under "Proposed Threshold
  Updates", and measured under `baseline`, `leps-cons` and `baseline-pre-b`
  with its cost (full validate about 75 min; T22/T25 budgets). The task stops
  for maintainer approval.
- **5.36** (rewritten): fold `leps-cons` or a conservative successor into
  `baseline` under the approved definitions (`npm run fidelity -- --item leps
  --phase A`), keeping the pre-fold physics as e.g. `baseline-pre-cons`;
  acceptance: redefined T24 `knallgas` and T5 on every seed +0..+5, Gate_Tests
  15/15, no Phase B gain lost, T27/T29 barrier errors at or below `leps-cons`.
  The earlier 5.36 bullet above (restore the old T24/T5 on the old block) is
  kept as history.
- **Checkpoint 6** now needs the 5.40 approvals and the 5.36 outcome, with
  the redefined T24 `knallgas` and T5 passing on every seed.

**Maintainer decision 2026-11-30: task 5.40 definitions approved, per-seed
floor, tasks 5.41 and 5.42.** Decision by the project maintainer (user) on
2026-11-30 (approver: maintainer).
- **Approved:** all five task 5.40 rows, T5 `40000`, T9 `6000`, T24
  `40000`, T29 `20000` and T21 `0`, including counting products summed
  over seeds +0..+5. They moved unchanged from "Proposed Threshold Updates"
  to "Approved Threshold Updates", so the default Validation_Suite now
  applies them (`reactionYield.js` `useProposed`, `experiments.js`
  `activeExperiments`). Basis, from the proposals
  ([test-redefinition.md](docs/test-redefinition.md)): the old windows are
  too short and cold for barrier-limited chemistry on a conservative
  surface; each new definition is a photolysis experiment in a heated gas
  with sourced rate constants and absorption bands, passes a kernel that
  matches the mechanism with a 1 % false-fail rate, and fails the
  no-reaction and wrong-product controls (and, where the old block reacts
  without ignition, the gating no-ignition block); the added cost is
  ≤ 6.4 % of the full run, and T22/T25 are untouched.
- **Reversed: per-seed floor (2026-11-30, maintainer).** The maintainer
  first added a floor of at least 1 H₂O on every seed +0..+5 for T5 and
  T24 `knallgas` (two `definition` rows, `Old` `0`, `New` `1`) and then
  withdrew it the same day, and both rows are removed from "Approved
  Threshold Updates". Reason: under the task 5.40 Poisson model (λ = 12.1
  over six seeds, 2.0 per seed, P(0 H₂O on a seed) = 0.13) a kernel whose
  kinetics match the sourced mechanism gives 0 H₂O on at least one of six
  seeds with probability 0.57, so a per-seed floor fails a correct kernel
  about 57 % of the time, against 0.7 % for the sum alone. Experiments do
  not fail on randomness or scale. If a test needs more statistical margin,
  it uses a larger span (more seeds or a longer window), backed by the
  physics. Nothing implemented the floor, so no code changes with the
  reversal.
- **Status under `baseline` with the rows approved** (task 5.40
  measurements, no new run): T5 ✓ (H₂O 38 ≥ 5) and T9 ✓ (HF 39 ≥ 8), the
  gates; T24 ✗ (`knallgas` ✓ 38, `knallgas_3d_ign` gating no-ignition
  block 0/6, G49); T29 ✗ (HCl 290 ≥ 155, no-ignition block 0/6, G49; T29
  passed the old definition); T21 leaves the Validation_Suite and the seed
  sweep, and SEEDS keeps T4 and T17 (T5 and T9 run seeds +0..+5
  themselves). Under `leps-cons`, T9 ✗ (HF 3 < 8) and T29 ✗ (HCl 82 < 155)
  because of G50.
- **Check after the move (2026-11-30):** `parseApprovals` reads the five
  new rows as T5 `definition` 3000 → 40000, T9 500 → 6000, T24 3000 →
  40000, T29 20000 → 20000 and T21 3000 → 0, all with approver "project maintainer (user), 2026-11-30";
  `definitionApproved` is true for each window and T21 drops out of
  `activeExperiments`. `node scripts/validate.js --gates-only` (no
  `--proposed`) applies the new T5 and T9 and passes 15/15 under
  `baseline`: T5 H₂O 6,8,6,6,6,6 (38 ≥ 5), T9 HF 7,6,6,6,6,8 (39 ≥ 8); 198.4 s wall, 246.7 CPU-s.
- **Unit tests that assumed no approval rows.** With the rows in this
  file, 14 of the 271 `scripts/validate` node tests fail (all 271 passed
  before the move, 2026-11-30): `fidelity.test.js` (4: the stubbed fold
  runs now meet the multi-run T5/T9 cases), `tests/baseline.test.js` (1:
  T5 bond-type check), `tests/experiments.test.js` (3: T21 in the
  registry and the Matrix_Spec), `tests/reactionProposed.test.js` (2:
  "the repo has no approval rows yet", T21 in `EXPERIMENTS`) and
  `tests/realism.seeds.test.js` (4: seed blocks T5, T9, T21). Task 5.41
  updates them first (test code only).
- **New tasks** in `.kiro/specs/realism-expansion/tasks.md`, after 5.40 and
  before 5.36 in file order:
  - **5.41** (G50): remove the post-barrier wells of `leps-cons`. Reason:
    under `leps-cons` the F–H–H and Cl–H–H surfaces have wells 15.9 and
    45.6 kJ/mol below HX + H after the barrier (`baseline` and
    `baseline-pre-b` ≤ 0.8), and F and Cl stay on H₂ as H₂F / H₂Cl / HCl₂
    (`.check/t540/wells.out`, `docs/physics-gaps.md` G50), so the approved
    T9 and T29 fail. Fix as a new conservative preset (e.g. `leps-cons2`,
    force = −∇E, no PE step) that keeps the `leps-cons` barriers within
    their current error (oh_h2 20.45, h_h2 39.96, cl_h2 32.95, h_cl2 7.09,
    f_h2 5.91, h_f2 9.49 kJ/mol) and leaves no point of the exit channels
    more than 1 kJ/mol below the products; fold decision with
    `npm run fidelity -- --item leps --phase A` under the approved
    definitions.
  - **5.42** (G49): diagnose and fix the reactions without ignition at
    1500 K. Reason: with no ignition every preset converts H₂ + O₂ to
    H₂O₂/H₂O and H₂ + Cl₂ to HCl, where real gas makes ≤ 2·10⁻³
    initiations over six seeds in that window (`docs/physics-gaps.md`
    G49), so the gating no-ignition blocks of the approved T24
    `knallgas_3d_ign` and T29 fail everywhere. Diagnose the initiation path
    (which pair or triple forms the first radical, and its barrier against
    the reference, e.g. H₂ + O₂ → HO₂ + H about 230 kJ/mol endothermic),
    fix it as a preset, fold decision via fidelity.
  - **5.36** (updated): runs after 5.41 and 5.42 and folds the best
    conservative candidate, which may combine `leps-cons2` with the G49
    fix. Acceptance under the approved definitions: T5 and T24 `knallgas`
    pass, summed over the seeds; Gate_Tests 15/15,
    including T9; no Phase B gain lost; barrier errors at or below the
    `leps-cons` levels.
  - **Checkpoint 6** (updated): needs the 5.41 and 5.42 outcomes, and
    T5 / T24 `knallgas` passing under the approved definitions (summed over
    the seeds, no per-seed floor).

### Charge_Model change: plain QEq → split-charge equilibration (SQE)

Decision by the project maintainer (user) on 2026-11-24 (approver: maintainer).
Approved: replace plain QEq (task 5.16) as the Charge_Model with split-charge
equilibration (SQE; R. A. Nistor, J. G. Polihronov, M. H. Müser & N. J. Mosey
2006, J. Chem. Phys. 125, 094108; author list corrected 2026-11-29), parametrized from Verstraelen, Van Speybroeck & Waroquier 2009
(J. Chem. Phys. 131, 044127). SQE was chosen over ACKS2 (Verstraelen et al.
2013, J. Chem. Phys. 138, 074108) as the simpler, better-understood model that
fixes the long-range overpolarization and keeps charge transfer within
bond-order fragments; ACKS2 needs ~2N unknowns, a saddle-point (non-CG) solve,
and bond-softness parameters that are not published for our element table.

Reason: task 5.16's plain QEq is solver-correct (dense solve to 1e-8 e, finite
differences to 1e-6) but the physics collapses. An isolated water gives O −1.8 e
/ H +0.9 e; in dynamics `water_cluster` reaches |q_O| ≈ 6 e by frame 5 and
`water_liquid` |q| ≈ 12 e. The `qeq-dsf`/`qeq-ewald`/`qeq-dsf-sub1` presets pass
only 10–11/15 gates (failing T1, T7, T8, T11, and T2 for sub1). CG fails in
80–97 % of solves in `water_liquid`, `neutralization_3d`, `nacl_dissolve_3d`,
`caf2_control`, and `caf2_precipitate` where the matrix is ill-conditioned, and
ionic scenes under Ewald become indefinite. This is design risk R2, worsened by
D6's constant hydrogen hardness. SQE puts the unknowns on BO_Graph edges with a
bond hardness κ (κ > 0 makes the system a dielectric instead of QEq's ideal
conductor), uses a bond-order-dependent κ_e = κ⁰/s_e² so transfer vanishes
smoothly as BO_σ → BO_ON (smooth bond breaking), conserves fragment charge by
construction, and regularizes the CG matrix.

Recorded in `.kiro/specs/realism-expansion/`: design D6, D8, D10, D15, risk R2,
Component 9 (now `sqe.rs`); requirements Req 21 (criteria 1, 11, 12, 13);
tasks new task 5.33 (`sqe-dsf`, `sqe-ewald`, `sqe-dsf-sub1`; `polar-1` now uses
`sqe-dsf`), with tasks 5.17–5.19, 5.21, 5.25, 5.27, 5.28, 5.29 updated to the
`sqe-*` presets. Plain QEq is kept selectable as a reference preset for
comparison; it is not a fold candidate.

**Follow-up decision (2026-11-24, approver: maintainer).**

- SQE + DSF ships first, with the Verstraelen et al. 2009 HSTF parameter
  set (thesis Paper 4 and its supporting information): Gaussian charges with
  Cordero-based widths, the Δχ bond correction, transfer across covalent
  bonds only, and the reference QEq model as a per-scene fallback for
  elements and pairs without HSTF rows. Task 5.33.1 holds the full
  specification.
- EEQBC (Froitzheim, Müller, Hansen & Grimme 2025; grimme-lab/multicharge,
  Apache-2.0) is ported as a cutoff, CG-based model in new task 5.34
  (`eeqbc-dsf`, `eeqbc-ewald`). The reference dense solve does not scale to
  4096 atoms. EEQBC and SQE are compared head to head at the Phase B fold
  (task 5.27).
- Dynamic (extended-Lagrangian) charges are an optional follow-up, task
  11.10 (`sqe-xl`).
- Recorded in design D6, Component 9 (SQE specification, EEQBC, dynamic
  charges, "Charge_Model cost and long-term plan"), the research table, and
  Req 21 (criteria 1–3, 6, 9, 11 generalized; new 14–18).

Repositories reviewed and rejected:

| Repository | Reason |
|---|---|
| ChargeFW2, Schindler et al. 2021 SQE parameters (MIT) | Fitted to NPA charges with negative hardness and κ values, so the matrix is indefinite |
| cheq (MIT, Rust) | Plain QEq; useful only as a test oracle |
| D-SQE, dissipative split-charge code | GPL-3.0 and ships no parameters; used for ideas only |
| EQeq | GPL-3.0 |
| MEPO-ML | GPL-3.0; a graph neural network for MOFs, not a charge-equilibration model |
| molmod/chargedist | Tutorial code |

### Approved Threshold Updates

Read by `scripts/validate/thresholds.js` (`parseApprovals`). A `definition`
row changes how a test measures its metric (`thresholds.js` `DEFINITIONS`).
Its `Old` number is the previous window in frames; its `New` number is the
new window in frames, or for the T3 energy gate the margin added to the
reference uncertainty (`metricsStats.js` `CANDIDATE_MARGIN`). For the
task 5.40 rows (approved 2026-11-30) `New` is the window in frames after
the ignition (`scripts/validate/tests/reactionYield.js` `useProposed`),
`0` for the T21 removal (`experiments.js` `T21_RETIRED`).

| Test | Key | Old | New | Reference | Approved by |
|---|---|---|---|---|---|
| T3 | definition | `300` frames per bath temperature; onset = first BROKEN event of any pair (H–H 1-3 contacts counted) | `2000` frames per bath temperature; onset = first BROKEN `--events` line of an `H-O` pair only (H–H, O–O ignored); pass range 1500–3500 K unchanged | `bond.H-O.D` (`reference/realism.v1.json`, 487.09 kJ/mol, ATcT) | project maintainer (user), 2026-11-23 |
| T3 | definition | `2000`-frame `water_cluster` runs at 500…3500 K; pass = first `H-O` BROKEN event at 1500–3500 K | `0.05` margin. T3 becomes "O–H bond energetics" (no simulation): `qas_sim --pair-profile H,O --config <preset>`; D_e = −min U_eff (U_eff = −∫F dr from 790 pm) must lie within `bond.H-O.D` uncertainty + 5 % (461.74–512.44 kJ/mol), r_e within `h2o.r_oh` uncertainty + 5 % (90.94–100.62 pm), the `isCorrectionCandidate` rule. The onset check moves to Target_Test T26 (does not gate). The `first_break_k` records are kept as frozen history | `bond.H-O.D` (487.09 ± 1 kJ/mol, kind `D_e_mean`: well depth incl. ZPE, mean of the two H₂O bonds; the pair well is a D_e, so like with like), `h2o.r_oh` (95.78 ± 0.05 pm, `r_e`) | project maintainer (user), 2026-11-23 |
| T24 | definition | `3000` frames after the spark; scenes `knallgas`, `knallgas_3d`, `knallgas_3d_ign` (`knallgas_3d`: photon spark on every O₂, γ 0.02) | `3000` frames after the ignition; scenes `knallgas`, `knallgas_3d_ign` (Photolysis of 4 O₂ at 600 kJ/mol, γ 0.005); the `knallgas_3d` row is dropped from T24 and the scene stays in the catalog unchanged; need 32 H₂O on every seed unchanged | realism-expansion design D4, Req 12.1, 12.4; "knallgas_3d_ign ignition choice" sweep above (proposed by realism-expansion task 3.4) | project maintainer (user), 2026-11-24 |
| T44 | definition | pass = D_e within the `water_dimer.D_e` band (20.88 ± 1.214 kJ/mol) and both relaxations (`water_dimer`, `mol_h2o`) converged; R_OO reported only ("reference pending") | `291.2` pm: pass also needs R_OO within the `water_dimer.R_OO` band, 291.2 ± 15.06 pm (entry uncertainty 0.5 pm + Reference_Tolerance 5 %); the D_e and convergence conditions are unchanged. Applied by realism-expansion task 5.39 | `water_dimer.R_OO` (Klopper, van Duijneveldt-van de Rijdt & van Duijneveldt, PCCP 2, 2227 (2000), R_e 291.2 ± 0.5 pm), added by task 5.31 (proposed by realism-expansion task 5.31) | project maintainer (user), 2026-11-29 |
| T5 | definition | `3000` frames after the photon spark, `knallgas` seed 11 at 298 K: O–H bonds ≥ 4 and O–O bonds ≤ 2 (`--reaction`) | `40000` frames after the photon spark (frame 10, 600 kJ/mol ≈ 199 nm, all 4 O₂ photolysed) at a **1500 K** bath, seeds 11–16: Σ H₂O molecules ≥ 5 over the six seeds (multi-run Baseline_Test, `--molecules`); leaves the seed sweep | Derivation: H₂/O₂ radical mechanism (Baulch et al. 2005/1992 via FFCM-1, `rates/sourcedMechanisms.js`) in the scene volume at 1500 K over 60 ps: λ = 12.1 H₂O over six seeds (95 % 6–19), floor 5 at α = 1 % (proposed by realism-expansion task 5.40) | project maintainer (user), 2026-11-30 |
| T9 | definition | `500` frames after the photon spark (frame 40, 250 kJ/mol ≈ 479 nm), `h2_f2` seed 11 at 298 K: H–F bonds ≥ 2 and F–F bonds ≤ 2 (`--bonds`) | `6000` frames after the photon spark at **420 kJ/mol** (≈ 285 nm, F₂ continuum; kicks every F₂), 298 K, γ 0.05, seeds 11–16: Σ HF molecules ≥ 8 over the six seeds; leaves the seed sweep | Derivation: F + H₂ (IUPAC 2007), H + F₂ (Cohen & Westberg 1983), F + F + M (Ultee 1977) from 8 F atoms at 298 K over 9 ps: λ = 16.0 (95 % 9–24), floor 8; F₂ band: Levelt et al., Chem. Phys. Lett. 210, 307 (1993) (proposed by realism-expansion task 5.40) | project maintainer (user), 2026-11-30 |
| T24 | definition | `3000` frames after the ignition, `knallgas` and `knallgas_3d_ign` at 298 K: H₂O ≥ 50 % of min(H/2, O) on every seed | `40000` frames after the ignition at a **1500 K** bath, both scenes, seeds +0..+5: per scene Σ H₂O ≥ 5 (`knallgas`) and ≥ 10 (`knallgas_3d_ign`, Photolysis of 4 O₂); a no-ignition block per scene at 1500 K, gating for `knallgas_3d_ign` (every H₂ and O₂ kept on every seed: the old block forms 51 H₂O there without ignition), reported only for `knallgas` (its H₂O₂ is G49, the same with the block off); `knallgas.pass` is the "redefined T24 `knallgas`" of task 5.36 | Derivation: as T5; `knallgas_3d_ign` from 64 H₂ + 28 O₂ + 8 O: λ = 19.2 (95 % 11–28), floor 10. No-ignition: H₂ + O₂ → H + HO₂ ≤ 1.6·10⁻³ initiations over six seeds (ΔrH 230 kJ/mol, ATcT), so 0 reactant loss (proposed by realism-expansion task 5.40) | project maintainer (user), 2026-11-30 |
| T29 | definition | `20000` frames in all, Photolysis of 8 Cl₂ at frame 10 (360 kJ/mol ≈ 332 nm), `h2_cl2` at 1500 K: HCl ≥ 32 on every seed; barriers reported | `20000` frames after the same Photolysis (20010 in all), seeds +0..+5: Σ HCl ≥ 155 over the six seeds (HCl per photolysed Cl₂ reported), and a gating no-ignition block that keeps every H₂ and Cl₂ on every seed (the old block forms 46–50 HCl per seed without photolysis); `cl_h2`/`h_cl2` barriers still reported, not gating | Derivation: Cl + H₂ (Kumaran, Lim & Michael 1994), H + Cl₂ and Cl + Cl + M (Baulch et al. 1981), H + HCl (Adusei & Fontijn 1994) from 16 Cl atoms at 1500 K over 30 ps: λ = 185.9 (95 % 160–213), floor 155. No-ignition: Cl₂ + M → 2 Cl + M 5.1·10⁻⁴ over six seeds (Baulch et al. 1981), so 0 reactant loss (proposed by realism-expansion task 5.40) | project maintainer (user), 2026-11-30 |
| T21 | definition | `3000` frames after the photon spark, `knallgas` at 298 K: O–H bonds = 8 (also in the seed sweep) | `0`: T21 removed (Validation_Suite and seed sweep). Its full conversion has no affordable fair window: the H₂/O₂ mechanism gives 2.9 of 8 H₂O per seed after 120 ps at 1500 K (4.3 after 500 ps), and every preset levels off by 60 ps (`leps-cons` 20 → 22 H₂O over six seeds, `baseline` 38 → 38). The water yield is the proposed T5 | Derivation as T5 (`.check/t540/est3.mjs`, `p-k120.tsv`) (proposed by realism-expansion task 5.40) | project maintainer (user), 2026-11-30 |

---

## Scene Catalog Architecture

All 11 scenes live in `wasm-kernel/src/scenes.rs` as one of three geometry types:

**`Geometry::Explicit`** — 5 hand-placed scenes with intentional geometry:
`hf_water`, `nacl_water`, `isotope_ch4`, `neutralization`, `sodium_water`

**`Geometry::Fill`** — random rejection-sampled placement, single species:
`water_sphere` (12× H₂O), `water_cluster` (15× H₂O), `peroxide_decomp` (6× H₂O₂)

**`Geometry::Grid`** — jittered lattice with ratio-striped species assignment,
guarantees local mixing for reactive scenes:
`knallgas` (O₂:H₂ = 1:2, 12 mol, 420 pm spacing),
`h2_f2` (H₂:F₂ = 1:1, 8 mol, 350 pm spacing),
`methane_burn` (CH₄:O₂ = 1:2, 12 mol, 400 pm spacing)

`grid_fill` config: `Species { smiles, ratio, charges, bond_de }` + `n_total` +
`spacing_pm` + `seed`. The ratio-striped cycle `[s0×r0, s1×r1, ...]` is
Fisher-Yates shuffled within each block, then molecules are distributed across
all grid cells via stride. Guarantees every minority-species cell is surrounded
by majority-species neighbors — critical for reaction completion.

**Nothing stored as xyz.** `scenes/` is gitignored. `gen_scene.js`, `smiles.js`,
`smilesLayout.js` are deleted.

---

## Next Physics Priorities

Moved to [docs/roadmap/physics-priorities.md](docs/roadmap/physics-priorities.md)
(kept separate for the docs length rule; content unchanged).

## Remaining Experiment Targets

### E1 — Knallgas (T5 ✗ known failure, T21 ✗)

oh=3 oo=3 hh=0 at 3000 frames under `baseline` (the earlier table at 40a8639
recorded oh=4 oo=2). T21 (knallgas-complete, oh_bonds == 8) is the full-reaction target.
The 0.55/0.25 reporter did not change T5 (task 10.5).

T5's thresholds (oh ≥ 4, oo ≤ 2) are loose: they count H–O bonds, and four
H–O bonds can be four OH radicals with no water at all. T5 is not evidence
that water forms: the current `baseline` run passes T5 with oh=4 oo=1
while H2O = 0 on every seed. T24 (water-formation, task 24.1) is the strict check: the
`products` count of `H2O` (the `molecules.rs` formula used by `--molecules`)
3000 frames after the spark (frames 2500–3000, read at the end) must be
≥ 50% of the stoichiometric maximum, min(H/2, O) = 8 for the 24-atom scene,
on every seed +0..+5. Baseline (3010 frames, spark at 10, `baseline`):

| Seed | H2O | Products |
|---|---|---|
| +0 (11) | 0 | H:12 HO:4 O:2 O2:1 |
| +1 (12) | 0 | H:15 HO2:1 O:1 O2:1 O3:1 |
| +2 (13) | 0 | H:15 HO2:1 O:1 O2:1 O3:1 |
| +3 (14) | 0 | H:16 O2:2 O4:1 |
| +4 (15) | 0 | H:15 HO:1 O:4 O3:1 |
| +5 (16) | 0 | H:14 HO:1 HO2:1 O:1 O2:2 |

The browser path (`node scripts/parity/knallgas.js knallgas 3010 --button
--molecules`, real `src/sim/*.js` modules in node) gives the same products
as the CLI for seed +0 (`scripts/parity/parity.test.js`). T24 is a
Target_Test and does not gate `npm run check`. Cause diagnosis (task 24.2):
G22–G32 under "Next Physics Priorities"; primary cause G22 (non-conservative
fixed-BO Morse force, H–H unbound), then G23 (Pauli tail barrier).

### E2 — H₂ + F₂ → 2HF (T9 ✓)

HF=2 FF=0 at 500 frames with catalog seed 11. SEEDS shows 2/6 seeds pass.

### E3 — H₂O₂ thermal decomposition

Peroxide stable at 220K (T11 ✓). Thermal decomp at 420K not yet a test.
Add T12: run `peroxide_decomp` with `--bath 450`, expect OO bonds to break.

### E4 — NaCl solvation

Scene exists (`nacl_water` in catalog). Test: Na⁺ and Cl⁻ separate within 500
frames at 298K. Add T13.

### E5 — CH₄ tetrahedral geometry (T10 ✓)

mean=108.6° σ=17.6°. Passing.

### E6 — Ar vdW clustering at 77K

T6 confirms inertness. Add T14: `water_sphere` at 77K, check Ar clusters form
(BO < BO_ON but LJ attraction visible in z_mean drift).

---

## Renderer: 3D Projection (G6, closed)

The physics is fully 3D. The renderer projects x,y only — molecules tumble
freely and can appear edge-on. This is a UX issue, not a physics issue.

**Done (task 15):** Plane_Alignment in `physics/align.rs` applies the PCA
plane torque per `docs/physics-engine.md` §3D Projection to each bonded
cluster of 3+ atoms, scaled by η = 1 − 2λ_min/(λ₁ + λ₂) (η≈0 for CH₄, 1 for
H₂O). Toggle: sandbox `physics-controls` checkbox (`setAlign` in
`src/sim/wasmBridgeControls.js`) and CLI `--align`; off by default, so
validation runs without it. Tests: `tests/align_geometry.rs`,
`tests/align_normal.rs`, `tests/align_tetra.rs`.

## Renderer: transition bonds and EHT clusters (G9, G10, closed)

**G9 (task 21.11):** `src/sim/rendererTransition.js` draws each
Transition_Pair as a dashed line with opacity (BO − OFF)/(ON − OFF), clamped
to [0, 1]; `renderer.js` calls `drawTransitions`. Test:
`src/sim/rendererTransition.test.js`.

**G10 (task 21.13):** `ehtClusters(reported, transitions)` in
`src/sim/ehtSolver.js` adds Transition_Pair edges, so reacting molecules
share one Hamiltonian; `physics.js` feeds it `transitionEdges(...)`. Tests:
`src/sim/ehtSolver.clusters.test.js`, `src/sim/ehtLowdin.test.js`.

**Task 24.9:** the dashes were drawn before the atoms. At BO 0.25–0.55 a pair
is about 1–1.5 r0 apart, which at the default zoom (0.23 px/pm in
`knallgas_3d`) is shorter than the two atom discs, so the atoms covered them:
knallgas_3d frames 31 and 39 (spark at 10) had 12 pairs, 4 with ≥ 3 dash
pixels. `drawTransitions` now runs after the atoms and depth fog, 2.5 px wide
with round caps: 10 of 12 visible (the other two are BO 0.286, opacity 0.12,
and a 4 px pair seen end-on). Transition_Pairs are rare under the folded
baseline (0.55/0.25): knallgas 0.04 per frame after the spark (96% of frames
none, max 3), knallgas_3d 0.28 per frame (about 1 per frame in frames
10–300, 0.08 in 2500–3000). Evidence: `.check/t249/trans-{before,after}.out`,
`.check/t249/transitions-per-frame.txt`.

## UI follow-ups

Reported by the user in manual testing after 24.7/24.8; for a later UI spec,
not fixed in 24.9:

- The 2D/3D view toggle and the locality slider feel odd without a zoom
  control: the locality radius and perspective change what is drawn but the
  scale stays fixed, so the effect is hard to read. Add zoom (wheel / pinch)
  and maybe fit-to-locality.
- Plane alignment had no visible effect for the user. Check what it changes
  per scene (it only acts on in-plane molecules) and show feedback, or hide
  it where it does nothing.
- Single atom vs single molecule selection is unclear: which click selects
  an atom, which selects a molecule, and what the selection drives (inspector,
  locality focus, drag).

---

## What NOT to change

- `BOND_TABLE` BDE/r₀/alpha values — correct literature values (11 entries
  corrected under Req 21.5, see "BOND_TABLE corrections")
- `bondHelpers.js` Pauling ionic % formula — correct
- `moleculeDetector.js` connected-component graph — correct
- BAOAB integrator structure — correct, verified against literature
- All Clearstack spec constraints (≤150 lines, `#` aliases, no bundler)
- `R_GAS = 0.0083144626`, `K_COUL = 138935.458` — exact physical constants
- `epsilon`/`sigma` in `elements.js` — empirically tuned for current LJ form
- `grid_fill` seeds (knallgas=11, h2f2=11, methane_burn=5) — deterministic layout,
  changing a seed changes the reaction outcome
- `baseline` non-bonded set (G1, preset `uff-geometric`): **keep-baseline**.
  Fidelity_Score 0.2299 → 0.8634 (no Realism_Gain); fails T1, T3, T4, T5, T10.
  Report: [docs/fidelity/uff-geometric-20261122.md](docs/fidelity/uff-geometric-20261122.md)
- `baseline` Current_Pair_Force (D3, preset `conservative-bo`): **keep-baseline**.
  Realism_Gain (T15 drift 8.39e-3 → 1.79e-4) but fails T3 (`first_break=none`)
  and T9 (`HF=0 FF=4`, Threshold_Update not approved).
  Report: [docs/fidelity/conservative-bo-20261122.md](docs/fidelity/conservative-bo-20261122.md)
- `baseline` zero Morse for noble-gas pairs (D3a, preset `noble-wall`):
  **keep-baseline**. Realism_Gain (score 0.5176 → 0.5127) but required T14
  fails (nn 470.52 → 470.79 pm).
  Report: [docs/fidelity/noble-wall-20261122.md](docs/fidelity/noble-wall-20261122.md)
- All three presets stay selectable in `PRESETS` (`physics/config.rs`). No
  Threshold_Update was approved for any of them. They (and every other trial
  preset) are built on `baseline-pre-wf3`, the `baseline` they were judged
  against, so they did not change with the 24.8 fold.
- `baseline` LEPS Sato parameters (item `leps`, preset `leps-oh`, task 3.5):
  **keep-baseline**. Fidelity_Score 0.3725 → 0.3725 (no Realism_Gain):
  Path_Profile barriers are identical under both variants, `oh_h2` 28.00
  (ref 20.50), `h_h2` 17.19 (ref 40.17), `o_h2` 44.16 (ref 53.85) kJ/mol.
  Baseline_Tests 11/11 under both; Phase A: T27 fails under both, Seed_Sweep
  and T22/T25 timings equal, no budget exceeded. `leps-oh` carries today's
  O Sato set because no O Sato value moves any barrier: the LEPS free-atom
  gate is off at every transition state (G38 in `docs/physics-gaps.md`).
  `leps-oh` stays selectable. Follow-up (G38): a future preset that weights
  the LEPS correction by a smooth function of the attacker's free valence
  instead of the binary free-atom test (this also removes the PE step at
  BO_ON), then a new `leps` report.
  Report: [docs/fidelity/leps-20261123.md](docs/fidelity/leps-20261123.md)
- `baseline` spin–orbit term (item `so`, preset `so-quench`, task 3.22):
  **keep-baseline**. Fidelity_Score 1.2556 → 1.2601 (no Realism_Gain): the
  full `cl_h2` barrier moves 81.12 → 83.42 kJ/mol (REF2 36.40, error
  122.86 % → 129.18 %) and `oh_h2` 28.00 → 28.81 (REF2 21.34); `o_h2` 44.16 →
  44.86 (REF2 54.81) improves. Baseline_Tests 11/11 → 10/11: T5 fails
  (`oh=8 oo=3 hh=2`, threshold `oo<=2`, no approved Threshold_Update); T3
  unchanged (`pe_well` 487.09). Phase A: T27 fails and T29 passes under both
  (nr barriers), T66 0/3 under `so-quench`, other Target_Tests same
  pass/fail, no budget exceeded. The term itself behaves as designed (cl_h2
  and oh_h2 full − nr = ε exactly; o_h2 0.72 vs ε_O 0.93 from a branch jump
  on the stepped path, G38); the misses are the non-relativistic surface.
  `so-quench` stays selectable. Follow-up: re-run the `so` report after a
  G38 barrier preset. Notes: [docs/physics-spin-orbit.md](docs/physics-spin-orbit.md).
  Report: [docs/fidelity/so-20261124.md](docs/fidelity/so-20261124.md).
  Re-run by task 5.30 against the post-5.27 `baseline` (`leps-smooth` was
  not folded, and `so-quench` stays on `baseline-pre-b`): **keep-baseline**,
  1.2557 → 1.2601, 11/11 → 10/11 (T5 `oh=8 oo=3`), no budget exceeded,
  T66 0/3 unchanged ([so-20261128](docs/fidelity/so-20261128.md)).
- `baseline` LEPS gate (item `leps`, preset `leps-smooth`, task 5.30):
  **keep-baseline**. Fidelity_Score 0.3726 → 0.3334 without Realism_Gain
  (oh_h2 28.00 → 34.11 kJ/mol, error 36.6 → 66.4 %; h_h2 17.19 → 27.43,
  o_h2 44.16 → 52.82); Baseline_Tests 11/11 → 9/11 (T5 `oh=0`, T9 `HF=0`), no
  budget exceeded. Phase A: T29 6/6 → 0/6, T36 6/6 → 5/6, T24/T12/T27/T28/T33/T66
  still fail. `leps-smooth` stays selectable.
  Report: [docs/fidelity/leps-smooth-20261128.md](docs/fidelity/leps-smooth-20261128.md);
  notes: [docs/physics-leps-smooth.md](docs/physics-leps-smooth.md)
- `baseline` LEPS entrance channel (item `leps`, preset `leps-cons`, task
  5.35): **keep-baseline pending test redefinition (5.40), fold planned in
  5.36** (maintainer decision 2026-11-30: go conservative). `npm run fidelity -- --item leps --baseline
  baseline --candidate leps-cons --phase A`: Fidelity_Score 0.3726 → 0.0625
  with Realism_Gain (oh_h2 28.00 → 20.45, h_h2 17.19 → 39.96 kJ/mol, o_h2
  44.16 unchanged), Baseline_Tests 11/11 → 9/11 (T5 `oh=2 oo=3 hh=8`, T9
  `HF=0 FF=4`; the report's suggested Threshold_Updates are not proposed),
  no budget exceeded (T22 0.775 ms, T25 3.53 ms, T48 1.1235×). Phase A: T27
  passes (28.005 → 20.447), T29 6/6 → 0/6 (HCl 8–21), T32 4/6 → 0/6, others unchanged.
  `leps-cons` stays selectable. Report:
  [docs/fidelity/leps-20261130.md](docs/fidelity/leps-20261130.md); notes:
  [docs/physics-leps-cons.md](docs/physics-leps-cons.md)
- `baseline` Coulomb term (G16, preset `coul-dsf`, task 5.27): **folded**.
  `baseline` is now `coul-dsf` (DSF α 0.0025 pm⁻¹, R_c 800 pm, fixed scene
  charges, strict 1-2/1-3 exclusion); the pre-fold `baseline` stays
  selectable as `baseline-pre-b`, and every realism-expansion trial preset
  (`leps-oh` … `polar-1`) is built on `baseline-pre-b`. Table below.
- `baseline` H-bond cohesion (G39, item `hb`, preset `hb-intermol`, task
  5.31): **folded** (2026-11-28). `npm run fidelity -- --item hb --baseline
  baseline --candidate hb-intermol --phase A`: accept, Realism_Gain,
  Fidelity_Score 0.0821 → 0.0488 (g_OO peak error 6.25 → 0.89 %, dimer D_e
  16.21 → 2.25 %, R_OO 9.65 → 6.01 %, D 22.60 → 22.05 %, θ_HOH 0.94 → 0.63 %,
  r_OH 1.82 → 2.34 %); Baseline_Tests 11/11 under both (T5 `oh=16 oo=0 hh=0`);
  parity 38/38 scenes; T22 0.594 ms, T25 2.909 ms, T48 1.039×, no budget
  exceeded. Phase A: T41 0/6 → 6/6, T39 r_peak 6/6 in band but D fails 6/6,
  P 2318–2702 → 348–659 bar; T29 6/6, T35, T36, T40 pass under both; T24
  `knallgas` 1/6 → 3/6 seeds below 4 H₂O (target, not a gate). `baseline` is
  now `hb-intermol`; the pre-fold `baseline` is `baseline-pre-hb`, the base
  of `leps-smooth`, `hb-intermol` and `hb-intermol-lj`.
  Report: [docs/fidelity/hb-20261128.md](docs/fidelity/hb-20261128.md).
  `hb-intermol-lj` (with the G15 LJ sign fix): accept, 0.0821 → 0.0538,
  11/11, P −495…+211 bar; not folded because `hb-intermol` scores lower and
  the LJ sign is its own item (G15, `g15-lj` keep-baseline in 5.27).
  Report: [docs/fidelity/hb-hb-intermol-lj-20261128.md](docs/fidelity/hb-hb-intermol-lj-20261128.md).
- `baseline` valence and formed-fragment geometry (G41, G42, G43, G45, item
  `val`, preset `val-pi`, task 5.32): **folded** (2026-11-29). `npm run
  fidelity -- --item val --baseline baseline --candidate val-pi --phase A`:
  accept, Realism_Gain, Fidelity_Score 0.2121 → 0.0757 (N₂ r_NN error 32.10 →
  0.11 %, O₃ θ_OOO 48.63 → 16.11 %, r_OO 20.95 → 19.16 %, θ_HNH 4.11 →
  1.92 %, r_NH 0.29 → 0.55 %); Baseline_Tests 11/11 under both (T5 `oh=13
  oo=1 hh=1`, was `oh=16 oo=0 hh=0`); T22 0.668 ms, T25 3.390 ms, T48
  1.134×, no budget exceeded; parity 38/38 scenes. Phase A: T35, T36, T29,
  T40, T41 pass under both; T34 still 0/6 (open O₃ on 3/6 seeds, r_OO ≈ 150
  pm); T28 unchanged; the grid_fill Seed_Sweep T5 drops to 5/6 (seed +2
  `oh=8 oo=3`, informational). T24 `knallgas` 5/6 seeds ≥ 4 H₂O (was 3/6),
  `knallgas_3d_ign` 4/6 ≥ 32 (was 2/6). `baseline` is now `val-pi`; the
  pre-fold `baseline` is `baseline-pre-val`, the base of `val-pi`.
  Report: [docs/fidelity/val-20261129.md](docs/fidelity/val-20261129.md); notes: [docs/physics-val-pi.md](docs/physics-val-pi.md).
  A first run (same day) left the O₃ metrics unmeasured because the metric
  block lacked the `ozone` photolysis spark (`fidelityVal.js` now copies
  the T34/T35 blocks); its verdict was also accept (0.4730 → 0.4052).

### Phase B presets (task 5.27): dispositions

Every report is `npm run fidelity -- --item polarity --baseline baseline
--candidate <p> --phase B --tag <p>` against the pre-fold `baseline` (now
`baseline-pre-b`), Fidelity_Score 0.2043, Baseline_Tests 11/11. Item
`polarity` (new in `reference/realism.v1.json`) uses the G1 nonbonded
Realism_Metrics plus the T15 drift: H₂O r_OH and θ_HOH, g_OO first peak,
self-diffusion, Ar₂ r_e and well depth (`fidelityScenes.js`). Phase B
Target_Tests (T42–T48, T67) are reported and do not affect the verdict.
Runner and logs: `.check/t527/` (`run-reports.mjs`, `<p>.log`,
`summary.md`). Metric deltas are error changes in percentage points
(candidate − baseline); T22 budget 4 ms, T25 8 ms, T48 2.0×.

| Preset | Fidelity_Score | Baseline_Tests | Key metric deltas | T22 / T25 ms | T48 × | Verdict | Report |
|---|---|---|---|---|---|---|---|
| `g15-lj` | 0.2043 → 0.2001 (gain) | 10/11, T5 ✗ (`oh=10 oo=3 hh=3`) | g_OO −1.8, D −2.1, Ar ε +0.9 | 0.41 / 2.80 | 1.00 | **keep-baseline** (T5, no approved Threshold_Update) | [polarity-g15-lj](docs/fidelity/polarity-g15-lj-20261127.md) |
| `g17-excl` | 0.2043 → 0.2043 | 11/11 | none | 0.40 / 2.60 | 1.02 | **keep-baseline** (no Realism_Gain); its `excl_strict` is folded as part of `coul-dsf` | [polarity-g17-excl](docs/fidelity/polarity-g17-excl-20261127.md) |
| `g18-cells` | 0.2043 → 0.2043 | 10/11, T5 ✗ (`oh=6 oo=3 hh=5`) | none | 0.40 / 2.59 | 0.97 | **keep-baseline** (T5, no gain) | [polarity-g18-cells](docs/fidelity/polarity-g18-cells-20261127.md) |
| `g19-bo-dyn` | 0.2043 → 0.2043 | 11/11 | none | 0.40 / 2.60 | 0.99 | **keep-baseline** (no Realism_Gain) | [polarity-g19-bo-dyn](docs/fidelity/polarity-g19-bo-dyn-20261127.md) |
| `g37-*` | — | — | — | — | — | none needed: G37 is closed by the strict exclusion (task 5.9), now in `baseline` | — |
| **`coul-dsf`** | **0.2043 → 0.1931** | 11/11 | g_OO −7.1 (317.5 → 262.5 pm), θ −0.7, D −0.7, r_OH +0.7; T44 D_e −0.12 → 17.5 kJ/mol | 0.53 / 2.61 | 1.40 | **accept → folded** | [polarity-coul-dsf](docs/fidelity/polarity-coul-dsf-20261127.md) |
| `coul-ewald` | 0.2043 → 0.1907 | 11/11 | g_OO −7.1, D −2.2, θ −1.0, r_OH +0.8 | 0.96 / 2.61 | 1.79 | accept, **not folded**: Ewald rejects `water_vapor` at load (kmax 61 > 32), so it cannot be `baseline`; D7 keeps Ewald as the reference solver | [polarity-coul-ewald](docs/fidelity/polarity-coul-ewald-20261127.md) |
| `sqe-dsf` | 0.2043 → 0.2006 | 11/11 | g_OO −5.4, r_OH −0.3, θ +1.2, D +0.8, drift +1.0; T42 H₂O 1.851 D, T44 14.15 kJ/mol | 0.66 / 3.74 | 1.74 | accept, **not folded** (higher score than `coul-dsf`); accepted Charge_Model, base of `polar-1` | [polarity-sqe-dsf](docs/fidelity/polarity-sqe-dsf-20261127.md) |
| `sqe-ewald` | 0.2043 → 0.2066 | 11/11 | θ +0.9, D +0.9 | 1.40 / **42.4** | **2.40** | **keep-baseline** (no gain; T25, T48 budgets exceeded) | [polarity-sqe-ewald](docs/fidelity/polarity-sqe-ewald-20261127.md) |
| `eeqbc-dsf` | 0.2043 → 0.2113 | 11/11 | g_OO +5.4, drift +0.3; T42 H₂O 0.755 D, T44 0.06 kJ/mol | 1.22 / 6.98 | **2.96** | **keep-baseline** (no gain; T48 budget exceeded) | [polarity-eeqbc-dsf](docs/fidelity/polarity-eeqbc-dsf-20261127.md) |
| `eeqbc-ewald` | 0.2043 → 0.1894 (gain) | 11/11 | g_OO −10.7, θ +0.6, r_OH −0.5 | 1.60 / **22.6** | **3.33** | **keep-baseline** (T25, T48 budgets exceeded) | [polarity-eeqbc-ewald](docs/fidelity/polarity-eeqbc-ewald-20261127.md) |
| `eeqbc-dsf` vs `sqe-dsf` (head to head) | 0.2006 → 0.2113 | 11/11 both | g_OO +10.7, D −1.5, drift −0.7 | 1.17 / 6.74 | 2.92 | SQE kept as the Charge_Model | [polarity-sqe-vs-eeqbc](docs/fidelity/polarity-sqe-vs-eeqbc-20261127.md) |
| `polar-1` (= `sqe-dsf`, α 0.0005) | 0.2043 → 0.1968 | 11/11 | g_OO −5.4, D −0.9, θ +0.8, drift +0.4; T42 H₂O 1.40 D, T44 7.30 kJ/mol | 0.67 / 3.74 | 1.57 | accept, **not folded** (0.1968 > 0.1931) | [polarity-polar-1](docs/fidelity/polarity-polar-1-20261127.md) |
| `qeq-dsf` (reference, contrast only) | 0.2043 → 5.2529 | 7/11 (T1, T7, T8, T11 ✗) | g_OO +73, D +31, drift +34 | 0.67 / 3.82 | 2.22 | not a fold candidate | [polarity-qeq-dsf](docs/fidelity/polarity-qeq-dsf-20261127.md) |
| `qeq-ewald` (reference, contrast only) | 0.2043 → 2.3861 | 7/11 (T1, T7, T8, T11 ✗) | g_OO +71, D +18, drift +14 | 2.19 / 42.2 | 4.17 | not a fold candidate | [polarity-qeq-ewald](docs/fidelity/polarity-qeq-ewald-20261127.md) |
| `uff-geometric-g15` (G1 on G15, item `g1`) | 0.2384 → 0.2322 | 8/11 (T3, T5, T9 ✗) | D +32.3, g_OO +8.9; Ar ε −31.6, Ar r_e −13.3 | 0.42 / 2.70 | 1.04 | **keep-baseline** (no gain, three gates) | [g1-uff-geometric-g15](docs/fidelity/g1-uff-geometric-g15-20261127.md) |

Under the pre-fold `baseline` the timings were T22 0.40 ms, T25 2.60 ms,
and T48 `baseline` 22.1–23.9 ms per frame on `water_liquid`. Phase B
Target_Tests fail under every preset, `baseline` included. Per seed, T45
and T47 pass on no seed anywhere; T46 passes on 1 of 6 seeds under
`coul-ewald` and `sqe-ewald`, T67 on 1 of 6 under `sqe-ewald`. T43 fails
everywhere; T42 fails everywhere (`sqe-dsf` matches the H₂O
dipole, 1.851 D against 1.855, but HF, HCl and NaCl run the QEq fallback);
T44 fails everywhere (best `coul-dsf` 17.5 of 20.9 kJ/mol); T48 passes for
every DSF preset except `eeqbc-dsf` and `qeq-dsf`. The Seed_Sweep is
unchanged except T5 (`coul-dsf` 6/6 against 5/6 under `baseline`, `g15-lj`
and `g18-cells` 5/6). No Threshold_Update was proposed or approved.

**Charge_Model decision: SQE.** `sqe-dsf` is accepted and EEQBC is not:
`eeqbc-dsf` has no Realism_Gain, exceeds T48 (2.96× against 1.74×), and
its charges are about 40 % of SQE's (H₂O 0.755 D, water dimer 0.06 kJ/mol).
SQE runs the QEq fallback in 18 of the 38 scenes (13 of the 29 pre-Phase-B
scenes: every scene with Na or Ca, or a H–H, H–F, H–Cl, F–F, Cl–Cl or O–F
edge; per-scene list `.check/t527/charge-model-coverage.tsv`); EEQBC covers
all 38. Details: [docs/physics-electrostatics-fold.md](docs/physics-electrostatics-fold.md)
("Phase B fold decisions"; moved out of `docs/physics-electrostatics.md` by
task 5.28).

**DSF α:** the DSF − Ewald sweep (`wasm-kernel/tests/dsf_alpha_sweep.rs`,
`water_liquid` and `nacl_crystal`) selects α = 0.0005 pm⁻¹ (largest
snapshot spread of E_DSF − E_Ewald 0.082 kJ/mol per atom, against 0.258 at
the default 0.0025). The existing DSF presets are frozen by Property 1, so
the swept α is used only in the new `polar-1`. Under SQE it lowers the
charges (H₂O 1.85 → 1.40 D), so `polar-1` scores worse than `coul-dsf`. The
folded `baseline` keeps α = 0.0025.

**`polar-1`** = `sqe-dsf` with the swept α. None of `g15-lj`, `g17-excl`,
`g18-cells`, `g19-bo-dyn` was accepted, so none is part of it.

**Fold.** Four presets were accepted (`coul-dsf`, `coul-ewald`, `sqe-dsf`,
`polar-1`), and each replaces the same Coulomb term. The maintainer chose
(2026-11-27) to fold the better of `coul-dsf` and `polar-1`, which is
`coul-dsf`. Changes: `config.rs` `BASELINE` = `coul-dsf` except the name,
the old `BASELINE` renamed `PRE_B` (`baseline-pre-b`), every trial preset
rebased on `PRE_B` so its cells stay byte-identical; `legacy-40a8639` and
the golden tests are unchanged. The start-hash manifest records the changed
`baseline` cells under `allowed_changes` (preset `coul-dsf`, this report).
This closes G16, G17 and G37 in `baseline`. G15, G18 and G19 stay open in
`baseline`: their fixes exist only as the presets `g15-lj`, `g18-cells` and
`g19-bo-dyn`, which were not folded (`docs/physics-gaps.md`; task 5.28
corrected the earlier "closed" wording). The Ground-Truth table
above is from before the fold; task 5.28 re-runs the deferred Phase A tests
under the new `baseline` and `polar-1`.

### T24 fix presets (tasks 24.4, 24.5): dispositions (task 24.8)

`water-fix-3` is **folded into `baseline`** (`wasm-kernel/src/physics/config.rs`:
`BASELINE` sets `conservative_bo`, `morse_taper`, `overcoord_linear`,
`oo_single: OO_SINGLE`, `hoh_bonus: WF3_HOH`, `pair_overrides: WF3_PAIRS`).
The pre-fold `baseline` stays selectable as `baseline-pre-wf3`;
`legacy-40a8639` and the golden tests are unchanged. No threshold was changed
and no Threshold_Update was needed.

Items: `water-fix-3` changes the pair force (D3, item `d3`, alias
`conservative-bo`) and the H–O `BOND_TABLE` row (item `bond_table`). The taper,
linear overcoordination, O–O blend and H–O–H bonus are not Protected_Items;
as in task 13.10 they fold when every Baseline_Test passes. `g1` (water
structure, Ar₂) and `baoab` (MB/thermostat) were run for information.

| Preset | Item | Verdict | Fidelity_Score | Baseline_Tests (baseline 10/11, T3 ✗) | Report |
|---|---|---|---|---|---|
| **`water-fix-3`** | `d3` | **accept** | 0.0140 → 0.0058 (r_oh 1.95 → 1.15 %, T15 drift 8.4e-3 → 1.5e-5) | 11/11 | [d3-water-fix-3](docs/fidelity/d3-water-fix-3-20261123.md) |
| **`water-fix-3`** | `bond_table` | **accept** | 0.0241 → 0.0046 (ω_HO 3639 → 3832 cm⁻¹) | 11/11 | [bond_table-water-fix-3](docs/fidelity/bond_table-water-fix-3-20261123.md) |
| `water-fix-3` | `g1` (info) | keep-baseline | 0.2299 → 0.2384: θ_HOH 7.4 → 1.6 %, but g_OO first peak 272.5 → 317.5 pm (2.7 → 13.4 %, G36) | 11/11 | [g1-water-fix-3](docs/fidelity/g1-water-fix-3-20261123.md) |
| `water-fix-3` | `baoab` (info) | keep-baseline | 0.0475 → 0.0481 (T_H 0.85 → 1.74 %, D 22.4 → 23.3 %) | 11/11 | [baoab-water-fix-3](docs/fidelity/baoab-water-fix-3-20261123.md) |
| `water-fix-2` | `d3` | keep-baseline | 0.0140 → 0.0061 (gain) | 10/11: T3 ✗ (D_e 458.64) | [d3-water-fix-2](docs/fidelity/d3-water-fix-2-20261123.md) |
| `water-fix-2` | `bond_table` | keep-baseline | 0.0195 → 0.0122 (gain) | 10/11: T3 ✗ | [bond_table-water-fix-2](docs/fidelity/bond_table-water-fix-2-20261123.md) |

T24 seed sweep (`node scripts/validate.js T24 T26 --config <p>`,
`.check/t248/t24-<p>.out`; `knallgas` seeds +0..+5 need 4, `knallgas_3d`
seeds +0..+5 need 32):

| Preset | `knallgas` H₂O | `knallgas_3d` H₂O | T26 | Disposition |
|---|---|---|---|---|
| `baseline-pre-wf3` | 0,0,0,0,0,0 | 0,0,0,0,0,0 | ✗ 1500 K | replaced |
| **`water-fix-3`** (= `baseline`) | **5,5,4,6,5,5 ✓** | 15,15,13,17,14,16 ✗ | ✓ none | **folded** |
| `water-fix-2` | 5,6,5,4,4,5 ✓ | 16,16,14,8,14,19 ✗ | ✓ none | kept as preset, keep-baseline (T3) |
| `water-fix-2-t3` | 2,3,6,5,5,3 ✗ | 10,8,10,9,11,7 ✗ | ✗ 3500 K | kept as preset, T24 and T26 lost (24.5) |

The 24.4 intermediates were not given full reports: their gate runs already
fail Baseline_Tests (`.check/t244/<preset>.json`, the T3 of that run is the
former break-temperature check, now T26) and their T24 is below
`water-fix-3` (`.check/t244/sweep-summary.txt`, `knallgas` 298 K γ 0.005 /
`knallgas_3d` γ 0.02). All stay selectable, built on `baseline-pre-wf3`.

| Preset | Failing gates (24.4 run) | T24 `knallgas` mean | `knallgas_3d` mean | Disposition |
|---|---|---|---|---|
| `conservative-bo` | T3, T5, T9 | 1.50 | 9.00 | keep-baseline (report 20261122 above); its force is part of `water-fix-3` |
| `morse-taper` | T5, T7, T9 | 2.17 | 6.00 | keep-baseline; part of `water-fix-3` |
| `valence-pi` | T5, T11 | 0.00 | 0.50 | keep-baseline; superseded by the O–O blend |
| `overcoord-linear` | T5, T9 | 0.33 | 1.17 | keep-baseline; part of `water-fix-3` |
| `taper-overcoord` | T5, T7, T9 | 1.83 | 6.00 | keep-baseline |
| `taper-valence-pi` | T5, T7, T9, T11 | 3.50 | 10.33 | keep-baseline |
| `taper-oc-linear` | T3, T5 | 3.50 | 11.67 | keep-baseline; base of `water-fix-2` |
| `water-fix` | T3, T11 | 3.50 | 12.17 | keep-baseline; superseded by `water-fix-2`/`-3` |

Checks after the fold: `node scripts/validate.js` gates 15/15, targets
11/16 (table above); P3/P4 15/15; `scripts/diag/parity-presets.js baseline
water-fix-3 baseline-pre-wf3 legacy-40a8639` 15/15 each; Sim_Worker parity
(`scripts/parity/knallgas.js <scene> 3010 --molecules`, default preset):
`knallgas` H₂O 5 = CLI 5, `knallgas_3d` H₂O 15 = CLI 15, hashes equal, so
the browser forms water by default. `cargo test --release --features cli`:
all pass except `rigid_motion` (both properties fail on `peroxide_decomp`
seed 526 with the same PE differences, −0.1525 and −0.0415 kJ/mol, under
`baseline-pre-wf3` as under the new `baseline`; pre-existing, not caused by
the fold). `node scripts/test.js node` 287/287.

Open after the fold: `knallgas_3d` reaches about half of the 32 H₂O T24
needs; the liquid-water g_OO first peak moved out to 317.5 pm (G36).

---

## BOND_TABLE corrections

Task 19.3 (Req 21.4, 21.5). The `BOND_AUDIT` target listed 15 correction
candidates (like-kind references only). Each pair got one preset `bt-<pair>`
in `physics/config.rs` whose `pair_overrides` carry every corrected field of
that pair: De and r0 take the reference D_e / r_e; α = ω_e/√(2De/μ) at the
preset's De, so ω hits ω_e (H–H keeps α: ω is within 0.1% after the De fix).
Each pair was judged by `npm run fidelity -- --item bond_table --baseline
baseline --candidate bt-<pair>`, with the pair's r0/De/ω table errors as
Realism_Metrics next to `h2o.r_oh`. No Threshold_Update was approved.

| Pair | Preset | Change | Verdict | Fidelity_Score | Blocking tests | Report |
|---|---|---|---|---|---|---|
| H–H | `bt-h-h` | De 432 → 458.39 | **keep-baseline** | 0.0273 → 0.0058 | T5 (oh 3 → 0), T10 (mean 100.9°) | [report](docs/fidelity/bond_table-bt-h-h-20261122.md) |
| O–P | `bt-o-p` | α 1.95 → 2.9152 | **accept** | 0.1753 → 0.0098 | none | [report](docs/fidelity/bond_table-bt-o-p-20261122.md) |
| O–S | `bt-o-s` | De 265 → 524.6, α 2.1 → 2.1833 | **accept** | 0.2126 → 0.0098 | none | [report](docs/fidelity/bond_table-bt-o-s-20261122.md) |
| F–F | `bt-f-f` | α 2.793 → 3.0224 | **accept** | 0.0331 → 0.0141 | none | [report](docs/fidelity/bond_table-bt-f-f-20261122.md) |
| Cl–Na | `bt-cl-na` | r0 200 → 236.08, α 1.1 → 0.8969 | **accept** | 0.1019 → 0.0070 | none | [report](docs/fidelity/bond_table-bt-cl-na-20261122.md) |
| Cl–K | `bt-cl-k` | α 0.98 → 0.7756 | **accept** | 0.0770 → 0.0112 | none | [report](docs/fidelity/bond_table-bt-cl-k-20261122.md) |
| Cl–Mg | `bt-cl-mg` | α 1.05 → 1.2925 | **accept** | 0.0669 → 0.0200 | none | [report](docs/fidelity/bond_table-bt-cl-mg-20261122.md) |
| Cl–Ca | `bt-cl-ca` | De 335 → 402.18, α 0.99 → 1.0587 | **accept** | 0.0897 → 0.0113 | none | [report](docs/fidelity/bond_table-bt-cl-ca-20261122.md) |
| Br–Br | `bt-br-br` | α 1.82 → 1.9715 | **accept** | 0.0254 → 0.0062 | none | [report](docs/fidelity/bond_table-bt-br-br-20261122.md) |
| I–I | `bt-i-i` | α 1.65 → 1.852 | **accept** | 0.0340 → 0.0067 | none | [report](docs/fidelity/bond_table-bt-i-i-20261122.md) |
| Fe–O | `bt-fe-o` | α 1.8 → 2.094 | **accept** | 0.0558 → 0.0207 | none | [report](docs/fidelity/bond_table-bt-fe-o-20261122.md) |
| Mg–O | `bt-mg-o` | De 358 → 260.39, α 1.75 → 2.0128 | **accept** | 0.1036 → 0.0050 | none | [report](docs/fidelity/bond_table-bt-mg-o-20261122.md) |

- Applied: the 11 accepted entries are in `BOND_TABLE` (`src/data/elements.js`)
  and `wasm-kernel/src/pair_table.inc`. `legacy-40a8639` restores the old
  cells through its own `pair_overrides` (`LEGACY_PAIRS`), so the golden
  output is unchanged. The accepted `bt-*` presets now equal `baseline`.
- Cl–Ca: `pair_table.inc` has no Cl–Ca row (the kernel uses the default
  310/135/1.8 row, as it does for H–Br and C–Br), so only `BOND_TABLE`
  changed; `bt-cl-ca` still writes the corrected De/α into that default row.
- Each accept was judged alone against `baseline`. Of the accepted pairs only
  F–F appears in a Baseline_Test scene (T9 `h2_f2`: HF=2 FF=0 under both
  variants); the others are checked by the table metrics alone, and
  `h2o.r_oh` stayed at 2.0% in every report.
- Review notes: the O–S reference is the SO diatomic (S=O character, marked
  `representative`), so the new De fits S=O better than S–O single bonds;
  the Mg–O D_e is an ab initio value (±16 kJ/mol). Both were accepted under
  the Req 19 rule as written.
- Remaining audit candidate: H–H De (5.8%).

---

## Reference: docs/physics-gaps.md

Full gap analysis with G1–G14, impact ratings, and fix descriptions.
Priority order: G2 > G3 = G4 = G7 = G11 > G6 > G8 > rest.
Closed: G2 (Bond_Reporter, tasks 10.1/10.5), G6 (task 15), G9 and G10
(tasks 21.11/21.13).
Closed in task 13.10: G3, G4 (folded into `baseline`), G11. G7 and G8 stay
presets (`overcoord-inner`, `backstop-r0half`); each regressed a Baseline_Test.
G1 (LJ mixing rule) is documented but NOT a priority — the current epsilon/sigma
values are empirically correct for our hybrid Morse+LJ force field. The task 19
Fidelity_Report kept `baseline` (see
[docs/fidelity/uff-geometric-20261122.md](docs/fidelity/uff-geometric-20261122.md));
revisit G1 only after G15 (LJ sign) is fixed.
Opened in realism-expansion Phase A (all OPEN, none closed): G38 (LEPS gate
off at every TS, PE steps), G39 (H···O in the overcoordination sum), G40
(`water_liquid` pressure), G41 (O₄/O₆/N₄ clusters from σ-only valence), G42
(ring O₃), G43 (no N≡N), G44 (H₂O₂ chain stops at OH), G45 (H–N–H 109.5°),
G46 (ions bond through neutral Morse rows), G47 (CH₄ does not ignite); G36
diagnosed (`overcoord_linear`). Approved deferrals (2026-11-24) and
follow-up tasks 5.30–5.32: "Phase A checkpoint: approved deferrals" above.
