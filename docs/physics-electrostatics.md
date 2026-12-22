# Electrostatics and Charge_Models

Reference for the Coulomb term of the kernel (realism-expansion design D6–D10,
Components 8 and 9; Req 21, 22). Linked from
[physics-engine.md](physics-engine.md) ("Electrostatics"). The EEQBC
Charge_Model (task 5.34) is in
[physics-electrostatics-eeqbc.md](physics-electrostatics-eeqbc.md) and the
Phase B fold decisions (task 5.27: Charge_Model choice, DSF α sweep, what was
folded) with the task 5.28 re-run of the deferred Phase A tests are in
[physics-electrostatics-fold.md](physics-electrostatics-fold.md); both were
split out for the 500-line docs rule, content unchanged.

Summary of what runs where:

| Preset family | Electrostatics_Solver | Charges | Exclusion for Coulomb |
|---|---|---|---|
| `baseline` (since task 5.27), `coul-dsf` | DSF, α 0.0025 pm⁻¹, R_c 800 pm | fixed scene charges | strict 1-2/1-3 |
| `coul-ewald` | Ewald, α 0.0043 pm⁻¹, kmax ≤ 32 | fixed scene charges | strict 1-2/1-3 (erf correction) |
| `baseline-pre-b`, `legacy-40a8639`, trial presets built on `baseline-pre-b` | softened 1/r³ (`Elec::Legacy`) | fixed scene charges | old capped 1-3 pass (G17) |
| `sqe-dsf`, `sqe-dsf-sub1` | DSF, α 0.0025 pm⁻¹ | SQE (QEq fallback per scene) | none: every pair-list pair, Gaussian-shielded |
| `polar-1` | DSF, α 0.0005 pm⁻¹ (swept) | SQE (QEq fallback per scene) | none, as `sqe-dsf` |
| `sqe-ewald` | Ewald, α 0.0043 pm⁻¹ | SQE | none, as `sqe-dsf` |
| `eeqbc-dsf`, `eeqbc-ewald` | DSF or Ewald, as `sqe-*` | EEQBC | none, as `sqe-dsf` |
| `qeq-dsf`, `qeq-ewald`, `qeq-dsf-sub1` (reference only) | DSF or Ewald, as `sqe-*` | plain QEq | none, as `sqe-dsf` |

The accepted Charge_Model is SQE (task 5.27,
[fold decisions](physics-electrostatics-fold.md)); `polar-1` is the Phase B combined candidate built on it. Neither is
folded: `baseline` runs DSF on fixed charges.

## Electrostatics_Solver (`elec.rs`, `elec_ewald.rs`)

Pair energy K·qᵢqⱼ·v(r) with K = 138 935.458 kJ·pm/(mol·e²) (k_e =
1439.9645 eV·pm), evaluated in the shared pair loop on the 800 pm pair list.
All transcendentals go through `libm`, so CLI and Wasm results agree bit for
bit. The pair force is clamped at F_MAX like every other pair term.

- **Legacy (G16, `baseline-pre-b` and older).** Force K·qᵢqⱼ/((r² + 400)·r),
  energy K·qᵢqⱼ/(2·400)·ln((r² + 400)/r²) (`pair::coulomb_force`,
  `coulomb_energy`). It falls off as 1/r³, so ions and polar molecules feel
  almost no Coulomb attraction beyond a few hundred pm. The old
  `physics-engine.md` text (F = −K·q·q/(r² + 400)) did not match the code.
