# Electronic Spectra, Excitation and Photon Interactions

This page describes Phase C of the subatomic-expansion spec as built: the Spectral_Table, electronic absorption and emission, thermal excitation, photon interactions, the Photon_Source, and the Spectrum mode of Radiation_Analysis. The implementation is in `wasm-kernel/src/physics/excitation.rs` and `wasm-kernel/src/physics/interact.rs`; the committed source table is `reference/spectra.subatomic.v1.json`.

Related pages: [physics-subatomic-composition.md](physics-subatomic-composition.md) covers the Ionization_Table and the composition changed by photoionization. [physics-subatomic-decay.md](physics-subatomic-decay.md) covers Radiation_Particles, annihilation at rest, and the energy ledger. [physics-subatomic-capture.md](physics-subatomic-capture.md) covers transport, interaction ranges, and Photon_Rays. [physics-subatomic-analysis.md](physics-subatomic-analysis.md) covers the shared Radiation_Analysis store. [physics-subatomic-sound.md](physics-subatomic-sound.md) covers the Radiation_Channel that voices emission lines. [physics-subatomic-views.md](physics-subatomic-views.md) covers emitter markers and visible rays. The molecular dynamics and units are in [physics-engine.md](physics-engine.md).

“Exact” below means that the kernel evaluates the stated equation or copies a committed source value without changing it. It does not mean that the model contains every correction found in nature. “Illustrative” means a chosen rate, cross section, lifetime, reduced level scheme, or distribution that makes the process visible without claiming a measured magnitude.

Everything here is gated by the Subatomic_Layer. Turning the layer off clears electronic levels and prevents photon interactions, while the legacy molecular-dynamics path remains unchanged.

---

## The Spectral_Table

### Sources and generated files

