# Reaction tests for a conservative surface (task 5.40)

Realism-expansion task 5.40, after the maintainer decision of 2026-11-30 to
go conservative (G38). Under `leps-cons` (force = −∇E, barriers on their
references, [physics-leps-cons.md](physics-leps-cons.md)) T5, T9, T24 and
T29 fail because their windows are too short and cold for barrier-limited
chemistry, while `baseline` passes them through the old 3D-LEPS block's
non-gradient force. This page lists the tests that lean on the old block,
gives the proposed `definition` Threshold_Updates with their derivations
and sources, the measurements under `baseline`, `leps-cons`,
`baseline-pre-b` and the `baseline+leps-block=off` diagnostic, and the
cost. **None is approved**; the rows are in `UPGRADE_TODO.md` "Proposed
Threshold Updates".

Short version: T5 passes under all three presets. T9 fails under
`leps-cons` because its F–H–H surface traps F on H₂ (G50). T24 and T29
fail under every preset: the kernel converts H₂ + O₂ and H₂ + Cl₂ at
1500 K without any radical (G49), and under `leps-cons` the Cl–H–H well
(G50) also stops the Cl chain. These are kernel faults that the
definitions are meant to expose; they are not problems with the test
conditions.

## Which tests lean on the old block

Full Validation_Suite with SEEDS under `baseline`, `leps-cons` and
`baseline+leps-block=off` (`.check/t540/survey3-baseline.json`,
`survey3-leps-cons.json`, `survey-baseline_leps-block_off.json`; compared
by `.check/t540/compare.mjs` and `metrics.mjs`). Outcome or metric changes:

| Test | `baseline` | `leps-cons` | `leps-block=off` | Disposition |
|---|---|---|---|---|
| T5 (gate) | ✓ oh=13 oo=1; seeds 5/6 | ✗ oh=2 oo=3; seeds 0/6 | ✗ oh=0 oo=3; seeds 0/6 | redefined (below) |
| T9 (gate) | ✓ HF=2 FF=0; seeds 4/6 | ✗ HF=0 FF=4; seeds 1/6 | ✗ HF=0 FF=4; seeds 0/6 | redefined (below) |
| T24 | ✗ H₂O `knallgas` 5,5,1,4,5,4, `knallgas_3d_ign` 29–38 | ✗ 0–1, 0–2 | ✗ 0–1, 0–1 | redefined (below) |
| T29 | ✓ HCl 43–52 (6/6) | ✗ 8–21 (0/6) | ✗ 2–12 (0/6) | redefined (below) |
| T21 | ✗ oh_bonds=13 (needs 8); seeds 1/6 | ✗ 2; 0/6 | ✗ 0; 0/6 | retired (below) |
| T32 | ✗ seeds 4/6 (diff 0.24–0.55) | ✗ 0/6 (−0.23–0.27) | ✗ 2/6 | no change (below) |
| T19 | ✓ nao_bonds=2 | ✓ 1 | ✗ 0 | no change: passes under `leps-cons` (needs ≥ 1) |
| T17 | ✓ co=5 oh=3 | ✓ co=7 oh=7 | ✓ co=7 oh=7 | no change: passes everywhere |
| T27 | ✗ oh_h2 28.00 kJ/mol | ✓ 20.45 | ✗ 28.00 | no change: the barrier target the switch was made for |

Same outcome and the same metric under the three configs: T1–T4, T6–T8,
T10, T11, T12, T15, T16, T18, T20, T23, T26, T30, T31, T35, T36, T39–T47,
T66, T67, P1–P4, BOND_AUDIT. Same outcome, metric within seed noise: T13
(d_final 198.6 → 203.4 pm), T28 (one seed's CH₄ 21 → 22), T33 (survivors
of one seed 18 → 16, one 21 → 19) and T34 (O₃ counts ±1). So T12
(oo_broken=0) and T33 do not depend on the block, as task 5.35
suspected. T14, T37 and T38 (argon only, no H–X–Y triad for the block to
act on) ran in the `leps-block=off` survey only: T14 ✓, T37 ✗, T38 ✗, the
outcomes the `UPGRADE_TODO.md` status table gives under `baseline`.