- **DSF** (damped shifted force, Fennell & Gezelter 2006), for r < R_c:
  v(r) = erfc(αr)/r − erfc(αR_c)/R_c + (erfc(αR_c)/R_c² +
  2α/√π·e^(−α²R_c²)/R_c)(r − R_c), and 0 beyond. Energy and force both go
  to 0 at R_c. Self term −K(erfc(αR_c)/(2R_c) + α/√π)·Σqᵢ² (constant for
  fixed charges). Parameters: α = 0.0025 pm⁻¹ (0.25 Å⁻¹) and R_c = 800 pm
  in `baseline`, `coul-dsf`, `sqe-dsf`, `eeqbc-dsf`, `qeq-dsf`; α = 0.0005
  pm⁻¹ in `polar-1` (DSF − Ewald energy-error sweep, "DSF α sweep" in
  [physics-electrostatics-fold.md](physics-electrostatics-fold.md)). `dsf-long` (harpoon diagnostics only)
  uses R_c = L_min/2 with an all-pairs minimum-image loop for N ≤ 128.
- **Ewald** (validation reference, design D7): real-space erfc(αr)/r on the
  pair list, reciprocal sum over the half space of k = 2π(n_x/L_x, n_y/L_y,
  n_z/L_z) with e^(−k_c²/4α²) = 10⁻⁶, self term −Kα/√π·Σqᵢ², and the
  neutralizing background −πK(Σqᵢ)²/(2Vα²). α = 0.0043 pm⁻¹
  (erfc(αR_c) ≈ 10⁻⁶ at 800 pm). Tables are preallocated for 32 k vectors
  per axis; a box that needs more is rejected at scene load (`water_vapor`:
  61 > 32, which is why `coul-ewald` cannot be `baseline`). Excluded pairs
  get −K·qᵢqⱼ·erf(αr)/r so their total interaction is 0. PME was rejected
  (D7): FFT code and grid assignment only pay off well above 1000 atoms.
- **Exclusion.** Under fixed charges, BO_Graph 1-2 pairs (BO_σ > BO_ON) and
  1-3 pairs get no Coulomb term. `baseline` uses the strict pass of G17 (1-3
  read from a separate 1-2 bitset, no cap), which also makes PE invariant
  under rigid motion (G37). Under a Charge_Model every pair-list pair counts,
  bonded ones included, with the Gaussian shielding −erfc(r/γᵢⱼ)/r added to
  v (D8), so the pair energy, the forces and the charge-model matrix are one
  function.
- **Fixed charges.** Under `baseline` the charges are the per-scene values of
  the scene catalog (`scenes.rs`, e.g. water O −0.66 e, H +0.33 e; ions ±1,
  Ca +2) and never change during a run (Req 21.8).

## Reference model: plain QEq (`qeq.rs`, task 5.16)

Kept as the reference presets `qeq-dsf`, `qeq-ewald`, `qeq-dsf-sub1` and as
the per-scene fallback under `sqe-*`; not a fold candidate.

- E(q) = Σᵢ(χᵢqᵢ + ½Jᵢqᵢ²) + Σ_{i<j} qᵢqⱼ k_e vᵢⱼ(r), vᵢⱼ the solver kernel
  with Gaussian shielding, γᵢⱼ = √(Rᵢ² + Rⱼ²).
- Parameters `QEQ_PARAMS`: Open Babel `data/qeq.txt` (χ and J of Rappé &
  Goddard 1991, Gaussian radii of QTPIE, Chen & Martínez 2007), with
  R = √2·k_e/(√π·J) (checked by `radii_follow_hardness`; Ar excepted, noble).
- **Constant hardness, hydrogen included (D6).** Rappé & Goddard give
  hydrogen a charge-dependent hardness J_H(q) = (1 + q/ζ_H)·J_H⁰. The kernel
  uses the constant J_H = 13.8904 eV for every element, which keeps the
  energy quadratic and the solve linear. This is one cause of the R2
  over-polarization below; SQE keeps a constant atomic hardness too, and its
  bond hardness supplies the restoring force plain QEq lacks.
- Constraint: Σ_{i∈F} qᵢ = Σ_{i∈F} formalᵢ per Charge_Fragment (BO_Graph
  component, D10); formal charge round(Σ q_fixed) on the heaviest atom (D9).
  Solve: projected CG, warm start, `max_iter` 60, ‖P r‖_∞ < 10⁻⁹ eV, once
  per frame (`interval` 6) or every substep (`-sub1`).
