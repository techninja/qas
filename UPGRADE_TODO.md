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
>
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

## Roadmap archives

Long historical records are split for the docs length rule:

- [Completed work](UPGRADE_COMPLETED.md)
- [Validation history and approved deferrals](UPGRADE_VALIDATION.md)
- [Charge-model decision](UPGRADE_CHARGE_MODEL.md)
- [Scenes, experiment targets, and renderer notes](UPGRADE_SCENES.md)
- [Preset decisions and bond-table corrections](UPGRADE_DECISIONS.md)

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