Tests not redefined:

- **T32** (CaF₂ precipitate vs NaCl control). Under `baseline` 4 of 6
  seeds pass; under `leps-cons` none does, and under `leps-block=off` 2.
  The old block's non-gradient force also acts on F⁻/Cl⁻ ions next to a
  water H–O (task 5.35), so the `baseline` seeds pass on unphysical work
  on a non-reactive system and cannot serve as the reference. The
  definition (f_CaF − f_NaCl ≥ 0.3 on every seed, Req 15.4) is a
  solubility contrast that does not depend on reaction kinetics, and its
  failures come from the ion model (G46: ions bond through neutral
  covalent Morse rows; G16 history). **No change proposed.**
- **T19, T17, T27, T12, T33**: no change (table above).

## Kernel findings that the definitions expose

- **G49** ([physics-gaps.md](physics-gaps.md)): at 1500 K without any
  ignition every preset turns H₂ + O₂ into H₂O₂ (and H₂O, HO₂, HO₄) and
  H₂ + Cl₂ into HCl pairs, where real gas forms no radical in the window
  (≤ 2·10⁻³ initiations over six seeds, `thermal.out`). The no-ignition
  blocks of T24 (`knallgas_3d_ign`) and T29 fail under every preset for
  this reason.
- **G50** (new, [physics-gaps.md](physics-gaps.md)): the `leps-cons`
  F–H–H and Cl–H–H surfaces have a well after the barrier, 15.9 and
  45.6 kJ/mol below HX + H (`.check/t540/wells.out`); `baseline` and
  `baseline-pre-b` have none (≤ 0.8). Under `leps-cons` the F and Cl atoms
  stay on H₂ as H₂F / H₂Cl / HCl₂ complexes, so T9 forms 3 HF over six
  seeds (floor 8) and T29 82 HCl (floor 155). This is the main obstacle
  to folding `leps-cons` (task 5.36) under the proposed T9.

Code: `scripts/validate/tests/reactionDefs.js` (definitions),
`reactionYield.js` (expectation, floor, check, approval switch),
`baselineProposed.js` (T5, T9), `experimentsT24Proposed.js` (T24),
`phaseA1.js` (T29); mechanisms in `scripts/validate/rates/`. Logs and
probe tables: `.check/t540/`.

## Method

Each proposal is a laser-photolysis experiment in a heated gas, the way the
cited rate constants were measured (flash photolysis in a shock tube,
Kumaran, Lim & Michael 1994; the Baulch et al. 2005 H₂/O₂ evaluation):

1. **Ignition.** A photon in the measured absorption band of the halogen or
   O₂ at the scene's spark frame (existing `Spark`/`Photolysis` kinds, the
   energy set by the `photon` run setting where it changes). The radical
   count just after it is the mechanism start.
2. **Conditions.** Bath temperature and window are run settings (matrix
   `bath`, `frames`); no scene, preset or kernel change. The `knallgas`
   scene, seed 11 and T4 are unchanged.
3. **Expected count.** `rates/mechanism.js` `integrate` solves the
   mass-action equations of the cited elementary steps
   (`rates/sourcedMechanisms.js`) for molecule counts in the scene volume
   at the bath temperature over the window. The expected product over the
   six seeds +0..+5 is λ = 6 × the per-seed count.
4. **Pass.** Product molecules (fragments from the Matrix_Row `products`,
   not bonds) summed over the six seeds ≥ the floor F = largest f with
   P(N < f | λ) ≤ 1 % (`poissonFloor`). A kernel whose kinetics match the
   mechanism fails with probability ≤ 1 %. The metrics also give the count
   per seed, λ with its 95 % Poisson range, the yield ratio Σ/λ and the
   product per photolysed molecule.