- Behaviour: an isolated water gives q_O = −1.77 e; in dynamics
  `water_liquid` reaches |q| ≈ 12 e and CG fails in 80–97 % of solves on the
  dense and ionic scenes (table under "Solver statistics" below). This
  collapse (risk R2) is why the maintainer replaced plain QEq with SQE on
  2026-11-24 (`UPGRADE_TODO.md`, "Charge_Model change").

## Charge_Model: split-charge equilibration (SQE)

Realism-expansion task 5.33.1 (design D6, Component 9; Req 21). Code:
`wasm-kernel/src/physics/sqe.rs`; shared pieces in `qeq.rs`, `elec.rs`,
`elec_ewald.rs`. Presets: `sqe-dsf` (interactive), `sqe-ewald` (validation),
`sqe-dsf-sub1` (solve before every substep, for energy-conservation checks).
The plain-QEq presets `qeq-dsf`, `qeq-ewald`, `qeq-dsf-sub1` are unchanged
reference presets.

## Model

Verstraelen, Van Speybroeck & Waroquier, J. Chem. Phys. 131, 044127 (2009)
(thesis Paper 4, PDF pp. 112–114 and 121):

- Gaussian atomic charges ρᵢ = qᵢ(Rᵢ²π)^(−3/2) exp(−r²/Rᵢ²); pair kernel
  k_e·erf(r/γᵢⱼ)/r with γᵢⱼ = √(Rᵢ² + Rⱼ²), k_e = 1439.9645 eV·pm. In dynamics
  the same shielding is applied to the DSF or Ewald real-space kernel.
- Widths: Cordero et al., Dalton Trans. 2008, 2832, H × 3, others × 1.5:
  H 93, C 114 (sp³), N 106.5, O 99, F 85.5, S 157.5, Cl 153, Br 180 pm.
- E = Σᵢ(χᵢqᵢ + ½ηᵢqᵢ²) + Σ_{i<j} qᵢqⱼ k_e vᵢⱼ + Σ_e[½κ_e p_e² + s_e Δχᵢⱼ(qᵢ − qⱼ)].
  ηᵢ includes the Gaussian self-energy, so there is no separate self term.
- Unknowns: split charges p_e on the SQE edges, qᵢ = formalᵢ + Σ p_e (slot
  order: lower slot is the source). Fragment charge is conserved by
  construction.
- Bond weight s_e = smoothstep((BO_σ − `bo_sqe_on`)/(`bo_full` − `bo_sqe_on`)),
  κ_e = κ⁰/s_e². `bo_sqe_on` = 0.20 and `bo_full` = 0.9.
- Parameters: table HSTF of the supporting information (Hirshfeld-I, SQE,
  trivial atom types, full cost function). Reference_Dataset ids `sqe.*`.
- Solve: Jacobi-preconditioned CG on (TᵀHT + K)p = −Tᵀ(χ^eff + H·formal),
  warm start from p̃ = p/s², `max_iter` 100, ‖∂E/∂p‖_∞ < 10⁻⁹ eV, fixed per
  preset. Forces by the envelope theorem plus the κ and Δχ chain-rule terms
  through BO_σ(r). Between solves p = s²p̃.
- The atomic hardness is constant per element; the bond hardness supplies
  the restoring force that plain QEq lacks.

HSTF parameters as used in the kernel (`sqe.rs` `HSTF_ATOM`, `HSTF_BOND`;
supporting information p. 24 of 27; checked against the `sqe.*`
Reference_Dataset entries). HSTS (static cost function) is not used: it has
κ⁰ = 0 rows (C–O, N–N, N–O) and very large ones (H–S 28.55, O–O 30.11).

