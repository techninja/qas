# Charge_Model: bond-capacitor electronegativity equilibration (EEQBC)

Part of [physics-electrostatics.md](physics-electrostatics.md) (moved here
by task 5.28 for the 500-line docs rule; task 5.28 added only this paragraph
and the cutoff-error status under "Cutoff"). Status: selectable, not
the accepted Charge_Model (task 5.27 kept SQE: no Realism_Gain, T48 2.96×,
charges about 40 % of SQE's); the full-element reference for Phase C.

Task 5.34.1, `wasm-kernel/src/physics/eeqbc.rs`, presets `eeqbc-dsf` and
`eeqbc-ewald`. Model of Froitzheim, Müller, Hansen & Grimme, J. Chem. Phys.
162, 214109 (2025), DOI 10.1063/5.0268978, ported from grimme-lab/multicharge
(commit 4bb6c96) with tables from grimme-lab/mctc-lib (commit 71a21af), both
Apache-2.0 (`THIRD_PARTY_NOTICES.md`). The equations are in the module docs
of `eeqbc.rs`.

## Sources and checks

The paper could not be retrieved (the publisher and ChemRxiv pages return
HTTP 403), so the equations were read from the reference implementation and
not compared with the paper's text. The reading was checked against the
reference's own unit-test charges: an independent dense, untruncated solve
with the full Z = 1–103 tables (`.check/t534/verify-reference.mjs`, not part
of the build) reproduces the multicharge `eeqbc-charges-mb01` (MB16-43/01,
geometry from grimme-lab/mstore) and `eeqbc-charges-actinides` references to
max |Δq| = 5.6·10⁻¹⁶ and 7.2·10⁻¹⁶ e. The Rust cutoff CG solve equals a dense
solve of the same equations within 10⁻¹⁵ e for H₂O, gas-phase NaCl and NaCl
with two waters (`eeqbc::tests::cutoff_solve_matches_dense_solve`).

Differences from the design text, from the reference code:

- No CN cap: the eeqbc2025 parameter set passes no `cn_max`, so the CN is
  not capped at 8.
- The CN counting function is ½erfc(kcn(r − rc)/rc^0.75) with rc in bohr
  (`norm_exp` 0.75 applies to the distance normalization as well as to the
  width normalization avg_cn^0.75).
- The force's response term has the sign dE/dr = ∂E_elec/∂r|_q + zᵀ∂(Cx −
  Aq)/∂r with `[A 1; 1ᵀ 0][z; μ] = [∂E_elec/∂q; 0]` (the design writes
  F = −∂E/∂r + zᵀ∂(Cx − Aq)/∂r). Finite differences confirm the sign.

Parameters: `reference/realism.v1.json` entries `eeqbc.*` (304 entries: 9
element parameters × 16 elements in the source's atomic units, 16 Pauling
electronegativities, 136 pairwise vdW radii, 6 model constants, 2 CODATA 2018
conversions), written by `node scripts/diag/eeqbc-dataset.js <refdir>
--emit-entries` from the downloaded Fortran sources; `--check` compares them
again. `eeqbc::tests::tables_equal_reference_dataset` checks the kernel
tables against the entries bit for bit.

## Open point E1: physical energy

Resolved: the physical energy is the Electrostatics_Solver energy E_elec of
the EEQBC charges (DSF or Ewald, Gaussian shielding with the EEQBC effective
widths γᵢⱼ = √(Rᵢ² + Rⱼ²), CN-dependent), not E_bc. Reasons, from the
reference code (the paper was not available):

- The reference's `energy` is E_bc = qᵀ(½Aq − Cx) and its gradient the
  envelope gradient (`solve` in `model/type.F90`). A is dimensionless (hᵢ in
  Eh/e² times Cᵢᵢ in e²/Eh, plus the unit regularizer on the diagonal) and Cx
  is a charge, so E_bc has the dimension e², not energy. It is the functional
  whose stationary point gives the charges.