5. **No-ignition check** (gating only where the old block reacts without
   ignition at the new conditions, as T4 does for `knallgas` at 298 K;
   `control: 'gate'`): the same run without ignition must keep every
   reactant molecule on every seed. The expected thermal initiations are
   ≤ 2·10⁻³ over six seeds (below), so the 99 % Poisson upper bound of the
   loss is 0. Where the old block adds no thermal reaction (`knallgas`:
   `baseline` and `baseline+leps-block=off` lose reactants on the same
   seeds with the same products) the block runs for the record only
   (`control: 'report'`).
6. **Approval.** Each definition applies only while its row (Key
   `definition`, New = the window in frames) is in "Approved Threshold
   Updates", read with `parseApprovals` as task 5.39 did for T44.
   `node scripts/validate.js <ids> --config <preset> --proposed` applies
   the proposed definitions for measurement; a default run never does.

## Sources

| Step or quantity | Value used | Source |
|---|---|---|
| Cl + H₂ → HCl + H | 3.87·10⁻¹² (T/298)^1.58 e^(−13386/RT) cm³ s⁻¹, 296–3000 K | Kumaran, Lim & Michael, J. Chem. Phys. 101, 9487 (1994), NIST 1994KUM/LIM9487-9498:3 |
| H + Cl₂ → HCl + Cl | 1.43·10⁻¹⁰ e^(−4906/RT), 250–730 K (extrapolated) | Baulch, Duxbury, Grant & Montague, J. Phys. Chem. Ref. Data 10 (1981), NIST 1981BAU/DUX:82 |
| H + HCl → H₂ + Cl | 2.41·10⁻¹² (T/298)^1.44 e^(−10310/RT), 200–1200 K | Adusei & Fontijn, Symp. Combust. 25, 801 (1994), NIST 1994ADU/FON801-808:3 |
| Cl + Cl + M → Cl₂ | 6.15·10⁻³⁴ e^(+7533/RT) cm⁶ s⁻¹, M = Ar, 195–520 K (extrapolated) | Baulch et al. 1981, NIST 1981BAU/DUX:130 |
| Cl₂ + M → 2 Cl + M | 3.85·10⁻¹¹ e^(−196222/RT), M = Ar, 1550–2800 K | Baulch et al. 1981, NIST 1981BAU/DUX:81 |
| F + H₂ → HF + H | 1.1·10⁻¹⁰ e^(−3742/RT), 190–380 K | Atkinson et al. (IUPAC), Atmos. Chem. Phys. 7, 981 (2007), NIST 2007ATK/BAU981-1191:7 |
| H + F₂ → HF + F | 1.4·10⁻¹¹ (T/298)^1.4 e^(−5546/RT), 225–2000 K | Cohen & Westberg, J. Phys. Chem. Ref. Data 12, 531 (1983), NIST 1983COH/WES531:37 |
| F + F + M → F₂ | 6.09·10⁻³⁴, M = He, 298 K | Ultee, Chem. Phys. Lett. 46, 366 (1977), NIST 1977ULT366-367:1 |
| H₂/O₂ radical steps (O + H₂, OH + H₂, H + O₂, O + OH, OH + OH, O + O + M, H + O₂ + M, H + OH + M, HO₂ + H, HO₂ + OH) | as in `sourcedMechanisms.js` | Baulch et al., J. Phys. Chem. Ref. Data 34, 757 (2005) and 21, 411 (1992), via the FFCM-1 trial-rate table (Smith, Tao & Wang, Stanford 2016) |
| H₂ + O₂ → H + HO₂ bound | k ≤ k_hard-sphere(d = 400 pm) · e^(−225 kJ/RT) | ΔrH = 230.3 kJ/mol from ΔfH(H) 218.0 and ΔfH(HO₂) 12.3 kJ/mol (ATcT); 225 and d = 400 pm only enlarge the bound |
| Cl₂ photolysis | 360 kJ/mol ≈ 332 nm (scene `h2_cl2`, task 3.7), at the maximum of the Cl₂ continuum near 330 nm | Maric, Burrows, Meller & Moortgat, J. Photochem. Photobiol. A 70, 205 (1993) (200–550 nm at 298 K) |
| F₂ photolysis | 420 kJ/mol ≈ 285 nm, inside the F₂ continuum near 300 nm | Levelt, Eikema, Stolte, Hogervorst & Ubachs, Chem. Phys. Lett. 210, 307 (1993) (`.check/t540/ref/F2-CPL.pdf`) |
| O₂ photolysis | 600 kJ/mol ≈ 199 nm (scenes `knallgas`, `knallgas_3d_ign`), above the dissociation threshold | D₀(O₂) = 493.6 kJ/mol (ATcT) ↔ 242 nm |

