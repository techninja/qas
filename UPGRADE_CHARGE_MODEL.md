# QAS Physics Roadmap — Charge Model Decision

## Charge_Model change: plain QEq → split-charge equilibration (SQE)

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
