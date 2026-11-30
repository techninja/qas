# QAS Physics Engine — Reference

Single reference for the physics architecture, parameter derivations, and
implementation roadmap. Sections are linked from `UPGRADE_TODO.md` and inline
code comments. Source material: UFF (Rappé 1992), ReaxFF (van Duin 2001),
BAOAB (Leimkuhler & Matthews 2013), STO-3G (Hehre 1969).

---

## Unit System

All physics operates in **(pm, fs, u, kJ/mol)**. The conversion identity is exact:

```
1 u · (pm/fs)² = 1.0000 kJ/mol
```

Consequences:

- Force (kJ/mol/pm) / mass (u) = acceleration (pm/fs²) — no conversion factor
- `R = 0.0083144626 kJ/(mol·K)`
- At 298 K: `v_rms(¹H) = √(RT/m) = √(2.479/1.008) = 1.568 pm/fs`
- `SimState.pxPerPm = 0.56` is the only px↔pm boundary; all physics is unit-clean

`eV → kJ/mol`: multiply by `96.485`.

---

## Thermostat — BAOAB Langevin

Replaces the current jitter+drag approximation. Solves the Langevin SDE:

```
m·dv = F·dt − γm·v·dt + √(2γmRT)·dW
```

**BAOAB operator splitting** per substep `Δt`:

1. **B** — half velocity kick: `v += ½Δt · F/m`
2. **A** — half position drift: `x += ½Δt · v`
3. **O** — exact Ornstein-Uhlenbeck: `v = c₁·v + c₂·√(RT/m)·ξ`  where `c₁ = exp(-γΔt)`, `c₂ = √(1-c₁²)`, `ξ ~ N(0,1)`
4. **A** — second half drift: `x += ½Δt · v`
5. **B** — recompute forces, second half kick: `v += ½Δt · F/m`

**Parameters:**

- `Δt = 0.25 fs`, `N_sub = 6–8` substeps/frame → 1.5–2.0 fs physical time/frame
- Stability limit: `ω_max · Δt < 2`. Stiffest mode is O-H stretch at `ω ≈ 0.69 rad/fs` → `ω·Δt = 0.17 ✓`
- Inner wall clamp: cap Morse exponent at `u = min(1.15, α(r₀-r))` → guarantees `ω_inst·Δt ≤ 0.62` unconditionally

**Friction coefficient γ choices:**

| γ (fs⁻¹) | τ_relax | H₂O bend Q-factor | Regime |
|---|---|---|---|
| 0.001 | 1000 fs | 300 | Weakly coupled gas (OpenMM default) |
| **0.005** | 200 fs | 60 | **QAS default — visible ringing, responsive bath** |
| 0.015 | 67 fs | 20 | Dense liquid / fast heat dissipation |
| 0.601 | 1.7 fs | 0.5 | Critical damping (suppresses bending) |

H₂O bending mode: `ν₂ = 1595 cm⁻¹ → T_bend = 20.9 fs → ω₂ = 0.300 rad/fs`.
At `γ = 0.005`: `ζ_damp = 0.0083`, frequency shift `Δω/ω = −3.5×10⁻⁵` — negligible.

**RNG:** Xorshift64 + Box-Muller, zero external dependencies, correct for Wasm.

---

## Bond Order — Continuous BO(r)

Replaces the discrete geometric bond-snap gate. Continuous bond order per pair:

```
BO_ij(r) = 1                              if r ≤ r₀
           exp(-α_bo · ((r-r₀)/r₀)²)     if r₀ < r < 2.4·r₀    α_bo = 3.5
           0                              if r ≥ 2.4·r₀
```

`BO_ij = 0` strictly when `max_valency_i = 0 OR max_valency_j = 0` (noble gases).

**Dual-layer architecture — Wasm forces vs JS bonds[]:**

- **Wasm substep loop**: forces use continuous `BO_ij(r)` only. No discrete bond list read or mutated during the 6–8 substeps. Smooth PES, zero energy drift.
- **JS frame sync** (once per frame, after substeps): project `BO_ij` → `SimState.bonds[]` with Schmitt-trigger hysteresis:
  - Latch **on**: `BO_ij > 0.55` → add to bonds[], solid line render, BFS molecule detection
  - Latch **off**: `BO_ij < 0.25` → remove from bonds[]
  - **Transition zone** `0.15 < BO_ij ≤ 0.55`: dashed nascent/breaking bond, opacity = `clamp((BO-0.15)/0.40, 0, 1)`. Include in EHT cluster graph so reacting molecules share a Hamiltonian during exchange.