| Element | H | C | N | O | F | S | Cl | Br |
|---|---|---|---|---|---|---|---|---|
| χ (V) | 6.46 | 7.30 | 9.23 | 9.48 | 8.90 | 8.75 | 7.18 | 7.23 |
| η (V/e) | 14.13 | 12.36 | 11.38 | 12.67 | 18.35 | 8.88 | 10.73 | 10.81 |
| R (pm) | 93 | 114 | 106.5 | 99 | 85.5 | 157.5 | 153 | 180 |

| Bond a–b | κ⁰ (V/e) | Δχ_ab (V) | Bond a–b | κ⁰ (V/e) | Δχ_ab (V) |
|---|---|---|---|---|---|
| H–C | 7.09 | +0.52 | C–Br | 4.41 | −0.06 |
| H–N | 5.49 | −0.14 | N–N | 3.66 | 0 |
| H–O | 6.55 | −0.54 | N–O | 4.40 | −0.74 |
| H–S | 4.67 | +0.37 | N–F | 8.01 | +1.21 |
| C–C | 5.79 | 0 | N–S | 4.59 | +0.72 |
| C–N | 3.73 | −0.14 | N–Cl | 5.44 | +0.60 |
| C–O | 4.48 | −0.70 | O–O | 7.46 | 0 |
| C–F | 9.32 | −1.35 | O–S | 6.53 | +0.70 |
| C–S | 3.10 | +0.61 | S–S | 3.91 | 0 |
| C–Cl | 6.08 | −0.43 | | | |

No row: H–H, H–F, H–Cl, H–Br, F–F, Cl–Cl, O–F and every pair with an element
outside the eight; a scene with such a load-time edge runs the QEq fallback
("Fallback" below).

## Open point S1: bond-sum convention and Δχ sign

The source writes the bond terms as a sum over bonded pairs and does not say
whether each bond counts once or twice, or which atom of a table pair is i.
It also tabulates no per-molecule charges. The published Hirshfeld-I charges
used for the comparison come from Heidar-Zadeh, Ayers, Verstraelen et al.,
J. Phys. Chem. A 122, 4219 (2018), Fig. 4 (HF, B3LYP and ωB97XD with 12
Dunning basis sets, values read from the figure):

| Molecule | Hirshfeld-I (Fig. 4) | factor 1, +Δχ | factor 1, −Δχ | factor 2, +Δχ | factor 2, −Δχ |
|---|---|---|---|---|---|
| H₂O q_O | −0.90 (−0.83 … −0.96) | −0.684 | −0.206 | −0.622 | +0.022 |
| NH₃ q_N | −0.95 (−0.75 … −1.13) | −0.886 | −0.588 | −0.696 | −0.295 |
| CH₄ q_C | −0.55 (−0.45 … −0.68) | +0.370 | −0.723 | +0.668 | −0.925 |

Bare Gaussian kernels; geometries H₂O 95.78 pm / 104.48°, NH₃ 101.2 pm /
106.67°, CH₄ 108.7 pm (`sqe::tests::s1_convention_table`, which also checks
the CG solver against a dense solve).

No convention reproduces all three molecules. Factor 1 is closer than
factor 2 under either sign. +Δχ (Δχ_ab applied to (q_a − q_b) in the table
order) is the only choice that puts q_O and q_N near the Hirshfeld-I values
and q_O inside the Req 21.12 band (−0.659 … −0.90 e). The kernel uses factor 1
and +Δχ (`BOND_SUM_FACTOR`, `DCHI_SIGN`), the same as the maintainer's
provisional choice of 2026-11-25.

**Finding.** Under this convention the CH₄ carbon is positive (+0.37 e),
while every Hirshfeld-I value is negative. In `methane_burn` and
`methane_burn_3d` C carries about +0.37 e. The H–C Δχ (+0.52 V) outweighs
χ_C − χ_H = 0.84 V because the Δχ term changes (q_H − q_C) by 2p per unit
split charge. Changing the C–H behaviour would need a source for the
convention. The NH₃ Hirshfeld-I value depends strongly on the basis set (the
source figure shows one basis near −0.45 e).