The 1981 Baulch H + Cl₂ and Cl + Cl + M forms and Adusei & Fontijn are used
above their stated ranges at 1500 K; the `range` field of each step says so.

Thermal (no-ignition) expectation, `.check/t540/thermal.mjs` →
`thermal.out`: H₂ + O₂ → H + HO₂ ≤ 2.0·10⁻⁴ initiations over six
`knallgas` seeds and ≤ 1.6·10⁻³ over six `knallgas_3d_ign` seeds (60 ps,
1500 K); Cl₂ + M → 2 Cl + M 5.1·10⁻⁴ over six `h2_cl2` seeds (30 ps,
1500 K). The four-centre H₂ + X₂ → 2 HX path is not the thermal mechanism
(Sullivan, J. Chem. Phys. 46, 73 (1967), for H₂ + I₂).

## Proposals

Window W in frames after the ignition (1.5 fs per frame); λ and F are for
the sum over seeds +0..+5.

| Test | Old definition | Proposed definition | λ (95 %) | Floor F | No-ignition check |
|---|---|---|---|---|---|
| T5 (gate) | `knallgas 3000 --spark --reaction`, seed 11, 298 K: O–H bonds ≥ 4, O–O bonds ≤ 2 | `knallgas`, photon spark at frame 10 (all 4 O₂ photolysed), **1500 K**, W = 40000 (60 ps), seeds 11–16 (`--seed`, multi-run case): Σ H₂O ≥ F | 12.1 (6–19) | 5 | no: without ignition the old block reacts no more than the kernel without it (`baseline` and `baseline+leps-block=off` lose reactants on the same 2 seeds) |
| T9 (gate) | `h2_f2 500 --spark --bonds`, seed 11, 298 K, photon 250 kJ/mol: H–F bonds ≥ 2, F–F bonds ≤ 2 | `h2_f2`, photon spark at frame 40 at **420 kJ/mol** (285 nm; kicks every F₂), 298 K, γ 0.05, W = 6000 (9 ps), seeds 11–16: Σ HF ≥ F | 16.0 (9–24) | 8 | no: no preset reacts at 298 K without ignition |
| T24 (target) | `knallgas`, `knallgas_3d_ign`, 298 K, W = 3000: H₂O ≥ 50 % of min(H/2, O) on every seed | both scenes at **1500 K**, W = 40000 (60 ps), seeds +0..+5: per scene Σ H₂O ≥ F; no-ignition check gating for `knallgas_3d_ign`, reported for `knallgas`; `<scene>.pass` per scene | 12.1 (6–19) / 19.2 (11–28) | 5 / 10 | `knallgas_3d_ign` gating: `baseline` seed +3 forms 51 H₂O and `baseline-pre-b` seeds +0, +3 47 and 28 without ignition, `leps-block=off` ≤ 5; `knallgas` reported (see Method 5) |
| T29 (target) | `h2_cl2`, 1500 K, Photolysis of 8 Cl₂ at frame 10, 20000 frames in all: HCl ≥ 32 on every seed | W = 20000 (30 ps) after the same Photolysis, seeds +0..+5: Σ HCl ≥ F (chain length = HCl per photolysed Cl₂ reported), and the no-ignition check; `cl_h2`/`h_cl2` barriers still reported | 185.9 (160–213) | 155 | gating: `baseline` forms 46–50 HCl per seed in 30 ps without photolysis, `leps-block=off` 2–8 |
| T21 (target) | `knallgas 3000 --spark`, 298 K: O–H bonds = 8; also in the seed sweep | **removed** (row New = `0`) from the Validation_Suite and the seed sweep; the `knallgas` water yield is the proposed T5 | — | — | — |