---

## Pairwise Forces

### Morse — split Pauli/covalent

The Morse force is split so noble gases never feel covalent attraction:

```
F_pair(r) = 2α·De·exp(-2α(r-r₀))          ← Pauli repulsion (always active)
          − BO_ij · 2α·De·exp(-α(r-r₀))   ← covalent attraction (0 for Ar)
          + (1-BO_ij) · F_LJ_UFF(r)        ← vdW dispersion
```

The old `bo.max(0.05)` floor gave Ar a `0.05 × 400 kJ/mol = 20 kJ/mol` spurious well (~8 kT at 298 K). Removed.

### Lennard-Jones (UFF 12-6)

For non-bonded pairs and noble gases, using UFF geometric mixing:

```
x_ij = √(x1_i · x1_j)      ← equilibrium distance (pm)
ε_ij = √(D1_i · D1_j)      ← well depth (kJ/mol)
F_LJ = (1-BO_ij) · (12·ε_ij/r) · (sr⁶·sr⁶ - sr⁶)    sr = x_ij/r
```

Ar: `x₁ = 386.8 pm`, `D₁ = 0.774 kJ/mol` (~0.31 kT at 298 K) → condenses below ~87 K only.

### Hard-Core Backstop

The LJ repulsion wall is force-capped at `F_MAX = 150 kJ/mol/pm`. At thermal
velocity (~1.5 pm/fs for H at 298 K) with `Δt_frame = N_sub × Δt = 1.5 fs/frame`,
two free molecules can close ~2.25 pm/frame. If they approach faster than `F_MAX`
can deflect, they overshoot the LJ wall and hit the Morse inner wall in a single
frame, injecting `~De × (eu-1)²` energy (~400 kJ/mol for O-H) as KE.

The stability analysis in the BAOAB section only covers the **bonded** stiffest
mode (O-H stretch, `ω·Δt = 0.17`). The **non-bonded collision** case is not
covered by that analysis — it requires a separate backstop.

**Hard-core overlap resolution** (applied once per frame after `apply_boundary`,
before `schmitt_sync`):

For every non-bonded pair `(i,j)` with `r < r_min = 0.65 × ½(σ_i + σ_j)`:

```
// Position correction — push apart symmetrically
push = (r_min - r) / 2
r_i -= push × n̂
r_j += push × n̂

// Elastic impulse — reflect relative velocity along normal
Δv = v_j - v_i
v_n = Δv · n̂
if v_n < 0:                          // approaching
    J = -2 × v_n / (1/m_i + 1/m_j)  // elastic collision impulse
    v_i -= J/m_i × n̂
    v_j += J/m_j × n̂
```

This is conservative (no energy injection) and O(N²) — same cost as the pairwise
force loop. The `0.65` threshold matches the existing LJ `safe` clamp so the
backstop only fires when the force cap has already failed to prevent penetration.

**What this does not fix:** if `r_min` is chosen too large it will interfere with
bond formation (two atoms approaching to form a bond will be bounced). The `0.65`
factor keeps the backstop well inside the LJ minimum (`r_min ≈ 0.73 × σ_ij`) and
outside the Morse inner wall (`r_wall ≈ r₀ - 1.15/α ≈ 0.5 × r₀ ≈ 0.33 × σ_ij`).

---

### Electrostatics

Full reference (solvers, parameters, Charge_Models, cost, references):
[physics-electrostatics.md](physics-electrostatics.md).

`baseline` (since realism-expansion task 5.27, which folded `coul-dsf` and
closed G16) uses the damped shifted force (Fennell & Gezelter 2006) on the
scene's fixed partial charges, on the 800 pm pair list:

```
E_ij = K · q_i · q_j · v(r)                   K = 138935.458 kJ·pm/(mol·e²)

v(r) = erfc(αr)/r − erfc(αR_c)/R_c
       + (erfc(αR_c)/R_c² + 2α/√π · exp(−α²R_c²)/R_c) · (r − R_c)     r < R_c
v(r) = 0                                                               r ≥ R_c

α = 0.0025 pm⁻¹,  R_c = 800 pm
```

Energy and force go to zero at R_c. BO_Graph 1-2 pairs (BO_σ > BO_ON) and
1-3 pairs get no Coulomb term, by the strict exclusion pass (G17 fix, which
also closes G37).

