# Design Document: Realism Expansion

## Overview

This design covers Requirements 1–38 of `requirements.md`. It reuses the tooling of `.kiro/specs/physics-platform-buildout/` (KernelConfig_Presets, Matrix_Sweep, Validation_Suite registry, Fidelity_Tool, Reference_Dataset, Parity_Harness) and adds four kernel subsystems, one per phase:

1. **Phase A (experiments, Req 11–20).** A Path_Profile CLI mode, two new ignition kinds, 16 new scenes with Target_Tests T27–T41, and the G36 diagnosis. Two physics changes are planned in this phase: an OH + H₂ barrier preset that moves the chain step of `knallgas_3d` toward the sourced 20.5 kJ/mol (non-relativistic surface), and a spin–orbit preset `so-quench` (Req 39, D24) that adds the spin–orbit stabilization of open-shell atoms and OH, so that the full kernel barriers compare with the spin–orbit-inclusive HTBH38/08 REF2 values (T66).
2. **Phase B (polarity, Req 21–26).** The force defects G15, G17, G18, G19, and G37 as presets. Then an Electrostatics_Solver (bare, damped-shifted force, Ewald) that replaces the 1/r³ Coulomb (G16), and a Charge_Model (split-charge equilibration, SQE, on the BO_Graph edges with Gaussian shielding and a bond-order-dependent bond hardness, so every Charge_Fragment keeps its integer charge; maintainer decision 2026-11-24, D6). Plain QEq stays as a reference preset. Target_Tests T42–T48 and T67 (water partial RDFs).
3. **Phase C (composition, Req 27–34).** A scene-load Atom_Capacity up to 4096 atoms (D19), per-atom (Z, N, n_e), a generated Nuclide_Table and Element_Table, the Composition_API, electron transfer, a Decay_Engine on keyed Random_Streams, Particle_Transport, and an Energy_Ledger. Target_Tests T49–T53, optional T54–T55.
4. **Phase D (quantum, Req 35–37).** Harmonic ZPE and D₀ reporting, a Feynman–Hibbs tunneling preset, and a rare-event rate method for rates too slow to count. Target_Tests T56–T58 and the Secondary_Target_Test T65 (H + H₂ against quantum theory).
5. **Extras (Req 38, optional).** T59–T64 on the same Matrix_Sweep and metrics infrastructure.

Correctness properties in this document restart at **Property 1**. Test tags use `Feature: realism-expansion, Property N: <title>`. Where a property re-enables a test written for the previous spec (the `rigid_motion.rs` tests), the design says so.

### Findings from the code that shape the design

| Finding | Location | Design consequence |
|---|---|---|
| The user's error `/bin/sh: wasm-pack: command not found` at `scripts/build-wasm.js:17` matches commit `d75f5c6`, where line 17 is `execSync('wasm-pack build --target web --out-dir pkg --release', …)`. Since `7a78ee8`, line 17 is `const kernelDir = resolve(ROOT, 'wasm-kernel');`, which cannot raise that error, and the binary is spawned by absolute path with `shell: false` | `git show d75f5c6:scripts/build-wasm.js`, current `scripts/build-wasm.js` | R1 root cause is a stale copy of the script (an old checkout, worktree, or a watch session over an older tree), not the current resolver. The design adds a reproduction procedure, a shell-string guard test, the full search-path error message, and an absolute node path in the watcher command (D1). |
| `npm run watch` runs Clearstack's `startWatch`; `clearstack.spec.js` registers the `wasm` check, which runs `node scripts/build-wasm.js` through `runExtCmd`, which uses `spawn(bin, args, { shell: true })` or `execSync(cmd)` | `clearstack.spec.js:29`, `node_modules/@techninja/clearstack/lib/spec-utils-ext.js:33` | The watcher resolves `node` through `/bin/sh` and `PATH`. The build script itself must not depend on `PATH` for any toolchain binary (R1.2). |
| `build-wasm.js` resolves only `wasm-pack` and prints one line when it is missing | `scripts/build-wasm.js:18–23` | R1.1 and R1.3 need `cargo` and `rustc` resolved too, and the list of searched directories in the error. |
| `PAIR_TABLE`, `EL_TABLE`, and `EL_SYMS` are fixed at 16 elements; `N_ELEMENTS = 16` indexes the pair table as `(a·16 + b)·7` | `types.rs`, `scenes.rs`, `layout.rs`, `bin/qas_sim/output.rs` | Phase C appends 7 elements (He, Li, Be, B, Ne, Al, Si) at indices 16–22 and sets `N_ELEMENTS = 24`. Existing indices keep their meaning; 16×16 tables are remapped on load (Req 3.4). |
| The SMILES parser skips isotope digits and reads `[Na+]` as the unknown symbol `Na+`, which maps to index 0 (H) | `layout.rs::parse_smiles` | No existing scene can use charged or isotope brackets meaningfully, so extending the bracket grammar (Req 27.6) cannot change an existing scene. A test asserts that no catalog SMILES contains a bracket with a digit or a sign before the change. |
| Atom mass is per atom (`atoms[b+9]`), taken from scene data; `isotope_ch4` uses `mass: 2.0` with element H for deuterium | `scenes.rs` | Natural_Mode keeps the stored mass bit for bit (Req 3.3). Only atoms with explicit N take their mass from the Nuclide_Table. |
| Charges are fixed per atom (`atoms[b+10]`), partial (±0.33/−0.66 for water) | `scenes.rs` | Formal_Charge is a separate integer per atom. Fragment formal sums come from rounding the summed scene charges of each fragment at load (D9). |
| Coulomb: `K·qᵢqⱼ/((r² + 400)·r)` within the 800 pm pair list, energy `K·qq/(2a)·ln((r² + a)/r²)`, 1-2/1-3 excluded | `pair.rs::coulomb_force`, `forces.rs:274` | G16 is a kernel-form defect, and there is no long-range part at all. The Electrostatics_Solver replaces this term only under its presets. |
| The 1-3 exclusion pass reads the bitset while writing it and takes the first ≤ 8 excluded neighbours in pair-list order | `forces.rs:172–201` | The excluded set depends on cell-traversal order, which changes when the system moves rigidly across cell boundaries. This is the leading hypothesis for G37 (D16). |
| The LJ force is `−dE/dr` but is added with the sign of an attraction | `forces.rs:250–255` | G15 is a sign flip in one line plus the matching energy line, under `cfg.lj_sign_fix`. |
| Cells are `R_CUT` wide with a narrower last cell | `types.rs::CellList::rebuild_from` | G18: uniform cells of width `L/floor(L/R_CUT)` ≥ `R_CUT`. For boxes that are multiples of 800 pm the cell assignment and pair order are identical, so those scenes keep their hashes. |
| The thermostat seed is `frame + 1 + si·6364136223846793005 + sub·1442695040888963407` with no scene seed or stream id; the plasma break draws one number per reported bond | `integrator.rs:47–58, 167–190` | These two legacy streams stay as they are (Req 3.2). New stochastic processes use a separate counter-based Random_Stream module (D12). |
| Photon spark mode excites every matching O–O pair (`inject_photon` loops over all slot pairs and clones `st.slots`) | `bonds.rs:21–58` | On `knallgas_3d` all 32 O₂ receive 600 kJ/mol, which explains "half the O₂ breaks in the spark". A new `Ignition::Photolysis { count }` excites exactly `count` pairs (D4). |
| H–H pair table De is 432 kJ/mol, the D₀ value; the reference D_e is 458.39 kJ/mol (`bond.H-H.D`) | `pair_table.inc`, `reference/realism.v1.json` | Under `baseline`, T56 gives D₀(H₂) ≈ 432 − 26.3 = 405.7 kJ/mol and fails. Phase D re-evaluates the earlier `bt-h-h` correction on the current `baseline` (D22). |
| The LEPS Sato table covers H, C, N, O, F only; Cl has `(0, 0, 0)` | `forces.rs:357–368` | Cl + H₂ and H + Cl₂ barriers come from Morse and overcoordination terms. The Path_Profile shows this; any barrier preset for Cl is a separate candidate. |
| `MAX_ATOMS = 512` is a compile-time constant. `PAIR_WORDS = MAX_ATOMS/64` sizes five N² bitsets (`excl`, `bond_bits`, `reported`, `report_next`, `CellList.seen`); `MAX_PAIRS = MAX_ATOMS·(MAX_ATOMS−1)/2` sizes the pair buffers; `manybody.rs` puts `[0.0; MAX_ATOMS]` on the stack; `forces.rs` uses `const WORDS = MAX_ATOMS/64` | `types.rs`, `scratch.rs`, `manybody.rs:114`, `forces.rs:12, 125` | Requirement 34.2 asks for at least 1000 radioactive atoms, and macro experiments want more. Phase C replaces the constant with an Atom_Capacity chosen at scene load (limit 4096), runtime row widths, neighbour-bounded pair buffers, and row-limited clears (D19). The atom count is not used as a realism cap. |
| Matrix_Row `detail` items are `output`, `atoms` (final snapshot), and `bond_list` | `matrix/row.rs` | Diffusion, RDF averages, H-bond counts over time, and VACF spectra need a strided trajectory item `traj:<stride>` (positions, velocities, charges, composition). |

### Research findings

Every reference value below was checked against the cited source during design. Values marked *pending* have a fixed source but were not readable from the search results; the task that adds the entry reads the value from that source. No pending value may be filled from anywhere else.

| Quantity | Value | Unit | Source | Used by |
|---|---|---|---|---|
| OH + H₂ → H₂O + H classical barrier (no spin–orbit, REF1) | 4.90 kcal/mol = 20.50 | kJ/mol | HTBH38/08 database, Zheng, Zhao & Truhlar, J. Chem. Theory Comput. 5, 808 (2009); <https://comp.chem.umn.edu/db/dbs/htbh38.html> | T27 |
| OH + H₂ reaction energy (Vf − Vr = 4.90 − 21.20 kcal/mol) | −68.20 | kJ/mol | same | T27, Req 11.3 |
| H + H₂ classical barrier | 9.60 ± 0.02 kcal/mol = 40.17 ± 0.08 | kJ/mol | Peterson, Woon & Dunning, J. Chem. Phys. 100, 7410 (1994), <https://www.osti.gov/biblio/5041227>; HTBH38/08 row 9 | Req 11.2, T58 |
| Cl + H₂ → HCl + H classical barrier (REF1; REF2 with spin–orbit 8.70) | 7.86 kcal/mol = 32.89 | kJ/mol | HTBH38/08 rows 1–2 (reverse of H + HCl) | T29, T57 |
| Cl + H₂ reaction energy (7.86 − 5.70 kcal/mol) | +9.04 | kJ/mol | same | Req 11.3 |
| O + H₂ → OH + H classical barrier (reverse of H + HO) | 12.87 kcal/mol = 53.85 | kJ/mol | HTBH38/08 rows 23–24; consistent with 13.0 kcal/mol recalibrated barrier, <https://www.osti.gov/biblio/5307177> | Req 11.2 |
| H + Cl₂ → HCl + Cl Arrhenius activation energy (proxy for the classical barrier) | 1.7 ± 0.2 kcal/mol = 7.1 ± 0.8 | kJ/mol | J. Phys. Chem. A, DOI 10.1021/jp9920601 ("Kinetic Study of the Reaction of Hydrogen Atoms with Molecular Chlorine at MilliTorr Pressures") | T29 |
| OH + H₂ rate constant, 250–479 K | 4.27·10⁻¹³ (T/298)^2.406 exp(−1240/T) | cm³ molecule⁻¹ s⁻¹ | Orkin et al., J. Phys. Chem. A (2006), <https://pubmed.ncbi.nlm.nih.gov/16722712/> | scene sizing (knallgas) |
| Cl + H₂ rate constant | 2.52·10⁻¹¹ exp(−2214/T) (199–354 K, ±14 %); 1.57·10⁻¹⁶ T^1.72 exp(−1544/T) (354–2939 K, ±17 %) | cm³ molecule⁻¹ s⁻¹ | Kumaran, Lim & Michael, J. Chem. Phys. 101, 9487 (1994), <https://www.osti.gov/biblio/6818999> | T29 sizing, T57 |
| Cl + D₂ rate constant, 255–3020 K | 2.77·10⁻¹⁶ T^1.62 exp(−2162/T) (±5 %) | cm³ molecule⁻¹ s⁻¹ | same | T57 |
| KIE k(Cl + H₂)/k(Cl + D₂) at 298 K, derived from the two expressions above | 7.5 ± 1.1 | — | derived (1.496·10⁻¹⁴ / 1.995·10⁻¹⁵; uncertainty √(0.14² + 0.05²)) | T57 |
| H₂O equilibrium dipole moment μₑ | 1.8473 ± 0.0010 | D | Clough, Beers, Klein & Rothman, J. Chem. Phys. 59, 2254 (1973), <https://tf.nist.gov/general/pdf/274.pdf> | T42 |
| HF, HCl, NH₃, NaCl dipole moments | *pending* | D | NSRDS-NBS 10 (Nelson, Lide & Maryott 1967), <https://nvlpubs.nist.gov/nistpubs/Legacy/NSRDS/nbsnsrds10.pdf>; NaCl: De Leeuw, van Wachem & Dymanus, J. Chem. Phys. 53, 981 (1970) | T42 |
| Water dimer electronic binding energy | 4.99 ± 0.04 kcal/mol = 20.88 ± 0.17 | kJ/mol | Miliordos & Xantheas CCSD(T)/CBS, <https://pubmed.ncbi.nlm.nih.gov/26093555/> | T44 |
| Water dimer O···O distance | *pending* (R_e) | pm | same CCSD(T)/CBS series; the task records the R_e of the cited geometry | T44 |
| Na–O distance of hydrated Na⁺ | 243 ± 2 | pm | Mähler & Persson, Inorg. Chem. 51, 425 (2012), <https://pmc.ncbi.nlm.nih.gov/articles/PMC3250073/> | T31 |
| Na⁺ hydration number | 6 (uncertainty *pending*) | — | same (six-coordination); uncertainty from the method spread in Ohtaki & Radnai, Chem. Rev. 93, 1157 (1993) | T31 |
| NaCl rock-salt lattice constant (26 °C) | 564.02 | pm | Swanson & Fuyat, NBS Circular 539 (1953); <https://materials.springer.com/isp/crystallographic/docs/sd_1040001> | T43 |
| NaCl lattice energy | computed by Born–Haber from NIST-JANAF ΔfH(NaCl, s), ΔsubH(Na), D₀(Cl₂), IE(Na), EA(Cl) (≈ 786) | kJ/mol | NIST-JANAF tables; IE and EA as below | T43 |
| Madelung constant, rock salt | 1.747565 | — | Req 22.4 | Req 22.4 |
| O₃ r_e and θ_e | 127.17 pm, 116.8° (uncertainties *pending*) | pm, deg | Tanaka & Morino, J. Mol. Spectrosc. 33, 538 (1970), <https://ui.adsabs.harvard.edu/abs/1970JMoSp..33..538T> | T34 |
| NH₃ r(N–H), θ(H–N–H) | *pending* | pm, deg | NIST CCCBDB experimental geometry, <https://cccbdb.nist.gov/expgeom2x.asp?casno=7664417&charge=0> | T35 |
| Liquid Ar self-diffusion, 84.31 K | 2.07 ± 0.06 ·10⁻⁹ | m²/s | Corbett & Wang, J. Chem. Phys. 25, 422 (1956) | T37 |
| Liquid Ar 85 K density, g(r) first peak | *pending* | Å⁻³, pm | Yarnell et al., Phys. Rev. A 7, 2130 (1973), <https://link.aps.org/doi/10.1103/PhysRevA.7.2130> | T37 |
| Ar saturation pressure at 85 K | *pending* | bar | NIST WebBook fluid properties (Tegeler, Span & Wagner EOS) | T37 |
| Liquid water density, 298.15 K, 0.1 MPa | 997.05 | kg/m³ | IAPWS-95, Wagner & Pruß, J. Phys. Chem. Ref. Data 31, 387 (2002), DOI 10.1063/1.1461829 | T39 |
| Water g_OO first peak, self-diffusion | existing entries `water.rdf_oo_peak` (280 pm), `water.self_diffusion` | — | `reference/realism.v1.json` | T39 |
| H₂O₂ → 2 OH high-pressure-limit rate constant | *pending* | s⁻¹ | Troe, Combust. Flame 158, 594 (2011) | T33 |
| D + H₂ → HD + H rate constant, 200 K (measured, 167–346 K, ESR) | 2.42·10⁻¹²(T/298)^2.00 exp(−2700 K/T) (A ± 6 %, E_a = 22449 ± 224 J/mol) → **1.50·10⁻¹⁸ ± 0.23·10⁻¹⁸** | cm³ molecule⁻¹ s⁻¹ | Mitchell & Le Roy, J. Chem. Phys. 58, 3449 (1973), DOI 10.1063/1.1679674; expression and evaluated values from the NIST Chemical Kinetics Database, record 1973MIT/LER3449. Uncertainty: √(0.06² + (224/(R·200 K))²) = 15.6 % | T58 (gating) |
| D + H₂ → HD + H rate constant, 1000 K (measured, 655–1980 K, flash photolysis–shock tube) | 3.75·10⁻¹⁰ exp(−4980 K/T) (A ± 8 %, E_a = 41406 ± 829 J/mol) → **2.58·10⁻¹² ± 0.33·10⁻¹²** | cm³ molecule⁻¹ s⁻¹ | Michael & Fisher, J. Phys. Chem. 94, 3318 (1990); NIST record 1990MIC/FIS3318-3323:2. Uncertainty √(0.08² + (829/(R·1000 K))²) = 12.8 %. Cross-checks at 1000 K: Michael & Fisher three-parameter fit over 167–1980 K 2.13·10⁻¹², Pratt & Rogers, J. Chem. Soc. Faraday Trans. 1 72, 1589 (1976) 2.23·10⁻¹²; Michael, Su & Sutherland, J. Phys. Chem. A 108, 432 (2004) for 1166–2112 K | T58 (gating) |
| H + H₂ → H₂ + H distinguishable-atom thermal exchange rate, 200 K and 1000 K (theory) | *pending* | cm³ molecule⁻¹ s⁻¹ | Converged quantum dynamics on high-level H₃ surfaces: Mielke, Peterson, Schwenke, Garrett, Truhlar, Michael, Su & Sutherland, Phys. Rev. Lett. 91, 063201 (2003) (CCI surface, method validated against the D + H₂ data above); Lique, Honvault & Faure, J. Chem. Phys. 137, 154303 (2012) (time-independent quantum state-to-state H + H₂ rates, 10–1500 K, CCI surface; thermal value by Boltzmann sum over initial j, recorded as a `derivation`); BKMP2 surface results (Boothroyd et al., J. Chem. Phys. 104, 7139 (1996)) from Aoiz et al. as a cross-check. The entry names the surface and whether the diagonal Born–Oppenheimer barrier correction is included | T65 (secondary) |
| H + p-H₂ → o-H₂ + H conversion rate, 300–444 K (measured) | not used as a gate | cm³ molecule⁻¹ s⁻¹ | Schulz & Le Roy, J. Chem. Phys. 42, 3869 (1965) | context for D21 |
| Cl + H₂, OH + H₂, O + H₂ barriers and reaction energies with spin–orbit (REF2) | Cl + H₂: V‡ 8.70 kcal/mol = 36.40 kJ/mol, ΔE (8.70 − 5.70) = +12.55 kJ/mol; OH + H₂: V‡ 5.10 = 21.34 kJ/mol, ΔE (5.10 − 21.20) = −67.36 kJ/mol; O + H₂: V‡ 13.10 = 54.81 kJ/mol, ΔE (13.10 − 10.70) = +10.04 kJ/mol | kJ/mol | HTBH38/08 REF2 ("best estimate", spin–orbit included) rows 2, 3–4, 23–24, <https://comp.chem.umn.edu/db/dbs/htbh38.html>; uncertainty max(\|REF2 − REF1\|, 0.2 kcal/mol) as for REF1 | T66 |
| Cl ²P fine structure, Spin_Orbit_Stabilization | ²P₁/₂ at 882.3515 cm⁻¹; ε = ΔE/3 = 294.117 cm⁻¹ = 3.5184 | kJ/mol | NIST ASD, Cl I levels (ver. 5.12); REF2 − REF1 for Cl + H₂ is 0.84 kcal/mol = 3.51 kJ/mol, consistent | D24, T66 |
| O ³P fine structure, Spin_Orbit_Stabilization | ³P₁ 158.265, ³P₀ 226.977 cm⁻¹; ε = (3·158.265 + 1·226.977)/9 = 77.975 cm⁻¹ = 0.9328 | kJ/mol | NIST ASD / NIST Handbook O I levels; REF2 − REF1 for H + HO reverse is 0.23 kcal/mol = 0.96 kJ/mol, consistent | D24, T66 |
| OH X ²Π spin–orbit constant, Spin_Orbit_Stabilization | A = −139.21 cm⁻¹; ε = \|A\|/2 = 69.61 cm⁻¹ = 0.8327 | kJ/mol | Huber & Herzberg via NIST WebBook (OH constants of diatomic molecules; Maillard et al. 1976); REF2 − REF1 for OH + H₂ is 0.20 kcal/mol = 0.84 kJ/mol, consistent | D24, T66 |
| F, S, C, Br, I (and Phase C B, Al, Si) Spin_Orbit_Stabilization | *pending*, by the same degeneracy-weighted formula | kJ/mol | NIST ASD fine-structure levels of each ground term | D24 |
| H_Bond_Count of liquid water, Luzar–Chandler criterion (R_OO < 3.5 Å, β < 30°), each H-bond counted for donor and acceptor | reference set: SCAN AIMD 3.60; PBE0+vdW+aNQE AIMD 3.62; PBE0+vdW 3.67; PBE0 3.71 → entry **3.61 ± 0.10** (value = mean of the two highest-level runs; uncertainty = distance to the highest hybrid-level value, recorded as `derivation`) | per molecule | Zheng et al., J. Chem. Phys. 148, 164505 (2018), arXiv:1801.08893 (Table IV); DiStasio, Santra, Li, Wu & Car, J. Chem. Phys. 141, 084502 (2014), arXiv:1405.5265 (Table I, Luzar–Chandler criterion, footnote on counting) | T45 |
| g_OO first peak position and height, ambient water | 280(1) pm, 2.57(5) | pm, — | Skinner et al., J. Chem. Phys. 138, 074506 (2013), <https://pubmed.ncbi.nlm.nih.gov/23445023/> (X-ray, wide Q-range) | T39, T67 |
| O–O coordination number of the first shell, ambient pressure | 4.3(2) | — | Skinner et al., J. Chem. Phys. 141, 214507 (2014) (X-ray, 254–366 K; the task records the integration limit used by the source) | T67 |
| g_OH and g_HH first intermolecular peak positions, 298 K | *pending* | pm | Soper, ISRN Physical Chemistry 2013, 279463 (EPSR refinement of neutron and X-ray total scattering), DOI 10.1155/2013/279463 | T67 |
| D₀(H₂), D₀(HD), D₀(D₂) | 36118.06962(37), 36405.78366(36), 36748.36287(60) cm⁻¹ = 432.068, 435.510, 439.608 | kJ/mol | Liu et al., J. Chem. Phys. 130, 174306 (2009); Sprecher et al., J. Chem. Phys. 133, 111102 (2010); Liu et al., J. Chem. Phys. 132, 154301 (2010), <https://pubmed.ncbi.nlm.nih.gov/19425775> | T56 |
| QEq electronegativity χ, hardness J, Gaussian radius R (H … I, all elements in the Element_Table) | e.g. H 4.528 eV, 13.8904 eV, 82.71 pm; O 8.741, 13.364, 85.97; Na 2.843, 4.592, 250.20; Cl 8.564, 9.892, 116.15 | eV, pm | Rappé & Goddard, J. Phys. Chem. 95, 3358 (1991); radii as in QTPIE, Chen & Martínez, Chem. Phys. Lett. 438, 315 (2007); tabulated in Open Babel `data/qeq.txt`, <https://github.com/openbabel/openbabel/blob/master/data/qeq.txt> | Req 21, 28.2 (reference preset `qeq-*`; SQE fallback for elements without an SQE row) |
| SQE parameter set HSTF (Hirshfeld-I charges, SQE model, trivial atom types, full cost function): χ, η per element, bond hardness κ⁰ (ζ in the source) and bond electronegativity correction Δχ per element pair, for H, C, N, O, F, S, Cl, Br | χ (V): H 6.46, C 7.30, N 9.23, O 9.48, F 8.90, S 8.75, Cl 7.18, Br 7.23. η (V/e): H 14.13, C 12.36, N 11.38, O 12.67, F 18.35, S 8.88, Cl 10.73, Br 10.81. κ⁰ (V/e): H–C 7.09, H–N 5.49, H–O 6.55, H–S 4.67, C–C 5.79, C–N 3.73, C–O 4.48, C–F 9.32, C–S 3.10, C–Cl 6.08, C–Br 4.41, N–N 3.66, N–O 4.40, N–F 8.01, N–S 4.59, N–Cl 5.44, O–O 7.46, O–S 6.53, S–S 3.91. Δχ (V, for the pair in the order written; antisymmetric, 0 for same-type pairs): H–C 0.52, H–N −0.14, H–O −0.54, H–S 0.37, C–N −0.14, C–O −0.70, C–F −1.35, C–S 0.61, C–Cl −0.43, C–Br −0.06, N–O −0.74, N–F 1.21, N–S 0.72, N–Cl 0.60, O–S 0.70. No row: H–H, H–F, H–Cl, H–Br, F–F, Cl–Cl, O–F, and every pair or element outside the eight (Na, Ca, Ar, …), which fall back to the reference QEq model (Component 9). The entry records the Gaussian-charge kernel the source calibrated with | eV/e, eV/e² | Verstraelen, Van Speybroeck & Waroquier, J. Chem. Phys. 131, 044127 (2009), DOI 10.1063/1.3187034, supporting information `supinf.pdf` table HSTF (p. 24/27); the HSTS table (static cost function) is not used because it has κ⁰ = 0 entries (C–O, N–N, N–O) and very large ones (H–S 28.55, O–O 30.11) | Req 21, D6 |
| SQE energy, Gaussian charges, covalent-bond-only transfer, and the fit procedure | method: ρᵢ = qᵢ(Rᵢ²π)^(−3/2) exp(−r²/Rᵢ²); J_ij = erf(r/√(Rᵢ² + Rⱼ²))/r; E_EEM = Σ(χq + ½ηq²) + ½Σ_{i≠j} qᵢqⱼJ_ij with η including the Gaussian self-energy; SQE adds Σ_bonded(½κ⁰p² + Δχ_ij(qᵢ − qⱼ)); transfer only across covalent bonds, not across hydrogen bonds; positivity constraints on η and κ⁰ in the fit; the full cost function gives positive-definite Hessians and more stable parameters than the static one | — | Verstraelen, Van Speybroeck & Waroquier 2009, reproduced as Paper 4 in T. Verstraelen, PhD thesis, Ghent University (`PhD_thesis_T_Verstraelen.pdf`, PDF pp. 113–114 = paper pp. 4–5 for the model, PDF p. 121 = paper p. 12 for the constraints and parameter stability) | D6, Component 9 |
| Covalent radii (SQE Gaussian widths Rᵢ) | Cordero values H 31, C(sp³) 76, N 71, O 66, F 57, S 105, Cl 102, Br 120 pm; SQE uses Rᵢ = 3·r_cov for H and 1.5·r_cov for the others: H 93, C 114, N 106.5, O 99, F 85.5, S 157.5, Cl 153, Br 180 pm (C taken as sp³ for every carbon) | pm | Cordero, Gómez, Platero-Prats, Revés, Echeverría, Cremades, Barragán & Álvarez, "Covalent radii revisited", Dalton Trans. 2008, 2832, DOI 10.1039/b801115j; scale factors from Verstraelen et al. 2009 | Component 9 (SQE only; the `qeq-*` reference presets keep the Open Babel R) |
| Charge-equilibration benchmark on nanoporous materials | review and benchmark of QEq variants: plain QEq over-polarizes extended systems (polarization catastrophe) and gives unphysically large charges; bond-type electronegativity corrections (χ_bond) improve agreement; QEq-type models fail for alkali metals (Li, Na, K, …) | — | Ongari, Boyd, Kadioglu, Mace, Keskin & Smit, J. Chem. Theory Comput. 15, 382 (2019), DOI 10.1021/acs.jctc.8b00669 (`ct8b00669.pdf`) | R2, D6 (diagnosis, Δχ term), D6 EEQBC rationale (Na, Ca) |
| EEQBC (bond-capacitor electronegativity equilibration) model and parameters, Z = 1–103 | per element: `eeqbc_chi`, `eeqbc_eta`, `eeqbc_rad`, `eeqbc_kcnchi`, `eeqbc_kqchi`, `eeqbc_kqeta`, `eeqbc_cap`, `eeqbc_cov_radii`, `eeqbc_avg_cn`; global: kcnrad 0.14, kbc 0.60, CN cutoff 25 bohr, cn_exp 2.0, norm_exp 0.75 (`new_eeqbc2025_model` in `param.f90`); Pauling electronegativities scaled by 1/3.98 for the EN-weighted CN; atomic units (Hartree, bohr) | Eh, bohr | Froitzheim, Müller, Hansen & Grimme, J. Chem. Phys. 162, 214109 (2025), DOI 10.1063/5.0268978; reference implementation grimme-lab/multicharge (Apache-2.0), `src/multicharge/model/eeqbc.f90`, `src/multicharge/param/eeqbc2025.f90`, `src/multicharge/param.f90` | Component 9 (EEQBC), task 5.34 |
| Pairwise van der Waals radii used by the EEQBC bond capacitance | D3 pairwise radii table; the reference passes them through `get_vdw_rad(...) * autoaa`, so the Å value is used numerically as a length in bohr; the fitted kbc assumes this and the port reproduces it | bohr | grimme-lab/mctc-lib (Apache-2.0), `src/mctc/data/vdwrad.f90` | task 5.34 |
| Dynamic (extended-Lagrangian) charges | method: charges as dynamic variables with a fictitious mass (fluctuating charges); time-reversible extended Lagrangian with an auxiliary charge vector tethered to the solved charges; dissipative split-charge dynamics (D-SQE, ideas only, GPL-3.0 code not used) | — | Rick, Stuart & Berne, J. Chem. Phys. 101, 6141 (1994); Niklasson, Phys. Rev. Lett. 100, 123004 (2008); Nomura, Small, Kalia, Nakano & Vashishta, Comput. Phys. Commun. 192, 91 (2015); Nistor & Müser, Phys. Rev. B 79, 104303 (2009); dissipative split-charge formalism, J. Chem. Phys. 161, 184112 (2024), arXiv:2408.08791 | task 11.10 |
| SQE model and dielectric behaviour | method: q from split charges on bonds with bond hardness κ; any κ > 0 makes a solid a dielectric, while QEq behaves as an ideal conductor | — | Nistor, Polihronov, Müser & Mosey, J. Chem. Phys. 125, 094108 (2006); Nistor & Müser, Phys. Rev. B 79, 104303 (2009) | D6, R2 |
| Bond-order-dependent charge transfer in a bond-order potential | method precedent for coupling split charges to bond orders | — | Mikulski, Knippenberg & Harrison, J. Chem. Phys. 131, 241105 (2009) | D6 |
| q_O of an isolated H₂O (Charge_Model band) | *pending*: band from −0.659 e (point charges that reproduce the gas-phase dipole of the T42 H₂O entry at r_e 95.78 pm, θ_e 104.48°; `derivation`) to the Hirshfeld-I q_O of gas-phase H₂O read from the SQE calibration source above; q_H = −q_O/2 | e | derived from the T42 dipole entry and `h2o.r_oh`; Verstraelen et al. 2009 | Req 21.11 |
| UFF LJ x₁, D₁ for He, Li, Be, B, Ne, Al, Si | from UFF Table 1 | pm, kJ/mol | Rappé et al., J. Am. Chem. Soc. 114, 10024 (1992) (the source of the existing `uffX1`/`uffD1` columns) | Req 28.2 |
| IE(Na) | 5.13908 | eV | NIST CCCBDB, <https://cccbdb.nist.gov/ie2x.asp?casno=7440235>; full sequences from NIST ASD | Req 30, T52 |
| EA(Cl) | 29138.59(22) cm⁻¹ = 3.612725 | eV | Berzinsh et al., Phys. Rev. A 51, 231 (1995) | Req 30, T52 |
| Harpoon crossing radius R_c = k_e/(IE(Na) − EA(Cl)) | 1439.9645 / 1.526355 = 943.4 | pm | derived from the two rows above | T52 |
| Nuclide data (masses, half-lives, modes, Q-values, β spectra, γ lines) | e.g. ³H: t½ 12.32(2) y, Q_β⁻ 18.59202(6) keV; ¹⁴C: 5700(30) y, 156.4765(37) keV; ²²Na: 2.6018(22) y, Q_EC 2843.325(133) keV; ⁴¹Ar: 109.61(4) min, Q_β⁻ 2492.039(347) keV; ⁸Be: α, t½ 8.19·10⁻¹⁷ s, Qα 91.840(35) keV; ²H mass 2.014101777844(15) u | — | IAEA LiveChart API (ENSDF + AME2020/NUBASE2020), `https://nds.iaea.org/relnsd/v1/data?fields=ground_states&nuclides=<id>` and `fields=decay_rads` | Req 28, T50, T51 |
| Electron and α stopping powers in water and Ar | tables | MeV cm²/g | NIST ESTAR and ASTAR, <https://physics.nist.gov/PhysRefData/Star/Text/ESTAR.html>, `…/ASTAR.html` | Req 33.2 |
| Mean-speed ratio H₂/D₂ = √(m(D₂)/m(H₂)) | √(4.028203556/2.015650064) = 1.413670 | — | derived from AME2020 atomic masses (molecular binding neglected, < 10⁻⁸ relative) | T49 |
| Stretch frequency ratio H₂/D₂ | ω_e(H₂)/ω_e(D₂); ω_e(H₂) from `bond.H-H.omega`, ω_e(D₂) *pending* | — | Huber & Herzberg via NIST WebBook (D₂) | T49 |
| Ar triple point, critical point | used only to choose 60 K and 150 K | K | NIST WebBook (Tegeler et al., J. Phys. Chem. Ref. Data 28, 779 (1999)) | T38 |
| Damped shifted force (DSF) electrostatics | method | — | Fennell & Gezelter, J. Chem. Phys. 124, 234104 (2006) | Req 22 |