Hydrogen uses the Rydberg formula. The other 20 kernel elements use neutral-atom strong-line pages from the [NIST Handbook of Basic Atomic Spectroscopic Data](https://physics.nist.gov/PhysRefData/Handbook/periodictable.htm), Sansonetti and Martin (2005), [doi:10.1063/1.1800011](https://doi.org/10.1063/1.1800011). The JSON records the URL, retrieval date, SHA-256 digest, original intensity, wavelength medium, and line reference for every cached NIST page. Content was rephrased for compliance with licensing restrictions.

The pipeline is:

1. `scripts/tables/subatomic/parseSpectra.js` reads the cached NIST strong-line pages.
2. `spectraAssemble.js` keeps the two strongest numeric-intensity neutral lines in 380–780 nm and the two strongest neutral lines overall, then deduplicates them.
3. `reference/spectra.subatomic.v1.json` commits the source records and selected values.
4. `emitSpectra.js` writes `wasm-kernel/src/tables/spectra.inc`, containing `(wavelength_nm, relative_intensity)` rows.
5. `scripts/tables/subatomic/check.js` regenerates the include from the JSON and, when the source cache is present, regenerates the JSON from the cached pages. Any byte difference fails the check.

The table covers 21 elements and 68 tabulated lines. Sodium has only its D doublet in the selected set: 588.9950 nm at relative intensity 1 and 589.5924 nm at 0.5. The source labels both as air wavelengths. The compact kernel table preserves that numeric value but not the medium field, so the engine uses the number directly in `hc/λ`. That is a documented approximation, not a conversion to vacuum wavelength.

### Hydrogen and “Rydberg exactness”

For hydrogen the engine stores no line list. It represents principal levels n = 1…16 and computes each gap at run time:

```text
1/λ = R_H (1/n_low² − 1/n_high²)
R_H = 1.0967758×10⁷ m⁻¹
E = hc/λ
```

`R_H` and its NIST hydrogen source are committed in the JSON. With this constant the Balmer transitions to n = 2 are 656.469627 nm (3→2), 486.273798 nm (4→2), 434.173034 nm (5→2), and 410.293517 nm (6→2). The Phase C validation compares emitted Photon_Rays with those same formula values to 10⁻⁶ nm.

The Rydberg result is exact **within this model**: the kernel evaluates the formula directly, rather than selecting or fitting a display colour. The model does not resolve fine structure, Lamb shifts, hyperfine structure, pressure broadening, Doppler broadening, or transition-specific lifetimes and branching ratios. Those omissions matter when comparing it with a high-resolution measured hydrogen spectrum.

### Other elements

For a non-hydrogen element the engine creates one ground level and one upper level for each committed strong line. Every represented line is treated as a transition to the ground state because the Handbook strong-line rows alone do not provide a complete, connected term scheme. Only neutral atoms use these levels. Ions and elements outside the 21 table rows have no Phase C level model.

The wavelengths and relative-intensity numbers are sourced. The reduced level scheme, four-line selection rule, and use of line intensity as an excitation-choice weight are illustrative. The source pages do not state wavelength uncertainties, so the JSON keeps the underlying line reference rather than inventing an uncertainty.

---

## Excitation_Engine

Each atom has a level code, a remaining lifetime in frame boundaries, and held electronic energy. The buffers are allocated with the kernel state and add no allocation to the frame path.

### Photon absorption

A user photon carries `TAG_PHOTON_INTERACT`. During its 25 pm transport segments it first tests for a matching electronic transition, before photoelectric or Compton interactions. A neutral atom absorbs it when

```text
|E_photon − ΔE_level| / ΔE_level ≤ 10⁻⁶.
```

The photon is removed. Its full energy moves from the ledger’s particle column to the electronic (`ionization`) column, and the atom holds the photon’s actual energy. Keeping the accepted photon energy, rather than replacing it with the centre of the tolerance window, lets the later emission return exactly what was absorbed.

The tolerance and the yes-or-no absorption are model choices. The engine does not calculate a natural linewidth, oscillator strength, or absorption cross section.

### Lifetime and spontaneous emission

A level lifetime is sampled once from

```text
frames = max(1, ceil(−ln(1 − u) × 4)),
u = Random_Stream(seed, Excite, frame, slot, level).
```

The mean of four frame boundaries is illustrative. The Spectral_Table has no Einstein A coefficients. When the timer expires, a non-hydrogen atom returns to its ground level. Hydrogen chooses uniformly among the lower represented principal levels, which permits cascades but is not a physical branching-ratio model.

The emitted direction is isotropic on the `Excite` Random_Stream. The emitted energy is the held electronic energy minus the lower level energy. The ledger transfers that amount from electronic energy to particle energy exactly; if the particle buffer is full, it books the energy as escaped. A composition change quenches held excitation into the implicit medium.

### Thermal and collisional excitation

Only `flame_sodium`, `knallgas`, `knallgas_3d`, and `knallgas_3d_ign` run the thermal pass. Its temperature is the hotter of the Bath_Target and the instantaneous three-dimensional kinetic temperature. For each neutral ground-state atom:

```text
p(T) = 0                                             for T ≤ 900 K
p(T) = min(0.02, 0.002 (T − 900 K)/(3000 K − 900 K)) otherwise.
```

The event draw and line-choice draw use distinct `Excite` keys. Hydrogen starts at n = 3 so a cascade can produce Hα. A tabulated element chooses among its selected lines by committed relative intensity; sodium therefore emits at 588.9950 or 589.5924 nm.

This entire probability law is illustrative. It is not derived from collision cross sections, density, relative velocity, or detailed balance. The kernel supplies the selected line energy to the electronic ledger instead of removing it from atom kinetic energy. That deliberate choice lets the layer-on knallgas scene emit light without changing its molecular-dynamics trajectory. The subsequent electronic-to-photon transfer still closes exactly.

The UI marks these simplifications in both places that expose them:

- the Developer drawer line `#thermalExcitationRate` marks the temperature-scaled rate, four-frame lifetime, and reduced non-hydrogen levels;
- the `flame_sodium` Lab_Gallery card marks its collision rate while identifying the D wavelengths as sourced.

---

## Photon_Source and Photon Interactions

The Photon_Source picker accepts integer vacuum wavelengths from 100 to 1000 nm. A tap injects an isotropic lamp photon and a drag injects a photon along the aim direction. The page converts the selected wavelength with `hc = 1239.8419843320026 eV·nm` and sends a frame-stamped `emitPhoton` Command; the worker and CLI replay the same command path.

### Electronic absorption versus ionization

A photon first gets the discrete-level match described above. If no level absorbs it, the photon interaction pass tests the atom. This ordering means a line photon can excite a represented neutral atom without being consumed by the more schematic interaction geometry.

### Photoelectric effect

Within the illustrative photoelectric radius `b < 20 pm`, an atom with at least one electron uses its current Ionization_Table threshold B:

```text
E_photon ≤ B: no photoelectron
E_photon > B: K_electron = E_photon − B.
```

The `RemoveE` Composition_API path changes the atom, and the photoelectron leaves along the incident photon direction. The atom takes the momentum difference. The implicit medium balances the recoil-energy term, and the ledger closes.

The threshold rule and `K = E − B` are exact model equations. B is sourced from NIST ASD where the Ionization_Table has a measured stage; its existing Inspector marker identifies calculated, limit, missing, and Slater-estimated stages. The 20 pm radius, step-function geometry, incident-direction electron, and implicit recoil medium are illustrative.

### Compton scattering

When photoelectric absorption does not happen, an atom with an electron can Compton-scatter the photon in the encounter region out to 100 pm. The engine draws `cos θ` uniformly from −1 to 1 and an azimuth uniformly from 0 to 2π, then applies

```text
λ_out − λ_in = λ_C (1 − cos θ)
λ_C = 2.42631023867 pm.
```

The recoil electron receives the lost photon energy and the vector momentum difference. The wavelength-shift equation and committed electron Compton wavelength are exact within the model. The 100 pm encounter geometry and uniform angle distribution are illustrative; the implementation does not use the Klein–Nishina differential cross section or an element-dependent incoherent-scattering function.

### Positron annihilation

A positron first slows to the medium’s stop threshold. It then annihilates at rest with one implicit medium electron. Two photons of 510.99895 keV leave in exactly opposite directions, and the positron’s residual kinetic energy goes to the medium. The two energies and back-to-back momentum are exact model invariants. The at-rest-only trigger and the implicit electron are simplifications inherited from particle transport; in-flight annihilation and explicit bound-electron kinematics are not modelled.

The Photon_Source palette exposes the Phase C interaction magnitudes with an Illustrative_Marker. Its tooltip names the 20 pm photoelectric radius, the encounter region out to 100 pm, and the uniform Compton-angle draw. It separately states that the threshold equation, Compton shift, and annihilation energy follow their equations.

---

## Spectrum Mode, Colour and Sound

The Spectrometer opens the Spectrum mode of Radiation_Analysis for the whole scene or a dragged region. It reads the same bounded Radiation_Store and `Histogram` used by Energy mode:

- photon births form the emitted series;
- `PR_ABSORBED` Photon_Rays form the absorbed series;
- each photon contributes once to each applicable view;
- intensity is photon count, not radiometric power;
- the wavelength point is `hc/E` at the geometric centre of the shared energy bin;
- the visible strip spans 380–750 nm and uses the Particle_Palette.

The counts and their scope are exact records of what reached the page’s bounded store. Bin centres, a finite analysis window, and the 65,536-birth ring limit are display resolution, stated by the panel rather than physical line broadening. The panel does not infer temperature or concentration from intensity.

Visible Photon_Rays use the CIE-based Particle_Palette described in [physics-subatomic-capture.md](physics-subatomic-capture.md). Non-visible photons use labelled stand-in colours. The Radiation_Channel maps an optical emission to the element’s Element_Note or line wavelength, quantises it to the consonance scale, and applies its shared voice budget. That sound is sonification, not a measured optical frequency; see [physics-subatomic-sound.md](physics-subatomic-sound.md).

---

## Exact-versus-Illustrative Summary

| Process or quantity            | Exact or sourced in the implementation                                                         | Illustrative or reduced                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Hydrogen levels                | Rydberg equation with committed `R_H`; Balmer validation against that equation                 | n = 1…16 only; no fine, Lamb, hyperfine, Doppler, or pressure structure                                  |
| Other-element lines            | Committed NIST Handbook wavelength, intensity, medium, and line reference                      | At most four selected lines; each upper level connects to ground; air wavelength used numerically as `λ` |
| Absorption and emission energy | 10⁻⁶ matching rule as stated; accepted energy transfers back to a photon and closes the ledger | Yes-or-no line match; no linewidth or oscillator-strength cross section                                  |
| Spontaneous emission           | Keyed exponential draw and isotropic direction are deterministic across CLI, Wasm, and worker  | Four-frame mean lifetime; uniform hydrogen lower-level choice                                            |
| Thermal excitation             | Stated probability and keyed draws are evaluated exactly                                       | Probability law, supplied energy, selected-line weighting, and scene opt-in                              |
| Photoelectric effect           | Threshold and `K = Eγ − B`; NIST B where tabulated                                             | 20 pm radius, step-function cross section, electron direction, recoil medium                             |
| Compton scattering             | `Δλ = λ_C(1 − cos θ)` and vector recoil                                                        | Encounter geometry and uniform angle distribution                                                        |
| Annihilation                   | Two opposite 510.99895 keV photons for the implemented at-rest event                           | At-rest-only trigger and implicit medium electron                                                        |
| Spectrum                       | Counts from the shared store and `λ = hc/E`                                                    | Histogram resolution and bounded display window; intensity is count, not power                           |
| Visible colour and audio       | Deterministic mappings from the emitted energy                                                 | Display colour approximation and audible sonification, not extra atomic physics                          |

The focused UI test is `src/components/molecules/floating-panel/thermal-excitation-marker.test.js`. Kernel interaction tests are in `wasm-kernel/tests/particle_interact.rs`; Phase C targets are in `scripts/validate/tests/subC.js`; table checks are in `scripts/tables/subatomic/spectraFiles.test.js` and `scripts/tables/subatomic/check.js`.