Other presets: `coul-ewald` (Ewald reference, α = 0.0043 pm⁻¹, ≤ 32 k
vectors per axis); the Charge_Model presets `sqe-dsf` (split-charge
equilibration, the accepted Charge_Model, not folded), `polar-1` (`sqe-dsf`
with α = 0.0005 pm⁻¹), `eeqbc-*` and the plain-QEq reference `qeq-*`, which
compute the charges each frame and add a Gaussian shielding to v(r). The
trial preset `leps-smooth` (task 5.30, keep-baseline) replaces the binary
exclusion with a smooth weight across BO_ON
([physics-leps-smooth.md](physics-leps-smooth.md)).

`baseline-pre-b` and `legacy-40a8639` keep the old softened term
F = K·q_i·q_j / ((r² + 400)·r), E = K·q_i·q_j/800 · ln((r² + 400)/r²),
which falls off as 1/r³ (G16). An earlier version of this section gave it as
F = −K·q_i·q_j/(r² + 400), which never matched the code.

---

## ReaxFF Overcoordination Penalty

For each atom `i` with max valency `V_i`, total coordination `BO_i = Σ_j BO_ij`,
overcoordination excess `Δ_i = max(0, BO_i - V_i)`:

```
V_over(Δ_i) = k_over_i · Δ_i² / (1 + c_sat_i · Δ_i)

dV/dΔ_i = k_over_i · Δ_i · (2 + c_sat_i·Δ_i) / (1 + c_sat_i·Δ_i)²
```

The Padé form avoids the LAMMPS denominator singularity (`Δ + V + 1e-8 → 0`) that causes `10⁶ kJ/mol/Å` force spikes.

`baseline` uses the G27 linear-onset form k·Δ²/(Δ + δ) (`overcoord_linear`)
on the tapered σ bond order. Since realism-expansion task 5.31 (`hb-intermol`
folded, G39) an H–O pair whose atoms sit in different BO_Graph fragments
(both with a 1-2 bond of their own) adds g(B) = w(x)·B to `BO_i` instead of
B: x = (B + 0.05)/(BO_ON + 0.05), w = 10x³ − 15x⁴ + 6x⁵ (C², `pair::hb_damp`),
so a hydrogen bond (B ≈ 0.03–0.07) no longer pays the overcoordination
penalty of the saturated donor H and acceptor O, and the pair counts in full
once it is a BO_Graph edge (B = BO_ON). `baseline-pre-hb` keeps the undamped
sum.

Since task 5.32 (`val-pi` folded, G41) `BO_i` also counts the π bond order
BO_π of each pair, with dBO_π/dr in the force. For an O–O pair the π part is
weighted by the O–O blend's double-bond fraction F = f_i·f_j (the free
valences of the `oo-blend` term), with the ∂F/∂r_ik cross terms in the force,
so H₂O₂, HO₂ and the O₃ single bonds (F = 0) carry no π valence and a bare
O₂ (F = 1) has BO_i ≈ 1.6. The same fold adds the N–N single/triple blend
(N≡N D_e 955.33 kJ/mol at 109.768 pm for an N₂ whose atoms have no other
bond), angle terms for BO_Graph fragments formed during a run, and the UFF
N_3 θ₀ 106.7° ([physics-val-pi.md](physics-val-pi.md)). `baseline-pre-val`
keeps the pre-fold terms.

**Element parameters** (from LAMMPS `ffield.reax` + UFF for noble gases):

| Element | V_i | k_over (kJ/mol) | c_sat |
|---|---|---|---|
| H | 1.0 | 506.8 | 0.0634 |
| C | 4.0 | 332.9 | 0.3450 |
| N | 3.0 | 418.4 | 0.2441 |
| O | 2.0 | 485.7 | 0.2780 |
| F | 1.0 | 520.0 | 0.0833 |
| Na | 1.0 | 140.0 | 0.3333 |
| Mg | 2.0 | 188.3 | 0.2500 |
| P | 3.0 | 439.3 | 0.2222 |
| S | 2.0 | 469.2 | 0.0992 |
| Cl | 1.0 | 380.0 | 0.1176 |
| Ar | 0.0 | 836.8 | 0.0500 |
| K | 1.0 | 125.5 | 0.3333 |
| Ca | 2.0 | 175.7 | 0.2857 |
| Fe | 3.0 | 272.0 | 0.2500 |
| Br | 1.0 | 380.0 | 0.1176 |
| I | 1.0 | 350.0 | 0.1250 |

**What overcoordination handles alone** (no LEPS needed):

