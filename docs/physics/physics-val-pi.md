# `val-pi`: π valence, formed-fragment angles, N≡N and per-element θ₀ (task 5.32, B-VAL)

Gaps G41, G42, G43 and G45 ([physics-gaps.md](physics-gaps.md)). The preset
is the task 5.31 `baseline` with four changes, each a `KernelConfig` field
that every other preset leaves off:

| Field | What it does | Gap |
|---|---|---|
| `valence_pi` | Δ = Σ(B + BO_π) − valence instead of ΣB. For an O–O pair the π part is weighted by the O–O blend's double-bond fraction F = f_i·f_j (`manybody::oo_pi_weight`), with the ∂F/∂r_ik cross terms in the force (`manybody::oo_pi_cross`) | G41 |
| `gen_angles` | Every force call builds UFF angle terms for the C, N and O centres of the BO_Graph (1-2 edges B > BO_ON) that no seeded term covers (`physics/angles.rs`) | G42 (G28) |
| `theta0` | Per-element θ₀ table: N 106.7° (UFF N_3) for seeded terms at the generic 109.5° and for generated sp³ N centres | G45 |
| `nn_triple` | N–N pair energy V_S + F·(V_T − V_S): the table hydrazine single bond V_S plus the N≡N Morse V_T (D_e 955.33 kJ/mol, r_e 109.768 pm, α 2.6898/Å) weighted by the N free valences; scene seeds of N–N pairs are not used under it (`manybody::nn_blend`) | G43 |

`parse_smiles` also reads `#` as a triple bond for every preset; an `N#N`
component is laid out at 109.768 pm and seeded with the N≡N row
(`layout::triple_row`). No catalog scene uses `#` (`tests/catalog_smiles.rs`),
so no existing cell changes.

## Design choices

**π valence under the O–O blend.** Plain `valence_pi` (G26, task 24.4)
failed T5 and T11: the blend's O–O single bond has r0 121 pm, so a seeded
H₂O₂ sits where BO_π ≈ 0.5 and its O atoms pay ko·Δ²/(Δ + δ) for a third
bond. Weighting the O–O π part by F counts π only for the double-bond part of
the blend: a bare O₂ (F = 1) has Σ = 1.6, H₂O₂, HO₂ and the open O₃ (F = 0)
carry no π valence. `tests/val_pi_gradient.rs::oo_pi_weight_spares_peroxide`
checks the H₂O₂ case (plain `valence_pi` adds > 50 kJ/mol there). Other pairs
with π rows (C–O, C–C, C–N, N–N, N–O) count BO_π in full.

**Generated angles.** Terms come from the 1-2 bits of the same call, so the
reporter output never feeds the force (Req 9.6). θ₀ is the sp³ value (O
104.5°, N 106.7°, C 109.5°) blended in cos θ₀ towards the UFF sp² value
(O_2 120°, N_2 111.2°, C_2 120°) by u = S((Π − 0.25)/0.25), Π the sum of
BO_π over the centre's bonds. kθ is ½ of element-table column 3 (as the
seeded SMILES terms) times s(B_BA)·s(B_BC), s = S((B − BO_ON)/BO_ON), so a
term fades in from 0 when a bond enters the graph. As for seeded terms the
force ignores the derivatives of the gate, s and θ₀(Π). The buffer is
`scratch.gen_angles` (capacity 2048 = `MAX_ANGLES`), with at most 8
neighbours per centre; dropped terms count in the overflow observable.

**N≡N.** A bond-order-dependent well, chosen over a per-bond seed so that N₂
formed during a run gets the triple bond too. F uses the `oo_blend` free
valence (window 0.5), so a bare N₂ has the full triple well and an N with
about one more bond (N₂ + N₂ → N₄, hydrazine) the single bond. The seeded
`n2_h2` N₂ starts at the table r0 145 pm and relaxes to 109.8 pm in the
first frames; the scene's Langevin bath (γ 0.05) removes the released
energy (T_mean 311–312 K over 3000 frames against 302–305 K under `baseline`).

**Sources.** UFF θ₀: Rappé et al., J. Am. Chem. Soc. 114, 10024 (1992),
Table 1, as tabulated in the RDKit/Open Babel `UFF.prm` (N_3 106.7, N_2
111.2, O_2 120, C_2 120). N₂: r_e 1.09768 Å, ω_e 2358.57 cm⁻¹, ω_e·x_e 14.324
cm⁻¹ (Huber & Herzberg via the NIST Chemistry WebBook); D_0 = 2·ΔfH0(N) =
2·470.612 ± 0.030 kJ/mol (ATcT 1.220); D_e = D_0 + ω_e/2. Reference entries
`bond.N-N-triple.{r,D,omega}` in `reference/realism.v1.json`.

## Results and fold

`npm run fidelity -- --item val --baseline baseline --candidate val-pi --phase A`
([val-20261129](fidelity/val-20261129.md)): **accept**, Fidelity_Score
0.2121 → 0.0757, Baseline_Tests 11/11 under both, no budget exceeded (T22
0.668 ms, T25 3.390 ms, T48 1.134×). Folded into `baseline` on 2026-11-29;
the pre-fold `baseline` is the preset `baseline-pre-val`.

| Metric | Reference | `baseline-pre-val` | `val-pi` |
|---|---|---|---|
| `n2.r_nn` | 109.768 pm | 145.00 (32.10 %) | 109.89 (0.11 %) |
| `o3.theta_ooo` | 116.8° | 60.0 (48.63 %) | 98.0 (16.11 %) |
| `o3.r_oo` | 127.17 pm | 153.81 (20.95 %) | 151.54 (19.16 %) |
| `nh3.theta_hnh` | 106.67° | 111.05 (4.11 %) | 108.72 (1.92 %) |
| `nh3.r_nh` | 101.2 pm | 101.49 (0.29 %) | 101.76 (0.55 %) |

Target_Tests: T35 and T36 pass under both (T36 without N₂ clusters under
`val-pi`); T34 fails 6/6 under both; T28 unchanged (CO₂ 0); T24 `knallgas`
5/6 seeds ≥ 4 H₂O (was 3/6), `knallgas_3d_ign` 4/6 ≥ 32 (was 2/6); T29, T9,
T5, T11 pass. The informational grid_fill Seed_Sweep T5 drops from 6/6 to
5/6 (seed +2 `oh=8 oo=3`). Open findings:

- **O₃ bond length (G42).** Generated angles open part of the O₃ population
  (θ 115–129° on 3 of 6 seeds), but the open O₃ keeps O–O ≈ 148–151 pm
  against 127.17. The O–O blend sets it: an O₃ centre's free valence is the
  σ order of its other bond, so both bonds lengthen to keep some double-bond
  weight F. Rings (60–73°) remain on 2 of 6 seeds. A bond-order-1.5 O–O
  energy, or a free valence that counts the partner's π, is the next step.
- **O₂ aggregation (G41).** O₄–O₁₇ clusters remain in `ozone` (O4 2–11 per
  seed): the single-bond well (r0 121 pm, B ≈ 0.5 at 175 pm) still binds an
  O₂···O₂ contact by ≈ 35–45 kJ/mol, and the π penalty only moves the
  contact outwards. N₂ clusters are gone (N4 1 on one seed, 0 elsewhere).
