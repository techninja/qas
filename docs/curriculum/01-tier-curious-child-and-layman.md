# Tier 1: Curious Child & Layman — Tactile Intuition of Matter

**Target Audience:** Ages 6–12, museum kiosk visitors, non-science adults exploring on a tablet or phone.  
**Default Toolbar Preset:** `explorer (Hand, Place [H, O, C, Na, Cl, Ar], Temp Slider, Reset)`  
**Pedagogical / Scientific Goal:** Build visceral, wordless intuition that matter is made of jiggling, sticky-or-slippery spheres whose motion IS heat and whose snapping together IS chemistry.

---

## T01-S01: Drag Two Hydrogens Together to Feel a Bond Snap

- **QAS Readiness:** `Config-Only (explicit 2x H)`
- **User Story:** As a curious kid on a tablet, I want to drag two lone hydrogen atoms close with my finger and feel them snap into a vibrating pair, so that I see a chemical bond as an attractive spring rather than a rigid stick.
- **Touch / Control Flow:** Hand tool: drag H #1 toward H #2; watch electron clouds merge into a single peanut-shaped H2 cloud and bounce rhythmically.
- **Chemist's Verification Criterion:** H–H equilibrium settles near ~74 pm; pulling gently stretches the bond; releasing springs it back without exploding.

## T01-S02: Two-Finger Pull-Apart to Break a Molecule

- **QAS Readiness:** `Ready (`mol_h2o` / `mol_hf`)`
- **User Story:** As a tactile learner, I want to put two fingers on two bonded atoms and pull them apart until the bond snaps, so that I intuitively feel that breaking bonds takes effort (energy).
- **Touch / Control Flow:** Two-finger split gesture (existing `sandboxFieldRoute.js` trap split) on H2O or HF; bond stretches, turns tense, then releases with recoil.
- **Chemist's Verification Criterion:** Harmonic trap force transfers real kinetic recoil into both fragments upon dissociation; no instant teleportation.

## T01-S03: Heat Means Jiggling (Cryo to Boiling Water)

- **QAS Readiness:** `Ready (`water_sphere` / `water_cluster`)`
- **User Story:** As a layman, I want to slide the temperature from icy cold to blazing hot on a droplet of water and watch it go from shivering ice-like clump to dancing liquid to flying steam, so that I understand temperature is just atomic speed.
- **Touch / Control Flow:** Temp slider sweep: 50 K → 300 K → 900 K with Hand tool available to poke the droplet.
- **Chemist's Verification Criterion:** Mean kinetic energy scales linearly with $T$ under BAOAB; cluster stays cohesive at low $T$ and evaporates into free H2O monomers at high $T$.

## T01-S04: Why Noble Gases Are Shy (Argon Bounce)

- **QAS Readiness:** `Ready (`argon_cluster` / `argon_liquid`)`
- **User Story:** As a museum visitor, I want to push two Argon atoms together and watch them refuse to snap into a tight bond—only gently clinging when super cold—so that I see why some elements don't react.
- **Touch / Control Flow:** Hand tool + Temp slider: try mashing Ar atoms at 300 K (they bounce off), then chill to 40 K (they huddle into a soft van der Waals cluster).
- **Chemist's Verification Criterion:** Zero covalent bond order between Ar–Ar; attraction comes solely from weak UFF/D3 dispersion (~0.01 eV well).

## T01-S05: Slingshot Billiards: Momentum & Heavy vs. Light Atoms

- **QAS Readiness:** `Config-Only (H, O, Ar explicit)`
- **User Story:** As a casual player, I want to slingshot a tiny Hydrogen atom into a heavy Argon atom and then do the reverse, so that I feel atomic mass and inertia directly.
- **Touch / Control Flow:** Slingshot tool: fire H at Ar (H bounces right back), then fire Ar at H (H rockets away).
- **Chemist's Verification Criterion:** Elastic momentum conservation $m_1 v_1 + m_2 v_2$ governed by real atomic masses (1.008 u vs 39.948 u).

## T01-S06: Drop Salt into Water and Watch It Melt Away

- **QAS Readiness:** `Ready (`nacl_water` / `nacl_dissolve_3d`)`
- **User Story:** As a kid who has stirred salt into water, I want to drop a tiny salt crystal into water molecules and watch water swarm around the sodium and chlorine pieces to pull them apart, so that 'dissolving' stops looking like disappearing.
- **Touch / Control Flow:** Hand tool: nudge an NaCl cluster into a water droplet; watch O-sides face Na+ and H-sides face Cl-.
- **Chemist's Verification Criterion:** Water dipoles orient electrostatically around Na+ and Cl-, weakening the ionic attraction without scripted dissolution.

## T01-S07: Oil and Water Refuse to Mix

- **QAS Readiness:** `Ready (`oil_water`)`
- **User Story:** As a curious cook, I want to stir oil molecules and water molecules together with my finger and watch them separate back out on their own, so that I see why salad dressing splits.
- **Touch / Control Flow:** Hand tool: drag alkane/oil molecules into the water cluster, release, and watch water re-form its tight H-bond network, pushing oil out.
- **Chemist's Verification Criterion:** Hydrophobic exclusion emerges purely from stronger water-water electrostatics/H-bonding versus weak dispersion with nonpolar chains.

## T01-S08: Build Your Own Water Molecule from Scratch

- **QAS Readiness:** `Config-Only (empty box + Place H, O)`
- **User Story:** As a young explorer, I want to tap empty space to drop one Oxygen and two Hydrogens and watch them self-assemble into a bent Mickey-Mouse water molecule, so that I discover why H2O isn't a straight line.
- **Touch / Control Flow:** Place tool (H, O): drop 1 O and 2 H nearby at 150 K; watch them snap into a ~104.5° V-shape.
- **Chemist's Verification Criterion:** Unconstrained relaxation converges to O–H ~96 pm and H–O–H ~104.5° via UFF/VSEPR angle terms.

## T01-S09: The Spark That Makes Rocket Fuel (Knallgas Pop)

- **QAS Readiness:** `Ready (`knallgas` / `knallgas_3d_ign`)`
- **User Story:** As a layman, I want to see hydrogen and oxygen gases happily ignoring each other until I flick one fast with the slingshot (a spark), triggering a chain reaction into water, so that I understand why fuel needs a match.
- **Touch / Control Flow:** Slingshot tool: watch peaceful H2 + O2 mix, then flick one molecule hard to supply activation energy $E_a$.
- **Chemist's Verification Criterion:** System remains metastable at 300 K; localized high-KE impact initiates exothermic H2O formation (tracked by T24 metric).

## T01-S10: Listen to Atoms Hum & Click (Audio Intuition)

- **QAS Readiness:** `Ready (Audio Mixer +`water_liquid`)`
- **User Story:** As a sensory learner, I want to hear gentle pitched hums and clicks as atoms collide and bond, speeding up when I heat the chamber, so that I can hear temperature and collisions even without reading graphs.
- **Touch / Control Flow:** Audio toggle ON + Temp slider + Hand tool poking clusters.
- **Chemist's Verification Criterion:** Audio pitch/event rate maps directly to real collision impulse and kinetic temperature from the WASM telemetry stream.
