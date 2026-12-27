# Tier 4: AP / IB Chemistry — Kinetics, Thermodynamics & Equilibrium

**Target Audience:** AP Chemistry, IB HL Chemistry, and first-year university students.  
**Default Toolbar Preset:** `ap-lab (Full Chem Toolbar, Inspector, Chamber Size, Step, Energy/Species Panels, Verdict)`  
**Pedagogical / Scientific Goal:** Quantitatively connect microscopic collision theory, activation barriers, Boltzmann distributions, and Le Chatelier's principle to macroscopic observables.

---

## T04-S01: Activation Energy (Ea) & Collision Orientation

- **QAS Readiness:** `Ready (`knallgas`,`nh3_hcl`,`n2_h2`)`
- **User Story:** As an AP Chem student, I want to fire an H2 at an O2 with the slingshot at low, medium, and high speed—and head-on vs. glancing—so that I see why only collisions exceeding $E_a$ with proper orientation react.
- **Touch / Control Flow:** Slingshot tool with step-mode: test 3 impulse speeds and 2 impact angles on an isolated pair.
- **Chemist's Verification Criterion:** Reactive LEPS/bond-order surface exhibits a genuine saddle-point barrier; sub-threshold collisions bounce elastically.

## T04-S02: Maxwell-Boltzmann Speed Distribution in Live Species

- **QAS Readiness:** `Ready (`water_vapor` / `ammonia_gas`+ Species delta-T)`
- **User Story:** As an AP student, I want to observe how individual molecules in a 300 K gas constantly trade kinetic energy—some momentarily running at +900 K while others sit at -150 K—so that I see why reactions happen below average $E_a$.
- **Touch / Control Flow:** Inspect per-molecule temperature labels and Species panel spread.
- **Chemist's Verification Criterion:** Stationary velocity distribution under BAOAB matches analytical Maxwell-Boltzmann distribution within statistical sampling noise.

## T04-S03: Why N2 Is So Hard to Crack (Triple Bond Barrier)

- **QAS Readiness:** `Ready (`n2_h2`)`
- **User Story:** As an IB student studying the Haber-Bosch process, I want to heat N2 + H2 to 300 K, 1000 K, and 2500 K and see why the N≡N triple bond refuses to break at ordinary temperatures.
- **Touch / Control Flow:** Temp slider sweep on `n2_h2`; compare N–N bond order and dissociation rate against O2 in `knallgas`.
- **Chemist's Verification Criterion:** N≡N bond dissociation energy (~9.8 eV) keeps N2 intact far above temperatures where O2 (~5.1 eV) and F2 (~1.6 eV) dissociate.

## T04-S04: Le Chatelier's Principle: Compressing an Equilibrium Gas

- **QAS Readiness:** `Config-Only (`nh3_hcl`box compression)`
- **User Story:** As an AP student, I want to compress the periodic box of `nh3_hcl` from 2400 pm to 1200 pm at constant 298 K and watch the equilibrium shift toward condensed NH4+Cl- clusters.
- **Touch / Control Flow:** Chamber size control: halve box edge length (8x density increase) at 298 K; watch cluster count drop and ion-pair fraction rise.
- **Chemist's Verification Criterion:** Higher density increases collision frequency and cooperative cluster stabilization, shifting gas → condensed ion-pair equilibrium.

## T04-S05: Cooperative Proton Transfer in NH3 + HCl Clusters

- **QAS Readiness:** `Ready (`nh3_hcl`— T47)`
- **User Story:** As an honors student, I want to see why a lone NH3···HCl pair in vacuum stays hydrogen-bonded while a cluster of multiple pairs transfers the proton to form NH4+ Cl-.
- **Touch / Control Flow:** Drag 1 NH3 + 1 HCl together (remains neutral H-bonded), then bring a second pair alongside to trigger proton transfer.
- **Chemist's Verification Criterion:** Matches gas-phase quantum chemistry (T47): isolated dimer is H-bonded; dielectric/electrostatic environment of aggregates stabilizes zwitterionic NH4+Cl-.

## T04-S06: Thermal Decomposition of Hydrogen Peroxide (Weak O–O Bond)

- **QAS Readiness:** `Ready (`peroxide_decomp`,`peroxide_hot_3d`)`
- **User Story:** As an AP student, I want to watch H2O2 heated until its weak central O–O single bond snaps first—never the strong O–H bonds—initiating radical decomposition into H2O and O2.
- **Touch / Control Flow:** Step through `peroxide_hot_3d` and watch which bond breaks first.
- **Chemist's Verification Criterion:** O–O bond (~2.2 eV) cleaves selectively before O–H (~4.8 eV), producing transient OH radicals that disproportionate to H2O + O2.

## T04-S07: Ozone Layer Chemistry: O3 Formation & UV Photolysis

- **QAS Readiness:** `Ready (`ozone`+ UV photon beam)`
- **User Story:** As an IB Environmental Chemistry student, I want to fire a UV photon (~4–5 eV) at an O3 molecule to cleave one O–O bond into O2 + O, and watch O recombine with O2 in a three-body collision.
- **Touch / Control Flow:** Radiation/Photon beam tool tuned to UV wavelength aimed at `ozone`; observe photolysis and recombination.
- **Chemist's Verification Criterion:** UV photon exceeding O2–O dissociation threshold (~1.1 eV + electronic excitation) breaks O3; third body carries away excess recombination KE.

## T04-S08: Kinetic Isotope Effect (KIE) in Bond Cleavage

- **QAS Readiness:** `Config-Only (CH4 vs CD4 + radical/impact)`
- **User Story:** As an AP/college prep student, I want to fire identical slingshot impulses at a C–H bond and a C–D bond and see C–H stretch/react differently due to reduced mass.
- **Touch / Control Flow:** Slingshot identical impulse onto H in CH4 vs D in CD4; compare peak bond stretch and vibrational period.
- **Chemist's Verification Criterion:** Mass ratio $m_D / m_H \approx 2$ produces measurable difference in vibrational frequency ($\sim 1/\sqrt{2}$) and energy transfer.

## T04-S09: Solvation Shell Dynamics & Hydronium (HF + H2O)

- **QAS Readiness:** `Ready (`hf_water`)`
- **User Story:** As an AP student learning weak vs. strong acids, I want to watch HF interact with water molecules and see strong H-bonding vs. partial dissociation compared to HCl.
- **Touch / Control Flow:** Compare `hf_water` with an HCl-in-water config; inspect partial charges and proton distance.
- **Chemist's Verification Criterion:** Strong H–F bond (~5.9 eV) resists complete dissociation relative to weaker H–Cl (~4.5 eV) while forming tight F···H–O hydrogen bonds.

## T04-S10: Calorimetry in a Box: Measuring ΔH of Reaction

- **QAS Readiness:** `Config-Only (NVE`knallgas_3d_ign`+ Energy Plot)`
- **User Story:** As an AP student, I want to record total potential energy before and after Knallgas converts to water in NVE mode and calculate $\Delta H$ in kJ/mol per mole of H2O formed.
- **Touch / Control Flow:** Read PE(initial) and PE(final) from telemetry / Energy panel; divide $\Delta E_p$ by number of H2O molecules formed.
- **Chemist's Verification Criterion:** Exothermic release scales proportionally with H2O formed and stays within known calibration bounds of experimental $-241.8$ kJ/mol.
