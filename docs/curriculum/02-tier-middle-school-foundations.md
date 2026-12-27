# Tier 2: Middle School Foundations — States of Matter, Mixtures & Conservation

**Target Audience:** Grades 6–8 students & teachers covering NGSS physical science standards (MS-PS1).  
**Default Toolbar Preset:** `explorer+ (Hand, Slingshot, Place/Erase, Temp Slider, Species Panel, Play/Pause)`  
**Pedagogical / Scientific Goal:** Connect microscopic particle behavior to classroom vocabulary: elements, compounds, mixtures, phase changes, density, and conservation of mass.

---

## T02-S01: Element vs. Compound vs. Mixture Sorting Sandbox

- **QAS Readiness:** `Config-Only (O2 + H2O + Ar mix)`
- **User Story:** As a 7th grader, I want to inspect a box containing Argon atoms, O2 pairs, and H2O molecules while the Species panel counts them live, so that I can distinguish elements, compounds, and mixtures visually.
- **Touch / Control Flow:** Tap atoms to highlight whole molecules (`nextSelection`), compare formulas in the Species panel.
- **Chemist's Verification Criterion:** Bond-order cluster detector accurately classifies monatomic Ar, homonuclear O2, and heteronuclear H2O.

## T02-S02: Phase Transition Tour of Argon (Solid → Liquid → Gas)

- **QAS Readiness:** `Ready (`argon_phase` / `argon_liquid`)`
- **User Story:** As a middle schooler, I want to heat a neat crystal of Argon step by step and watch it melt into a sliding puddle and then boil into a fast gas, so that I see phase changes don't break atoms.
- **Touch / Control Flow:** Temp slider: 20 K (ordered crystal) → 90 K (mobile liquid) → 250 K (gas filling box).
- **Chemist's Verification Criterion:** Crystal order melts near Ar's LJ melting regime; atom count remains strictly conserved across all three phases.

## T02-S03: Conservation of Atoms During Combustion

- **QAS Readiness:** `Ready (`methane_burn` / `methane_burn_3d`)`
- **User Story:** As a student learning chemical equations, I want to count every C, H, and O atom before and after methane burns into CO2 and H2O, so that I prove matter is rearranged, never destroyed.
- **Touch / Control Flow:** Pause before ignition, note atom inventory; ignite via temp/slingshot; pause after reaction and recount.
- **Chemist's Verification Criterion:** Exact invariant: total C, H, O counts before == after; Species panel shows CH4 + O2 converting toward CO2 + H2O.

## T02-S04: Squeeze the Box: Pressure & Collision Rate

- **QAS Readiness:** `Config-Only (`water_vapor`+ Chamber Size)`
- **User Story:** As a student learning gas laws, I want to shrink the container walls while keeping temperature constant and watch molecules hit the walls and each other much more often, so that I understand Boyle's Law intuitively.
- **Touch / Control Flow:** Chamber size slider (reflective boundary): shrink box by 50% at constant 500 K; observe collision rate and wall impulse.
- **Chemist's Verification Criterion:** At constant $T$, halving volume increases collision frequency and pressure proportionally (ideal-gas scaling at low density).

## T02-S05: Why Hot Water Dissolves Salt Faster

- **QAS Readiness:** `Ready (`nacl_dissolve_3d`)`
- **User Story:** As a student, I want to run two links of the exact same salt-in-water scene—one at 280 K and one at 360 K—and race how fast the crystal breaks apart, so that I connect thermal energy to dissolution speed.
- **Touch / Control Flow:** Side-by-side embeds or reset with Temp slider set to 280 K vs 360 K; watch Species panel.
- **Chemist's Verification Criterion:** Higher $T$ increases water translational/rotational KE, accelerating ion detachment from lattice corners without changing force-field constants.

## T02-S06: Exothermic vs. Endothermic: Feel the Bath Heat Up

- **QAS Readiness:** `Ready (`peroxide_decomp` / `peroxide_hot_3d`)`
- **User Story:** As an 8th grader, I want to watch hydrogen peroxide (H2O2) break into water and oxygen in NVE (no thermostat) mode and see the temperature spike, so that I see chemical energy turning into heat.
- **Touch / Control Flow:** Switch thermostat to NVE (insulated box) after brief thermalization; watch H2O2 decompose and Species temp-delta bars turn hot red.
- **Chemist's Verification Criterion:** Potential energy drop $\Delta E_p < 0$ converts 1:1 into kinetic energy $\Delta E_k > 0$ with total energy $E_p + E_k$ conserved.

## T02-S07: Evaporation Cools the Remaining Liquid

- **QAS Readiness:** `Ready (`water_cluster`in open/large box)`
- **User Story:** As a student wondering why sweat cools skin, I want to watch a warm water droplet in a large box and notice that only the fastest (hottest) molecules escape, leaving the droplet colder.
- **Touch / Control Flow:** Watch Species panel temperature delta (`-K` vs `+K`) as fast surface H2O molecules break away from the cluster.
- **Chemist's Verification Criterion:** Escaping monomers carry above-average KE + pay H-bond escape PE, lowering the mean kinetic temperature of the remaining cluster.

## T02-S08: Physical Change vs. Chemical Change Side-by-Side

- **QAS Readiness:** `Ready (`water_vapor` vs `sodium_water`)`
- **User Story:** As a teacher, I want to embed boiling water next to sodium reacting with water so students can contrast molecules staying intact vs. bonds breaking and forming new substances.
- **Touch / Control Flow:** Dual-embed comparison using `qas.env.v1` links: boiling H2O (all clusters remain H2O) vs Na + H2O (new H2 and NaOH species appear).
- **Chemist's Verification Criterion:** Species panel shows 100% H2O in physical boiling vs new chemical species in Na + H2O.

## T02-S09: Why Ice Floats (Open H-Bond Cage vs. Liquid Water)

- **QAS Readiness:** `Ready (`water_liquid` / `water_sphere`)`
- **User Story:** As a student, I want to cool water slowly and zoom in on the hexagonal/tetrahedral gaps between water molecules, so that I see why water's shape leaves empty space when frozen.
- **Touch / Control Flow:** Cool `water_liquid` from 320 K to 240 K; toggle bond/H-bond lines and measure O–O spacing with the scale bar.
- **Chemist's Verification Criterion:** Directional H-bonding favors open tetrahedral coordination (~2.8 Å O–O) over close-packed 12-neighbor packing.

## T02-S10: Atoms Are Mostly Empty Space (Zoom Scale Tour)

- **QAS Readiness:** `Ready (`atom_builder`+ Zoom slider)`
- **User Story:** As a middle schooler, I want to zoom from a 2 nm box of gas down to a 50 pm single atom and see the tiny nucleus inside the fuzzy electron cloud, so that I grasp atomic scale.
- **Touch / Control Flow:** Zoom slider from 2000 pm → 400 pm → 50 pm with scale bar visible; toggle electron density cloud.
- **Chemist's Verification Criterion:** Scale bar accurately reports physical picometers/Ångströms matching Pyykkö covalent radii and orbital extent.