T21 asks for full conversion (8 of 8 H₂O). The H₂/O₂ mechanism gives
2.9 H₂O per seed after 120 ps at 1500 K and 4.3 after 500 ps
(`.check/t540/est3.mjs`, `est2.out`), and every preset levels off by 60 ps
(`leps-cons` 20 → 22 H₂O over six seeds from 60 to 120 ps, `baseline`
38 → 38, `p-k120.tsv`), so no affordable window gives a fair full-conversion
test.

Why these conditions:

- **1500 K** for H₂/O₂ and H₂/Cl₂ is inside the range of the shock-tube
  photolysis measurements behind the rate constants (Cl + H₂: 296–3000 K),
  and gives the barrier-limited steps a fair number of attempts in a
  window the suite can afford: per O atom, O + H₂ (k = 2.8·10⁻¹² cm³ s⁻¹
  at 1500 K) at the `knallgas` H₂ density takes 78 ps on average, so a
  60 ps window lets about half the O atoms react (λ = 2.0 H₂O per seed).
  At 298 K the cited k is 3·10⁵ times smaller (9·10⁻¹⁸ cm³ s⁻¹), and for
  the 44 kJ/mol kernel barrier exp(−E/RT) falls from 0.029 to 1.9·10⁻⁸, so
  no affordable window gives a count.
- **H₂/F₂ at 298 K**: F + H₂ (5.9 kJ/mol) is fast at room temperature; the
  F₂ photolysis band sets the photon energy. The old 0.75 ps window gives
  λ = 3.8 over six seeds (floor 0); 9 ps gives 16.0. A weaker bath (γ 0.005)
  was tried and rejected: without ignition every preset forms 7–36 HF over
  six seeds at 298 K while the scene heats to 350–2500 K
  (`.check/t540/p-f2g0.tsv`, G49), so no definition can discriminate
  there.
- **Sum over seeds, not every seed**: per seed the expected counts are 2–3
  molecules for the small scenes, whose 1 % Poisson floor is 0, so a
  per-seed floor tests nothing. The six-seed sum keeps a 1 % false-fail
  rate. Req 12 and 13 allow this change by approved update; the per-seed
  counts stay in the metrics (Req 8.3).
- **`knallgas` in T24**: kept, with the same run as T5 plus the
  no-ignition block for the record, so T24 stays the Phase A water test on
  both scenes and `knallgas.pass` is the "redefined T24 `knallgas`" that
  task 5.36 and checkpoint 6 ask for. Its control does not gate because
  the H₂O₂ it shows is G49, the same with and without the old block.
- **Not changed**: no scene, scene variant, preset or kernel code. The
  conditions are run settings (bath, frames, seed, photon), so `knallgas`,
  its seed 11 and T4 are untouched, no start-hash cell is added
  (`capture-start.js --check` exits 0: 4946 cells identical, 62 allowed
  `baseline` changes, 8 load rejections unchanged), and T22/T25 (water and
  `knallgas_3d` frame budgets) measure scenes these definitions do not
  touch.

What each definition no longer does: T5 and T9 no longer count bonds
(O–O ≤ 2 or F–F ≤ 2: at 1500 K the mechanism re-forms 1.7 O₂ per seed by
O + O + M, so an O–O ceiling is not a physical expectation), and T5/T9
leave the seed sweep (SEEDS keeps T4; the new T5 and T9 cover seeds
+0..+5 themselves).

## Measurements

Validation_Suite runs of the coded definitions under `--proposed`
(`node scripts/validate.js T5 T9 --config <preset> --proposed` and
`T24 T29`; `.check/t540/prop-t5t9-<preset>.{out,json}`,
`prop-t24t29-<preset>.{out,json}`, table by `.check/t540/table.mjs` →
`table.out`). The probe sweeps of the same cells (`p-k60.tsv`,
`p-k3d.tsv`, `p-cl2.tsv`, `p-f2.tsv`, `p-f2c.tsv`) give identical counts.
Σ over seeds +0..+5; λ is the mechanism expectation.