- Its Coulomb part is weighted by the short-ranged bond capacitance, so it
  has no long-range electrostatics.

Consequences: no model-energy term is added to the PE; the force includes the
charge response through one adjoint CG solve per charge solve. Between solves
(`interval` 6) the charges are fixed and the force is the exact gradient of
E_elec at fixed q (pair term plus the CN-dependent width term).

## Noble gases

EEQBC has fitted parameters for every element including He–Rn and needs no
BO_Graph, so a noble-gas atom is an ordinary atom under `eeqbc-*` and gets the
model's charge (an Ar atom 330 pm from a water: q_Ar = +0.083 e). Exempting
it as SQE must would change the fitted model.

## Cutoff

The bond capacitance uses min(`r_cap_pm` = R_CUT, r_tail) with r_tail the
distance where ½erfc(kbc(r − rvdw)/rvdw) = 10⁻⁶ for the largest rvdw pair of
the scene's elements, and a 50 pm C² taper. r_tail is below R_CUT only for
H–H (762 pm), H–O (761 pm) and H–F (721 pm), so every scene with another
element pair runs at 800 pm, where the normalized capacitance has not
decayed: O–O 8·10⁻⁶, Na–O 5·10⁻⁵, Na–Cl 4·10⁻⁴, Cl–Cl 5·10⁻⁴, Na–Na
5·10⁻³, Ca–O 1·10⁻³, Ca–Ca 1·10⁻² (full 16 × 16 table in the `eeqbc.rs`
module docs). CN and local charge are cut at R_CUT with the same taper (the
reference uses 25 bohr = 1323 pm). Task 5.34.2 measures the resulting charge
error against a dense solve.

Cutoff error, status at task 5.28: not measured. Task 5.34.2 (optional,
`tests/eeqbc_reference.rs`) is still open. What exists bounds the solver,
not the truncation: `cutoff_solve_matches_dense_solve` compares the cutoff
CG solve with a dense solve of the same truncated equations (10⁻¹⁵ e), and
the reference charges were reproduced only by the untruncated
`.check/t534/verify-reference.mjs`. The tail values above (up to 10⁻² for
Ca–Ca) are the only estimate of the truncation error until 5.34.2 runs.

## Isolated molecules (bare kernel, `tests/diag_eeqbc.rs::isolated_molecules`)

| Molecule | Geometry | EEQBC q (heavy / other) | SQE (`sqe-dsf`) | QEq (`qeq-dsf`) | Hirshfeld-I (dataset) |
|---|---|---|---|---|---|
| H₂O | `h2o.r_oh`, `h2o.theta_hoh` | −0.2805 / +0.1402 | −0.6838 / +0.3419 | −1.7705 / +0.8853 | q_O −0.90 ± 0.07 (`h2o.q_O.hirshfeld_i`) |
| NH₃ | `nh3.r_nh`, `nh3.theta_hnh` | −0.2534 / +0.0845 | −0.8857 / +0.2952 | −2.2544 / +0.7515 | q_N −0.95 ± 0.20 (`nh3.q_N.hirshfeld_i`) |
| CH₄ | 108.7 pm (NIST CCCBDB) | −0.1349 / +0.0337 | +0.3700 / −0.0925 | −3.3549 / +0.8387 | q_C −0.55 ± 0.12 (`ch4.q_C.hirshfeld_i`) |
| HF | 91.68 pm (Huber–Herzberg) | −0.1171 / +0.1171 | QEq fallback: −1.1962 / +1.1962 | −1.1962 / +1.1962 | no entry |
| HCl | 127.46 pm (Huber–Herzberg) | −0.0821 / +0.0821 | QEq fallback: −0.6904 / +0.6904 | −0.6904 / +0.6904 | no entry |
| NaCl | 236.08 pm (`bond.Cl-Na.r`) | +0.4540 / −0.4540 | QEq fallback: +1.1343 / −1.1343 | +1.1343 / −1.1343 | no entry |

