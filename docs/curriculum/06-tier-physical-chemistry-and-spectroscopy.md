# Tier 6: Physical Chemistry & Spectroscopy — Orbitals, Spectra & Stat Mech

**Target Audience:** Upper-division P-Chem students, physics majors, and science educators.  
**Default Toolbar Preset:** `ap-lab+ (Orbitals/STO-3G, Inspector, Radiation/Spectra, Energy Plot, NVE/BAOAB)`  
**Pedagogical / Scientific Goal:** Bridge classical nuclear trajectories with quantum observables: STO-3G orbitals, IR/emission spectra, radial distribution functions, and statistical mechanics.

---

## T06-S01: Inspecting Atomic Orbitals: 1s, 2p, 3d, 4d Nodal Planes

- **QAS Readiness:** `Ready (`atom_builder`)`
- **User Story:** As a P-Chem student, I want to build any element up to Z=100+ in the Inspector and rotate its 3D s/p/d/f orbital lobes with nodal surfaces labeled, so that quantum numbers $(n, l, m_l)$ become visual.
- **Touch / Control Flow:** Inspector: dial `p+` and `e-` (e.g., Zr2+ 4d/4p/4s); rotate camera and toggle orbital labels.
- **Chemist's Verification Criterion:** Orbital lobe counts, angular symmetry, and radial nodes match hydrogenic/STO-3G basis functions (`scripts/orbitals/fitOrbitals.js`); UI clearly labels classical vs quantum basis.

## T06-S02: Sodium D-Line Flame Test & Atomic Emission Spectra

- **QAS Readiness:** `Ready (`flame_sodium`)`
- **User Story:** As a spectroscopy student, I want to excite Sodium atoms thermally/collisionally and read the emitted 589 nm yellow doublet in the spectrum readout, connecting electronic transitions to color.
- **Touch / Control Flow:** Run `flame_sodium` and inspect emission line wavelengths against `reference/spectra.subatomic.v1.json`.
- **Chemist's Verification Criterion:** Emitted line wavelengths match NIST/reference sodium D1/D2 (~589.0 / 589.6 nm) from `spectra.subatomic.v1.json`.

## T06-S03: Characteristic X-Rays & Moseley's Law (X-Ray Tube)

- **QAS Readiness:** `Ready (`xray_tube`)`
- **User Story:** As a P-Chem/modern physics student, I want to fire high-keV electrons at different metal targets and see the $K_\alpha$ and $K_\beta$ X-ray peaks shift as $Z^2$.
- **Touch / Control Flow:** Run `xray_tube`, swap target element in Inspector, and compare X-ray peak energies in Radiation Analysis.
- **Chemist's Verification Criterion:** Characteristic X-ray line energies match `xray-data-booklet-table-1-2.csv` / `reference/xray.subatomic.v1.json`.

## T06-S04: NVE Energy Conservation Stress Test

- **QAS Readiness:** `Config-Only (`water_liquid`in NVE mode)`
- **User Story:** As a computational chemistry student, I want to turn off the BAOAB thermostat (switch to NVE) and plot $E_k$, $E_p$, and $E_{tot}$ over 10,000 steps to verify symplectic integration stability.
- **Touch / Control Flow:** Set `thermostat: 'nve'`, open Energy Plot, observe $E_k$ and $E_p$ mirror each other while $E_{tot}$ stays flat.
- **Chemist's Verification Criterion:** Total energy drift $|\Delta E_{tot}| / N$ remains below tolerance with zero secular heating/cooling.

## T06-S05: Ionization Energy Ladder Across a Period & Shell Jumps

- **QAS Readiness:** `Ready (`atom_builder`Inspector)`
- **User Story:** As a student, I want to click `e- -` repeatedly on Sodium or Zirconium in the Inspector and watch the 'next ionization' eV readout jump massively when crossing into a noble-gas core shell.
- **Touch / Control Flow:** Inspector: strip electrons one by one from Na (5.14 eV → 47.29 eV jump!) or Zr (23.17 eV for Zr2+).
- **Chemist's Verification Criterion:** Sequential ionization energies match `reference/ionization.subatomic.v1.json`.

## T06-S06: Vibrational Normal Modes of Water & CO2 (IR Activity)

- **QAS Readiness:** `Config-Only (`mol_h2o`, CO2 isolated)`
- **User Story:** As a spectroscopy student, I want to pluck a single H2O molecule into symmetric stretch, asymmetric stretch, and bend modes and see its live dipole moment oscillate.
- **Touch / Control Flow:** Hand tool: pull both H atoms symmetrically vs asymmetrically in NVE mode; watch live dipole oscillation frequency.
- **Chemist's Verification Criterion:** Bend frequency < symmetric stretch < asymmetric stretch; dipole derivative is non-zero for IR-active modes.

## T06-S07: Radial Distribution Function $g(r)$ of Liquid Water

- **QAS Readiness:** `Config-Only (`water_liquid`+ Export/RDF)`
- **User Story:** As a P-Chem student, I want to compute the O–O radial distribution function $g_{OO}(r)$ of `water_liquid` at 300 K and see the first solvation peak near 2.8 Å and second peak near 4.5 Å.
- **Touch / Control Flow:** Run `water_liquid` for 3000 steps, open/export $g_{OO}(r)$ (or `scripts/diag/` analysis).
- **Chemist's Verification Criterion:** First O–O peak falls near 2.75–2.90 Å with coordination number ~4–4.7, distinguishing liquid water from a simple LJ fluid.

## T06-S08: Charge Equilibration Comparison: QEq vs. SQE vs. EEQBC

- **QAS Readiness:** `Config-Only (Diagnostics / P-Chem Lab Mode)`
- **User Story:** As a P-Chem student, I want to pull NaCl apart to 10 Å and see why naive QEq fails (fractional charges at infinity) while bond-charge / SQE-EEQBC properly neutralizes separated radicals or preserves ions.
- **Touch / Control Flow:** Pull Na–Cl or H–F apart to >600 pm with Inspector open; watch partial charge $q(r)$ as bond order drops to 0.
- **Chemist's Verification Criterion:** Charge transfer vanishes smoothly when bond connectivity breaks, avoiding unphysical long-range metallic charge leakage.

## T06-S09: Wiberg Bond Index vs. Classical Bond Order

- **QAS Readiness:** `Config-Only (EHT overlay on`mol_h2o` / `ozone`)`
- **User Story:** As a quantum chemistry student, I want to inspect the Extended Hückel (EHT) Wiberg bond index alongside the classical continuous bond order $BO(r)$ during a bond-breaking drag.
- **Touch / Control Flow:** Two-finger drag on H2O or O3 with Inspector bond-order telemetry visible.
- **Chemist's Verification Criterion:** Wiberg bond index drops smoothly from ~1.0 (or ~1.5 in O3) to 0.0 as interatomic separation exceeds covalent cutoff.

## T06-S10: Spin-Orbit Quenching & Radical Recombination (`so-quench`)

- **QAS Readiness:** `Ready (`knallgas` with `so-quench`preset)`
- **User Story:** As an advanced P-Chem student, I want to compare baseline vs. `so-quench` on O(³P) + H2 recombination to understand why spin-forbidden pathways slow down real gas-phase oxidation.
- **Touch / Control Flow:** Compare two `qas.env.v1` links: `kernelPreset: 'baseline'` vs `kernelPreset: 'so-quench'`.
- **Chemist's Verification Criterion:** Both presets obey energy conservation; `so-quench` reflects documented spin-orbit stabilization physics (`docs/physics-spin-orbit.md`).