- H₂O₂ → H₂O + O₂ (homolytic O-O cleavage, two-body Morse dissociation)
- HCl + NaOH → NaCl + H₂O (barrierless ionic proton transfer, Ea ≈ 0)

**What requires 3D-LEPS** (concerted bond exchange):

- Na + H₂O → NaOH + H₂ (overcoordination pushes Na off instead of ejecting H)
- 2H₂ + O₂ → 2H₂O (closed-shell, needs saddle point Ea ≈ 70 kJ/mol initiation)
- CH₄ + 2O₂ → CO₂ + 2H₂O (same — chain propagation Ea ≈ 12 kJ/mol)

---

## 3D-LEPS Exchange Surface

For concerted A + B-C → A-B + C reactions. Uses existing `BOND_TABLE` Morse params.

**Standard LEPS** (collinear, Sato 1955):

```
x_ij = exp(-α_ij · (r_ij - r0_ij))

V_M_ij = De_ij · (x² - 2x)          ← singlet Morse
V_T_ij = ½·De_ij · (x² + 2x)        ← triplet anti-Morse

Q_ij = [(1+Ks)·V_M + (1-Ks)·V_T] / [2(1+Ks)]
J_ij = [(1+Ks)·V_M - (1-Ks)·V_T] / [2(1+Ks)]

W = √(½·[(J_AB-J_BC)² + (J_BC-J_CA)² + (J_CA-J_AB)²] + ε²)   ε=1e-6

V_LEPS = Q_AB + Q_BC + Q_CA - W
```

At asymptotes (A far from B-C): `V_LEPS → V_M_BC(r_BC)` — seamlessly matches pairwise Morse.

**3D extension** — angle-dependent Sato parameter for non-collinear attack:

```
Ks(cos θ_ABC) = Ks0 - Ks_ang · (cos θ_ABC - cos θ_ts)²
```

| Central atom B | θ_ts | cos θ_ts | Ks0 | Ks_ang |
|---|---|---|---|---|
| H (s-orbital, back-attack) | 180° | −1.000 | 0.15 | 0.08 |
| O, N (sp³ lone pair) | 104.5° / 107° | −0.2505 / −0.287 | 0.18 | 0.25 |
| C (sp³ σ*) | 109.5° | −0.3333 | 0.18 | 0.25 |

**Gradient** (for force computation):

```
∂V_LEPS/∂r_ij = ∂Q_ij/∂r_ij − [(2J_ij - J_jk - J_ki) / (2W)] · ∂J_ij/∂r_ij

∂x_ij/∂r_ij = -α_ij · x_ij
```

Subtract the two-body Morse of the existing bond to get the pure 3-body perturbation:
`ΔV_LEPS = V_LEPS - Σ_bonded V_M_ij`

---

## Spin–Orbit Stabilization (preset `so-quench`)

The kernel surface is non-relativistic (HTBH38/08 REF1). Preset `so-quench`
adds E_SO = −Σ ε·S for open-shell atoms (Cl, O, F, S, C, Br, I) and OH, with
S a C² switch of the centre's added bond order (p = 0.10, q = 0.25), and
rebases each pair D_e by Δ = ε_A + ε_B − ε_AB so diatomic well depths stay
unchanged. Full barriers compare with REF2 (T66); T27/T29 read `barrier_nr_kj`
against REF1. ε values and sources, the switching function and q sweep, the
rebase, the H₂O residual, the REF1/REF2 convention, and the fold decision:
[physics-spin-orbit.md](physics-spin-orbit.md).

---

## VSEPR Angle Forces — UFF Cosine Potential

Replaces the current harmonic `½kθ(θ-θ₀)²` which has a `1/sinθ` singularity at 180°
and uses a hand-tuned global `kθ`.

**Potential** (singularity-free, operates on cos θ directly):

```
V_angle = BO_BA · BO_BC · [kθ / (2·sin²θ₀)] · (cos θ - cos θ₀)²

For linear θ₀ = 180°: V_linear = BO_BA · BO_BC · kθ · (1 + cos θ)
```

Seeded terms come from the scene layout. Since task 5.32 `baseline` also
builds terms every force call for the C, N and O centres of the BO_Graph
(BO_σ > BO_ON) that no seeded term covers, so fragments formed during a run
(O₃, formed H₂O, NH₃) are bent too: θ₀ blends from the sp³ value (O 104.5°,
N 106.7°, C 109.5°) to the UFF sp² value (O_2 120°, N_2 111.2°, C_2 120°) with
the centre's π bond order, and kθ fades in from 0 at BO_ON. Seeded N terms at
the generic 109.5° use N 106.7° (UFF N_3). Details:
[physics-val-pi.md](physics-val-pi.md).