Barrier entries from HTBH38/08 carry an uncertainty equal to max(|REF2 − REF1|, 0.2 kcal/mol), recorded as a `derivation` in the entry. The database lists no uncertainty itself. The H + Cl₂ entry is an Arrhenius activation energy used as a barrier proxy; the entry says so and its kind is `E_a`.

Content from web sources was rephrased for compliance with licensing restrictions.

### Design decisions

- **D1. R1 is a stale script, plus two real gaps.** The quoted line number only exists in the pre-`7a78ee8` file. The fix keeps the current resolver, closes the two gaps that are real today (R1.1 `cargo`/`rustc`, R1.3 searched directories), adds a node test that forbids shell-string spawns of toolchain binaries anywhere in `scripts/` and `clearstack.spec.js` (R1.2), and changes the watcher command to `${process.execPath} scripts/build-wasm.js`. The reproduction procedure is in Component 1.
- **D2. Presets first, fold on evidence (Req 2).** Every physics task ships a preset built on the current `baseline`, never edits `baseline` or any existing preset, and ends in a fold sub-task that runs `npm run fidelity -- --phase <A|B|C|D>`. A fold renames the old `baseline` to `baseline-pre-<preset>`.
- **D3. Experiments are acceptance gates.** A phase checkpoint passes when every Target_Test of the phase passes on every seed, or has a maintainer-approved deferral in `UPGRADE_TODO.md` (Req 8.6). Phase A tests whose diagnosed cause is a Phase B defect (G15, G16, G17) are expected deferrals and are re-run at the Phase B checkpoint.
- **D4. Knallgas ignition: count-limited photolysis first.** `knallgas_3d` stays unchanged (Req 3.2, 12.1). A new scene `knallgas_3d_ign` uses `Ignition::Photolysis { frame: 10, pair: O–O, count: k, energy_kj: 600 }`, which excites exactly k O₂ chosen by a Random_Stream draw. The candidate set, in order of preference, is k ∈ {2, 4, 8} with γ = 0.02 fs⁻¹; then the same with γ = 0.005 fs⁻¹; then `Ignition::ThermalPulse { start: 10, frames: 500, temp_k: 1500 }`. The first candidate that passes T24 (H₂O ≥ 32 on seeds +0..+5, 3000 frames after ignition) under the then-current `baseline` or the `leps-oh` candidate is recorded in the scene definition. Moving the T24 row from `knallgas_3d` to `knallgas_3d_ign` is a `definition` Threshold_Update; the Validation_Suite keeps measuring `knallgas_3d` until it is approved (Req 12.4).
- **D5. Scene sizing rule for rate-limited experiments.** For a scene whose outcome depends on an elementary step with sourced rate k(T), the expected event count is N_exp = k(T)·n_B·N_A·t_window, with n_B the partner number density. Bath temperature, density, and window are chosen so N_exp ≥ 10 times the count the test needs. The scene comment records the computation. Elevated temperature and density compress a millisecond laboratory process into picoseconds; tests compare yields, structure, and rates, not laboratory time.
- **D6. Charge model: split-charge equilibration on the BO_Graph (maintainer decision 2026-11-24, replaces plain QEq).** Task 5.16 implemented plain QEq with Open Babel χ, J, R and a per-fragment constraint. The solver is correct (it matches a dense solve to 10⁻⁸ e and finite differences to 10⁻⁶), but the model fails: an isolated water gets O −1.8 e / H +0.9 e, `water_cluster` reaches |q_O| ≈ 6 e by frame 5 and `water_liquid` |q| ≈ 12 e, the `qeq-*` presets pass 10–11 of 15 Gate_Tests (T1, T7, T8, T11 fail, and T2 under `qeq-dsf-sub1`), CG fails in 80–97 % of the solves in `water_liquid`, `neutralization_3d`, `nacl_dissolve_3d`, `caf2_control`, and `caf2_precipitate` where H is ill-conditioned, and ionic scenes under Ewald make H indefinite on the constraint subspace (R2). QEq lets charge flow freely within a fragment, so it polarizes like an ideal conductor (Nistor & Müser 2009); constant hydrogen hardness makes this worse. Two published fixes were compared:
  - **SQE** (Nistor et al. 2006) puts the unknowns on bonds: split charges p_ij on the BO_Graph edges, with a bond hardness κ_ij that penalises each transfer. Any κ > 0 turns the conductor into a dielectric (Nistor & Müser 2009), and charge can move only along edges, so it stays within bond-order fragments and fragment charge is conserved by construction. The system matrix TᵀHT + K is symmetric and K adds a positive diagonal, so CG keeps working and the conditioning improves. Unknowns: one per edge (≈ 1–2 N). Parameters: χ and J as in QEq plus one κ per element pair; a Hirshfeld-I-calibrated set exists for H, C, N, O, F, S, Cl, Br (Verstraelen et al. 2009).
  - **ACKS2** (Verstraelen et al. 2013) adds the Kohn–Sham response: a second vector of unknowns (2N) and bond-softness parameters. The equations form a saddle-point system, so plain CG does not apply (MINRES or a block solver is needed), and bond-softness parameters are published only for a few ReaxFF sets, none covering our element table.
  - **Choice: SQE.** It is the simpler and better-understood model. It fixes the long-range overpolarization, keeps charge transfer within bond-order fragments, keeps the CG solver and most of the 5.16 code, and has sourced parameters for the elements of the water, organic, and halogen scenes. ACKS2 stays a possible later step if SQE fails T42 or T67.
  - **Bond-order coupling.** κ_ij depends on the bond order: κ_ij = κ⁰_ij / s_ij², with s_ij = S((BO_σ,ij − BO_ON)/(`bo_full` − BO_ON)) and S the C² quintic smoothstep (0 at BO_σ ≤ BO_ON, 1 at BO_σ ≥ `bo_full`). As a bond stretches toward BO_ON, κ diverges and the split charge goes to zero smoothly (p ∝ s²), so bond breaking is continuous and no charge is left on an edge that leaves the BO_Graph. Transfer vanishes at BO_ON rather than at BO_σ = 0 so that the edges carrying charge are a subset of the fragment edges of D10. The idea follows the bond-order-dependent charge transfer of Mikulski et al. (2009). The SQE edges are the covalent BO_Graph edges only: the intermolecular H···O contacts that reach BO_σ > BO_ON (G39) are in `excl12` but carry no split charge, by the SQE edge rule of Component 9 (the source allows transfer only through covalent bonds, never through hydrogen bonds). Under that rule the lower end of s_e is the SQE on-threshold `bo_sqe_on` ≥ BO_ON instead of BO_ON.
  - **SQE specification (maintainer decision 2026-11-24).** The model, energy, and parameters follow Verstraelen, Van Speybroeck & Waroquier 2009 (thesis Paper 4) with the HSTF parameter set: Gaussian atomic charges with Cordero-based widths (H 3·r_cov, others 1.5·r_cov), the EEM energy with η that already includes the Gaussian self-energy, the bond-hardness term, and the antisymmetric bond electronegativity correction Δχ, which the earlier 5.33.1 energy lacked. HSTF (full cost function) is used, not HSTS (static cost function), because HSTS has κ⁰ = 0 entries and very large κ⁰, while the full cost function gives positive-definite Hessians and, per the thesis (paper p. 12), more stable parameters. One convention is open: whether the bonded sum counts each bond once or as both ordered pairs (a factor of 2 in κ⁰ and Δχ). Task 5.33.1 resolves it by comparing isolated H₂O, NH₃, and CH₄ charges with the published Hirshfeld-I values. Elements and bonded pairs without an HSTF row fall back to the reference QEq model for the whole scene, reported per scene. Full specification in Component 9.
  - **Interactive and validation combinations.** SQE + DSF (`sqe-dsf`) is the interactive Charge_Model. Ewald (`sqe-ewald`, `eeqbc-ewald`) is for validation runs (Madelung, T43, DSF error sweeps).
  - **EEQBC as a second Charge_Model (maintainer decision 2026-11-24).** The bond-capacitor electronegativity equilibration model (EEQBC; Froitzheim, Müller, Hansen & Grimme 2025) has parameters for Z = 1–103, needs no BO_Graph, and breaks bonds smoothly by construction (the bond capacitance is an erf of the distance). It is added as a separate model and preset family (`eeqbc-dsf`, `eeqbc-ewald`, task 5.34), not as a fallback inside SQE: the two models are fitted to different reference charges with different energy expressions, so a system that uses SQE for some atoms and EEQBC for others has no single consistent energy or parameter set. The reference implementation builds a dense N×N capacitance matrix and its dense position derivative and solves directly, which is not usable at 4096 atoms (Component 9), so task 5.34 is a cutoff, CG-based port. EEQBC is the full-element reference for Phase C (24 elements, ions, electron transfer) and is compared with SQE head to head at the Phase B fold (task 5.27). Until its per-step cost is measured (task 5.34) it is mainly a CLI and validation model.
  - **Dynamic charges (later, optional).** Propagating the charges (split charges under SQE) as extended-Lagrangian variables with the atoms is the main future speed gain (about one solve per frame or fewer); it is the optional task 11.10 (`sqe-xl`), see Component 9.
  - **Hardness.** The atomic hardness (J in the reference QEq model, η in SQE) stays constant per element (no charge-dependent hydrogen hardness); the bond hardness supplies the restoring force that the constant hardness lacks. `docs/physics-electrostatics.md` records this.
  - **Plain QEq** stays selectable as the reference presets `qeq-dsf`, `qeq-ewald`, and `qeq-dsf-sub1`, unchanged, for comparison in Fidelity_Reports. They are not fold candidates and are not part of `polar-1`. Keeping them costs nothing at run time because they are opt-in presets.
