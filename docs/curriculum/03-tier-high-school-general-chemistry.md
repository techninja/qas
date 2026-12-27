# Tier 3: High School General Chemistry — Bonding, Polarity & Reactions

**Target Audience:** Grades 9–11 chemistry students learning periodic trends, covalent vs. ionic bonding, VSEPR, and classic reaction types.  
**Default Toolbar Preset:** `classroom (Hand, Slingshot, Place/Erase, Temp, Orbitals/Charges, Species, Inspector)`  
**Pedagogical / Scientific Goal:** Turn textbook Lewis structures and reaction classifications into live, manipulable 3D physics.

---

## T03-S01: Covalent vs. Polar Covalent vs. Ionic Spectrum

- **QAS Readiness:** `Ready (`mol_h2o`,`mol_hf`,`mol_hcl`,`mol_nacl`)`
- **User Story:** As a high schooler, I want to place H2, HCl, HF, and NaCl side by side with partial-charge coloring on, so that I see bonding as a continuous spectrum of electron tug-of-war rather than rigid boxes.
- **Touch / Control Flow:** Tap each molecule with Inspector open; compare EEQBC/SQE partial charges ($q$) on each atom.
- **Chemist's Verification Criterion:** Partial charge magnitude increases monotonically with electronegativity difference: $\text{H}_2 (0) < \text{HCl} < \text{HF} < \text{NaCl}$.

## T03-S02: VSEPR Shapes in 3D: Bent, Pyramidal, Tetrahedral, Linear

- **QAS Readiness:** `Ready (`mol_h2o`,`mol_nh3`,`isotope_ch4`) + CO2`
- **User Story:** As a student memorizing VSEPR tables, I want to drag a hydrogen on CH4, NH3, or H2O out of place and watch it snap back to 109.5°, 107°, or 104.5°, so that I understand lone-pair repulsion physically.
- **Touch / Control Flow:** Hand tool: bend one H bond on each molecule and release; read equilibrium angle.
- **Chemist's Verification Criterion:** Equilibrium angles reproduce textbook VSEPR hierarchy: $\text{CH}_4 (109.5^\circ) > \text{NH}_3 (107^\circ) > \text{H}_2\text{O} (104.5^\circ)$.

## T03-S03: Acid-Base Neutralization: HCl + NaOH → NaCl + H2O

- **QAS Readiness:** `Ready (`neutralization` / `neutralization_3d`)`
- **User Story:** As a chemistry student, I want to watch a proton jump from HCl to OH- while Na+ and Cl- stay spectator ions, so that I understand net ionic equations ($\text{H}^+ + \text{OH}^- \to \text{H}_2\text{O}$).
- **Touch / Control Flow:** Step through `neutralization_3d` at 300 K with partial charges and atom labels visible.
- **Chemist's Verification Criterion:** Proton transfers spontaneously to OH- forming H2O; Na+ and Cl- remain solvated/paired as spectators.

## T03-S04: Alkali Metal + Water: Single Displacement (Na + H2O)

- **QAS Readiness:** `Ready (`sodium_water`)`
- **User Story:** As a student who watched a YouTube video of sodium exploding in water, I want to drop a Na atom onto water in slow motion and watch it donate an electron, ejecting H2 gas and forming NaOH.
- **Touch / Control Flow:** Run `sodium_water` at 1x and step-by-step; inspect partial charge on Na climbing toward +1 as H–H forms.
- **Chemist's Verification Criterion:** Na oxidizes ($q_{\text{Na}} \to +$), O–H cleaves, H2 gas escapes, and OH- pairs with Na+.

## T03-S05: Hydrogen Bonding: Why Water Boils So Much Higher Than H2S

- **QAS Readiness:** `Ready (`water_dimer`+ Config-Only H2S dimer)`
- **User Story:** As a student, I want to pull apart a water dimer vs. an H2S dimer with my fingers and feel how much stickier the O–H···O hydrogen bond is, so that I understand anomalous boiling points.
- **Touch / Control Flow:** Two-finger split on `water_dimer` vs H2S dimer; compare binding energy in HUD.
- **Chemist's Verification Criterion:** Water dimer binding energy (~0.21 eV / ~5 kcal/mol) significantly exceeds H2S dimer due to higher O electronegativity and H-bond term.

## T03-S06: Halogen Reactivity Race: H2 + F2 vs. H2 + Cl2

- **QAS Readiness:** `Ready (`h2_f2`,`h2_cl2`)`
- **User Story:** As a student studying periodic trends, I want to compare H2 + F2 (explodes immediately at room temp) with H2 + Cl2 (waits for UV/heat), so that I see reactivity trends down Group 17.
- **Touch / Control Flow:** Run `h2_f2` vs `h2_cl2` at 298 K; observe spontaneous ignition in F2 vs metastability in Cl2.
- **Chemist's Verification Criterion:** Lower activation barrier and stronger H–F bond drive faster reaction in `h2_f2` than `h2_cl2` under identical thermostat.

## T03-S07: Precipitation Reaction: Ca2+ + 2 F- → CaF2

- **QAS Readiness:** `Ready (`caf2_precipitate` vs `caf2_control`)`
- **User Story:** As a student learning solubility rules, I want to watch Ca2+ and F- ions find each other in water and lock into a solid precipitate while a control salt stays dissolved.
- **Touch / Control Flow:** Compare `caf2_precipitate` against `caf2_control` using the Species cluster-size readout.
- **Chemist's Verification Criterion:** CaF2 nucleates growing ionic clusters in water due to high divalent lattice attraction; control ions remain dispersed.

## T03-S08: Isotopes: Same Chemistry, Different Weight (1H vs 2H vs 3H)

- **QAS Readiness:** `Ready (`isotope_ch4`,`atom_builder`)`
- **User Story:** As a student confused by isotopes, I want to add a neutron to Hydrogen in the Inspector to turn it into Deuterium (2H) and see its bonds stay identical while its vibration slows down.
- **Touch / Control Flow:** Inspector: click `n0 +` on H in `atom_builder` or compare CH4 vs CD4 in `isotope_ch4`.
- **Chemist's Verification Criterion:** Electronic/bonding forces are invariant to neutron count; vibrational frequency scales by $1/\sqrt{\mu}$ (heavier D vibrates slower).

## T03-S09: Limiting Reagent in Action (Excess H2 vs. O2)

- **QAS Readiness:** `Config-Only (`knallgas`with 4:1 H2:O2)`
- **User Story:** As a student struggling with stoichiometry, I want to run Knallgas with way too much H2 and watch the reaction stop dead as soon as the last O2 is consumed, leaving leftover H2.
- **Touch / Control Flow:** Load custom `qas.env.v1` with 16 H2 + 4 O2; ignite; read leftover H2 count in Species panel.
- **Chemist's Verification Criterion:** Max H2O yield is strictly bounded by $2 \times n(\text{O}_2)$; excess H2 remains unreacted.

## T03-S10: Ionic Crystal Lattice Geometry (NaCl Cube)

- **QAS Readiness:** `Ready (`nacl_crystal`)`
- **User Story:** As a student, I want to rotate a 3D NaCl crystal and see every Na+ surrounded by 6 Cl- neighbors (no discrete 'NaCl molecules' in a solid), so that I stop thinking of salts as paired molecules.
- **Touch / Control Flow:** Pan/orbit around `nacl_crystal`; tap an interior Na+ to inspect its coordination environment.
- **Chemist's Verification Criterion:** Rock-salt 6-coordinate cubic geometry remains stable at 300 K with alternating +/- partial charges.
