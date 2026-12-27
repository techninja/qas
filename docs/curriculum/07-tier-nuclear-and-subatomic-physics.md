# Tier 7: Nuclear & Subatomic Physics — Nuclides, Decay Chains & Beams

**Target Audience:** Nuclear physics students, health physics trainees, and curious explorers diving below the valence shell.  
**Default Toolbar Preset:** `subatomic (Inspector p+/n0/e-, Radiation Source/Beams, Decay Clock, Radiation Analysis)`  
**Pedagogical / Scientific Goal:** Make nuclear stability, decay modes, Q-values, stopping power, and neutron activation tangible while keeping nuclear MeV physics cleanly separated from eV chemistry.

---

## T07-S01: Chart of the Nuclides Builder: Valley of Stability

- **QAS Readiness:** `Ready (`atom_builder`)`
- **User Story:** As a nuclear physics student, I want to add protons and neutrons in the Inspector and watch a stable nuclide turn β- unstable (neutron-rich), β+/EC unstable (proton-rich), or α-unstable.
- **Touch / Control Flow:** Inspector: step `p+` and `n0` on H, C, or Zr (e.g., 87Zr → β+/EC t½ 1.68 h).
- **Chemist's Verification Criterion:** Decay mode, branching ratio, and half-life match AMDC/LiveChart data in `reference/nuclides.full.v1.json`.

## T07-S02: Tritium Beta-Minus Decay & Continuous Beta Spectrum

- **QAS Readiness:** `Ready (`tritium_decay`)`
- **User Story:** As a student, I want to watch ³H decay into ³He+ + e- + ν̄e and inspect the continuous electron kinetic energy spectrum in Radiation Analysis, proving a third unseen particle (neutrino) carries missing energy.
- **Touch / Control Flow:** Run `tritium_decay` with Radiation Analysis open; observe endpoint energy ~18.6 keV.
- **Chemist's Verification Criterion:** Daughter nuclide is ³He; beta energy spectrum follows Fermi beta-spectrum distribution (`betaSpectrum.js`) up to Q-value.

## T07-S03: Superheavy Alpha-Decay Chain (²⁹⁴Og → ²⁹⁰Lv → ²⁸⁶Fl → ²⁸²Cn)

- **QAS Readiness:** `Ready (`superheavy_chain`)`
- **User Story:** As a science enthusiast, I want to watch 12 atoms of Oganesson-294 cascade down an alpha-decay chain with time slowed down so millisecond half-lives take seconds, while the UI honestly notes unmodeled spontaneous fission.
- **Touch / Control Flow:** Run `superheavy_chain` with Radiation Analysis + Species panel; inspect recoil and charge state of daughter Cn ions.
- **Chemist's Verification Criterion:** Half-lives (0.7 ms → 9 ms → 130 ms) scale uniformly by `decayClockScale`; honest badge notes fission is unmodeled.

## T07-S04: Secular vs. Transient Equilibrium in a Decay Chain

- **QAS Readiness:** `Ready (`decay_chain`)`
- **User Story:** As a radiochemistry student, I want to track parent, intermediate, and daughter populations over time in a multi-step decay chain and see short-lived daughters track parent activity.
- **Touch / Control Flow:** Run `decay_chain` with Species count tracking and Radiation Analysis.
- **Chemist's Verification Criterion:** Stochastic exponential decay times $t \sim \text{Exp}(\ln 2 / t_{1/2})$ match Bateman equations in ensemble average.

## T07-S05: Thermal Neutron Activation & Capture Cross-Sections

- **QAS Readiness:** `Ready (`neutron_activation`)`
- **User Story:** As a nuclear engineering student, I want to fire thermal neutrons at a target isotope and watch neutron capture transmute it into an excited/radioactive isotope (A → A+1) with prompt gamma emission.
- **Touch / Control Flow:** Run `neutron_activation` with Neutron Beam tool; inspect captured nuclide in Inspector.
- **Chemist's Verification Criterion:** Capture probability and channels follow `reference/capture.subatomic.v1.json`; non-capturing nuclides honestly report 'no thermal data'.

## T07-S06: Alpha, Beta, and Gamma Stopping Power in Matter

- **QAS Readiness:** `Ready (`beam_target`)`
- **User Story:** As a health physics student, I want to shoot alpha, beta, and gamma beams at the same slab of atoms and watch alphas stop almost immediately with dense tracks while gammas penetrate deeply.
- **Touch / Control Flow:** Run `beam_target`; switch beam particle between alpha, beta, and gamma; pick tracks to inspect energy loss.
- **Chemist's Verification Criterion:** Stopping power $dE/dx$ and range follow Bethe-Bloch / `reference/stopping.subatomic.v1.json` tables.

## T07-S07: Nuclear Recoil & Hot-Atom Chemistry (Szilard-Chalmers Effect)

- **QAS Readiness:** `Config-Only (radioactive atom bonded in a molecule)`
- **User Story:** As a radiochemist, I want to watch a radioactive atom bound inside a molecule undergo α or β decay and see whether the nuclear recoil kinetic energy rips the daughter atom out of its chemical bond.
- **Touch / Control Flow:** Bond a decaying nuclide (e.g. ³H in H–T or ¹⁴C in CH4) and trigger decay; observe bond rupture from recoil.
- **Chemist's Verification Criterion:** Recoil energy $E_R = p^2 / 2M$ is physically injected into the daughter nucleus, breaking bonds when $E_R > D_e$.

## T07-S08: Rutherford Scattering: Alpha Beam vs. Heavy Nucleus

- **QAS Readiness:** `Config-Only (`beam_target`with Au/heavy target)`
- **User Story:** As a physics student, I want to aim an alpha beam at a thin layer of heavy nuclei and watch most alphas pass straight through while rare head-on hits bounce backward.
- **Touch / Control Flow:** Aim alpha beam at a spaced grid of heavy nuclei; trace deflected tracks.
- **Chemist's Verification Criterion:** Coulomb deflection angle follows Rutherford scattering impact-parameter dependence.

## T07-S09: Isotope Half-Life Clock Scaling Transparency

- **QAS Readiness:** `Ready (`superheavy_chain` / `tritium_decay`)`
- **User Story:** As a skeptical physicist, I want the UI to always display the exact ratio between simulation time and real decay time (`1.4×10¹¹×` etc.) so I never mistake accelerated decays for real-time rates.
- **Touch / Control Flow:** Adjust Decay Clock slider; inspect HUD disclosure text and Radiation Analysis timestamps.
- **Chemist's Verification Criterion:** HUD explicitly states real $t_{1/2}$ alongside scaled playback duration—zero hidden time warps.

## T07-S10: Cloud Chamber Track Identification Game

- **QAS Readiness:** `Ready (`beam_target`+ Track Picker)`
- **User Story:** As a student, I want to tap curved or thick ionization tracks left by unknown radiation events and identify whether each track was an α, β-, β+, or γ interaction from its thickness and length.
- **Touch / Control Flow:** Tap rendered tracks (`sandboxTrackPick.js`) to inspect particle type, initial MeV, and stopping distance.
- **Chemist's Verification Criterion:** Track length and ionization density match particle mass, charge $z^2$, and kinetic energy from `stopping.subatomic.v1.json`.