## SQE edge rule (`bo_sqe_on`)

Only covalent edges carry split charge. `tests/diag_sqe.rs::bo_sigma_distributions`
(500 frames):

| Set | BO_σ max (p99.9) |
|---|---|
| H···O contacts, `water_liquid`, `baseline` | 0.043 (0.028) |
| H···O contacts, `water_liquid`, `sqe-dsf` | 0.045 (0.033) |
| H···O contacts, `water_cluster`, `sqe-dsf` | 0.025 (0.023) |
| Linear dimer, H···O at R_OO 260 / 270 / 280 pm | 0.171 / 0.098 / 0.052 |
| G39 dimer scan, closest recorded point (R_OO 262.5 pm) | 0.150 |
| Covalent O–H, `water_liquid`, `sqe-dsf` | min 0.962 |
| Forming O–H at the `oh_h2` Path_Profile transition state (r 152.2 pm) | 0.301 |

0.20 lies above every H···O contact and below the transition-state O–H, so
the two distributions do not overlap. The smooth per-H weight alternative of
Component 9 is not needed. A water dimer compressed to R_OO below about
255 pm would give the H···O contact BO_σ > 0.20.

## Fallback

A scene with an element outside H, C, N, O, F, S, Cl, Br (noble gases
excepted, below), or with a load-time BO_Graph edge pair without an HSTF row,
runs the reference QEq model under the `sqe-*` preset. The CLI prints
`[charge_model] preset=… model=qeq-fallback elements=… pairs=…` and the
Matrix_Row JSONL carries `charge_model_used`. Under `sqe-*`, 13 of the 29
catalog scenes fall back and 16 run SQE. The fallback scenes are the Na and
Ca scenes (`nacl_water`, `neutralization`, `sodium_water`, `nacl_dissolve_3d`,
`caf2_precipitate`, `caf2_control`) and every scene with an H–H, H–F, H–Cl,
F–F or Cl–Cl load-time edge (`hf_water`, `h2_f2`, `knallgas`, `knallgas_3d`,
`knallgas_3d_ign`, `h2_cl2`, `n2_h2`).

**Noble gases** (maintainer decision, follow-up to task 5.33.1). HSTF has no
Ar row, but a noble gas never forms a BO_Graph edge (pair-table noble flag),
so it needs no χ, η or κ⁰: it is a one-atom fragment with no split charge,
its charge stays at its formal charge 0, and it has no unknown in the solve.
It keeps its place in the coordinate frame and, with q = 0, adds no Coulomb
term. A noble atom with a non-zero formal charge (a noble ion) would carry
an unpriced charge, so such a scene falls back and lists the element. The
header then reads `model=sqe elements=- pairs=- noble=Ar`. Before this,
every Ar scene fell back (18 of 29): `argon_water` ran plain QEq under
`sqe-dsf`, reached |q_O| ≈ 147 e and failed one solve (0.5 %), which failed
Gate_Test T6 on the overflow counter. The scenes now on SQE are `argon_water`,
`argon_cluster`, `argon_liquid`, `argon_phase` and `isotope_ch4` (200 frames,
no failed solve under any `sqe-*` preset; `argon_water` 7.9 / 9 iterations
mean / max under `sqe-dsf`; the pure-Ar scenes have no edges and 0
iterations). `hf_water`, `nacl_water` and `sodium_water` still fall back on
their other elements and pairs.

## Solver statistics (200 frames, `tests/diag_sqe.rs::solver_stats`)

