# Tier 5: Undergraduate Organic & Inorganic Chemistry — Mechanisms & Structure

**Target Audience:** University sophomores/juniors in Organic Chemistry, Inorganic Chemistry, and Materials Intro.  
**Default Toolbar Preset:** `ap-lab+ (Orbitals, Bond Order, Partial Charges, Inspector, Step, Camera Follow)`  
**Pedagogical / Scientific Goal:** Visualize 3D orbital overlap, steric hindrance, polarity-driven mechanisms, coordination geometry, and defect dynamics.

---

## T05-S01: Hybridization & Bond Order: Single, Double, Triple Bonds

- **QAS Readiness:** `Config-Only (C2H6, C2H4, C2H2)`
- **User Story:** As an Orgo I student, I want to compare ethane, ethene, and ethyne side by side and twist their C–C axes with my finger to feel free rotation in C–C vs. locked rotation in C=C.
- **Touch / Control Flow:** Hand tool: drag a hydrogen on C2H6 (rotates freely) vs C2H4 (springs back to planar due to $\pi$-bond barrier).
- **Chemist's Verification Criterion:** C–C bond length contracts $154 \to 134 \to 120\text{ pm}$; Wiberg/continuous bond order rises $1 \to 2 \to 3$; C=C resists torsion.

## T05-S02: SN2 Backside Attack & Walden Inversion

- **QAS Readiness:** `Engine Needed (directed C-X + nucleophile TS)`
- **User Story:** As an Orgo I student, I want to slingshot a nucleophile (OH- or Cl-) at the front vs. back of CH3Cl and watch the umbrella flip of the three hydrogens only on backside approach.
- **Touch / Control Flow:** Slingshot Cl-/F- toward front (steric/electrostatic repulsion) vs 180° backside of CH3Br/CH3Cl.
- **Chemist's Verification Criterion:** Frontside approach is repelled by halogen partial negative charge; backside passes through trigonal-bipyramidal transition state with inversion.

## T05-S03: Radical Chain Mechanism: H2 + Cl2 Initiation & Propagation

- **QAS Readiness:** `Ready (`h2_cl2`+ UV photon)`
- **User Story:** As an Orgo student, I want to fire one photon to split a single Cl2 into two Cl• radicals and watch them trigger a chain reaction converting H2 + Cl2 into HCl without more light.
- **Touch / Control Flow:** Photon beam splits 1 Cl2; step through Cl• + H2 → HCl + H• and H• + Cl2 → HCl + Cl•.
- **Chemist's Verification Criterion:** Radical propagation steps emerge from LEPS/reactive surface without pre-scripted chain counters.

## T05-S04: Hydrogen-Bond Network Lifetime & Grotthuss Proton Hopping

- **QAS Readiness:** `Config-Only (`water_liquid`+ 1 extra H+)`
- **User Story:** As a physical-organic student, I want to drop a single excess proton (H3O+) into liquid water and watch the positive charge hop across H-bonds faster than any single oxygen atom diffuses.
- **Touch / Control Flow:** Track the H3O+ oxygen index vs the moving positive charge center over 5000 steps.
- **Chemist's Verification Criterion:** Proton relay transfers +1 charge across adjacent water molecules with lower barrier than bulk O diffusion.

## T05-S05: Crystal Defects: Schottky Vacancy & Ion Hopping

- **QAS Readiness:** `Config-Only (`nacl_crystal`+ Erase 1 Na & 1 Cl)`
- **User Story:** As an inorganic chemistry student, I want to erase one Na+ and one Cl- from an NaCl lattice and heat it to watch neighboring ions hop into the vacancies.
- **Touch / Control Flow:** Erase tool removes 1 Na+ and 1 Cl- from `nacl_crystal`; raise Temp to 800 K and observe lattice diffusion.
- **Chemist's Verification Criterion:** Vacancy-mediated hopping preserves electroneutrality and exhibits Arrhenius temperature dependence.

## T05-S06: Dipole-Induced Dipole: Polar Water Meets Nonpolar Argon

- **QAS Readiness:** `Ready (`argon_water`)`
- **User Story:** As a student studying intermolecular forces, I want to watch a polar water molecule approach a neutral Argon atom and inspect how weak their attraction is compared to water-water.
- **Touch / Control Flow:** Drag Ar near H2O in `argon_water`; compare interaction energy and residence time against `water_dimer`.
- **Chemist's Verification Criterion:** Ar–H2O well depth is an order of magnitude weaker than H2O–H2O H-bond; Ar never steals H or forms covalent bond order.

## T05-S07: Amphoteric Water: Autoionization Barrier vs. Acid/Base Assist

- **QAS Readiness:** `Config-Only (`water_liquid`+ Inspector)`
- **User Story:** As a gen/inorg student, I want to force a proton off one water onto another with my finger and watch it immediately snap back unless stabilized, showing why $K_w = 10^{-14}$ is tiny.
- **Touch / Control Flow:** Hand tool: drag H from H2O #1 onto H2O #2 to make H3O+ / OH-, then release.
- **Chemist's Verification Criterion:** Unstabilized contact H3O+ / OH- recombines rapidly down a steep electrostatic gradient back to 2 H2O.

## T05-S08: Allotropes of Oxygen: O2 vs. O3 Stability

- **QAS Readiness:** `Ready (`ozone`)`
- **User Story:** As an inorganic student, I want to compare O2 and O3 bond lengths, partial charges (central O+ vs terminal O-), and thermal stability.
- **Touch / Control Flow:** Inspector on O3: observe central O positive partial charge, bent ~117° geometry, and lower decomposition temperature than O2.
- **Chemist's Verification Criterion:** O3 exhibits bent geometry (~117°), resonance-symmetric terminal O–O bonds (~128 pm), and lower thermal stability than O2 (~121 pm).

## T05-S09: DNA Base-Pair Hydrogen Bonding (A–T vs. G–C)

- **QAS Readiness:** `Engine Needed (larger organic aromatic planar support)`
- **User Story:** As a biochem student, I want to pull apart an A–T pair (2 H-bonds) and a G–C pair (3 H-bonds) with two fingers and feel the ~50% greater force required to unzip G–C.
- **Touch / Control Flow:** Two-finger split on A–T vs G–C base pairs at 300 K; compare peak trap force.
- **Chemist's Verification Criterion:** Planar aromatic rings stay rigid; G–C exhibits higher dissociation work than A–T due to three aligned H-bonds.

## T05-S10: External Electric Field Alignment of Polar Molecules

- **QAS Readiness:** `Config-Only (`water_liquid` + `electricFieldVPerNm`)`
- **User Story:** As a student learning dielectric response, I want to turn on an external electric field $\mathbf{E}$ across liquid water and watch every dipole torque into alignment, then relax when switched off.
- **Touch / Control Flow:** Toggle `electricFieldVPerNm: [0, 5, 0]`; watch O-ends point against $\mathbf{E}$ and H-ends with $\mathbf{E}$.
- **Chemist's Verification Criterion:** Net dipole vector aligns with $\mathbf{E}$ proportional to Langevin function $L(\mu E / k_B T)$ without distorting internal O–H bonds.