| Test | Scene | Preset | Product per seed (Σ) | Floor (λ) | Σ/λ | No-ignition block: reactants intact; product per seed (Σ) | Pass |
|---|---|---|---|---|---|---|---|
| T5 | knallgas | `baseline` | H₂O 6,8,6,6,6,6 (38) | 5 (12.1) | 3.13 | none | ✓ |
| T5 | knallgas | `leps-cons` | 4,6,2,2,2,4 (20) | 5 (12.1) | 1.65 | none | ✓ |
| T5 | knallgas | `baseline-pre-b` | 8,4,6,6,6,6 (36) | 5 (12.1) | 2.97 | none | ✓ |
| T5 | knallgas | `leps-block=off` | 1,4,2,0,4,2 (13) | 5 (12.1) | 1.07 | none | ✓ |
| T9 | h2_f2 | `baseline` | HF 7,6,6,6,6,8 (39) | 8 (16.0) | 2.43 | none | ✓ |
| T9 | h2_f2 | `leps-cons` | 0,2,0,0,1,0 (3); H₂F 2–3 per seed | 8 (16.0) | 0.19 | none | ✗ |
| T9 | h2_f2 | `baseline-pre-b` | 4,8,6,6,6,4 (34) | 8 (16.0) | 2.12 | none | ✓ |
| T9 | h2_f2 | `leps-block=off` | 0,0,0,0,0,0 (0) | 8 (16.0) | 0 | none | ✗ |
| T24 | knallgas | `baseline` | H₂O 6,8,6,6,6,6 (38) | 5 (12.1) | 3.13 | 4/6 reported; H₂O 0 | ✓ scene |
| T24 | knallgas | `leps-cons` | 4,6,2,2,2,4 (20) | 5 (12.1) | 1.65 | 1/6 reported (H₂O₂ 1–2); H₂O 0 | ✓ scene |
| T24 | knallgas | `baseline-pre-b` | 8,4,6,6,6,6 (36) | 5 (12.1) | 2.97 | 3/6 reported; H₂O 0,0,2,0,0,0 (2) | ✓ scene |
| T24 | knallgas | `leps-block=off` | 1,4,2,0,4,2 (13) | 5 (12.1) | 1.07 | 4/6 reported; H₂O 0 | ✓ scene |
| T24 | knallgas_3d_ign | `baseline` | 56,58,49,60,54,54 (331) | 10 (19.2) | 17.2 | **0/6**; H₂O 0,0,2,51,0,0 (53) | ✗ (T24 ✗) |
| T24 | knallgas_3d_ign | `leps-cons` | 15,11,8,10,8,18 (70) | 10 (19.2) | 3.64 | **0/6**; 0,3,4,2,7,3 (19) | ✗ (T24 ✗) |
| T24 | knallgas_3d_ign | `baseline-pre-b` | 46,47,52,52,57,56 (310) | 10 (19.2) | 16.1 | **0/6**; 47,0,0,28,0,0 (75) | ✗ (T24 ✗) |
| T24 | knallgas_3d_ign | `leps-block=off` | 12,6,12,14,6,8 (58) | 10 (19.2) | 3.02 | **0/6**; 0,0,4,5,0,0 (9) | ✗ (T24 ✗) |
| T29 | h2_cl2 | `baseline` | HCl 52,46,50,43,47,52 (290) | 155 (185.9) | 1.56 | **0/6**; HCl 50,46,49,49,46,50 (290) | ✗ |
| T29 | h2_cl2 | `leps-cons` | 15,8,20,10,21,8 (82) | 155 (185.9) | 0.44 | **0/6**; 6,18,2,12,16,8 (62) | ✗ |
| T29 | h2_cl2 | `baseline-pre-b` | 40,48,44,50,46,44 (272) | 155 (185.9) | 1.46 | **0/6**; 38,50,47,44,50,44 (273) | ✗ |
| T29 | h2_cl2 | `leps-block=off` | 12,2,6,12,12,2 (46) | 155 (185.9) | 0.25 | **0/6**; 4,6,4,4,8,2 (28) | ✗ |

