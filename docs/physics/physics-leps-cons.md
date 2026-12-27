# `leps-cons`: what drives the old 3D-LEPS block, and a conservative entrance channel (task 5.35, B-LEPS2)

Realism-expansion task 5.35 (G38 in [physics-gaps.md](physics-gaps.md),
follow-up of task 5.30, [physics-leps-smooth.md](physics-leps-smooth.md)).
Code: `wasm-kernel/src/physics/leps_cons.rs` (diagnostic split and the new
term), `KernelConfig.leps_block` (`config.rs`), hook in `forces.rs`.
Fold decision: see [Fold decision](#fold-decision).

## The old block

The block in `forces.rs` (`LepsBlock::Legacy`, every preset but `leps-cons`)
acts on a triple A + B–C when A is "free" (no non-noble partner above
BO_ON = 0.15), B–C is above BO_ON, B has a Sato entry (H, C, N, O, F) and
r_AB < 1.8·r0_AB (2.5·r0_AB when B–C is H–H or F–F). Its reported energy
is E = V_LEPS(r_AB, r_BC, r_CA; κ(θ)) − V_M(r_BC), both on the untapered
Morse. Written as pair forces g = dE/dr (the `forces.rs` convention), the
force it applies is

- A–B and C–A: g = −∂V_LEPS/∂r at fixed κ,
- B–C: g = −(∂V_LEPS/∂r_BC + dV_M/dr) for a stretched bond (r_BC > r0),
  −∂V_LEPS/∂r_BC below.

That is the force of −V_LEPS − V_M(B–C), not of E. On A–B it has the
opposite sign of −∇E: the energy rises as A approaches (ΔV > 0), the force
pulls A in. On B–C it cancels the pair-loop Morse and adds −dV_M/dr once
more, so while a free atom is within the cutoff the B–C bond feels an
inverted Morse and is pushed apart. The PE also steps when the gate flips
(A bonds above BO_ON, B–C drops below it, or A crosses the cutoff).

## Diagnosis

`LepsBlock::Diag { grad, nc_ab, nc_bc }` runs the same triples and gates
and applies `grad`: the exact −∇E of the old energy (κ through θ by the law
of cosines, the true Morse subtraction, no clamp; PE = E), and/or the rest
F_old + ∇E on the A–B and C–A pairs (`nc_ab`) and on B–C (`nc_bc`), PE 0.
All three on reproduce the old force (to 1e-9, `tests/leps_cons_gradient.rs`).
CLI: `qas_sim ... --leps-block off|grad|nc|nc-ab|nc-bc|all` (diagnostics
only, no preset). The PE step needs no switch of its own: it carries no
force, so `grad` is the energy term with its PE step (the hard gate), and
`nc*` are the non-gradient force without any energy.

Runs: `node scripts/diag/leps-block.js <out.tsv> "<modes>"`, seeds +0..+5
(catalog seed + k, the seed-sweep geometry), outputs in `.check/t535/diag/`.
T5: `knallgas`, spark at frame 10, 3000 frames after, pass oh ≥ 4 and
oo ≤ 2. T9: `h2_f2`, spark at 40, 500 after, pass HF ≥ 2 and FF ≤ 2. T29:
`h2_cl2`, Photolysis at 10, 20000 after, pass HCl ≥ 32.

| Split | T5 oh/oo per seed | T5 | knallgas H₂O | T9 HF/FF per seed | T9 | T29 HCl per seed | T29 |
|---|---|---|---|---|---|---|---|
| legacy (`baseline`) | 13/1 13/1 8/3 10/1 13/1 12/2 | 5/6 | 5 5 1 4 5 4 | 2/0 2/0 0/4 4/0 0/4 2/1 | 4/6 | 52 46 50 43 47 52 | 6/6 |
| off (no block) | 0/3 0/3 0/4 2/3 0/4 0/7 | 0/6 | 0 0 0 1 0 0 | 0/4 0/1 0/4 0/4 0/4 0/3 | 0/6 | 12 2 6 12 12 2 | 0/6 |
| grad (energy term, −∇E, with its PE step) | 0/4 0/4 0/4 0/4 0/5 0/4 | 0/6 | 0 on 6/6 | 0/4 0/1 0/4 0/4 0/4 0/4 | 0/6 | 4 4 2 4 6 4 | 0/6 |
| nc (non-gradient force) | 14/1 13/1 16/0 11/2 12/2 14/0 | 6/6 | 6 6 8 3 4 5 | 3/1 2/0 0/4 5/0 0/4 2/1 | 4/6 | 42 48 45 44 54 40 | 6/6 |
| nc-ab (A–B, C–A part) | 11/2 12/2 14/0 10/2 10/2 10/1 | 6/6 | 5 3 7 4 4 4 | 0/4 2/1 0/4 2/3 0/4 2/2 | 2/6 | 20 14 18 24 14 10 | 0/6 |
| nc-bc (B–C part) | 12/1 13/1 12/0 13/1 12/1 12/2 | 6/6 | 6 5 5 5 4 4 | 2/0 2/0 0/4 2/2 0/4 2/1 | 4/6 | 43 46 45 48 52 43 | 6/6 |
| all (= legacy force) | 12/2 16/0 16/0 12/3 14/0 11/2 | 5/6 | 4 6 8 2 7 4 | 3/0 2/0 0/4 4/0 0/4 2/1 | 4/6 | — | — |

Seeds +2 and +4 of `h2_f2` keep FF = 4 under every split (no reaction at
all), so T9 is at most 4/6 there.

Path_Profiles (`.check/t535/pp/`): the barriers and reaction energies of
`oh_h2` (28.005), `h_h2` (17.193), `o_h2` (44.165), `cl_h2` (81.122) and
`h_cl2` (39.490 kJ/mol) are identical under every split. The old energy is
non-zero only in the entrance channel (`h_h2` +4.3 to +6.0 kJ/mol at r_AB
175–185 pm, `cl_h2` +0.9 to +1.2 at 302–316 pm, `oh_h2` +10.0 kJ/mol at
ξ = 26–28 pm, dropping to +1.9 at ξ = 30, the PE step where the gate turns
off); at the transition state A is bonded and the block is off. The splits
with a non-gradient force leave no row unconverged (`legacy` and `grad`: 1,
0, 2, 3, 0).

**Result.** The non-gradient force drives all three reactions; the energy
term and its PE step do not (`grad` is no better than `off`, and on T29
worse). Its B–C part (the inverted B–C Morse near a free atom) carries T5,
T9 and T29 alone; the A–B part (A pulled in against its own energy)
carries T5 and part of T29 (10–24 HCl). Because the force is not −∇E,
the block puts energy into every reactive encounter: it breaks H₂, F₂, Cl₂
and O₂ whenever a free atom comes within 1.8–2.5·r0, with no barrier.

## Preset `leps-cons`

`leps-cons` = `baseline` with `leps_block = Cons { table: LEPS_CONS_K }`
(the old block is not run). For every middle atom B and every two
neighbours A, C of B with tapered σ bond orders B_AB, B_BC > 0:

E = K(e_A, e_B, e_C) · W · B_AB · B_BC,
W = g(f_A) · g(f_C) · h(f_B) · e(B_AC),

with f_X = valence − Σ B over the bonds of X outside the triple,
g(f) = S((f − 0.5)/0.5)·S((1.75 − f)/0.5) (1 for one free valence: H, Cl, F,
the O of OH; 0 for the O of H₂O and for a bare O), h(f) = S((1.5 − f)/0.5)
(monovalent middle atom), e = S(1 − B_AC/0.5), S the C² smootherstep. E is
0 at reactants and products, smooth everywhere, with no cutoff and no BO_ON
test, and the force is the exact −∇E (radial terms, de/dB_AC, and the gate
derivatives on every other bond of A, B, C). K < 0 is the conservative form
of the driving part found above (A drawn towards B while B–C weakens): it
lowers the barrier; K > 0 raises it. Every other preset keeps
`LepsBlock::Legacy` (Property 1).

K table (`config::LEPS_CONS_K`), each K fitted alone by `qas_sim
--path-profile <rx> --leps-cons A-B-C=K` (`.check/t535/sweep/`):

| Triple | Reaction | `baseline` barrier | K (kJ/mol) | `leps-cons` barrier | Reference (kJ/mol) |
|---|---|---|---|---|---|
| O–H–H | oh_h2 | 28.005 | −25 | 20.447 | 20.50 (HTBH38/08 REF1) |
| H–H–H | h_h2 | 17.193 | +64 | 39.961 | 40.17 |
| Cl–H–H | cl_h2 | 81.122 | −112 | 32.952 | 32.89 (HTBH38/08 REF1) |
| H–Cl–Cl | h_cl2 | 39.490 | −102 | 7.087 | 7.11 (E_a) |
| F–H–H | f_h2 (new profile) | 19.501 | −62 | 5.907 | 5.94 (HTBH38/08 row 17, 1.42 kcal/mol) |
| H–F–F | h_f2 (new profile) | 27.225 | −94 | 9.492 | 9.50 (NHTBH38/08 row 9, 2.27 kcal/mol) |

`o_h2` (bare O, gate 0) stays at 44.165, and `oh_h2o2` (50.258) and
`ho2_oh` (8.137) are unchanged: the full table moves no profile but its
own. The `f_h2`, `h_f2` profiles are diagnostics (no Reference_Dataset
entry); the F values are from the HTBH38/08 and NHTBH38/08 tables at
comp.chem.umn.edu (Zheng, Zhao & Truhlar, J. Chem. Theory Comput. 5, 808
(2009)).

### Conservative force

- `qas_sim/path.rs` `leps_cons_force_is_neg_gradient_along_four_profiles`:
  on every relaxed row of `oh_h2`, `h_h2`, `cl_h2`, `h_cl2` (all converged),
  F(leps-cons) − F(off) = −∇ΔE within 1e-6·(1 + |∇ΔE|) (worst 1.6–4.1e-9
  kJ/mol/pm). The whole `leps-cons` force misses −∇PE by at most 3.7e-3
  kJ/mol/pm, the residual of the other `baseline` terms, which is the same
  with the old block removed (`off`); `baseline` misses it by 3.7, 3.0 and
  8.7 kJ/mol/pm on `oh_h2`, `h_h2`, `cl_h2`.
- `tests/leps_cons_gradient.rs`: the same −∇ΔE check on six bent clusters
  (one per table triple, gates inside their switch windows); a bare O + H₂
  is outside the gate (bit-identical to `off`); the `Diag` split reproduces
  the old force and PE, `grad` is exact, the old force is not.
- `tests/alloc.rs` `leps_cons_steps_without_allocating` (also the `Diag`
  split), `config.rs` `leps_cons_is_baseline_plus_leps_block_only`.

### Dynamics under `leps-cons`

Same runs as the diagnosis (`.check/t535/diag/cons1-*.tsv`):

| Test | `leps-cons` per seed | Pass |
|---|---|---|
| T5 oh/oo | 2/3 2/4 0/3 0/5 0/4 2/6 | 0/6 |
| T9 HF/FF | 0/4 2/1 0/4 0/3 0/4 0/3 | 1/6 |
| T29 HCl | 15 8 20 10 21 8 | 0/6 |

knallgas H₂O under `leps-cons`: 0, 1, 0, 0, 0, 1. Two probes beyond the
reference barriers (not the preset): barrierless F + H₂ and H + F₂
(K = −150, barriers 0.09 and 0.08 kJ/mol) give T9 1/6 (HF 0 1 0 2 0 2);
Cl–H–H and H–Cl–Cl at −150 (barriers 19.2 and 0.03) give T29 HCl 14 14 4
19 16 19 (0/6).

**Why a conservative surface cannot keep these reactions going.** The
scenes are short and cold for thermally activated chemistry: T5 has 4.5 ps
at 298 K after one O₂ photolysis, and its chain needs O + H₂ (V‡ 54 kJ/mol,
kernel 44) and H + O₂ → OH + O (endothermic) before O₂ falls to ≤ 2 bonds;
T9 has 0.75 ps at 298 K (4 H₂ in 0.76 nm³; even barrierless F + H₂ and
H + F₂ pass T9 on one seed); T29 needs 32 HCl in 30 ps at 1500 K. On a
surface where the force is −∇E the rate follows the barrier and the
collision rate, and with the reference barriers (or lower) these windows
give the counts above. The old block passes them by doing work on every
encounter within 1.8–2.5·r0. So keeping T5, T9 and T29 as defined and
making the entrance channel conservative are incompatible on this kernel;
the options are a Threshold_Update or longer/hotter scene definitions for
those tests (each needs maintainer approval), or keeping the old block.

## Fold decision

`npm run fidelity -- --item leps --baseline baseline --candidate leps-cons
--phase A`, report [leps-20261130](fidelity/leps-20261130.md), log
`.check/t535/fidelity-leps.log`. **keep-baseline.**

- Realism_Gain: yes. Fidelity_Score 0.3726 → 0.0625: oh_h2 36.6 → 0.3 %,
  h_h2 57.2 → 0.5 %, o_h2 18.0 % unchanged.
- Baseline_Tests 11/11 → 9/11: T5 `oh=2 oo=3 hh=8`, T9 `HF=0 FF=4`. The
  report's suggested Threshold_Updates (T5 oh 4 → 2, oo 2 → 3; T9 hf 2 → 0,
  ff 2 → 4) are not proposed: they would remove the tests' meaning.