| Scene | Preset | Model | fail % | iter mean / max | max abs q (e) |
|---|---|---|---|---|---|
| water_liquid | qeq-dsf | qeq | 89.5 | 57.5 / 60 | 12.2 |
| water_liquid | qeq-ewald | qeq | 94.5 | 59.0 / 60 | 13.0 |
| water_liquid | sqe-dsf | sqe | 0 | 8.9 / 11 | 0.82 |
| water_liquid | sqe-ewald | sqe | 0 | 9.0 / 11 | 0.83 |
| water_cluster | qeq-dsf | qeq | 0 | 23.1 / 31 | 55.2 |
| water_cluster | sqe-dsf | sqe | 0 | 7.9 / 9 | 0.88 |
| water_cluster | sqe-ewald | sqe | 0 | 7.2 / 9 | 0.80 |
| neutralization_3d | qeq-dsf | qeq | 89.0 | 57.4 / 60 | 9.3 |
| neutralization_3d | sqe-dsf | sqe | 0 | 9.0 / 11 | 1.34 |
| neutralization_3d | sqe-ewald | sqe | 0 | 9.8 / 11 | 1.38 |
| nacl_dissolve_3d | qeq-dsf | qeq | 97.0 | 24.9 / 60 | 39.5 |
| nacl_dissolve_3d | sqe-dsf | qeq-fallback | 97.0 | 10.6 / 84 | 68.1 |
| nacl_dissolve_3d | sqe-ewald | qeq-fallback | 93.5 | 97.8 / 100 | 15.4 |
| caf2_precipitate | qeq-dsf | qeq | 97.0 | 59.9 / 60 | 8.5 |
| caf2_precipitate | sqe-dsf | qeq-fallback | 88.5 | 97.0 / 100 | 25.4 |
| caf2_control | qeq-dsf | qeq | 95.5 | 59.7 / 60 | 15.8 |
| caf2_control | sqe-dsf | qeq-fallback | 97.5 | 9.5 / 98 | 44.3 |

Every scene that runs SQE converges in all solves, with at most 18
iterations (`methane_burn_3d` under `sqe-ewald`). The fallback scenes keep the
R2 failure; EEQBC (task 5.34) is meant to cover them.

## Cost

**Profile** (`water_liquid`, 7 force calls per frame, about 40 300 pair-list
pairs; temporary timers, 200 frames). Before the optimization `sqe-dsf` took
60.6 ms per frame: 8.3 ms pair list and 1-2/1-3 passes (as `baseline`),
19.4 ms in `sqe::update` and 25.9 ms in the force loop (9.1 ms under
`baseline`). Inside `sqe::update` the solve was 1.5 ms (one solve per frame,
9 CG iterations = 9 H products plus 2 gradients), edge setup 0.1 ms, and the
per-pair kernel values 16.9 ms. The kernel (erfc and exp for DSF, erfc and
exp for the Gaussian shielding) was evaluated twice per pair and call, once
for the solver matrix and once in the force loop's Coulomb term. The six
calls without a solve also did one H product for φ (0.8 ms; 4.6 ms with the
Ewald k-space tables under `sqe-ewald`), which only the bond-weight forces of
edges with ds/dr ≠ 0 read. In `water_liquid` every O–H has BO_σ > `bo_full`,
so ds/dr = 0.

**Changes** (no change to the physics or to any trajectory: the iteration
path and every force bit are the same as before; the only start-hash cells
that changed are the noble-gas scenes under `sqe-*`, from the coverage change
above):

- `sqe::update` evaluates the charge-independent kernel value
  (`Kernel::unit`) once per pair and call and caches it in `sqe.kv`/`sqe.kf`.
  The force loop's Coulomb term applies it with `Kernel::scale`, which gives
  the same bits as `Kernel::pair`. γᵢⱼ comes from a 16 × 16 table of the same
  `gamma` values.
- A call without a solve computes φ, and under Ewald the k-space tables, only
  when an edge has ds/dr ≠ 0.

