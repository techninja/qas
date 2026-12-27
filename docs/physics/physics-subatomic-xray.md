# Electrons, Stopping and X-Rays

This page describes Phase D of the subatomic-expansion spec as built: the Electron_Gun, charged-particle stopping and deposition, the Xray_Table, characteristic Kα/Kβ emission, bremsstrahlung, the `xray_tube` scene, and its Spectrum and Energy views. The kernel implementation is in `wasm-kernel/src/physics/particles.rs`, `stopping.rs`, `interact.rs`, and `xray.rs`. The committed source tables are `reference/stopping.subatomic.v1.json` and `reference/xray.subatomic.v1.json`.

Related pages: [physics-subatomic-spectra.md](physics-subatomic-spectra.md) covers the photoelectric and Compton interactions that can create an inner-shell vacancy. [physics-subatomic-decay.md](physics-subatomic-decay.md) covers the Particle_System and energy ledger. [physics-subatomic-capture.md](physics-subatomic-capture.md) covers the original dry-air stopping model, the Range_Scale, and Ionisation_Tracks. [physics-subatomic-analysis.md](physics-subatomic-analysis.md) covers the shared Radiation_Analysis store and histograms.

“Exact” below means that the implementation copies a committed source value or evaluates the stated equation without replacing the result. It does not mean that the model includes every process in a real X-ray tube. “Illustrative” means a chosen geometry, rate, distribution, or reduced process that makes an event visible without claiming a measured magnitude.

Everything here is gated by the Subatomic_Layer. With the layer off, no Electron_Gun particle is accepted and the Xray_Engine does not run.

---

## The Xray_Table

### Sources and generated files