- Seed_Sweep: T5 0/6 (`baseline` 5/6), T9 1/6 (4/6), T21 0/6 (1/6), T4 and
  T17 6/6.
- Phase A: T27 passes (20.447 kJ/mol), T29 fails 0/6 (HCl 8–21, chain length
  1.7 against 6.0; barriers cl_h2 32.95, h_cl2 7.09 on their references),
  T32 0/6 (`baseline` 4/6: in these ion-in-water scenes the old block also
  acts on the free F⁻ and Cl⁻ ions next to a water H, A = ion, B–C =
  H–O), T28, T30, T31, T33, T34, T37–T39 fail and T35, T36, T40, T41 pass as under `baseline`; T66 identical (always `so-quench`).
- Timings: T22 0.775 ms, T25 3.53 ms, T48 1.1235× (budgets 4 ms, 8 ms, 2×).
- Not folded: `baseline`, every other preset and the manifest's
  `allowed_changes` are unchanged. `capture-start.js --check --add-new`
  (`.check/t535/capture-addnew.out`): 4870 cells identical, the 62 allowed
  `baseline` cells as recorded, 8 load rejections unchanged, 76 `leps-cons`
  cells added; a second `--check` (`capture-check.out`) exits 0 with 4946
  cells identical. CLI and wasm are bitwise identical on all 38 scenes
  (`parity-presets.js leps-cons`).

