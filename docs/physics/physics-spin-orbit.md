# Spin–Orbit Stabilization (preset `so-quench`)

The kernel potential is non-relativistic. Its barriers and reaction energies
therefore correspond to the HTBH38/08 REF1 column, while experiments see the
spin–orbit-inclusive surface (REF2). The `so-quench` preset adds the
spin–orbit stabilization of open-shell atoms and of the OH radical so that the
full kernel barriers can be compared with REF2 (Target_Test T66). Spec:
realism-expansion Requirement 39, design D24 and Component 22. Code:
`wasm-kernel/src/physics/spin_orbit.rs`, `so_eps.rs`, `config.rs`
(`SO_QUENCH`, `SO_QUENCH_Q`), Path_Profile columns in
`wasm-kernel/src/bin/qas_sim/path.rs`.

Fold disposition: see [Fold decision](#fold-decision) at the end.

## Spin_Orbit_Stabilization ε

A free open-shell atom's lowest fine-structure level lies ε below the
degeneracy-weighted (J-averaged, non-relativistic) term energy:

```
ε = Ē − E_ground,   Ē = Σ_J (2J+1)·E_J / Σ_J (2J+1)
```

1 cm⁻¹ = 0.01196266 kJ/mol. Level energies are from the NIST Atomic Spectra
Database (ASD, ver. 5.12, Kramida, Ralchenko, Reader & NIST ASD Team), ground
term of each neutral atom. The Reference_Dataset entries `so.<X>.eps` in
`reference/realism.v1.json` carry the derivation and the query URL; the
kernel table `SO_EPS` (`so_eps.rs`) is checked against them by a unit test.

| Centre | Ground term | Levels (cm⁻¹) | ε (cm⁻¹) | ε (kJ/mol) | Source |
|---|---|---|---|---|---|
| Cl | 3p⁵ ²P° | J=3/2 0, J=1/2 882.351 | 2·882.351/6 = 294.117 | 3.5184 | [NIST ASD Cl I](https://physics.nist.gov/cgi-bin/ASD/energy1.pl?de=0&spectrum=Cl+I&units=0&format=0&output=0&page_size=15&multiplet_ordered=0&conf_out=on&term_out=on&level_out=on&j_out=on&submit=Retrieve+Data) |
| O | 2p⁴ ³P | J=2 0, J=1 158.265, J=0 226.977 | (3·158.265 + 226.977)/9 = 77.975 | 0.9328 | [NIST ASD O I](https://physics.nist.gov/cgi-bin/ASD/energy1.pl?de=0&spectrum=O+I&units=0&format=0&output=0&page_size=15&multiplet_ordered=0&conf_out=on&term_out=on&level_out=on&j_out=on&submit=Retrieve+Data) |
| F | 2p⁵ ²P° | J=3/2 0, J=1/2 404.141 | 134.714 | 1.6115 | [NIST ASD F I](https://physics.nist.gov/cgi-bin/ASD/energy1.pl?de=0&spectrum=F+I&units=0&format=0&output=0&page_size=15&multiplet_ordered=0&conf_out=on&term_out=on&level_out=on&j_out=on&submit=Retrieve+Data) |
| S | 3p⁴ ³P | J=2 0, J=1 396.056, J=0 573.596 | 195.752 | 2.3417 | [NIST ASD S I](https://physics.nist.gov/cgi-bin/ASD/energy1.pl?de=0&spectrum=S+I&units=0&format=0&output=0&page_size=15&multiplet_ordered=0&conf_out=on&term_out=on&level_out=on&j_out=on&submit=Retrieve+Data) |
| C | 2p² ³P | J=0 0, J=1 16.4167, J=2 43.4135 | (3·16.4167 + 5·43.4135)/9 = 29.591 | 0.3540 | [NIST ASD C I](https://physics.nist.gov/cgi-bin/ASD/energy1.pl?de=0&spectrum=C+I&units=0&format=0&output=0&page_size=15&multiplet_ordered=0&conf_out=on&term_out=on&level_out=on&j_out=on&submit=Retrieve+Data) |
| Br | 4p⁵ ²P° | J=3/2 0, J=1/2 3685.24 | 1228.413 | 14.6951 | [NIST ASD Br I](https://physics.nist.gov/cgi-bin/ASD/energy1.pl?de=0&spectrum=Br+I&units=0&format=0&output=0&page_size=15&multiplet_ordered=0&conf_out=on&term_out=on&level_out=on&j_out=on&submit=Retrieve+Data) |
| I | 5p⁵ ²P° | J=3/2 0, J=1/2 7602.98 | 2534.325 | 30.3173 | [NIST ASD I I](https://physics.nist.gov/cgi-bin/ASD/energy1.pl?de=0&spectrum=I+I&units=0&format=0&output=0&page_size=15&multiplet_ordered=0&conf_out=on&term_out=on&level_out=on&j_out=on&submit=Retrieve+Data) |
| OH | X ²Π (inverted) | A = −139.21 | \|A\|/2 = 69.605 | 0.8327 | Huber & Herzberg via [NIST WebBook OH](https://webbook.nist.gov/cgi/cbook.cgi?ID=C3352576&Mask=1000) (Maillard et al. 1976) |

H (²S), N (⁴S), Na (²S), and closed-shell atoms have ε = 0 and are not
centres. Uncertainty of every ε is 1e-4 kJ/mol (rounding; the level
uncertainties are below 0.01 cm⁻¹).

**OH X ²Π.** The spin–orbit constant A splits the ²Π term into ²Π₃/₂ and
²Π₁/₂ at ∓|A|/2 about the non-relativistic ²Π energy. A < 0 (inverted), so
²Π₃/₂ is lowest. Both components carry equal weight (two Λ-doublet levels
each), so the J-average is the unsplit energy and ε = |A|/2. A_v =
−139.21 − 0.275·v; v = 0 uses −139.21 cm⁻¹ at this precision.

**Consistency with HTBH38/08.** REF2 − REF1 is 0.84 kcal/mol (3.51 kJ/mol)
for Cl + H₂, 0.20 kcal/mol (0.84 kJ/mol) for OH + H₂, and 0.23 kcal/mol
(0.96 kJ/mol) for H + OH reverse (O + H₂), matching ε of the reactant centre.

## Switching function

The REF2 convention assumes the splitting is fully quenched at the
transition state. The kernel switches each centre's term off with the bond
order it has gained relative to its reference state:

```
E_SO = −Σ_i [ ε_atom(i)·S(x_atom,i) + ε_OH(i)·S(x_OH,i) ]

b_i     = Σ_j BO_ij            (the bond order the overcoordination sum uses)
b_i^H   = part of b_i to H partners
x_atom  = b_i                              (reference: free atom, b = 0)
x_OH    = |b_i^H − 1| + (b_i − b_i^H)      (O only; reference: one bond to H)

S(x) = 1                              x ≤ p
S(x) = 1 − (10u³ − 15u⁴ + 6u⁵),       u = (x − p)/(q − p),   p < x < q
S(x) = 0                              x ≥ q
```

S is C² everywhere. Forces are the exact negative gradient through
dBO_ij/dr (the path the overcoordination force uses); no extra pair loop.
|b^H − 1| has a kink at 1, but S is flat there (x ≤ p), so the force is
continuous.

- **Plateau p = 0.10** (`plateau_bo`). Keeps van der Waals contacts and the
  bond-order wobble of a vibrating OH at full ε.
- **Quench_Bond_Order q = 0.25** (`quench_bo`, `SO_QUENCH_Q`), from the
  task 3.18 Path_Profile sweep (`qas_sim --path-profile <rx> --config
  so-quench --so-quench-bo q`, p = 0.10). S‡ is the factor of the reactant
  centre state at the barrier maximum (cl_h2 Cl atom, oh_h2 O OH state,
  o_h2 O atom); "entrance min S" is the smallest S at r_AB ≥ 300 pm:

| q | cl_h2 S‡ | oh_h2 S‡ | o_h2 S‡ | entrance min S | full barriers cl / oh / o (kJ/mol) |
|---|---|---|---|---|---|
| **0.25** | 0 | 0 | 0 | 1, 1, 1 | 83.42 / 28.81 / 44.86 |
| 0.30 | 0 | 0 | 0 | 1, 1, 1 | 83.42 / 28.81 / 44.86 |
| 0.40 | 0 | 0.209 | 0.034 | 1, 1, 1 | 83.42 / 28.64 / 44.83 |
| 0.50 | 0 | 0.499 | 0.274 | 1, 1, 1 | 83.42 / 28.40 / 44.60 |

0.25 is the smallest q with S ≤ 0.01 at every T66 barrier and S ≥ 0.99 in
every entrance channel (the tapered BO_σ is 0 beyond 300 pm). Every
diatomic with a centre has BO_σ = 1 at its pair-profile minimum, within p
of its reference state.

## Well-depth rebase

The kernel's pair-table D_e are experimental and measured to the lowest
fine-structure levels of the fragments. Adding −ε·S at the free-atom
asymptote alone would deepen every dissociation limit by ε. The preset
therefore adds, for every bonding pair (A, B),

```
Δ = ε_A + ε_B − ε_AB
```

to the pair-table D_e (`spin_orbit::rebase_de`, applied in
`State::apply_pair_overrides`). ε_AB is the diatomic's own stabilization:
ε_OH for O–H, 0 otherwise (closed-shell and Σ diatomics have no
first-order splitting).

| Pair | Δ (kJ/mol) |
|---|---|
| H–Cl | 3.5184 |
| O–H | 0.9328 − 0.8327 = 0.1001 |
| O–O (O₂ X ³Σg⁻) | 2·0.9328 = 1.8656 |
| Cl–Cl | 2·3.5184 = 7.0368 |

With the rebase each diatomic keeps its well depth (Req 39.7, 39.8): the
task 3.18 `--pair-profile` check found |Δ depth| ≤ 2e-6 kJ/mol (print
rounding), and T3 (`pe_well` 487.09 kJ/mol) is unchanged under `so-quench`.

### H₂O residual

The pairwise rebase is exact for the first bond to a centre. For H₂O it
is not: the real molecule is closed-shell (no ε), while the kernel adds
Δ_OH = 0.1001 per O–H bond and the O atom's ε_O is spread over two bonds.
Per O–H bond the remaining error is

```
ε_O/2 − (ε_O − ε_OH) = 0.4664 − 0.1001 ≈ 0.37 kJ/mol
```

so H₂O sits about 0.73 kJ/mol too shallow relative to O + 2H in their
lowest levels. This is below every Reference_Tolerance (T3, T7, the water
metrics) and is accepted (design D24).

## REF1 / REF2 convention

| Quantity | Kernel value | Reference column | Test |
|---|---|---|---|
| Non-relativistic barrier | `barrier_nr_kj` (= `barrier_kj` when the term is off) | REF1 `rxn.<r>.barrier`, `conditions.spin_orbit: false` | T27 (oh_h2), T29 barrier checks (cl_h2, h_cl2) |
| Full barrier and reaction energy | `barrier_kj`, `reaction_kj` under `so-quench` | REF2 `rxn.<r>.barrier_so`, `.reaction_energy_so`, `conditions.spin_orbit: true` | T66 (oh_h2, cl_h2, o_h2) |

T27 and T29 keep their definitions under any preset because they read the
`_nr` values (Req 39.11). T66 always runs under `so-quench` (Req 39.10).
Path_Profile under the preset prints `e_so_kj` and `s_<centre>_<state>`
columns, `e_so_reactant_kj`/`e_so_product_kj`, and on the summary line
`barrier_nr_kj`, `reaction_nr_kj`, and `s_at_ts`. `barrier_nr_kj` is the
maximum of E − E_SO along the same relaxed path, minus E_R − E_SO,R.

### Shifts under `so-quench`

kJ/mol, from the Fidelity_Report `docs/fidelity/so-20261124.md`. "nr" is
`barrier_nr_kj`/`reaction_nr_kj` under `so-quench` (rebased pair table, term
subtracted); `baseline` has no term, so its full and nr values are equal.

| Reaction | `baseline` barrier | `so-quench` full | `so-quench` nr | full − nr | ε of reactant centre | Reaction: `baseline` / full / nr |
|---|---|---|---|---|---|---|
| cl_h2 | 81.12 | 83.42 | 79.90 | +3.52 | ε_Cl 3.5184 | +4.00 / +4.00 / +0.48 |
| oh_h2 | 28.00 | 28.81 | 27.98 | +0.83 | ε_OH 0.8327 | −93.30 / −92.57 / −93.40 |
| o_h2 | 44.16 | 44.86 | 44.13 | +0.72 | ε_O 0.9328 | −55.09 / −55.09 / −55.19 |

Against `baseline`, the full barrier rises by ε minus the rebase's lowering
of the nr barrier (cl_h2 +2.30 = 3.52 − 1.22: the rebased H–Cl well is 3.52
deeper, which lowers the nr transition state by 1.22). The full reaction
energies equal `baseline` for cl_h2 and o_h2, because every reactant and
product there is a diatomic plus an atom and the rebase keeps diatomic
dissociation energies. For oh_h2 the full reaction energy is 0.73 kJ/mol
above `baseline`: this is the H₂O residual (2 × 0.37) of the previous
section.

The cl_h2 and oh_h2 barrier shifts equal ε exactly. The o_h2 shift is
0.72, not 0.93, because the full and the non-relativistic maxima fall on
different points of the relaxed path, on either side of a branch jump (G38,
PE steps along the Path_Profile). At ξ = −54 pm (r_OH 148 pm, S = 0) the
full profile peaks at 44.86 = 43.92 (nr there) + 0.93. At ξ = −52 pm the
FIRE relaxation jumps to r_OH 121 pm, where the OH state is already partly
on (S_OH = 0.43, E_SO = −0.36 kJ/mol); the nr profile peaks there at
44.13. The 0.21 kJ/mol gap is a property of the stepped kernel surface,
not of the spin–orbit term, and closes with the G38 follow-up. The o_h2
reaction-energy shift is ε_O − ε_OH = +0.10 as designed.

All three T66 reactions miss REF2 because the non-relativistic kernel
barriers already miss REF1 (cl_h2 79.90 vs 32.89, oh_h2 27.98 vs 20.50,
o_h2 44.13 vs 53.85 kJ/mol; G38), and the reaction energies miss by up to
65 kJ/mol (o_h2 −55.09 vs +10.04). The spin–orbit term moves each value by
about ε and cannot close those gaps.

## Fold decision

**keep-baseline (rejected), task 3.22.** Report:
[docs/fidelity/so-20261124.md](fidelity/so-20261124.md) (`npm run fidelity --
--item so --baseline baseline --candidate so-quench --phase A`, 272 Matrix_Sweep
cells, rows in `.check/sweeps/fidelity-so-20261124T052728Z.jsonl`).

- No Realism_Gain: Fidelity_Score 1.2556 → 1.2601. The `so.cl_h2.barrier`
  error grows 122.86 % → 129.18 % (> 0.05): the correct +ε shift moves a
  barrier that is already 2.2× too high further from REF2; the oh_h2 barrier
  error also grows (31.20 % → 35.03 %). The o_h2 barrier (19.42 % →
  18.16 %), the cl_h2 nr barrier (146.65 % → 142.95 %), and the oh_h2
  reaction energy (38.51 % → 37.43 %) improve; the other metrics move by
  less than 0.1 point.
- Baseline_Tests 11/11 → 10/11: T5 (`knallgas`) fails with `oh=8 oo=3 hh=2`
  (threshold `oo<=2`; `baseline` `oh=13 oo=1 hh=2`). The trajectory differs
  from `baseline` (the term acts on every O and Cl centre and the rebase
  deepens the H–O, O–O, H–Cl, and Cl–Cl wells); the cause of the extra O–O bonds was not isolated; the T5 Seed_Sweep goes from 5/6 to 4/6. No
  Threshold_Update is approved.
- T3 unchanged (`pe_well` 487.09 kJ/mol under both). T27 fails under both
  (27.998 → 27.98, nr). T29 passes under both (cl_h2 nr barrier 81.12 →
  79.90). T66 0/3 under `so-quench`. Other Phase A Target_Tests have the same
  pass/fail under both; T22/T25 timings within budget.

`so-quench` stays selectable and `baseline` is unchanged. Re-run the `so`
report after a barrier preset fixes the non-relativistic surface (G38); the
spin–orbit term is then expected to move the barriers toward REF2, and T5
needs a check of whether its `oo` count follows the rebase or the dynamics.