**Forces** (zero trig calls, zero sinθ division):

```
u = (r_A - r_B) / |r_A - r_B|,   v = (r_C - r_B) / |r_C - r_B|
cos θ = u·v   (clamped to [-0.9999, 0.9999])

K_eff = BO_BA · BO_BC · (kθ / sin²θ₀) · (cos θ - cos θ₀)

F_A = -K_eff · (v - cos θ · u) / r_BA
F_C = -K_eff · (u - cos θ · v) / r_BC
F_B = -(F_A + F_C)
```

**Why the old harmonic kθ was wrong:** EHT is a one-electron theory with no
electron-electron repulsion. The 104.5° H-O-H angle comes from lone-pair/bonding-pair
repulsion on O — a many-body effect. EHT finite-differencing gives `kθ ≈ 0.37` sim
units; the correct value is ~100× larger. The hand-tuned `kθ = 37` was numerically
correct but physically unjustified.

**Analytic kθ from UFF Eq. 13** (computed once at bond formation, stored on cluster):

```
r_AC = √(r_BA² + r_BC² - 2·r_BA·r_BC·cos θ₀)        (all in Å: r_pm / 100)

β = 2779.0 / (r_BA · r_BC)                            (kJ/mol, Å units)

kθ = β · (Z*_A · Z*_C / r_AC⁵) · [3·r_BA·r_BC·sin²θ₀ - r_AC²·cos θ₀]
```

`β = 2779.0` = `664.12 kcal/mol × 4.184` (kJ/mol conversion baked in).

**UFF parameters for all 16 elements:**

| Element | UFF type | uffR1 (pm) | uffTheta0 (°) | uffX1 (pm) | uffD1 (kJ/mol) | uffZStar |
|---|---|---|---|---|---|---|
| H | H_ | 35.4 | 180.0 | 288.6 | 0.1841 | 0.712 |
| C (sp³) | C_3 | 75.7 | 109.47 | 385.1 | 0.4393 | 1.912 |
| C (sp²) | C_2 | 73.2 | 120.00 | 385.1 | 0.4393 | 1.912 |
| N (sp³) | N_3 | 70.0 | 106.70 | 366.0 | 0.2887 | 2.544 |
| O (sp³) | O_3 | 65.8 | 104.51 | 350.0 | 0.2510 | 2.300 |
| F | F_ | 66.8 | 180.00 | 336.4 | 0.2092 | 1.735 |
| Na | Na | 153.9 | 180.00 | 298.3 | 0.1255 | 1.081 |
| Mg | Mg3+2 | 142.1 | 109.47 | 302.1 | 0.4644 | 1.787 |
| P (+3) | P_3+3 | 110.1 | 93.80 | 414.7 | 1.2761 | 2.863 |
| S (+2) | S_3+2 | 106.4 | 92.10 | 403.5 | 1.1464 | 2.703 |
| Cl | Cl | 104.4 | 180.00 | 394.7 | 0.9498 | 2.348 |
| Ar | Ar4+4 | 103.2 | 90.00 | 386.8 | 0.7740 | 0.300 |
| K | K_ | 195.3 | 180.00 | 381.2 | 0.1464 | 1.165 |
| Ca | Ca6+2 | 176.1 | 90.00 | 339.9 | 0.9958 | 2.141 |
| Fe (sp³) | Fe3+2 | 127.0 | 109.47 | 291.2 | 0.0544 | 2.430 |
| Br | Br | 114.0 | 180.00 | 418.9 | 1.0502 | 2.685 |
| I | I_ | 133.0 | 180.00 | 450.0 | 1.4184 | 2.792 |

**Important:** `uffR1` and `covRadius` are separate fields. `uffR1` is used only
in the `kθ` formula. `covRadius` stays for rendering hit-boxes and bond-line offsets.
Using `covRadius` in UFF Eq. 13 inflates `kθ` by `(96/76)³ ≈ 2×` for O-H and
shrinks the stable `Δt` margin.

---

## EHT — Wiberg Bond Index (replaces Mulliken)

Current Mulliken bond orders go negative for H₂O (lone pair dominates density matrix).
Fix: use the **Löwdin Wiberg Bond Index** computed directly from the Jacobi eigenvectors
`C_L` already produced by the existing Löwdin orthogonalization step.

