# `leps-smooth`: smooth LEPS gate and conservative barrier surface (task 5.30, B-LEPS)

Realism-expansion task 5.30 (G38, G44 in [physics-gaps.md](physics-gaps.md)).
Preset `leps-smooth` in `wasm-kernel/src/physics/config.rs`, terms in
`wasm-kernel/src/physics/leps.rs`, hooks in `forces.rs`. Fold decision:
**keep-baseline** ([Fidelity_Report](fidelity/leps-smooth-20261128.md)).

## Preset

`leps-smooth` is the current `baseline` (after the task 5.27 `coul-dsf`
fold) with one new field, `KernelConfig.leps_smooth = λ = 0.05`
(`LEPS_SMOOTH_SCALE`). Every other preset has `leps_smooth = 0` and runs the
unchanged code (Property 1). Under λ > 0:

1. **Smooth 1-2/1-3 exclusion.** The pair-list LJ and Coulomb terms are
   weighted by n_ij = (1 − s_ij)·Π_k (1 − s_ik·s_kj) instead of the binary
   strict exclusion bit. s = S((B − 0.10)/0.10) is a C² smootherstep of the
   tapered σ bond order B (table r0, `cfg.taper`) across BO_ON = 0.15, and k
   runs over the common neighbours of i and j with s > 0 (at most 12 per
   slot, `leps::NB_MAX`). The LJ weight is n·clamp(1 − B − BO_π, 0, 1) with
   the tapered B. The force carries ∂n/∂r on the pair and on both bonds of
   every 1-3 path, and the derivative of the clamp factor. Under Ewald an
   excluded pair keeps n·E_real + (1 − n)·E_erf-correction; the `dsf-long`
   all-pairs loop still uses the binary bit (no preset combines the two).
2. **Smooth two-arm LEPS.** The 3D-LEPS block (binary free-atom test, BO_ON
   test on B–C, 1.8/2.5·r0 cutoff, approximate force) is replaced by, for every
   middle atom B with a Sato entry and every two neighbours A, C with B > 0:

   E = λ·W·ΔV, ΔV = Q_AB + Q_BC − √(J_AB² + J_BC² − J_AB·J_BC) − V_AB − V_BC.

   Q and J are the Sato-weighted Coulomb and exchange integrals of the
   kernel's own tapered Morse, V = D_e(x² − 2x) with x = B(r)·e^{−α(r − r0)},
   and κ(θ_ABC) is `config::sato`. ΔV is exactly 0 when either arm reaches the
   taper end (x = 0), so the term switches on and off without a step and needs
   no distance cutoff. ΔV ≥ 0 everywhere (J ≤ 0).
3. **Smooth gate** in the free valences f = valence − Σ B over the bonds
   outside the triple: W = g(f_A)·g(f_C)·h(f_B)·e(B_AC), with
   g = S((f − 0.5)/0.5) (end atom with a free valence: H, the O of OH, a bare
   O; 0 for the O of H₂O), h = S((1.5 − f_B)/0.5) (the middle atom can bond
   only one of A, C: H; 0 for a bare O), e = S(1 − B_AC/0.5) (A and C not
   bonded to each other). The attacker's bond to B is no longer counted
   against it, so the term is on at the transition state (G38). Its
   derivatives are pair forces on every bond of A, B and C.
4. The overcoordination force keeps pairs with 0 < B + BO_π < 10⁻⁴ (still in
   Δ); `baseline` skips them, a residual −∇PE mismatch of ≈ 0.009 kJ/mol/pm
   on the `oh_h2` path (H···H at 2.35·r0).

λ is a scale on the exchange term: the tapered Morse well is narrow, so the
full LEPS term (λ = 1) puts the barriers at 175 (oh_h2), 180 (h_h2) and
196 (o_h2) kJ/mol on top of the overcoordination barrier.

## Conservative force (the G38 PE steps)

- `qas_sim/path.rs` `leps_smooth_force_is_neg_gradient_along_oh_h2_and_h_h2`:
  at all 251 relaxed rows of both profiles, every kernel force component
  equals −∇PE (central differences, h = 10⁻⁴ pm, all three axes, spectators
  included) within 10⁻⁴·(1 + |∇E|) kJ/mol/pm.
- `path.rs` `leps_smooth_has_no_pe_step_at_bo_on`: the G38 H₃ case (r_AB =
  80 pm, r_BC 120 → 140 pm in 0.05 pm steps, B–C crosses BO_ON at 128.5 pm).
  Largest |ΔE − work| per step < 10⁻³ kJ/mol under `leps-smooth`, > 1 kJ/mol
  under `baseline` (the documented step).
- `tests/leps_smooth_gradient.rs`: the same −∇PE check on four bent clusters
  with DSF charges (H₃, H₂O + H + O, OH + H₂O₂, O + H₂ with H–H at BO_ON).