- **D7. Long range: damped shifted force for dynamics, Ewald as reference.** For N ≤ 1024 atoms in wasm, DSF is a pair term on the existing 800 pm pair list: O(N), no FFT, no k-space buffers, deterministic, continuous energy and force at the cutoff. Ewald summation is implemented for the Madelung check (Req 22.4), the NaCl crystal (T43), and as the accuracy reference for DSF energies; it is selectable for dynamics. PME is rejected: it adds FFT code and grid charge assignment, which pay off only well above 1000 atoms, and its interpolation makes forces depend on grid alignment.
- **D8. Electrostatics replaces only the Coulomb term.** Under an Electrostatics_Solver preset the legacy softened Coulomb is off. Without a Charge_Model the solver uses the scene's fixed charges with 1-2/1-3 exclusion (`coul-*` presets, G16). With the Charge_Model the solver uses the Gaussian-shielded kernel for all pairs including bonded ones, so energy, forces, and the Charge_Model matrix are one function (`sqe-*` presets, and the `qeq-*` reference presets).
- **D9. Formal charges in Phase A+B.** Formal_Charge is an integer per atom, separate from the fixed partial charge. Bracket ions in SMILES (`[Na+]`, `[OH-]` as `[O-][H]`) set it directly. For legacy species with partial charges, each fragment's formal sum is `round(Σ q_fixed)` at load and is assigned to the fragment's heaviest atom (lowest slot on ties). From Phase C on, Formal_Charge = Z − n_e and n_e is set from this rule.
- **D10. Charge_Fragment from the BO_Graph (maintainer decision 2026-11-23).** Fragments are the connected components of the pairs with BO_σ > BO_ON, the same set that the 1-2 exclusion pass (`excl12` under `g17-excl`) and the G19 backstop and plasma draws use. Reported bonds never feed the Charge_Model, so Bond_Reporter thresholds cannot change charges or trajectories (Req 21.9, 21.10, consistent with the G19 fix). Property 17 covers Charge_Model presets combined with `g19-bo-dyn`. The BO_Graph has no hysteresis, so a pair whose BO_σ oscillates around BO_ON can split and join a fragment repeatedly; under plain QEq each change makes the energy jump, which the Energy_Ledger records as external work with cause `fragment` (D15), and the Observables count it as `frag_changes`. Under SQE (D6) the split charge of an edge goes to zero as its BO_σ reaches BO_ON, so a fragment change moves no charge and the `fragment` work is zero up to rounding; `frag_changes` is still counted.
- **D11. Composition data model.** Per slot: `z: u8`, `n: i16` (−1 = Natural), `ne: u8`, `formal: i8`. Derived data (element index, LJ and reax columns, valence, mass) is written only by `composition::apply`, which is called at scene load and on a Composition_Event. Nothing in the Step_Loop reads the composition buffers unless a Composition_API operation, the Decay_Engine, electron transfer, or the Charge_Model is active, so Natural_Mode output is bitwise unchanged (Req 3.3).
- **D12. Random_Streams are counter-based.** `rng::draw(seed, stream, frame, substep, slot, k)` hashes the six keys with SplitMix64 finalisers and returns a u64; `uniform` and `normal` (libm) derive from it. No stream holds state, so decay, tunneling, and electron transfer cannot perturb each other or the legacy thermostat and plasma streams (Req 5.3). The scene seed is the `--seed` override, else the catalog layout seed, else 0.
- **D13. Decay probability per substep.** p = −expm1(−λ·s·Δt), computed once per Nuclide at load with `libm::expm1` on both targets (Req 5.5). An atom decays when `uniform(seed, DECAY, frame, sub, slot, 0) < p`.
- **D14. Emitted particles are transported within the substep that creates them.** A 5 keV electron moves about 4·10⁴ pm/fs, so it crosses a 2400 pm box many times in one 0.25 fs substep. Particle_Transport therefore walks each particle's straight path in 25 pm segments immediately, up to its stop, its escape, or the scene's maximum path length, and deposits energy into the atoms it passes. The particle buffer only has to hold the particles of one substep.
- **D15. Energy_Ledger is the closure record.** Per frame: atom KE, PE, particle KE, rest-mass energy, ionization energy (Σ IE paid − EA released), escaped energy, thermostat work, and external work. Composition_API edits enter as external work; physical processes (transfer, deposition, decay) move energy between the other columns only. Charge-fragment topology changes under the plain-QEq reference presets make the energy discontinuous; the jump is recorded as external work with cause `fragment` so closure tests can separate it. Under SQE a fragment split or join moves no charge (D6, D10), so this `fragment` work is zero up to rounding and the Charge_Model energy stays continuous across BO_Graph changes.
- **D16. G37 hypothesis.** The 1-3 exclusion pass selects at most 8 excluded neighbours in pair-list order and reads bits it is still writing (G17). Pair-list order follows cell traversal, which changes under rigid translation, so the excluded set and the PE change. The diagnosis task measures PE per term before and after the motion on `peroxide_decomp` seed 526 under `g17-excl`. If the difference vanishes, G37 closes with G17; otherwise the per-term data names the next suspect.
- **D17. Tunneling: quadratic Feynman–Hibbs effective potential.** For every pair term with at least one hydrogen isotope, V_FH = V + (ħ²β/24μ)(V″ + 2V′/r), with β from the bath temperature. LEPS triples involving a hydrogen isotope get the same correction in the distance-decomposed form, with the needed second and third derivatives from a forward-mode jet type (`physics/jet.rs`), so the force is the exact gradient of V_FH. The method draws no random numbers, is a potential (the Energy_Ledger closes in NVE), and satisfies Req 36.4 by construction. A WKB/Bell rate correction cannot act inside dynamics without stochastic hops and energy bookkeeping; ring-polymer MD multiplies the force cost by the bead count (16–32 at 200 K) for every atom. FH is known to overestimate quantum effects when ħω‡/kT is large; T58 at 200 K measures this.
- **D18. ZPE is reported, not added to dynamics.** Req 35 asks for D₀ = D_e − ½ħω from the pair profile with isotope reduced masses. A quantum thermal bath would add ZPE to dynamics but leaks energy between modes; it is out of scope.
- **D19. Atom count is not a realism cap (maintainer decision 2026-11-23).** The compile-time `MAX_ATOMS = 512` becomes an Atom_Capacity chosen at scene load: `cap = round_up_64(max(512, n_scene + 256))`, limit `ATOM_CAPACITY_LIMIT = 4096` in both builds (Req 6.6–6.8). Allocation happens only in `State::with_capacity(cap)` and `Scratch::with_capacity(cap)` at load, so the Step_Loop stays allocation-free (Req 6.1). `PAIR_WORDS` becomes the runtime row width `st.pair_words = cap/64`; the `const WORDS` in `forces.rs` and the stack array in `manybody.rs` move to `st`/`scratch` buffers. Pair buffers are bounded by neighbours instead of N²: `pair_cap = cap·(cap−1)/2` for cap ≤ 1024 (existing scenes keep today's bound) and `cap·MAX_NBR/2` with `MAX_NBR = 320` above (liquid water has about 214 atoms within the 800 pm cutoff: 10⁻⁷ atoms/pm³ × 2.14·10⁹ pm³); a pair-list build that would exceed `pair_cap` stops the step with an error code instead of growing the Vec (Req 6.9). Full-bitset `fill(0)` calls become row-limited (rows of active slots only), so the clear cost scales with N, not with the capacity. Slot assignment (first free slot) and iteration order of active slots do not depend on the capacity, so state hashes do not either (Req 6.10, Property 37). Memory at the limit: each N² bitset is 4096²/8 B = 2 MiB (five of them, 10 MiB) plus the neighbour-bounded pair buffers (655 360 pairs); task 7.1 measures the Wasm_Build linear memory and records it (Req 6.11). The CLI runs Matrix_Sweep cells in parallel with rayon, and data-oriented runs at 1000–4096 atoms may take longer; that is accepted. T22 and T25 budgets are relaxed only by an approved Threshold_Update that states the measured cost (Req 6.5); there is no fallback to 512 and no change to Req 34.2.
- **D20. Rare-event rates.** Rates at 298 K (Cl + H₂/D₂) and 200 K (D + H₂) are too slow to count: Cl + H₂ at 298 K with 2.3 H₂/nm³ gives about 3·10⁻⁵ events per Cl atom per ps. The Rate_Estimator therefore has two modes: direct counting (Req 37.3) when N_exp ≥ 10, and Bennett–Chandler (umbrella-sampled free energy along ξ = r_BC − r_AB, unbiased by WHAM, times a transmission coefficient from shooting trajectories) otherwise. Both report the rate with a 95 % interval and the event count used.
- **D21. T58 gates on measured D + H₂; T65 compares H + H₂ with theory (maintainer decision 2026-11-23).** The thermal H + H₂ → H₂ + H exchange of identical atoms has no direct thermal rate measurement (only the para→ortho conversion channel was measured, 300–444 K, Schulz & Le Roy 1965). D + H₂ → HD + H runs on the same Born–Oppenheimer surface and has measurements from 167 K to 2112 K. T58 therefore gates on the measured D + H₂ rates: 1.50·10⁻¹⁸ cm³ molecule⁻¹ s⁻¹ at 200 K (Mitchell & Le Roy 1973) and 2.58·10⁻¹² at 1000 K (Michael & Fisher 1990), each within Rate_Tolerance. T65 is a Secondary_Target_Test that runs H + H₂ in the kernel (distinguishable classical atoms, so the kernel rate is the total atom-exchange rate) and compares it with converged quantum-dynamics thermal rates on a high-level H₃ surface (CCI or BKMP2). **Tradeoff.** D + H₂ compares with experiment, but through an isotopologue: it tests the barrier together with the mass dependence of ZPE and tunneling, which is exactly what the Feynman–Hibbs model must get right, and it does not test the H + H₂ mass combination itself. H + H₂ tests the exact reaction, but against a computation whose accuracy depends on the surface and the treatment of non-Born–Oppenheimer effects (the DBOC barrier correction changes k by 34 % at 167 K, Mielke et al. 2003); theory also has to be converted to the distinguishable-atom definition the kernel measures. Gating on experiment and reporting theory as secondary keeps the pass/fail signal tied to measurement.
- **D22. T56 depends on the H–H well depth.** The kernel's H–H De equals D₀. Phase D proposes `hh-de` (H–H D_e 458.39 kJ/mol on the then-current `baseline`) together with the ZPE report; T56 is expected to fail without it.
- **D23. One Element_Table expansion, non-bonding new pairs.** He and Ne are noble (max valency 0). Li, Be, B, Al, and Si get mass, UFF LJ, QEq, IE, and EA rows but no Morse rows; their pairs are non-bonding (noble flag) until a sourced Morse entry is added. This keeps every composition change physical (mass, size, charge) without inventing bond parameters. `docs/physics-composition.md` lists the limitation.
- **D24. Spin–orbit term as a preset (maintainer decision 2026-11-23).** The kernel potential is non-relativistic, so its barriers correspond to HTBH38/08 REF1. Experiments see the spin–orbit-inclusive surface: the free open-shell reactant (Cl ²P₃/₂, O ³P₂, OH ²Π₃/₂) lies ε below its J-averaged energy, while the spin–orbit splitting is assumed quenched at the transition state (the convention behind REF2). Preset `so-quench` adds E_SO = −Σ_c ε_c·S_c (Component 22), where S_c is a C² switching factor of the centre's bond orders: 1 in the free state and 0 once the added bond order reaches the Quench_Bond_Order w. This raises each barrier by ε of the reactant centre (Cl + H₂ +3.52 kJ/mol, O + H₂ +0.93, OH + H₂ +0.83), matching REF2 − REF1 in the database. Because the kernel's well depths come from experimental D_e, which are measured to the lowest fine-structure level, the preset rebases each pair that quenches a centre (D_e,nr = D_e,exp + ε_A + ε_B − ε_AB per diatomic) so that every diatomic dissociation energy, and T3, stays unchanged (Req 39.7, 39.8). For polyatomics the pairwise rebase is exact for the first bond to a centre; for H₂O it leaves a residual of ε_O/2 − (ε_O − ε_OH) ≈ 0.37 kJ/mol per O–H bond, below every Reference_Tolerance and recorded in `docs/physics-spin-orbit.md`. Alternatives considered: comparing with REF1 only (omits a measured effect, rejected by the maintainer rule) and a full two-state spin–orbit Hamiltonian per centre (needs diabatic surfaces the kernel does not have). T27 and T29 keep comparing the non-relativistic part with REF1; T66 compares the full potential with REF2.
- **D25. T45 uses one precise H-bond definition, and structure is also gated without one (maintainer decision 2026-11-23).** The spread of literature H-bond counts (about 2 to 3.9 per molecule) comes mostly from different definitions (geometric cutoffs, energetic criteria, electronic criteria), not from different water. T45 uses the Luzar–Chandler criterion (R_OO < 350 pm, β < 30°), counts each H-bond for donor and acceptor, and compares with reference values computed with that same criterion and convention: 3.60 (SCAN AIMD, Zheng et al. 2018) and 3.62 (PBE0+vdW with approximate nuclear quantum effects, DiStasio et al. 2014), entry 3.61 ± 0.10 where the uncertainty covers the hybrid-functional spread up to 3.71. These are ab initio values, not measurements, because diffraction does not observe H-bonds; an EPSR (neutron/X-ray-refined) count with the identical criterion can be added to the band once read from its source. T67 then gates water structure on definition-free observables measured by diffraction: g_OO peak position and height and the first-shell O–O coordination (Skinner et al. 2013, 2014), and the first intermolecular g_OH and g_HH peaks (Soper 2013), through the existing RDF metrics. T67 and T39 share the g_OO peak, which ties both to G36.
- **D26. Data layouts that keep GPU acceleration open.** Every buffer added by this spec is structure-of-arrays with a fixed stride per slot or per pair (charges, composition, Charge_Model vectors and split-charge edges, Ewald tables, spin–orbit factors), indexed by slot or by pair index into the CSR neighbour list (`pair_start`, `pair_nbr`). Pair kernels (`elec::pair`, the spin–orbit switching function, the Feynman–Hibbs terms) are pure functions of distances and per-element parameters with no heap access. The legacy `atoms[slot·ATOM_STRIDE + k]` layout is kept, since changing it is a refactor outside this spec; it is fixed-stride, so a later GPU backend can upload it as is. See Future Work.

## Architecture

```mermaid
flowchart TD
  subgraph Tooling
    BW[scripts/build-wasm.js] --> WT[scripts/toolchain/wasmTools.js<br/>resolveWasmToolchain]
    WT --> PR[scripts/toolchain/probe.js]
    GEN[scripts/tables/build.js<br/>nuclides + elements] --> SRC[reference/nuclides.v1.json<br/>reference/elements.v1.json]
    SRC --> INC[wasm-kernel/src/tables/*.inc]
    SRC --> REFV[scripts/validate/reference.js]
  end
  subgraph Kernel[wasm-kernel/src/physics]
    CFG[config.rs presets] --> STEP[integrator.rs step_frame]
    STEP --> OPS[composition.rs<br/>pending ops, derive]
    STEP --> QEQ[sqe.rs / eeqbc.rs Charge_Model<br/>qeq.rs fragments, formal, reference QEq]
    STEP --> F[forces.rs pair loop]
    F --> ELEC[elec.rs bare, DSF<br/>elec_ewald.rs]
    F --> FH[tunnel.rs + jet.rs]
    F --> SOT[spin_orbit.rs<br/>so-quench term]
    STEP --> DEC[decay.rs Decay_Engine]
    DEC --> PT[particles.rs Particle_Transport]
    STEP --> ET[transfer.rs electron transfer]
    OPS --> LED[ledger.rs Energy_Ledger]
    DEC --> LED
    PT --> LED
    ET --> LED
    RNG[rng.rs Random_Streams] --> DEC
    RNG --> PT
    RNG --> ET
    TAB[tables.rs Nuclide/Element] --> OPS
    TAB --> DEC
  end
  INC --> TAB
  subgraph CLI[src/bin/qas_sim]
    PATH[path.rs --path-profile] --> F
    RELAX[relax.rs --relax] --> F
    UMB[umbrella.rs --umbrella] --> STEP
    TICK[args.rs --tickle, --decay-scale] --> OPS
    MX[matrix/ traj detail] --> STEP
  end
  subgraph Validation[scripts/validate]
    REG[registry.js] --> PA[tests/phaseA*.js]
    REG --> PB[tests/phaseB*.js]
    REG --> PC[tests/phaseC*.js]
    REG --> PD[tests/phaseD*.js]
    PA & PB & PC & PD --> MET[metrics*.js: rdf, clusters,<br/>hbond, dipole, fits, vacf]
    PD --> RATE[rates/: estimator, wham, bc]
    FID[fidelity.js --phase] --> REG
  end
  CLI --> Validation
  subgraph Browser[src/sim]
    WK[simWorker + simCore] --> SNAP[snapshot v2<br/>charges, composition, decay]
    SNAP --> INS[inspectors.js]
    SNAP --> HUD[experimentHud.js]
    INS -->|tickle op| CL[simClient.js] --> WK
  end
```

### Phase gating

```mermaid
flowchart LR
  S[Setup + R1<br/>start hashes, streams,<br/>Path_Profile, metrics] --> A[Phase A<br/>T24 ign, T27–T41,<br/>so-quench, T66]
  A --> CA{Checkpoint A<br/>targets pass or<br/>approved deferral}
  CA --> B[Phase B<br/>G15 G17 G18 G19 G37<br/>DSF/Ewald, SQE, T42–T48, T67]
  B --> CB{Checkpoint B<br/>+ re-run deferred A}
  CB --> C[Phase C<br/>capacity, tables, composition,<br/>decay, T49–T53]
  C --> CC{Checkpoint C}
  CC --> D[Phase D<br/>ZPE, FH tunneling,<br/>rare-event rates, T56–T58,<br/>secondary T65]
  D --> CD{Checkpoint D}
  CD --> X[Extras T59–T64<br/>optional]
  X --> F[Final checkpoint]
```

Every checkpoint also requires: Gate_Tests 15/15, the Golden_Test on `legacy-40a8639`, the start-of-feature hash test (Property 1), P1–P4 including every new scene, `node scripts/spec.js all`, and `npm run check`.

### Frame pipeline (kernel)

`step_frame_inner` keeps its order. New steps are marked; each runs only when its preset or scene feature is active.

1. **(new)** Apply pending Composition_API operations queued for this frame, in queue order; each writes a Composition_Event and updates derived properties.
2. **(new)** Ignition: `Photolysis` at its frame, `ThermalPulse` start and end (bath switch).
3. `N_SUB = 6` BAOAB substeps. Inside each substep, after the second B half-kick:
   - **(new)** Charge_Model solve when `qeq::due` says so (`c % interval == 0` for force call c), before the force evaluation of the next substep (the first solve of a frame happens before substep 0's force evaluation). Under SQE every force call also refreshes the charges from the stored split-charge variables at the current geometry (Component 9).
   - **(new)** Decay_Engine decisions for every radioactive atom, then Particle_Transport of the created particles (D14), then electron-transfer checks.
   - `accumulate_forces` now dispatches the Coulomb term to the Electrostatics_Solver and adds the Feynman–Hibbs terms and the spin–orbit term (after the bond-order pass, since S depends on BO sums) when selected.
4. Plane_Alignment, `apply_boundary`, `apply_plasma_break` (under `bo_dynamics` both read the BO-bonded set instead of the reported list, G19), cooldowns.
5. Bond_Reporter, Observables, **(new)** Energy_Ledger row, Decay_Log and Composition_Event counters into `obs`.

## Components and Interfaces

### 1. Wasm build toolchain (Req 1)

**Reproduce and confirm (task 1.1).**

1. `git show d75f5c6:scripts/build-wasm.js | sed -n 17p` prints the `execSync('wasm-pack build …')` line, and `sed -n 17p scripts/build-wasm.js` prints `const kernelDir = …`. This confirms which file produced the message.
2. `env -i HOME="$HOME" PATH=/usr/bin:/bin "$(command -v node)" scripts/build-wasm.js` must build. This is the plain-shell case of R1.1.
3. The watcher path: `env -i HOME="$HOME" PATH="$(dirname "$(command -v node)"):/usr/bin:/bin" node -e "import('@techninja/clearstack/lib/spec-utils-ext.js').then(m => m.runExtCmd('wasm', 'node scripts/build-wasm.js', { cwd: process.cwd(), onProgress: console.log }))"` must build. This is the `npm run watch` case without `~/.cargo/bin` on `PATH`.
4. If the user still sees the message: `ps -o pid,lstart,command -p <watch pid>` and `lsof -a -p <pid> -d cwd` show which checkout the watcher runs in and when it started; `git -C <that dir> log -1 -- scripts/build-wasm.js` shows the script version there. The finding goes into `UPGRADE_TODO.md` (Completed Steps, R1).

**`scripts/toolchain/wasmTools.js`** (new, pure apart from `accessSync`):

- `resolveWasmToolchain(env) → { wasmPack, cargo, rustc, searched: string[] }`, each binary an absolute path or `null`, `searched = searchDirs(env)`.
- `missingMessage(tools) → string`: names each missing binary, lists every searched directory one per line, and ends with `install: npm run toolchain:install`.

`build-wasm.js` calls it, exits 1 with `missingMessage` when any of the three is `null` (R1.3), and passes `childEnv(env)` to `spawnSync(wasmPack, …, { shell: false })` (R1.2). `clearstack.spec.js` uses `` `${process.execPath} scripts/build-wasm.js` `` so the watcher's shell does not need `node` on `PATH`.

Tests (R1.4): `scripts/toolchain/wasmTools.test.js` creates a temporary `CARGO_HOME/bin` with executable stubs, sets `PATH=/usr/bin:/bin`, and checks the three absolute paths, then removes one stub and checks the message. `scripts/toolchain/noShellSpawn.test.js` scans `scripts/**/*.js` and `clearstack.spec.js` for `exec(`/`execSync(` calls and `shell: true` options whose command string names `wasm-pack`, `cargo`, `rustc`, or `rustup`, and fails with the file and line.

### 2. Presets, fold flow, and start-of-feature hashes (Req 2, 3, 6)

**Fold flow per physics change.**

1. Add a preset in `config.rs` built as `KernelConfig { name: "<preset>", <fields>, ..BASELINE }`. `BASELINE`, `legacy-40a8639`, and every existing preset stay byte-identical (Property 1 enforces this).
2. Unit- and property-test the changed pure functions.
3. Run `npm run fidelity -- --item <item> --baseline baseline --candidate <preset> --phase <P>`. The new `--phase` option adds the Target_Test blocks of phase P, a Seed_Sweep of every affected `grid_fill` scene, and the T22, T25, T48, and T53 timings (Req 2.2, 6.4).
4. Accept: rename the current `BASELINE` constant to a preset `baseline-pre-<preset>`, make `BASELINE` equal to the candidate except the name, record the row in `UPGRADE_TODO.md` "What NOT to change" (Req 2.3, 2.6). Reject: record the row, keep the preset (Req 2.4).

**Start-of-feature hashes (task 1.4).** `scripts/golden/capture-start.js` runs every Scene_Catalog scene × every preset in `PRESETS` × seeds {catalog, +1} × 300 frames with `--state-hash --no-timing --molecules` through one Matrix_Sweep and writes `wasm-kernel/tests/golden/start/manifest.json` (state hash and SHA-256 of standard output per cell). `wasm-kernel/tests/start_hashes.rs` replays it. A fold adds an `allowed_changes` entry naming the folded preset and the Fidelity_Report; only `baseline` cells may appear there (Req 3.2).

**Fidelity_Tool timings.** `fidelityPlan.js` adds single-process bench runs (not matrix cells, since parallel cells distort timings) for `water_cluster` (T22), `knallgas_3d` with spark (T25), `water_liquid` (T48), and the T53 pair. `fidelityGate.js` adds "budget exceeded" lines and blocks the fold verdict unless an approved Threshold_Update for that budget exists (Req 6.5).

### 3. Random_Streams (Req 5)

`wasm-kernel/src/physics/rng.rs`:

```rust
pub enum Stream { Decay = 1, Transfer = 2, Tunnel = 3, Particle = 4, Ignition = 5 }
pub fn draw(seed: u64, s: Stream, frame: u64, sub: u32, slot: u32, k: u32) -> u64;
pub fn uniform(...) -> f64;      // (draw >> 11) · 2⁻⁵³, in [0, 1)
pub fn normal(...) -> f64;       // Box–Muller with libm, draws k and k+1
pub fn isotropic(...) -> [f64; 3];
```

`draw` mixes the six keys through two SplitMix64 finalisers with distinct odd multipliers per key. The legacy thermostat and plasma-break code paths are untouched. `State` gains `rng_seed: u64` set at scene load.

### 4. Path_Profile (Req 11)

`src/bin/qas_sim/path.rs` and `path/reactions.rs`. `--path-profile <id>` with `--config`. Reaction ids: `oh_h2`, `h_h2`, `cl_h2`, `cl_d2`, `h_cl2`, `o_h2`, and (task 5.30) `oh_h2o2`, `ho2_oh`. Each definition lists the atoms (element and isotope), a starting collinear geometry, the atom triple (A, B, C) for ξ = r_BC − r_AB, and spectator atoms (the O–H of OH; for the H₂O₂ chain steps also the far O–H or O riding with C).

Method: 4000 pm box, no thermostat, no charges unless the preset's Charge_Model is active. For ξ from −250 pm to +250 pm in 2 pm steps, a harmonic restraint k_ξ = 50 kJ/mol/pm² holds ξ while FIRE relaxes all other coordinates (max 2000 steps, |F|_max < 10⁻⁴ kJ/mol/pm). The CLI adds the restraint force outside the kernel, so the kernel is not changed. Each point warm-starts from the previous one. The reactant energy E_R is the relaxed BC molecule plus the relaxed A at 790 pm; E_P the same for AB + C. Output rows `xi_pm  e_kj  r_ab  r_bc  theta`, then `# barrier_kj=<max E − E_R> reaction_kj=<E_P − E_R>` (Req 11.3). Under a preset with the spin–orbit term, rows add `e_so_kj`, and the summary line adds `barrier_nr_kj=` and `reaction_nr_kj=` (the same profile with E_SO subtracted, which is the non-relativistic surface) and `s_at_ts=<S per centre>` (Req 39.9). T27 and the T29 barrier checks read the `_nr` values, which equal the full values when the term is off (Req 39.11). `cl_d2` gives the same classical profile as `cl_h2` and adds the harmonic ZPE columns in Phase D.

### 5. Ignition kinds (Req 12.3)

`scenes.rs` `Ignition` gains two variants used only by new scenes:

- `Photolysis { frame, el_a, el_b, count, energy_kj }`: at `frame`, list the reported `el_a–el_b` pairs in (min slot, max slot) order into a scratch buffer, draw `count` distinct indices with `rng::uniform(seed, Ignition, frame, 0, 0, k)` (partial Fisher–Yates), and apply the existing photon kick to those pairs only. Allocation-free.
- `ThermalPulse { start, frames, temp_k }`: the bath target is `temp_k` from `start` to `start + frames`, then the scene bath.

### 6. Phase A scenes and tests (Req 12–20)

All new boxes are cubic with sides that are multiples of 800 pm (G18), unless they have fewer than 4 cells per axis, where G18 cannot occur. Windows are in frames of 1.5 fs. "Seeds" means the Seed_Sweep +0..+5. Phase A tests run under `baseline` and report the Phase B candidate presets as extra rows once they exist.

| Scene | Composition and box | T / γ / ignition | Window | Test (Req) | Compared with | Expected phase |
|---|---|---|---|---|---|---|
| `knallgas_3d_ign` | 64 H₂ + 32 O₂ (192 atoms), 2400 pm, seed 24 | 298 K, γ and ignition per D4 | 3000 after ignition | T24 row (12.1, 12.3) | H₂O ≥ 32 | A |
| path profiles | per reaction | 0 K | — | T27 (12.2), part of T29 | HTBH38 barriers | A (`leps-oh`) |
| `methane_burn_3d` | 24 CH₄ + 48 O₂ (216 atoms), 2400 pm | ThermalPulse 3000 K frames 10–2010, then 1500 K, γ 0.005 | 20000 | T28 (13.2) | CO₂ ≥ 12, H₂O ≥ 24 (50 % of 24 and 48) | A |
| `h2_cl2` | 32 H₂ + 32 Cl₂ (128 atoms), 1600 pm | 1500 K, γ 0.005, Photolysis 8 Cl₂ at frame 10 | 20000 | T29 (13.4, 13.5) | HCl ≥ 32; chain length reported; Cl + H₂ and H + Cl₂ barriers | A |
| `neutralization_3d` | 4 H₃O⁺ + 4 OH⁻ + 120 H₂O (384 atoms), 1564 pm | 298 K, γ 0.05 | 20000 | T30 (14.3); T18 reporting (14.4) | ≥ 90 % of OH⁻ converted | A (may need B) |
| `nacl_dissolve_3d` | 4×4×1 NaCl sheet (16 ions) + 120 H₂O, 1600 pm | 298 K, γ 0.05 | 40000 | T31 (15.2) | Na–O 243 ± 2 pm, hydration number 6 | B |
| `caf2_precipitate`, `caf2_control` | 8 Ca²⁺ + 16 F⁻ + 120 H₂O; control 8 Na⁺ + 8 Cl⁻ + 120 H₂O, 1564 pm | 298 K, γ 0.05 | 20000 | T32 (15.4) | contact-fraction difference ≥ 0.3 | B |
| `peroxide_hot_3d` | 32 H₂O₂ (128 atoms), 2400 pm | bath from D5 with Troe k∞ (pending value), γ 0.005 | 6000 | T33 (16.3); T12 kept (16.1) | Rate_Tolerance; O₂ ≥ 1 | A |
| `ozone` | 64 O₂ (128 atoms), 2400 pm | 298 K, γ 0.05, Photolysis 8 O₂ | 6000 | T34 (17.2, 17.3) | O₃ ≥ 1; r_e, θ_e of O₃ | A (geometry may need dynamic angles) |
| `ammonia_gas` | 32 NH₃ (128 atoms), 2400 pm | 298 K, γ 0.05 | 500 | T35 (18.2) | r(N–H), θ(H–N–H); all intact | A |
| `n2_h2` | 16 N₂ + 48 H₂ (128 atoms), 2400 pm | 298 K, γ 0.05 | 3000 | T36 (18.4) | no N–N break, no N–H formed | A |
| `argon_liquid` | 256 Ar at the Yarnell density (pending), L = (256/n)^(1/3) | 85 K, γ 0.01 | 2000 equilibration + 6000 | T37 (19.3) | g(r) peak, P, D | B (needs G15) |
| `argon_phase` | 256 Ar, 6400 pm (0.98 nm⁻³) | 60 K and 150 K, γ 0.05 | 100000 | T38 (19.5, 19.6) | cluster fraction > 0.5 at 60 K, < 0.1 at 150 K | B (needs G15) |
| `water_liquid` (existing) | 128 H₂O, 1564 pm | 298 K | 1000 + 5000 | T39 (20.1), T41 (20.5) | g_OO 280 pm, ρ 997.05 kg/m³, D; largest H-bond cluster > 0.9 | B (G36) |
| `water_vapor` | 64 H₂O (192 atoms), 12000 pm (≈ 80 % of the 400 K saturated vapor density, value read from IAPWS-95) | 400 K, γ 0.05 | 6000 | T40 (20.4) | clusters ≥ 3 < 0.2 | A |

Sizing notes (D5), computed from the sourced rate expressions:

- `knallgas_3d` at 298 K: OH + H₂ gives k = 6.66·10⁻¹⁵ cm³ s⁻¹, so with 4.6 H₂/nm³ an OH radical waits about 30 ns for reaction. The window is 4.5 ps, so thermal chain steps at the bath temperature cannot carry the yield. Product formation in the small `knallgas` scene comes from hot nascent radicals, which γ = 0.005 fs⁻¹ cools slowly. This is why D4 tries a lower γ and a thermal pulse.
- `h2_cl2` at 1500 K: Cl + H₂ gives k = 1.6·10⁻¹¹ cm³ s⁻¹; with 7.8 H₂/nm³ that is 0.13 reactions per Cl per ps. Eight photolysed Cl₂ give 16 chain carriers, so 30 ps allows about 60 Cl + H₂ steps plus as many H + Cl₂ steps, above the 32 HCl the test needs.
- `knallgas`, its seed 11, and its T4/T5/T24 rows are not touched (Req 12.5).

Metrics (new JS modules, each ≤ 150 lines, pure functions on parsed trajectories):

- `metricsRdf.js`: Partial_RDFs by element pair with minimum image and an `intermolecular` option that drops pairs in the same molecule (for g_OH, g_HH), first-peak position and height by parabolic fit over the three highest bins (2 pm bins), coordination number to the first minimum.
- `metricsClusters.js`: union-find clusters by a distance criterion; largest-cluster fraction; fraction of atoms in clusters ≥ k. Ar criterion r ≤ 1.2·2^{1/6}·σ_ArAr of the active non-bonded set.
- `metricsHbond.js`: H_Bonds by the Luzar–Chandler criterion (r(D···A) < 350 pm, β = ∠(A···D–H) < 30°), donors and acceptors O, N, F; the H_Bond_Count counts each H-bond once for the donor molecule and once for the acceptor molecule (the convention of the DiStasio 2014 and Zheng 2018 reference values); per-molecule counts; H-bond clusters (Req 24.5).
- `metricsDipole.js`: molecules unwrapped along reported bonds by minimum image; μ = Σ qᵢ rᵢ in e·pm → D (1 D = 20.819434 e·pm).
- `metricsFits.js`: exponential survival fit (log-linear least squares with binomial weights), Arrhenius helpers.
- `metricsMixing.js`: like-neighbour fraction for T46 (species of the 6 nearest heavy-atom neighbours).
- `metricsVacf.js` (Phase C, extras): VACF and its one-sided spectrum.

Diffusion uses the existing `metricsDiffusion.js` on the `traj` detail. Pressure uses Observables `P_bar` with block averaging (10 blocks), reporting the standard error.

**Matrix_Row detail `traj:<stride>`.** `matrix/row.rs` gains a `traj` detail item: every `stride` frames, positions, velocities, partial charges, and composition of active atoms in slot order. JSONL only, like `atoms`.

**G36 diagnosis (Req 20.2).** One Matrix_Sweep over `preset ∈ {baseline, baseline-pre-wf3, g15-lj, coul-dsf}` and the water-fix-3 components switched off one at a time (taper, overcoord-linear, O–O blend, H–O–H bonus, H–O D_e), with g_OO, the H···O contact distance distribution, and O···O pair profiles per preset. The term whose removal returns the first peak to 272–280 pm is recorded as the G36 cause in `docs/physics-gaps.md` with the sweep path.

### 7. Force-defect presets (Req 23)

| Preset | Field | Change | Bitwise unchanged for |
|---|---|---|---|
| `g15-lj` | `lj_sign_fix: true` | `f_pair = −f_morse − f_lj` and `pe += lj_w·lj_energy` | — (changes every scene with LJ pairs) |
| `g17-excl` | `excl_strict: true` | Pass 1 writes `excl12`; pass 2 reads only `excl12` and marks every pair of 1-2 neighbours of each atom (no cap of 8), then `excl = excl12 ∪ excl13` | — (every scene with an atom that has two or more 1-2 neighbours) |
| `g18-cells` | `cells_uniform: true` | `n = max(1, floor(L/R_CUT))`, cell width L/n, index `floor(x·n/L)` clamped | every box whose sides are multiples of 800 pm |
| `g19-bo-dyn` | `bo_dynamics: true` | `apply_boundary` skips pairs with BO_σ > BO_ON (from `scratch.bonded12` pairs); `apply_plasma_break` draws once per BO-bonded pair in (i, j) order | — |
| `g37-*` | per diagnosis (D16) | if not closed by `g17-excl` | — |

Each preset gets a pure-function test and the property in this document. `tests/coulomb_exclusion.rs::strict_1_2_and_1_3_exclusion` runs without `#[ignore]` under `g17-excl` (Req 23.4). When G37 closes, both `tests/rigid_motion.rs` periodic-invariance tests lose their `#[ignore]` and run under the closing preset (Req 23.8). After `g15-lj`, `uff-geometric` is re-evaluated as `uff-geometric-g15` (Req 23.9).

### 8. Electrostatics_Solver (Req 22, 26)

`wasm-kernel/src/physics/elec.rs` (pair kernels) and `elec_ewald.rs` (k-space). Configuration:

```rust
pub enum Elec {
    Legacy,                                  // today's softened 1/r³ term
    Bare,                                    // K·qq/r within the pair list, non-periodic tests
    Dsf { alpha_per_pm: f64, rc_pm: f64 },   // Fennell & Gezelter 2006
    Ewald { alpha_per_pm: f64, kmax: u16 },  // real space within R_CUT + reciprocal sum
}
```

- **Pair kernel.** For a pair with kernel function v(r): bare v = K/r; DSF v(r) = K[erfc(αr)/r − erfc(αR_c)/R_c + (erfc(αR_c)/R_c² + 2α/√π·e^{−α²R_c²}/R_c)(r − R_c)] for r < R_c, 0 beyond; DSF self term −K(erfc(αR_c)/(2R_c) + α/√π)·Σqᵢ². With the Charge_Model, the short-range shielding −K·erfc(r/γᵢⱼ)/r with γᵢⱼ = √(Rᵢ² + Rⱼ²) is added, giving K·erf(r/γᵢⱼ)/r at short range (D8).
- **Defaults.** `coul-dsf`, `sqe-dsf`, and `qeq-dsf`: α = 0.0025 pm⁻¹ (0.25 Å⁻¹), R_c = 800 pm, the existing pair list. α is a preset parameter; the Phase B sweep selects it by the DSF − Ewald energy error on `water_liquid` and `nacl_crystal` snapshots. `dsf-long` (harpoon only): R_c up to L/2 with an all-pairs minimum-image loop, allowed only when N ≤ 128.
- **Ewald.** Real-space erfc part on the pair list; reciprocal sum over k = 2π(n_x/L_x, n_y/L_y, n_z/L_z), |n| ≤ kmax, half-space, with e^{ik·r} built per atom by per-axis recurrences (cos/sin of one step, then complex multiplication), preallocated `[MAX_ATOMS × (kmax+1)]` per axis. Defaults α = 0.0043 pm⁻¹ (erfc(αR_c) ≈ 10⁻⁶ at 800 pm) and kmax from exp(−k²/4α²) < 10⁻⁶. Self and neutralizing-background terms included. Used by `coul-ewald`, `sqe-ewald`, `qeq-ewald`, the Madelung test (Req 22.4), and T43.
- **Interface.** `elec::pair(cfg, r, r2, qi, qj, gamma) → (f_over_r, e)`; `elec_ewald::reciprocal(st, q, forces, &mut scratch) → e`. Called from the existing pair loop where the Coulomb block is today, so the pair geometry is reused.
- **T48 timing fractions.** `bench.rs` adds per-phase timers behind the `cli` feature (Charge_Model, Electrostatics_Solver, rest), printed with `--bench` (Req 26.2). T48 gates on `sqe-dsf`; `eeqbc-dsf` is timed in the same invocation and reported only.
  - As built (task 5.25): the kernel marks phase spans (`physics/phase.rs`, a thread-local hook, no clock in the kernel; empty without `cli`), and `bench.rs` installs the hook that reads `Instant` for the timed loop only. `--bench` prints a second line `bench_phases charge_frac= elec_frac= rest_frac= cg_iters= adj_iters= solves= adj_solves=`. Charge_Model = the `sqe::update` / `eeqbc::update` / `qeq::solve` call (set-up, CG and adjoint iterations, response forces); Electrostatics_Solver = the pair-kernel pass of `sqe::update` and `qeq::solve`, every `elec_ewald` k-space call (nested inside the Charge_Model span when a CG iteration needs it), the `dsf-long` all-pairs loop and the DSF self term. The Coulomb term fused in the shared pair loop and EEQBC's combined model/solver kernel pass are not split (a clock read per pair costs more than the term), so they count as rest and Charge_Model.
  - T48 method (`tests/phaseBT48.js`): one warm-up run, then 5 rounds × 100 frames, each preset one single `qas_sim` process per round, order rotated per round; medians over rounds; the gated ratio is the median per-round candidate/baseline ratio. It writes `.check/t534/bench.json` (mean_ms, fractions, mean CG and adjoint iterations per solve per preset), which task 5.34.5 reuses.
- **EEQBC.** `eeqbc-dsf` and `eeqbc-ewald` use the same DSF and Ewald defaults as `sqe-*`; the solver only evaluates the interaction energy and forces of the EEQBC charges (Component 9).

### 9. Charge_Model: split-charge equilibration, EEQBC, and dynamic charges (Req 21, 30.3)

Two Charge_Models, each its own preset family: split-charge equilibration (SQE, task 5.33, the interactive model) and the bond-capacitor model EEQBC (task 5.34, subsection below). Dynamic charges (task 11.10) are an optional later variant of SQE.

Split charges on the BO_Graph edges in a new `wasm-kernel/src/physics/sqe.rs`; the fragment union-find, the formal-charge assignment, the reference plain-QEq solve, the solver statistics, and the `due`/interval scheduling stay in `wasm-kernel/src/physics/qeq.rs` and are shared (see "Kept and replaced" below). `sqe.rs` reuses the same `elec.rs` and `elec_ewald.rs` kernels as the reference presets, so the pair energy, the forces, and the Charge_Model matrix are one function (D8).

**Variables.** The unknowns are split charges p_e, one per SQE edge e = (i, j): a BO_Graph edge (non-noble, BO_σ,ij > BO_ON in the current substep's bond-order pass, D10) that passes the SQE edge rule below. The atomic charge is the signed sum over incident edges plus the atom's formal charge:

  q_i = formal_i + Σ_{e=(i,j)} p_e − Σ_{e=(j,i)} p_e,

with the edge orientation fixed by slot order (lower slot is the source). Writing this as q = formal + T·p with the signed incidence matrix T, every fragment sum Σ_{i∈F} q_i = Σ_{i∈F} formal_i automatically, because each p_e contributes +p_e and −p_e to the two atoms of an edge inside the same fragment (TᵀT has the Laplacian structure, columns of T sum to zero). Fragment charge is therefore conserved by construction, with no projection and no affine constraint (this is the D6 advantage over QEq, and it keeps D9 formal charges exact).

**Gaussian charges and pair kernel (Verstraelen et al. 2009, thesis Paper 4 pp. 4–5).** Each atom carries a Gaussian charge density ρᵢ(r) = qᵢ(Rᵢ²π)^(−3/2) exp(−|r − rᵢ|²/Rᵢ²). Two such densities with unit charges interact through J_ij(r) = erf(r/√(Rᵢ² + Rⱼ²))/r, times k_e = 1439.9645 eV·pm. This is the Component 8 Gaussian-shielded kernel with γᵢⱼ = √(Rᵢ² + Rⱼ²). For SQE the widths are Rᵢ = 3·r_cov for H and 1.5·r_cov for every other element, with r_cov from Cordero et al. 2008: H 93, C 114 (sp³ value used for all carbon), N 106.5, O 99, F 85.5, S 157.5, Cl 153, Br 180 pm. These replace the Open Babel R for SQE only; the `qeq-*` reference presets keep the Open Babel R.

**Energy.** The EEM part is

  E_EEM = Σᵢ (χᵢqᵢ + ½ηᵢqᵢ²) + ½ Σ_{i≠j} qᵢqⱼ·k_e·vᵢⱼ(r),

with vᵢⱼ the pair kernel above (bare J_ij for the isolated-molecule checks; DSF or Ewald real space with the same Gaussian shielding in dynamics, Component 8). ηᵢ already includes the self-energy of the Gaussian charge, so no separate self term is added: the diagonal of the atomic hardness matrix is ηᵢ alone (the reference QEq path keeps its own diagonal). SQE adds, over the SQE edges e = (i, j):

  E_SQE = E_EEM + Σ_e [ ½ κ_e p_e² + s_e·Δχ_ij (qᵢ − qⱼ) ],

with κ_e the bond hardness (ζ in the source's notation; bond-order dependence below) and Δχ_ij the bond electronegativity correction, antisymmetric (Δχ_ji = −Δχ_ij) and zero when i and j are the same element. This replaces the earlier 5.33.1 energy, which had no Δχ term. The source uses fixed bonds; the factor s_e (below) on Δχ is added here so the term switches off continuously when a bond breaks, instead of jumping by Δχ(qᵢ − qⱼ). Because the Δχ term is linear in q, it is an effective electronegativity: χ^eff = χ + T w with w_e = s_e·Δχ_{src(e),tgt(e)} in the slot-order edge orientation. In the split charges the energy is the quadratic E(p) = ½ pᵀ(Tᵀ H T + K) p + (Tᵀ(χ^eff + H·formal))ᵀ p + const, with H the atomic hardness matrix (diagonal ηᵢ, off-diagonal k_e·vᵢⱼ) and K = diag(κ_e). The gradient is ∂E/∂p = Tᵀ(χ^eff + H q) + K p; equilibrium is ∂E/∂p = 0, the split-charge equalization condition.

**Parameters (HSTF).** χ (eV/e), η and κ⁰ (eV/e²), and Δχ (eV/e) come from table HSTF of the Verstraelen et al. 2009 supporting information (research table): Hirshfeld-I reference charges, SQE model, trivial atom types (one type per element), full cost function. HSTF is used because the fit with the full cost function has positive-definite Hessians and is the more stable one (thesis, paper p. 12). HSTS (static cost function) is not used: it has κ⁰ = 0 entries (C–O, N–N, N–O), which remove the regularisation of K and make κ_e = κ⁰/s_e² meaningless, and very large entries (H–S 28.55, O–O 30.11 eV/e²).

**Open point S1: factor of 2 in the bonded sum.** The source writes the bond terms as a sum over covalently bonded atom pairs i, j. If that sum runs over ordered pairs (each bond twice, with p_ji = −p_ij), the effective κ⁰ and Δχ are twice the tabulated values. Task 5.33.1 settles this before the presets ship: it computes the charges of isolated H₂O, NH₃, and CH₄ at their reference geometries with bare Gaussian kernels under both conventions, compares them with the published Hirshfeld-I charges of the source, and keeps the convention that reproduces them. The same comparison checks the sign convention of Δχ for the pair order of the table. The result and the comparison are recorded in the Reference_Dataset entry (`derivation`) and in `docs/physics-electrostatics.md`.

**SQE edge rule (covalent bonds only).** The source transfers charge only through covalent bonds, never through hydrogen bonds. The BO_Graph contains intermolecular H···O contacts with BO_σ > BO_ON (G39), so it cannot be used unfiltered. Rule: an SQE edge is a BO_Graph edge with BO_σ > `bo_sqe_on`, a preset constant with BO_ON ≤ `bo_sqe_on` < `bo_full`. Task 5.33.1 chooses `bo_sqe_on` above the largest H···O BO_σ in the G39 water-dimer scan and in a `water_liquid` run, and below the BO_σ of a covalent O–H stretched to its transition-state length on the `oh_h2` Path_Profile, and records both distributions. The threshold is smooth because s_e starts at `bo_sqe_on`, so proton transfer turns the new bond's transfer on continuously. A "one covalent partner per H" rule was rejected because the partner switch is discontinuous. If the two distributions overlap, the rule becomes a smooth weight on H edges, s_e·S(BO_e / max BO of that H), recorded in the same place. The fragments of D10 stay the BO_Graph components; charge is then conserved on the (finer) components of the SQE edges, which keeps every fragment sum exact.

**Fallback for elements and pairs without HSTF rows.** HSTF covers H, C, N, O, F, S, Cl, Br and the pairs listed in the research table. At scene load, if the scene contains an element outside the eight (Na, Ca, …), or a BO_Graph edge whose element pair has no HSTF row (H–F, H–Cl, H–Br, H–H, F–F, Cl–Cl, O–F, …), the whole scene runs the reference QEq model under the `sqe-*` preset, with no SQE/QEq mix in one system. Noble gases (He, Ne, Ar, Kr, …; the pair-table noble flag) are covered without a row (maintainer decision, follow-up to task 5.33.1): they never form BO_Graph edges, so each is a one-atom fragment with charge fixed at its formal charge 0, no χ/η needed, and no unknown in the solve; it stays in the coordinate frame and, with q = 0, has no Coulomb interaction. A noble atom with a non-zero formal charge is not covered. The run header lists covered noble gases as `noble=Ar`. The run header, the Matrix_Row (`charge_model_used`), and the Fidelity_Report state the fallback and the missing elements or pairs per scene. If an uncovered pair becomes a BO_Graph edge during an SQE run, it gets no split charge; the solver statistics count it and the run summary reports it, because switching models in the middle of a run would make the energy jump. With this rule `nacl_dissolve_3d`, `caf2_control`, `caf2_precipitate` (Na, Ca), `mol_hf`, `mol_hcl`, `nh3_hcl` (H–F, H–Cl), and the H₂ scenes (H–H) run the reference model under `sqe-*`. EEQBC (task 5.34) covers them.

**Bond hardness (bond-order dependence).** κ_e = κ⁰_{ij} / s_e², with the smooth bond weight s_e = smoothstep((BO_σ,ij − `bo_sqe_on`)/(`bo_full` − `bo_sqe_on`)) clamped to (0, 1], `bo_full` a preset constant (default 0.9), and smoothstep the C² quintic 6t⁵ − 15t⁴ + 10t³. As BO_σ → `bo_sqe_on`⁺ (≥ BO_ON), s_e → 0 and κ_e → ∞, so the equilibrium split charge p_e ∝ s_e² → 0. Charge transfer across a bond therefore vanishes smoothly as the bond breaks, which gives continuous energy and forces through the threshold crossing and leaves no charge stranded on an edge that drops out of the BO_Graph. κ⁰_{ij} is the per-pair HSTF bond hardness (with the S1 convention applied).

**Fragments and formal charges.** Unchanged from 5.16 and shared from `qeq.rs`: `frag_of[cap]`, `frag_q[cap]` from the union-find over the BO_σ > BO_ON edge set (`scratch.excl12`), the reported-bond list never read (Req 21.9, 21.10), `assign_formal` giving each fragment's formal sum round(Σ q_fixed) to its heaviest atom (D9), and `frag_changes` counted per frame. Because transfer vanishes at BO_ON, a fragment split or join moves no charge, so the energy is continuous across it (D10, D15).

**Solve.** Conjugate gradient on (Tᵀ H T + K) p = −Tᵀ(χ^eff + H·formal) in the split-charge variables. The matrix is symmetric; K adds a strictly positive diagonal (every κ_e > 0 for s_e ≤ 1), which both regularises the near-singular atomic H that makes the QEq solve fail (R2) and removes the need for the fragment-mean projection, since the split-charge space already encodes fragment conservation. The matrix–vector product is applied on the fly: expand p to atomic increments with T, apply H through the cached per-pair kernel values `scratch.qeq_v[p]` (one pass, built once per solve, shared with the reference path) and the Ewald k-space potential under `sqe-ewald`, contract back with Tᵀ, then add K·p. Warm start from the stored p_e of the previous solve (edges that are new this solve start at 0). Iteration budget `max_iter` (default 100) and tolerance `tol` (default 10⁻⁹ eV in the split-charge gradient ‖∂E/∂p‖_∞); the budget is raised from the QEq 60 because the edge count exceeds the atom count. Fixed operation order (slot order, then pair-list/edge order) with libm transcendentals makes the CLI and wasm results bitwise equal (Req 21.6).

**Buffers and allocation.** The split charges `sqe_p`, the search direction, residual, and H·p live in `scratch.sqe_*` sized to `pair_cap` (an edge is a subset of the pair list); the incidence is implicit (each pair-list entry carries its own (i, j) and sign, no stored matrix). `κ_e` and `s_e` reuse `scratch.qeq_v`'s sibling buffers. All are allocated in `Scratch::with_capacity(cap)` at scene load; the solve and the force loop allocate nothing (Req 6.1), verified by `alloc.rs`.

**Reuse of `elec.rs` and `elec_ewald.rs`.** The pair term vᵢⱼ and its derivative come from `elec::Kernel::pair` / `elec::pair` with Gaussian shielding (DSF or Ewald real space), identical to the `coul-*` and `qeq-*` presets; the Ewald reciprocal part uses `elec_ewald::recip_tables` (built once per solve from the current positions) and `elec_ewald::recip_potential` (per matrix–vector product), the same functions the reference QEq solve and the force loop call. No electrostatics code is duplicated in `sqe.rs`.

**Forces and energy consistency.** At the converged p the split charges are stationary (∂E/∂p = 0), so by the envelope theorem dE/dr = ∂E/∂r at fixed p. That partial derivative has three parts: the pair-kernel derivative times qᵢqⱼ summed over the pair list (Hellmann–Feynman, the same expression as the reference presets); the bond-hardness term ½ p_e² ∂κ_e/∂r = −κ⁰ p_e² s_e′/s_e³ · ∂BO_σ/∂r / (`bo_full` − `bo_sqe_on`), because κ_e depends on r through BO_σ; and the Δχ term Δχ_ij (qᵢ − qⱼ) ∂s_e/∂r. BO_σ(r, r0) is a pair function, so both extra terms are pair forces along the edge. The bond-hardness term stays finite as s_e → 0 because p_e ∝ s_e². (The earlier text said the κ p² piece had no r dependence; that was wrong once κ_e depends on BO_σ.) Force–energy consistency is checked to 10⁻⁶ by finite differences (Property 12 and the task's FD test), including configurations with an edge near `bo_sqe_on`.

**Scheduling.** `qeq::due` and the `interval` field are unchanged: a solve runs before force call c when c % interval == 0 (default once per frame; `sqe-dsf-sub1` uses 1 for the energy-conservation comparison). Between solves each force call uses p_e = s_e²·p̃_e with the reduced split charge p̃_e = p_e/s_e² stored at the last solve, so the charges track small motions without a resolve, a bond that weakens between solves releases its transfer smoothly, and ½κ_e p_e² = ½κ⁰ s_e² p̃_e² stays bounded. The forces at those calls include the s_e chain-rule terms of p_e; they are not envelope-consistent, which is why `sqe-dsf-sub1` exists for energy-conservation checks. **Solver settings are part of each preset.** `interval`, `max_iter`, and `tol` change trajectories, so each `sqe-*` and `eeqbc-*` preset fixes its own values, and changing one is a new preset, not a runtime option (Property 1, Req 21.6).

**Failure (Req 21.7).** If the gradient tolerance is not reached within `max_iter`, or pᵀ(TᵀHT+K)p ≤ 0 (should not occur for κ > 0, but guarded), the previous split charges and the previous `atoms[b+10]` charges are kept, `st.overflow += 1`, and `OBS_QEQ_FAIL` is set for the frame. The regularisation makes this far rarer than under QEq (R2).

**Output.** Partial charges q_i live in `atoms[b+10]` under a Charge_Model preset, so the snapshot, `--atoms`, and the parity hash cover them (Req 4.2). Under other presets that column keeps the scene's fixed charge.

Presets: `sqe-dsf`, `sqe-ewald`, `sqe-dsf-sub1`, and `polar-1` (the Phase B combined candidate: the Charge_Model preset accepted at the fold, `sqe-dsf` or `eeqbc-dsf` (task 5.27), + `g15-lj` + `g17-excl` + `g18-cells` + `g19-bo-dyn`, built only from the accepted defect presets). Reference presets kept for comparison (not fold candidates, not in `polar-1`): `qeq-dsf`, `qeq-ewald`, `qeq-dsf-sub1`, the plain-QEq model of task 5.16, unchanged.

**Kept and replaced.** Kept from the 5.16 code: the fragment union-find and `frag_of`/`frag_q`/`frag_changes` (`qeq.rs`), `assign_formal` and the D9 formal charges, `QeqStats` and the `OBS_QEQ_FAIL`/`OBS_FRAG_CHANGES` Observables, the `atoms[b+10]` charge slot, the `qeq::due` scheduling and the `interval` field, the `elec.rs`/`elec_ewald.rs` kernels, and the plain-QEq solver itself (now reached only by the `qeq-*` reference presets). Replaced: the Charge_Model's unknowns (atomic charges → edge split charges), the projected-CG-with-affine-constraint solver (→ unconstrained CG on TᵀHT+K), the energy (η without a separate self term, the κ p² bond-hardness term, and the s_e·Δχ bond electronegativity correction), the Gaussian widths for SQE (Cordero-based instead of Open Babel R), and the `charge_model` config variant (`Qeq` → `Sqe` with the HSTF source, `bo_sqe_on`, and `bo_full`; `Qeq` retained for the reference presets). `docs/physics-electrostatics.md` documents both.

#### EEQBC: second Charge_Model option (task 5.34)

**Model.** EEQBC (Froitzheim, Müller, Hansen & Grimme 2025) is ported from grimme-lab/multicharge (Apache-2.0; `model/eeqbc.f90`, `param/eeqbc2025.f90`, `param.f90`) into a new `wasm-kernel/src/physics/eeqbc.rs`, with the Apache-2.0 attribution in the file header and a new `THIRD_PARTY_NOTICES.md` at the repository root (multicharge and mctc-lib, licence text, copied parameter tables). Read from the reference source (the paper is normative; task 5.34.1 checks the equations against it): per atom, a coordination number CNᵢ (erf counting function with covalent radii, exponent 2.0, capped at 8) and a local charge qlocᵢ (the electronegativity-weighted CN plus Q/N); an effective electronegativity xᵢ = −χᵢ + k^CN_χ,i·CNᵢ + k^q_χ,i·qlocᵢ; an effective width Rᵢ = radᵢ(1 − kcnrad·CNᵢ/avg_cnᵢ^0.75); and an effective hardness ηᵢ + k^q_η,i·qlocᵢ + √(2/π)/Rᵢ. The bond capacitance of a pair is c_ij = √(capᵢ capⱼ)·½[1 + erf(−kbc(r_ij − rvdw_ij)/rvdw_ij)] with kbc = 0.60, and C is the Maxwell capacitance matrix (C_ij = −c_ij, C_ii = Σⱼ c_ij). The charges solve A q + λ·1 = C x with Σq = Q (the scene's total Formal_Charge), where A_ij = −c_ij·erf(r/√(Rᵢ² + Rⱼ²))/r for i ≠ j and A_ii = (effective hardness)·C_ii + 1. The model energy is E_bc = ½ qᵀA q − qᵀC x. Atomic units are converted once at load (1 bohr = 52.917721 pm, 1 Eh = 27.211386 eV). The pairwise vdW radius rvdw follows the reference convention exactly (Å values used as bohr, research table), because kbc was fitted with it.

**What follows for the port.** Every off-diagonal element of A carries the factor c_ij, so A is short-ranged: beyond the capacitance range the charge equations have no coupling, and the reference periodic path has no reciprocal-space part in A. Truncating c_ij therefore loses only the erf tail, and the choice of DSF or Ewald does not change the charges. DSF or Ewald only sets the interaction energy of the resulting charges in the dynamics. The model needs no BO_Graph, so it has no H-bond exclusion rule and no fragment bookkeeping, and bond breaking is smooth by construction. It conserves only the total charge Σ Formal_Charge of the scene: charge can move between BO_Graph fragments that are capacitively coupled, which is the electron-transfer behaviour Phase C needs. This also means EEQBC does not satisfy the per-fragment conservation of Req 21.2; Req 21.14–21.15 state its total-charge rule.

**Cutoff.** c_ij is evaluated on the existing pair list and multiplied by a C² taper over the last 50 pm before the capacitance cutoff r_cap, so charges, energy, and forces stay continuous when a pair leaves the range. r_cap is the smallest distance at which ½erfc(kbc(r − rvdw)/rvdw) ≤ 10⁻⁶ for the largest rvdw pair of the scene, capped at the pair-list cutoff R_CUT = 800 pm. For large pairs (Na, Cl, Ca) the tail at 800 pm can be well above 10⁻⁶. Task 5.34.1 tabulates the tail at R_CUT for every Element_Table pair, and task 5.34.2 measures the charge error against a dense solve. A capacitance pair list longer than R_CUT is a follow-up only if that error exceeds the Charge_Model band. CNᵢ and qlocᵢ use the reference's 25 bohr (1323 pm) cutoff in multicharge; the port truncates them at R_CUT with the same taper, and the same test measures that error.

**Solve.** Projected CG on the constraint Σq = Q, with one global constraint (the 5.16 projected-CG code with a single fragment). A is symmetric and expected to be positive definite on the constraint subspace (its diagonal (effective hardness)·C_ii + 1 dominates); the pᵀAp ≤ 0 guard of the failure path catches the exceptions. Matrix–vector products are applied on the fly from per-pair values A_ij cached once per solve. The solve warm-starts from the previous charges, uses preallocated buffers, and performs no allocations. `max_iter`, `tol`, and `interval` are fixed per preset. Isolated atoms (no capacitive partner) have C_ii = 0 and get q = −λ, which the model uses to spread the net charge. Failure handling is as for SQE (Req 21.7).

**Energy and forces in dynamics.** E_bc is a charge-model functional with a capacitance-weighted, short-ranged Coulomb part, so it is not the physical electrostatic energy. The dynamics uses the Electrostatics_Solver energy E_elec(q, r) of the EEQBC charges through `elec.rs`/`elec_ewald.rs` (Gaussian-shielded kernel with the EEQBC widths, DSF or Ewald, no duplicated electrostatics). The charges do not minimise E_elec, so the force includes the charge response. One adjoint CG solve per charge solve, A z = ∂E_elec/∂q on the constraint subspace, gives F = −∂E_elec/∂r|_q + zᵀ ∂(C x − A q)/∂r, with ∂(C x − A q)/∂r assembled per pair from the capacitance, width, and kernel derivatives and from the coordination-number and local-charge chain-rule terms (∂CN/∂r, ∂qloc/∂r, both pair sums). This is the sparse analogue of the reference's dense dq/dr. Finite differences check it to 10⁻⁶ (Property 12). Open point E1: task 5.34.1 confirms against the paper that the physical energy should be E_elec of the EEQBC charges and not E_bc. If it should be E_bc, the forces become the envelope-theorem gradient ½qᵀ(∂A)q − qᵀ∂(Cx) without the adjoint solve, and DSF/Ewald then supplies only the long-range remainder. The decision is recorded in `docs/physics-electrostatics.md`.

**Why a cutoff CG port, not the reference dense solve.** The reference assembles the dense (N+1)×(N+1) matrix A, the dense capacitance matrix, and the dense position derivative of A (3·N·N), then factorizes A (Bunch–Kaufman) per solve. At 4096 atoms each N×N f64 matrix is 134 MiB, about 0.5 GB in total with the derivative. The factorization costs about N³/3 ≈ 2·10¹⁰ flops per solve, and the dense charge-response product about 10¹¹. The cutoff port needs only per-pair buffers (`pair_cap` entries, 5 MiB each at 4096 atoms) and O(N·neighbours) work per CG iteration.

**Why a separate preset, not a fallback inside SQE.** SQE (HSTF) and EEQBC are separate fits with different reference charges, different energy expressions, and different conservation rules (per BO_Graph fragment vs total). Using EEQBC for the atoms or pairs that HSTF does not cover, and SQE for the rest, would give one system two inconsistent parameter sets and no single energy whose gradient is the force. Each scene therefore runs one Charge_Model, chosen by the preset.

**Presets.** `eeqbc-dsf` and `eeqbc-ewald` (`ChargeModel::Eeqbc`), preset-first, never `BASELINE`. They are compared with `sqe-*` head to head at the Phase B fold (task 5.27). EEQBC is the full-element reference for Phase C. Until task 5.34.5 has measured its per-frame cost, it is mainly a CLI and validation model.

**Reference_Dataset.** One entry per parameter source: the EEQBC element table (rows for the Element_Table elements, generated into the kernel table under Property 22; the full Z = 1–103 source stays in the dataset), the global constants, the pairwise vdW radii, and the Pauling electronegativities, each with the source, the licence, and the unit conversion as `derivation`.

#### Dynamic charges (task 11.10, optional)

The split charges (or, for a QEq-type model, the atomic charges) become dynamic variables propagated with the atoms. The Lagrangian is L = Σ½mᵢvᵢ² + Σ_e ½M_p ṗ_e² − E(r, p), with a fictitious charge mass M_p and weak friction or a low-temperature thermostat on the charge degrees of freedom (fluctuating-charge dynamics, Rick, Stuart & Berne 1994; inertial split charges, Nistor & Müser 2009). The alternative is a time-reversible extended Lagrangian with an auxiliary p tethered to the last solved split charges (Niklasson 2008; for QEq, Nomura et al. 2015). The dissipative split-charge formalism (D-SQE, J. Chem. Phys. 161, 184112, 2024) is background only; its code is GPL-3.0 and is not copied. Target: about one CG solve per frame or fewer, with energy drift comparable to `sqe-dsf-sub1`. Edges near `bo_sqe_on` have κ_e → ∞ and therefore an unbounded charge frequency. For s_e below a preset s_min, those edges are slaved to their instantaneous equilibrium (one local update per edge) instead of being integrated. New edges start at p = 0, ṗ = 0. The charge kinetic energy is reported with E_tot, and the drift test uses E_tot + KE_charge. Preset `sqe-xl`, compared with `sqe-dsf` on energy drift and T48 timing.

#### Charge_Model cost and long-term plan

- **Cost per force call.** Fixed charges cost nothing. SQE and the reference QEq cost about the same per CG iteration (one pair-list pass plus the incidence expansion and contraction for SQE). SQE needs fewer iterations because K regularises the matrix. Cutoff EEQBC costs more: per solve it builds the CN, qloc, and capacitance terms, and the force needs one adjoint solve plus the chain-rule pair sums.
- **Long range.** Under Ewald every CG iteration also needs a reciprocal-space potential, which multiplies the per-iteration cost. Under DSF the product is one pair-list pass, linear in N. For EEQBC the long-range choice affects only the energy and force evaluation, not the solve.
- **GPU.** Matrix-free CG is a sequence of pair-list passes and reductions, which maps to the GPU plan (Future Work). Dense factorizations do not.
- **Coverage.** SQE (HSTF) covers 8 elements (H, C, N, O, F, S, Cl, Br) and the listed pairs. EEQBC covers Z = 1–103.
- **Coupling to bonding.** SQE depends on BO_Graph edges (edge set, s_e, fallback rule), so changes to the bond-order model or the BO_Graph change SQE charges. EEQBC uses only distances, CN, and its own capacitance, so it does not depend on the BO_Graph.
- **Plan.** SQE + DSF ships first as the interactive model (task 5.33). EEQBC follows as the full-element reference (task 5.34), and the two are compared at the fold (task 5.27). Dynamic charges (task 11.10) are the main future speed gain, because they replace most CG solves with one propagation step per substep.

### 10. Phase B scenes, relax mode, and tests (Req 24–26)

`--relax` (new `src/bin/qas_sim/relax.rs`): FIRE minimisation at 0 K with the active preset until |F|_max < 10⁻⁴ kJ/mol/pm or 20000 steps; prints the relaxed geometry, partial charges, per-molecule dipoles, and E_tot. Molecule scenes `mol_h2o`, `mol_hf`, `mol_hcl`, `mol_nh3`, `mol_nacl` hold one molecule in a 4000 pm box; `water_dimer` holds two. `--relax-pair a,b --scan` gives the dimer binding energy as E(dimer) − 2E(monomer).

| Scene / mode | Content | Test (Req) | Compared with |
|---|---|---|---|
| `mol_*` with `--relax` | one molecule | T42 (24.2) | dipoles |
| `nacl_crystal` with `--relax` | 4×4×4 conventional cells, 512 ions, a = 564.02 pm start, `sqe-ewald` and `coul-ewald` with ±1 formal charges | T43 (22.5) | lattice energy, lattice constant |
| Madelung check | 512 unit charges, rock salt, Ewald, no other terms | unit test (22.4) | 1.747565 within 10⁻⁴ relative |
| `water_dimer` with `--relax` | (H₂O)₂ | T44 (24.3) | 20.88 kJ/mol, R_OO |
| `water_liquid` | existing | T45 (24.4) | H_Bond_Count, Luzar–Chandler criterion, 3.61 ± 0.10 plus Reference_Tolerance (D25) |
| `water_liquid` | existing, 1000 + 5000 frames, `traj` detail | T67 (24.6) | g_OO peak 280(1) pm and height 2.57(5), O–O coordination 4.3(2), g_OH and g_HH first intermolecular peaks (Soper 2013) |
| `oil_water` | 32 CH₄ + 112 H₂O (496 atoms), 1750 pm, random mixture | T46 (25.2) | like-neighbour fraction gain ≥ 0.10 |
| `nh3_hcl` | 32 NH₃ + 32 HCl (192 atoms), 2400 pm, 298 K | T47 (25.4) | ≥ 50 % NH₄⁺Cl⁻ ion pairs |
| `water_liquid --bench` | `sqe-dsf` + solver vs `baseline` in one run | T48 (26.1) | ≤ 2.0× |

The NH₃·HCl gas-phase 1:1 complex is hydrogen-bonded rather than an ion pair; ion pairs form in aggregates. T47 therefore needs the scene density to allow aggregation within the window (risk R7).

`--molecules` and Matrix_Row `molecules` detail add `dipole_D` per molecule (Req 24.1).

### 11. Composition model (Req 27, 28)

**Tables.** `reference/nuclides.v1.json` and `reference/elements.v1.json` are the single JSON sources. `scripts/tables/build.js` writes them from fetched inputs and writes `wasm-kernel/src/tables/nuclides.inc`, `elements.inc`, `ionization.inc`; `scripts/tables/check.js` regenerates in memory and fails on any difference (Req 28.4), and runs in the Check_Command `spec` stage.

Nuclide record:

```json
{ "z": 18, "n": 23, "symbol": "Ar", "mass_u": 40.96450057, "mass_unc_u": 3.72e-7,
  "half_life_s": 6576.6, "half_life_unc_s": 2.4, "abundance": null,
  "modes": [ { "mode": "beta-", "branch": 1.0, "branch_unc": 0, "q_kev": 2492.039, "q_unc_kev": 0.347,
              "levels": [ { "e_kev": 1293.6, "branch": 0.9917, "gammas_kev": [1293.6] } ],
              "spectrum": "allowed", "cdf": [/* 64 points */] } ],
  "source": { "mass": "AME2020", "decay": "ENSDF", "url": "https://nds.iaea.org/relnsd/v1/data?fields=ground_states&nuclides=41ar" } }
```

Coverage (Req 28.1): every stable nuclide of Z = 1–20, 26, 35, 53 (from the API's `abundance` field), every radioactive nuclide used by a scene (³H, ⁸Be, ¹⁴C, ²²Na, ⁴¹Ar; optional ¹²⁸I for T54), and every daughter (³He, ⁴He, ¹⁴N, ²²Ne, ⁴¹K). Branch-level γ energies and intensities come from `fields=decay_rads`. β spectra use the allowed shape with the non-relativistic Fermi function F(Z, E); the build script tabulates a 64-point CDF in kinetic energy per β branch, so the kernel only interpolates. Every half-life, mass, and Q-value carries its uncertainty from the API (Req 7.3).

Element record: Z, symbol, standard atomic weight (natural), max valency, LJ (existing columns for the 16 elements; UFF x₁/D₁ for the 7 new ones), χ, J, R (Open Babel `qeq.txt`), sequential ionization energies from NIST ASD (all charge states), first electron affinity from NIST/Rienstra-Kiracofe et al., Chem. Rev. 102, 231 (2002), or `null` when the anion is unbound, and a `source` per value group (Req 7.4).

**Element index.** `EL_SYMS` gains `He, Li, Be, B, Ne, Al, Si` at 16–22; `N_ELEMENTS = 24` (index 23 unused). `copy_el_table` and `load_pair_table` accept 16-row tables and remap them (Req 3.4). New pairs default to De = 0 with the noble flag (D23).

**Per-atom buffers** (`State.comp: Composition`):

```rust
pub struct Composition { pub z: Vec<u8>, pub n: Vec<i16>, pub ne: Vec<u8>, pub formal: Vec<i8>,
                         pub radioactive: Vec<u16> /* nuclide index or u16::MAX */ }
pub const N_NATURAL: i16 = -1;
```

- **Load.** From `el_idx` and the bracket SMILES: Z from the element, N from an isotope label or Natural, n_e = Z − formal with the formal charge from D9. Mass: Natural keeps `atoms[b+9]`; explicit N uses `mass_u + (n_e − Z)·m_e` (m_e = 5.48579909·10⁻⁴ u, CODATA 2018) (Req 27.3, 27.5).
- **Derive.** `composition::derive(st, slot)` rewrites `el_idx`, LJ columns `atoms[b+11..13]`, reax columns, mass, formal, and `radioactive` from the tables. It runs at load and after each Composition_Event, before the next force evaluation (Req 27.4).
- **SMILES.** Brackets accept `[<mass number>?<symbol><charge>?]` with charge `+`, `-`, `+2`, `-2`, `++`, `--` (Req 27.6). The mass number maps to N = A − Z.
- **CLI.** `--atoms` adds `z n ne q formal` columns (Req 27.7).

**Snapshot v2 (Req 27.8).** `simProtocolLayout.js` bumps the header version to 2 and adds a per-atom block `[z, n, ne, formal, q_partial]` (float64). `simCoreSnapshot.js` writes it from `wasm_get_composition()` and the atom buffer; `simProtocolDecode.js` decodes it. Version-1 snapshots still decode (no composition fields).

### 12. Composition_API and ionization (Req 29, 30)

```rust
pub enum Op { AddE, RemoveE, AddP, RemoveP, AddN, RemoveN }
pub enum CompError { NoNuclide, ZBelowOne, NNegative, NeNegative, UnboundAnion, BadSlot }
pub fn apply_op(st: &mut State, slot: usize, op: Op, cause: Cause) -> Result<CompEvent, CompError>;
```

- Pending operations: a fixed ring `st.pending_ops[64]` of `(frame, slot, op)`. The CLI `--tickle <frame>:<slot>:<op>` and the wasm `wasm_tickle(slot, op)` (applied at the start of the next frame in the worker) enqueue; step 1 of the frame pipeline drains entries with `frame ≤ frame_count` (Req 4.4, 29.6).
- Validation first; on error the state is unchanged and the code is returned (Req 29.4). On a Natural atom, a Z or N change first sets N to the most abundant nuclide (Req 29.5).
- Energies: removing an electron from charge state q costs IE_{q+1}; adding one to state q releases EA(q), where EA(0) is the first electron affinity and EA(q > 0) = IE_q; adding or removing a nucleon changes the rest mass by the Nuclide_Table mass difference. Each is written into the Composition_Event and the Energy_Ledger (Req 29.2, 30.1, 30.2).
- Momentum is kept: v_new = v·m_old/m_new; the KE change goes to external work (Req 29.3).
- Composition_Event: `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]`, `MAX_COMP_EVENTS = 128` per frame, overflow counted.

### 13. Electron transfer (Req 31)

`wasm-kernel/src/physics/transfer.rs`, preset `etransfer` (with `dsf-long` for T52). Once per substep, for donor/acceptor candidates (atoms whose next IE < 1000 kJ/mol and atoms with EA > 0 or a cation charge), in (donor slot, acceptor slot) order with minimum-image distance r ≤ R_ET = 1200 pm:

ΔE = IE_d − EA_a + ΔE_coul(r), with ΔE_coul the change in the bare Coulomb pair energy of the two atoms (K·(q_d + 1)(q_a − 1)/r − K·q_d·q_a/r). If ΔE < 0, the transfer happens: two Composition_Events, ledger ionization += IE_d − EA_a, and −ΔE goes into relative kinetic energy along the pair axis with momentum conserved (Req 31.1, 31.2). One transfer per atom per substep. Deterministic; the `Transfer` stream is reserved for a later Landau–Zener variant.

`harpoon_nacl`: 16 Na + 16 Cl atoms, 4000 pm box, 298 K, 6000 frames. T52 records r at each transfer and compares the mean with R_c = 943.4 pm (Req 31.5).

### 14. Decay_Engine (Req 32)

`wasm-kernel/src/physics/decay.rs`, preset `decay` (and `decay-ncap` for the optional capture).

- Per nuclide at load: λ = ln 2/t½, p = −expm1(−λ·s·Δt) with s the Decay_Time_Scale (`--decay-scale`, scene default, wasm `wasm_set_decay_scale`).
- Per substep, for each slot with `radioactive != MAX`, in slot order: `u = uniform(seed, Decay, frame, sub, slot, 0)`; if u < p, choose the mode with draw k = 1 over cumulative branches, the level with k = 2, then apply.
- **Apply** (all modes): new (Z, N) from the mode; n_e unchanged except EC (n_e − 1). Excess electrons beyond the bound limit (Z + 1 if EA > 0, else Z) are emitted as electrons with zero kinetic energy (shake-off). The kinetic energy release Q_kin = Q − E_level splits by mode:
  - α (and n): two-body, exact non-relativistic momentum balance in the parent rest frame, isotropic direction from k = 3,4.
  - β⁻/β⁺: T_e by inverse CDF (k = 5), electron direction (k = 6,7), neutrino direction (k = 8,9); the neutrino momentum magnitude solves the exact energy balance with the daughter recoil (a quadratic in |p_ν|), so energy and momentum close to rounding (Req 32.4–32.6).
  - EC: neutrino only (two-body).
  - γ (isomeric or cascade): photon energy E_level, isotropic, recoil from the photon momentum.
- Daughter velocity = (p_parent − Σ p_particles)/m_daughter (Req 32.5). Units: momentum in amu·pm/fs; for relativistic particles p = √(T(T + 2mc²))/c, c = 299792.458 pm/fs.
- Decay_Event `[frame, sub, slot, z0, n0, z1, n1, mode, q_kev, n_particles, first_particle]` into `st.decay_log[MAX_DECAY_LOG = 256]`; beyond capacity decays continue and `overflow` counts the unlogged events (Req 32.7). `--events` prints them (Req 32.8). The Observables gain cumulative counts by mode.

### 15. Particle_Transport (Req 33)

`wasm-kernel/src/physics/particles.rs`. Buffer `MAX_PARTICLES = 256` per substep with kind, position, direction, kinetic energy, travelled length.

- γ and ν: removed at creation; energy to escaped (Req 33.7).
- e⁻, e⁺, α, n: walk the straight line in 25 pm segments, wrapping periodically, up to `max_path_pm` (scene parameter, default 50 nm). For each segment, energy loss ΔE = S_ref(E)·ρ_ref·(n_e,local/n_e,ref)·ds with S_ref from the ESTAR/ASTAR table (water, or Ar for argon scenes), n_e,local the electron count of atoms within 200 pm of the segment midpoint divided by the sphere volume. ΔE is shared among those atoms by electron count (Req 33.2).
- Each atom accumulates deposited energy within the substep. When the accumulation exceeds the atom's next IE, the atom is ionized through `apply_op(…, Cause::Deposition)` and the electron is emitted as a secondary with the excess, transported the same way (Req 33.3). Any remainder above IE goes to atom KE up to `ke_cap = 50 kJ/mol` per atom per substep; the excess stays with the particle (Req 33.4).
- Stop: e⁻ below 25 eV attaches to the nearest atom with EA > 0 or a cation (attachment path), else to a scene-level free-electron counter that the next attachment draws from. α below 25 eV becomes a He²⁺ atom at its position, which takes two electrons through the attachment path, first from the free-electron counter, then by transfer from the nearest atoms (Req 33.5). e⁺ below 25 eV annihilates with one electron of the nearest atom (ionizing it, the IE paid from the positron's remaining energy) and emits two 511 keV γ with opposite directions, recorded as escaped (Req 33.6).
- Optional `decay-ncap`: thermal neutrons are captured with the Reference_Dataset cross sections; the capture γ recoil goes to the capturing atom (Req 33.9).
- A post-substep check sets non-finite positions, velocities, or forces to an error flag and stops the run with an error code; the property test asserts it never fires (Req 33.10).

### 16. Energy_Ledger (Req 33.8, 36.3)

`wasm-kernel/src/physics/ledger.rs`: `[ke, pe, particle_ke, rest_mass, ionization, escaped, thermostat, external]` in kJ/mol per frame. `thermostat` accumulates the KE change of the O step (computed as KE after O minus KE before O per substep); `rest_mass` is Σ atom masses·c² relative to the frame-0 value plus particle rest masses. `--obs` and the Matrix_Row add `ledger_sum` and `ledger_drift_max`.

### 17. ZPE reporting (Req 35)

`--pair-profile A,B --isotopes <A>,<B>` (mass numbers) adds `# de_kj=… omega_cm=… zpe_kj=… d0_kj=…`. ω = α·√(2D_e/μ) in fs⁻¹ from the kernel's well (curvature from the profile fit at r_e for tapered or overridden pairs, D_e = −min E), ZPE = ½ħω with ħ = 63.507799 amu·pm²/fs (CODATA ħ and N_A), converted to cm⁻¹ by ω/(2πc). T56 runs H₂, HD, D₂ (Req 35.2); T3 is unchanged (Req 35.4).

### 18. Tunneling_Model (Req 36)

`wasm-kernel/src/physics/tunnel.rs` and `jet.rs`, preset `fh-tunnel` (`tunneling: Tunneling::FeynmanHibbs`).

- Pair terms (Morse, Pauli, LJ, electrostatics) of pairs with a hydrogen isotope: add ΔV = (ħ²β/24)(1/mᵢ + 1/mⱼ)(u″ + 2u′/r) and its exact derivative, using analytic u′, u″, u‴ per term.
- LEPS triples with a hydrogen isotope: the triple energy is written once, generic over a number type; `jet.rs` provides a third-order forward-mode jet in three variables (20 coefficients) used to obtain ∂E/∂rₖ, ∂²E/∂rₖ², and the derivatives of the distance-decomposed Laplacian. Jets are stack values; no allocation.
- β = 1/(R·T_bath). The correction is a potential, so NVE runs conserve the Energy_Ledger (Req 36.3). No random numbers are drawn (Req 36.2).
- `tunnel::transmission(v2_barrier, mu, t_k) = exp((ħβ)²·|V″‡|/(24μ))` is the reported factor for a barrier of curvature V″‡ < 0; ≥ 1, decreasing in μ, → 1 as T → ∞ (Req 36.4).

### 19. Rate_Estimator and rare-event mode (Req 37)

`scripts/validate/rates/`:

- `estimator.js`: `bimolecular({ events, nA, nB, volumeNm3, timePs })` → k in cm³ molecule⁻¹ s⁻¹ = events/(t·c_A·c_B·V) with unit conversion, plus the exact Garwood 95 % interval from χ² quantiles (regularised-gamma inverse by bisection) (Req 37.3, 37.4). `unimolecular` and `firstOrderFromSurvival` for T33.
- `wham.js`: WHAM on umbrella histograms (fixed iteration count 2000, tolerance 10⁻⁸ kJ/mol), returns W(ξ).
- `bc.js`: k_TST = ½⟨|ξ̇|⟩_{ξ‡}·e^{−βW(ξ‡)}/∫_{ξ<ξ‡} e^{−βW}dξ per reactant pair, converted to bimolecular with the box volume; κ from 64 shooting trajectories per temperature (Matrix_Sweep over seeds) as Σ ξ̇₀·θ(ξ(t) − ξ‡)/Σ ξ̇₀·θ(ξ̇₀) at t = 300 fs.
- CLI `--umbrella <slotA>,<slotB>,<slotC>:<xi_pm>:<k>` adds a harmonic bias on ξ (CLI-side force, kernel unchanged) and writes ξ per frame; the Matrix axis `umbrella` lists windows (−150 … +150 pm, 4 pm steps).

T57: scenes `kie_cl_h2` and `kie_cl_d2` (1 Cl + 1 H₂ or D₂ in a 3200 pm box with 30 Ar as heat bath, 298 K) run in rare-event mode; KIE = k_H/k_D within Rate_Tolerance of 7.5 (Req 37.1). T58 (gating): `d_h2` (1 D + 1 H₂ + 30 Ar) at 200 K (rare-event) and 1000 K (rare-event and direct counting cross-check), with and without `fh-tunnel`. The `fh-tunnel` rate must lie within Rate_Tolerance of 1.50·10⁻¹⁸ cm³ molecule⁻¹ s⁻¹ (200 K, Mitchell & Le Roy) and 2.58·10⁻¹² (1000 K, Michael & Fisher); the classical rate and the enhancement factor are reported (Req 37.2). T65 (Secondary_Target_Test): `h_h2` (1 H + 1 H₂ + 30 Ar) under `fh-tunnel` at the same two temperatures; the kernel counts every atom exchange (classical atoms are distinguishable) and compares with the theory entry converted to that definition (D21, Req 37.5, 37.6).

### 20. Browser exposure (Req 9)

- Lab_Drawer: every new scene has an Experiment_Catalog entry (`src/data/experimentCatalogScenes.js`, split files `experimentCatalogPhaseA.js` … to stay ≤ 150 lines) with `expected_products` (Req 8.1, 9.1).
- Preset selector: already lists `wasm_list_configs()`; a web-test-runner test asserts every new preset appears (Req 9.2).
- Inspector (`src/sim/inspectors.js` split into `inspectorAtom.js`, `inspectorMolecule.js`): partial charge, Formal_Charge, Z, N or "natural", n_e, symbol, mass number; molecule net charge and |μ| in D; six buttons sending `simClient.tickle(slot, op)` (Req 9.3–9.5).
- Experiment_HUD: decay counts by mode and "×s" time-scale label when any finite-half-life nuclide exists (Req 9.6, 32.9).
- All values come from snapshot v2 (Req 9.7).
- Parity: `scripts/parity/experiments.js` drives the worker path (worker_threads) for each new Lab_Experiment at its seed and compares Product_Counts, the final state hash, the Decay_Log, Composition_Events, and charges with the CLI Matrix_Row (Req 4.2, 4.3). `scripts/diag/parity-presets.js` gains the new presets (Req 4.5).

### 21. Validation_Suite registration

New registry files, each ≤ 150 lines: `tests/phaseA1.js` (T24 ign, T27–T30), `tests/phaseA2.js` (T31–T36), `tests/phaseA3.js` (T37–T41), `tests/phaseA4.js` (T66), `tests/phaseB.js` (T42–T48), `tests/phaseB2.js` (T67), `tests/phaseC.js` (T49–T53, optional T54–T55), `tests/phaseD.js` (T56–T58, T65), `tests/extras.js` (T59–T64). Each test reports per seed the metric, reference value, band, and pass flag (Req 8.3), from one Matrix_Sweep per invocation (Req 8.2). A test registered with `secondary: true` (T65) is reported at its checkpoint but is not counted as a checkpoint blocker (Req 8.6, 8.8). P3/P4 scene lists come from `--list-scenes`, so new scenes are included automatically (Req 4.1).

### 22. Spin–orbit term (Req 39)

`wasm-kernel/src/physics/spin_orbit.rs`, preset `so-quench` (`spin_orbit: SpinOrbit::Quench { w }` on the then-current `BASELINE`).

- **Centres and states.** Per element, a table `SO_EPS` in `spin_orbit.rs` holds `so_atom_kj` (ε of the free atom) and, for O, `so_oh_kj` (ε of OH X ²Π), indexed by element and checked against the Reference_Dataset entries by a unit test; it is separate from `EL_TABLE`, so `EL_STRIDE` and every existing preset stay unchanged. In Phase C the two columns move into `reference/elements.v1.json` and the generated Element_Table (task 7.2). Values: Cl 3.5184, O 0.9328, OH 0.8327 kJ/mol (research table); F, S, C, Br, I read from NIST ASD by the same degeneracy-weighted formula ε = E̅ − E_ground with E̅ = Σ(2J+1)E_J/Σ(2J+1). H (²S), N (⁴S), Na (²S), and closed-shell atoms have ε = 0 and are skipped.
- **Switching.** With bᵢ = Σⱼ BO_σ,ij (the kernel's `bo_sum`) and bᵢᴴ the part to H partners, define the added bond order x of each state: x = bᵢ for the free-atom state, and for the OH state (O only) x = |bᵢᴴ − 1| + (bᵢ − bᵢᴴ). The factor is S(x) = 1 for x ≤ p, S(x) = 1 − (10u³ − 15u⁴ + 6u⁵) with u = (x − p)/(q − p) for p < x < q, and S(x) = 0 for x ≥ q (C² everywhere). p is the plateau (`so_plateau_bo`, default 0.10), which keeps van der Waals contacts and the bond-order deviation of a vibrating OH at full ε; q is the Quench_Bond_Order. E_SO = −Σᵢ (ε_atom·S(x_atom,i) + ε_OH·S(x_OH,i)).
- **Forces.** dE_SO/dr flows through ∂bᵢ/∂r, which the bond-order pass already computes for the over-coordination term; the term reuses that path and adds no pair loop (Req 39.3). |bᵢᴴ − 1| is not differentiable at 1, but S is flat there (x ≤ p), so the force is continuous.
- **Quench bond order.** q = 0.40 is the starting value. The task sweeps q ∈ {0.25, 0.30, 0.40, 0.50} with Path_Profiles and keeps the smallest q for which S ≤ 0.01 at every T66 barrier maximum (the REF2 convention) and S ≥ 0.99 at r ≥ 300 pm along each entrance channel; if no q meets both, the sweep result goes to `docs/physics-gaps.md` as a new gap. The task also checks that bᵢ of every diatomic at r_e lies within p of its reference state, which Property 36 needs.
- **Well-depth rebase.** For each pair (A, B) whose diatomic quenches a centre, the preset adds Δ = ε_A + ε_B − ε_AB to the pair-table D_e (H–Cl: +3.5184; O–H: +0.9328 − 0.8327 = +0.1001; O–O: +2·0.9328, since O₂ X ³Σg⁻ has no first-order splitting; Cl–Cl: +2·3.5184; ε_AB = 0 for closed-shell diatomics). The pair profile then has the same depth as without the preset (Req 39.7, 39.8, Property 36). The H₂O residual is documented (D24).
- **Outside the preset** the module is not called and no buffer is touched (Req 39.12).

### 23. Atom capacity (Req 6.6–6.11)

- `types.rs`: `ATOM_CAPACITY_LIMIT = 4096`, `MIN_CAPACITY = 512`, `HEADROOM = 256`, `MAX_NBR = 320`; `State::with_capacity(cap)`, `Scratch::with_capacity(cap)`, and `CellList::with_capacity(cap)` replace the `MAX_ATOMS` sizes; `st.cap` and `st.pair_words` are runtime values. Scene load (`scenes.rs`, `bin/qas_sim.rs`, `lib.rs`) computes `cap` and rebuilds state before placing atoms; `wasm_add_atom` returns `-1` when no slot is free (Req 6.9).
- Every `0..MAX_ATOMS` loop and `i < MAX_ATOMS` guard becomes `0..st.cap`; every N² bitset clear clears only active rows.
- The pair list checks `len < pair_cap` before each push; on overflow it sets `OBS_FAULT` with code `PairCapacity` and the step returns (Req 6.9).
- The Fidelity_Tool loads the largest Lab_Experiment of the phase in the Wasm_Build under node and records `memory.buffer.byteLength` (Req 6.11).

## Data Models

### KernelConfig additions (`config.rs`)

| Field | Type | `baseline` value | Used by |
|---|---|---|---|
| `lj_sign_fix` | bool | false | `g15-lj` |
| `excl_strict` | bool | false | `g17-excl` |
| `cells_uniform` | bool | false | `g18-cells` |
| `bo_dynamics` | bool | false | `g19-bo-dyn` |
| `sato_o` | (f64, f64, f64) | (0.18, 0.25, −0.2505) (today's literal) | `leps-oh` |
| `elec` | `Elec` | `Legacy` | `coul-*`, `sqe-*`, `eeqbc-*`, `qeq-*`, `dsf-long` |
| `charge_model` | `ChargeModel { None, Sqe { interval: u8, max_iter: u16, tol_ev: f64, bo_sqe_on: f64, bo_full: f64 }, Qeq { interval: u8, max_iter: u16, tol_ev: f64 }, Eeqbc { … } }` (task 11.10 adds a dynamic-charge variant for `sqe-xl`) | `None` | `Sqe`: `sqe-*`; `Qeq`: `qeq-*` reference presets; `Eeqbc`: below. Solver settings are fixed per preset |
| `charge_model` = `Eeqbc { interval: u8, max_iter: u16, tol_ev: f64, r_cap_pm: f64, taper_pm: f64 }` | variant of `ChargeModel` | — (not in `baseline`) | `eeqbc-dsf`, `eeqbc-ewald` (task 5.34); `r_cap_pm` ≤ R_CUT from the tail rule of Component 9, `taper_pm` 50 |
| `etransfer` | bool | false | `etransfer` |
| `decay` | bool | false | `decay`, `decay-ncap` |
| `neutron_capture` | bool | false | `decay-ncap` |
| `tunneling` | `Tunneling { None, FeynmanHibbs }` | `None` | `fh-tunnel` |
| `spin_orbit` | `SpinOrbit { None, Quench { plateau_bo: f64, quench_bo: f64 } }` | `None` | `so-quench` (p 0.10, q from the task 3.18 sweep, start 0.40) |

The Sato literals move from the `sato` closure in `forces.rs` into `cfg.sato_*` with the same values, so `baseline` and `legacy-40a8639` stay bitwise equal.

### Reference_Dataset extension (`reference/realism.schema.json`, Req 7.2)

- `quantity` adds: `barrier_height`, `reaction_energy`, `activation_energy`, `rate_constant`, `rate_ratio`, `half_life`, `dipole_moment`, `hydration_number`, `coordination_distance`, `density`, `pressure`, `lattice_energy`, `lattice_constant`, `ionization_energy`, `electron_affinity`, `isotope_ratio`, `equilibrium_constant`, `binding_energy`, `crossing_radius`, `heat_capacity`, `vapor_pressure`, `reaction_enthalpy`, `band_position`, `thermal_conductivity`, `stopping_power`, `capture_cross_section`, `radiolysis_yield`.
- `kind` adds: `V_classical`, `E_a`, `k_T`, `k_ratio`, `t_half`, `mu_e`, `mu_0`, `n_hyd`, `rho`, `P_sat`, `U_lattice`, `a_0`, `IE`, `EA`, `ratio`, `K_eq`, `R_c`, `G_value`.
- `unit` adds: `D`, `cm^3/(molecule s)`, `s`, `kg/m^3`, `bar`, `eV`, `J/(mol K)`, `W/(m K)`, `MeV cm^2/g`, `barn`, `1/(100 eV)`, `1`.
- `basis` adds: `reaction`, `crystal`, `ion_solution`, `gas`, `nuclide`.
- `conditions` adds `P_bar`, `phase`, `isotopes`, `spin_orbit` (true for REF2 entries, false for REF1), `hbond_criterion` and `hbond_counting` (T45), `method` and `surface` (theory entries such as T65).
- `quantity` also adds `spin_orbit_stabilization`, `hbond_count`, `rdf_peak_position`, `rdf_peak_height`, `coordination_number`; `kind` also adds `V_classical_SO`, `eps_SO`, `n_HB`, `theory_k_T` (a theoretical rate, allowed only with `method` and `surface`).
- A rate entry may hold `arrhenius: { A, n, Ea_over_R_K, T_min, T_max }` instead of a single `value`; `reference.js` evaluates it at the test temperature and rejects temperatures outside [T_min, T_max].
- `derivation` is required for derived entries (KIE, R_c, mean-speed ratio, Born–Haber lattice energy, HTBH38 uncertainties, Spin_Orbit_Stabilizations from level energies, the T45 band, the Boltzmann-summed T65 theory rate).

### Test-band rules (`metricsStats.js`)

- Reference_Tolerance: |sim − ref| ≤ unc + 0.05·|ref| (existing `isCorrectionCandidate` rule).
- Rate_Tolerance (new `withinRateTolerance`): |log₁₀(sim/ref)| ≤ log₁₀ 3, for `rate_constant`, `rate_ratio`, `half_life` (T50 uses its own binomial band), `equilibrium_constant`, `vapor_pressure`, `thermal_conductivity`, `radiolysis_yield`.

### Kernel buffers (new)

| Buffer | Layout | Capacity |
|---|---|---|
| `comp.{z,n,ne,formal,radioactive}` | per slot | `MAX_ATOMS` |
| `pending_ops` | `(frame u64, slot u16, op u8)` ring | 64 |
| `comp_events` | `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE]` f64 | 128 per frame |
| `decay_log` | `[frame, sub, slot, z0, n0, z1, n1, mode, q_kev, n_part, first]` f64 | 256 per frame |
| `particles` | `[kind, x, y, z, ux, uy, uz, T_kj, path_pm]` f64 | 256 per substep |
| `ledger` | 8 f64 | 1 row per frame |
| `scratch.qeq_v`, `qeq_r`, `qeq_p`, `qeq_ap` | f64 per pair / per slot (shared by the reference QEq solve and the SQE atomic-charge expansion) | `pair_cap` / `cap` |
| `scratch.sqe_p`, `sqe_r`, `sqe_dir`, `sqe_ap`, `sqe_kappa`, `sqe_s` | f64 per edge (one per BO_Graph edge, a subset of the pair list) | `pair_cap` |
| `scratch.sqe_pt` | f64 per edge, reduced split charge p̃_e = p_e/s_e² stored at each solve (Component 9 scheduling) | `pair_cap` |
| `scratch.eeqbc_c`, `eeqbc_a`, `eeqbc_dc`, `eeqbc_da` | f64 per pair: tapered bond capacitance c_ij, matrix element A_ij, and their r-derivatives, built once per solve (task 5.34) | `pair_cap` |
| `scratch.eeqbc_cn`, `eeqbc_qloc`, `eeqbc_x`, `eeqbc_w`, `eeqbc_q`, `eeqbc_r`, `eeqbc_dir`, `eeqbc_ap`, `eeqbc_z` | f64 per slot: CN, local charge, effective electronegativity, effective width, charges (warm start), CG residual, direction, A·d, and the adjoint vector | `cap` |
| `frag_of`, `frag_q`, `frag_n` | per slot / per fragment | `cap` |
| `scratch.so_s` | f64 per slot (S of each Spin_Orbit_Centre state, reported by Path_Profile) | `cap` |
| `ewald_cos/sin_{x,y,z}` | per slot × (kmax + 1) | `cap × 33` |
| `photolysis_pairs` | `(u16, u16)` | `MAX_BONDS` |
| `obs` | adds `qeq_fail` (`OBS_QEQ_FAIL`, set by both the SQE and the reference solve), `n_decay_alpha`, `n_decay_bm`, `n_decay_bp`, `n_decay_ec`, `n_decay_g`, `n_decay_n`, `n_comp_events`, `ledger_sum`, `frag_changes` (`OBS_FRAG_CHANGES`), `fault_code` | `OBS_LEN` 9 → 20 |

All are allocated in `State::with_capacity(cap)` or `Scratch::with_capacity(cap)` at scene load (Component 23), with `cap` the Atom_Capacity and `pair_cap` its neighbour-bounded pair capacity; every buffer is structure-of-arrays with a fixed stride (D26). `tests/alloc.rs` covers a scene per subsystem (Req 6.1, 6.2).

### Matrix_Row additions

`decay_counts` (by mode), `comp_events`, `ledger_drift_max`, `qeq_fail`, `charge_model_used` (`sqe`, `eeqbc`, or `qeq` with the missing HSTF elements or pairs when an `sqe-*` preset fell back, Component 9), `charges_hash` (SHA-256 of the f64 bits of all partial charges at the end), and the `traj:<stride>` detail item. CSV gets the scalar columns; JSONL gets all.

### Wasm exports (new)

`wasm_get_composition() → *const f64` (view), `wasm_tickle(slot, op) → i32` (0 or error code), `wasm_set_decay_scale(s)`, `wasm_decay_log() → (*const f64, len)`, `wasm_comp_events() → (*const f64, len)`, `wasm_ledger() → *const f64`, `wasm_list_configs()` (exists). Views are cached `Float64Array`s rebuilt when `memory.buffer` changes, as `wasmBridgeViews.js` does today.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Numbering restarts at 1 for this spec. After property reflection the following criteria were merged: 2.1, 3.2, 3.4, and 12.5 into Property 1; 3.3, 21.8, and 36.5 into Property 2; 4.2, 4.4, 5.5, and 21.6 into Property 3; 5.2 and 5.4 into Property 4; 5.1 and 5.3 into Property 5; 7.3–7.5 into Property 6; 21.2, 21.3, and 30.3 into Property 8; 21.4 and 21.5 into Property 9; 24.1 and 24.5 into Property 19; 27.2–27.5 into Property 21; 27.6 into Property 21; 28.5 and 28.6 into Property 23; 29.2–29.5 and 29.7 into Property 24; 30.1, 30.2, and 30.4 into Property 25; 31.1–31.3 into Property 26; 32.2–32.6 into Property 28; 33.8, 33.10, and 36.3 into Property 30; 35.1 and 35.3 into Property 31; 37.3 and 37.4 into Property 33; 21.9, 21.10, 23.6, and 23.7 into Property 17; 39.12 into Property 2; 39.2, 39.3, 39.4, and 39.5 into Property 35; 39.7 and 39.8 into Property 36; 6.6, 6.9, and 6.10 into Property 37. Simulation outcomes against reference data (Req 12–20, 22.5, 24.2–24.4, 24.6, 25, 26, 31.5, 34, 35.2, 37.1, 37.2, 37.5, 38.1–38.6, 39.10, 39.11) are integration tests (Target_Tests) and are not listed here.

### Compatibility, parity, determinism

### Property 1: Existing scenes and presets reproduce their start-of-feature output

*For any* Scene_Catalog scene and KernelConfig_Preset that existed at the start of this feature, any recorded seed, and any recorded frame count, the CLI_Harness state hash and standard output SHALL equal the start-of-feature manifest, except for `baseline` cells listed in an `allowed_changes` entry that names a folded preset; loading the same scene from a legacy 16-element element table or pair table SHALL give the same hash.

**Validates: Requirements 2.1, 3.2, 3.4, 12.5**

### Property 2: Inactive new models leave the trajectory unchanged

*For any* scene, seed, and frame count in which every atom is in Natural_Mode and no Charge_Model, Electrostatics_Solver, Decay_Engine, electron-transfer, Tunneling_Model, or spin–orbit option is active, the state hash SHALL equal the start-of-feature hash for the same preset, and the partial-charge column SHALL equal the scene's fixed charges.

**Validates: Requirements 3.3, 21.8, 36.5, 39.12**

### Property 3: CLI, Wasm_Build, and Sim_Worker give bitwise equal results

*For any* scene, seed, preset, frame count ≤ 300, and list of timestamped user events and Composition_API operations, the final state hash, the Decay_Log, the Composition_Events, and the f64 bits of every partial charge from the Wasm_Build and from the Sim_Worker path SHALL equal those of the CLI_Harness, with each operation applied at the start of its stated frame.

**Validates: Requirements 4.2, 4.4, 5.5, 21.6**

### Property 4: Runs are reproducible across repeats and thread counts

*For any* scene, seed, preset (including decay and tunneling presets), and frame count, two CLI_Harness runs SHALL produce byte-identical output including the Decay_Log and Composition_Events, and a Matrix_Sweep of those cells SHALL produce byte-identical Deterministic_Columns on 1 thread and on the default thread count.

**Validates: Requirements 5.2, 5.4**

### Property 5: Random_Streams are pure functions of their keys and independent of each other

*For any* key tuple (seed, stream, frame, substep, slot, k), `rng::draw` SHALL return the same value on every call regardless of call order, and *for any* scene the sequence of thermostat and spark random numbers SHALL be identical with the Decay_Engine and Tunneling_Model on and off.

**Validates: Requirements 5.1, 5.3**

### Property 6: Reference, Nuclide, and Element entries without a source or uncertainty are rejected

*For any* valid Reference_Dataset, Nuclide_Table, or Element_Table document and any entry in it, removing that entry's source, or the uncertainty of any of its values, SHALL make the validator fail with a message containing the entry id, and the unmodified document SHALL validate.

**Validates: Requirements 7.3, 7.4, 7.5**

### Property 7: Path_Profile reaction energy is the product–reactant difference

*For any* supported Path_Profile reaction and any KernelConfig_Preset, the printed reaction energy SHALL equal the separately computed relaxed product energy minus the separately computed relaxed reactant energy within 10⁻⁶ kJ/mol, and the printed barrier SHALL equal the maximum of the printed profile minus the reactant energy.

**Validates: Requirements 11.3, 11.4**

### Electrostatics and charges

### Property 8: Charge equilibration conserves every fragment's formal charge

*For any* atom configuration of up to 64 atoms of Element_Table elements, any partition into Charge_Fragments, and any integer formal charges, the converged Charge_Model charges SHALL sum to the formal charge sum of each fragment within 10⁻⁹ e under a Charge_Model that transfers charge along BO_Graph edges (SQE, reference QEq), and to the total Formal_Charge of all atoms within 10⁻⁹ e under EEQBC, including after a Composition_Event changes one atom's formal charge before the next solve.

**Validates: Requirements 21.2, 21.3, 21.14, 21.15, 30.3**

### Property 9: Charge equilibration is equivariant

*For any* configuration, rigid rotation, translation, and permutation of atom slots, the Charge_Model charges of the transformed configuration SHALL equal the correspondingly permuted charges of the original within 10⁻⁹ e; in particular, atoms exchanged by a symmetry operation of the molecule (C₂ᵥ H₂O, C₃ᵥ NH₃, T_d CH₄) SHALL receive charges equal within 10⁻⁹ e.

**Validates: Requirements 21.4, 21.5**

### Property 10: A failed charge solve keeps the previous charges

*For any* configuration and any iteration cap that stops the solver before the residual tolerance, the partial charges after the solve SHALL equal the charges before it bit for bit and the Observables overflow counter SHALL increase by exactly one.

**Validates: Requirements 21.7**

### Property 11: Undamped pair force is Coulomb's law

*For any* two point charges qᵢ, qⱼ ∈ [−3, 3] e at separation r ∈ [50, 800] pm in a non-periodic setting, the `Elec::Bare` pair force SHALL equal K_COUL·qᵢ·qⱼ/r² within a relative tolerance of 10⁻⁹.

**Validates: Requirements 22.2**

### Property 12: Electrostatic forces are the negative energy gradient

*For any* configuration of up to 64 charged atoms in a periodic box and any solver method (Bare, DSF, Ewald, with or without Gaussian shielding), each force component SHALL equal the negative central finite difference of the solver energy (step 10⁻³ pm) within a relative tolerance of 10⁻⁵, with charges held fixed.

**Validates: Requirements 22.3**

### Property 13: Electrostatic forces sum to zero

*For any* configuration and any solver method, the sum of Electrostatics_Solver forces over all atoms SHALL be zero within 10⁻⁶ kJ/mol/pm per atom.

**Validates: Requirements 22.6**

### Force defects

### Property 14: Fixed LJ force is the negative gradient of the LJ energy

*For any* non-excluded pair of elements, weight lj_w ∈ [0, 1], and separation r in (0.5σ, LJ_CUT_FRAC·σ) under `g15-lj`, the applied LJ force SHALL equal the negative central finite difference of the reported LJ energy within a relative tolerance of 10⁻⁶, and SHALL be repulsive below the LJ minimum and attractive above it.

**Validates: Requirements 23.1, 23.2**

### Property 15: Exclusion is exactly the 1-2 and 1-3 pairs, independent of order

*For any* bonded configuration and any permutation of atom slots, the exclusion set under `g17-excl` SHALL equal the set of pairs at graph distance 1 or 2 in the BO_σ > BO_ON bond graph, mapped through the permutation.

**Validates: Requirements 23.3, 23.4**

### Property 16: The cell-list pair list is complete in any periodic box

*For any* periodic box with sides in [800, 12800] pm and any atom positions under `g18-cells`, the pair list SHALL contain every pair whose minimum-image distance is below R_CUT exactly once and no other pair.

**Validates: Requirements 23.5**

### Property 17: Reporter thresholds do not change trajectories or charges under G19

*For any* scene, seed, and pair of Bond_Reporter thresholds 0 < off < on < 1, under `g19-bo-dyn` alone or combined with a Charge_Model preset (`sqe-dsf`, `sqe-ewald`), the final state hash after 200 frames with a spark, the Charge_Fragment assignment of every charge update, and the f64 bits of every partial charge SHALL be the same for every threshold pair.

**Validates: Requirements 21.9, 21.10, 23.6, 23.7**

### Property 18: Potential energy is invariant under rigid periodic motion

*For any* scene and seed under the preset that closes G37, translating every atom by a whole box length, or rotating and translating an isolated cluster, SHALL leave the potential energy unchanged within 10⁻⁹ relative. This is the previous spec's rigid-motion property in `tests/rigid_motion.rs`, re-enabled without `#[ignore]`.

**Validates: Requirements 23.8**

### Property 19: Dipole and H-bond metrics are invariant under periodic translation and relabelling

*For any* water or ammonia configuration, any translation by a vector (including ones that move molecules across the box boundary), and any relabelling of atoms, the per-molecule dipole magnitudes and the per-molecule H_Bond counts SHALL be unchanged, and the dipole of a neutral molecule SHALL not depend on the origin.

**Validates: Requirements 24.1, 24.5**

### Composition

### Property 20: Composition round trips through the snapshot

*For any* set of valid Atom_Compositions (Z ∈ Element_Table, N Natural or a Nuclide_Table entry, n_e ≥ 0) with any partial charges, encoding them into the snapshot v2 layout and decoding SHALL give the same compositions and the same charge bits, and a version-1 snapshot SHALL still decode.

**Validates: Requirements 27.8**

### Property 21: Derived atom properties follow the composition

*For any* atom and any valid composition, after `composition::derive` the element index, LJ and reax columns, valence, and Formal_Charge SHALL equal the Element_Table values for Z and Z − n_e, the mass SHALL equal the Nuclide_Table atomic mass plus (n_e − Z)·m_e for explicit N, and a Natural atom SHALL keep its stored mass bit for bit; *for any* bracket atom printed from a composition, parsing and deriving it SHALL give the same (Z, N, Formal_Charge).

**Validates: Requirements 27.2, 27.3, 27.4, 27.5, 27.6**

### Property 22: Generated kernel tables equal their JSON source

*For any* Nuclide_Table and Element_Table JSON document accepted by the schema, generating the Rust include and parsing it back SHALL give the same values bit for bit, and *for any* single-value change to the JSON, the table check SHALL fail.

**Validates: Requirements 28.4**

### Property 23: Every tabulated decay conserves nucleons and charge, and its Q-value matches the masses

*For any* Nuclide_Table entry and any of its decay modes, the daughter SHALL be in the table, proton-plus-neutron count and charge (including emitted particles) SHALL be conserved, and Q SHALL equal (M_parent − M_daughter − M_emitted)·c² (with the electron-mass terms of the mode) within the combined table uncertainty.

**Validates: Requirements 28.5, 28.6**

### Property 24: Composition operations round trip, and invalid ones change nothing

*For any* atom and any operation from the six Composition_API operations, applying it and then the matching inverse operation SHALL restore the Atom_Composition, the mass bits, and the Energy_Ledger external-work total within 10⁻⁹ kJ/mol, while each step writes one Composition_Event and keeps the atom's momentum; a Natural atom that gets a nucleon change SHALL first take its most abundant Nuclide; and *for any* operation that would give an absent (Z, N), Z < 1, N < 0, or n_e < 0, the state SHALL be unchanged and the error code SHALL name the reason.

**Validates: Requirements 29.2, 29.3, 29.4, 29.5, 29.7**

### Property 25: Sequential ionization costs the sum of ionization energies

*For any* element in the Element_Table and any k ≤ Z, removing k electrons in sequence SHALL charge the Energy_Ledger with the sum of the first k ionization energies within 10⁻⁹ kJ/mol, and attaching them back SHALL credit the same total.

**Validates: Requirements 30.1, 30.2, 30.4**

### Property 26: Electron transfer conserves charge and energy

*For any* donor–acceptor pair configuration, a transfer SHALL happen if and only if the ion-pair energy (IE − EA plus the Coulomb change) is lower than the neutral-pair energy; when it happens, two Composition_Events SHALL be written, total charge SHALL be unchanged, total momentum SHALL be unchanged, and the Energy_Ledger sum SHALL be unchanged within 10⁻⁹ relative.

**Validates: Requirements 31.1, 31.2, 31.3**

### Decay and transport

### Property 27: Decay decisions follow the per-substep probability

*For any* half-life, Decay_Time_Scale, and substep length, the decision probability SHALL equal −expm1(−λ·s·Δt), and *for any* population of N ≥ 10⁴ simulated decisions with distinct stream keys, the decayed fraction SHALL lie within 5 binomial standard deviations of that probability.

**Validates: Requirements 32.1**

### Property 28: Decay events conserve nucleons, charge, energy, and momentum

*For any* radioactive nuclide in the table, any parent velocity, and any stream key, one applied Decay_Event SHALL conserve proton-plus-neutron count, total charge including Emitted_Particles, total energy including the Q-value and rest masses within 10⁻⁹ relative, and momentum within 10⁻⁹ relative, select a mode allowed by the table, and give β kinetic energies in [0, Q − E_level].

**Validates: Requirements 32.2, 32.3, 32.4, 32.5, 32.6**

### Property 29: Decay_Log overflow does not stop decays

*For any* number of decays in one frame above the Decay_Log capacity, every decay SHALL still be applied, the log SHALL hold exactly the first 256 events, and the overflow counter SHALL increase by the number of unlogged events.

**Validates: Requirements 32.7**

### Property 30: The Energy_Ledger closes and states stay finite

*For any* scene with radioactive atoms, electron transfer, or the Tunneling_Model, and any seed, the Energy_Ledger sum SHALL stay constant within 10⁻⁶ relative on every frame when γ = 0 (and within the thermostat term otherwise), and every position, velocity, and force SHALL be finite after every substep.

**Validates: Requirements 33.8, 33.10, 36.3**

### Quantum

### Property 31: Harmonic frequency scales as 1/√μ and D₀ = D_e − ZPE

*For any* bonded pair profile and any isotope masses, the reported ω SHALL equal ω_ref·√(μ_ref/μ) within 10⁻¹² relative at fixed D_e and α, and the reported D₀ SHALL equal D_e − ½ħω within 10⁻¹² relative.

**Validates: Requirements 35.1, 35.3**

### Property 32: Tunneling transmission factor bounds

*For any* barrier curvature V″‡ < 0, masses μ₁ < μ₂, and temperatures T₁ < T₂, the transmission factor SHALL be ≥ 1, SHALL be larger for μ₁ than for μ₂, SHALL be larger at T₁ than at T₂, and SHALL tend to 1 as T grows (|κ − 1| < 10⁻⁶ at T = 10⁷ K).

**Validates: Requirements 36.4**

### Property 33: Rate_Estimator scales with counts, time, and concentrations

*For any* event count n, concentrations c_A, c_B, volume V, time t, and positive factor a, the estimated rate constant SHALL scale by a when n is multiplied by a, by 1/a when t is multiplied by a, and by 1/a when c_A (or c_B) is multiplied by a, and the reported 95 % interval SHALL contain the point estimate for n ≥ 1.

**Validates: Requirements 37.3, 37.4**

### Extras

### Property 34: VACF spectrum integrates to the mean squared velocity

*For any* velocity time series of length ≥ 64, the integrated one-sided spectrum computed from the velocity autocorrelation function SHALL equal the mean squared velocity within 10⁻⁶ relative.

**Validates: Requirements 38.7**

### Spin–orbit and capacity

### Property 35: The spin–orbit term has the right limits and is a conservative potential

*For any* configuration of up to 32 atoms containing Spin_Orbit_Centres (Cl, F, O, S, C atoms and OH radicals) and any 0 ≤ p < q, under `so-quench` the spin–orbit energy of each centre SHALL equal −ε within 10⁻¹² kJ/mol when its added bond order is ≤ p, SHALL be 0 when it is ≥ q, SHALL be non-increasing in magnitude as the added bond order grows, and every spin–orbit force component SHALL equal the negative central finite difference of the spin–orbit energy within 10⁻⁶ relative.

**Validates: Requirements 39.2, 39.3, 39.4, 39.5**

### Property 36: Spin–orbit rebasing keeps every diatomic well depth

*For any* element pair with a Morse row whose diatomic quenches a Spin_Orbit_Centre, the well depth of the pair profile (E at separation beyond the bond-order cutoff minus the minimum) under `so-quench` SHALL equal the well depth without the preset within 10⁻⁹ kJ/mol.

**Validates: Requirements 39.7, 39.8**

### Property 37: Trajectories do not depend on the Atom_Capacity

*For any* scene with up to 600 atoms, seed, preset, frame count ≤ 50, and two Atom_Capacities at or above the scene's need (multiples of 64 up to 4096), the final state hash SHALL be equal; and *for any* atom addition beyond the capacity, the addition SHALL be refused with the capacity error and the state SHALL be unchanged.

**Validates: Requirements 6.6, 6.9, 6.10**

## Error Handling

| Condition | Behaviour |
|---|---|
| `wasm-pack`, `cargo`, or `rustc` not found | `build-wasm.js` exits 1 and prints each missing binary, every searched directory, and `npm run toolchain:install` (Req 1.3). |
| Unknown preset, scene, reaction id, isotope, or op in CLI flags | Exit 1 before running, listing valid values (existing pattern in `args.rs`). |
| `--tickle` frame beyond the run, or slot inactive | Exit 1 at argument validation; in the worker, `wasm_tickle` returns `BadSlot` and the UI shows the reason. |
| Composition_API error | State unchanged, error code returned (`NoNuclide`, `ZBelowOne`, `NNegative`, `NeNegative`, `UnboundAnion`, `BadSlot`) (Req 29.4). |
| Charge solve not converged | Previous charges kept, overflow + 1, `qeq_fail` set; a Validation_Suite test whose run reports `qeq_fail > 0` fails with that count in `detail`. |
| Ewald `kmax` buffer too small for the box | Scene load error naming the box and the needed `kmax`; no run starts. |
| `dsf-long` on a scene with N > 128 | Config rejection at `set_config` with the limit. |
| Buffer capacity reached (`pending_ops`, `comp_events`, `decay_log`, `particles`) | The process continues, the overflow counter counts the dropped entries; particles that cannot be stored deposit their energy at the creation point and the remainder is recorded as escaped. Tests fail on overflow > 0 unless they test overflow. |
| Non-finite state after deposition | The kernel sets `OBS_FAULT` and the CLI exits 2 with the frame, substep, and slot (Req 33.10). |
| Reference entry with an out-of-range Arrhenius temperature | `reference.js` throws with the entry id and the range; the test fails. |
| Pending reference value still `null` when its test runs | The test reports `status: no-reference` and fails; Fidelity_Reports stop with the missing id (existing behaviour). |
| IAEA or NIST fetch failure in `scripts/tables/build.js` | Exit 1 naming the URL; the committed JSON is not modified. The check script never fetches. |
| Scene needs more slots than `ATOM_CAPACITY_LIMIT` (4096) | Scene load fails with the needed count and the limit; no run starts (Req 6.8). |
| Atom addition with no free slot (`wasm_add_atom`, or an α particle that stops and must become a He atom) | The addition is refused with the capacity error and the overflow counter increases; tests fail on overflow > 0 (Req 6.9). Decay daughters reuse the parent slot, and the HEADROOM of 256 slots covers α stops in the Phase C scenes. |
| Pair list would exceed `pair_cap` | The step stops before the push, `OBS_FAULT` is set with `fault_code = PairCapacity`, and the CLI exits 2 naming the buffer and capacity (Req 6.9). |
| Capacity change makes T22/T25 exceed budget | The Fidelity_Report lists the measured frame times; `baseline` stays unchanged until an approved Threshold_Update with the measured cost exists (Req 6.5). No fallback to 512 (D19). |
| `so-quench` sweep finds no q with S ≤ 0.01 at every T66 barrier and S ≥ 0.99 in every entrance channel | The preset keeps the best q, T66 reports S at each barrier, and the result is recorded as a new gap in `docs/physics-gaps.md`. |
| Reference entry of kind `theory_k_T` without `method` or `surface` | `reference.js` rejects it with the entry id. |
| A phase checkpoint with a failing Target_Test and no approved deferral | The checkpoint task stays open; the failure, metric, causes, and proposed follow-up are written to `UPGRADE_TODO.md` for the maintainer (Req 8.6). |

## Testing Strategy

The feature has a large pure-logic surface (pair kernels, charge solver, exclusion graph, cell lists, composition algebra, nuclide tables, decay kinematics, ledger, estimators, metrics), so property-based tests cover those parts. Full simulations against reference data are Target_Tests (integration), UI behaviour uses example tests, and timing uses `--bench` runs.

### Libraries and configuration

- **Rust:** `proptest` (already a dev-dependency), `ProptestConfig { cases: 256, .. }` for pure functions; 100 cases for kernel-state properties with ≤ 64 atoms and ≤ 50 frames; 32 cases for properties that spawn the binary or the worker (Properties 1, 3, 4, 17), each case covering several scenes.
- **JavaScript:** `fast-check` with `numRuns: 200` (at least 100), run by `node --test`.
- Each correctness property is implemented by a single property-based test, tagged `// Feature: realism-expansion, Property N: <title>`.
- Properties 1 and 2 are required (not optional) tests: they are the regression net for every preset in all four phases. Property 37 uses 32 cases because each case runs the binary twice.

### Placement

| Layer | Properties | Location |
|---|---|---|
| Rust determinism and regression | 1, 2, 4, 17 | `wasm-kernel/tests/start_hashes.rs`, `inactive_models.rs`, `determinism_repeat.rs`, `reporter_independence_g19.rs` |
| Rust streams | 5 | `wasm-kernel/tests/rng_streams.rs` |
| Node references and tables | 6, 22 | `scripts/validate/reference.props.test.js`, `scripts/tables/check.test.js` |
| CLI path profile | 7 | `wasm-kernel/tests/path_profile.rs` |
| Rust electrostatics and charges | 8–13 | `wasm-kernel/tests/sqe_*.rs`, `qeq_*.rs`, `elec_*.rs` |
| Rust force defects | 14–16, 18 | `tests/pair_lj_g15.rs`, `exclusion_g17.rs`, `pair_list_uniform.rs`, `rigid_motion.rs` |
| Node metrics | 19, 34 | `scripts/validate/metricsDipole.test.js`, `metricsHbond.test.js`, `metricsVacf.test.js` |
| Node snapshot | 20 | `src/sim/simProtocol.composition.test.js` |
| Rust composition, decay, ledger | 21, 23–30 | `wasm-kernel/tests/composition_derive.rs` (with SMILES brackets), `composition_ops.rs`, `decay_*.rs`, `transfer.rs`, `ledger.rs` |
| Rust quantum | 31, 32 | `wasm-kernel/tests/zpe.rs`, `tunnel.rs` |
| Rust spin–orbit | 35, 36 | `wasm-kernel/tests/spin_orbit_limits.rs`, `spin_orbit_wells.rs` |
| Rust capacity | 37 | `wasm-kernel/tests/capacity_independence.rs` (binary-spawning: 32 cases) |
| Node rates | 33 | `scripts/validate/rates/estimator.test.js` |
| Parity | 3 | `scripts/parity/experiments.test.js` (worker_threads) and P4 |

### Example and unit tests

- R1: stub-based resolution, missing-binary message, shell-string guard (Req 1.1–1.4).
- Fidelity plan with `--phase`, timing rows, budget lines (Req 2.2, 6.4, 6.5).
- Madelung constant with Ewald (Req 22.4); DSF − Ewald energy error on two snapshots, recorded as a sweep metric, not a pass/fail test.
- Each decay mode once with a fixed key: ⁸Be α, ³H β⁻, ²²Na β⁺ with the 1274 keV γ, ²²Na EC, ⁴¹Ar β⁻ to the 1293.6 keV level (Req 32.3).
- Positron annihilation gives two 511 keV photons with opposite momenta; α stop gives a neutral He atom (Req 33.5, 33.6).
- Ignition kinds: `Photolysis` excites exactly `count` pairs; `ThermalPulse` switches the bath at the stated frames.
- `alloc.rs` adds `sqe-dsf` on `water_liquid`, `coul-ewald` on `nacl_crystal`, `so-quench` on `knallgas_3d_ign`, `decay` on `decay_chain` and on `half_life` (1000 atoms, Atom_Capacity 1280), `etransfer` on `harpoon_nacl`, `fh-tunnel` on `d_h2` (Req 6.1, 6.2).
- Spin–orbit: Cl + H₂ Path_Profile under `so-quench` raises the barrier by 3.5184 kJ/mol over the `_nr` value when S = 0 at the barrier (Req 39.9).
- Capacity: a 4096-atom argon lattice loads in the CLI and the Wasm_Build with equal initial hashes; a 4097-atom scene is rejected with the limit message (Req 6.7, 6.8).
- Browser (web-test-runner): preset list, inspector fields, tickle buttons send one message each, HUD decay label (Req 9.2–9.6).

### Integration tests (Validation_Suite)

- Gate_Tests T1–T11 and P1–P4 on every change.
- Charge_Model physics (Req 21.11): under `sqe-dsf` the relaxed isolated `mol_h2o` has q_O within the sourced band and q_H = −q_O/2 within the same band; a `water_liquid` run of 200 frames under `sqe-dsf` and `sqe-ewald` keeps max|q| below the bound stated in the entry (every atom's partial charge magnitude stays physical, in contrast to the plain-QEq divergence that motivated D6). The `qeq-*` reference presets run the same scenes for the Fidelity_Report contrast but do not gate. The same two checks run under `eeqbc-dsf` and `eeqbc-ewald` (task 5.34.3), and the scenes where `sqe-*` falls back to the reference model (Component 9) are judged under `eeqbc-*` at the fold.
- Target_Tests T24 (`knallgas_3d` / `knallgas_3d_ign`), T27–T58, T66, T67, the Secondary_Target_Test T65, optional T59–T64, each with a Seed_Sweep where the scene is stochastic, through one Matrix_Sweep per invocation.
- Fidelity_Reports per fold candidate with `--phase`.
- T22, T25, T48, T53 timing tests as single-process `--bench` runs.

### Why some criteria have no property

Requirements 2.6, 6.11, 8.5, 8.6, 8.8, 10.2–10.5, 20.2, 22.7, 23.9, 24.7, 37.6, and 39.6 are process, data, or documentation rules checked at checkpoints or by the reference validator (Property 6). Requirements 6.7 and 6.8 are example tests (a 4096-atom scene loads, a 4097-atom scene is rejected). Requirement 39.9 is an example test on the Cl + H₂ profile. Requirement 21.11 is a physical outcome checked by the two Charge_Model integration tests above (isolated-water band, bounded condensed charges). Requirements 12–20, 22.5, 24.2–24.4, 24.6, 25, 26, 31.5, 34, 35.2, 37.1, 37.2, 37.5, 38.1–38.6, 39.10, and 39.11 are physical outcomes of full simulations; 100 random iterations would cost hours and add little over the fixed Seed_Sweep scenarios.

## Risks

| Id | Risk | Mitigation |
|---|---|---|
| R1 | Many Phase A experiments may miss their targets under the current force field (LJ sign, 1/r³ Coulomb, fixed charges). | Expected-phase column in Component 6; deferrals recorded at checkpoint A and re-run at checkpoint B (D3). |
| R2 | Plain QEq overpolarizes: it behaves as an ideal conductor within a fragment, so an isolated water gets O −1.8 e / H +0.9 e, `water_cluster` reaches |q_O| ≈ 6 e and `water_liquid` |q| ≈ 12 e, the `qeq-*` presets fail T1, T7, T8, T11 (and T2 under sub1), and CG fails in 80–97 % of the ill-conditioned condensed/ionic solves (indefinite H under Ewald). | Resolved by the move to split-charge equilibration (SQE, D6, task 5.33): the bond hardness turns the conductor into a dielectric and bounds charge transfer within bond-order fragments, and K = diag(κ) regularises the solver matrix so CG converges on the condensed and ionic scenes. The isolated-water band (Req 21.11) and the bounded-charge test on `water_liquid` gate this; the `qeq-*` presets stay selectable to document the contrast. Gaussian-shielded intramolecular Coulomb may still shift bonded geometry (T7, T23) and well depths (T3), so the Phase B fold reports T1, T3, T7, T8, T11, T23 per candidate and a combined preset may retune bonded parameters. HSTF has no Na, Ca, H–H, H–F, or H–Cl rows, so the ionic and hydrogen-halide scenes fall back to the reference QEq model under `sqe-*` and keep the R2 failure there. EEQBC (task 5.34, all elements, no BO_Graph) covers those scenes and is compared head to head at the fold (Ongari et al. 2019 also report that QEq-type models fail for alkali metals). |
| R3 | Charge jumps when BO_Graph fragments change make E_tot non-conserved under the Charge_Model; the BO_Graph has no hysteresis, so near-threshold pairs can flicker. | Jumps are recorded as external work with cause `fragment` (D15) and counted in `frag_changes`; if they dominate the ledger drift, a continuous charge-transfer model is the follow-up (D10). |
| R4 | DSF at R_c = 800 pm may be too short for ionic scenes. | Sweep α against Ewald; `sqe-ewald` stays selectable for ionic scenes; T43 uses Ewald. |
| R5 | `knallgas_3d_ign` may still miss 32 H₂O with all D4 candidates. | Report every candidate; a longer window needs an approved Threshold_Update (Req 12.4); `leps-oh` addresses the barrier. |
| R6 | Dissolution and precipitation (T31, T32) may need more than 60 ps. | Start with a monolayer sheet; window increase is a test-definition change needing approval. |
| R7 | `nh3_hcl` ion pairs need aggregation; isolated 1:1 complexes are H-bonded. | Choose density by a pre-sweep; report cluster sizes with the ion-pair count. |
| R8 | Feynman–Hibbs overestimates tunneling at 200 K. | T58 reports the enhancement factor; a future ring-polymer preset is listed as follow-up if T58 fails. |
| R9 | Rare-event rates depend on the reaction coordinate choice. | Bennett–Chandler's transmission coefficient corrects for the dividing surface; κ is reported. |
| R10 | Larger Atom_Capacity slows existing scenes or raises browser memory. | Capacity is sized per scene (existing scenes keep 512–768); row-limited clears; measured wasm memory recorded (Req 6.11); budgets relaxed only by an approved Threshold_Update with the measured cost (D19). |
| R11 | IAEA or NIST data formats change. | The JSON sources are committed; fetching happens only when the build script is rerun on purpose. |
| R12 | Element pairs for Li, Be, B, Al, Si are non-bonding. | Documented limitation (D23); a sourced Morse row can be added later as a preset. |
| R13 | Ozone geometry needs an angle term for runtime-formed O–O–O bonds. | T34 reports the geometry; if it fails, a dynamic angle preset (previous spec G28 follow-up) is the next candidate. |
| R14 | Phase C/D code adds per-substep work even when off. | Every new step is guarded by a config flag checked once per frame; T53 checks the Natural_Mode cost ≤ 1.05×. |
| R15 | The spin–orbit quench along the reaction path is approximated by a bond-order switch; the true SO coupling decays gradually along the entrance channel. | The REF2 convention assumes full quenching at the barrier, which the q sweep enforces; the entrance-channel check (S ≥ 0.99 at r ≥ 300 pm) keeps the asymptote exact. A diabatic two-state model is a later candidate if T57 or T29 rates show an entrance-channel effect. |
| R16 | T45 references are ab initio counts, not measurements. | T67 gates on diffraction data that need no H-bond definition (D25). |
| R17 | The T65 theory entry needs a conversion to the distinguishable-atom exchange rate. | The entry records the conversion as a `derivation`; T65 is secondary and does not block checkpoint D. |

## Maintainer Decisions (2026-11-23)

The former open questions are resolved. Requirements were updated first; this design follows them.

1. **Charge_Fragment graph.** Fragments come from the BO_Graph (BO_σ > BO_ON), not from reported bonds, so Bond_Reporter thresholds cannot affect dynamics (D10, Req 21.9, 21.10, Property 17).
2. **T58 reaction.** T58 gates on measured D + H₂ rates at 200 K and 1000 K; H + H₂ is compared with quantum theory as the Secondary_Target_Test T65 (D21, Req 37.2, 37.5, 37.6).
3. **Atom count.** The atom count does not cap realism: Atom_Capacity is chosen at scene load up to 4096 atoms, the Step_Loop stays allocation-free, and T22/T25 are relaxed only by an approved Threshold_Update with the measured cost (D19, Req 6.5–6.11). Req 34.2 keeps 1000 atoms.
4. **T45 reference.** Luzar–Chandler criterion with matching reference values (3.61 ± 0.10), plus the definition-free T67 on partial RDFs (D25, Req 24.4–24.7).
5. **Spin–orbit.** Added as the `so-quench` preset; T66 compares with REF2, T27 and T29 keep REF1 on the non-relativistic part (D24, Req 39).
6. **Conservative entrance channel (2026-11-30, G38).** The reactive entrance channel goes conservative (force = −∇E, no PE step, as in `leps-cons`, task 5.35). The old 3D-LEPS block's non-gradient force does work on every close encounter, which is non-physical, and the T5, T9, T24 and T29 definitions measure that energy input. Task 5.40 proposes physically fair `definition` Threshold_Updates for those tests (sourced ignition, bath and window from rate estimates on the reference barriers, product counts per ignition, still failing on a no-reaction kernel or a wrong product); task 5.36 folds the conservative channel under the approved definitions and keeps the pre-fold physics as a named preset (Req 2.3, 2.5, 12.4). The maintainer approved the five task 5.40 definitions on 2026-11-30 (product counts summed over seeds +0..+5) (a per-seed floor of 1 H₂O added for T5 and T24 `knallgas` was withdrawn the same day); before 5.36, task 5.41 removes the `leps-cons` exit-channel wells (G50) and task 5.42 fixes the reactions without ignition at 1500 K (G49), each as a conservative preset.

**Still pending.** The values marked *pending* in the research table (four dipoles, dimer R_OO, Na⁺ hydration uncertainty, O₃ uncertainties, NH₃ geometry, liquid-Ar density and g(r) peak, Ar saturation pressure, Troe k∞ for H₂O₂, D₂ ω_e, the T65 theory rates, g_OH and g_HH peaks, and the ε of F, S, C, Br, I) are read from the named sources in the tasks that add them. They are not invented and not taken from other sources.

## Future Work (out of scope for this spec)

**GPU acceleration.** Once the math and the tests of this spec are right, the next performance step is a GPU backend in the style of the LAMMPS GPU and KOKKOS packages: WebGPU compute shaders in the browser and CUDA or wgpu natively, for the pair loop, the bond-order pass, the Charge_Model matrix-vector products, and the Ewald sums. Points that shape it, recorded now so this spec does not preclude it:

- Buffers are structure-of-arrays with fixed strides and a CSR neighbour list (D26), which map to storage buffers without repacking.
- WGSL has no standard f64, and parallel reductions change summation order, so a GPU backend cannot keep bitwise CLI/wasm parity (P4). It would be a separate backend preset validated by tolerance parity against the CPU kernel (energies, forces, and Target_Test metrics) plus deterministic fixed-order reductions where possible, not by state hashes.
- The CPU kernel stays the reference implementation and the Golden_Test path.