Finding: the EEQBC water charge q_O = −0.281 e is outside the Req 21.12
band (−1.015 … −0.626 e, from `h2o.q_O.band_dipole` and
`h2o.q_O.hirshfeld_i` with Reference_Tolerance), and every EEQBC charge is
well below the Hirshfeld-I values. The reference charges EEQBC was fitted to
could not be checked without the paper; the multicharge unit-test charges
are reproduced exactly, so this is the model's behaviour, not a port error.
Task 5.34.3 gates Req 21.12.

## Solver statistics (200 frames, `tests/diag_eeqbc.rs::solver_stats`)

Charge solve and adjoint solve (projected CG, unpreconditioned, warm-started),
`max_iter` 200, tolerance 10⁻⁹. QEq rows are the 5.16 numbers from the table
above.

| Scene | Preset | Model | fail % | iter mean / max | adjoint mean / max (fails) | max abs q (e) | max abs q_O (e) |
|---|---|---|---|---|---|---|---|
| water_liquid | eeqbc-dsf | eeqbc | 0 | 11.1 / 13 | 10.7 / 13 (0) | 0.269 | 0.269 |
| water_liquid | eeqbc-ewald | eeqbc | 0 | 11.1 / 13 | 10.7 / 13 (0) | 0.269 | 0.269 |
| water_liquid | sqe-dsf | sqe | 0 | 8.9 / 11 | – | 0.818 | 0.818 |
| water_liquid | qeq-dsf | qeq | 89.5 | 57.5 / 60 | – | 12.2 | – |
| neutralization_3d | eeqbc-dsf | eeqbc | 0 | 11.9 / 13 | 11.4 / 13 (0) | 0.404 | 0.404 |
| neutralization_3d | eeqbc-ewald | eeqbc | 0 | 11.8 / 13 | 11.5 / 12 (0) | 0.410 | 0.410 |
| neutralization_3d | sqe-dsf | sqe | 0 | 9.0 / 11 | – | 1.335 | 1.335 |
| neutralization_3d | qeq-dsf | qeq | 89.0 | 57.4 / 60 | – | 9.3 | – |
| nacl_dissolve_3d | eeqbc-dsf | eeqbc | 0 | 12.8 / 15 | 12.5 / 14 (0) | 0.433 | 0.270 |
| nacl_dissolve_3d | eeqbc-ewald | eeqbc | 0 | 12.8 / 15 | 12.5 / 14 (0) | 0.431 | 0.270 |
| nacl_dissolve_3d | sqe-dsf | qeq-fallback | 97.0 | 10.6 / 84 | – | 68.1 | 10.1 |
| nacl_dissolve_3d | qeq-dsf | qeq | 97.0 | 24.9 / 60 | – | 39.5 | – |
| caf2_control | eeqbc-dsf | eeqbc | 0 | 12.8 / 18 | 12.3 / 17 (0) | 0.682 | 0.483 |
| caf2_control | eeqbc-ewald | eeqbc | 0 | 12.9 / 18 | 12.5 / 17 (0) | 0.687 | 0.486 |
| caf2_control | sqe-dsf | qeq-fallback | 97.5 | 9.5 / 98 | – | 44.3 | 10.2 |
| caf2_control | qeq-dsf | qeq | 95.5 | 59.7 / 60 | – | 15.8 | – |
| caf2_precipitate | eeqbc-dsf | eeqbc | 0 | 15.9 / 18 | 15.4 / 17 (0) | 1.192 | 0.540 |
| caf2_precipitate | eeqbc-ewald | eeqbc | 0 | 15.7 / 17 | 15.4 / 17 (0) | 1.197 | 0.556 |
| caf2_precipitate | sqe-dsf | qeq-fallback | 88.5 | 97.0 / 100 | – | 25.4 | 25.4 |
| caf2_precipitate | qeq-dsf | qeq | 97.0 | 59.9 / 60 | – | 8.5 | – |

EEQBC converges in every solve on the five scenes under both presets, with at
most 18 charge and 17 adjoint iterations, and keeps |q| ≤ 1.2 e (the CaF₂
scenes; Ca carries the largest charge).