The remaining cost is the one kernel evaluation per pair and call (16.4 ms
per frame), which the force loop needs anyway. The solve is 1.5 ms under
`sqe-dsf`, 8.0 ms under `sqe-ewald` (k-space potential per H product) and
9.1 ms under `sqe-dsf-sub1` (6 solves, 48 H products). Iterations per solve
are unchanged (9.0 `sqe-dsf`, 9.0 `sqe-ewald`, 8.0 `sqe-dsf-sub1`), because
the iteration path is unchanged. Warm-start extrapolation, a different
preconditioner or tolerance were not needed for the T48 budget and were not
applied, since each would change trajectories.

**Timing**, `qas_sim water_liquid 300 --config <preset> --bench`, median of
3 interleaved runs (mean ms per frame):

| Preset | before | × baseline | after | × baseline |
|---|---|---|---|---|
| baseline | 24.3 | 1.00 | 24.0 | 1.00 |
| qeq-dsf | 54.0 | 2.22 | 53.9 | 2.25 |
| sqe-dsf | 62.5 | 2.57 | 42.4 | 1.77 |
| sqe-ewald | 79.4 | 3.27 | 59.4 | 2.48 |
| sqe-dsf-sub1 | 67.2 | 2.76 | 49.4 | 2.06 |

`sqe-dsf` is below the 2.0× T48 budget. `qeq-dsf` is a reference preset and
was not changed. The `baseline` row is the pre-fold `baseline` (now
`baseline-pre-b`, softened Coulomb); the T48 numbers of task 5.27 are in
[physics-electrostatics-fold.md](physics-electrostatics-fold.md).

The EEQBC Charge_Model (task 5.34: cutoff CG port, open point E1, cutoff
error, solver statistics, measured cost) is in
[physics-electrostatics-eeqbc.md](physics-electrostatics-eeqbc.md).

## Charge_Model cost and long-term plan

Measured per-frame cost on `water_liquid` (T48, `.check/t534/bench.json`,
against the pre-fold `baseline`): `sqe-dsf` 1.74×, `polar-1` 1.57×,
`eeqbc-dsf` 2.96×; under Ewald `sqe-ewald` 2.40× and `eeqbc-ewald` 3.33×
(budget 2.0×). The folded `baseline` itself costs 1.40× the pre-fold one
(`coul-dsf` report). Where the time goes:

- SQE and plain QEq cost about one pair-list pass per CG iteration. SQE needs
  9 iterations per solve on `water_liquid` against QEq's 57–60 (often
  failing), because the bond hardness regularizes the matrix. After the
  kernel-value cache of task 5.33 the remaining SQE cost is the one shielded
  kernel evaluation per pair and force call, which the force loop needs anyway.
- EEQBC builds CN, local charge and the bond capacitance on every force call
  and adds one adjoint solve per charge solve; 66 % of its frame is the
  Charge_Model. Three unmeasured optimizations are listed in its document.
- Under Ewald each CG iteration also needs the k-space potential, so the
  solve cost grows with the number of k vectors. Under DSF the product stays
  one linear pass over the pair list. For EEQBC the solver choice changes
  only the energy and force, not the charges.
- Matrix-free CG is pair-list passes plus reductions, which fits the GPU plan
  (design Future Work); dense factorizations (the EEQBC reference code) do
  not, and at 4096 atoms they would need about 0.5 GB.
- Coverage and coupling: SQE (HSTF) covers 8 elements and the listed pairs
  and depends on the BO_Graph (edge set, s_e, fallback); EEQBC covers
  Z = 1–103 and depends only on distances.

Plan: SQE with DSF is the interactive Charge_Model (accepted at task 5.27,
in `polar-1`, not folded). EEQBC stays selectable as the full-element
reference for Phase C (ions, electron transfer, 24 elements). Plain QEq
stays as the reference and fallback. The main future speed gain is dynamic
charges (task 11.10), which replace most CG solves with a propagation step.

## Dynamic charges (task 11.10, optional, planned)