- Path_Profiles under `leps-smooth` converge on every row (`unconverged=0`
  for all seven reactions; `baseline`: 1, 2 and 3 for oh_h2, o_h2, cl_h2).

## λ sweep

`qas_sim --path-profile <rx> --config leps-smooth --leps-scale λ`
(`.check/t530/sweep/`); mean error = mean |sim − ref|/ref of the three
`leps` metrics. λ = 0.05 has the lowest mean error.

| λ | oh_h2 | h_h2 | o_h2 | cl_h2 | mean error |
|---|---|---|---|---|---|
| `baseline` | 28.00 | 17.19 | 44.16 | 81.12 | 0.3726 |
| 0.02 | 30.53 | 21.29 | 47.18 | 84.68 | 0.3610 |
| 0.03 | 31.38 | 23.41 | 49.42 | 86.07 | 0.3434 |
| 0.04 | 33.19 | 25.45 | 50.54 | 88.25 | 0.3490 |
| **0.05** | 34.11 | 27.43 | 52.82 | 89.67 | **0.3334** |
| 0.06 | 35.98 | 29.37 | 54.13 | 91.49 | 0.3431 |
| 0.10 | 41.34 | 36.77 | 62.07 | 98.22 | 0.4180 |

## Path_Profile barriers against the references (kJ/mol)

| Reaction | `baseline` barrier / ΔE | `leps-smooth` barrier / ΔE | Reference barrier | Reference ΔE |
|---|---|---|---|---|
| oh_h2 | 28.005 / −93.30 | 34.113 / −93.30 | 20.50 ± 0.84 (V‡, HTBH38/08 REF1) | −68.2 (V_classical) |
| h_h2 | 17.193 / 0 | 27.435 / 0 | 40.17 ± 0.08 (V‡) | 0 |
| o_h2 | 44.165 / −55.09 | 52.819 / −55.09 | 53.85 ± 0.96 (V‡) | +9.92 |
| cl_h2 | 81.122 / 4.00 | 89.675 / 4.00 | 32.89 ± 3.51 (V‡) | +9.04 |
| h_cl2 | 39.490 / −188.0 | 39.490 / −188.0 | 7.11 ± 0.84 (E_a) | — |
| **oh_h2o2** (new) | 47.750 / −38.23 | 55.276 / −38.23 | 1.33 ± 0.83 (E_a, IUPAC HOx12) | −131.69 ± 0.15 (ΔH₀, ATcT) |
| **ho2_oh** (new) | −4.871 / −323.06 | −4.871 / −323.06 | −2.08 ± 0.83 (E_a, IUPAC HOx11) | −291.25 ± 0.14 (ΔH₀, ATcT) |

The two new reactions (`path/reactions.rs`) are OH + H₂O₂ → H₂O + HO₂ and
OH + HO₂ → H₂O + O₂ (A = O of OH, B = the transferred H, C = the O it leaves;
the far O and H ride with C). Their Reference_Dataset entries are
`rxn.oh_h2o2.activation_energy`, `rxn.oh_h2o2.reaction_energy`,
`rxn.ho2_oh.activation_energy`, `rxn.ho2_oh.reaction_energy`: the IUPAC
preferred E/R values (HOx12: 2.9e-12 exp(−160/T), 240–460 K, also NIST record
2004ATK/BAU1461-1738:57; HOx11: 4.4e-11 exp(250/T), 240–430 K; Δ(E/R) =
±100 K) as proxies for the classical barrier, and 0 K reaction enthalpies from
ATcT v1.220 (new kind `dH_0`; the zero-point change is not removed). No
classical V‡ for these two reactions was read. Neither profile is in the
`leps` score. Findings: OH + H₂O₂ has a 48 kJ/mol barrier under `baseline`
against an E_a of 1.3 (the G44 "too slow"), and its reaction energy is −38
against −132; HO₂ + OH is barrierless in the kernel, as measured, and
32 kJ/mol too exothermic. `leps-smooth` raises the OH + H₂O₂ barrier
further (+7.5) and leaves HO₂ + OH unchanged.

## Fold decision

`npm run fidelity -- --item leps-smooth --baseline baseline --candidate
leps-smooth --phase A` (item `leps`; `leps-smooth` is a new alias),
report [leps-smooth-20261128](fidelity/leps-smooth-20261128.md), log
`.check/t530/fidelity-leps.log`. **keep-baseline.**

- Fidelity_Score 0.3726 → 0.3334, but no Realism_Gain: the oh_h2 error grows
  36.6 % → 66.4 % (limit +5 points); h_h2 57.2 % → 31.7 %, o_h2 18.0 % → 1.9 %.
- Baseline_Tests 11/11 → 9/11: T5 `oh=0 oo=6 hh=8`, T9 `HF=0 FF=4` (Seed_Sweep:
  T5 0/6, T9 0/6). No Threshold_Update proposed.