The table takes Kα1 and Kβ1 energies from Table 1-2 of the [X-Ray Data Booklet, third edition](https://xdb.lbl.gov/Section1/Sec_1-2.html), which cites Bearden’s evaluated X-ray wavelengths. The source table states no energy uncertainties, so every committed line has `energy_uncertainty_ev: null` and the explicit `uncertainty_not_reported` flag. The build does not invent an uncertainty.

The pipeline is:

1. `scripts/tables/subatomic/parseXray.js` reads the committed transcription of the booklet table.
2. `xrayAssemble.js` selects Kα1 and Kβ1 for the covered elements.
3. `reference/xray.subatomic.v1.json` commits the values, citations, retrieval metadata, and source digests.
4. `emitXray.js` writes `wasm-kernel/src/tables/xray.inc`.
5. `xrayValidate.js` checks coverage, ordering, source fields, the uncertainty policy, and the Moseley tolerance.
6. `scripts/tables/subatomic/check.js` regenerates the output and fails on any byte difference.

The table has 24 lines for 12 elements: Na, Mg, P, S, Cl, Ar, K, Ca, Fe, Cu, Br, and I. All emitted line energies come from these tabulated rows. There is no computed fallback for an element absent from the table.

Copper, the `xray_tube` target, has Kα1 = 8047.78 eV and Kβ1 = 8905.29 eV. The kernel converts eV to keV without changing the stored digits.

### Moseley’s trend

A screened hydrogenic Kα transition gives the approximate relation

```text
E_Kα ≈ 13.6 eV · (Z − 1)² · (1/1² − 1/2²)
     ≈ 10.2 eV · (Z − 1)².
```

This is Moseley’s trend, with one unit of screening. It explains why characteristic Kα energy rises roughly as the square of `Z − 1`.

The kernel does **not** use this expression to replace the Xray_Table values. `scripts/validate/tests/subD.js` causes the real kernel to emit a Kα photon for every covered element, then checks that:

- each emitted energy equals its table row to the CLI output tolerance;
- Kα rises strictly with Z;
- every row lies within 5% of `10.2 eV · (Z − 1)²`.

Moseley’s expression is an approximate validation trend. The emitted line energy is the sourced booklet value.

---

## Electron_Gun and Charged-Particle Stopping

The Electron_Gun picker accepts 1–300 keV. A tap emits toward +x and a drag supplies an aim. The page sends a frame-stamped `emitElectron` command, and the CLI, Wasm, and worker use the same `particles::emit_electron` path. The selected kinetic energy is used as entered after integer picker rounding.

An emitted electron receives `TAG_CHARGED_DEPOSIT`. That tag opts a user or scene-beam electron into Phase D’s nearby-atom stopping and deposition. Kernel-born decay electrons keep the Phase B dry-air transport and do not claim this external-source model in Track inspection.

### Stopping tables and Range_Scale

The Stopping_Table contains sourced NIST STAR rows:

- ESTAR electrons in dry air, liquid water, and argon;
- ASTAR alpha particles in those materials;
- PSTAR protons in dry air.

A positron uses the electron rows. The JSON records each material number, density, mean excitation energy, request, retrieval date, and cached-source digest. See the [NIST ESTAR/PSTAR/ASTAR database](https://physics.nist.gov/PhysRefData/Star/Text/intro.html), doi:10.18434/T4NC7P.

The dry-air transport walks the CSDA range table. For kinetic energy `T`, range `R(T)`, dry-air density `ρ`, path `Δx`, and Range_Scale `R_s`:

```text
g = Δx · 10⁻¹⁰ cm/pm · ρ · R_s
T_after = R⁻¹(R(T_before) − g).
```

Interpolation is linear in `(ln T, ln R)`. Walking the full table range therefore preserves the source table’s range ratios. The Range_Scale shortens every displayed path by the same factor. It is illustrative because the sandbox box is nanometres wide: the default `7.25×10⁷` makes a 5 MeV alpha stop in about 500 pm. The `xray_tube` scene uses `5×10⁸` to make a 100 keV electron lose enough energy inside its small target.

The source table values are sourced. Treating `R_s` as extra density is illustrative.

### Nearby material and deposition

For each 25 pm segment, an opted-in electron or positron deterministically chooses the nearest atom within the 100 pm encounter region. The atom selects a material row:

| Nearby atom   | Material row |
| ------------- | ------------ |
| H or O        | liquid water |
| Ar            | argon        |
| anything else | dry air      |

The ratio of that material’s total stopping power to dry air scales the segment’s loss, while the scaled dry-air areal thickness remains in use. This is not a microscopic mixture or track-structure calculation. One atom standing in for a material, the 100 pm region, and the hand-off to one nearest atom are illustrative.

If the handed-off loss exceeds the atom’s current Ionization_Table energy, the existing ionisation solve removes one bound electron and creates a tracked δ electron. The δ electron, ion recoil, and incident-particle energy use the same momentum and energy solve as a discrete ionisation event. A sub-threshold or kinematically unavailable remainder stays in the implicit medium.

The event bookkeeping is exact within that solve. The encounter geometry and resulting interaction magnitude stand in for material cross sections and are illustrative. The implementation does not use measured differential electron-impact, photoionisation, or bremsstrahlung cross sections.

---

## Characteristic X-Rays

A characteristic photon starts with one held K-shell vacancy. Two paths can create it:

- an opted-in electron ionises an atom and has enough transferred energy left after the current Ionization_Table threshold;
- an interacting photon passes the photoelectric threshold and has enough energy left after that threshold.

The engine then selects the element’s Kα1 or Kβ1 row:

```text
P(Kα1) = 0.85
P(Kβ1) = 0.15.
```

The selected line energy is removed from the ionisation or photoelectron budget and held in the electronic ledger column. At the same frame boundary, `xray::step` fills the vacancy, emits a real photon Radiation_Particle in a keyed isotropic direction, and moves the held energy to particle kinetic energy. If the particle buffer is full, the same energy is booked as escaped.

The line energy and ledger transfer are sourced or exact within the implemented bookkeeping. These parts are illustrative:

- one vacancy at a time per atom;
- treating any qualifying event as a K-shell vacancy;
- the fixed 85:15 Kα/Kβ choice;
- an immediate fill with unit fluorescence yield;
- an isotropic direction;
- no L lines, Auger electrons, multi-vacancy cascades, chemical shifts, line widths, or self-absorption.

Consequently, the simulated Kα/Kβ count ratio and characteristic emission rate are not measured copper yields.

---

## Bremsstrahlung

During stopping, an opted-in electron reports the continuous loss that remained in the implicit medium after any δ-electron hand-off. Reports from one electron in one frame are combined into a loss endpoint `L`. The Xray_Engine draws

```text
u = uniform(Random_Stream Xray)
E_photon = L · (1 − u),       0 < E_photon ≤ L ≤ T_electron.
```

It emits at most one bremsstrahlung photon for that electron in that frame. Its direction is another keyed isotropic draw. The ledger reclassifies `E_photon` from the medium column to the photon’s particle-energy column, so adding the visible photon does not add energy.

The endpoint and ledger transfer follow the energy the transport actually removed. The **shape is illustrative**: it is uniform in photon energy. A real tube’s spectrum depends on the electron-nucleus bremsstrahlung differential cross section, target thickness, electron slowing, absorption, detector response, and tube geometry. The implementation uses none of those cross sections and does not claim a physical absolute intensity or angular distribution.

The continuum endpoint is a segment/frame loss, not always the incident gun energy. It remains bounded by the electron kinetic energy, as Requirement 16 states.

---

## The `xray_tube` Scene and Spectrum UI

The scene is a teaching arrangement rather than a calibrated instrument:

- a steady beam emits one 100 keV electron each frame, 60 per wall-clock second at 1×;
- the beam starts at `(850, 600, −45)` pm, aims diagonally through the centre, and has a 60 pm source radius;
- the target is a 5×5 sheet of copper-63 atoms;
- copper keeps Z = 29 for the Xray_Table but uses the inert Unsupported_Fallback for molecular forces;
- the scene uses Range_Scale `5×10⁸`.

The beam energy and copper line energies are stated values. The beam rate, radius, target density, molecular fallback, and shortened range are illustrative.

Every X-ray is a normal photon birth in the Radiation_Delivery. Radiation_Analysis uses one shared bounded store:

- **Energy** bins the photon birth energy and shows the Cu Kα/Kβ bins plus continuum bins;
- **Spectrum** projects the same photon counts through `λ = hc/E`;
- X-ray Photon_Rays use the labelled cyan-white double-line stand-in palette because X-rays are invisible.

The counts are exact records of delivered simulated births. Histogram binning, bounded history, stand-in colour, and count-as-intensity display are presentation choices, not detector physics.

---

## Illustrative_Markers

Phase D exposes its simplifications where the user encounters them:

| UI surface                            | Marked quantity                                                                                                                               |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Electron_Gun source palette           | encounter/cross-section geometry, Range_Scale stopping, nearest-atom deposition, single-vacancy and 85:15 line choice, uniform bremsstrahlung |
| Source or beam electron Track details | the 100 pm cross-section stand-in, nearby material/deposition, and tracked δ electrons                                                        |
| Track path and Cloud_Chamber legend   | any non-unit Range_Scale, alongside the sourced real CSDA range                                                                               |
| `xray_tube` Lab_Gallery card          | beam/target rate and geometry, cross-section stand-ins, shortened range, vacancy model, line ratio, and continuum shape                       |
| Photon and Spectrum views             | X-ray colour is explicitly a non-visible stand-in                                                                                             |

A decay electron does not receive the “External e± model” marker because it does not carry `TAG_CHARGED_DEPOSIT`. Its non-unit Range_Scale still receives the separate range marker.

The focused marker checks are in `src/pages/sandbox/sandboxFieldRadiationElectron.test.js`, `src/components/organisms/app-toolbar/app-toolbar-radiation.test.js`, `src/sim/trackDetails.test.js`, `src/components/organisms/radiation-analysis/radiation-analysis-tracks.test.js`, `src/sim/labGallery.test.js`, and `src/data/experimentCatalogSubatomic.test.js`.

---

## Exact-versus-Illustrative Summary

| Process or quantity        | Sourced or exact within the implementation                                     | Illustrative or reduced                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Xray_Table                 | 24 X-Ray Data Booklet Kα1/Kβ1 energies and source metadata                     | only 12 covered elements and two lines; no uncertainty was reported by the source                       |
| Moseley relation           | validation evaluates `10.2 eV·(Z−1)²` as stated                                | screened-hydrogenic trend, not the emitted energy source or a complete atomic calculation               |
| Electron_Gun               | selected 1–300 keV kinetic energy and frame-stamped command                    | no electric field, tube voltage, cathode, current calibration, or space charge                          |
| Stopping                   | committed NIST STAR rows and log-range interpolation                           | Range_Scale, nearest-atom material, material-to-air ratio, and one-atom deposition                      |
| Ionisation and δ electrons | Ionization_Table threshold and event energy/momentum solve                     | 100 pm geometry, one represented bound electron, no measured differential cross section                 |
| Characteristic emission    | table line energy and ledger transfer                                          | single vacancy, qualifying-event trigger, 85:15 choice, unit yield, immediate isotropic fill            |
| Bremsstrahlung             | photon energy is bounded by recorded electron loss and conserved in the ledger | uniform energy shape, one photon per electron per frame, isotropic direction, no physical cross section |
| X-ray tube                 | 100 keV input and Cu table energies                                            | beam rate/radius, 5×5 target, density, fallback chemistry, and accelerated stopping                     |
| Spectrum and Energy        | both count the same delivered photon births; `λ = hc/E`                        | finite bins/window, count rather than radiometric power, invisible-colour stand-in                      |
| Determinism                | keyed Xray stream gives the same choices across CLI, Wasm, and worker          | deterministic sampling does not make an illustrative distribution physical                              |

## Validation and Rebuild Commands

- `node scripts/tables/subatomic/check.js` checks the stopping and X-ray sources and generated includes.
- `node scripts/validate.js sub.moseley` runs the emitted-line Moseley Target_Test.
- `node --test src/sim/xrayTubeAnalysis.test.js` checks that the real scene feeds both lines and the continuum to Energy and Spectrum.
- `cargo test --release --features cli xray` runs focused kernel X-ray tests where the Cargo filter selects them.
- `node scripts/spec.js imports` checks JavaScript and CSS import conventions.

The table files and tests contain the complete retrieval metadata and numeric tolerances. This page describes the as-built model; it does not add a physical cross section or a more detailed X-ray cascade.