Not implemented. Preset `sqe-xl` (`ChargeModel` variant with the charge
mass M_p, friction, s_min, the re-sync bound and the solver settings fixed
in the preset; preset-first, never `BASELINE`). Design Component 9:

- The split charges p_e become dynamic variables propagated with the atoms
  in the velocity-Verlet substep: L = Σ½mᵢvᵢ² + Σ_e ½M_p ṗ_e² − E(r, p),
  with weak friction or a low-temperature thermostat on the charges
  (fluctuating charges, Rick, Stuart & Berne 1994; inertial split charges,
  Nistor & Müser 2009). The alternative is a time-reversible extended
  Lagrangian with auxiliary split charges tethered to the last solve
  (Niklasson 2008; for QEq, Nomura et al. 2015). Task 11.10 chooses between
  them by energy drift and T48 timing and records why.
- Aim: about one CG solve per frame or fewer, with energy drift comparable
  to `sqe-dsf-sub1`; a re-synchronising solve when ‖∂E/∂p‖_∞ exceeds a preset
  bound.
- Edges near `bo_sqe_on` have κ_e → ∞ and an unbounded charge frequency, so
  edges with s_e < s_min are slaved to their instantaneous equilibrium. New
  edges start at p = 0, ṗ = 0. The charge kinetic energy is reported with
  E_tot, and the drift test uses E_tot + KE_charge.
- Preallocated `scratch.sqe_v` (ṗ per edge), zero allocations.
- The dissipative split-charge formalism (D-SQE, J. Chem. Phys. 161, 184112,
  2024) is background only; its code is GPL-3.0 and is not copied.

## References

- Fennell, C. J. & Gezelter, J. D., J. Chem. Phys. 124, 234104 (2006): damped
  shifted force.
- Ewald, P. P., Ann. Phys. 369, 253 (1921): lattice sums.
- Rappé, A. K. & Goddard, W. A., J. Phys. Chem. 95, 3358 (1991): QEq.
- Chen, J. & Martínez, T. J., Chem. Phys. Lett. 438, 315 (2007): QTPIE
  Gaussian radii (via Open Babel `data/qeq.txt`).
- Nistor, R. A., Polihronov, J. G., Müser, M. H. & Mosey, N. J., J. Chem.
  Phys. 125, 094108 (2006): split-charge equilibration.
- Verstraelen, T., Van Speybroeck, V. & Waroquier, M., J. Chem. Phys. 131,
  044127 (2009), DOI 10.1063/1.3187034, and supporting information table
  HSTF: SQE parameters.
- Cordero, B. et al., Dalton Trans. 2008, 2832: covalent radii (SQE widths).
- Heidar-Zadeh, F., Ayers, P. W., Verstraelen, T. et al., J. Phys. Chem. A
  122, 4219 (2018): Hirshfeld-I charges for the S1 comparison.
- Froitzheim, T., Müller, M., Hansen, A. & Grimme, S., J. Chem. Phys. 162,
  214109 (2025), DOI 10.1063/5.0268978: EEQBC; code grimme-lab/multicharge
  and mctc-lib (Apache-2.0, `THIRD_PARTY_NOTICES.md`).
- Rick, S. W., Stuart, S. J. & Berne, B. J., J. Chem. Phys. 101, 6141 (1994):
  fluctuating charges.
- Nistor, R. A. & Müser, M. H., Phys. Rev. B 79, 104303 (2009): split-charge
  dynamics.
- Niklasson, A. M. N., Phys. Rev. Lett. 100, 123004 (2008): time-reversible
  extended Lagrangian.
- Nomura, K., Small, P. E., Kalia, R. K., Nakano, A. & Vashishta, P., Comput.
  Phys. Commun. 192, 91 (2015): extended-Lagrangian QEq.
- Verstraelen, T. et al., J. Chem. Phys. 138, 074108 (2013): ACKS2
  (considered and not chosen, `UPGRADE_TODO.md`).