- Timings: T22 0.88 ms, T25 4.68 ms (budgets 4 and 8), no budget exceeded.
- Not folded, so `baseline` and `allowed_changes` are unchanged.
  `capture-start.js --check --add-new`: 4350 manifest cells identical, the 50
  allowed `baseline` cells of the 5.27 fold as recorded, and the 76
  `leps-smooth` cells (38 scenes × 2 seeds) added to the manifest.
- The `so` report was re-run against the post-5.27 `baseline`
  ([so-20261128](fidelity/so-20261128.md)): keep-baseline, 1.2557 → 1.2601,
  T5 fails under `so-quench`, T66 0/3. `so-quench` is built on
  `baseline-pre-b`, so the spin–orbit term was not evaluated on the
  `leps-smooth` surface.

Deferred tests (`baseline` values from task 5.28 and this report; T24, T12
and T5 for `leps-smooth` from `node scripts/validate.js T24 T12 T5 --config
leps-smooth`):

| Test | `baseline` | `leps-smooth` |
|---|---|---|
| T27 oh_h2 barrier | ✗ 28.005 | ✗ 34.113 |
| T29 barriers (reported) / products | cl_h2 81.12, h_cl2 39.49; ✓ HCl 37–50, 6/6 | cl_h2 89.67, h_cl2 39.49; ✗ HCl 4–13, 0/6 |
| T66 | ✗ 0/3 (always `so-quench`) | ✗ identical |
| T12 | ✗ oo_broken 0 | ✗ oo_broken 0 |
| T24 `knallgas_3d_ign` | ✗ H₂O 28,33,28,29,28,29 (1/6) | ✗ H₂O 0 on 6/6 (H₂ 64 left, O₂ → O₃–O₁₈) |
| T24 `knallgas` | 3,7,5,4,5,6 (seed +0 ✗) | ✗ H₂O 0 on 6/6 |
| T28 | ✗ CO₂ 0, H₂O 0 on 6/6 | ✗ CO₂ 0, H₂O 0 on 6/6 |
| T33 | ✗ rate ✓ 6/6, O₂ ≥ 1 on 1/6 | ✗ rate ✓ 6/6 (k/k_ref 0.95–1.86), O₂ 0 on 6/6 |
| T5 (gate) | ✓ oh=11 | ✗ oh=0 |

The knallgas seed +0 regression of the 5.27 fold (strict exclusion on LJ)
is not repaired: under `leps-smooth` no seed makes any H₂O.

## Why the chemistry stops: the old LEPS block drives it

With only the old 3D-LEPS block removed from `baseline` (everything else
unchanged; a temporary diagnostic build, not kept), the reactive scenes
behave as under `leps-smooth`, at λ = 0.05 or λ = 10⁻⁹:

| Scene | `baseline` | `baseline` without the 3D-LEPS block | `leps-smooth` λ = 10⁻⁹ |
|---|---|---|---|
| `knallgas` 3000 frames after the spark (T5) | O–H 11, O–O 1, H–H 3 | O–H 0, O–O 5, H–H 8 | O–H 0, O–O 5, H–H 8 |
| `h2_f2` 500 frames (T9) | H–F 3, H–H 1 | F–F 4, H–H 4 | F–F 4, H–H 4 |
| `h2_cl2` 6000 frames after photolysis (T29) | H–Cl 52 | H–Cl 8 | H–Cl 9 |

So the H₂ + O₂, H₂ + F₂ and H₂ + Cl₂ chain steps of `baseline` depend on the
old block. That block acts only while the attacker A is free (no partner
above BO_ON) and within 1.8·r0_AB of B (2.5·r0_AB when B–C is H–H or F–F):
it adds V_LEPS − V_Morse(B–C) on the untapered Morse, with A–B also in the
pair loop, its force is not the gradient of that energy, and it switches off
with a PE step once A bonds. Which of these pieces drives the reactions was
not separated here (task 5.35 did: the non-gradient force drives them,
[physics-leps-cons.md](physics-leps-cons.md)). A conservative surface without the block (`leps-smooth`
at any λ ≥ 0) keeps H₂ intact in these scenes, which is why the fold fails
T5, T9 and T29 and why T24, T33 and T12 do not improve.

## Status of G38 and G44

Both stay **open** (their tests fail). In the `leps-smooth` preset the PE
steps and the force/PE mismatch at BO_ON are removed and the LEPS term is on
at the transition state, but the barrier it adds is ≥ 0, so T27 (oh_h2 too
high) cannot pass with it, and G44 (OH + H₂O₂ barrier 48–55 kJ/mol against
E_a 1.3) gets worse. Follow-ups: the overcoordination term carries the
oh_h2 and oh_h2o2 barriers (the H overcoordination at the TS), so lowering
them needs a bond-order correction for the transferred H (or letting the
LEPS gate replace the middle atom's overcoordination); and a reactive
entrance channel that does not depend on the old block's step.