### Re-checks

`node scripts/validate.js T24 SEEDS T27 T29 T12 T33 T66 [--config leps-cons]`
(`.check/t535/v-baseline.out`, `v-leps-cons.out`) and `--gates-only`
(`gates-baseline.out` 15/15, `gates-leps-cons.out` 13/15: T5, T9):

| Test | `baseline` | `leps-cons` |
|---|---|---|
| T24 `knallgas` H₂O (need ≥ 4) | 5, 5, 1, 4, 5, 4 ✗ (+2) | 0, 1, 0, 0, 0, 1 ✗ |
| T24 `knallgas_3d_ign` H₂O (need ≥ 32) | 30, 32, 29, 36, 33, 38 ✗ (4/6) | 0, 2, 0, 0, 1, 1 ✗ (H₂ 61–64 left, O₂ → O₄–O₁₄) |
| T5 seed sweep oh/oo | 13/1 13/1 8/3 10/1 13/1 12/2 (5/6) | 2/3 2/4 0/3 0/5 0/4 2/6 (0/6) |
| T9 seed sweep HF/FF | 2/0 2/0 0/4 4/0 0/4 2/1 (4/6) | 0/4 2/1 0/4 0/3 0/4 0/3 (1/6) |
| T21 seed sweep | 1/6 | 0/6 |
| T27 oh_h2 barrier | ✗ 28.005 (1 unconverged) | ✓ 20.447 |
| T29 HCl (need ≥ 32) / barriers | ✓ 52 46 50 43 47 52 (6/6); cl_h2 81.12, h_cl2 39.49 | ✗ 15 8 20 10 21 8 (0/6); cl_h2 32.95, h_cl2 7.09 (both in band) |
| T12 | ✗ oo_broken 0 | ✗ oo_broken 0 |
| T33 | ✗ rate ✓ 6/6 (k/k_ref 0.85–1.30), O₂ 0 on 6/6 | ✗ rate ✓ 6/6 (0.85–1.56), O₂ 0 on 6/6 |
| T66 | ✗ 0/3 (always `so-quench`) | ✗ identical |

For task 5.36: `leps-cons` makes `knallgas` worse on every seed (T24 0–1
H₂O, T5 0/6), so it is not a base for restoring T24 `knallgas`; under
`baseline` the chain depends on the old block's non-gradient force.

## Status of G38

G38 stays **open**. The conservative surface exists (`leps-cons`: force
−∇E, no PE step, barriers on their references), and its own tests pass, but
the G38 tests that gate a fold (T5, T9, T29 with the barriers) cannot pass
together on it: the `baseline` chemistry those tests measure is driven by
the old block's non-gradient force. Next steps for task 5.36 and the
maintainer: either keep the old block for the scene tests and accept its
non-conservative force, or change the T5/T9/T29 definitions (longer runs,
hotter scenes) with an approved Threshold_Update, then re-judge `leps-cons`.