```
P_L[μ][ν] = Σ_k_occ  n_k · C_L[μ][k] · C_L[ν][k]     (Löwdin density matrix)

WBI_AB = Σ_{μ∈A} Σ_{ν∈B} (P_L[μ][ν])²                 (always ≥ 0)

q_A = Z_A_val - Σ_{μ∈A} P_L[μ][μ]                      (Löwdin charge)
```

Drop-in: replace the Mulliken loop in `solveEHT` with the above. Uses the same
`C_L` (Jacobi eigenvectors in the orthonormal basis) that's already computed.
No additional matrix operations.

---

## 3D Projection — PCA Plane Torque

Replaces per-atom `vz -= z * k_wall` which either crushes 3D geometry (large k)
or lets molecules flip edge-on (small k).

**Two-part replacement per connected cluster:**

**1. Per-atom z-restraint** (replaces centroid-only):

The centroid approach keeps `z_cm ≈ 0` but allows individual atoms to random-walk
in z. By ~180 frames at 298 K, atoms drift ~50 pm in z — enough that two atoms
from different molecules fall within `r₀` in 3D despite correct xy separation,
triggering the Morse inner wall. Per-atom restraint prevents this:

```
F_z_i = -m_i × (K_Z × z_i + G_Z × vz_i)
```

Critical damping condition: `G_Z = 2 × sqrt(K_Z)` (for unit mass H).
With `K_Z = 2.0`, `G_Z = 2.83`: period = 4.4 fs, fully damped in ~9 fs.

**2. Principal-plane alignment torque** (keeps H₂O face-on):

For triatomics (H₂O, O₃, CO₂):

```
w = (r₁ - r₀) × (r₂ - r₀)
n = sign(w_z) · w / (|w| + ε)      ← unit normal to molecular plane
```

For N≥4 atoms: `n` = eigenvector of smallest eigenvalue of the 3×3 mass-weighted
covariance matrix `Σ = Σ_i m_i (r_i - r̄)(r_i - r̄)ᵀ`.

Planarity factor `η = 1 - 2λ_min/(λ₁+λ₂)` — zero for tetrahedral CH₄ (no torque),
one for planar H₂O (full torque).

Torque: `τ = k_align · η · (n × ẑ)`, applied as `F_align_i = τ × (r_i - r̄)`.

This force is perpendicular to every internal position vector — **never alters bond
lengths or VSEPR angles**.

---

## STO-3G Orbital Rendering

For `createRadialGradient` canvas rendering of 2s orbital density (C, N, O, F):

```
ρ_2s(u) = (1/0.532) · (exp(-2.4·u²) - 1.38·exp(-18.5·u²))²

u = r / R_max ∈ [0, 1]
```

Key features:

- Inner core peak at `u=0`: `ρ = 0.271`
- Radial node at `u_node = 0.1414` (where `ρ = 0`)
- Outer valence maximum at `u_peak = 0.360`: `ρ = 1.000`
- Gaussian decay: `ρ(0.70) = 0.179`, `ρ(1.00) = 0.015`

For 1s orbitals (H, He): single Gaussian `ρ_1s(u) = exp(-3.0·u²)` is sufficient.

---

## Implementation Order

Each section is independent. Recommended sequence by impact/risk:

| Step | Change | Files | Risk |
|---|---|---|---|
| **A** | Wiberg bond index in `solveEHT` | `ehtSolver.js` | Low — drop-in, fixes negative bond orders |
| **B** | UFF fields in `elements.js` + analytic `kθ` + cosine angle potential | `elements.js`, `physics.js` | Medium — replaces hand-tuned `kθ=37` |
| **C** | BAOAB thermostat + defined `Δt` | `wasm-kernel/src/lib.rs`, `wasmBridge.js` | High — restructures Wasm kernel |
| **D** | Continuous `BO_ij` + ReaxFF overcoordination + dual-layer bonds | `physicsPairs.js`, `bondManager.js`, `wasmBridge.js` | High — replaces bond formation gate |
| **E** | 3D-LEPS for Na+H₂O, Knallgas, CH₄ combustion | `wasm-kernel/src/lib.rs` | High — adds 3-body surface |
| **F** | PCA plane torque | `physics.js` | Medium — replaces z soft wall |
| **G** | STO-3G splat rendering | `rendererAtoms.js` | Low — visual only |

Steps A and B can be done in JS without touching the Wasm kernel.
Steps C–E are a single Wasm kernel rewrite and should be done together.