## Cost

**Bench** (task 5.34.5, T48: `node scripts/validate.js T48`,
`water_liquid 100 --bench` per preset, 5 interleaved rounds, medians, written
to `.check/t534/bench.json` on 2026-11-26 and read by the `--phase B`
Fidelity_Report of task 5.27):

| Preset | ms per frame | × baseline (rounds) | Charge_Model | Electrostatics_Solver | CG iters/solve | adjoint iters/solve |
|---|---|---|---|---|---|---|
| baseline | 22.30 | 1 | 0 % | 0 % | – | – |
| sqe-dsf | 39.12 | 1.737 (1.704–1.765) | 4.0 % | 37.4 % | 8.89 | – |
| eeqbc-dsf | 66.65 | 2.987 (2.920–2.995) | 66.0 % | 0 % | 10.26 | 9.91 |

`eeqbc-dsf` spends 66 % of the frame (about 44 ms) in the Charge_Model.
Its Electrostatics_Solver fraction reads 0 % because `eeqbc::update` computes
the Electrostatics_Solver kernel (`Kernel::unit`) in its pass 2, inside the
Charge_Model timer, and the force loop reuses the cached `eeqbc.kv`/`kf`; the
66 % includes it. Both models solve once per frame (100 solves in 100
frames); EEQBC adds one adjoint solve per frame. The CG iterations (about 20
H products per frame) are a small share; most of the time goes to the
per-pair passes, which run on all 7 force calls per frame.

Cheapest next optimizations, read from `eeqbc::update` and not implemented or
measured:

- Skip the capacitance and model terms on calls without a solve. On those
  calls (6 of 7 per frame) `have_z` is false, so nothing reads Cᵢⱼ, dC/dr,
  Jᵢⱼ and its derivatives, x, h, the right-hand side b or the matrix diagonal.
  Only CN (for the widths γᵢⱼ), the Electrostatics_Solver kernel and the
  width force term are needed. Skipping the rest removes one erfc + exp
  (capacitance, pass 1) and one erf + exp (model kernel, pass 2) per pair on
  those calls, and changes no force bit.
- Cache the geometry-only CN and capacitance terms per call instead of
  recomputing their transcendental functions: a per-element-pair table or
  spline in r for ½erfc(·) and its derivative. This changes the force bits
  (and the start hashes), so it needs a tolerance check against the direct
  evaluation.
- Share the transcendental functions inside pass 2, the way SQE shares one
  `Kernel::unit` evaluation between its solver matrix and the force loop.
  Pass 2 already caches `Kernel::unit` for the force loop, but per pair it
  evaluates erf and exp for the model kernel Jᵢⱼ, erfc and exp for the
  Gaussian shielding inside `Kernel::unit`, and one more exp for the width
  derivative `kg`, all at the same r/γᵢⱼ (plus the DSF erfc and exp at αr).
  One erfc and one exp at r/γᵢⱼ would serve all three, saving one erf and
  two exp per pair per call. The arguments are computed in different units
  (rb/γ in bohr, r/(γ·BOHR_PM) in pm) and differ in the last bits, so this
  changes trajectories slightly.

Earlier rough timing (`qas_sim water_liquid 300 --config <preset> --bench`, one run each): baseline
25.8 ms per frame, `sqe-dsf` 43.8 ms (1.70×), `eeqbc-dsf` 73.6 ms (2.85×). The
in-process 200-frame loop of `solver_stats` gives 70.1 ms (`eeqbc-dsf`) and
79.6 ms (`eeqbc-ewald`) on `water_liquid`. Each force call makes four
pair-list passes besides the force loop (CN and capacitance; model and
Electrostatics_Solver kernels; chain-rule accumulation; chain-rule forces);
once per frame it adds the adjoint right-hand side (one more pass, plus the
k-space potential under Ewald) and about 11 charge and 11 adjoint CG
iterations. No optimization has been done.