Pass count per preset (of T5, T9, T24, T29): `baseline` 2 (T5, T9),
`leps-cons` 1 (T5), `baseline-pre-b` 2 (T5, T9); T24 `knallgas` passes
under all three. Under `baseline` T29 makes as much HCl without photolysis
as with it (290 and 290): the old block's thermal reaction, not the chain,
gives the yield.

Discrimination (each definition must fail a physically wrong kernel):

| Test | No-reaction control | Wrong product | Thermal reaction without ignition |
|---|---|---|---|
| T5 | no-ignition runs form 0, 0, 2 H₂O over six seeds (`baseline`, `leps-cons`, `baseline-pre-b`; `p-k60.tsv`) → fail ✓ | O₂ lost to O₄–O₁₄ clusters, no H₂O → fails (unit test); H₂O₂ is not counted | not the old block here (Method 5) |
| T9 | no-ignition at 298 K: 0 HF on every preset (`p-f2.tsv`) → fail ✓; `leps-block=off` 0 HF → fail ✓ | `leps-cons` H₂F complexes (G50): 3 < 8 → fail ✓; H₂F, F₂ left do not count | none at 298 K |
| T24 | no-ignition `knallgas` H₂O 0–2 → would fail the yield ✓ | the 298 K `leps-cons` runs (O₂ to O₄–O₁₄, H₂O 0–2 per seed, survey3) → Σ < floor ✓ | `knallgas_3d_ign` no-ignition yield ≥ floor under `baseline`, `baseline-pre-b`, `leps-cons`, so the yield alone does not discriminate; the gating reactant check fails them ✓ (and also `leps-block=off`, G49) |
| T29 | `leps-block=off` 46 < 155 → fail ✓ | `leps-cons` H₂Cl/HCl₂ complexes (G50) → 82 < 155 ✓ | `baseline`, `baseline-pre-b` no-ignition HCl ≥ floor; the reactant check fails them ✓ |

## Cost

Wall and CPU time on the 12-core host, idle apart from the run
(`/usr/bin/time -p`, 2026-11-30):

| Run | Current definitions | Proposed (`--proposed`) | Change |
|---|---|---|---|
| `validate.js T24 T29 --config baseline` | 83 s wall, 428 CPU-s | 363 s wall, 2704 CPU-s | +280 s wall, +2276 CPU-s |
| `validate.js T5 T9 --config baseline` | 1.4 s, 0.7 CPU-s | 9.8 s, 54.7 CPU-s | +8.4 s, +54 CPU-s |
| `validate.js --gates-only` | 196.8 s, 194 CPU-s | 193.8 s, 246 CPU-s | no wall change (P3/P4 dominate), +52 CPU-s |
| T21 retirement | 1 cell, ≈ 1 CPU-s | 0 | −1 CPU-s |

Per cell (CPU, `.check/t540/cost-cells.out`): `knallgas` 40000 frames
≈ 11 s, `knallgas_3d_ign` 40000 frames ≈ 200 s, `h2_cl2` 20000 frames
≈ 90 s, `h2_f2` 6000 frames 0.8 s. The full `node scripts/validate.js`
(about 75 min) gains at most the isolated +290 s, ≈ +6.4 % (less where the
long cells overlap other work), within the 10 % aim. T24's 12
`knallgas_3d_ign` cells are most of it. T22/T25 are unchanged (no scene
touched).

## Approval

Each row in `UPGRADE_TODO.md` "Proposed Threshold Updates" applies once it
is moved to "Approved Threshold Updates" with its New number (T5 `40000`,
T9 `6000`, T24 `40000`, T29 `20000`, T21 `0`). The rows are independent:
T5 alone gives task 5.36 its gate; T24 adds the `knallgas_3d_ign` and
no-ignition checks that G49 fails today; T9 and T29 fail under
`leps-cons` until G50 is fixed.
