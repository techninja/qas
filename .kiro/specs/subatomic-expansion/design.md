# Design Document

## Overview

This design turns a QAS atom into its contents — protons Z, neutrons N, electrons e — and builds the confirmed atomic and subatomic behaviours on top: radioactive decay with emitted particles, electronic excitation and emission spectra, the photoelectric effect, Compton scattering, and characteristic and bremsstrahlung X-rays. Every new process is opt-in per scene behind a Subatomic_Layer flag, deterministic through the existing counter-based Random_Streams, event-driven at frame boundaries, and surfaced through the canvas-first UI. While the flag is off, the kernel is byte-identical to the start of this feature.

The design follows the requirements. It reuses the kernel, parity, golden, and validation tooling of `.kiro/specs/physics-platform-buildout/` and `.kiro/specs/realism-expansion/`, and the UI of `.kiro/specs/canvas-first-ui/`. It supersedes the never-built composition/decay sketch of realism-expansion (that spec's Requirements 27–34 and design Components 11–15, parked at task 5.41 before its Phase C) and reuses the parts of that sketch that are already in the tree.

**Checkpoint 2 revision.** Phase A is built and pushed (`4f14ad3`). The maintainer's feedback adds four Phase A follow-ups (task group 11, closed by checkpoint 12, run before Phase B):

- **Full tier.** A Full_Tier of the Nuclide_Table with all 3558 NUBASE2020 ground states and 821 isomers, so that any operation that lands on a known nuclide is accepted (Component 14).
- **Unbound nuclides.** Teaching reasons for unbound nuclides (Component 14).
- **All elements.** Element_Display_Records for all 118 elements (Component 15).
- **Clouds.** Composition_Clouds that follow e and Z (Component 16).

It adds three Phase B pieces:

- **Ionization_Table.** The NIST ionization energies and the electron affinities, as the first Phase B task (Component 17).
- **Capture.** Nucleon particles, neutron and proton capture, the Neutron_Source, and an iodine activation scene (Component 18).
- **Tracks.** The cloud-chamber Track_Renderer with Photon_Rays and the energy palette (Component 19).

It also moves the file-size limits to a checkpoint gate (Component 20). The teaching note on the maintainer's question, "what would happen if a proton or neutron hit this atom and fused?", is in Component 18.

**Post-checkpoint-12 revision.** Two maintainer decisions change how sizes and the gate are handled. No requirement, property or task number changes.

- **Sizes are recorded, not capped (D21, OD18).** After task 11.4 the Wasm_Build's gzip growth was +71,583 B against the 72 KiB cap of Req 26.5, which left 2,145 B for the Phase B kernel and tables. The maintainer dropped the hard caps for this experimental feature. Each checkpoint writes a Size_Record, and soft Size_Ceilings of 2 MiB gzip for the Wasm_Build and for the Lazy_Page_Data flag a jump without failing anything (Component 14, "Size policy"). Hosting with compressed transfer and long caching is a deferred deployment note (Future Work).
- **Gate scope (OD17, resolved).** The File_Size_Gate covers only code, tests and docs in the codebase. canvas-first-ui task 36.2 excludes `.check/` through clearstack's ignore settings, so git-ignored scratch leaves the gate and the violation baseline drops by the `.check/` entries (Component 20).

### Findings from the code that shape the design

Read before writing; these pin the design to what exists.

- **Atom layout.** `wasm-kernel/src/physics/types.rs` stores atoms in a flat `Vec<f64>` with `ATOM_STRIDE = 14`: x, y, z, vx, vy, vz, fx, fy, fz, mass (9), charge (10), epsilon (11), sigma (12), t_eff (13). `el_idx: Vec<usize>` holds the element index per slot; `N_ELEMENTS = 16`; `MAX_ATOMS = 512`. The element identity today is the element index plus the stored mass and charge — exactly the "stored as independent identity" the maintainer wants replaced.
- **Element tables.** `EL_SYMS = ["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"]` in `wasm-kernel/src/layout.rs` and the duplicated list in `wasm-kernel/src/bin/qas_sim/output.rs`; `EL_TABLE` (16 × 8 floats) and `el_mass` (16 masses) in `scenes.rs`/`layout.rs`; `src/data/elements*.js` mirror them with isotopes and `Z`. SMILES already parses isotope and charge brackets (`[2H]`, `[Na+]`) in `layout.rs::parse_smiles`, but the catalog has none today (a start-hash test asserts this).
- **Random_Streams exist.** `wasm-kernel/src/physics/rng.rs` is already built (realism task 1.6): `Stream { Decay = 1, Transfer = 2, Tunnel = 3, Particle = 4, Ignition = 5 }`, with `draw`, `uniform`, `normal`, `isotropic`, all pure functions of (seed, stream, frame, substep, slot, k), libm-only so native and wasm agree, with fixed reference values pinned in tests. `State.rng_seed` is set at scene load. This is the determinism spine; this spec reuses the `Decay` and `Particle` streams and adds `Excite` and `Xray` ids.
- **Frame pipeline.** `wasm-kernel/src/physics/integrator.rs::step_frame_inner` runs: reset counts → `apply_ignition_schedule` → `cell_list.rebuild_from` → `baoab_substeps` (the 6-substep BAOAB loop) → align → `apply_boundary` → `apply_plasma_break` → `compute_bond_list` → `decrement_cooldowns` → `frame_count += 1` → `update_obs` → `update_positions_cache`. Frame-boundary subatomic work slots in after `compute_bond_list` (bond orders available) and before `update_obs`, so the per-substep inner loop is untouched and the rare-event work runs once per frame.
- **Input channels.** `add_impulse(st, slot, dvx, dvy)` in `bonds.rs` applies a velocity impulse and books external work into `st.ext_work` (`OBS_EXT_WORK`). `inject_energy` and `inject_photolysis` (`ignition.rs`) already kick selected atoms and selected bonds. These are the momentum/energy coupling the radiation uses.
- **Ignition kinds.** `scenes.rs::Ignition` has `None`, `Thermal`, `Spark`, `Photolysis { frame, el_a, el_b, count, energy_kj }`, `ThermalPulse { start, frames, temp_k }`, applied through `SceneDef::fire_ignition` and `apply_ignition_schedule`. A radioactive-source and a beam are new ignition-like scene inputs in the same style.
- **State hash.** `wasm-kernel/src/bin/qas_sim/single.rs::state_hash` is FNV-1a over active slots' positions, velocities, then element ids. Backward compatibility (Req 1.2) means this hash is unchanged while the flag is off; the Decay_Log, Composition_Events, and particle buffer are compared separately in parity, not folded into this hash.
- **Snapshot protocol.** `src/sim/simProtocolLayout.js` has a 24-float header `H`, `OBS_LEN = 12`, a per-atom record `ATOM_STRIDE = 11` (id, el, mass, q, x, y, z, vx, vy, vz, formal), and `snapshotLen(nAtoms, nBonds, nTrans, nEvents)`. `simCoreSnapshot.js::snapshot` builds it from `get_atom_kinematics`, `get_atom_props`, `get_atom_formal`, `transitions_ptr`, `obs_ptr`. `simProtocolDecode.js` decodes. This is where composition and particle blocks attach, with a version bump.
- **Worker commands.** `simCoreSceneCmds.js::SCENE_COMMANDS` (init, clear, loadScene, addAtom, removeAtom, seedBond, setAngles, setBounds) and `simCoreControlCmds.js::CONTROL_COMMANDS` (drag, trap, impulse, bath, gamma, volume, config, spark, inject, pause, step, …) are the Command_Channel. New commands (`tickle`, `emitPhoton`, `emitElectron`, `source`, `irradiate`, `decayScale`) attach here. The CLI mirror is `wasm-kernel/src/bin/qas_sim/commands.rs` (`--commands`, with a `--tickle` sketch in the realism design).
- **Inspector already fakes nucleons.** `src/sim/inspectorAtom.js::renderQuarkInspector` draws protons/neutrons from `atom.neutrons`, and `atomManager.js`/`wasmBridgeEntities.js` derive `neutrons = round(mass) − Z` and `electrons = Z − charge` on the JS side today. This spec moves that identity into the kernel and feeds the Inspector from the Snapshot instead of deriving it on the main thread.
- **Toolbar contexts and audio channels.** `src/utils/toolbarContexts.js::CONTEXTS` lists Explore, Push/pull, Build (each with a tint and item list); `src/utils/audioChannels.js::CHANNELS` lists pad, formed, broken, clicks, strum, cue, noise, tool. Adding a Radiation context and a `geiger` channel follows those shapes exactly.
- **Findings for the checkpoint 2 revision** (read after Phase A was built):
  - *Why presses fail.* `composition_api` rejects any (Z, N) outside the 57 committed Nuclides with `noNuclide`. Iodine has only ¹²⁷I, so +n and +p on iodine always failed, and only electron ops worked.
  - *AME parser gap.* `scripts/tables/subatomic/parseAmdc.js::parseAmeMass` skips lines shorter than 130 characters. In the cached `mass_1.mas20.txt` that drops 1008 of the 3558 AME2020 rows. Every dropped row is an estimated (`#`) mass whose line is 129 characters long. None of the 57 committed Nuclides is affected. The Full_Tier needs all 3558 rows.
  - *⁴H is in NUBASE.* NUBASE2020 lists ⁴H as a resonance (t½ 139 ys, 100 % n). So "no NUBASE entry" does not define "unbound". 108 ground states decay only by direct nucleon emission with t½ < 1 ns, have no measured half-life, or are marked `p-unst`. They are the listed Particle_Unbound_Nuclides. Every (Z, N) outside NUBASE lies past the listed edge of its Z: the listed ground states of each Z form one contiguous run of N with no internal gaps.
  - *A Natural_Mode trap.* `natural_nuclide(Z, mass)` picks the tabulated ground state with A = round(mass). Br is stored at 79.904 u, so with a Full_Tier lookup every natural Br would become ⁸⁰Br (radioactive, 17.7 min). Natural_Mode must keep resolving against the Detailed_Tier first.
  - *The cloud with a bare proton.* `splatElementOfZ` returns null for He, Li, Be, B and Ne and for every Unsupported_Element, so their clouds never draw. `splatCharge.js::chargeStates` also clamps the charge state to Q_MAX = +3, so a bare Be⁴⁺ or C⁶⁺ draws a Be³⁺ or C³⁺ cloud. H⁺ already draws nothing, which is correct. The cloud follows e already, because `derive` shifts the partial charge `atoms[b+10]` by every change of Z − e, and the charge state is round(q).
  - *Orbital fits.* `scripts/orbitals/fitOrbitals.js` fits Slater-type orbitals: nodeless R ∝ r^(n*−1)·e^(−ζr) with ζ = Z_eff/n*, Z_eff from Slater's 1930 rules, and n* = 1, 2, 3, 3.7, 4.0, 4.2 for n = 1…6. Each (n*, form) shape is fitted once in lengths of 1/ζ and scaled at draw time by n*·a₀/Z_eff, so any element or ion whose n* is fitted has a mixture. The Density_Mode fit is per neutral element, because it mixes shells of different ζ. An ion's density is the sum of its subshells' s shapes (`splatMixtures.js::shellDensity`). `requiredShapes()` reads the 16 `EL_SYMBOLS`. So the committed sets are n* 1, 2, 3 (with d), 3.7 and 4. An f subshell is drawn spherically averaged (`orbitalSampling.js::ORBITALS[3] = ['s']`), and the orbital path gives it no mixture.
  - *Element_Note.* `src/utils/audioPeriodic.js::elementPosition` already derives period, group and block for Z 1–118. But a numeric argument is read as a 16-element `EL_SYMBOLS` index, so a kernel index 16–20 or an Unsupported_Element has no note.
  - *Naming.* The CLI molecules line (`bin/qas_sim/molecules.rs::sym`) and the worker Product_Counts name an Unsupported_Element by its Ne host row. No existing scene or manifest cell contains one.
  - *File-size checks.* `scripts/spec.js` delegates to `@techninja/clearstack`, configured by `.env`.
    - `code lines`: `.js` and `.css` files other than `*.test.js`, at most 150 lines (`SPEC_CODE_MAX_LINES=150`).
    - `tests`: `*.test.js` files, at most 300 lines (the clearstack default; `SPEC_TEST_MAX_LINES` is unset).
    - `docs`: `.md` files, at most 500 lines (`SPEC_DOCS_MAX_LINES=500`), excluding every path that contains `.kiro/` (`SPEC_DOCS_IGNORE=.kiro/`). It cannot run through `scripts/spec.js`, because `node scripts/spec.js docs` opens the clearstack docs browser instead. So the docs check runs only inside `spec.js all` (which rewrites files) or from the menu.
    - Not checked: Rust files and the `.kiro/specs` documents. The `.check/` scratch tree is scanned, because it is not in `SPEC_IGNORE_DIRS` (until canvas-first-ui task 36.2; OD17, Component 20).
    - Today: 15 code violations (12 in `scripts/`, 3 in `.check/`), 1 test violation (`scripts/validate/fidelity.test.js`, 405 lines) and 9 docs violations (`UPGRADE_TODO.md`, `docs/physics-engine.md`, `docs/physics-gaps.md`, and 6 in `.check/`). All predate this feature.
  - *Dev server.* `src/server.js` serves `src/` with `express.static('src')` and no compression, plus `/scenes`. `reference/` is not served, so the page cannot fetch the committed JSON. The page already fetches data this way (`/icons.json` in `app-icon.js`).
  - *Frame time.* DT = 0.25 fs and N_SUB = 6, so one frame is 1.5 fs. At 60 frames per second the sandbox advances 9×10⁻¹⁴ s of simulated time per wall-clock second.
    - *Distances per frame.* A photon travels 450 nm (4.5×10⁵ pm), a 100 keV electron 246 nm, a 5 MeV α 23 nm and a 4 MeV neutron 42 nm. A thermal (2200 m/s) neutron travels 3.3 pm.
    - *What that means for tracks.* With the box about 2000 pm wide, every charged particle above a few eV crosses its whole (Range_Scale-shortened) track within the frame it is born. So the whole track appears at once, as it does in a cloud chamber, and the 1–2 s fade is a wall-clock effect of the renderer. Only thermal neutrons and thermal protons drift visibly from frame to frame.
- **Perf, golden, parity.** `scripts/perf/perfBudgets.js::REFERENCE` sets the Reference_Device (headless Chromium, 1024×768, light = `knallgas_3d`, heavy = `water_liquid`, 60/30 fps with 5% tolerance → 57/28.5). `scripts/golden/capture-start.js` writes and `--check`s the Start_Hash_Manifest and already supports `--add-new` for new scenes/presets. `scripts/diag/parity-presets.js` and `scripts/parity/experiments.js` are the parity harness. `scripts/validate.js --gates-only` runs the 15 Gate_Tests.

### Research findings

Constants and sources for the Reference_Tables and the validation targets. Each is cited in the generated JSON and in `docs/`.

- **Nuclear decay.** Tritium ³H → ³He + e⁻ + ν̄, half-life 12.32 y (4500 ± 8 d), β⁻ Q = 18.59 keV, 100% to the ³He ground state ([NNDC ENSDF A = 3](https://www.nndc.bnl.gov/ensnds/3/He/beta_decay.pdf); [NIST, 4500 ± 8 d](https://pmc.ncbi.nlm.nih.gov/articles/PMC4877155/)). Half-lives, decay modes, branching ratios, Q-values, and emitted-particle energies for the committed Nuclides come from NUBASE2020/AME2020 and NNDC/ENSDF, fetched by the table build script. Content was rephrased for compliance with licensing restrictions.
- **X-rays (Moseley's law).** The Kα line energy follows E ≈ 13.6 eV·(Z − 1)²·(1/1² − 1/2²) = 10.2 eV·(Z − 1)², with screening ≈ 1 ([Moseley's law, Wikipedia](https://en.wikipedia.org/wiki/Moseley's_law); [HyperPhysics Moseley plot](https://hyperphysics.phy-astr.gsu.edu/hbasees/quantum/moseley.html)). Characteristic lines are cross-checked against the X-ray Data Booklet; Kβ scales similarly with a different screening. Content was rephrased for compliance with licensing restrictions.
- **Compton scattering.** The wavelength shift is Δλ = (h/m_e c)(1 − cos θ), with the electron Compton wavelength λ_C = h/(m_e c) = 2.42631 pm, independent of the incident wavelength, zero at 0° and 2λ_C at 180° ([Compton wavelength, Wikipedia](https://en.wikipedia.org/wiki/Compton_wavelength)). Content was rephrased for compliance with licensing restrictions.
- **Spectra.** Hydrogen lines come from the Rydberg formula 1/λ = R(1/n₁² − 1/n₂²) with R = 1.0967758×10⁷ m⁻¹; the Balmer series (n₁ = 2) gives Hα at 656 nm. Other elements' strong lines, including the sodium D doublet near 589 nm, come from [NIST ASD](https://physics.nist.gov/PhysRefData/Handbook/Tables/sodiumtable2.htm). Content was rephrased for compliance with licensing restrictions.
- **Photoelectric effect.** Emission occurs only above the threshold: K_max = hf − φ, with threshold frequency f₀ = φ/h; below f₀ no electron is emitted regardless of intensity ([OpenStax University Physics III §6.3](https://phys.libretexts.org/Bookshelves/University_Physics/University_Physics_(OpenStax)/University_Physics_III_-_Optics_and_Modern_Physics_(OpenStax)/06:_Photons_and_Matter_Waves/6.03:_Photoelectric_Effect)). Here φ is the atom's inner-shell binding energy. Content was rephrased for compliance with licensing restrictions.
- **Annihilation.** A stopped positron and an electron annihilate into two photons of 511 keV (the electron rest energy m_e c²) emitted back-to-back, conserving momentum.
- **Stopping power.** Charged-particle energy deposition uses illustrative ESTAR/ASTAR-style stopping tables (NIST) committed small; the magnitudes are labelled illustrative.

Research for the checkpoint 2 revision. Counts come from the cached AMDC files (`.check/tables/subatomic/sources/`, retrieved 2026-12-10). Other sources were fetched with `/usr/bin/curl` on 2026-12-11. Content was rephrased for compliance with licensing restrictions.

- **NUBASE2020 and AME2020 in full.** [NUBASE2020](https://www-nds.iaea.org/amdc/ame2020/nubase_4.mas20.txt) (Kondev et al., Chin. Phys. C 45, 030001, 2021, doi:10.1088/1674-1137/abddae) has 5820 rows: 3558 ground states (Z 0–118) and 2262 excited states.
  - *Ground states.* 2832 have a measured half-life, 369 an estimated one (`#`), 17 a limit, 84 none, 3 are `p-unst`, and 253 are stable.
  - *Isomers.* 821 rows with i = 1–6 and an isomer letter have t½ ≥ 1 ms or are stable (¹⁸⁰ᵐTa). With the 3558 ground states that makes 4379 Full_Tier entries.
  - *Modes.* Those entries carry 7214 decay-mode items in 47 kinds: IT, β⁻, β⁺ (β⁺ + EC together), α, β⁻n, β⁻2n, β⁺p, SF, p, EC, 2β⁻, cluster emission and others. 2027 of the items have no intensity (`?`).
  - *Masses and Q.* [AME2020](https://www-nds.iaea.org/amdc/ame2020/mass_1.mas20.txt) (Wang et al., Chin. Phys. C 45, 030003, 2021, doi:10.1088/1674-1137/abddaf) has all 3558 ground-state masses. Its Q_β⁻ is in `mass_1`, Q_α in `rct1`, and S_n and S_p in `rct2_1.mas20.txt`.
- **Iodine, verified against NUBASE2020.** ¹²⁷I is stable (100 %), and ¹²⁸Xe is stable (1.910 %). ¹²⁸I has t½ = 24.99 ± 0.02 min, with β⁻ 93.1 ± 0.8 % to ¹²⁸Xe and β⁺/EC 6.9 ± 0.8 % to ¹²⁸Te. From the NUBASE2020 mass excesses (¹²⁷I −88983(4) keV, ¹²⁸I −87738(4) keV, ¹²⁸Xe −89860.534(5) keV, n 8071.3181 keV, ¹H 7288.971064 keV), S_n(¹²⁸I) = 6826 keV and S_p(¹²⁸Xe) = 8166.5 keV.
- **Coulomb barrier.** V_C = 1.44 MeV·fm·Z₁Z₂/R with R = 1.2·(A₁^⅓ + A₂^⅓) fm gives 10.55 MeV for p + ¹²⁷I, 0.60 MeV for p + p, 2.19 MeV for p + ¹²C, and 0.44 MeV for d + t. At 300 K, kT = 0.0259 eV, so the p + ¹²⁷I barrier is 4.1×10⁸ kT.
- **Ionization energies.** [NIST ASD ionization energies](https://physics.nist.gov/cgi-bin/ASD/ie.pl) (Kramida, Ralchenko, Reader and NIST ASD Team, NIST Atomic Spectra Database ver. 5.12, 2024, doi:10.18434/T4W30F).
  - *CSV request.* `spectra=H-Og&units=1&format=2&order=0&at_num_out=on&ion_charge_out=on&e_out=0&unc_out=on` returns 6019 rows.
  - *Coverage.* Z 1–103 have every stage. Z 104–110 have only some stages (blank or missing rows). Z 111–118 are absent.
  - *Marks.* 5536 rows carry a bracket (semi-empirical) or parenthesis (theoretical) mark, mostly for highly charged ions. ¹²⁷I's first ionization energy is 10.451236(25) eV.
- **Electron affinities.** C. Ning and Y. Lu, "Electron Affinities of Atoms and Structures of Atomic Negative Ions", J. Phys. Chem. Ref. Data 51, 021502 (2022), doi:10.1063/5.0080243. It is the most recent critical compilation of atomic electron affinities and lists which atomic anions are unbound. It is a paper table, not a machine-readable service. The alternatives are Andersen, Haugen and Hotop (J. Phys. Chem. Ref. Data 28, 1511, 1999) and Rienstra-Kiracofe et al. (Chem. Rev. 102, 231, 2002); see OD10.
- **Thermal neutron cross sections.** [NIST NCNR, Neutron scattering lengths and cross sections](https://www.ncnr.nist.gov/resources/n-lengths/list.html), from V. F. Sears, Neutron News 3(3), 26–37 (1992). Column 8 is the absorption cross section for 2200 m/s neutrons. The HTML table has 283 isotope rows and an element row for each mono-isotopic element; iodine (100 % ¹²⁷I) has 6.15 b. Absorption equals radiative capture (n,γ) except where a charged-particle channel dominates: ³He (n,p) 5333 b, ⁶Li (n,α) 940 b, ¹⁰B (n,α) 3835 b, and ¹⁴N (n,p) 1.91 b. ENDF/B-VIII.0 has (n,γ) values for every nuclide, but only inside ENDF-6 files (OD11).
- **Element colours and radii.**
  - *Colours.* Jmol's CPK colours are `PAL.argbsCpk` in [`src/org/jmol/c/PAL.java`](https://github.com/BobHanson/Jmol-SwingJS/blob/master/src/org/jmol/c/PAL.java) (Jmol-SwingJS commit 709fd54), for Z 1–109; for example I is `#940094`, Xe `#429EB0` and Pb `#575961`. Z 110–118 have none. The PubChem periodic-table JSON copies these but leaves Er blank.
  - *Radii.* P. Pyykkö and M. Atsumi, "Molecular Single-Bond Covalent Radii for Elements 1–118", Chem. Eur. J. 15, 186–197 (2009), doi:10.1002/chem.200800987.
  - *Names and symbols.* The IUPAC periodic table, matching `composition::SYMBOLS`.
- **Screening constants.** J. C. Slater, Phys. Rev. 36, 57 (1930), doi:10.1103/PhysRev.36.57, works for any Z and any ion, and the committed fits use it. E. Clementi and D. L. Raimondi, J. Chem. Phys. 38, 2686 (1963), doi:10.1063/1.1733573, with the Z 37–86 extension by Clementi, Raimondi and Reinhardt, J. Chem. Phys. 47, 1300 (1967), doi:10.1063/1.1712084, covers neutral atoms only (OD13).
- **Charged-particle transport.** [PDG, Passage of Particles Through Matter](https://pdg.lbl.gov/2024/reviews/rpp2024-rev-passage-particles-matter.pdf) (Groom and Klein, rev. 2023, in S. Navas et al., Phys. Rev. D 110, 030001, 2024) gives the Bethe stopping power (∝ z²/β² at low energy, so ionisation peaks near the end of a heavy particle's range: the Bragg peak) and the Highland multiple-scattering angle θ₀ = (13.6 MeV/βcp)·z·√(x/X₀)·(1 + 0.038·ln(x·z²/(X₀β²))). For the CSDA ranges and stopping powers of electrons, protons and α particles in dry air, the source is [NIST ESTAR/PSTAR/ASTAR](https://physics.nist.gov/PhysRefData/Star/Text/intro.html) (Berger et al., NISTIR 4999). In a cloud chamber, α tracks are short, thick and straight, β tracks are thin and tortuous, and neutral particles show only through the charged particles they set moving.
- **Photon energy and colour.**
  - *Energy and wavelength.* hc = 1239.841984 eV·nm. The SI fixes h, c and e exactly, so E [eV] = 1239.841984/λ [nm]. At 511 keV, λ = 2.426 pm, the Compton wavelength, which is about a thousandth of the box width. Visible light (380–750 nm) is 10⁵ times wider than the box.
  - *Spectral colour.* The CIE 1931 2° colour-matching functions in the analytic form of C. Wyman, P.-P. Sloan and P. Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching Functions", JCGT 2(2), 1–11 (2013), [jcgt.org/published/0002/02/01](https://jcgt.org/published/0002/02/01/), then XYZ → linear sRGB by IEC 61966-2-1.
- **Neutron sources.** The ²⁴¹Am-Be(α,n) reference spectrum of [ISO 8529-1:2021](https://www.iso.org/standard/80060.html) is fast, with a mean energy of about 4 MeV. A moderator (paraffin or water) thermalises it toward a Maxwellian at kT (0.0253 eV at 293.6 K, the 2200 m/s point).

### Design decisions

- **D1. Opt-in per scene is the backbone (Req 1).** A `subatomic: bool` field on `SceneDef` and a `subatomic` field on `KernelConfig` gate every new process. `step_frame_inner` reads `st.subatomic` (set at scene load from the scene and preset) and, when false, calls no new code — the `if st.subatomic { subatomic_frame(st) }` block is the only insertion into the hot path. Existing scenes leave `subatomic` false, so `state_hash`, the Golden_Test, and the Start_Hash_Manifest are byte-identical (Property 1). New scenes set it true and get their own golden baselines and manifest cells via `capture-start.js --add-new`.
- **D2. Composition is the atom's identity (Req 2, 3).** `State.comp: Composition` with `z: Vec<u8>`, `n: Vec<i16>` (−1 = Natural), `ne: Vec<u8>`, plus a derived `nuclide: Vec<u16>` index (u16::MAX = stable/none) and an `unsupported: Vec<bool>` marker. `composition::derive(st, slot)` rewrites `el_idx`, the LJ columns `atoms[b+11..13]`, the reax columns, mass, and charge from the tables; it runs at scene load and after every Composition_Event, before the next force evaluation, with no allocation. Natural_Mode (`n = -1`) keeps the atom's start-of-feature mass, so a scene that does not set explicit N is bit-identical to today when the flag is off. This is the realism-expansion `Composition` sketch (its D11), implemented and extended with the `nuclide` and `unsupported` fields and wired to the UI.
- **D3. Element = f(Z), mass from the nuclide table, charge = Z − e (Req 2.2).** The element index is the position of Z in an extended `EL_SYMS`/`Z` map; mass is `mass_u + (e − Z)·m_e` for an explicit Nuclide (m_e = 5.48579909×10⁻⁴ u) and the Element_Table standard weight for Natural_Mode; net integer charge is Z − e, kept alongside the existing partial-charge model (`atoms[b+10]`), which continues to run. Chemistry re-evaluates by the new element because `derive` rewrites the force-field columns and `el_idx` before the next `accumulate_forces`.
- **D4. Unsupported elements get an inert fallback (Req 4).** The element set grows to cover the Nuclides this spec uses (at least He, Li, Be, B, Ne beyond the 16, in the style of realism D23). Any Z without a force-field row sets `unsupported[slot] = true` and uses an inert LJ-only interaction with the noble flag and no Morse bonds, so any Z a decay or a tickle can produce is representable and never panics (Property 5). The marker rides the Snapshot and labels the atom in the Inspector.
- **D5. Decay, particles, excitation, X-rays run once per frame (Req 6.2, 8.1, 21.5).** `subatomic_frame(st)` runs after `compute_bond_list`: drain pending Composition ops → `decay::step` → `particles::transport` and `particles::interact` → `excitation::step` → `xray::step`. Each draws from a Random_Stream keyed by (seed, stream, frame, 0, slot, k). No per-pair-per-substep work is added; rare events cost a per-atom or per-particle scan at the frame boundary, reusing `st.cell_list` for neighbour queries.
- **D6. Radiation is a separate capped SoA (Req 11).** `State.particles: Particles` is a preallocated structure-of-arrays (`kind: Vec<u8>`, `pos: Vec<f64>`, `dir: Vec<f64>`, `ke: Vec<f64>`, `len: Vec<f64>`), `MAX_PARTICLES = 512`, never resized after load. Photons and neutrinos are removed at creation or on escape (energy to the ledger); electrons, positrons, and alphas walk ballistic segments and deposit through the Impulse_Channel. Overflow drops new particles and counts them (Property 13). In v1 charged particles move ballistically (no field); a per-scene flag can enable a simple field later (Req 11.5).
- **D7. Coupling and closure through an energy ledger (Req 13).** An 8-column per-frame `Ledger` (atom KE, PE, particle KE, rest-mass, ionization, escaped, thermostat, external) extends the realism D15/D16 ledger. Every interaction moves energy between columns; a Composition edit is external work. The ledger closes within 1e-6 relative with no thermostat (Property 14), and momentum closes per event (Property 15). This reuses `add_impulse`'s external-work bookkeeping.
- **D8. Reference tables are generated from JSON with sources (Req 7).** `scripts/tables/subatomic/build.js` fetches NUBASE2020/AME2020/NNDC (nuclides), NIST ASD (spectra), and Moseley/X-ray-booklet values (Kα/Kβ), writes `reference/nuclides.subatomic.v1.json`, `reference/spectra.subatomic.v1.json`, `reference/xray.subatomic.v1.json`, `reference/stopping.subatomic.v1.json`, and the Rust includes `wasm-kernel/src/tables/{nuclides,spectra,xray,stopping}.inc`; `check.js` regenerates in memory and fails on any difference and on any entry missing a source or uncertainty. Tables stay small: only the Nuclides, lines, and energies a scene, tool, or target needs, plus decay daughters.
- **D9. Spectra and X-rays emit real photon particles (Req 14, 16).** The Excitation_Engine holds discrete levels (hydrogen exact from Rydberg, others from committed strong lines), absorbs a photon whose energy matches a gap within tolerance, and re-emits after a sampled lifetime; the Xray_Engine emits a characteristic Kα/Kβ photon when an inner-shell vacancy is filled and a bremsstrahlung photon when a free electron decelerates. Emitted photons are Radiation_Particles coloured by wavelength (visible) or by the non-visible palette (UV/X/γ). The Spectrum_Readout accumulates emitted wavelengths.
- **D10. UI follows the canvas-first patterns (Req 17, 18, 19, 5).** A Radiation Interaction_Context is appended to `toolbarContexts.js::CONTEXTS`; its tools (Photon_Source, Electron_Gun, Radioactive_Source, Geiger_Counter, Spectrometer) and the Irradiate action send frame-stamped Commands. Particles render on the Canvas_Renderer from the Snapshot; a `geiger` Mixer_Channel joins `audioChannels.js::CHANNELS`; the Inspector reads composition and stability from the Snapshot v2. Nothing calls the kernel on the main thread.
- **D11. Decay_Clock is a rate multiplier only (Req 9).** `st.decay_scale: f64` multiplies λ in the decay probability and nothing else, so a scene with no decaying atom is unchanged by it (Property 23). The UI and CLI show the factor next to every half-life and count.
- **D12. Coexistence with the parked realism-expansion physics.** Realism is frozen at its current `BASELINE`, parked before its Phase C (open gates G49, G50). This spec adds presets built on the current `BASELINE` (never editing it) with `subatomic: true`, and adds scenes with the flag on. It does not touch `leps_cons.rs`, the `leps`/`so-quench` items, or the parked gates, and it does not depend on folding any parked preset. The realism Random_Stream (`rng.rs`) and ledger sketch are reused as-is. If realism later resumes and folds its Phase C composition work, the two converge on the same `Composition` type; until then this spec owns composition behind its flag.
- **D13. Two tiers, one lookup, Detailed first (Req 26).** The Full_Tier answers "does this nucleus exist, what is its mass and how does it decay". The Detailed_Tier keeps the ENSDF fed levels, γ cascades and β spectra for the curated scene set.
  - *Lookup.* The kernel looks a (Z, N, isomer) up in the Full_Tier and follows a link to the Detailed_Tier row when one exists. Every value of a Detailed_Tier Nuclide comes from the Detailed_Tier.
  - *Natural_Mode.* Resolution reads the Detailed_Tier first, as it does today, so every existing atom keeps its Nuclide and mass, natural Br stays ⁷⁹Br, and no Start_Hash_Manifest cell can move.
  - *Encoding.* The Full_Tier kernel copy is a compact little-endian binary blob read in place (`include_bytes!`). Rust struct literals for 4379 entries would be about 2 MB of include text.
- **D14. Unbound is a teaching moment, then a process (Req 27).** In Phase A an op that lands on a Particle_Unbound_Nuclide is refused with a reason that names the drip line and the nearest bound isotope. In Phase B the Decay_Engine accepts the composition and sheds the excess nucleons at the same frame boundary (Unbound_Breakup), so the buttons let the user watch a nucleus fall apart. The 108 listed resonances and the unlisted (Z, N) share one rule, and both differ only in where the mass comes from: the table, or the liquid-drop formula marked Illustrative.
- **D15. Elements past the kernel rows get a face, not physics (Req 28).** The 118 Element_Display_Records are display data: Jmol colours, Pyykkö–Atsumi radii and IUPAC names. Physics stays the inert Unsupported_Fallback and stays labelled. Every reader that names or voices an atom (renderer, Inspector, classifier, Product_Counts, the CLI molecules line, Element_Note) takes the element from the composition Z. Layer-off scenes are unchanged, because only an op can change Z.
- **D16. Clouds keep Slater's rules (Req 29).** The Composition_Cloud uses the renderer's existing rule: `configuration(Z, q)` sized by Slater's Z_eff.
  - *Why not Clementi–Raimondi.* Their exponents cover neutral atoms only, up to Z 86, and switching to them would change every committed cloud. Slater's rules work for any Z and any ion, which is what transmutation needs.
  - *Fixes.* The charge-state clamp rises from +3 to Z, so a bare nucleus draws no cloud. He–Ne get Density_Mode fits. The missing n* = 4.2 shapes and the d shapes at n* = 3.7, 4.0 and 4.2 are fitted into new modules, so no existing module changes.
  - *Scope.* UI only: no kernel file, no golden or manifest impact.
- **D17. Electron energies from measured tables (Req 30).** The Ionization_Table is the first Phase B task, because the ledger's ionization column (task 3.1) and the ionisation interaction (Req 12.5) need it. dE for −e is the ionization energy of the current stage. dE for +e is minus the affinity of the species that gains the electron: the ionization energy of the restored stage for a cation, or the electron affinity for a neutral atom. An Unbound_Anion is refused, as an unbound nucleus is.
- **D18. Capture reuses the decay machinery (Req 31–33).** A captured nucleon merges into the target. Momentum is kept, and the lost kinetic energy plus the Separation_Energy becomes Compound_Nucleus excitation, which the Decay_Engine's γ-emission routine sheds as photons, with exact two-body recoil at each step. The product then decays through the Nuclide_Table. Neutron capture follows 1/v. Proton capture is gated by the Coulomb_Barrier. Both are scaled by one Cross_Section_Scale, shown in the UI. All draws are keyed Random_Stream draws at the frame boundary on a new `Stream::Capture = 8`.
- **D19. Tracks are kernel data drawn by a UI ring (Req 34, 35).** The kernel already walks charged particles in 25 pm segments.
  - *Kernel.* In Phase B it slows them by an illustrative stopping power scaled by the Range_Scale, deflects them by a Highland-style angle per segment, and publishes decimated track vertices and Photon_Rays in the Snapshot.
  - *UI.* The Track_Renderer keeps a preallocated ring of segments, fades them by wall-clock time, styles them by kind, and colours them by kinetic energy. Photons get rays coloured by energy.
  - *Why the kernel publishes vertices.* Track shape (wiggle, range, the Bragg peak) then comes from the transport that the parity tests check, not from a renderer effect.
- **D20. The file-size limits are a checkpoint gate (Req 25).** The `spec.js` line limits work as a complexity gate checked at each checkpoint after the feature's tests pass. During a task a file over its limit is recorded as a flag in the task's notes and does not block. Each checkpoint decomposes every changed file that is over its limit before it commits. The import-alias rule stays per task, because a wrong specifier breaks the worker at once. The gate covers only code, tests and docs in the codebase: `.check/` and other git-ignored scratch files are outside it (OD17, resolved after checkpoint 12; canvas-first-ui task 36.2 adds the ignore setting).
- **D21. Sizes are recorded, not capped (Req 7.7, 26.5, 26.6; OD18).** The Wasm_Build and the page data have no hard size cap. Each checkpoint writes a Size_Record with each item's size, gzip size and growth since the previous checkpoint. Soft Size_Ceilings of 2 MiB gzip for the Wasm_Build and 2 MiB gzip for the Lazy_Page_Data total flag an accident and fail nothing. Large page data stays lazily loaded, which keeps it off the first paint, and the kernel keeps reading its tables in place without a copy. Compressed transfer and cache headers are a hosting matter, deferred to deployment.

## Architecture

### Layering

```
                 Sandbox_UI (main thread)
   Inspector · Radiation toolbar · particle render · Spectrum_Readout · Geiger audio
                 │ Commands (frame-stamped)        ▲ Snapshots v2 (read-only)
                 ▼                                 │
                 Sim_Worker  ── steps ──▶  Wasm_Build  ─┐
                                                        │  same Rust source
   CLI_Harness (qas_sim, --commands/--tickle/--decay-scale)  ─┘
                 │
                 ▼
   Physics_Kernel step_frame_inner
     … baoab_substeps … compute_bond_list …
     if st.subatomic {  subatomic_frame(st):
        drain pending Composition ops
        decay::step        (Decay stream; Unbound_Breakup, free-neutron decay)
        particles::transport + interact   (Particle stream; slowing-down, scattering)
        capture::step      (Capture stream; n and p capture, γ de-excitation)
        excitation::step   (Excite stream)
        xray::step         (Xray stream)
        ledger::update
     }
     … update_obs … update_positions_cache
```

### Phase gating

- **Off (every existing scene).** `st.subatomic == false`. `subatomic_frame` is never called; `composition::derive` runs at load only to fill Natural_Mode metadata from `el_idx` (no change to mass, charge, forces, or the hash). `state_hash`, Golden_Test, Start_Hash_Test unchanged (Req 1).
- **On (new scenes and opted-in presets).** `st.subatomic == true`. The frame-boundary block runs. New scenes get their own golden baselines and manifest cells.

### Frame pipeline (kernel, additions in **bold**)

1. reset per-frame counts (events, qeq, **decay/particle/ledger counters**)
2. `apply_ignition_schedule`
3. `cell_list.rebuild_from`
4. `baoab_substeps` (unchanged inner loop)
5. `apply_alignment` (if `st.align`)
6. `apply_boundary`, `apply_plasma_break`
7. `compute_bond_list`
8. **`if st.subatomic { subatomic_frame(st) }`** — pending ops, decay (with Unbound_Breakup), particles (transport, slowing-down, scattering, interactions), capture, excitation, xray, ledger; all at this one boundary, all drawing from Random_Streams keyed by `frame_count`
9. `decrement_cooldowns`
10. `frame_count += 1`
11. `update_obs` (extended Observables: decay counts, particle count, overflow)
12. `update_positions_cache`

## Components and Interfaces

### 1. Subatomic layer flag (Req 1)

- `scenes.rs`: `SceneDef` gains `subatomic: bool` (default false for every existing scene). `config.rs`: `KernelConfig` gains `subatomic: bool`. `State.subatomic` is set at scene load as `scene.subatomic || cfg.subatomic`.
- `step_frame_inner` wraps the new work in `if st.subatomic { … }`. `inactive_models`-style test (`wasm-kernel/tests/subatomic_inactive.rs`) asserts a flag-off run of every existing scene equals the start-of-feature hash and that the new buffers, present but unused, do not change output.
- As built (task 1.1):
  - *Locations.* The design's short names are the real files: `config.rs`, `types.rs` and `integrator.rs` are `wasm-kernel/src/physics/{config,types,integrator}.rs`, and `SceneDef` is in `wasm-kernel/src/scenes.rs`. The stub is the new `wasm-kernel/src/physics/subatomic.rs::subatomic_frame(st)`, empty, re-exported from `physics`. The block sits after `compute_bond_list` and before `decrement_cooldowns` (pipeline step 8).
  - *Fields.* `SceneDef.subatomic` is spelled `subatomic:false` in all 38 catalog literals and in the 8 test scenes under `wasm-kernel/tests/`; Rust has no default for a struct field, so each literal names it. `KernelConfig.subatomic` is `false` in the two fully spelled-out configs, `PRE_WF3` and `LEGACY_40A8639`, and every other preset inherits it through `..BASE`. No preset is added yet; the first `{ name, subatomic: true, ..BASELINE }` preset comes with the first opted-in scene. `State.subatomic` starts from `DEFAULT_CONFIG.subatomic` (false).
  - *When it is set.* At scene load (`load_scene_def_seeded`) it becomes `def.subatomic || cfg.subatomic`. A legacy JSON scene has no flag, so `load_legacy_scene` uses `cfg.subatomic` (Req 1.6). `wasm_init` and the emptied state after a failed `load_scene_checked` use `cfg.subatomic`. `set_config` does not change it: a preset switch takes effect at the next load, the way scenes are reloaded after a preset change today. This differs from `align`, which `set_config` resets.
  - *Switches.* `wasm_set_subatomic(on)` and `wasm_get_subatomic()` are in `lib.rs`. The CLI `--subatomic` (`args.rs`, `RunParams.subatomic`) turns the layer on in `single::build_state` after the load. Without the flag, the load's value stands. Both last until the next load. Matrix cells pass `subatomic: false`, so the scene and preset decide.
  - *Flag off.* The only addition to the frame is one `bool` test. `state_hash` (`bin/qas_sim/single.rs`) reads positions, velocities and `el_idx` only. The Snapshot is built in JS from `get_atom_kinematics`, `get_atom_props`, `get_atom_formal`, `transitions_ptr` and `obs_ptr`. Neither reads `State.subatomic`. No Random_Stream is drawn and nothing is allocated.
  - *Tests.* `wasm-kernel/tests/subatomic_flag.rs` checks that every scene and preset is off and loads off under `baseline` and `legacy-40a8639`, that a scene flag or a `{ subatomic: true, ..baseline }` preset turns the layer on at load, and that a run with the layer on and the stub empty equals the same run with it off. That comparison covers atoms, bonds, events, Observables and the state hash, every frame, on seven runs with a spark, a photolysis, a thermal pulse, a Charge_Model and the plasma break. `tests/alloc.rs` adds `subatomic_layer_on_steps_without_allocating`. `args.rs` tests `--subatomic` parsing, and `single.rs` tests that `--subatomic` sets the flag and leaves stdout, stderr and the probe unchanged. `src/sim/wasmSubatomic.test.js` tests the Wasm exports on the vendored build: every scene loads with its own flag, the setter lasts until the next load or `wasm_init`, and the on and off hashes match each other and `qas_sim` with and without `--subatomic`.
- As built (task 1.3):
  - *What already existed.* `tests/start_hashes.rs` (realism task 1.5) runs every Start_Hash_Manifest cell through the `qas_sim` binary and compares the state hash and the stdout SHA-256. It already runs by default in `cargo test --release --features cli` and takes about 1340 s on 12 cores. `tests/determinism.rs` replays the Golden_Test (34 `single` and 4 `legacy_sweep` entries) through the binary under `legacy-40a8639`. Both run without `--subatomic`, so they already cover Property 1's recorded outputs with the flag off. Three gaps remained: no test asserted that the layer was off in those runs, no recorded run exercised the plasma break (no scene's bath exceeds 3800 K, and no manifest cell or golden entry raises it), and no test pinned the legacy draws.
  - *Files.* `wasm-kernel/tests/subatomic_inactive.rs` holds the tests. `tests/support/layer_off.rs` replays a `qas_sim` single run in-process in the same order as `build_state` and `run_single_state`, with the layer explicitly off. It asserts that the scene and preset load the layer off, sets `st.subatomic = false`, and runs `LAYER_OFF_CHECKS` after the load and after every frame. That list is the extension point where later tasks add "this buffer stays at its load value" checks (composition, pending ops, ledger, Decay_Log, particles, levels, X-rays). `tests/support/legacy_draws.rs` ports the two legacy generators and holds the probes. The Golden_Test loader moved from `determinism.rs` to `tests/support/golden_manifest.rs`, which both files include. `tests/support/start_manifest.rs` gained `Cell.scene`, `Cell.seed_axis`, `Manifest.seeds` and `Manifest.rejected`.
  - *Property 1, default run.* The default run replays a stratified sample of 280 cells. It takes all 76 `legacy-40a8639` cells and all 76 `baseline` cells, plus one cell per seed axis for each of the other 64 presets, with the scene rotating so that every scene meets both seed axes. Any cell outside `allowed_changes` must match its hash, and cells inside it must still run with the layer checks passing. A proptest adds 8 random manifest cells per run. `rejected_cells_stay_rejected` checks that the 8 load rejections still fail with the recorded message. `golden_single_runs_reproduce_with_the_layer_off` replays the 34 `single` golden entries and compares `final_atoms` byte for byte, plus every stdout column except `spike` (which the CLI's spike detector computes) on every frame. `plasma_and_thermostat_heavy_runs_keep_their_start_hashes` pins 9 runs to hashes recorded with a `qas_sim` built from `git archive` of e4df627, the tree before task 1.1; the current tree gives the same hashes. Six of those runs use the plasma break (water_cluster and h2_f2 at 6000 K, knallgas_3d at 5000 K), and three use γ = 1/fs. Each is run under `baseline` and under `legacy-40a8639`, except `argon_liquid`, which runs under `baseline` only. A fold into `baseline` re-records those pins along with the manifest's `allowed_changes`.
  - *Property 1, full run.* `every_manifest_cell_reproduces_with_the_layer_off` is `#[ignore]` and runs with `cargo test --release --features cli --test subatomic_inactive -- --ignored`. It replayed all 5008 cells in 1351 s: 4946 match and 62 `baseline` cells differ as `allowed_changes` permits. The in-process replay costs as much as `start_hashes.rs`, which already runs every cell through the binary by default, so running both by default would add about 22 minutes for the same hashes. The default sample therefore runs in-process, and the full in-process set is opt-in. The in-process replay cannot produce the stdout SHA-256 (the molecules line is CLI output) or the 4 `legacy_sweep` entries (JSON scenes and sweep drivers are CLI-only). Those stay with `start_hashes.rs` and `determinism.rs`, which stay required.
  - *Property 2.* The thermostat and plasma-break draws are not Random_Streams. Each is reseeded on every use from frame counters, with a SplitMix64 finalizer `mix`. The thermostat O step uses `mix(f + 1 + si·6364136223846793005 + sub·1442695040888963407)` followed by three `types::normal` draws. The plasma break uses `mix(f·0x9e3779b97f4a7c15)` followed by one `xorshift64` draw per live bond-list entry, and a pair breaks below 0.35. Neither key reads `rng_seed`, the scene, or `State.subatomic`. The pinned values are the six xorshift states and the three normals (as bits) at three (frame, slot, substep) keys, and the first four plasma states at frames 0, 1, 299 and 1000. The states come from an independent BigInt port. Frame 0 seeds the plasma generator with 0, so every live bond breaks at frame 0 above 3800 K; this is a legacy quirk, pinned as is. Two probes read the draws back out of the running kernel. The thermostat probe uses lone, force-free atoms 3200 pm apart: their velocity after each frame must equal the port's bit for bit. The plasma probe predicts the hit atoms from the bond list before each frame and compares them with the atoms whose cooldown is 7 after the frame. Both probes run with the layer on and off, as unit tests and as 100-case proptests (any start frame, elements, bath and γ; any catalog scene, seed, and bath above 3800 K). The probes check the draws rather than trajectories, so they stay valid when later tasks make flag-on runs differ. They use `baseline` and `legacy-40a8639` because the `bo_dynamics` plasma break draws per BO pair, and those pairs are not visible before the frame.
  - *Runtime.* The default `subatomic_inactive` binary takes about 75 s, mostly the 280-cell sample on 12 cores. The probes and pins take about 3 s.
  - *Deviation.* The Property 1 proptest runs 8 cases, because each case is a full 300-frame run (about 2.7 core-seconds). That is below the Testing Strategy's 100-case minimum for kernel-state properties. The fixed 280-cell sample and the opt-in full set carry the coverage, as `inactive_models.rs` does with its 8-case proptest. The Property 2 proptests run 100 cases.

### 2. Composition model (Req 2, 3, 4)

```rust
// wasm-kernel/src/physics/composition.rs
pub struct Composition {
    pub z:  Vec<u8>,          // protons
    pub n:  Vec<i16>,         // neutrons; N_NATURAL (-1) = natural isotope
    pub ne: Vec<u8>,          // electrons
    pub nuclide:     Vec<u16>,  // index into Nuclide_Table, or NO_NUCLIDE
    pub unsupported: Vec<bool>, // Unsupported_Fallback marker
}
pub const N_NATURAL: i16 = -1;
pub const NO_NUCLIDE: u16 = u16::MAX;

pub fn derive(st: &mut State, slot: usize);          // rewrite el_idx, LJ, reax, mass, charge
pub enum Op { AddE, RemoveE, AddP, RemoveP, AddN, RemoveN }
pub enum CompError { NoNuclide, ZBelowOne, NNegative, NeNegative, BadSlot }
pub enum Cause { User, Ionization, Capture, Decay, Deposition }
pub fn apply_op(st: &mut State, slot: usize, op: Op, cause: Cause) -> Result<CompEvent, CompError>;
```

- **Load.** From `el_idx` and SMILES brackets (`[14C]`, `[Na+]`): Z from the element, N from an isotope label or `N_NATURAL`, e = Z − net charge (D9 formal-charge rule from realism). Mass: Natural keeps `atoms[b+9]`; explicit N uses `mass_u + (e − Z)·m_e`.
- **Derive.** Rewrites `el_idx` (element = f(Z)), LJ columns, reax columns, mass, net charge, `nuclide`, and `unsupported`. Runs at load and after each Composition_Event.
- **Operations.** Validation first; on error the state is unchanged and the code returned (Req 3.6). A mass change keeps momentum (v_new = v·m_old/m_new) and books the KE change as external work (Req 3.4). Each op writes a `CompEvent [frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]` into `st.comp_events[MAX_COMP_EVENTS = 128]`; overflow counted.
- **Pending ops.** `st.pending_ops` ring (64) filled by the CLI `--tickle <frame>:<slot>:<op>` and the wasm `wasm_tickle(slot, op)`; drained at step 8 for `frame ≤ frame_count` (Req 3.7, parity Req 6).
- **Unsupported.** `derive` sets `unsupported[slot]` when Z has no force-field row and uses the inert LJ-only fallback (noble flag, no Morse). `--atoms` prints `z n ne q nuclide`.
- As built (task 1.6):
  - *Files.* `wasm-kernel/src/physics/composition.rs` holds the model, `physics::composition` (not glob re-exported, so its names cannot clash with `physics::*`). `State.comp` is in `types.rs`. The SMILES labels are in `layout.rs`. The loaders are `scenes.rs::load_scene_def_seeded`, `bin/qas_sim.rs::load_legacy_scene` and `lib.rs::wasm_add_atom`. The `--atoms` columns are in `bin/qas_sim/output.rs`.
  - *Layout and allocation.* `Composition { z: Vec<u8>, n: Vec<i16>, ne: Vec<u8>, nuclide: Vec<u16>, unsupported: Vec<bool>, net: Vec<i16> }` holds `MAX_ATOMS` entries per field (OD1), about 4.6 KB. `N_NATURAL = -1` and `NO_NUCLIDE = u16::MAX`. `State::new` allocates it with every other per-slot buffer, and every scene load runs `State::new`, so the allocation happens at load whether the layer is on or off. Decision: always allocate, never hash. Req 5.1 puts Z, N and e for every atom in the Snapshot and the Inspector shows them for every scene, so the composition has to exist with the layer off. A layer-only allocation would also need a second code path in each loader. Nothing in the step loop reads `st.comp`. Neither `state_hash` nor the Snapshot reads it in this task; task 1.11 decides the Snapshot block.
  - *Deviations from the D2 sketch.* (1) `net` is a sixth field: the net charge Z − e that the partial-charge model already carries. `derive` shifts `atoms[b+10]` and `formal[slot]` by the difference between Z − e and `net`, so a derive with an unchanged e changes no charge, even after `assign_formal` has moved a fragment's Formal_Charge to its heaviest atom. (2) `nuclide` indexes any tabulated state, stable, radioactive or isomer, not only radioactive ones as "(u16::MAX = stable/none)" suggests, because `--atoms`, the Inspector and the mass lookups all need it. The Decay_Engine (task 3.2) must test `NUCLIDES[k].is_stable()`.
  - *Load (Natural_Mode metadata).* `init_natural(st, slot, net)` sets Z = `Z_OF_EL[el_idx]`, N = `N_NATURAL`, e = Z − net (clamped to 0…255), `unsupported = false`, `net = Z − e`, and `nuclide = natural_nuclide(Z, stored mass)`. That nuclide is the tabulated ground state with A = round(mass), else the most abundant isotope. So isotope_ch4's H stored at 2.0 is ²H (N = 1), Br at 79.904 is ⁷⁹Br, and every catalog atom resolves to a tabulated nuclide. It writes `st.comp` only: no atom column, element index, charge, Formal_Charge or table changes. The net charge depends on the loader:
    - The catalog loader calls `load_compositions` right after `qeq::assign_formal`. That uses `load_nets`, which keeps an integer partial charge on its own atom (Na⁺ +1, Ca²⁺ +2, a neutral atom 0) and gives the rest of each BO_Graph fragment's D9 Formal_Charge total to the fragment's heaviest atom with a fractional charge. Every fragment therefore keeps its D9 total: water 0, the O of hydronium +1, the O of hydroxide −1.
    - Deviation from plain D9: D9 alone puts a bonded rock-salt sheet's total of 0 on one Cl, which would make every nacl_dissolve_3d sheet ion neutral. With `load_nets`, each sheet Na is e = 10 and each Cl is e = 18.
    - The legacy JSON loader (`init_from_charges`) and `wasm_add_atom` run no Formal_Charge pass. They use `ion_charge` alone: an integer partial charge, else 0.
    - `wasm_set_charge` leaves the composition alone. The Composition_API (task 1.9) is the path that changes e.
  - *SMILES.* `parse_smiles` reads `[<A>?<symbol><charge>?]`: isotope digits; a symbol, two letters when that is an element, else one, from all 118 (`composition::SYMBOLS`); then the first `+`/`-` in the rest as `+`, `-`, `+2`, `++`. Hydrogen counts, chirality and classes are ignored. Each atom gets a `layout::Label { z, a, charge }`. `Molecule.labels`, `PackedScene.labels` and `place_molecule` carry it, and a bracket charge is the partial charge when the component gives none. A label *applies* when it has an isotope, a charge, or a Z with no Element_Table row. Such an atom gets its element index (`UNSUPPORTED_EL` for an Unsupported_Element), then `apply_label` (Z, N = A − Z, e = Z − bracket charge, then `derive`) in the atom loop, before the bonds and `assign_formal` see its mass. After `assign_formal`, a labelled atom without a bracket charge takes e from `load_nets` and is derived again if e changed. A bracket that starts with no element symbol keeps the old reading (element 0). Before this task `[Na+]` read as H, `[2H]` as plain H and `[Pb]` as H. `tests/catalog_smiles.rs` now also asserts that every catalog bracket symbol is in `EL_SYMS` and that no catalog atom carries a label that applies, so no catalog layout changes.
  - *Decision on labels and the layer.* Labels apply at load whether the layer is on or off, because a label is part of the scene definition: `[13C]` should not load two different molecules depending on the flag. This is the one place where `derive` runs with the layer off, and it runs only at load for a labelled SMILES atom. No catalog scene has one, and neither the Wasm API nor a legacy JSON scene carries SMILES, so every existing scene keeps its bytes.
  - *Derive rules as built.* `derive(st, slot)` reads `(z, n, ne)` and allocates nothing.
    - *Element.* `el_of_z(z)`. A Z without a row gets `UNSUPPORTED_EL` and the marker.
    - *LJ and reax columns.* `atoms[b+11]` (ε), `atoms[b+12]` (σ) and `reax[3·slot..+3]` come from that element's `st.el_table` row, the cells every loader reads. Verified against `layout.rs` and `scenes.rs`: `atoms[b+13]` is the local temperature, not an LJ column, so it is left alone. The UFF x1/D1 columns are read per element by `forces.rs::el_params`, so they follow `el_idx`.
    - *Mass, Natural_Mode.* The stored mass stays while the element is unchanged and supported. Otherwise the mass is `standard_mass(z)`: the Element_Table weight (`layout::el_mass`), else the most abundant tabulated isotope, else the longest-lived tabulated ground state, else `stability_a(z)`.
    - *Mass, explicit N.* `mass_u + (e − Z)·m_e` with m_e = 5.48579909065×10⁻⁴ u (CODATA 2018). An isomer the slot already holds for this (Z, N) is kept. A (Z, N) that is not tabulated takes Z + N u, labelled Illustrative.
    - *Charge.* Net charge Z − e. `atoms[b+10]` and `formal` shift by its change (D3).
    - *Morse seeds.* An element or marker change drops the slot's per-pair Morse seeds, which belong to the old element's bonds.
    - *Not done here.* `derive` does not touch velocities. The momentum-keeping rescale (Req 3.4) belongs to `apply_op`, and the recoil to the Decay_Engine. Angle terms keep their load-time k and r0 but are bond-order gated. For task 1.9: a Z change on a Natural_Mode atom gets the new element's standard weight. A stored isotope mass such as the 2.0 of isotope_ch4's D therefore does not survive an add-proton/remove-proton round trip, so `apply_op` should probably make N explicit (the nuclide's N) before a Z change.
  - *Unsupported_Fallback (D4).* The host is Ne (`UNSUPPORTED_EL = 20`): noble, maximum valence 0, every pair `PAIR_NONBONDING`, the Noble_Wall de = 0, so the atom gets LJ (and Coulomb when charged) only. Its parameters are Ne's row: lj_eps 0.1757 kJ/mol, lj_sig 154 pm, uffX1 324.3 pm, uffD1 0.1757 kJ/mol, reaxV = reaxKover = reaxCsat = 0.
    - *Why the whole host row.* Taking all of Ne's row keeps the two non-bonded sets consistent. A per-Z van der Waals radius would act only under `LegacyLB`, because `UffGeometric` reads x1/D1 by element index. The LJ size of an Unsupported_Element is therefore an Illustrative_Marker quantity.
    - *Masses.* Pb natural is ²⁰⁶Pb (the only tabulated Pb). Po natural is ²¹⁰Po, since Po has no primordial isotope. A Z with no tabulated nuclide takes A on the β-stability line, A = Z(1.98 + 0.0155·A^{2/3}) by fixed-point iteration (Illustrative; within 4 % of the standard weight for Al, Zn, Sn and Pb).
    - *Side effects.* Under a Charge_Model preset the atom uses Ne's charge parameters. The `--atoms` symbol column shows `Ne` for it, while `z` and `nuclide` name the real element.
    - *Restore (Req 4.4).* A later supported Z restores the element row and the standard weight.
  - *Electron configuration (Req 2.5).* `subshell_occupancy(ne)` fills `SUBSHELLS` in Madelung order to 2(2l + 1). `shell_occupancy(ne)` sums by n, and the Inspector and the Excitation_Engine are to read this one function. It is exact for the neutral ground state of all 21 Element_Table elements, because the first exceptions are Cr and Cu. For transition-metal cations, which really lose ns first, it is illustrative.
  - *`--atoms` decision.* The Golden_Test compares the `A` stderr lines byte for byte (`final_atoms`), and `start_hashes.rs` hashes stdout only. So the new columns appear only while `st.subatomic` is on, which covers `--subatomic` or a flag-on scene or preset. With the layer off the line is byte-identical. With it on, `print_atoms` appends `z n ne q nuclide unsupported`. The sixth column, the 0/1 Unsupported_Element marker, is an addition to the five in the task text (Req 4.2: tests can label the atom). N is the Natural_Mode nuclide's N when N is natural. `nuclide` is `<A>[m]<symbol>` (`2H`, `24mNa`, `206Pb`).
  - *Tests.*
    - `physics::composition` unit tests: the symbol tables agree with `EL_SYMS`, natural nuclides follow the stored mass, the stability line, Madelung shells, and `ion_charge`.
    - `layout::bracket_tests`: isotope, charge and symbol brackets parse, the old reading is kept for an unknown symbol, and a bracket charge is the partial charge.
    - `tests/composition_model.rs`: every catalog scene loads Natural_Mode compositions, the same load with the layer on and off, fragment totals equal D9, and isotopes stored as masses resolve. `derive` equals a direct load (all 21 elements, ¹³C, D⁺, Na⁺, Cl⁻) and the following 40 frames are bit-identical. Natural_Mode keeps the mass, explicit N gives the nuclide mass (²H, ³H, ²⁴ᵐNa, untabulated ¹⁵C), and the charge is Z − e. Unsupported Z (13, 14, 30, 50, 79, 82, 83, 84) is inert, marked and finite for 100 frames, then restorable. An element change drops Morse seeds. SMILES labels load their composition. Stepping leaves the composition at its load value with the layer on and off. A legacy JSON scene gets the `--atoms` columns only with `--subatomic`.
    - `single.rs`: `subatomic_flag_sets_the_layer_and_keeps_the_run` now checks that each layer-on `A` line is the layer-off line plus the six columns, and `atoms_print_the_composition_while_the_layer_is_on` covers isotope_ch4.
    - `tests/support/layer_off.rs` adds the `LAYER_OFF_CHECKS` entry `composition stays the Natural_Mode load`, and `run_layer_off` now also requires the whole composition to keep its load value after every frame.
  - *Wasm.* The kernel binary changed (State grows, and the loaders fill the composition). The rebuild (`node scripts/build-wasm.js`) gives `wasm_kernel_bg.wasm` sha256 `1b04259b…`, up from `57418210…` after task 1.4. It is uncommitted and has no new export; `get_composition` is task 1.11.
  - *Bit identity.* Logs are in `.check/subatomic-1.6/`.
    - `cargo test --release --features cli`: 514 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1388 s, and the `subatomic_inactive` sample passed with the new composition check.
    - `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `parity-presets.js baseline`: 38 scenes, 0 mismatched.
    - Gate_Tests: 15/15.
    - `scripts/test.js node`: 1147/1147. `scripts/test.js browser`: 216/216.
    - No golden file or manifest cell changed. No JS file changed.
- As built (task 1.9):
  - *Files.* The API is `wasm-kernel/src/physics/composition_api.rs` (`physics::composition_api`, not glob re-exported). `composition` re-exports `apply_op`, `Op`, `CompError`, `Cause`, `CompEvent` and `Origin`, so `composition::apply_op` is the design's path. `types.rs` adds the `State` fields `pending_ops: [PendingOp; 64]`, `n_pending`, `comp_events` (128 × 10 f64), `n_comp` and `comp_stats: CompStats { overflow, queue_full, stale }`. `Composition` gains `origin`. `subatomic_frame` calls `composition_api::drain`. CLI: `bin/qas_sim/args.rs` (`--tickle`), `commands.rs` (`Command::Tickle`, the `tickle` entry, `add_tickles`), `single.rs` (prints a rejection) and `output.rs` (`CE` lines). Wasm (`lib.rs`): `wasm_tickle` and `wasm_comp_events`; `wasm_set_subatomic` now goes through `composition_api::set_layer`, and `wasm_remove_atom` drops the slot's queued ops. Worker: `src/sim/simCoreCompCmds.js` (`tickle`, merged into the `simCore.js` command table), `simClient.tickle(id, op)` and `wasmBridgeCommands.js::wasmTickle(id, op)`.
  - *Ops and error codes.* `Op` codes 0–5 are +e, −e, +p, −p, +n, −n, spelled `+e -e +p -p +n -n` in the CLI, the Commands_File and the worker. `CompError` codes, which `wasm_tickle` returns (0 = queued):
    - 1 `badSlot`: the slot is out of range or not an active atom.
    - 2 `badOp`: the op code is outside 0–5.
    - 3 `zBelowOne`, 5 `nNegative`, 6 `neNegative`: Req 3.6.
    - 4 `zAboveMax`: Z would exceed `nuclides::max_z()` (84).
    - 7 `neOverflow`: e would exceed 255, the `Composition::ne` range.
    - 8 `noNuclide`: the new (Z, N) is not in the Nuclide_Table.
    - 9 `layerOff` and 10 `queueFull`: from `tickle` only.
    - *Beyond the sketch.* The design sketch listed five codes. The other five name cases it did not cover.
    - *Electron ops (decision).* The Nuclide_Table check applies to nucleon ops only. An electron op keeps (Z, N), so ionising an atom whose nucleus is untabulated (a SMILES `[15C]`) is allowed.
    - *No partial change.* `apply_op` validates before it writes anything, so an error changes nothing. The tests check every atom column, the composition, External_Work, the event log and the queue.
  - *Queue and drain order.* `tickle(st, slot, op)` validates the op against the slot's composition after its already-queued ops, then appends `(frame_count, slot, op)`. So two `+n` on ¹H queue ²H and then ³H, and a third is `noNuclide`. The drain runs first in `subatomic_frame`, at pipeline step 8 (after `compute_bond_list`, before `decrement_cooldowns` and the Observables). It clears the frame's event count and applies the due ops in queue order (FIFO) as `Cause::User`.
    - *Timing.* Every entry point enqueues at the frame boundary the existing Commands use: the CLI after f frames, before frame f+1 is stepped, and the worker in `applyDue`. The op stamped f therefore applies in the step from f to f+1, after that step's substeps, and the next frame's first force evaluation uses the new element. Req 3.7's "at the start of the stated frame" is read this way: the op is due at the start of frame f and applies at that frame's boundary block. That is the D5 placement, and it keeps `if st.subatomic` as the only insertion into the frame.
    - *Within one frame.* The CLI applies the Commands_File entries first, in file order, then the `--tickle` options in option order.
    - *Drops.* An op that is no longer valid when drained (its atom changed in between) is dropped and counted in `comp_stats.stale`. A full queue (64) drops the op and counts `queue_full`.
    - *While paused.* A queued op waits for the next step, so the worker shows it only after the next frame.
  - *Command file and worker (decision).* The Commands_File carries `{"atFrame": f, "type": "tickle", "slot": s, "op": "+n"}`, by slot like `impulse`, and `--tickle f:s:op` adds the same entry. A parity case can therefore carry a tickle in the file it already writes. The worker command is `{type: 'tickle', id, op}` by atom id, and it returns `'ok'` or the reason. `simClient.tickle` and `wasmTickle` are the page path for task 1.13. `scripts/parity/caseCommands.js` passes an unknown type to the CLI unchanged, but for the worker it strips `slot` and `atom` without adding `id`. Task 1.14 or 1.15 therefore needs a `tickle` branch in `cliCommand`, `workerCommand` and `wasmApply`, plus a generator. This task does not touch `scripts/parity/`.
  - *Momentum and External_Work.* A mass change multiplies (vx, vy, vz) by m_old/m_new, which keeps m·v to rounding. It adds ½m_new|v_new|² − ½m_old|v_old|² to `st.ext_work` over all three components (`add_impulse` books x and y only because it changes only those). `OBS_EXT_WORK` carries the work from that frame's `update_obs`. A Natural_Mode electron op keeps the stored mass (D3), so it moves no momentum and books no work. An explicit-N electron op changes the mass by m_e.
  - *Natural_Mode and round trips.* As task 1.6's note proposed, a nucleon op on a Natural_Mode atom first makes N explicit (the nuclide's N), so the atom takes the Nuclide_Table mass.
    - *Why more is needed.* Explicit N alone would break Req 3.8 for every catalog atom, because the stored mass is a standard weight (1.008 u for H, not ¹H's 1.00783 u).
    - *The origin record.* `Composition.origin` holds the (Z, N), nuclide, Natural_Mode flag and stored mass at the slot's first nucleon op. A later nucleon op that returns the slot to that (Z, N) restores the record and clears it: Natural_Mode with the stored mass, or the isomer index, so ²⁴ᵐNa + p − p gives ²⁴ᵐNa again rather than ²⁴Na.
    - *Result.* Add-then-remove, and remove-then-add, restore the whole composition and the mass bit for bit. External_Work comes back to rounding (≤ 1e-9 kJ/mol is tested on isotope_ch4, water_cluster, nacl_dissolve_3d and an isomer). The velocity comes back to within a few ulp, not bit for bit. A fractional partial charge comes back to rounding.
    - *Clearing.* The loaders (`init_natural`, `apply_label`) clear `origin`. The Decay_Engine (task 3.2) should clear it when a decay changes (Z, N), so that a later tickle does not restore a pre-decay state.
    - *Not restored.* A Z change drops the slot's Morse seeds (task 1.6), and the round trip does not bring them back. It restores the composition, not a seeded bond.
  - *Event layout.* A `st.comp_events` row is `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]` in f64 (`CE_*`), as sketched.
    - *Fields.* `frame` is the frame counter at the drain, which is the tickle's stamp. N is resolved (a Natural_Mode atom's nuclide N). `cause` is 0 user, 1 ionization, 2 capture, 3 decay or 4 deposition.
    - *Per frame.* The drain clears the buffer. An event past 128 is counted in `comp_stats.overflow`, and its op still applies.
    - *Readers.* `wasm_comp_events()` returns the last frame's rows. The CLI prints them as `CE` lines under `--events`, after the frame's `EV` lines and with the event's own frame (`EV` lines print the counter after the step).
    - *Layer off.* No event is ever written, so the `--events` output is unchanged.
  - *Energy change (deviation from Req 3.5).*
    - *Nucleon ops.* dE = (M_after − M_before ∓ m_p or m_n)·c², from the Nuclide_Table neutral-atom masses and the explicit-N mass formula. For a Natural_Mode atom, M_before is its nuclide's tabulated mass, not the stored standard weight. An add gives −S and a remove +S: ¹H + n gives −2224.57 keV and ²H + p → ³He gives −5493.5 keV. m_p, m_n and u·c² are CODATA 2018 values, converted to kJ/mol with `qeq::KJ_PER_EV`.
    - *Electron ops.* dE needs ionization energies and electron affinities, and no committed Reference_Table has them. This task adds none, so an electron op logs dE = NaN. NaN is a fixed bit pattern, so parity can still compare bits.
    - *Recommendation.* Add an Ionization_Table through the `scripts/tables/subatomic/` pipeline before task 3.1, since the ledger's ionization column and Req 12.5 need the same values. NIST ASD serves successive ionization energies with uncertainties and references as CSV (`https://physics.nist.gov/cgi-bin/ASD/ie.pl`). Electron affinities need a separate cited source.
  - *Layer off (decision).* A tickle while the Subatomic_Layer is off is rejected with `layerOff`, and nothing is queued.
    - *Why.* Neither the requirements nor the design say what should happen. Req 1.5 and D1 gate every new process behind the flag, and applying edits with the layer off would need a second drain point outside `subatomic_frame`. Rejecting keeps layer-off runs byte-identical.
    - *Turning the layer off.* `wasm_set_subatomic(false)` drops the queue and the frame's events.
    - *For task 1.13.* The Inspector shows composition for every scene, but its buttons can act only on a layer-on scene. It should disable them, or explain `layerOff`, while the layer is off.
  - *CLI.* `--tickle <frame>:<slot>:<op>` is repeatable, and a malformed value is an argument error. A rejected tickle changes nothing and prints `[tickle] frame <f> slot <s> <op>: <reason>` to stderr. So `--tickle` without `--subatomic` on an existing scene leaves stdout and the state hash as the plain run's. Matrix cells carry no commands, as before.
  - *Tests.*
    - `wasm-kernel/tests/composition_api.rs`, 7 tests:
      - each op changes its count, and the element, charge and mass follow, with dE checked against S_n(²H) and S_p(³He);
      - add-then-remove and remove-then-add over every slot and op of four scenes;
      - every error code changes nothing, through both `apply_op` and `tickle`, plus `badOp`, `layerOff` and `queueFull`;
      - m·v is kept and ΔKE is External_Work, through the direct and the queued path;
      - queue order, frame stamps, projection, stale drops and `forget_slot`, and two runs bit-identical;
      - event overflow is counted;
      - a layer-off run with tickles equals the run without.
    - `physics::composition_api` unit tests: codes and names, `target`, and the u·c² constant.
    - `tests/alloc.rs`: `composition_ops_apply_without_allocating`.
    - `tests/support/layer_off.rs`: the `LAYER_OFF_CHECKS` entry `no Composition op queued or applied`.
    - CLI unit tests: `args.rs` (`--tickle` parses and rejects malformed values), `commands.rs` (the `tickle` entry, `add_tickles` order, `apply` with the layer on and off) and `single.rs` (`--tickle 5:3:+p` gives one `CE` line with frame 5 and reads ³He from frame 6; with the layer off, the stdout and hash are the plain run's).
    - `src/sim/simCoreCompCmds.test.js`: the worker `tickle` by id, compared with the kernel loop by slot and with `qas_sim --subatomic --tickle`, which give the same state hash and events; rejections; layer off; `wasmTickle` posting one request.
    - No proptest: Property 4 is task 1.10 (`tests/composition_ops.rs`).
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`: `wasm_kernel_bg.wasm` sha256 `d85f1f85…`, up from `1b04259b…` after task 1.6. It is uncommitted, and the new exports are `wasm_tickle` and `wasm_comp_events`.
  - *Bit identity.* Logs are in `.check/subatomic-1.9/`.
    - `cargo test --release --features cli`: 529 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1429 s, and the `subatomic_inactive` sample passed with the new layer-off check.
    - `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `parity-presets.js baseline`: 38 scenes, 0 mismatched.
    - Gate_Tests: 15/15.
    - `scripts/test.js node`: 1151/1151. `scripts/test.js browser`: 216/216.
    - No golden file or manifest cell changed.

### 3. Random streams (Req 6)

`rng.rs` gains `Stream::Excite = 6` and `Stream::Xray = 7` (the enum already has Decay, Particle). All new draws use `rng::uniform`/`normal`/`isotropic` keyed by `(st.rng_seed, stream, st.frame_count, 0, slot, k)` at the frame boundary. No new state; the legacy thermostat and plasma generators are untouched (Property 8). A reference-value test pins the new stream ids.

- As built (task 1.2):
  - *Ids.* Ids 1–5 were taken (`Decay`, `Transfer`, `Tunnel`, `Particle`, `Ignition`), so `Excite = 6` and `Xray = 7` are used as designed. The only existing caller is `ignition.rs` (`Stream::Ignition`), and no code matches on `Stream`.
  - *Tests in `rng.rs`.* `stream_ids_are_fixed` asserts the discriminants 1–7. `subatomic_streams_have_fixed_reference_values` pins `draw` at (0, s, 0, 0, 0, 0), (42, s, 1000, 0, 17, 5) and (42, s, 1000, 0, 17, 6), plus `uniform` at the second key, for both new streams. The values come from the same Python integer script that reproduces the existing `Decay` and `Tunnel` pins, and those pins are unchanged. `no_collisions_over_a_small_key_grid` now covers all seven streams.
  - *Start hashes.* A plain `capture-start.js` rewrites the manifest from scratch, which would drop `allowed_changes`, so the confirmation ran `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells differ as `allowed_changes` permits, and 8 load rejections are unchanged. No file under `wasm-kernel/tests/golden/` changed.
  - *Wasm.* The two new variants are never constructed, so a rebuild left every vendored file byte-identical (`wasm_kernel_bg.wasm` sha256 `e52d90f7…`).

### 4. Decay engine (Req 8, 9, 10)

```rust
// wasm-kernel/src/physics/decay.rs
pub fn step(st: &mut State);          // once per frame, Decay stream
pub struct DecayEvent { /* frame, sub, slot, z0, n0, z1, n1, mode, q_kev, n_particles, first */ }
pub enum Mode { Alpha, BetaMinus, BetaPlus, EC, Gamma }
```

- Per Nuclide at load: λ = ln 2 / t½; per frame p = −expm1(−λ · s · Δt_frame) with s = `st.decay_scale` and Δt_frame = N_SUB·DT.
- Per slot with `nuclide != NO_NUCLIDE`, in slot order: `u = uniform(seed, Decay, frame, 0, slot, 0)`; if `u < p`, pick the mode by cumulative branch (k = 1), the level (k = 2), then apply.
- **Apply.** New (Z, N) from the mode; emit the mode's particles into `st.particles`; write a `DecayEvent` into `st.decay_log[MAX_DECAY_LOG = 256]` (overflow counted). α: two-body recoil, isotropic from k = 3,4; the He nucleus becomes a He atom once it captures two electrons (capture interaction). β⁻/β⁺: electron/positron energy from the Nuclide_Table CDF (k = 5), isotropic direction (k = 6,7); the neutrino balance closes energy and momentum (Req 10). EC: n_e − 1, neutrino only. γ: photon of the level energy, recoil on the atom.
- Conservation (baryon, charge, momentum, energy) holds by construction (Properties 11). `--decay-scale <s>` and `--events` on the CLI; `wasm_set_decay_scale`, `wasm_decay_log` exports.
- Revision at checkpoint 2 (Req 8.2, 8.10, 8.11, 27, 31.2):
  - *Modes.* `Mode` gains `Neutron`, `TwoNeutron`, `Proton`, `TwoProton` (direct emission) and `IsomericTransition` keeps its γ. β-delayed nucleon emission (β⁻n, β⁻2n, β⁺p, β⁺2p) is applied as the β step followed by the nucleon emission at the same boundary. Spontaneous fission, cluster emission and double β decay are not modelled. The Decay_Engine keeps λ from the full half-life, chooses among the modelled branches renormalised to 1, and the Inspector lists the unmodelled modes with an Illustrative_Marker (Req 8.10, OD9).
  - *Unknown intensities.* A branch NUBASE2020 lists as `?` gets weight 0 when the entry has a measured branch. When every branch of an entry is `?`, the branches share equal weights, marked Illustrative.
  - *Full_Tier-only Nuclides.* A decay with no Detailed_Tier row goes ground state to ground state (Req 8.11). The β endpoint is the mode's Q-value, and its spectrum is the allowed shape with the non-relativistic Fermi function, computed at load into a per-nuclide CDF cache sized to the Nuclides present in the scene. An α carries the two-body share of Q_α. The emitted energies are Illustrative_Marker quantities.
  - *Unbound_Breakup* (task 3.19): see Component 14.
  - *Free neutrons* (task 3.21): a neutron Radiation_Particle has λ from the NUBASE2020 neutron half-life (609.8 ± 0.6 s) times the Decay_Clock factor. On decay it becomes a proton particle and an electron particle, and the antineutrino is booked as escaped energy (Q_β⁻ = 782.347 keV). As built: the task 3.21 note in Component 18.
  - *Origin record.* As task 1.9 noted, a decay that changes (Z, N) clears `Composition.origin`.
- As built (task 3.2):
  - *Files.* Kernel: the new `physics/decay.rs` (the engine, the Decay_Clock, the Decay_Log, `lambda`, `frame_probability`, `set_scale`, `prepare`, `beta_cdf`, the `release` hook), `physics/decay_modes.rs` (`Mode`, `Step`, `Channel`, `channels`: the Detailed and Full_Tier channel rules, the `DF_*` flags), `physics/beta_spectrum.rs` (the allowed shape, the phase-space factor, the K-capture factor, `BetaCache`) and `physics/charge_shift.rs` (the checkpoint 37 fix below). `types.rs` adds `decay_scale`, `decay_log`, `n_decay`, `decay_stats` and `beta_cache`; `composition.rs` adds `Composition::shift` and `n_shifted`; `subatomic.rs` calls `decay::step` after the drain; `ledger.rs` fills `decay_overflow`; `composition_api.rs` adds `log_comp_event` and the switch-on `prepare`; `forces.rs` calls `charge_shift`; `scenes.rs` calls `prepare` at a layer-on load; `lib.rs` adds `wasm_set_decay_scale`, `wasm_get_decay_scale` and `wasm_decay_log`. CLI: `args.rs` (`--decay-scale`), `single.rs` (`RunParams.decay_scale`, the `[decay]` line), `commands.rs` (`decayScale`), `output.rs` (`decay_line`, the `DE` lines), `matrix/run.rs`. Worker: the new `src/sim/simCoreDecayCmds.js` (`decayScale`, `decayLog`, `DECAY_COLUMNS`, `DECAY_MODES`, `DECAY_FLAGS`), merged in `simCore.js`, whose `READS` now also holds `ledger` and `decayLog`. Parity: the new `scripts/parity/decay.js` and `rows.js` (the bitwise row helpers, moved out of `composition.js`, which re-exports them), and the legs listed under *Parity*. Doc: `docs/physics-subatomic-composition.md`, the "Charge" bullet (the charge shift across bonded pairs) and the ¹²⁸I "product" bullet (it now decays).
  - *Decision and timing.* `decay::step` runs at pipeline step 8, after `composition_api::drain` and before `ledger::end_frame`, once per frame. It walks `st.slots` in slot order and, for every slot whose `Composition::nuclide` has λ > 0, draws u = uniform(seed, `Decay`, frame, 0, slot, 0) and decays it when u < p = −expm1(−λ·s·Δt_frame), with Δt_frame = `FRAME_S` = N_SUB·DT = 1.5 fs. The draw is taken whether or not the slot decays. A factor of 0 returns before any draw. One decision per slot per frame: a daughter that is itself radioactive is decided at the next boundary (the β-delayed emission is part of its parent's channel, below).
  - *λ (Req 8.1, 9.2).* `decay::lambda(k)` is ln 2 / t½ from the Detailed_Tier entry when the row has one (³H 12.32 y, ²²Na 2.6019 y, ⁸Be 8.19·10⁻¹⁷ s, …), else from the Full_Tier `f32` half-life (¹²⁸I 1499.4 s). A NUBASE2020 estimate (`#`) or limit is taken at its value. A stable row, or one with no half-life (15 bound Full_Tier ground states such as ⁴¹Mg), has λ = 0 and never decays.
  - *Channels (Req 8.2, 8.3, 8.10).* `decay_modes::channels(cache, k)` returns at most 16 channels (the largest Full_Tier entry needs 12; tested over all 4378 rows), each one step or two with a weight; draw k = 1 picks one by weight / Σ weight, and for a Detailed_Tier mode draw k = 2 picks the fed level by the level branches. Modes: α, β⁻, β⁺, EC, γ (IT), n, 2n, 3n, 4n, p, 2p, 3p, d, t, ³He and p + α (`Mode`, codes 0–15).
    - *Detailed_Tier Nuclide.* One channel per `DECAY_MODES` entry, weight its branch, Q its `q_kev`, daughter its Detailed daughter (so ²⁴ᵐNa IT lands on ²⁴Na), and the fed level's energy in the Decay_Event. Every value comes from the Detailed_Tier (D13).
    - *Full_Tier-only Nuclide (Req 8.11).* Ground state to ground state, Q from the AME2020 masses (`full::q_kev`), flagged `DF_ILLUSTRATIVE`. A β item includes its β-delayed items, so the β-only channel is the β item minus them, and each delayed item is a two-step channel: β, then the emission, at the same boundary, with the item's total Q split in equal halves (the intermediate is excited to E* = S_x + Q/2, Illustrative). The second step's event carries `DF_DELAYED`. ⁹Li gives β⁻ 49.5 % and β⁻n 50.5 %; ⁸B, whose β⁺ is all followed by α, gives two-step channels only.
    - *β⁺ and EC.* NUBASE2020's `B+` counts β⁺ and capture together. A `B+` flagged `TOTAL` is its `e+` and `EC` items (a share it leaves implicit is added). Any other `B+`, and the β step of a β⁺-delayed item, is split by the allowed-approximation ratio f_K/f_β⁺ (`beta_spectrum::ec_share`; f_K = (π/2)·q²·4(αZ)³ for the K shell, f_β⁺ the β⁺ phase space; all capture below Q_EC = 2m_ec²), flagged `DF_SPLIT`. For ²²Na's 1274.53 keV branch the ratio gives EC/β⁺ 0.1122 against ENSDF's 0.104; for ¹²⁸I's `B+` 6.9 % it gives capture 0.99967 of the branch. β⁺ takes Q_EC − 2m_ec².
    - *`?` intensities (the Component 4 revision).* An item NUBASE2020 lists as `?` has weight 0 when the entry has a measured item. When every item is `?`, each is one channel of weight 1 with no carving (`DF_EQUAL_WEIGHTS`; ³¹F: β⁻, β⁻n, β⁻2n a third each). 438 bound radioactive Full_Tier entries are all `?`.
    - *Unmodelled modes (OD9).* Spontaneous fission (`SF`, `B-SF`, `B+SF`), double β (`2B-`, `2B+`) and cluster emission are dropped, and so is an item with no Q or Q ≤ 0; the event carries `DF_RENORMALISED`, and λ stays the full half-life's. ²⁵²Cf decays α only (its 3.1 % fission dropped). The 25 Full_Tier entries left with no modelled mode never decay: 9 that decay only by 2β⁻ (⁷⁶Ge, ⁸²Se, ⁹⁶Zr, ¹⁰⁰Mo, ¹¹⁶Cd, ¹²⁸Te, ¹³⁰Te, ¹³⁶Xe, ¹⁵⁰Nd) and 16 that decay only by fission (²⁵⁹Fm, ²⁶⁰Fm, ²⁴⁸No, …). The other emissions NUBASE2020 lists (3n, 4n, 3p, d, t, ³He, β-delayed α, d, t, pα) are modelled like n and p: OD9 names only fission, cluster emission and double β as unmodelled. *Deviation:* OD9's list of modelled modes names direct n/2n/p/2p and β-delayed n/p; the engine models every non-fission, non-2β, non-cluster kind, so ⁸B and ⁸Li (β-delayed α) decay instead of being renormalised to nothing.
    - *No EC without an electron.* A channel whose step captures an electron is void on an atom with no electrons (`DecayStats::void_ec`), which leaves the other modes their partial rates: a bare ⁷Be never decays, a neutral one gives ⁷Li.
  - *Apply.* Each step takes the atom to (Z + ΔZ, N + ΔN, e + Δe) with an explicit N and the daughter's Full_Tier row, then runs `derive` (element, force-field columns, mass, charge) and rescales the velocity by m_old/m_new. An emitted nucleus leaves bare and the atom keeps its electrons except the one EC captures, so ³H β⁻ gives ³He⁺, ²²Na β⁺ gives ²²Ne⁻, ²¹⁰Po α gives ²⁰⁶Pb²⁻ and ¹²⁸I β⁻ gives ¹²⁸Xe⁺ (Req 10.1, 10.2 by `Mode::delta`, tested). A (Z, N) change clears `Composition::origin`; an IT keeps it. *Not done here:* shedding the extra electron of an unbound anion daughter (²²Ne⁻) and the recoil, which come with the particles (tasks 3.6, 3.9).
  - *Energy ledger (decision).* Each step books (M_after − M_before)·c² of the composition masses (Nuclide_Table mass plus (e − Z)·m_e, as an op books it) into `rest_mass` and moves everything it releases, (M_before − M_after)·c² less the atom's ΔKE from the mass change, into `escaped` (`release`). The task brief's "escaping energy pending until 3.6" is read as: with no particle yet, all of the products' energy and rest mass leave the box, so the ledger sum stays closed; task 3.6 replaces the body of `release` with the particle spawn, the recoil and the `particle_ke` / `escaped` split. Measured on 400 lone ³H atoms at p = 0.02, where no pair force acts: the ledger sum less the PE moved by at most 9.7·10⁻⁷ kJ/mol per frame of 3–11 decays (rest-mass and escaped columns near ±4.7·10⁹ kJ/mol), and `tests/decay_engine.rs` asserts 10⁻³ kJ/mol over 61 frames. A charged daughter also changes the DSF self energy at the next force call, which the ledger shows as the task 3.1 "force-field change" gap (−196.36 kJ/mol per new unit of Σq² under `baseline`).
  - *Logs.* A Decay_Event is 15 f64, `[frame, sub, slot, z0, n0, z1, n1, parent, daughter, mode, q_kev, level_kev, flags, n_particles, first_particle]` (`DE_*`; parent and daughter Full_Tier rows; sub 0; n_particles 0 and first_particle −1 until task 3.6). `st.decay_log` holds `MAX_DECAY_LOG` = 256 per frame; past it the decay still applies and `DecayStats::overflow` counts it, and the ledger row's `decay_overflow` shows the count since the load (Req 8.8). Each step also writes a Composition_Event, cause `decay`, dE = −Q·`KJ_PER_KEV`.
  - *Decay_Clock (D11, OD3, Req 9.1–9.3).* `st.decay_scale` multiplies λ in `frame_probability` and is read nowhere else. It is 1 after every load and `wasm_init`; `set_scale` accepts any finite s ≥ 0 (0 stops every decay; *deviation from Req 9.1's s ≥ 1*, at the brief's request, and s < 1 is allowed too). Setters: the CLI `--decay-scale <s>` (applied after the load, like `--subatomic`), the Commands_File `{"atFrame": f, "type": "decayScale", "scale": s}`, `wasm_set_decay_scale` (false for a bad s) and the worker `decayScale` (`{ ok, scale }`). A scene default is left to task 3.11, which adds the decay scenes.
  - *CLI (Req 8.9, 9.4).* Under `--events` each Decay_Event prints after the frame's CE lines as `DE\tframe\tsub\tslot\tz0\tn0\tz1\tn1\tparent\tdaughter\tmode\tq_kev\tlevel_kev\tflags\tn_particles\tfirst_particle`, the mode by name and the energies in `{:e}`. With `--decay-scale` the run ends with `[decay] decay_scale=<s> decays=<n> log_overflow=<n> void_ec=<n>`, the factor next to the count. Without the flag nothing new is printed, and with the layer off no DE line exists, so every manifest cell keeps its stdout.
  - *β CDF cache (the Component 4 revision).* `BetaCache` (in `State`, 256 rows of 65 CDF points plus a scratch row, and a row index per Full_Tier mode) holds the CDF and the phase-space factor of each Full_Tier β step met. `decay::prepare` fills it at a layer-on scene load and at a switch-on for the radioactive Full_Tier-only Nuclides present; a Nuclide that appears later (an op, a daughter) gets its row at its first decay; a full cache computes into the scratch row and counts a miss. The rows are a pure function of the mode, so the cache changes no result. In this task the factors weight the β⁺/EC split; task 3.6 samples the CDFs (`decay::beta_cdf`, which returns the Detailed_Tier level's `BETA_CDF` row instead). The CDF is the shape of `betaSpectrum.js` and matches the Detailed_Tier rows of ³H and ¹⁴C to 2·10⁻⁹. *Deviation:* "sized to the Nuclides present in the scene" became a fixed preallocation filled at load and on first use, because ops and decays make new Nuclides mid-run and the step loop may not allocate.
  - *Checkpoint 37 finding: electron ops on atom_builder's ion pair.*
    - *Root cause.* `baseline` has no Charge_Model: the charges are the fixed `atoms[b+10]`, the DSF Electrostatics_Solver evaluates them, and the strict 1-2/1-3 exclusion leaves bonded pairs to their Morse term. `derive` already moved an op's charge into `atoms[b+10]` and `formal`. But atom_builder's Na⁺ and Cl⁻ are bonded (a seeded Na–Cl bond, BO_σ ≈ 1), so their pair is an excluded 1-2 pair, and its other five atoms are neutral, so no Coulomb pair could feel the change. The brief's suspicion (a charge solver re-deriving the charges from an un-updated fragment total) does not apply to `baseline`; under `qeq-dsf`, `sqe-dsf` and `eeqbc-dsf` the solver reads `formal`, which `derive` shifts, so there the ops already changed the run (`probe-before.out`: every op gives a new hash under the three Charge_Model presets).
    - *Why the PE moved.* The DSF self term −K(erfc(αR_c)/(2R_c) + α/√π)·Σqᵢ² is an energy with no force: 196.36 kJ/mol per unit of Σq² at α = 0.0025 pm⁻¹, R_c = 800 pm. Na⁺ → Na²⁺ raises Σq² from 2 to 5, so the PE readout fell by 589.1 kJ/mol while every force stayed the same. (The task 3.1 note attributed its +165.4 and +196.4 kJ/mol jumps to "the Na–Cl Coulomb term gone". They are mostly this self term, ±196.36 kJ/mol per unit of Σq², plus the Coulomb terms with the other ions its op script had made.)
    - *Fix.* `Composition::shift` holds the net charge a slot gained through composition changes since its element was set (`derive` adds each change of Z − e and resets it on an element change; loaders set 0). Under a fixed-charge preset, `charge_shift::excluded_pairs` adds, for every excluded pair with a shift on either atom, the Coulomb energy and force of Δ = qᵢqⱼ − (qᵢ − δᵢ)(qⱼ − δⱼ) with the preset's kernel: the softened Legacy term, the DSF or bare kernel, or the full K·Δ/r under Ewald (the erfc real-space part plus the erf part the exclusion correction removed; unit-tested). So Na⁺ − e adds one unit charge pair of attraction to the Na–Cl bond and Na⁺ + e removes the ionic attraction the bond carried, while the bond keeps the electrostatics of the charges it was built with. A Charge_Model preset needs nothing (every pair counts, D8, and `formal` carries the op), and `leps-smooth`, whose smooth exclusion weight lives in its own pass, is left as it was (a limitation). The same path makes a decay's charge act on bonded partners when the element is kept (only an IT keeps it); a β⁻ daughter is a new element, whose bonds are taken as built for its charge, and its +1 acts on every non-excluded pair through `atoms[b+10]`.
    - *Decision on the element reset.* Na⁺ + p gives Mg²⁺ with the Mg–Cl table bond and no correction, rather than a Na-era reference charge; a consequence is that −e, +p, −p, +e on Na⁺ leaves a shift of −1 though the composition is back, because the reference was reset at the first element change.
    - *Evidence* (`.check/subatomic-3.2/probe-before.out`, `probe-after.out`; atom_builder, 200 frames, the op after frame 1). Before: `baseline` no op, Na − e, Na + e and Cl − e all `2baf46c669abb836`; H − e `19eecdb41f512bff`. After: no op `2baf46c669abb836` (unchanged), Na − e `6267ffda50999372`, Na + e and Cl − e `2072d349622c652c` (the same charge product on the one charged pair, so the same run), H − e `8dbf5ca49589fdf0` (the H⁺ that bonds to Cl⁻ now keeps its Coulomb term); `legacy-40a8639` and `coul-ewald` change the same way, and `qeq-dsf` is unchanged by the fix. At the load geometry Na²⁺ pulls Cl⁻ harder by exactly the DSF force of one unit pair at 236.08 pm (`tests/charge_shift.rs`), and over 200 frames the mean Na–Cl distance is shorter with Na²⁺ than with Na⁺.
  - *Spot statistics* (`tests/decay_engine.rs`, `decay-engine.out`).
    - ³H: 400 lone ³H atoms at s = 7.4786·10²¹ (p = 0.019801 per frame). Each slot decayed exactly at the first frame whose keyed draw fell below p, 110 survived 61 frames against 118.1 ± 9.1 expected (−0.9σ), and every daughter is ³He⁺ (e = 1, net +1, He's row, mass M(³He) − m_e) with a β⁻ Decay_Event of Q 18.59202 keV and a CE line of cause `decay`.
    - ²²Na: 250 atoms at p = 1, reset each frame, for 80 frames: 18,128 β⁺ and 1,872 EC of 20,000, β⁺ 0.9064 against the Detailed_Tier's 0.9057 ± 0.0021 (+0.3σ), EC 0.0936; more than 99.5 % feed the 1274.53 keV level (asserted; the level branches give 99.95 %); β⁺ leaves ²²Ne⁻ and EC neutral ²²Ne.
    - ¹²⁸I (Full_Tier only): 190 β⁻ of 200 (0.950 against 0.931 ± 0.018, +1.1σ), the rest EC; ⁹Li: 259 β⁻n of 500 (0.518 against 0.505 ± 0.022).
    - A stable Nuclide at s = 10³⁰⁰ and any atom at s = 0 never decay; atom_builder's 120 frames are bit-identical at s = 0, 1 and 10¹⁰ (no decay at its real half-life: p = 2.7·10⁻¹⁴ at 10¹⁰); 300 ³H at p = 1 log 256 events, count 44 in `overflow` and the row's `decay_overflow`, and all decay.
  - *Parity.* The Decay_Log is compared bit for bit on every leg:
    - *Rust.* `tests/subatomic_parity.rs` (Property 7): half the cases set a factor from {0, 1, 10²², 10³⁰} with their layer switch (`Cmd::DecayScale`, a Commands_File `decayScale`); both in-process runs give the same Decay_Log bits and counters, and the CLI's `DE` lines equal the replay's. Over its 64 deterministic draws the generator makes 15 Decay_Events.
    - *JS.* `scripts/parity/composition.js::wasmCompRun` sets `decay.js::DECAY_SCALE` = 10²² on a layer-on scene and collects `wasm_decay_log`; `cliCompArgs` adds `--decay-scale 1e22`, and `compareComp.js::compMismatch` checks the DE lines (`decayMismatch`). So `parity-presets.js` (Wasm_Build vs CLI) and `experiments.js` (Sim_Worker `decayScale` and `decayLog` reads vs CLI) compare the Decay_Log; atom_builder's ³H decays at the boundary of frame 59 (seed 0) in every run, and the op script's ³H + p is then refused as ⁴Li (`unbound`). Property 6 (`experiments.test.js`, `caseLegs.js`, `caseLegWasm.js`, `caseLegWorker.js`) draws a `decayScale` with the switch on in about 5 of 6 cases (`compArb.js::DECAY_SCALES`), and `legsCompMismatch` gains the `decays` part.
  - *Tests.* Kernel unit tests: `decay` (layout, modes, charge and nucleon balance of every mode, λ over every row, p), `decay_modes` (Detailed and Full channels, ¹²⁸I, ⁹Li, ²⁵²Cf, ⁷⁶Ge, ³¹F, ⁸B, every row bounded), `beta_spectrum` (the Detailed rows, the split, the cache) and `charge_shift` (the Ewald identity). Integration: the new `tests/decay_engine.rs` (7 tests) and `tests/charge_shift.rs` (3), `tests/alloc.rs::decay_engine_steps_without_allocating` (decays of seven kinds at p = 1 with the lazy cache fill and the charge-shift pass), `tests/support/layer_off.rs` (`no decay and no composition charge shift`), `tests/subatomic_parity.rs`. CLI: `args.rs`, `commands.rs`, `single.rs` (`decay_scale_prints_the_decay_events_and_the_factor`). JS: `src/sim/simCoreDecayCmds.test.js` (the worker read against the CLI DE line bit for bit, reads not logged) and `compareComp.test.js` (the DE reader, the first difference, the generator).
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`; uncommitted. `wasm_kernel_bg.wasm` is 643,680 B and 263,730 B with `gzip -9` (sha256 `64914157…`), against task 3.1's 621,937 B and 255,784 B: +21,743 B and +7,946 B gzip. 12.6 % of the 2 MiB Size_Ceiling; no flag. New exports `wasm_set_decay_scale`, `wasm_get_decay_scale`, `wasm_decay_log`.
  - *Harness fix (`scripts/parity/caseLegs.js`).* The first `scripts/test.js node` run failed Property 6 on a case the new generator drew (argon_cluster, 290 frames, the layer on at frame 0, one op; seed −674524627): the Wasm_Build child's `RESULT` line, 290 hex ledger rows and about 105 KB, was cut at 65,529 bytes, because the child called `process.exit` right after the write and a pipe write is asynchronous on macOS. The child now exits in the write's callback. The cut never depended on the Decay_Log (a few rows); the same case passes since (`p6-seed-674524627.out`).
  - *Verification* (logs in `.check/subatomic-3.2/`).

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` (`cargo-test.out`) | 593 passed, 0 failed, 19 ignored (570 at task 3.1 plus 23 new); `start_hashes.rs` 1589.6 s, `subatomic_inactive` with the new layer-off check 178.9 s |
    | `--test decay_engine --test charge_shift -- --nocapture`; `--lib decay beta_spectrum charge_shift` (`decay-engine.out`, `decay-lib.out`) | 7 + 3 and 9 passed, with the spot statistics above; the largest Full_Tier row has 12 channels |
    | `capture-start.js --check` | 5078 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged (1646.1 s); no golden file or manifest cell changed |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched; atom_builder 7 atoms, 7 events, 300 ledger rows, 1 decay, 2 rejected (185.3 s) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched, each with 1 decay and 2 rejections |
    | `scripts/parity/experiments.js` | 15 experiments, 0 mismatched; atom_builder 600 ledger rows and 1 decay, Sim_Worker vs CLI (176.5 s) |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1236/1236 after the harness fix (1233 at task 3.1, plus 2 in `simCoreDecayCmds.test.js` and 1 in `compareComp.test.js`); Property 6: 32 runs (20 atom_builder), 86 Composition_Events, 2354 ledger rows, 14 Decay_Events, 44 rejected ops |
    | `scripts/test.js browser` | 234/234 (56 files) |
    | `spec.js imports`; prettier and eslint on the changed JS | clean; eslint's 4 warnings (`caseCommands.js`, `caseLegWorker.js` unused names) predate this task |

  - *File sizes.* No JS file is over its limit. Code: `simCore.js` 147, `simCoreDecayCmds.js` 86 (new), `parity/composition.js` 142 (150 before; the row helpers moved to the new `rows.js`, 31), `decay.js` 51 (new), `compareComp.js` 135, `compArb.js` 96, `caseCommands.js` 131, `caseLegs.js` 109, `caseLegWasm.js` 69, `caseLegWorker.js` 127, `experiments.js` 130, `experimentsWorker.js` 120, `parity-presets.js` 115. Tests: `simCoreDecayCmds.test.js` 81 (new), `compareComp.test.js` 108, `experiments.test.js` 154. Docs: `docs/physics-subatomic-composition.md` 442 (two bullets grew). This design document, already past the docs limit, grows by this note. The Rust files are outside the gate (`decay.rs` 337, `decay_modes.rs` 352, `beta_spectrum.rs` 221, `charge_shift.rs` 97, `tests/decay_engine.rs` 339, `tests/charge_shift.rs` 122).
  - *Left for later tasks.* The particles, the recoil, the β energy draw and the `particle_ke` / `escaped` split (task 3.6, at `release`); shedding the extra electron of an unbound anion daughter (tasks 3.6, 3.9); the Inspector's listing of unmodelled modes with the Illustrative_Marker (Req 8.10) and the Decay_Clock factor next to the half-life (Req 9.4, the UI half) and its countdown; a per-scene Decay_Clock default (task 3.11); Unbound_Breakup in the same frame (task 3.19).
- As built (task 3.6):
  - *Files.* Kernel: the new `physics/decay_products.rs` (`emit`, `StepIn`, `Emission`, `Body`, `bodies`, the solvers `massive` and `massless`, `ke_of`, `p_of`, `inverse_cdf`, `cdf_of`, `recoil_cap` with `RECOIL_SPEED_CAP` and `RECOIL_KE_CAP`, `MAX_GAMMAS`, the draw keys `K_*`). `decay.rs`: `apply_step` hands each step to `emit` (the old `keep_momentum` and `release` are gone), `step_cdf`, the 3 new Decay_Event columns and the `DecayStats` counters `recoil_capped` and `unspawned`. `decay_modes.rs`: the flags `DF_VACANCY` 32, `DF_RECOIL_MEDIUM` 64, `DF_UNSPAWNED` 128. `ledger.rs`: `rest_out` and `rest_leaves` (below). `particles.rs`: an escape books its rest energy through `rest_leaves`. `lib.rs`: the `wasm_decay_log` doc. CLI: `output.rs::decay_line` prints the 3 new columns. JS: `simCoreDecayCmds.js` (`DECAY_STRIDE` 18, `DECAY_COLUMNS`, `DECAY_FLAGS`), `scripts/parity/decay.js` (doc), `scripts/parity/composition.js` (the op script, under *Parity*). Tests: the new `tests/decay_products.rs` (5 tests) and `tests/diag_recoil.rs` (2 ignored diagnostics); `tests/decay_engine.rs`, `tests/subatomic_parity.rs`, `single.rs`, `simCoreDecayCmds.test.js`, `compareComp.test.js` and `compArb.test.js` follow the new layout and products.
  - *Products by mode (Req 8.4–8.7, OD5).* α: a `Kind::Alpha` ⁴He nucleus. β⁻ / β⁺: an electron / positron, and the (anti)neutrino booked as escaped energy, not rendered (OD5). EC: the neutrino only; the atom loses the captured electron (as in task 3.2) and the event carries `DF_VACANCY`, the record of the inner-shell vacancy whose X-ray or Auger emission is the Phase D Xray_Engine's. γ (IT): photons. n … 4n, p … 3p, p + α: neutrons, protons, a proton and an α. d, t, ³He: there is no particle kind for them, so their kinetic and rest energy are booked as escaped with their recoil on the atom (`DF_UNSPAWNED`), and their charge and nucleons leave with them; a particle the full buffer drops is booked the same way. The step's particles have consecutive ids from `first_particle`.
  - *Energy split (decision).* A step releases T = (M_before − M_after − Σ m_products)·c² of the composition masses, summed in u before the conversion (for ²¹⁰Po the α's 4 u cancel there, so the 3.6·10¹⁴ kJ/mol of its rest energy never reaches a column), plus the excitation a first step left. A Detailed_Tier level fed by the step takes E_level for its γ cascade (an IT takes all of T), and the primary emission takes T − E_level, so a β endpoint is the table's Q − E_level. In the cascade every photon but the last takes its tabulated energy plus its rest-frame recoil E²/2Mc², the last takes the rest of the level, and a level with no γ listed sheds one photon; at most `MAX_GAMMAS` = 8 photons. A β-delayed channel's first step keeps its Q-value (the task 3.2 half) and carries the excitation E* = S_x + Q/2 to the emission, which takes it all.
  - *Kinematics (decision).* Exact conservation in the simulation's own mechanics: the particles are relativistic (E² = (pc)² + (mc²)², `Kind::rest_kj`) and the atoms Newtonian (KE = |P|²/2M with the MD mass, the value `total_ke` and the ledger read). Momenta are in u·pm/fs and energies in kJ/mol (1 u·pm²/fs² = 1 kJ/mol). The solve is in the lab frame from the parent atom's momentum P and kinetic energy, so its thermal motion is exact.
    - *Massive products* (two-body α, nucleon and cluster emission; k ≥ 2 nucleons): keyed isotropic directions dᵢ with one common momentum s, from Σ T(s) + |P − s·Σdᵢ|²/2M_d = T + KE_parent by Newton's method from the right of the root. The left side is convex and below the right at s = 0, so the iterates fall monotonically to the one root (64 iterations at most, 3–6 in practice). One product is the two-body decay, back to back in the parent's frame. Several nucleons share the momentum equally in independent directions, an Illustrative_Marker split.
    - *β⁻, β⁺* (three bodies, Req 10.5): the lepton's kinetic endpoint along its keyed direction is the two-body solution with the lepton alone (Q less a recoil of at most 3.4 eV for ³H); its energy is x·endpoint with x from the β CDF (the Detailed_Tier level's `BETA_CDF` row or the task 3.2 cache row, inverted by linear interpolation; a full cache's scratch row is recomputed on the stack); the neutrino along its own keyed direction takes the remainder from the quadratic p·c + |P − p_e − p·d_ν|²/2M_d = T + KE − T_e, which has a root for every x ≤ 1.
    - *EC, γ*: the same massless quadratic with no lepton.
    - The daughter's momentum is P − Σ pᵢ, the neutrino's included though it is not shown, so momentum closes by construction and energy to the rounding of the solve.
    - *Deviation from "exact relativistic two-body kinematics".* A relativistic daughter would take T_r²/2M_dc² less (T_r its recoil). The atom is Newtonian in the MD, so the split keeps the MD's energy exact instead. The difference is 2.8·10⁻⁵ keV (5·10⁻⁹ of Q) for ²¹⁰Po and 2.8·10⁻⁴ keV (3·10⁻⁶ of Q) for ⁸Be → 2α, below the Q uncertainties of 0.071 and 0.035 keV (`decay_products` unit test against the relativistic formula).
  - *Draw keys.* Every product draw is `rng::uniform` / `isotropic` on (seed, `Decay`, frame, 0, slot, k): k = 3, 4 the first emitted nucleus (α, n, p, d, t, ³He; p + α's proton), 5 the β energy, 6, 7 the β electron or positron direction, 8, 9 the (anti)neutrino direction, 10 … 15 the second to fourth nucleons (p + α's α at 10, 11), 16 + 2j and 17 + 2j the j-th γ photon (an IT's at j = 0). The keys of task 3.2 stay (0 the decision, 1 the channel, 2 the level), and k ≥ 32 stays reserved for Unbound_Breakup. A channel has each role at most once (its β is in the first step, its emission in the second), so no two draws share a key. These match the design text's α 3, 4 and β 5, 6, 7.
  - *Recoil and the MD (decision; deviation from R10's "kept in full").* A ²¹⁰Po α gives ²⁰⁶Pb about 103 keV, 310 pm/fs, over the integrator's 299.792 pm/fs `C_LIGHT` clamp, which would cut it unbooked. The diagnostic `tests/diag_recoil.rs::recoil_scan` (`.check/subatomic-3.6/diag-recoil-final.out`) kicks one atom of atom_builder, water_liquid or water_cluster in 8 directions and measures the ledger drift over 120 frames. With the integrator's `F_MAX` = 150 kJ/mol/pm, a heavy atom stays at the no-kick drift up to about 2000 kJ/mol (24 u at 12 pm/fs, 128 and 206 u at 8 pm/fs) and drifts by up to 1.4·10² kJ/mol in water_liquid beyond it (24 u at 15 pm/fs, 128 and 206 u at 10 pm/fs, against 3.1 with no kick). A light one stays there up to 20 pm/fs in water_liquid and water_cluster (H, and a 4 u mass) and drifts beyond (1.9·10² kJ/mol for the 4 u mass at 30 pm/fs in water_liquid). In atom_builder some directions of a kicked H meet the H₂ molecule at 8–12 pm/fs and drift by up to 36 kJ/mol, the encounter behaviour of the ³He⁺ finding below. A head-on pair reaches `F_MAX` near 2000–2700 kJ/mol (Morse with D_e 400 kJ/mol and LJ O–O estimates), which matches the energy threshold. The step's recoil velocity Δv (relative to the P/M_d the daughter would keep with no product) is therefore capped at `recoil_cap(M_d)` = min(15 pm/fs, √(2·2000 kJ/mol / M_d)). Above the cap the atom keeps the capped recoil along the same direction, and the rest of its kinetic energy goes to the ledger's `medium` column, the recoil nucleus slowing in the implicit medium as task 3.27's charged particles do (`DF_RECOIL_MEDIUM`, `medium_kev`, `DecayStats::recoil_capped`). The momentum removed goes to the medium with it. Every ³H recoil (at most 3.4 eV, 14.84 pm/fs) and an IT's few eV stay in full. An α recoil keeps 20.7 eV, far above any bond energy, so the atom is still flung out of its molecule. The capped fraction in `tests/decay_products.rs` is 380 of 384 ²⁴Na, 340 ²²Na, 219 ⁴⁰K, 78 ¹²⁸I, every α, ⁷Be EC (a 57 eV ⁷Li recoil, 39.6 pm/fs) and nucleon emitter, and no ³H, ¹⁴C or ²⁴ᵐNa. The finding for task 3.23: a capture γ recoil (Szilard–Chalmers, 10² eV) is capped the same way if it reuses `emit`'s cascade.
  - *Ledger (Component 6).* `rest_mass` takes the step's T-defining sum (M_after − M_before + Σ m_products)·c² = −T + carry, since a live particle's rest mass counts there. `particle_ke` takes the spawned products' kinetic energy, `escaped` the neutrino and the unspawned products' kinetic energy, `medium` the capped recoil, and the atom's kinetic energy change is read by `total_ke`. A product's later escape is booked by the transport.
    - *Rest energy that leaves (decision; a change to the task 3.5 booking).* An escaping particle's rest energy moved from `rest_mass` to `escaped` by `transfer`. An α carries 3.6·10¹⁴ kJ/mol, so with decay products each α escape grew both columns by that much and rounded the sum at 0.06 kJ/mol, more with every α. The move now goes to `Ledger::rest_out` (`rest_leaves`), which the row and `col` show in `rest_mass` and `escaped` and which the sum never adds, so it cancels exactly; an unspawned product's rest energy goes the same way. The displayed columns are unchanged to rounding. The user `inject` path still supplies its rest energy through `supply` (task 3.5), which pairs exactly but grows the column with each injected particle; task 3.13 or 3.32, whose sources inject many particles, should route it through a display-only part as well.
    - *Measured.* The ledger sum is unchanged by each round of 48 decays to ≤ 10⁻¹² of the round's release plus 10⁻⁶ kJ/mol, for every case below. A single ²⁴ᵐNa IT showed 1.3·10⁻³ kJ/mol before a fix: the first photon of a cascade with no primary emission must take the momentum-kept mass change, so `Recoil::ke` now carries the atom's kinetic energy in the ledger's account until the first emission solves for the daughter.
  - *Decay_Event (decision).* The row gains `nu_kev` (the neutrino energy, booked escaped), `recoil_kev` (½M_d|Δv|² after the cap) and `medium_kev` (the cap's deposit), so it is 18 f64 (`DE_NU_KEV` 15, `DE_RECOIL_KEV` 16, `DE_MEDIUM_KEV` 17) and each event's energy split can be checked on its own. The DE line appends them in `{:e}`, `wasm_decay_log` and the worker `decayLog` return them, and the parity readers take any column count.
  - *Conservation evidence* (`tests/decay_products.rs`, `decay-products.out`). Each case makes 48 lone atoms the parent, half of them moving at 2 pm/fs, and calls `decay::step` 8 times at p = 1, 384 channels. Each channel is checked against its state before. Baryons and charge: daughter plus spawned particles equal the parent exactly. Momentum: parent equals daughter plus particles to 10⁻⁹ of the largest momentum. The neutrino's missing momentum is exactly E_ν/c, and a capped recoil's is the medium's, rebuilt from `medium_kev`; this is checked for one-step channels, since a two-step channel's intermediate velocity is internal. Energy: T equals Σ particle KE + E_ν + ΔKE_atom + medium. The largest relative errors were 1.9·10⁻¹⁵ for energy (⁹Li) and 3.6·10⁻¹⁵ for momentum (⁶Be 2p, ¹⁰He 2n), over these cases (the two-step ⁸B channels have no momentum check):

    | Case | Channels | Photons | Capped |
    | --- | --- | --- | --- |
    | ³H β⁻ | 384 β⁻ | 0 | 0 |
    | ¹⁴C β⁻ | 384 β⁻ | 0 | 0 |
    | ²⁴Na β⁻ + 2 γ | 384 β⁻ | 768 (within 0.26 keV of the lines: Doppler of the β recoil) | 380 |
    | ²⁴ᵐNa IT | 384 γ | 384 (0.003 keV) | 0 |
    | ²²Na β⁺ / EC + γ | 345 β⁺, 39 EC | 384 (0.14 keV) | 340 |
    | ⁴⁰K β⁻ / EC / β⁺ | 343 β⁻, 41 EC | 40 (0.012 keV) | 219 |
    | ²¹⁰Po α | 384 α | 0 | 384 |
    | ⁸Be → 2α | 384 α | 0 | 384 |
    | ¹²⁸I β⁻ / EC (Full_Tier) | 358 β⁻, 26 EC | 0 | 78 |
    | ⁷Be EC (Full_Tier) | 384 EC | 0 | 384 |
    | ⁹Li β⁻ / β⁻n (two steps) | 384 β⁻, 187 n | 0 | 384 |
    | ²⁵²Cf α (Full_Tier) | 384 α | 0 | 384 |
    | ⁸B β⁺α (two steps) | 384 β⁺, 384 α | 0 | 384 |
    | ⁵He n, ⁵Li p, ⁶Be 2p, ¹⁰He 2n | 384 each | 0 | 384 each |

    - *β spectrum (Req 10.5).* Over 1920 ³H decays the mean electron energy is 5.760 keV against the CDF's 5.696 keV, 0.74 standard errors, and no recoil is capped.
    - *Unspawned.* With the buffer full of photons, 48 ³H decays spawn nothing: each event has `DF_UNSPAWNED`, n_particles 0 and first_particle −1, the drops are counted, the electrons' rest and kinetic energy and the antineutrinos go to `escaped`, and the sum is unchanged to 10⁻⁶ kJ/mol.
    - *In the MD.* atom_builder's lone H made ²¹⁰Po decays at one boundary. The α takes 5304.4 keV, the Pb²⁻ keeps 0.02073 keV (2000 kJ/mol) and 102.99 keV goes to `medium`. Over the next 120 frames the drift is 3.593·10⁻² kJ/mol against 3.587·10⁻² for the same run without the decay. The test makes the scene's ³H a ²H first. *Finding* (`tests/diag_recoil.rs::po210_attribution`): with the ³H left in, the run drifts by 3.3·10³ kJ/mol and still by 2.9·10³ with the Pb recoil taken back. The ³H's decay alone drifts by 1.25·10³, and a ³He⁺ set by hand, with no product and no recoil, by 1.58·10³. A Pb²⁻ set by hand drifts by 3.59·10⁻² and a kept Po by 3.59·10⁻², so the drift is the ³He⁺'s and not the α decay's. This is a force-field property of the light cation (the task 3.1 "non-conservative baseline encounters"), not of the decay. Task 3.9, which closes the ledger, should look at it.
    - *Layer off.* Nothing here runs with the layer off: `subatomic_frame` is not called. `tests/subatomic_inactive.rs` and the `LAYER_OFF_CHECKS` (no decay, no Radiation_Particle, the ledger at its reset value) pass unchanged, and so do the Golden_Test and every Start_Hash_Manifest cell (atom_builder's cells run at the real half-life and see no decay).
  - *Parity.* The new columns are compared bit for bit wherever the Decay_Log already was: `tests/subatomic_parity.rs` (Property 7; `de_lines` prints the 3 columns), `parity-presets.js` and `experiments.js` (`decayMismatch` reads any column count), and Property 6 (`legsCompMismatch`). The recoil is in the atom velocities, which every leg compares through each frame's ledger row (`atom_ke`, bit for bit) and the final state hash. The decay products' energies are in the `escaped` column, since an MeV product leaves within its birth frame and so never reaches a P line; their ids show in the next spawns' ids. The fixed op script gains `+n` on slot 5 at 1/16 of the run, so atom_builder's Na⁺ becomes ²⁴Na⁺. At `DECAY_SCALE` 10²² that decays within the run, β⁻ with its 2-γ cascade and a capped ²⁴Mg²⁺ recoil, and every leg now compares 2 Decay_Events (the ³H's at frame 59 too).
  - *Not done here.* Shedding the extra electron of an Unbound_Anion daughter (²²Ne⁻ from β⁺, ²⁰⁶Pb²⁻ from α) is left to task 3.9. The Ionization_Table gives such an electron 0 eV, which the Particle_System cannot hold, and the electron-capture and ionization path that books it belongs to task 3.9. Also left: the positron's annihilation on stopping (Req 8.6, tasks 3.9 and 3.27), the α becoming a He atom by electron capture (Req 8.4, tasks 3.9 and 3.23), and the EC vacancy's X-ray or Auger emission (Phase D).
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`; uncommitted. `wasm_kernel_bg.wasm` is 667,748 B and 275,709 B with `gzip -9` (sha256 `55c2a156…`), against task 3.5's 651,427 B and 267,324 B: +16,321 B and +8,385 B gzip, 13.1 % of the 2 MiB Size_Ceiling; no flag. No new export.
  - *Verification* (logs in `.check/subatomic-3.6/`).

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` (`cargo-test.out`) | 615 passed, 0 failed, 21 ignored (606 at task 3.5 plus 9 new: 5 in `tests/decay_products.rs` and 4 `decay_products` unit tests; the 2 new ignored are `tests/diag_recoil.rs`); `start_hashes.rs` 1569.0 s, `subatomic_inactive` 84.2 s, `subatomic_parity` 16.8 s |
    | Re-run on the final source (`cargo-test-final-edit.out`) | After the last edit (an IT with no energy to shed books it as escaped, a branch no test reaches): lib 195, CLI 88, `alloc` 32, `decay_engine` 7, `decay_products` 5, `energy_ledger` 6, `particles` 6, `charge_shift` 3, `subatomic_parity` 4, all passed |
    | `--test decay_products -- --nocapture` (`decay-products.out`) | 5 passed, with the table and spot values above |
    | `--test diag_recoil -- --ignored --nocapture` (`diag-recoil-final.out`) | the scan and the attribution above (1429.9 s) |
    | `capture-start.js --check` (`capture-start-check.out`) | 5078 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged (1622.6 s); no golden file or manifest cell changed |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched; atom_builder 7 atoms, 9 events, 300 ledger rows, 2 decays, 395 particle rows, 2 rejected (186.4 s) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched, each with 2 decays |
    | `scripts/parity/experiments.js` | 15 experiments, 0 mismatched; atom_builder 600 ledger rows, 2 decays and 676 particle rows, Sim_Worker vs CLI |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1244/1244 (the same count: the updated tests are in `simCoreDecayCmds.test.js`, `compareComp.test.js` and `compArb.test.js`); Property 6: 32 runs (16 atom_builder), 98 Composition_Events, 2282 ledger rows, 15 Decay_Events, 33 particles spawned, 438 particle rows, 50 rejected ops |
    | `scripts/test.js browser` | 234/234 (56 files) |
    | `spec.js imports`, `spec.js code lines`; prettier and eslint on the changed JS | imports clean; the 12 code violations all predate the feature, none new; prettier and eslint clean |

  - *File sizes.* No JS file is over its limit. Code: `simCoreDecayCmds.js` 94, `scripts/parity/decay.js` 52, `scripts/parity/composition.js` 150, at the limit (the op-script note lost a line to fit the new entry). Tests: `simCoreDecayCmds.test.js` 84, `compareComp.test.js` 111, `compArb.test.js` 152. This design document, already past the docs limit, grows by this note. The Rust files are outside the gate (`decay_products.rs` 588 new, `decay.rs` 356, `decay_modes.rs` 361, `ledger.rs` 270, `particles.rs` 438, `tests/decay_products.rs` 350 new, `tests/diag_recoil.rs` 93 new, `tests/decay_engine.rs` 344).
  - *For later tasks.* Task 3.7: `tests/decay_products.rs::check_channel` is the per-channel check Property 11 can draw over. Task 3.9: the Unbound_Anion shedding, the positron annihilation and the α's electron capture above; the ³He⁺ drift finding; the injected rest energy's `supply` (above). Task 3.23: a capture's γ cascade can reuse `gammas` through a public entry, and its recoil meets the same cap. Task 3.16: document the energy split, the kinematics, the recoil cap and the draw keys.

### 5. Particle system and transport (Req 11, 12, 13)

```rust
// wasm-kernel/src/physics/particles.rs
pub struct Particles { pub kind: Vec<u8>, pub pos: Vec<f64>, pub dir: Vec<f64>,
                       pub ke: Vec<f64>, pub len: Vec<f64>, pub n: usize }
pub const MAX_PARTICLES: usize = 512;
pub enum Kind { Photon, Electron, Positron, Alpha }
pub fn spawn(st: &mut State, kind: Kind, pos: [f64;3], dir: [f64;3], ke: f64);  // drops + counts on overflow
pub fn transport(st: &mut State);     // ballistic move + escape
pub fn interact(st: &mut State);      // frame-boundary cross sections
```

- **Transport.** Photons/neutrinos resolved at creation or escape (energy to the ledger `escaped`). Charged particles walk 25 pm segments, wrapping periodically, up to `max_path_pm`. v1 is field-free (Req 11.5); a per-scene field flag is a later option.
- **Interactions (frame boundary, illustrative cross sections, D-table magnitudes labelled illustrative):**
  - *Photoabsorption / photoelectric:* a photon at an atom with binding energy B < E_photon is absorbed and an electron of KE = E_photon − B is emitted; below threshold nothing happens (Property 17).
  - *Compton:* sample θ; shift the photon wavelength by Δλ = λ_C(1 − cos θ), λ_C = 2.42631 pm; recoil to an electron (Property 18).
  - *Ionisation by a charged particle:* deposit energy within a stated radius; ionise through `apply_op(.., Ionization)` when the deposit exceeds the atom's IE; remainder to atom KE up to a per-atom cap, excess stays with the particle.
  - *Electron capture:* a slow electron reaching a binding ion adds one electron through `apply_op(.., Capture)`.
  - *Pair annihilation:* a stopped positron and an electron emit two 511 keV photons with opposite momenta (Property 19).
- All momentum/energy transfer goes through the Impulse_Channel; the ledger closes (Properties 14, 15); a finiteness check sets an error code if any value is non-finite (Property 16).
- Revision at checkpoint 2 (Req 31.1, 34.1, 34.2):
  - *Kinds and ids.* `Kind { Photon, Electron, Positron, Alpha, Neutron, Proton }`. Each live particle has an `id: Vec<u32>` from a per-run counter that only a scene load resets, so ids never repeat within a run and the Track_Renderer can join a particle's vertices across frames. The Snapshot particle record becomes `[id, kind, x, y, z, ke]` (`PARTICLE_STRIDE` 6). That is safe, because the block is empty until task 3.5 fills it.
  - *Nucleons.* Neutrons are neutral: they take no slowing-down, no scattering and no ionisation, and only capture (Component 18) or free decay ends them. Protons slow and scatter like α particles with z = 1. A proton that slows below the capture threshold of an ion becomes an H⁺ atom by the same path an α takes to become He²⁺: a new atom slot through the existing `addAtom` route at the frame boundary, which then gathers electrons by electron capture. As built: the task 3.21 note in Component 18 (the interim thermal stop rule, the atom path and its ids).
  - *Continuous slowing-down* (task 3.27). Each 25 pm segment of a charged particle loses ΔE = S(E)·Δx·R_s. S(E) is the stopping power of dry air from the committed ESTAR/PSTAR/ASTAR table, interpolated in log E. R_s, the Range_Scale, is set per scene so that a 5 MeV α stops within about a quarter of the box, and the same R_s applies to every kind, so the ratios of ranges stay physical. The lost energy goes to the ledger's `medium` column: the implicit chamber gas, which is not modelled as atoms. A particle whose energy falls below its stop threshold stops: a positron annihilates, an α or proton becomes an atom, and an electron joins the nearest ion by electron capture or else is booked to `medium`.
  - *Multiple scattering* (task 3.27). Each segment deflects a charged particle by a small angle drawn from a Gaussian of width θ₀ (Highland, with X₀ of air and the same R_s), plus a uniform azimuth, from the `Particle` stream with draw indices k = 8…9 per segment. Electrons scatter visibly and α particles barely, which gives the thin wiggly β track and the straight α track. Both magnitudes are Illustrative_Marker quantities.
  - *Track vertices* (task 3.27). An MeV charged particle walks its whole shortened track within the frame it is born (see the frame-time finding), so a track's vertices usually arrive in one Snapshot. The transport records every 4th segment end of each charged particle, plus its first and last point and any wrap, as `[id, x, y, z, ke, flags]`. Flags mark start, end, wrap break, annihilation and capture. They go into `st.track_verts[MAX_TRACK_VERTS = 1024]` per frame, with an overflow counter.
  - *Photon rays* (task 3.27). A photon is resolved within the frame it is born, so the transport records its straight path `[x0, y0, z0, x1, y1, z1, e_ev, flags]` into `st.photon_rays[MAX_PHOTON_RAYS = 256]` per frame, with an overflow counter. Flags give the end: absorbed, scattered, escaped or annihilation pair.
  - *Determinism.* The vertices and rays are a deterministic function of the transport. They are not in `state_hash`, as the Decay_Log and Composition_Events are not, and the parity legs compare them bit for bit as part of the particle buffer (Property 6).
- As built (task 3.5):
  - *Files.* Kernel: the new `physics/particles.rs` (`Kind`, `Particles`, `ParticleStats`, `Bounds`, `Spawn`, `SpawnError`, `spawn`, `inject`, `inject_code`, `transport`, `clear`, `snapshot_rows`, `beta`, `frame_reach_pm`, `FIELD_COUPLING`). `types.rs` adds `State::particles`; `subatomic.rs` calls `particles::transport` after `decay::step`; `ledger.rs` fills `particle_overflow`; `composition_api::set_layer` clears the particles on a switch-off; `lib.rs` adds `get_particles` and `wasm_spawn_particle`. CLI: `args.rs` (`--particles`, `--particle`), `commands.rs` (the `particle` entry, `add_particles`, the `[particle]` line), `output.rs` (`print_particles`, `particle_summary`, the usage line), `single.rs`, `matrix/run.rs`, `qas_sim.rs`. JS: `simProtocolLayout.js` (`PARTICLE_STRIDE` 6, `PARTICLE_F`, `PARTICLE_KINDS`), `simCoreSnapshot.js` (the block and `H.N_PARTICLES`), `simProtocolDecode.js` (doc only), the new `simCoreParticleCmds.js` (`particle`, `particles`, `PARTICLE_RESULTS`, `particleReply`), `simCore.js`. Parity: the new `scripts/parity/particles.js` and the legs listed under *Parity*.
  - *SoA (D6, Req 11.1, 31.1).* `MAX_PARTICLES` = 512 records, preallocated by `State::new` and never resized: `id: Vec<u32>`, `kind: Vec<u8>`, `pos` and `dir` (3 f64 each; pm and a unit vector), `ke` (keV), `len` (path since birth, pm), the live count `n`, the counter `next_id` and `ParticleStats { spawned, dropped, escaped, segments, wraps }`. Records 0..n are the live particles in ascending id: a removal compacts the records in order, so `get_particles`, the Snapshot block and the CLI `P` lines list them in a stable order.
    - *Kinds.* `Kind` codes 0–5: photon, electron, positron, alpha (a bare ⁴He nucleus), neutron, proton, charges 0, −1, +1, +2, 0, +1.
    - *Rest masses (decision).* They come from the tables the composition masses use: m_e (`M_E_U`), M(¹H) − m_e, M(⁴He) − 2m_e, M(n). So the proton and the α sit 13.6 eV and 79.0 eV below CODATA, the electron binding of the atom (the unit test pins all four against CODATA less that binding), and task 3.6 can book a decay against the same masses the composition uses.
    - *Units.* The kinetic energy is in keV, the Decay_Event's Q unit; the ledger books `ke·KJ_PER_KEV` and `m·U_C2_KJ_MOL` in kJ/mol.
    - *Ids (Req 34.1).* `next_id` counts the accepted spawns since `State::new` (a scene load or `wasm_init`). A dropped particle takes no id, and a layer switch keeps the counter, so an id never repeats within a run.
  - *Spawn (Req 11.3).* `spawn` validates (finite position, non-zero finite direction, finite KE > 0), wraps the position into the box on its periodic axes, normalises the direction and appends. At capacity it drops the particle, counts it in `dropped` (the ledger row's `particle_overflow`) and the run goes on; an invalid input is refused and not counted. It books nothing, for task 3.6's decays. `inject` is the user and test path: it needs the layer on and supplies the rest energy to `rest_mass` and the KE to `particle_ke` (`Ledger::supply`), so the sum is unchanged.
  - *Transport rule (decision; Req 11.2, 11.4).* Once per frame, at pipeline step 8 after the Decay_Engine, in record order:
    - *Reach.* A particle moves along its direction by reach = β·c·Δt_frame (Δt_frame = 1.5 fs), β = √(T/(T + E₀) · (T + 2E₀)/(T + E₀)). The two ratios stay in (0, 2] for any finite T, so nothing overflows and a thermal neutron keeps its precision.
    - *Segments.* The move is walked in 25 pm segments. Each segment end is taken from the frame's start point (p₀ + u·s), so the walk adds no rounding and the frame's end is wrap(p₀ + u·step), one rounding per frame. The loop counts the segments and the periodic-face crossings; it is where tasks 3.23 and 3.27 add the per-segment capture and slowing.
    - *Cap.* A particle travels at most `Bounds::max_path`, one box diagonal √(w² + h² + d²), since its birth. The frame in which that path is spent ends the walk there, and the particle escapes. So a particle walks at most ceil(max_path / 25 pm) segments in a frame (95 on atom_builder's 2366.4 pm diagonal).
    - *Edges.* Every kind but the photon wraps through the periodic faces as the atoms do (x and y always, z when the box has depth). A photon leaves at the first face its ray meets and ends on that face: it is resolved in the frame it is born, as the Photon_Ray of Req 35.1 ("from its emission point to … where it leaves the box") and Component 5 ("photons resolved at creation or escape") state. A box with no depth has no periodic z, and a particle that leaves the slab |z| < 400 pm (`SLAB_HALF_PM`, the one R_CUT cell such a box gets) escapes there.
    - *Measured on atom_builder*, each spawned at (1000, 600, 0) moving +x: a 661.657 keV photon, a 5 MeV α (reach 23,269 pm), a 100 keV electron (246,528 pm) and a 4 MeV neutron leave in their birth frame; a 1 eV proton moves 20.76 pm a frame and escapes after 114 frames, a thermal neutron (25.3 meV) 3.300 pm a frame and escapes after 718 frames, 12 s at 60 fps.
    - *Why one diagonal.* Req 11.4 asks for a stated maximum path. In a periodic box an MeV particle would otherwise cross the same atoms' images hundreds of times a frame, and a cloud-chamber track (Component 19) would wrap without end. One diagonal makes every MeV track complete within its birth frame, as tasks 3.27–3.28 need, and keeps it near diagonal / 100 pm vertices at task 3.27's every-4th-segment rule (24 on atom_builder). The neutron wraps like the charged kinds, which gives capture (task 3.23) repeated passes; most neutrons escape at the diagonal.
    - *Deviation (Req 11.2).* The photon does not wrap. That follows the Photon_Ray definition and Component 5; every other kind wraps as Req 11.2 states.
  - *Escape booking (Req 11.4).* An escaped particle is removed and its energy moves to `escaped`: `transfer(ParticleKe → Escaped, KE)` and `transfer(RestMass → Escaped, m·c²)`. In flight a particle keeps its KE (no interaction until tasks 3.9, 3.21–3.24 and 3.27). `tests/particles.rs::escapes_are_booked_and_the_ledger_sum_stays_closed` runs atom_builder 30 frames with six particles, one of each kind, and without them: the atoms are bit-identical, `escaped` equals the five escaped particles' KE plus rest energy, `particle_ke` and `rest_mass` hold the live neutron's, and `ledger_sum` equals the no-particle run's on every frame within 10⁻³ kJ/mol, the rounding of a rest-mass column near 4.5·10¹¹ kJ/mol (6·10⁻⁵ per transfer).
  - *Field (OD2, Req 11.5).* `FIELD_COUPLING` is `false` and no scene can turn it on: charged particles move ballistically. *Deviation:* the "per-scene field flag reserved" is this kernel constant, not a `SceneDef` field, because a field with no field model would touch every scene literal and change nothing.
  - *Layer off (Req 1.5).* `subatomic_frame` is not called, so no transport runs; `inject` refuses with `layerOff`; a switch-off drops every live particle and keeps the id counter; `get_particles` is empty and the Snapshot carries `H.N_PARTICLES` 0. `tests/support/layer_off.rs` gains the `LAYER_OFF_CHECKS` entry `no Radiation_Particle` (no live particle, no id taken, every counter 0). With the layer on and no particle, `transport` returns at once, so atom_builder's manifest cells keep their stdout and hashes.
  - *Snapshot stride and version (decision).* `PARTICLE_STRIDE` becomes 6, `[id, kind, x, y, z, ke]`, and `VERSION` stays 2.
    - *Why it is safe.* Task 1.11's placeholder had stride 5 without the id, but no writer ever filled it: `simCoreSnapshot.js` wrote `H.N_PARTICLES` = 0 into every snapshot. So every v2 snapshot ever written has an empty particle block and decodes the same with either stride. The only stride-5 reader was the hand-built fixture of `simProtocol.test.js`, updated (`2 * COMP_STRIDE + 18`).
    - *Why no version 3.* A bump would change nothing any reader can tell apart, and Component 9 keeps `VERSION` 2 for the track and ray blocks that task 3.27 appends after this block. The version-1 path is unchanged and its test still passes.
    - *Writer.* `gather` reads `get_particles?.()` (an empty block for an older or stubbed build), `H.N_PARTICLES` is its length / 6, and the block follows the composition block. At 512 particles it adds 3072 f64, 24 KiB per triple-buffer slot.
  - *Test spawn path (for task 3.13 too).* The CLI `--particle <frame>:<kind>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<keV>` (repeatable) and the Commands_File entry `{"atFrame", "type": "particle", "kind", "x", "y", "z", "dx", "dy", "dz", "ke"}`, applied after the file's and the `--tickle` entries of their frame. `wasm_spawn_particle(kind, x, y, z, dx, dy, dz, ke_kev)` returns the id or −code (1 bad kind, 2 bad position, 3 bad direction, 4 bad energy, 5 layer off, 6 full). The worker `particle` command replies the id or the reason name; the `particles` read returns `get_particles` and is not logged. All of them go through `particles::inject`, which the Radioactive_Source (task 3.13) and the Neutron_Source (task 3.32) can call as they are.
  - *CLI output.* `--particles` prints `P\tframe\tid\tkind\tx\ty\tz\tke` per live particle after each frame (`{:e}`, so the values read back bit for bit) and a `[particles] spawned=… dropped=… escaped=… live=… segments=… wraps=…` line after the run. A refused spawn prints `[particle] frame <f> <kind>: <reason>`. Without the flag and without spawns nothing new is printed, and no manifest cell or golden entry passes either.
  - *Parity (Properties 6, 7).*
    - *Rust.* `tests/subatomic_parity.rs` (Property 7): each case spawns up to 3 particles of any kind (energies from `KES`, 25.3 meV to 5 MeV) in the box at any frame. Two in-process replays give the same `P` lines and counters, and the CLI's `P` and `[particle]` lines equal the replay's. Over the 64 deterministic draws: 66 particles spawned, 1112 `P` lines.
    - *JS fixed script.* `scripts/parity/particles.js::particleScript` spawns a thermal neutron, a photon, a 5 MeV α, a 100 keV electron, a 1 eV proton that wraps at x = 2000 pm, and a 250 keV positron on every layer-on run. `parity-presets.js` compares `get_particles` after each step with the `P` lines (395 rows on atom_builder's 300 frames), and `experiments.js` compares the Sim_Worker's `particles` reads with them (676 rows in 600 frames).
    - *JS Property 6.* `compArb.js::particle` adds up to 3 generated spawns per case (any kind, the x–y box, |z| ≤ 100 pm, any direction, KE log-uniform 10⁻⁵–10⁴ keV), after the switch on. The four legs compare every frame's buffer (`legsCompMismatch` gains `particles`) and the spawn replies and refusals (`particleReplyMismatch`). The legs are `caseLegs.js`, `caseLegWasm.js`, `caseLegWorker.js` and `experiments.test.js`.
  - *Tests.* `physics::particles` unit tests (kinds, codes, rest energies against CODATA, β against √(1 − 1/γ²) and the frame-time finding, the box rules). The new `tests/particles.rs`, 6 tests: capacity, drop and count with the run going on; per-run ids in ascending order across escapes, a switch-off and a new State; exact ballistic motion over 40 frames, with the direction and KE unchanged bit for bit and the displacement u·reach to 10⁻⁹ pm; the wrap and the escape at exactly one diagonal; the photon at its face and the 2-D slab; the ledger closure above. `tests/alloc.rs::particle_system_steps_without_allocating` (4 rounds of 532 spawns of every kind with overflow, transport, escapes, compaction, bookings and a switch-off). CLI: `args.rs`, `commands.rs`, `single.rs` (the `P` lines read back to the kernel record, and stdout, the hash and the `A` lines equal the plain run's). JS: `src/sim/simCoreParticles.test.js` (vendored Wasm: replies, the Snapshot round trip through a plain buffer and the triple buffer, overflow, switch-off, the read against the `P` lines bit for bit), `scripts/parity/particles.test.js`, and `simProtocol.test.js` (the stride, v2 and v1 decode).
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`; uncommitted. `wasm_kernel_bg.wasm` is 651,427 B and 267,324 B with `gzip -9` (sha256 `4580ec52…`), against task 3.2's 643,680 B and 263,730 B: +7,747 B and +3,594 B gzip, 12.7 % of the 2 MiB Size_Ceiling; no flag. New exports `get_particles` and `wasm_spawn_particle`.
  - *Verification* (logs in `.check/subatomic-3.5/`).

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` (`cargo-test.out`) | 606 passed, 0 failed, 19 ignored (593 at task 3.2 plus 13 new); `start_hashes.rs` 1558.9 s, `subatomic_inactive` with the new layer-off check 86.4 s, `subatomic_parity` 12.3 s |
    | `capture-start.js --check` | 5078 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged (1869.4 s); no golden file or manifest cell changed |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched; atom_builder 7 atoms, 7 events, 300 ledger rows, 1 decay, 395 particle rows, 2 rejected (185.2 s) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched, each with 395 particle rows |
    | `scripts/parity/experiments.js` | 15 experiments, 0 mismatched; atom_builder 600 ledger rows, 1 decay and 676 particle rows, Sim_Worker vs CLI (176.4 s) |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1244/1244 (1236 at task 3.2, plus 4 in `simCoreParticles.test.js` and 4 in `particles.test.js`); Property 6: 32 runs (16 atom_builder), 86 Composition_Events, 2577 ledger rows, 15 Decay_Events, 30 particles spawned, 609 particle rows, 70 rejected ops |
    | `scripts/test.js browser` | 234/234 (56 files) |
    | `spec.js imports`, `spec.js code lines`, `spec.js tests`; prettier and eslint on the changed JS | imports clean; 12 code and 1 test violations, all predating the feature, none new; prettier clean; eslint's 4 warnings (`caseCommands.js`, `caseLegWorker.js` unused names) predate this task |

  - *File sizes.* No JS file is over its limit. `src/sim/simCore.js` is at exactly 150 lines: the three Subatomic_Layer command maps are merged into one `LAYER_COMMANDS` line so that the import of the new module fits. Code: `simCoreParticleCmds.js` 61 (new), `scripts/parity/particles.js` 101 (new), `simProtocolLayout.js` 139, `simCoreSnapshot.js` 116, `simProtocolDecode.js` 114, `parity/composition.js` 149, `compareComp.js` 137, `caseCommands.js` 137, `caseLegWorker.js` 135, `experiments.js` 133, `experimentsWorker.js` 132, `compArb.js` 123, `parity-presets.js` 117, `caseLegs.js` 114, `caseLegWasm.js` 73. Tests: `simCoreParticles.test.js` 147 (new), `particles.test.js` 82 (new), `experiments.test.js` 162, `simProtocol.test.js` 131, `compareComp.test.js` 111. This design document, already past the docs limit, grows by this note. The Rust files are outside the gate (`particles.rs` 437, `tests/particles.rs` 210, `tests/subatomic_parity.rs` 519, `tests/alloc.rs` 727).
  - *For later tasks.*
    - Task 3.6: `decay::release` calls `particles::spawn` for the mode's particles and books `transfer(RestMass, ParticleKe, KE)`. The particle's rest energy stays in `rest_mass`, as Component 6 defines the column. A dropped particle's KE and rest energy go to `escaped`.
    - Task 3.23: capture checks the atoms near each segment in `advance`'s segment loop.
    - Task 3.27: slowing-down and scattering change the KE and the direction within the walk, so the segment ends must then be taken from each segment's start instead of p₀; the image change in the loop is the wrap break of a track. A photon's ray is p₀ to its exit point.
    - Task 3.13: the renderer reads `snap.particles` (`PARTICLE_F`, `PARTICLE_KINDS`).

### 6. Energy ledger (Req 13)

`wasm-kernel/src/physics/ledger.rs`: `[atom_ke, pe, particle_ke, rest_mass, ionization, escaped, medium, thermostat, external]` kJ/mol per frame (extends realism D16). `rest_mass` tracks Σ atom masses·c² relative to frame 0 plus particle rest masses. `medium` (added at checkpoint 2) holds the energy charged particles deposit in the implicit chamber medium by continuous slowing-down (Component 5). The Observables gain `ledger_sum` and `ledger_drift_max`.

- *Booking of Composition_API ops* (checkpoint 2, Req 30.9).
  - *Nucleon op.* `rest_mass` += (M_after − M_before)·c², and `external` gets the same amount, because the user supplied the nucleon's mass-energy and took away the binding energy released. The Composition_Event's dE = (M_after − M_before ∓ m_nucleon)·c² is that binding energy.
  - *Electron op.* `ionization` += dE and `external` += dE, with dE from the Ionization_Table (Component 17).
  - *Mass change.* The momentum-keeping kinetic-energy change stays in `external`, as task 1.9 built it.
  - *Result.* The ledger sum is unchanged by every op.
- As built (task 3.1):
  - *Files.* The new `wasm-kernel/src/physics/ledger.rs` (`physics::ledger`) holds the `Ledger` state, the row layout (`LG_*`, `LEDGER_LEN` = 18, `LEDGER_NAMES`), `book_op`, `transfer`, `supply`, `add`, `sum_now`, `row` and `end_frame`. `types.rs` adds `State::ledger`. `integrator.rs::baoab_substeps` books the thermostat. `subatomic.rs::subatomic_frame` calls `ledger::end_frame` after the drain. `composition_api.rs::apply_op` books every op and `set_layer` resets the ledger on a switch-on. `lib.rs` adds the `wasm_ledger` export. CLI: `args.rs` and `single.rs` (`--ledger`), `output.rs` (`print_ledger`, the `LG` line), `matrix/run.rs` (`ledger: false`). JS: `src/sim/simCoreCompCmds.js` (the worker `ledger` read and `LEDGER_COLUMNS`), the new `scripts/parity/ledger.js`, and the parity legs listed under *Parity*.
  - *Row.* One row of 18 f64, `ledger::LEDGER_NAMES` order: the nine columns `atom_ke, pe, particle_ke, rest_mass, ionization, escaped, medium, thermostat, external`, then `ledger_sum` and `ledger_drift_max`, then the drop counters `comp_overflow, queue_full, stale` (the task 1.9 `CompStats`) and `decay_overflow, particle_overflow, track_overflow, ray_overflow`, which stay 0 until tasks 3.2, 3.5 and 3.27 fill them. The row is the design's "Observables extension": it is not appended to `st.obs` (see *Layer off*).
  - *Units.* Every column is f64 kJ/mol, the unit of `st.obs` and the CE `dE_kj`. One nucleon's rest energy is 9.06·10¹⁰ kJ/mol, so a single f64 `external` accumulator would round every later booking to about 1.5·10⁻⁵ kJ/mol. Instead the ledger keeps, for each booked column (`particle_ke, rest_mass, ionization, escaped, medium`), the part of `external` that supplied it (`Ledger::ext`). A user op adds the same f64 to the column and to its part (`supply`), so the difference is 0 exactly, and the sum is taken pairwise: `ledger_sum = (atom_ke + pe − thermostat − ΔExternal_Work) + Σ_c (col_c − ext_c)`. The `external` column is `Σ ext_c + ΔExternal_Work`, for display; summing the nine displayed columns agrees with `ledger_sum` to rounding (tested at 10⁻¹² of |atom_ke| + |pe| on runs without ops). Separate units for rest mass and ionization were not needed.
  - *Where each column comes from.*
    - `atom_ke`: `integrator::total_ke` at the end of the frame, the value `OBS_KE` shows.
    - `pe`: `st.pe`, the last substep's PE, the value `OBS_PE` shows.
    - `rest_mass`, `ionization`: the op bookings below.
    - `particle_ke`, `escaped`, `medium`: 0 until Phase B. The hooks are `Ledger::transfer(from, to, kJ)` for a process inside the system (a decay from `RestMass` to `ParticleKe`, an escape to `Escaped`, a deposit to `Medium`), `supply(col, kJ)` for a user tool that injects a particle, and `add(col, kJ)` with the caller booking the counterpart.
    - `thermostat`: not tracked before this task. While the layer is on, `baoab_substeps` adds `total_ke` after the O step minus `total_ke` before it, every substep. The two extra KE passes run outside the per-atom loops; with the layer off the cost is one `bool` test per substep and the loops are unchanged. With γ = 0 the O step is the identity (c₁ = 1, c₂ = 0), so the column is exactly 0.
    - `external`: `st.ext_work` since the ledger started (Traps, Impulses and the momentum-keeping ΔKE of a mass change, as before), plus the op supplies.
  - *Start and reset.* The ledger starts at the end of the first frame stepped with the layer on after a scene load, `wasm_init`, or a switch-on from off (`set_layer` resets it; the CLI `--subatomic` and a layer-on scene start from the load's reset). At the start the thermostat column is cleared, the External_Work reference is taken, `ledger_sum` is the reference sum and `ledger_drift_max` is 0. Every column but `atom_ke` and `pe` is cumulative from there. While the layer is off nothing is booked and `row` returns nothing; a switch-off freezes the ledger and the next switch-on resets it.
  - *Booking rules as built.*
    - *Nucleon op.* `rest_mass` += (M_after − M_before)·c², with the masses `apply_op` already used for the CE dE: the Nuclide_Table neutral-atom mass plus (e − Z)·m_e. A Natural_Mode atom's M_before is its nuclide's tabulated mass, not the stored standard weight, so the rest-mass column tracks Σ composition masses·c², not Σ stored masses (1.008 u is a mixture average, not a rest mass). The CE dE expression is unchanged, bit for bit.
    - *Electron op.* `ionization` += dE (the CE `dE_kj`) and, beyond the design text, `rest_mass` += ±m_e·c² exactly (`sign·M_E_U·U_C2_KJ_MOL`, 4.93·10⁷ kJ/mol). *Decision:* the explicit-N mass formula changes the atom's mass by ±m_e, a β⁻ daughter's mass already carries −m_e, and Phase B removes a captured electron's rest mass from the particle side. Leaving m_e out of electron ops would break "rest_mass = Σ composition masses + particle rest masses" at the first capture (task 3.9). The sum is unchanged either way, and the CE dE is unchanged.
    - *Counterpart.* For a `Cause::User` op both moves are supplied by `external` (`book_op` → `supply`), so the sum is unchanged. For any other cause `book_op` books only the composition side; the caller (task 3.9: ionization by a particle, electron capture) books the counterpart in `particle_ke`, `medium` or wherever the energy came from.
    - *ΔKE of a mass change.* Stays in `st.ext_work` (task 1.9) and reaches `external` through it.
    - *Measured.* An op leaves `ledger::sum_now` unchanged to ≤ 10⁻¹² of |KE| + |PE| (the rounding of `total_ke`), directly and through the queue drain; the tests also check that the rest-mass move equals the CE dE plus the nucleon's m·c² to 10⁻⁴ kJ/mol. CLI spot check (`cli-spot.out`, atom_builder, `--tickle 1:2:+n --tickle 1:5:+e --ledger`): the frame-2 row has `rest_mass` 9.048894753546443e10 (¹H + n, 9.0440·10¹⁰, plus m_e·c² 4.93·10⁷ for Na⁺ + e), `ionization` −4.958455472758399e2 (the CE dE of Na⁺ + e) and `external` 9.048894703927928e10. Its `ledger_drift_max` is 1.285268967421871e-3 kJ/mol, against 1.2852689676492446e-3 in the same run without ops (`ab-ledger.err`): the ops moved the sum by 2·10⁻¹³ kJ/mol. The next frame's sum moves by +196 kJ/mol: the Na–Cl Coulomb term the +e removed (see *Known gaps*).
  - *Layer off (decision).* Nothing a layer-off run reads or prints changes. `OBS_LEN` stays 12, so `st.obs`, `obs_ptr`, the Snapshot and `simProtocolLayout.js` are unchanged. The ledger is not in `state_hash` (positions, velocities and `el_idx` only) or the Snapshot. The CLI prints the row only with the new `--ledger` flag, as `LG\t<frame>\t<18 values>` lines on stderr while the layer is on, so stdout, the stdout SHA-256 of `start_hashes.rs` and the Golden_Test `A` lines are unchanged with or without the flag. No manifest cell or golden entry passes `--ledger`. The task brief offered "extra CLI lines only with `--subatomic`"; a separate flag was chosen because `atom_builder` loads with the layer on without `--subatomic`, and its manifest cells must keep their stdout. With the layer on the ledger only reads the atoms, so `atom_builder`'s cells keep their hashes too (`a_layer_off_run_books_nothing_and_the_ledger_changes_no_trajectory` and `subatomic_flag.rs` compare the trajectories bit for bit).
  - *Browser (decision).* The design names no Snapshot block for the ledger and no task names a page reader for it, so the ledger does not reach the Snapshot now. The hook is the worker read `ledger` (`simCoreCompCmds.js`), which returns the `wasm_ledger` row with `LEDGER_COLUMNS` naming it, the way `compEvents` returns the Composition_Events. An Energy_Readout or Developer_Drawer line can request it, or a later task can add a Snapshot block from the same export. No file of canvas-first-ui task 36.1 changed.
  - *Drift and tolerance (Req 13.3).* `ledger_drift_max` is max |ledger_sum − reference| in kJ/mol, and NaN once the sum is non-finite. The long-run test accepts a drift of 10⁻³ of the largest |atom_ke| + |pe| of the run (`DRIFT_TOL`). Measured with the layer on:

    | Run | Frames | drift_max (kJ/mol) | Relative | Thermostat column (kJ/mol) |
    | --- | --- | --- | --- | --- |
    | argon_liquid, `g15-lj`, scene γ (heats from 4 % of its bath) | 2000 | 0.1305 | 2.4·10⁻⁴ | 131.2 |
    | argon_liquid, `g15-lj`, γ = 0 | 1500 | 0.1261 | 2.9·10⁻⁴ | 0 exactly |
    | water_cluster, `baseline` | 1000 | 1.077 | 6.2·10⁻⁵ | −124.4 |
    | atom_builder, `baseline`, γ = 0 | 3000 | 0.0092 | 7.4·10⁻⁶ | 0 exactly |

    - The drift is the integrator's truncation error: the thermostatted argon runs drift no more than the γ = 0 run, while their thermostat column carries 10³ times the drift.
    - *Reading of Req 13.3.* Its 10⁻⁶ relative closure is met by the bookings, which are exact to rounding (≤ 10⁻¹²). BAOAB at Δt = 0.25 fs drifts by 10⁻⁵ to 3·10⁻⁴ of the energy over 10³ frames (the table), so the integrator's part of the drift cannot meet 10⁻⁶ over a long run. Property 14 (task 3.10) tests the closure of each interaction, where 10⁻⁶ applies.
  - *Known gaps (measured, not booked).* The ledger shows them as drift; this task books nothing that the design does not name.
    - *Force-field change of an op.* An op changes the atom's element, charge and pair terms at the frame boundary, after the frame's PE was taken. The next frame's PE uses the new force field, and the jump is unbooked. On atom_builder at γ = 0 with the parity op script, the sum jumped by −200.7 kJ/mol (²H + p → ³He), +165.4 (Na⁺ + e, the Na–Cl Coulomb term gone), +196.4 (Cl⁻ − e), −196.4 (³H + p) and −140.7 (H − e). *Recommendation for task 3.9*, which closes the ledger and needs the same for a particle's ionisation: book the PE change at fixed positions as external work. One low-cost way is to sum the PE in the first force call of the frame while the layer is on (`pe_on` only gates energy sums) and book that minus the last frame's PE, which also books the other frame-boundary changes (the hard-core backstop, Plane_Alignment, a drag).
    - *Non-conservative baseline encounters.* atom_builder at its own γ = 0.05 drifted 7.9·10³ kJ/mol in 3000 frames under `baseline` and 6.1·10³ under `g15-lj`. KE and PE rose together at close encounters, for example +2628 kJ/mol in frame 357, which the O-step booking cannot cause. At γ = 0 the same scene stays cold and drifts 0.009 kJ/mol. These are kernel force-field properties (the legacy LJ sign G15, the softened Coulomb form G16, the backstop), not ledger errors.
    - *Energy changes outside External_Work.* Sparks, photolysis and collision kicks (`inject_energy`), `wasm_add_atom`/`wasm_remove_atom`, `wasm_set_charge`, a drag and the C_LIGHT velocity clamp are not booked, as they are not in External_Work today.
  - *Parity.* The ledger matches bit for bit across the three builds:
    - *Rust.* `tests/subatomic_parity.rs` (Property 7): both in-process runs give the same `LG` lines, and the CLI's `LG` lines equal the in-process replay's, `{:e}` text, on every case. The CLI runs there now pass `--ledger`.
    - *JS.* `scripts/diag/parity-presets.js` compares the CLI `LG` lines with `wasm_ledger` after every step on every layer-on scene (`wasmCompRun`, `compMismatch`). `scripts/parity/experiments.js` compares them with the Sim_Worker's `ledger` reads (`experimentsWorker.js`). Property 6 (`experiments.test.js`, `caseLegs.js`, `caseLegWasm.js`, `caseLegWorker.js`) compares every frame's row on all four legs (`legsCompMismatch` gains the `ledger` part). A row is `[frame, …18 values]`; frames with the layer off have no row on any leg. `cliCompArgs` adds `--ledger`.
  - *Tests.*
    - `physics::ledger` unit tests: the layout and names, and that supplies, transfers and one-sided bookings keep the sum.
    - `tests/energy_ledger.rs`: every user op and its inverse on every slot of atom_builder, isotope_ch4, water_cluster and nacl_dissolve_3d keeps the sum and moves the columns as above; the parity op script through the queue drain; the long runs of the table; the start, switch-off freeze and switch-on reset; layer-on and layer-off runs equal bit for bit with nothing booked while off; and the drop counters in the row.
    - `tests/alloc.rs::energy_ledger_books_without_allocating` (ops, thermostat, a switch-on reset, `row`, `sum_now`). `subatomic_layer_on_steps_without_allocating` now also covers the thermostat booking and `end_frame` in every scene.
    - `tests/support/layer_off.rs`: the `LAYER_OFF_CHECKS` entry `the Energy ledger keeps its reset value`.
    - CLI: `args.rs` (`--ledger` parses) and `single.rs` (`LG` lines only while the layer is on, each value reading back to the kernel row's bits, and stdout and every other stderr line unchanged).
    - JS: `simCoreCompCmds.test.js` (the worker read is empty while off and before the first frame, books the ops at the right boundary, and equals the CLI `LG` lines bit for bit), `compareComp.test.js` (the `LG` reader, `inf`, empty reads and the named first difference). `compArb.test.js` expects `--ledger` in `cliCompArgs`.
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`; uncommitted. `wasm_kernel_bg.wasm` is 621,937 B and 255,784 B with `gzip -9` (sha256 `6a7e7f25…`), against task 3.17's 621,409 B and 255,202 B (`b1c88469…`): +528 B and +582 B gzip. The new export is `wasm_ledger`.
  - *Verification* (logs in `.check/subatomic-3.1/`).

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` (`cargo-test.out`) | 570 passed, 0 failed, 19 ignored; `start_hashes.rs` 1585 s, `subatomic_inactive` with the new ledger check 86 s, `energy_ledger` 15 s |
    | `capture-start.js --check` | 5078 identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged (1581 s) |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched; atom_builder 7 atoms, 7 events, 300 ledger rows, 1 rejection |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched, each with its ledger rows |
    | `scripts/parity/experiments.js` | 15 experiments, 0 mismatched; atom_builder 600 ledger rows CLI vs Sim_Worker |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1233/1233; Property 6: 32 runs, 3241 ledger rows compared on four legs |
    | `scripts/test.js browser` | 234/234 (56 files) |
    | `spec.js imports`, prettier, eslint on the changed JS | clean; the one eslint warning (`caseLegWorker.js` unused `log`) predates this task |

    - No golden file or manifest cell changed.
  - *File sizes.* No JS file is over its limit. `scripts/parity/composition.js` is at exactly 150 lines. The others: `simCoreCompCmds.js` 140, `ledger.js` 47, `compareComp.js` 132, `experimentsWorker.js` 111, `experiments.js` 123, `caseLegs.js` 105, `caseLegWasm.js` 65, `caseLegWorker.js` 119, `parity-presets.js` 113; tests `simCoreCompCmds.test.js` 252, `compareComp.test.js` 77, `compArb.test.js` 142, `experiments.test.js` 149. This design document, already past the docs limit before the task, grows by this note. The Rust files are outside the gate (`ledger.rs` 235 lines, `tests/energy_ledger.rs` 226).

### 7. Excitation engine and spectra (Req 14, 15)

```rust
// wasm-kernel/src/physics/excitation.rs
pub fn step(st: &mut State);   // absorption, spontaneous emission, thermal excitation
```

- Discrete levels per element from the Spectral_Table; hydrogen from the Rydberg formula. An atom tracks its current level in `st.comp`-adjacent `level: Vec<u8>` and `level_timer: Vec<f32>`.
- **Absorption.** A photon whose energy matches a gap within tolerance raises the atom and removes the photon.
- **Spontaneous emission.** An excited atom decays after a sampled lifetime (Excite stream) and emits a photon of the transition energy; visible photons coloured by wavelength.
- **Thermal/collisional excitation.** At high local temperature, an atom is excited with a temperature-dependent probability drawn at the frame boundary; sodium relaxes near 589 nm. The rate is an Illustrative_Marker.
- **Spectrum_Readout.** The kernel exposes an emission histogram (wavelength bins) or the UI accumulates emitted-photon wavelengths from the Snapshot; the Spectrometer tool opens it.

### 8. X-ray engine (Req 16)

```rust
// wasm-kernel/src/physics/xray.rs
pub fn step(st: &mut State);   // characteristic + bremsstrahlung emission
```

- **Characteristic.** When an inner-shell vacancy (from photoelectric or electron-impact ionisation) is filled, emit a Kα or Kβ photon of the Xray_Table energy (Moseley E_Kα ≈ 10.2 eV·(Z−1)², or tabulated).
- **Bremsstrahlung.** A free electron decelerating near an atom emits a photon with energy sampled from a continuum up to the electron's KE (Xray stream).
- The X-ray-tube scene (electron beam onto a target) feeds the Spectrometer, which shows the continuum plus the lines.

### 9. Snapshot v2 and worker commands (Req 5, 17)

- `simProtocolLayout.js`: bump a header version field; add a per-atom composition block `[z, n, ne, netCharge, flags]` (flags bit 0 = unsupported, bit 1 = radioactive) and a Radiation_Particle block `[kind, x, y, z, ke]`; extend `snapshotLen`. `simCoreSnapshot.js` writes them from new exports (`get_composition`, `get_particles`); `simProtocolDecode.js` decodes; a version-1 Snapshot still decodes with no composition/particle fields (Req 5.2).
- Worker commands (`simCoreControlCmds.js`): `tickle` (`simClient.tickle(id, op)`), `decayScale`, `emitPhoton`, `emitElectron`, `source` (place/mark a Nuclide), `irradiate`. CLI mirror in `commands.rs` with `--tickle`, `--decay-scale`, and a `--beam`/`--source` scene input, applied at frame start (parity Req 6).
- Revision at checkpoint 2 (Req 33.3, 34.1, 35.1):
  - *Particle block.* The record is `[id, kind, x, y, z, ke]` (`PARTICLE_STRIDE` 6, set by task 3.5 before any reader exists).
  - *Track and ray blocks.* After the particle block come `H.N_TRACK_VERTS = 19` (the former `PAD`) records of `[id, x, y, z, ke, flags]` (stride 6), then `H.N_PHOTON_RAYS = 23` records of `[x0, y0, z0, x1, y1, z1, e_ev, flags]` (stride 8). `VERSION` stays 2, because both blocks are appended after the v2 blocks and a v2 reader that knows neither still decodes everything it knows.
  - *Size.* At the caps (512 particles, 1024 vertices, 256 rays) a snapshot grows by 3072 + 6144 + 2048 f64, about 88 KiB per triple-buffer slot. A typical frame carries far fewer.
  - *Commands.* `emitNucleon { kind: 'n' | 'p', x, y, z, dir, spectrum | ke, count }` and `crossSectionScale { k }` join the Command_Channel. The CLI mirrors them with `--beam <frame>:<n|p>:<spectrum|keV>:<x,y,z>:<dir>:<count>` and `--cross-section-scale <k>`, applied at the frame boundary as the other Commands are.
- As built (task 1.11):
  - *Files.* Kernel: `wasm-kernel/src/physics/composition.rs` gains `snapshot_rows`, `snapshot_row`, `snapshot_flags`, `SNAP_COMP_STRIDE` and the `SNAP_*` flag bits. `lib.rs::get_composition()` returns `snapshot_rows`. JS: `src/sim/simProtocolLayout.js` (layout), `simCoreSnapshot.js` (writer), `simProtocolDecode.js` (decoder), with the `simProtocol.js` header comment updated.
  - *Layout v2.* All values are float64, and `HEADER_LEN` stays 24.
    - *Header.* `H.VERSION = 20` holds 2 (`VERSION`). `H.N_PARTICLES = 21` holds 0 until Phase B. Index 19 (`PAD`) and 22–23 stay free.
    - *Blocks.* The order is header, Observables (12), atoms (`ATOM_STRIDE` 11, unchanged), bonds (5), Transition_Pairs (3), events (3), then the composition block, then the Radiation_Particle block.
    - *Composition block.* It starts at `snapshotLenV1(nAtoms, nBonds, nTrans, nEvents)` and holds `nAtoms × COMP_STRIDE` (5) values. Record k belongs to atom record k. `COMP_F` is `{ Z: 0, N: 1, NE: 2, NET: 3, FLAGS: 4 }`.
    - *Particle block.* It follows the composition block and holds `N_PARTICLES × PARTICLE_STRIDE` (5) values, `[kind, x, y, z, ke]`. It is empty for now.
    - *Lengths.* `snapshotLen(nAtoms, nBonds, nTrans, nEvents, nParticles = 0)` is the v2 length. The new `snapshotLenV1(…)` is the v1 length, which equals the length of the v2 prefix.
  - *Fields.* `n` is resolved. For a Natural_Mode atom it is the nuclide's N, or round(mass) − Z when the nuclide is not tabulated. This is the same N that `--atoms` and the `CE` lines print. `net` is the integer Z − e. The partial charge stays in `ATOM_F.Q` and the Formal_Charge in `ATOM_F.FORMAL`.
  - *Flag bits.* The values are the same in `COMP_FLAG` (JS) and `SNAP_*` (Rust):
    - 1 `UNSUPPORTED`: the Req 4.2 marker.
    - 2 `NATURAL`: Natural_Mode.
    - 4 `RADIOACTIVE`: the nuclide is tabulated and `!is_stable()`.
    - 8 `ISOMER`: the nuclide is an isomer.
    - 16 `UNTABULATED`: the nuclide is `NO_NUCLIDE`.
  - *Deviation: flag bits.* The sketch above had bit 0 unsupported and bit 1 radioactive. The task added the Natural_Mode bit, and it takes bit 1, so radioactive moves to bit 2. `ISOMER` lets the Inspector (task 1.13) write ²⁴ᵐNa from Z, N and the flags. `UNTABULATED` keeps it from calling a (Z, N) outside the table "stable". Without these two bits the Inspector would have to read the nuclide index.
  - *Decision: a separate block, not a longer atom record.* The Data Models sketch appends the five fields to the atom record. Instead, `ATOM_STRIDE` stays 11 and the block follows the events.
    - *Why.* About 20 consumers and test fixtures index atom records with `ATOM_STRIDE`. A longer record would give `atoms` a stride that depends on the version, so a v1 snapshot would no longer decode for those readers.
    - *Result.* The v1 layout is a prefix of the v2 layout. A v1 reader decodes a v2 snapshot correctly, and `atoms` keeps stride 11 in both versions.
  - *v1 path (Req 5.2).* `snapshotVersion(buf)` returns `H.VERSION` when it is ≥ 2, and 1 otherwise. A v1 writer never wrote index 20, and a new buffer is zero there.
    - *v1 decode.* Every field keeps its v1 name and meaning. It adds `version: 1`, `comp: null`, `particles: null` and `nParticles: 0`.
    - *v2 decode.* `comp` and `particles` are subarray views, like the other blocks. A later version that only appends blocks still decodes its v2 part.
    - *Writer.* The worker writes `VERSION` and `N_PARTICLES` into every header, because triple-buffer slots are reused.
  - *Write cost (decision).* The composition is read and written for every snapshot.
    - *Measurement.* `.check/subatomic-1.11/compCost.mjs` ran the vendored build in node with the layer off.
      - knallgas_3d (192 atoms): `get_composition` takes 2.9 µs and the block write 0.14 µs, in a 15.2 µs snapshot build.
      - water_liquid (384 atoms): 6.1 µs and 0.20 µs, in a 25.6 µs build.
      - At the 60 Hz publish rate that is 0.18 and 0.38 ms per second of worker time. One `step_frame` takes 6.2 and 65.7 ms in node.
    - *Cache rejected.* A per-epoch cache with a change counter would save at most 6 µs per snapshot. It would need a counter bump at every change to the composition or to the active-slot order: each loader, `wasm_add_atom`, `wasm_remove_atom`, `derive` and `apply_op`, and later the Decay_Engine and capture. A missed bump would show a stale composition.
    - *Main thread.* Decoding adds two subarray views and does no per-atom work.
  - *Perf (Req 18 in canvas-first-ui).* `node --import ./.check/cfui-14.1/noReload.mjs scripts/perf/simFps.js` was run before the change (`simFps-before.out`) and twice after it (`simFps-after.out`, `-after-2.out`).

    | Budget | Before | After (run 1 / run 2) |
    | --- | --- | --- |
    | knallgas_3d render | 59.0 fps | 59.1 / 59.0 fps |
    | water_liquid render | 31.7 fps | 31.1 / 32.0 fps |
    | Sim isolation at 1× | 0.2 % | 0.0 / 0.3 % |
    | Sim isolation at max speed | 2.0 % (180.5 steps/s) | 3.5 / 2.0 % (180 steps/s) |
    | Selection, tap → drawn | 1 frame | 1 / 1 frame |
    | Trap Command posted | 2.7 ms | 1.6 / 1.8 ms |
    | Slingshot aim | 1 frame | 1 / 1 frame |
    | Trap, drag → drawn with the Trap applied | 1 frame (pass) | 2 / 2 frames (fail) |

    - *The Trap budget.* It is the median over 10 trials of a quantity that is 1, 2 or 3 frames, and on this machine it lands near 1.5 frames whatever the build does.
      - Before this feature, `.check/cfui-14.1/simFps.json` already failed it at 2 frames (4 of 10 trials at 1 frame).
      - A matched test ran 30 trials each: twice with the composition read replaced by a zero block (`simFps-ab-stub*.out`), and once with the real read (`simFps-ab-real.out`). The share of 1-frame trials was 47 % and 40 % with the stub, and 50 % with the read (1.5 frames, fail). `trap-latency-summary.out` lists every run.
      - So the 8-of-10 "before" run was the lucky draw. The change does not move this budget. Making the budget stable is a canvas-first-ui matter and was not touched here.
  - *Buffer sizing.* The triple buffer is not sized from `MAX_ATOMS`. `simWorkerPublish.js` allocates max(4096, 2·len) f64 per slot, and when a snapshot is longer it allocates a new buffer and posts it.
    - *Reference scenes.* v2 adds 5 f64 per atom: knallgas_3d goes from 2628 to 3588 f64 and water_liquid from 5540 to 7460.
    - *Limit.* At `MAX_ATOMS` 512, `MAX_BONDS` 1024, 512 Transition_Pairs and 256 events, a v2 snapshot is 15 652 f64 (122 KiB per slot; v1 was 13 092). With a future 512-particle block it would be 18 212 f64 (142 KiB).
  - *Consumers checked.* No consumer reads past the events block, so none changed:
    - `wasmBridgeMirror.js`: atoms, bonds, events, Observables, Transition_Pairs, box and scalars, mirrored into SimState. The renderer and the Inspector read SimState.
    - `audioSnapshot.js` with `audioEvents*.js`, `audioSpecies.js` and `audioStrumGate.js`: atoms, bonds, events and Observables.
    - `simClient.latest` (the epoch) and `scripts/perf/perfProbe.js` (`cmdSeq`).
    - `scripts/diag/audioClipsScenes.js` and `audioClipsRender.js` record and decode snapshots in process, and nothing hashes their bytes.
    - `scripts/parity/*` and `scripts/diag/parity-presets.js` compare kernel state hashes and Product_Counts, not snapshot bytes, so no snapshot bit needs a parity extension in this task.
    - The tests that build 11-value atom records (the splat, cloud-label and pointer tests).
  - *Existing test change.* `simProtocol.test.js` "decode splits header, Observables and records" built its fixture with `snapshotLen` and wrote the event kind at `len − 1`. The fixture writes no version, so it is a v1 snapshot, and it now takes `snapshotLenV1`. Its assertions are unchanged.
  - *Tests.*
    - `wasm-kernel/tests/composition_model.rs::snapshot_rows_carry_the_composition` covers:
      - isotope_ch4, including the two D atoms (N = 1, Natural_Mode);
      - every slot of nacl_dissolve_3d, with Na⁺ as `[11, 12, 10, 1, 2]` and Cl⁻ as `[17, 18, 18, −1, 2]`;
      - explicit D⁺, ³H (radioactive), ¹⁵C (untabulated), ²⁴ᵐNa (radioactive and isomer), ²⁰⁶Pb²⁺ (unsupported) and natural Po (unsupported, natural and radioactive, N = 126).
    - `src/sim/simCoreSnapshotComp.test.js` runs on the vendored Wasm build:
      - a round trip through the worker core and `decodeSnapshot` for the D atoms of isotope_ch4 and the Na⁺ and Cl⁻ of mol_nacl, where the block equals `get_composition()` and the partial charges stay in the atom records;
      - D + p giving ³He⁺ in the next snapshot, then + n − p giving tritium with the radioactive bit;
      - after `removeAtom` and `addAtom` reorder the kernel slots, each record still belongs to its atom, and a slot published through the SharedArrayBuffer triple buffer decodes the same.
    - `src/sim/simProtocol.test.js` adds two tests:
      - a hand-built v2 snapshot with 3 particles decodes the composition and particle blocks after the events;
      - its v1 prefix, with the version field 0 or 1, decodes every v1 field equal to the v2 decode, with `comp` and `particles` null.
    - The Property 8 property test stays task 1.12.
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`: `wasm_kernel_bg.wasm` sha256 `5147199c…`, up from `d85f1f85…` after task 1.9. It is uncommitted. The new export is `get_composition`.
  - *Bit identity.* Logs are in `.check/subatomic-1.11/`.
    - `cargo test --release --features cli`: 530 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1425 s.
    - `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `parity-presets.js baseline`: 38 scenes, 0 mismatched.
    - Gate_Tests: 15/15.
    - `scripts/test.js node`: 1156/1156. `scripts/test.js browser`: 216/216.
    - Live check (`.check/subatomic-1.11/live.mjs` on `/sandbox` with the noReload hook): knallgas_3d and water_liquid load with no page error. `bridge.client.latest()` returns version 2 over the SharedArrayBuffer transport, with a 960 or 1920 f64 block. Every record's Z matches its element, with N ≥ 0, net = Z − e, and the Natural_Mode flag set.
    - No golden file or manifest cell changed.
  - *For later tasks.*
    - Task 1.13: the Inspector reads `snap.comp` at the atom's record index. It gets the nuclide symbol from Z, A = Z + N and `ISOMER`, and stability from `RADIOACTIVE` and `UNTABULATED`. The half-life and decay modes are not in the snapshot; 1.13 decides between a page-side copy of `reference/nuclides.subatomic.v1.json` and a further field.
    - Task 1.14: parity can compare `get_composition()` rows with the `--atoms --subatomic` columns `z n ne q`.
    - Phase B: it sets `H.N_PARTICLES` and writes the particle block from `get_particles`.
- As built (task 1.13):
  - *Where the Inspector is.* It is the `#panelInspector` Floating_Panel in `src/index.html` (canvas-first-ui task 9.5), which shows the Selection's molecule and its marked atom together. `inspectorPanel.js::renderSelectionInspector` renders it about 10 times a second from `inspectorMolecule.js::renderInspectors`, and only when the view key changes. The task's file names are current. New sibling modules keep every file under 150 lines:
    - pure: `src/sim/nuclideFormat.js` (symbols, superscripts, decay text), `src/sim/shellConfig.js` (electron configuration), `src/sim/inspectorComp.js` (display fields and rejection reasons);
    - DOM: `src/sim/inspectorCompPanel.js` (the section and the atom card) and `src/sim/inspectorCompButtons.js` (the six buttons);
    - page bridge: `src/sim/wasmBridgeComp.js` (the layer switch) and `src/pages/sandbox/sandboxSubatomicToggle.js` (the drawer box);
    - style: `src/styles/inspector-comp.css`, imported from `components.css`.
  - *Mirror.* `wasmBridgeMirror.js` copies composition record k into `atom.comp = { z, n, ne, net, flags }`. It updates the object in place, so nothing is allocated per snapshot, and sets it to null for a v1 snapshot. It also copies:
    - the record's kernel mass into `atom.mass` on every snapshot, because a tickle changes the kernel mass (every existing scene keeps the value `newAtom` gave it);
    - `SimState.subatomic` and `SimState.cmdSeq`.
    - `atom.symbol` stays the load-time page element, because the renderer and other modules index `ELEMENTS[atom.symbol]` and kernel indices 16–20 have no page row. The Inspector card, the bar summary (`inspectorSelection.js`) and the quark canvas take the element from Z instead. `viewKey` includes the composition, so a change re-renders the panel within one 10 Hz tick.
  - *Layer state on the page.* The header field `H.SUBATOMIC = 22` holds `wasm_get_subatomic()` and is written into every snapshot. It decodes as `snap.subatomic`, which is false for a v1 snapshot or a writer from before this task. `VERSION` stays 2.
  - *Display and wording.* The section, titled "Composition", has a stability badge, a nuclide line with the net charge, three cells (p⁺, n⁰, e⁻), each with its count and − / + buttons, and a status line.
    - *Nuclide.* Superscript A, plus ᵐ when the `ISOMER` bit is set, then the symbol of Z. `SYMBOLS` lists all 118 elements and a node test checks it against `composition::SYMBOLS`. Examples: ¹H, ²H, ¹⁴C, ²⁴ᵐNa.
    - *Natural_Mode.* A Natural_Mode atom shows as "H (natural)" or "Na (natural)" when its resolved nuclide is the element's most abundant tabulated isotope and the element is supported. The tooltip says "counted as ¹H". Otherwise the nuclide shows: isotope_ch4's D stored at 2.0 u is ²H, natural Pb is ²⁰⁶Pb, and natural Po is ²¹⁰Po.
    - *Net charge.* "net 0", "net +1", "net −1", written with a true minus sign.
    - *Stability.* One of:
      - "stable";
      - "radioactive · <modes of at least 1 %> · t½ <value> <unit>", for example "radioactive · β⁻ · t½ 12.32 y", "radioactive · β⁺ / EC · t½ 2.6019 y" or "radioactive · IT (γ) · t½ 20.18 ms". The tooltip lists every branch to four significant digits and cites NUBASE2020. Req 5.3 asks for the decay mode as well as the half-life, so the mode is part of the text;
      - "not in the nuclide table", for the `UNTABULATED` bit.
    - *Unsupported_Element (Req 4.2, 23.4).* The tag "Unsupported element (shown as inert)". Its tooltip says the atom has Lennard-Jones (and Coulomb when charged) interactions only, with neon's parameters, forms no bonds, and has an illustrative size.
    - *Atom card.* Mass number, symbol (D or T for ²H and ³H), the isotope name from the element card, "q = <net>", the configuration from e with χ, and the kernel mass to three decimals.
  - *Illustrative_Marker (Req 23.1, 23.4).* `.illustrative-tag` has the orbital label's look: a mono 10 px tag with `role="note"`, `cursor: help`, and the reason in `title` and `aria-label`. It appears in two places:
    - next to the configuration for a d- or f-block ion, or a neutral atom that breaks the Madelung order (Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, La, Ce, Gd, Pt, Au);
    - next to the mass when the `UNTABULATED` bit is set, because the mass is then Z + N u or the β-stability A.
    - *Configuration.* `shellConfig.js::subshellOccupancy` ports `composition::subshell_occupancy`. A node test parses `SUBSHELLS` from the Rust file and compares the two, so the Inspector shows the kernel's occupancy (Req 2.5). The text lists subshells in (n, l) order after a [Ne] to [Rn] core, as the element cards do: Fe²⁺ shows "[Ar] 3d⁴ 4s²" with the tag.
    - *Decay_Clock.* The factor (Req 9.4, 23.3) is not shown, because no Decay_Clock exists yet.
  - *Generated data module.* `scripts/tables/subatomic/emitJs.js` writes `src/data/nuclides.js` (76 lines) from `reference/nuclides.subatomic.v1.json`. `build.js` writes it with the JSON and the include. `check.js` regenerates it in memory and fails on any byte of difference, and `clearstack.spec.js` adds `src/data/nuclides.js` to the `tables` watch paths.
    - *Contents.* `COL` and `NUCLIDES`, one row per entry: `[id, Z, N, isomer, top, halfLife, modes]`. `halfLife` is the source's "<value> <unit>", or null when stable. `modes` is a flat `[mode, branch, …]` list with branches to four significant digits. `top` is 1 for the most abundant ground state of each element, by the NUBASE2020 abundance.
    - *Prettier.* The text is prettier-stable: the mode lists are flat because prettier gives an array of two or more arrays one line per element, and every row fits in 100 columns. `prettier --check` leaves the file unchanged.
  - *Buttons (Req 5.4, 5.5).* Six `<button data-comp-op>` with the accessible names "Remove a proton", "Add a proton", …, "Add an electron". CSS makes each 44 × 44 px, and the keyboard works through the native button.
    - *Press.* `pressComp` sends exactly one `wasmTickle(id, op)`, which goes through `simClient.tickle` to the worker's `tickle`. The page changes nothing, and the next snapshot shows the change. An `ok` while paused shows "Queued: it applies at the next step". The page does not pre-check ops; the kernel decides.
    - *Reasons, by `TICKLE_RESULTS` code:*
      - `noNuclide`: "Not in the nuclide table: ⁴H", naming the target nuclide;
      - `zBelowOne`: "At least one proton";
      - `zAboveMax`: "The nuclide table ends at polonium (Z = 84)";
      - `nNegative` and `neNegative`: "No neutrons (electrons) left to remove";
      - `neOverflow`: "At most 255 electrons";
      - `badSlot`: "This atom is no longer in the simulation";
      - `queueFull`: "Too many changes waiting; try again after the next frame";
      - no worker: "The simulation is not running".
    - *Removed.* The `btnAddNeutron`, `btnRemoveNeutron`, `btnIonizeMinus` and `btnIonizePlus` handlers in `sandboxEventsControls.js` edited the page atom only, which broke Req 5.4, and the next snapshot overwrote the edit. The page's old stability guess (masses 3, 14 and 18 unstable) is gone too.
  - *Layer off.* The composition is always shown, read-only. While the layer is off the buttons are `aria-disabled` but stay focusable, as the toolbar's are (canvas-first-ui 31.2). A tap or a key press sends nothing and puts the reason in the status line: "Composition changes need the subatomic layer (Developer drawer → Subatomic layer)". The same reason is in `title`. With no composition shown (an empty Selection or a v1 snapshot) the reason is "Select an atom in the simulation to change its composition".
  - *Layer switch (decision: added).*
    - *Mid-run behaviour.* `wasm_set_subatomic` calls `composition_api::set_layer`. Turning the layer on only sets `st.subatomic`. Turning it off also drops the queued ops and the frame's events. The setting lasts until the next load or `wasm_init`, and `set_config` leaves it alone. Today the layer only drains the queue, so switching it on mid-run with nothing queued changes no state.
    - *Why frame-stamped.* Once Phase B adds decay, a mid-run switch changes the trajectory from that frame on. So it goes through the frame-stamped Command path on every leg:
      - worker command `subatomic { on }` in `simCoreCompCmds.js`, which returns the new state;
      - `simClient.setSubatomic(on)`, a `send` that returns the seq;
      - `wasmBridgeComp.js::wasmSetSubatomic` and `subatomicOn`, which show the requested state until a snapshot with `cmdSeq` ≥ that seq arrives, so the box does not flick back for a frame;
      - the CLI Commands_File entry `{"atFrame": f, "type": "subatomic", "on": true}`, parsed into `Command::Subatomic` in `bin/qas_sim/commands.rs` and applied with `set_layer`.
    - *Drawer box.* `#chkSubatomic`, "Subatomic layer (this scene)", sits in the drawer's "Quark & nucleon view" section and syncs on every snapshot, so a load unticks it.
    - *Not done here.* `scripts/parity/caseCommands.js` is unchanged. `wasmApply` needs a `subatomic` case, as well as the `tickle` branches noted for task 1.9, in task 1.14 or 1.15.
  - *Audio.* The existing Tool_Channel hooks made this one call. `onCompositionChange` fires after a queued op, and `sandboxAudioTool.js` blips the atom's element: `placeBlip` for an add, `eraseBlip` for a remove. It is silent while audio is off and for an element with no Element_Note.
  - *Tests.*
    - `src/sim/inspectorComp.test.js` (node), 5 tests: symbols and Madelung order against `composition.rs`, superscripts, the row for H, D, Na⁺, ¹⁴C, ³H, ²⁴ᵐNa, ²²Na, ⁴⁰K, Pb²⁺, Po and Cl⁻, the illustrative cases (¹⁵C, Fe²⁺, neutral Cr, Na⁺ exact), and the rejection reasons.
    - `scripts/tables/subatomic/emitJs.test.js` (node), 4 tests: the module equals `emitJs` of the JSON, the rows match their entries, `top` is marked once per element, and the text stays within 150 lines and 100 columns.
    - `src/sim/simCoreCompCmds.test.js`, 2 new tests:
      - a frame-stamped `subatomic` switch on and off around three tickles gives `layerOff`, `true`, `ok`, `false`, `layerOff`. Its state hash equals the layer on from the load with the one accepted tickle, and equals `qas_sim --commands` with the same entries by slot;
      - the snapshot header carries the layer through a switch and a reload, and the page's pending switch works.
    - `src/components/molecules/floating-panel/inspector-composition.test.js` (browser), 6 tests on the shipped markup, with hand-built v2 snapshots mirrored by `stepPhysicsWasm`:
      - the row for H, D, Na⁺, ¹⁴C, ²⁴ᵐNa, unsupported Pb, natural O and ³H;
      - the Fe²⁺ configuration tag;
      - 44 px targets and accessible names;
      - one tickle per press with the right op, by click and by keyboard, with no page-atom change, and the paused note;
      - a rejection's reason, then ²H in the next snapshot;
      - the layer off: composition shown, buttons disabled but focusable, a click or Space sends nothing and explains; a v1 snapshot and an empty Selection.
    - `wasm-kernel/src/bin/qas_sim/commands.rs::subatomic_entries_switch_the_layer_mid_run` checks parsing and malformed entries, that a mid-run switch equals the layer on from the load, and that off drops the queue.
    - Updated: `default-panels.test.js` (the new ids; the fixture atoms carry compositions) and `developer-drawer-shell.test.js` (`chkSubatomic`, and `inspCompRow` in the keep-set).
  - *Kernel and Wasm.* Only the CLI binary changed (`commands.rs`). The kernel library and the vendored Wasm are unchanged (`wasm_kernel_bg.wasm` sha256 `5147199c…`, as after task 1.11), so the Wasm was not rebuilt.
  - *Verification.* Logs are in `.check/subatomic-1.13/`.
    - `scripts/test.js node`: 1167/1167. `scripts/test.js browser`: 222/222.
    - `cargo test --release --features cli`: 531 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1454 s.
    - `capture-start.js --check`: 4946 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `parity-presets.js baseline`: 38 scenes, 0 mismatched. Gate_Tests: 15/15.
    - `check.js` and `scripts/spec.js tables`: OK, with the JSON rebuilt from the cached sources. `scripts/spec.js code lines`, `tests` and `imports`: no new violation; the 16 line-limit violations are the files that already had them. `prettier --check` passes on every changed file.
    - Live check (`.check/subatomic-1.13/live.mjs` on `/sandbox` with the noReload hook, at 1024×768 touch and 1280×800):
      - knallgas_3d with the layer off: a tap on an H atom shows "H (natural)", p 1 n 0 e 1, net 0, stable. The six buttons are 44 × 44 px and `aria-disabled`; a tap sends no tickle and explains why.
      - The drawer switch sends one `subatomic` Command, and the Snapshot header turns the layer on. +n sends one tickle and the next snapshot shows ²H; a second +n shows ³H, "radioactive · β⁻ · t½ 12.32 y"; a third is rejected with "Not in the nuclide table: ⁴H".
      - No page errors. Screenshots: `{1024x768-touch,1280x800}-{inspector-layer-off,inspector-2H,inspector-3H,inspector-rejected,layer-off,drawer-switch,layer-on}.png`.
    - No golden file or manifest cell changed.
  - *Gaps for later tasks.*
    - The canvas draws a transmuted atom by its load-time element, and the molecule classifier names it by that element, because both index the page `ELEMENTS` by symbol and kernel indices 16–20 have no page row.
    - A renderer task should map Z to a drawable element, or to an Unsupported_Fallback look, before the Radioactive_Source makes transmutation common.
    - Today only the drawer switch or a layer-on scene can transmute an atom, so no existing scene shows this.

### 10. Radiation toolbar, tools, and rendering (Req 17, 18)

- `toolbarContexts.js::CONTEXTS` appends `{ key: 'radiation', label: 'Radiation', tint: <checked ≥3:1>, items: ['photon','electron','source','geiger','spectrometer'] }`; each Tool belongs to the Radiation context. The Irradiate action is a control in that context acting on the Selection.
- Tool modules under `src/pages/sandbox/` in the field-router style (`sandboxFieldRadiation*.js`): Photon_Source (wavelength picker → `emitPhoton`), Electron_Gun (energy → `emitElectron`), Radioactive_Source (Nuclide picker → `source`/`tickle`), Geiger_Counter (region count), Spectrometer (opens Spectrum_Readout). Two-finger Camera gestures, Tool_Chip, and Mode_Chip rules inherited from canvas-first-ui.
- Rendering: a Radiation_Particle pass (`src/sim/rendererParticles.js`) draws particle sprites from the Snapshot. The Track_Renderer (Component 19) draws the fading Ionisation_Tracks behind them and the Photon_Rays, and `src/sim/particlePalette.js` maps photon energy to colour (Component 19). No main-thread kernel calls.
- Revision at checkpoint 2: the Neutron_Source (Component 18) joins the Radiation context's items as `neutron`, and the Cloud_Chamber_View toggle (Component 19) is a control in the same context.

### 11. Audio (Req 19)

- `audioChannels.js::CHANNELS` gains `geiger: channel('events', <level>)`; `CHANNEL_NAMES`, `MIX_DEFAULTS`, `CALM_CAPS`, and the migration follow automatically. A `src/utils/audioGeiger.js` plays one click per detected particle (voice-budgeted), and the Excitation emission lines play as Element_Note-scaled tones. Soft_Start, master fader, Calm_Preset, and the voice budget all apply (Req 19.4, 19.5).

### 12. Scenes, catalog, gallery (Req 20)

- New `subatomic: true` scenes in `scenes.rs`: `tritium_decay` (T → ³He + e⁻ + ν̄), `decay_chain` (α, β⁻, β⁺ emitters), `flame_sodium` (and the knallgas flash with the flag on), `xray_tube` (electron beam onto a target), plus small demo scenes per tool. Each gets an `experimentCatalogSubatomic.js` entry and a Lab_Gallery card.
- Golden: `capture-start.js --check --add-new` appends the new cells; existing cells unchanged. Parity: `parity-presets.js` and `scripts/parity/experiments.js` pick up new scenes from `--list-scenes`.
- As built (task 1.14):
  - *The demo scene.* `atom_builder` is the last `SCENES` entry in `wasm-kernel/src/scenes.rs` and the first with `subatomic: true`. It is Explicit geometry in the nacl_water box (2000 × 1200 × 400 pm, walls, pad 75 pm), 298 K, γ 0.05, no ignition, 7 atoms in slot order: an H₂ molecule (slots 0, 1), a lone H (2), a deuterium (3), a tritium (4), and a Na⁺–Cl⁻ pair (5, 6).
    - *Isotopes.* D and T are H atoms stored at their AME2020 masses to 1e-6 u (2.014102 and 3.016049 u). `init_natural` resolves them to ²H and ³H in Natural_Mode, so the load needs no SMILES label and keeps its stored mass. Na⁺ (e = 10) and Cl⁻ (e = 18) keep their integer charges through `load_nets`.
    - *Bonds.* Both bonds are seeded at the pair-table values (H–H 432 kJ/mol, 74 pm, α 1.942; Na–Cl as mol_nacl), so no Morse override is stored.
    - *What it is for.* ²H + p gives ³He⁺, ³H + p gives ⁴He⁺, +n turns ¹H into ²H, +e neutralises Na⁺ and −e neutralises Cl⁻. ¹H + p would be ²He, which is not tabulated, so the demo uses deuterium for "an H becomes He".
    - *Tests.* `wasm-kernel/tests/atom_builder.rs` has 2 tests. The first checks that the scene loads with the layer on under all 66 presets and that the load is as designed: nuclides, e, net charge, Natural_Mode, the radioactive bit on ³H only, and no Morse seed. The second applies five ops and one rejection under `baseline` and `legacy-40a8639`, checks the resulting nuclides, element indices (He = 16) and charges, then runs 300 finite frames.
  - *Catalog and gallery (Req 20.1).* `src/data/experimentCatalogSubatomic.js` exports `SUBATOMIC_EXPERIMENTS` and `SUBATOMIC_CATEGORY`, and `experimentCatalog.js` appends them last.
    - *Entry.* Layman_Title "Build atoms from protons and neutrons", category "Atoms & nuclei", equation ²H + p⁺ → ³He⁺, ΔH 0, and tags subatomic, isotopes, ions and nuclear. It has no trigger and no `expected_products`: the ops are the user's.
    - *Category (decision: added).* The category is new. It sits in `LAB_CATEGORIES` after Molecules and before Validation, and its glyph is Lucide `atom` (`category-atoms-nuclei` in `src/utils/uiIconsGallery.js`; the generated, git-ignored `src/icons.json` gained only that key). Molecules would have mislabelled a scene of single atoms, and the Phase B to D scenes join this category.
    - *Mirroring.* The Scene_Catalog exists only in `scenes.rs`, and the JS catalog is display metadata, as for every earlier scene. Gates P1 and P2 check both directions, and P3 and P4 run the scene: 39 scenes.
    - *Tests.* `src/data/experimentCatalogSubatomic.test.js` checks that the split holds exactly the `subatomic: true` scenes of `scenes.rs` in catalog order, that every entry is complete and is in `EXPERIMENT_CATALOG` once, and the category order and glyph.
  - *Preset (decision: none).* No `{ name, subatomic: true, ..BASELINE }` preset is added; the scene flag is enough.
    - *Why.* With nothing in the layer yet but the composition drain, such a preset would be `baseline` with the flag on. It would add 39 × 2 manifest cells that equal the `baseline` cells and a preset-menu entry that does what the drawer switch already does.
    - *When to add one.* The first preset should come with the first layer parameter a scene needs, such as a Decay_Clock default (Phase B). Req 1.1's preset path is already tested with an in-test preset (`subatomic_flag.rs`).
  - *Golden_Test (decision: not extended).* The Golden_Test manifest (`tests/golden/manifest.json`) holds the 8 physics-platform-buildout scenes under `legacy-40a8639`. None of the 30 scenes added since was put in it, and Req 1.3 fixes it to the files recorded before this feature. The scene's golden baselines are its Start_Hash_Manifest cells (Req 20.3).
  - *Start hashes (Req 1.7, 20.3).*
    - *Before the change.* `capture-start.js --check` gave 4946 identical, 62 `baseline` cells within `allowed_changes`, and 8 load rejections unchanged.
    - *`--check --add-new`.* The same 4946 / 62 / 8, then 132 cells added (atom_builder × 66 presets × 2 seeds) and no load rejection. The manifest went from 5008 to 5140 cells. Its first 5008 cells, `rejected` and `allowed_changes` are byte-identical, and only `scenes` and `notes` gained an entry.
    - *After.* `--check` gave 5078 identical (4946 + 132), 62 within `allowed_changes`, and 8 load rejections unchanged.
  - *Tests that assumed every scene is off.* These needed edits for the first opted-in scene:
    - `subatomic_flag.rs`: the opted-in scenes are exactly `OPTED_IN = ["atom_builder"]`, the other 38 are off, and each scene loads with its own flag.
    - `subatomic_inactive.rs`: Property 1 replays the cells of the scenes that predate the feature (`predates`), so the sample is the same 280 cells.
      - The new `opted_in_scene_cells_are_new_cells` checks that every opted-in scene is in the manifest, after every older scene, with one cell or one rejection per preset and seed axis, and none in `allowed_changes`.
      - The plasma probe builds its state with the new `layer_off.rs::build_with_layer`, because its proptest picks any catalog scene.
    - `inactive_models.rs` (realism Property 2): `start_scene` skips opted-in scenes. Their cells were recorded after the 5.27 fold, under the folded `baseline`, so `baseline-pre-b` has no hash to reproduce for them. `start_hashes.rs` replays them.
    - `composition_model.rs`: the layer-off load is now the scene's own flag.
  - *CLI change.* The `CE` line prints dE with `{:e}`, the shortest form that reads back to the same f64 (`NaN` for an electron op), in place of `{:.6e}`, so the parity scripts compare it bit for bit. It is layer-on output only: no golden file or manifest cell carries `CE` lines.
  - *Parity scripts (Req 5.6, 6.5, 20.4, 20.5).*
    - *Modules.* `scripts/parity/composition.js` holds the op script, the `qas_sim` readers, `wasmCompRun` and the bitwise row comparison (NaN equals NaN, −0 differs from 0). `scripts/parity/compareComp.js` compares one leg with the CLI.
    - *The op script.* It has 8 ops at fixed fractions of the run: at 1/8 ²H + p, 2/8 ¹H + n, 3/8 Na⁺ + e, 4/8 Cl⁻ − e, 5/8 ³H + p, 6/8 H − e, and at 7/8 the ²H − n and a rejected ¹H − p (`zBelowOne`). On another scene the slots are taken modulo the atom count. On atom_builder it gives 7 Composition_Events and 1 rejection.
    - *`parity-presets.js`.* The Wasm_Build runs first. When the scene loads with the layer on (its flag or the preset's), both builds run the script by slot. The per-atom Z, N, e, net charge and Unsupported_Element marker (the `--atoms` columns against `get_composition`), every event (`CE` lines against `wasm_comp_events`) and the rejections (`[tickle]` lines against the `wasm_tickle` codes) must then match as well as the hash. A layer-off scene runs exactly as before. The summary line adds `layer-on=<n>`.
    - *`experiments.js` (deviation).* It covers the Phase A and Subatomic_Layer catalog entries, not `--list-scenes`. The worker child moved to `scripts/parity/experimentsWorker.js`. A layer-on entry sends the script as `tickle` Commands by atom id and a `compEvents` read stamped at every frame. Its final composition comes from the last Snapshot through the page mirror (`atom.comp`), which is Req 5.6's "final Snapshot". The new `comp` column compares it with the CLI.
    - *Worker read.* `compEvents` (`simCoreCompCmds.js`, in `READS`) returns `wasm_comp_events()`. Stamped at frame k, it returns the events of the step to frame k.
  - *Product_Counts naming (found by `experiments.js`).* After the script, the three products disagreed: the CLI counted `He:2`, the worker `?:2`, and the SimState mirror `H:2`.
    - *Worker.* `simCoreReads.js::products` now names atoms with `KERNEL_SYMBOLS`, the kernel's 21 `EL_SYMS` (`elementTable.test.js` pins it). The 16-element `EL_SYMBOLS` are unchanged.
    - *Harness mirror.* `compareComp.js::mirrorSymbol` names a mirrored atom by its composition Z, and an Unsupported_Element by its Ne host row (D4), as `molecules.rs` does.
    - *Layer off.* Every name is unchanged.
  - *Parity cases (carried over from tasks 1.9 and 1.13).*
    - *`caseCommands.js`.* It has `tickle` (CLI and Wasm_Build by slot, worker `{ id, op }` by id) and `subatomic` (`on`) branches in `cliCommand`, `workerCommand` and `wasmApply`.
    - *Generator.* `scripts/parity/compArb.js` makes up to 4 ops on atoms active at load. With probability ½ it adds a layer switch on at the first op's frame, and sometimes a switch off later.
    - *Legs.* The Wasm leg returns each command's reply. The CLI leg returns its `[tickle]` rejections.
    - *Property 3 test.* `experiments.test.js` mixes these commands into its cases and checks `compareComp.js::compReplyMismatch`: the worker's reply equals the reason name for the Wasm_Build code, and the CLI's rejections equal the Wasm_Build's.
    - *Left to task 1.15.* The three-leg bitwise check of the composition rows and events in a property test is task 1.15's Property 6.
  - *Drawing a transmuted atom by Z.* `src/sim/atomDraw.js` holds the rule. An atom draws as the element of its Snapshot composition Z when that is not its page symbol's element, and as its page symbol otherwise.
    - *Why this rule and not `SimState.subatomic`.* Only a Composition_API op, which needs the layer on, can change Z. So in every layer-off scene the helpers return the same `ELEMENTS` record object, label, mass and charge as before. After a mid-run switch-off the kernel atom is still what it became (`derive` set its element), so it keeps drawing by Z.
    - *Label changes, layer on only.* The mass label is the mass number Z + N; ²D and ³T come from N; and an integer page charge shows as the net charge Z − e. A fixed partial charge such as water's −0.66 keeps its label.
    - *Where it applies.*
      - `rendererAtoms` (body colour and size), `rendererAtomLabels`, `rendererCloudLabels` (text and Z), `rendererFrame` (far-LOD dot), `rendererAtomPass` (fog), `rendererSizeRing`, `rendererOverlay` and `rendererSelection` (hull radius), `rendererBonds` (Δχ), `rendererEffects` and `rendererLabels`;
      - the molecule classifier, through `asDrawn` in `moleculeDetector.js` and `inspectorPanel.js`, which returns the same array when nothing changed. A lone He reads "Helium Ion (He⁺)" or "Helium Atom";
      - the Inspector card name: Helium-3.
    - *Page records.* `src/data/elementsDisplay.js` gives He, Li, Be, B and Ne `DISPLAY_ELEMENTS` records: Z, name, CIAAW standard weight, stable isotopes, ground-state configuration and Pauling χ are physical; colour, glow and radius are display values in the style of the 16 records; `maxBonds` is 0.
      - They are not in `ELEMENTS`, so the Element_Palette, the periodic-table picker, the spawn list, the kernel element table and the audio tables keep their 16 elements (task 1.4).
      - A Z past them, an Unsupported_Element such as Al or Pb, gets `fallbackElement`: grey `#94a3b8`, a 40 pm radius, and the `unsupported` marker.
    - *Splat.* `splatScene.js` takes the element from the composition Z when the Snapshot carries one (`splatElementOfZ`). It agrees with the kernel index for every supported atom. He to Ne and Unsupported_Elements have no Orbital_Fit and keep the existing fallback, no cloud: with the clouds on, such an atom shows its Nucleus_Marker and its label only.
    - *Tests.* `src/sim/atomDraw.test.js` has 3 tests:
      - for each of the 16 elements, layer on and off, the same record, symbol and splat element; with the layer off, the same `drawAtom` canvas calls with and without the composition;
      - a transmuted ³He⁺ is drawn, labelled and stroked as He, with "+1"; Na + p gives the Mg record; Al gets the fallback; D, T and H⁺ labels; and the classifier names;
      - the display records exist and are not in `ELEMENTS`.
      - `splatScene.test.js` adds the Z choice (O kept, O → F, Al → none).
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`, because the catalog grew: `wasm_kernel_bg.wasm` sha256 `575bcf30…`, up from `5147199c…`. It is uncommitted and has no new export.
  - *Verification.* Logs are in `.check/subatomic-1.14/`.
    - `cargo test --release --features cli`: 534 passed, 0 failed, 19 ignored. `start_hashes.rs` took 1465 s over the 5140 cells. The `subatomic_inactive` default sample is 280 of 5140 cells, and atom_builder has its 132 new cells.
    - `parity-presets.js baseline`: 39 scenes, 0 mismatched, layer-on 1. atom_builder has 7 atoms, 7 events and 1 rejection. `parity-presets.js --all --scenes atom_builder`: 66 presets, 0 mismatched.
    - `experiments.js`: 15 experiments (14 Phase A and atom_builder), 0 mismatched.
    - Gate_Tests: 15/15, with P1 to P4 over 39 scenes.
    - `scripts/test.js node`: 1179/1179. `scripts/test.js browser`: 222/222.
    - `scripts/spec.js code lines`, `tests` and `imports`: the same 15 and 1 violations as after task 1.13, all in files this task did not touch. Every changed JS file is at most 150 lines (test files at most 300), and `prettier --check` passes on all 44 changed JS files.
    - Live check (`.check/subatomic-1.14/live.mjs` on `/sandbox` with the noReload hook, at 1024×768 touch and 1280×800):
      - knallgas_3d (layer off): all 192 atoms draw from their own record with their old label, mass and charge, and the canvas text is H and O, with the clouds on and off;
      - the Lab_Gallery shows the "Atoms & nuclei" group with the card, and a tap loads atom_builder with the layer on;
      - selecting the deuterium and pressing + proton gives ³He in the Inspector ("Helium-3", net +1). The canvas draws the atom in the He colour and labels it "He +1" (with the clouds off, mass number 3), the cloud overlay labels it He, and the molecule label reads "Helium Ion". The page atom's symbol is still H;
      - no page errors.
    - Screenshots: `{1024x768-touch,1280x800}-{layer-off-knallgas_3d-clouds-on,layer-off-knallgas_3d-clouds-off,lab-gallery-atoms-nuclei,atom-builder-loaded,inspector-3He,he-clouds-on,he-clouds-off}.png`.
  - *Observed in 1.14, fixed at checkpoint 2.* The experiment HUD could show the previous scene's product rows.
    - *The race.* `loadClassicExperiment` set `activeExperiment` before the `await` and `activeExperimentSpec` after it, so `checkAndRunActivatedReactions` polled the old spec under the new id in between. A scene without `expected_products` then never cleared the rows: atom_builder loaded after knallgas_3d showed "H2O 0/32".
    - *Fix (checkpoint 2).* `src/sim/experiments.js` now sets `activeExperimentSpec = null` together with `activeExperiment`, before the `await`, and calls `updateProductHud()`, so the old rows disappear at once and the watcher has no spec to poll until the new one is set. `src/components/organisms/lab-gallery/lab-gallery-hud.test.js` loads knallgas_3d then atom_builder (and back) through the real kernel while polling the watcher during each load; it fails on the old loader with the two H2O rows.
- As built (task 1.15):
  - *Files.*
    - Property 6 is the second test in `scripts/parity/experiments.test.js`.
    - The case generators moved out of that file into `scripts/parity/caseArb.js`, which adds `compCaseArb`. `compArb.js` adds `layerOnCommands`.
    - `compareComp.js` adds `cliCompBlock`, `snapRows` and `legsCompMismatch`, with unit tests in `scripts/parity/compareComp.test.js`.
    - The three legs (`caseLegs.js`, `caseLegWasm.js`, `caseLegWorker.js`) now also return the final composition and every Composition_Event. `cli.js::run` returns each output stream on its own.
    - Property 7 is `wasm-kernel/tests/subatomic_parity.rs`.
    - The CLI gains `--comp` (`bin/qas_sim/args.rs`, `single.rs`, `output.rs::print_comp`, `matrix/run.rs`).
    - The kernel library and the Wasm_Build are unchanged (`wasm_kernel_bg.wasm` sha256 `575bcf30…`, as after task 1.14), so the Wasm was not rebuilt.
  - *CLI `--comp` (decision: added).*
    - *Why.* Property 6 compares the Snapshot flags, and the CLI printed none. Its `--atoms` composition columns also appear only while the layer is on, so after a mid-run switch-off the CLI showed no composition at all.
    - *Output.* After the last frame, one `COMP\tslot\tz\tn\tne\tnet\tflags` stderr line per active atom in slot order, after the molecules line and before `HASH`, with the layer on or off.
    - *Values.* They come from `composition::snapshot_row`, the rows `get_composition` returns, printed with f64 `Display`, which reads back to the same bits (−0 prints as `-0`).
    - *Unchanged.* No existing line changes, and Matrix_Cells do not print it.
    - *Alternative rejected.* A seventh `--atoms` column would still be missing after a switch-off, and it would change the layer-on `A` line that `single.rs` pins.
  - *Property 6 as built (`compCaseArb`).*
    - *Scenes.* `fc.oneof` with cross-shrinking picks atom_builder half the time and one of the 38 other scenes otherwise, so the scene shrinks toward atom_builder. Each case also draws a seed (or the catalog seed), an accepted preset (or the default), the armed ignition, and a frame count by scene size: up to 300 frames for ≤ 64 atoms, 60 for ≤ 256, 8 above.
    - *Commands.* `layerOnCommands` gives 1 to 8 `tickle` ops, any of the six on any atom active at load. A switch on comes at or before the first op's frame, so the other scenes turn the layer on mid-run; on atom_builder it is a no-op. A quarter of the cases add a switch off at or after the first op. Up to 2 trap or impulse gestures from `trapArb.js` are mixed in.
    - *Why a quarter.* `fc.option` adds the switch off in four fifths of draws. Most later ops were then `layerOff`: a first run of 32 cases, with `fc.option` and up to 6 ops, gave 30 Composition_Events against 65 rejections. With the quarter and up to 8 ops a run gave 71 events and 67 rejections.
    - *Case count and runtime.* 32 runs, the Testing Strategy's count for binary-spawning parity and Property 3's. They took 14.2 s run alone and 19.3 s inside `scripts/test.js node`, where Property 3 took 20.6 s. Each run reports its count in a test diagnostic, for example "32 runs (17 atom_builder) in 19.3 s, 70 Composition_Events, 69 rejected ops".
  - *What Property 6 compares, bit for bit.*
    - The state hash of the CLI, the Wasm_Build, the Sim_Worker, and a second Wasm_Build run.
    - The final `[slot, z, n, ne, net, flags]` rows, with bit 0 of the flags being the Unsupported_Element marker. They come from `qas_sim --comp`, from `get_composition`, and from the mirrored final Snapshot (`atom.comp`, mapped from load index to slot). The test also checks that the mirrored Snapshot is the frame-N one.
    - Every Composition_Event row, dE included. The sources are the CE lines, `wasm_comp_events` after each step, and a worker `compEvents` read stamped at each frame. Rows compare as bits except that NaN equals NaN: the CLI text cannot carry a NaN payload, and JS does not keep NaN bits through `postMessage`. −0 differs from 0.
    - The rejection codes (`compReplyMismatch`): each worker reply is the reason name of the Wasm_Build code, and the CLI's `[tickle]` lines are the ops the Wasm_Build rejected. The second Wasm_Build run must give the same replies, and no command may apply off its frame.
  - *The second Wasm_Build run (Property 7, Wasm half).*
    - *What it tests.* The test process runs the Wasm leg again on its own module instance, which has already run the scene table and every earlier case. A composition, queue or event buffer that survived `wasm_init` or a scene load would show up here.
    - *Harness change.* `wasm_init` keeps the active preset, so `wasmLeg` now selects the case's preset, or the default, after it. Without this, a repeat would inherit an earlier case's preset.
  - *Harness fixes, made before any failure was seen.*
    - *Read order.* The worker leg sends its `compEvents` reads before the case commands. Due requests apply in arrival order, and a `subatomic` off stamped at frame k drops the events of the step to k, which the CLI has already printed. A read sent after the switch would miss them.
    - *Separate streams.* `qas_sim` writes stdout and stderr through 8 KiB `BufWriter`s, and `run` merged them, so past 8 KiB of output a stdout block could land inside a stderr line. The CLI leg now parses stderr alone, where `HASH`, the molecules line, `[tickle]`, `COMP` and `CE` all go. `childLeg` reads `RESULT` from stdout alone. `--events` on 300-frame runs made stderr long enough for this to matter.
  - *Property 7 as built (`subatomic_parity.rs`, proptest).*
    - *Generator.* A `Raw` holds independent draws: scene half, scene, preset (any of the 66, or none for the `qas_sim` default), seed, switch off, up to 8 ops as (frame, atom, op), switch on, and frames from 1 to 300. `build` turns them into a `Case` with the same rules as Property 6.
    - *In-process.* `two_in_process_runs_are_bit_identical`, 100 cases. It replays each case twice the way `single.rs` runs it: load, the load-time electrostatics check, `refresh_obs`, then per frame the due commands and `step_frame_inner`. It compares the bits of every active atom column, the element ids, `st.comp`, the Snapshot rows, every frame's events, the queue, `comp_stats`, External_Work, the Observables, the frame count and the hash.
    - *CLI.* `two_cli_runs_are_byte_identical`, 32 cases. It runs `qas_sim --atoms --events --comp --state-hash --no-timing --commands` twice and compares exit status, stdout and stderr byte for byte. It also checks the CLI against the in-process replay: the hash, the `COMP` lines, the `CE` lines (dE in `{:e}`) and the `[tickle]` lines. A preset that rejects the scene's box must be rejected the same way by both runs and the replay.
    - *Generator checks.* `cases_cover_the_builder_and_a_mid_run_switch` and `generated_cases_apply_and_reject_ops_on_both_halves`. Over 64 deterministic draws the second found 22 atom_builder and 22 other-scene cases with events, 106 events and 141 rejections.
    - *Runtime.* Run alone, the in-process property takes about 14 s and the CLI property 3 s. The whole test binary takes 11 to 12 s on 12 cores.
  - *Shrinking (checked with injected faults).*
    - *JS.* `.check/subatomic-1.15/shrinkCheck.mjs` clears the radioactive bit of explicit-N atoms in the worker rows. The failure shrank in 19 property runs (5.9 s) to atom_builder, 1 frame, `[{atFrame 0, subatomic on}, {atFrame 0, tickle slot 3 +n}]`: ²H + n gives ³H.
    - *Rust, first version.* A temporary assertion against any event to Z = 2 shrank only to 141 frames and two ops. The draws were mapped with modulo, so a shorter run moved an op behind the switch off, and proptest shrinks each tuple element once, in order.
    - *Rust, fix.* Every index and frame is now a draw in 0…1023 scaled to its range, so a smaller draw never maps to a later frame, slot or scene. The switch off and the ops come before the frame count in the tuple. The same fault then shrank to atom_builder, 1 frame, one `+p` on slot 3. The assertion and its regression file were removed.
    - *Failure messages.* Each prints the built case and the first difference: a leg, part and row, with both rows. Property 3 keeps `endOnFailure: true`; Property 6 shrinks.
  - *Mismatches found.* None. Every run of both properties had all legs equal. No composition state needed a reset beyond the `State::new()` that every scene load and `wasm_init` already does.
  - *Deviations.*
    - Properties 6 and 7 do not cover the Decay_Log and the Radiation_Particle buffer named in their text, because neither exists yet. The Phase B tasks add them to the CLI output, to the three legs (the hex-encoded `comp` and `events` hand-off is the pattern) and to the in-process replay.
    - Property 6 and the CLI half of Property 7 run 32 cases, the Testing Strategy's count for binary-spawning parity, rather than the 100 of the Correctness Properties preamble. The in-process half runs 100.
    - The Property 3 generator moved to `caseArb.js` with its draw order kept, so a `QAS_P3_SEED` gives the same cases.
    - The Property 6 and 7 tests sit in the two files the task names. The `compareComp.js` and `layerOnCommands` unit tests went into a new `compareComp.test.js` so that `compArb.test.js` keeps its size.
  - *Verification.* Logs are in `.check/subatomic-1.15/`.
    - `cargo test --release --features cli`: 540 passed, 0 failed, 19 ignored. That is 534 after task 1.14, plus the 4 `subatomic_parity.rs` tests and the 2 new CLI unit tests (`comp_is_off_unless_flag_given`, `comp_prints_the_final_snapshot_composition`). `start_hashes.rs` took 1478 s.
    - `scripts/test.js node`: 1182/1182. `scripts/test.js browser`: 222/222.
    - `parity-presets.js baseline`: 39 scenes, 0 mismatched, layer-on 1 (atom_builder: 7 atoms, 7 events, 1 rejection).
    - Gate_Tests: 15/15.
    - `capture-start.js --check`: 5078 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged.
    - `scripts/spec.js code lines`, `tests` and `imports`: the same 15 and 1 violations as after task 1.14, all in files this task did not touch. Every changed JS file is at most 150 lines, and `prettier --check` passes on all of them.
    - No golden file or manifest cell changed.

### 13. Validation registration (Req 22)

New registry files `scripts/validate/tests/subA.js`…`subD.js` (split into modules when one passes the File_Size_Gate at a checkpoint) registered in `scripts/validate/registry.js`, reporting per-seed metric, reference, band, and pass. Targets: half-life fit, the iodine-128 activation half-life (Req 33.6), Moseley Kα trend, hydrogen Balmer lines, photoelectric threshold, Compton shift, 511 keV annihilation. The 15 Gate_Tests stay green.

### 14. Two-tier Nuclide_Table and unbound nuclides (Req 26, 27)

**Full_Tier contents.** Every NUBASE2020 ground state (Z 0–118, 3558 rows) and every NUBASE2020 isomer row (i = 1–6 with an isomer letter) whose half-life is at least 1 ms or that is stable (821 rows): 4379 entries. Each entry has:

- *Mass.* The AME2020 atomic mass in u with its uncertainty (an isomer adds E_exc/(u c²)).
- *Half-life.* The NUBASE2020 half-life as the source's decimal string, its unit and uncertainty, and the value in seconds. It is flagged `estimated` (`#`), `limit` (`<`, `>`, `~`) or `none`.
- *Abundance.* The isotopic abundance.
- *Modes.* Each mode has its kind, its branch (a decimal string with uncertainty, flagged `unknown` for `?` and `approx` for `~`), its daughter's (Z, N), and its Q-value with uncertainty. Q_β⁻ and Q_EC come from AME2020 `mass_1`, Q_α from `rct1`, and S_n and S_p from `rct2_1`, a new cached file. Every other mode's Q is computed from the AME2020 masses, the same way the kernel computes it.
- *Flags.* `unbound` for the Particle_Unbound_Nuclides (below), `estimated_mass`, and the index of the Detailed_Tier row when there is one.
- *Sources.* One top-level `sources` block (the five AMDC files with URL, retrieval date and SHA-256, as task 1.4's manifest has) and no per-entry provenance object, which would multiply the file size by about ten.

**Particle_Unbound_Nuclides.** The build flags a ground state `unbound` when its half-life field is `p-unst`, or when it has no measured half-life or one below 1 ns and every listed mode (measured or `?`) is direct n, 2n, 3n, 4n, p, 2p or 3p emission. NUBASE2020 gives 108 such ground states: ³Li, ⁴H, ⁴Li, ⁵H, ⁵He, ⁵Li, ⁵Be, ⁶H, ⁶Be, … ¹⁶⁸Au. Their list is part of the JSON, so `check.js` reports any change to it.

- *Not unbound.* The long-lived proton emitters (¹⁰⁵Sb at 1.12 s, ¹⁴⁷Tm at 580 ms, and the like) are not flagged. They are ordinary radioactive entries whose modes include p.
- *Outside the listed range.* A (Z, N) outside the listed range of Z is also unbound (Req 27.1). The kernel tests this with the per-Z N range of the Full_Tier. The range has no gaps: the listed ground states of each Z form one contiguous run of N.

**Committed files and sizes** (measured on a prototype encoding of the cached sources; tasks 11.1 and 11.3 re-measure and record them). The last column holds the caps that applied through checkpoint 12; the size policy below replaces them.

| File | Contents | Measured | Former cap (retired by OD18) |
| --- | --- | --- | --- |
| `reference/nuclides.full.v1.json` | Full_Tier source, one entry per line for reviewable diffs | 0.47–0.66 MB (by Q-value text length) | ≤ 700 KB |
| `wasm-kernel/src/tables/nuclides_full.bin` | Kernel copy, little-endian | 163,046 B | ≤ 176 KiB |
| `wasm-kernel/src/tables/nuclides_full.inc` | Generated header: counts, record layout version, per-Z offsets and N ranges, citation, blob SHA-256 | about 3 KB | |
| `src/data/nuclidesFull.json` | Nuclide_Page_Data | 158 KB, 33 KB gzip | ≤ 192 KB, ≤ 48 KB gzip |
| Wasm_Build growth | 432,795 B → about 598 KB (+38 %); gzip 164,895 B → about 228 KB | +163 KB, +63 KB gzip | ≤ 192 KiB, ≤ 72 KiB gzip |

**Size policy (Req 7.7, 26.5, 26.6; D21, OD18; after checkpoint 12).** After task 11.4 the Wasm_Build's gzip growth was +71,583 B of the 72 KiB (73,728 B) cap, which left 2,145 B. Phase B adds the Decay_Engine, the Particle_System, capture and the Ionization_Table (about 63 KB of data, Component 17). The maintainer retired the caps for this experimental feature and accepts a longer first load.

- *Size_Record.* From checkpoint 4 on, each checkpoint writes one table in its as-built notes. Each row gives an item, its size in bytes, its gzip size, and the growth of both since the previous checkpoint. The rows are:
  - the Wasm_Build (`src/vendor/wasm-kernel/wasm_kernel_bg.wasm`, with its sha256 prefix);
  - each Reference_Table kernel copy: `nuclides_full.bin`, then the includes of the Ionization_Table, the Capture_Table, the stopping-power table, the Spectral_Table and the Xray_Table as they are added;
  - each page copy and Lazy_Page_Data file: `src/data/nuclidesFull.json`, then `src/data/ionization.js` and `src/data/stopping.js`;
  - the committed Full_Tier JSON source, `reference/nuclides.full.v1.json`;
  - the two totals the Size_Ceilings apply to.
  - *How gzip is measured.* `gzip -9` for the Wasm_Build, and Node's `zlib.gzipSync` at its default level for the tables and page data, as tasks 11.1–11.4 measured, so the records stay comparable.
  - *Baseline.* Checkpoint 12's sizes (Component 20, "As built (checkpoint 12)"): the Wasm_Build 560,769 B and 236,478 B gzip, `nuclides_full.bin` 163,280 B and 67,276 B gzip, `src/data/nuclidesFull.json` 183,757 B and 36,759 B gzip, and the JSON source 667,258 B.
  - *Between checkpoints.* A task that rebuilds the Wasm or regenerates a table records its sizes and the growth in its as-built notes, and goes on.
- *Size_Ceilings (soft).* The defaults are 2 MiB (2,097,152 B) gzip for the Wasm_Build and 2 MiB gzip for the total of the Lazy_Page_Data. The maintainer can change them by editing this paragraph and OD18. A measurement above a ceiling is a flag in the Size_Record and in the checkpoint report that names the item, its size and the ceiling. It fails no task, test or checkpoint (Req 26.6).
  - *Why 2 MiB.* At the baseline the Wasm_Build is about 11 % of its ceiling and the Lazy_Page_Data about 2 %. The ceilings sit far above the growth Phase B–D are expected to add. They are there to catch an accident, such as an uncompressed table, a debug build or a table compiled in twice.
- *What stays.* Large page data stays lazily loaded (Req 26.7), because that keeps it off the first paint. The kernel keeps reading its tables in place without a copy (`include_bytes!`, "Kernel encoding" below), so a larger table costs no load-time copy or allocation, and the CLI and the Wasm read the same bytes.
- *Choices made for the former caps.* The blob's column layout (task 11.1) stays, because it also compresses better than interleaved records. The page data still leaves out the half-life uncertainty column `halfLifeUncText`, which cost about 26 KB (210 KB against 183,757 B in task 11.1). The new policy allows restoring it, but no task plans to.
- *Hosting (deferred).* Serving the files with compressed transfer and cache headers belongs to deployment (Future Work, "Deferred note: hosting"). The gzip column of the Size_Record is the transfer size a compressed host would send.

**Kernel encoding.**

- *Nuclide record (24 B).* `z u8, n u8, isomer u8, n_modes u8, flags u16, first_mode u16, half_life_s f32, abundance f32, mass_u f64`. `f32` keeps the half-life well inside its stated uncertainty, since NUBASE2020 gives at most 6 significant digits. The mass stays `f64`, so the kernel's Q-values and separation energies equal the JSON's to the last bit.
- *Mode record (8 B).* `kind u8, flags u8, cluster_z u8, cluster_a u8, branch f32`. The daughter follows from the kind, so it is not stored.
- *Layout.* Records are sorted by (Z, N, isomer), with a per-Z offset table for a binary search.
- *Accessors.* `physics::nuclides::full` reads fields with `from_le_bytes` on the `include_bytes!` slice. It allocates nothing and copies nothing, and CLI and Wasm read the same bytes.
- *Q-values.* The kernel computes each mode's Q from the record masses, so energy closure is exact by construction. `check.js` asserts that these Q-values equal the JSON's AME2020 Q-values within 1 eV plus the tabulated uncertainty.

**Lookup and precedence (D13).**

- *One index space.* `Composition.nuclide` becomes a Full_Tier row index (u16; 4379 rows). `nuclides::detailed(k)` returns the Detailed_Tier row of Full_Tier row k when one exists, and every value of such a Nuclide comes from it.
- *Natural_Mode.* `natural_nuclide(Z, mass)` searches the Detailed_Tier first, exactly as built in task 1.6, and falls back to the Full_Tier only for a Z with no Detailed_Tier entry.
  - *What stays the same.* Every catalog atom resolves as before, including natural Br (⁷⁹Br, not ⁸⁰Br) and atom_builder's ³H.
  - *What changes.* Unsupported_Elements now find their most abundant isotope, so natural Pb becomes ²⁰⁸Pb (was ²⁰⁶Pb) and Po's longest-lived isotope ²⁰⁹Po (was ²¹⁰Po). No catalog scene has such an atom (`tests/catalog_smiles.rs`), so only `composition_model.rs` pins change.
- *Validation.* `apply_op` and `tickle` accept a nucleon op whose (Z, N) has a Full_Tier ground state that is not `unbound` (Req 26.10). `max_z()` becomes 118.
- *Snapshot flags.* `RADIOACTIVE` follows the Full_Tier. `UNTABULATED` is set only for a (Z, N) that is in neither tier, which from Phase B on lasts no longer than one frame boundary. A new bit, 32 `ESTIMATED`, marks an estimated mass or half-life, and the Inspector shows it with an Illustrative_Marker.

**Error codes (Phase A, Req 27.2–27.4).** `CompError` gains code 11 `unbound`, for a listed unbound resonance. Code 8 `noNuclide` now means "outside the listed range of Z", and code 4 `zAboveMax` means Z > 118. The Inspector's reasons (`inspectorComp.js`):

- `unbound`: "⁴H is unbound: beyond the neutron drip line it sheds a neutron within about 10⁻²² s (NUBASE2020: 139 ys). ³H is the heaviest bound hydrogen." The time is the entry's half-life, and the nearest bound isotope comes from the Nuclide_Page_Data or `nuclides.js`.
- `noNuclide` on the neutron-rich side: "¹⁴⁸I is not known: NUBASE2020 lists iodine from ¹⁰⁶I to ¹⁴⁷I. A nucleus this far past stability is expected to shed neutrons at once." On the proton-rich side it is the same with "protons". ²He, with no neutron, reads: "²He is unbound: two protons with no neutron fly apart. ³He is the lightest bound helium."
- `zAboveMax`: "No element beyond oganesson (Z = 118) is known."

**Unbound_Breakup (Phase B, task 3.19, Req 27.5–27.7).** With the Decay_Engine and the nucleon particle kinds in place, `apply_op`, the Decay_Engine and capture accept an unbound (Z, N). `decay::step` then runs a breakup loop first, at the same frame boundary:

- *Each step.* While the slot's nuclide is unbound, emit one nucleon: n when N is past the neutron edge or the entry's mode is n or 2n, and p otherwise.
- *Kinematics.* Two-body kinematics with Q = (M_parent − M_daughter − m_nucleon)·c². M comes from the Nuclide_Table, or for a (Z, N) outside the listed range from the Bethe–Weizsäcker liquid-drop formula with a fixed textbook coefficient set (OD12), marked Illustrative. If an unlisted parent's estimated Q is negative, Q is clamped to 0 and the deficit is booked to `external`, so the ledger still closes.
- *Draws.* Directions come from the `Decay` stream with draw indices 32 + 2·step.
- *Bound.* The loop is bounded by the slot's excess nucleon count.
- *Logging.* Each step writes a Decay_Event with mode `n` or `p`.

**Page side (Req 26.7, 26.8).**

- *Loader.* `src/sim/nuclideFull.js` exports `loadFullTier()`, a memoised `fetch('/data/nuclidesFull.json')` that parses into a `Map` keyed `z-n-isomer`, and `fullTierEntry(z, n, iso)`, which returns the entry or `undefined` while loading.
- *When it loads.* `inspectorComp.js` calls `loadFullTier()` the first time it renders a composition with no `src/data/nuclides.js` row, and re-renders when the promise settles.
- *While it loads.* The stability line shows the Snapshot flags ("radioactive" or "stable") with "decay data loading…", or "decay data unavailable" after a failed fetch.
- *Layout.* The page data has `{ v, cols, rows }`. Each row is `[z, n, iso, flags, halfLifeText, halfLifeUncText, modes]`, with `modes` a flat `[kind, branchText, …]` list and branches kept as the source text.
- *Not used elsewhere.* The worker never loads it, because the kernel has the blob, and node tests read it from disk.

- As built (task 11.1):
  - *Parser fix.* `parseAmdc.js::parseAmeMass` skipped every line shorter than 130 columns. AME2020 trims trailing blanks, so a row whose last field is an estimate (`2147#`, no decimals) ends at column 129, and the 1008 estimated rows were dropped. It now reads a row by its fields (the A column, the whole and fractional mass, a non-blank uncertainty) and returns all 3558 rows. `parse.test.js` covers ³Li's 129-column row and the ruler line. `toSeconds` gains the units Ey, Zy and Yy (¹²⁸Te has 2.25 Yy). The 57 Detailed_Tier entries read no estimated row, so `reference/nuclides.subatomic.v1.json`, `nuclides.inc` and `src/data/nuclides.js` are byte-identical (SHA-256 checked before and after).
  - *Sources.* `sourcesFull.js` adds `ame2020_rct2` (`rct2_1.mas20.txt`, retrieved 2026-12-11, SHA-256 `78765c7b…`) to the same cache and manifest. `sources.js::SOURCES` is unchanged, because the Detailed JSON and include copy every entry of it. The Full_Tier `sources` block has the four AMDC files (mass_1, rct1, rct2_1, nubase_4; the design said five) with URL, retrieval date and SHA-256, plus CODATA 2018 and the IAEA year.
  - *Selection (deviation: 4378 entries, not 4379).* All 3558 ground states and 820 isomers. The prototype's 821 came from task 1.4's `half` field, which needs a numeric dT. That kept 7 isomers NUBASE2020 marks `non-exist` (refuted states, origin RN: ⁷⁶ᵐCu, ⁸⁴ᵐAs, ⁸⁵ⁿNb, ⁸⁶ⁿNb, ¹¹⁷ᵐLa, ¹³⁸ᵐPm, ¹⁵²ⁿPm), which have no excitation energy and so no mass. It also dropped 6 isomers with a measured half-life of at least 1 ms and no stated uncertainty (¹⁵⁷ᵐTm 1.6 s, ¹⁶²ᵐLu 1.5 min, ¹⁶²ⁿLu 1.9 min, ¹⁹²ᵐAu 29 ms, ²⁵⁵ᵐDb 2.8 ms, ²⁷³ᵐDs 120 ms). The rule in `fullAssemble.js::selected` is: i = 1–6, an excitation energy, and stable or a measured half-life of at least 1 ms. Left out are 48 isomers whose half-life of at least 1 ms is only estimated (`#`) and 21 given as a lower limit or `~`; widening the rule is a one-line change. ¹⁸⁰ᵐTa is the one stable isomer.
  - *Half-lives.* Of the ground states, 253 are stable, 369 estimated and 57 limits: 17 in T (2 of them also estimated) and 38 given only as a dT limit, such as ¹⁸B's `<26 ns`, which the JSON moves into the text. 49 have none (3 of them `p-unst`), and 3 are measured with no dT. Seconds are kept to 10 significant digits.
  - *Modes.* 7216 items with 45 keys. The research counted 47 kinds; two are aliases here: `B` (¹²⁶ᵖPd's `B=72 8`, read as β⁻, since the nuclide is neutron-rich) and `EC+B+` (read as B+). 2171 items are unknown (`?`); the research's 2027 missed the `=?` and `= ?` forms. 530 are approximate, 208 limits and 10 estimated. The reader also handles `5.5e-5 2`, a decimal uncertainty (`72.2 9.3`), ⁴³Cr's asymmetric `+18-8`, daughter annotations (`[gs=0,m=100]`) and ⁹⁰Pd's missing separator (`B+p ? 2p ?`).
  - *Branch meaning.* Branches stay as NUBASE2020 lists them, in % of all decays, and are not renormalised (task 3.2 does that, per OD9). A β item includes its β-delayed items, so ⁷⁶Cu reads `B-=100;B-n=7.2`. In 26 entries, B+ is the total of the e+ and EC items listed with it (²²Na: `B+=100;e+=90.57;EC=9.43`), and the blob flags it `TOTAL`. Source oddities are kept as given: ¹⁶⁴Ho's `EC=61;B+=39` (its Q_EC is 987 keV, below 2 m_e c², and ENSDF has β⁻ 40 %), and ¹⁵¹Ho and ¹⁵⁷Hf, whose branches sum to 110 % and 108 %.
  - *Q-values.* Taken from AME2020 where it tabulates them: 3496 Q_β⁻ or Q_EC from mass_1; 2189 Q_α, −S_2n, −S_2p, Q_2β⁻, Q_εp or Q_β⁻n from rct1; 169 −S_n or −S_p from rct2_1. The 558 IT items take E_exc. 490 are computed from the masses (to 0.1 eV). β⁺ and EC both carry Q_EC, since the masses are atomic. 314 have no Q: 305 fission items and 9 whose daughter is outside the table (³Li p → ²He; the `?` items ²¹⁷U β⁻, ²⁵²Cm α and six Bh and Hs α).
  - *Unbound.* The Component 14 rule gives 108 ground states, from ⁴H to ¹⁶⁸Au, listed in the JSON header's `unbound`. ⁸Be and ¹⁰⁵Sb are not flagged. ⁴H is listed with t½ 139 ys and `n=100` (Q_n = −S_n = 1600 ± 100 keV).
  - *JSON.* `reference/nuclides.full.v1.json` (667,258 B): the header (column legend, constants, sources, kinds, counts, unbound list), then one positional array per line, `[Z, N, i, name, flags, mass_u, mass_unc_uu, [T, unit, dT, seconds], abundance, modes, detailed]`. A mode is `[kind, branch, branch_unc, Z_d, N_d, q_kev, q_unc_kev, q_src]`. The flags are letters (S stable, U unbound, m mass estimated, e and l half-life estimated or a limit, n none). A branch keeps the NUBASE operator (`?`, `~100`, `<1.5`, `8.3#`). The mass uncertainty is in µu, as AME2020 gives it. Positional arrays keep the file under 700 KB; with 4-space row indentation and the uncertainty in u it was 706 KB.
  - *Blob (deviation: column layout).* Each nuclide still takes 24 B and each mode 8 B, but the blob stores one column per field, widest first, so each column is aligned to its width. Interleaved records gzip to 83.8 KB, over the 72 KiB budget, and the columns to 67.3 KB. The mass is an i64 count of 10⁻¹² u (`MASS_PU`): `mass_pu as f64 / 1e12` equals the JSON's f64 bit for bit (asserted when encoding), and it compresses about 5 KB better than the f64. The blob starts with the per-Z first row (u16 × 120) and ground-state N range (u8 × 2 × 119). The half-life f32 is +∞ for stable, NaN for none, and otherwise the value (a limit or an estimate is flagged). 163,280 B.
  - *Include.* `nuclides_full.inc` (7,436 B) has the counts, the layout version, the column offsets, `FULL_SHA256`, and `FULL_BLOB` (an `include_bytes!` of the blob, resolved next to the `.inc`). It also has the flag bits (`FULL_FLAG_*`, `FULL_MODE_*`), `FULL_KIND_*` and `FULL_KINDS` `(code, key, ΔZ, ΔA, fission)`, and `FULL_TO_DETAILED`, 57 (Full row, Detailed row) pairs. Nothing includes it yet. A scratch rustc 1.100.0 program that includes it from another directory compiled, and it decoded ¹²⁷I, ¹²⁸I, ¹²⁸Xe and ⁴H and the iodine range ¹⁰⁶I–¹⁴⁷I.
  - *Page data (deviation: no half-life uncertainty).* `src/data/nuclidesFull.json` is `{ v, source, cols, flags, rows }` with one row per line, `[z, n, iso, flags, halfLife, modes]`, where the flags are the blob's bits. With the designed `halfLifeUncText` column the file is 210 KB, over the 192 KB budget. Without it, it is 183,757 B (36,759 B gzip). The uncertainty stays in the reference JSON, and task 11.6 does not show it.
  - *Check.* `check.js` calls `fullCheck.js`. That runs `fullValidate.js` and `fullAgree.js`, compares the blob, include and page data byte for byte with their regeneration from the committed JSON, and compares the JSON with a rebuild from the cache, which is skipped when rct2_1 is not cached. The validation checks that every source has its SHA-256 and every entry a mass and uncertainty with a consistent half-life. It checks that each daughter conserves Z and A with the kind's particles and is listed or outside its Z's range (Req 7.6). It also checks that each Q has an uncertainty and equals the mass difference within 1 eV plus it, that each Z's N range is contiguous, and that the counts and unbound list match. Against the Detailed_Tier it checks the same mass, half-life (text, unit, dT, seconds within 10⁻⁹) and branch per daughter, skipping `?`, `~` and a TOTAL B+. Flipping one blob byte makes `check.js` exit 1. `clearstack.spec.js` adds `.bin` and `src/data/nuclidesFull.json` to the `tables` watch.
  - *Files.* `scripts/tables/subatomic/`: `parseRct.js`, `fullHalfLife.js`, `fullBranch.js`, `fullKinds.js`, `fullQ.js`, `fullEntry.js`, `fullAssemble.js`, `fullHeader.js`, `fullJson.js`, `fullLayout.js`, `emitFullBin.js`, `emitFullInc.js`, `emitFullPage.js`, `fullValidate.js`, `fullAgree.js`, `fullTier.js`, `fullCheck.js` and `sourcesFull.js`, with the tests `fullParse.test.js` and `fullFiles.test.js`. `build.js`, `check.js`, `parseAmdc.js` and `parse.test.js` changed. Every file is within its line limit; `parseAmdc.js` is the largest at 139.
  - *Sizes against the budgets (Req 26.5, 26.6).*

    | Item | Measured | Budget |
    | --- | --- | --- |
    | `reference/nuclides.full.v1.json` | 667,258 B | ≤ 700 KB |
    | `nuclides_full.bin` | 163,280 B (67,276 B gzip) | ≤ 176 KiB (180,224 B) |
    | Wasm_Build growth (estimate: blob appended to the vendored 432,795 B build) | +163,280 B, +67,467 B gzip | ≤ 192 KiB, ≤ 72 KiB (73,728 B) gzip |
    | `src/data/nuclidesFull.json` | 183,757 B, 36,759 B gzip | ≤ 192 KB, ≤ 48 KB gzip |

    Task 11.3 measures the real Wasm growth once the kernel reads the blob.
  - *Kernel.* No kernel file changed and nothing includes the new files, so the Wasm_Build, the Golden_Test and the Start_Hash_Manifest cannot move. Natural_Mode resolution against the Detailed_Tier first is task 11.3.
  - *Verification* (logs in `.check/subatomic-11.1/`). `build.js --offline` and `check.js` pass, and so does `node scripts/spec.js tables`. `capture-start.js --check` gives 5078 cells identical, 62 within `allowed_changes` and 8 load rejections unchanged. `parity-presets.js baseline` gives 39 scenes with 0 mismatched, and the Gate_Tests pass 15/15. `scripts/test.js node` passes 1197 tests and `scripts/test.js browser` passes 224. The Wasm was not rebuilt, and `cargo test` was not run, because the kernel did not change.

- As built (task 11.3):
  - *Files.* `wasm-kernel/src/physics/nuclides_full.rs` is new (`physics::nuclides_full`, also reachable as `physics::nuclides::full`, the design's path). It includes `nuclides_full.inc`. `nuclides.rs` gains the two-tier functions. `composition.rs` (natural resolution, per-slot reads, flags, `derive`), `composition_api.rs` (validation, masses), `physics/mod.rs` and two `lib.rs` doc comments changed. JS: `simProtocolLayout.js` gains `COMP_FLAG.ESTIMATED`.
  - *Lookup.* Every accessor (`full::z`, `n`, `isomer`, `flags`, `mass_u`, `half_life_s`, `abundance`, `first_mode`, `n_modes`, `kind`, `branch`, `mode_flags`, `cluster`) reads one little-endian value of one column of `FULL_BLOB` in place. Nothing is copied or allocated.
    - *Rows of Z.* `rows_of(z)` reads the per-Z first row, and `find_state(z, n, isomer)` binary-searches (N, isomer) in that range. The largest Z has 85 rows, so a lookup takes at most 7 probes. `n_range(z)` reads the listed ground-state N range.
    - *Tier link.* `detailed(k)` tests the `DETAILED` flag, then binary-searches the 57 `FULL_TO_DETAILED` pairs. `full_row(d)` is O(1), because the pairs are in Detailed order (asserted). A Detailed `DecayMode::daughter` is still a Detailed index, and `full_row` maps it.
    - *Selections.* `most_abundant(z)` and `longest_lived(z)` scan the rows of one Z (at most 85). They run at load and when a Natural_Mode atom's Z changes, never per pair.
    - `tests/alloc.rs::full_tier_lookups_and_ops_allocate_nothing` checks that every lookup, every Q-value and three rounds of Full_Tier ops in the step loop allocate nothing.
  - *One index space.* `Composition::nuclide` and `Origin::nuclide` hold a Full_Tier row. `nuclides::find` and `find_state` now return Full_Tier rows. `nuclides::mass_u(k)` and `is_stable(k)` take the Detailed_Tier entry's value when there is one (Req 26.9), and the Full_Tier's otherwise. The 57 linked masses are equal bit for bit and their stability agrees (`the_tiers_link_one_to_one_and_agree`). Stability reads the `STABLE` flag, not the mode count: ²⁰⁸Pb is stable even though NUBASE2020 lists an α `?` mode for it (69 stable rows list a mode). `max_z()` is 118.
  - *Resolution order (decision).* `natural_nuclide(Z, mass)` tries three rules in order:
    1. The ground state with A = round(mass), if it has a Detailed_Tier entry: ²H for H at 2.0 u, ³H at 3.016 u.
    2. Otherwise `natural_index(Z)`: the Full_Tier's most abundant isotope, else its longest-lived bound ground state. This gives ⁷⁹Br for Br at 79.904 u, ²⁰⁸Pb, ²⁰⁹Po and ⁶⁴Zn.
    3. Otherwise `NO_NUCLIDE`. This now happens only for Z 0 or Z above 118.
    - *Why the mass match reads the Detailed_Tier only.* A stored mass is either a standard atomic weight or one of the curated isotopes. Matched against the Full_Tier, a standard weight lands on a radioactive neighbour: 79.904 u gives ⁸⁰Br and 65.38 u gives ⁶⁵Zn. An Unsupported_Element's stored mass is always its natural isotope's mass (`derive`), so for a Z with no Detailed_Tier entry, rule 2 is the Full_Tier fallback the design names.
    - *Why the natural isotope comes from the Full_Tier for every Z (deviation from one sentence of the design).* The design's "searches the Detailed_Tier first, exactly as built in task 1.6, and falls back to the Full_Tier only for a Z with no Detailed_Tier entry" would keep ²⁰⁶Pb and ²¹⁰Po, because both have a Detailed_Tier entry. That contradicts its own "What changes" list and the task's pins (²⁰⁸Pb, ²⁰⁹Po). For all 21 Element_Table elements the two rules agree, because the Detailed_Tier holds every stable isotope of each (`natural_isotopes_of_the_element_table_are_detailed_tier_entries`). So every atom a loader can create still resolves Detailed_Tier first.
    - *Checked.* `composition_model.rs` now asserts that every atom of every catalog scene resolves to the row that task 1.6's rule over the Detailed_Tier alone gives, and that the row has a Detailed_Tier entry.
  - *Validation (Req 26.10).* `target` accepts a nucleon op exactly when Z′ ≤ 118 and (Z′, N′) has a Full_Tier ground state that is not `unbound` (`nuclides::is_bound`). A listed resonance (⁴H) and a (Z, N) outside the listed range (²He, ¹⁴⁸I) both stay `noNuclide` (8) until task 11.4 separates them. Z above 118 is `zAboveMax` (4). Electron ops keep their task 1.9 rule.
  - *Masses, Snapshot `n` and dE.* `derive` and the event's `nuclear_mass` take `nuclides::mass_u`, `neutrons` and the Snapshot `n` take `full::n`, and `nuclide_label` takes `full::isomer`.
    - ¹²⁷I + p → ¹²⁸Xe⁺ has mass M(¹²⁸Xe) − m_e and dE −8166.30 keV. That is −S_p(¹²⁸Xe) plus the 13.6 eV by which m_p + m_e exceeds M(¹H).
    - ¹²⁷I + n → ¹²⁸I has mass M(¹²⁸I) and dE −6826.13 keV (−S_n). ¹²⁸I − n gives +6826.13 keV and the Detailed_Tier mass of ¹²⁷I.
  - *Q-values.* `full::q_kev(k, m)` is (M_parent − M_daughter − Σ M_emitted)·u c², with the same neutral-atom convention as `fullQ.js`: β⁺ and EC carry Q_EC, and IT is the excitation energy.
    - *Inputs.* The daughter comes from the kind's (ΔZ, ΔA), or from a cluster record's (Z, A). The emitted light atoms come from `EMITTED`, a per-kind table transcribed from `fullKinds.js`. A test checks charge and nucleon conservation for every kind against `FULL_KINDS`.
    - *Coverage.* `q_kev` is None exactly for the modes flagged `FULL_MODE_NO_Q`: 314 of the 7216, all fission or a daughter outside the table.
    - *Accuracy.* Six spot values (¹²⁸I β⁻ and β⁺, ⁴H n, ²⁰⁹Po α and β⁺, ³H β⁻) match AME2020 within 1 eV plus the tabulated uncertainty.
    - *Use.* Nothing reads the Q-values yet. For a nuclide with a Detailed_Tier entry, the Decay_Engine (task 3.2) reads the Detailed mode's `q_kev`.
  - *Flags.* `SNAP_ESTIMATED` (32) is set when the nuclide's mass or half-life is estimated (`MASS_ESTIMATED | HL_ESTIMATED`, 1161 rows). A half-life given only as a limit does not set it; the page data carries that, for task 11.6. `RADIOACTIVE` follows `nuclides::is_stable`. `UNTABULATED` now means "in neither tier": ¹⁵C is radioactive at 15.0106 u, and (6, 20) is untabulated at 26 u. `inspectorComp.test.js` now checks that `COMP_FLAG` equals the kernel's `SNAP_*` constants.
  - *`--atoms`.* `nuclide_label` already used all 118 symbols. With the Full_Tier it prints the real mass number for any Z: `128Xe`, `128I`, `208Pb`, `295Og`. The element column still names the host row (`Ne`) of an Unsupported_Element; naming by Z is task 11.7.
  - *Pin changes (test pins only; no golden file or manifest cell).*
    - `nuclides.rs`: `max_z()` 84 → 118. `find(6, 5)` (¹¹C) changes from None to a Full_Tier row with no Detailed_Tier entry. The Detailed lookups go through `detailed(…)`.
    - `composition.rs`: natural Po ²¹⁰Po → ²⁰⁹Po, `natural_index(82)` ²⁰⁶Pb → ²⁰⁸Pb, and Zn at 65.38 u `NO_NUCLIDE` → ⁶⁴Zn.
    - `composition_api.rs` (`target`): ²¹⁰Po + p changes from `zAboveMax` to accepted (²¹¹At), and `zAboveMax` is now tested on ²⁹⁴Og. The untabulated example ¹⁵C becomes ²⁶C and ²³C.
    - `tests/composition_api.rs`: the Z-limit atom changes from ²¹⁰Po to ²⁹⁵Og, a ³H + n (⁴H) case is added, and `max_z()` is 118.
    - `tests/composition_model.rs`: `[Pb]` loads as ²⁰⁸Pb (was ²⁰⁶Pb). `standard_mass` is ²⁰⁸Pb, ²⁰⁹Po and ⁶⁴Zn (Zn used `stability_a` before). ¹⁵C changes from 15.0 u `NO_NUCLIDE` to its AME2020 mass. Natural Po's Snapshot `n` changes from 126 to 125. The unsupported-Z sweep adds Xe, U and Og.
  - *Not changed here.* The Inspector's `zAboveMax` reason still says "The nuclide table ends at polonium (Z = 84)"; task 11.4 writes the Z > 118 message. `inspectorComp.test.js` keeps its hand-built ¹⁵C `UNTABULATED` fixture, which tests the display of the flag, not the table.
  - *Wasm (Req 26.5).* Rebuilt with `node scripts/build-wasm.js`; it is uncommitted. `wasm_kernel_bg.wasm` is now 559,040 B, 234,936 B with `gzip -9`, sha256 `1e0aeaaa…`. The baseline was 432,795 B and 164,895 B, sha256 `575bcf30…`.

    | Growth | Measured | Budget |
    | --- | --- | --- |
    | Uncompressed | +126,245 B | ≤ 196,608 B (192 KiB) |
    | gzip -9 | +70,041 B | ≤ 73,728 B (72 KiB) |

    - *Why less than the blob.* The uncompressed growth is 37 KB below the 163,280 B blob. 46,486 of the blob's bytes are zeros in runs of 8 or more (the cluster columns, for example), and `wasm-opt`'s memory packing leaves such runs out of the data segment, since Wasm memory starts zeroed.
    - *Headroom.* The gzip growth leaves 3,687 B. A later table in the Wasm (the Ionization_Table, the Capture_Table) should be measured against this budget. *Superseded after checkpoint 12:* OD18 retired the 72 KiB cap, so later tables are measured in the Size_Record and flagged only above the 2 MiB gzip Size_Ceiling ("Size policy" above).
    - *A second build.* The first rebuild (`5d4dd7a5…`, 234,933 B gzip) came before two `lib.rs` doc-comment edits. The doc edits move panic line numbers and change the glue's comments, but not the code.
  - *Verification* (logs in `.check/subatomic-11.3/`).

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` | 548 passed, 0 failed, 19 ignored; `start_hashes.rs` 1522 s |
    | `capture-start.js --check` | 5078 cells identical, 62 within `allowed_changes`, 8 load rejections unchanged (1831.5 s) |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched (atom_builder layer on: 7 atoms, 7 events, 1 rejected) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1197/1197 |
    | `scripts/test.js browser` | 224/224 (53 files) |
    | `scripts/tables/subatomic/check.js` | both tiers OK |
    | `spec.js imports`; prettier on the two JS files | OK |

    - *Spot checks* (`spot-checks.out`). On the CLI, the legacy water fixture plus two iodine atoms and a bromine atom gives the following. The rebuilt Wasm gives the same values through `wasm_add_atom` and `wasm_tickle` (`wasm-spot.out`).
      - ¹²⁷I + p: `128Xe`, unsupported, dE −8166.30 keV.
      - ¹²⁷I + n: `128I`, radioactive, dE −6826.13 keV. − n then gives `127I` and +6826.13 keV.
      - Natural Br: `79Br`.
      - ³H + n: refused as `noNuclide`.
    - *File sizes.* `simProtocolLayout.js` has 123 lines and `inspectorComp.test.js` 115, both within their limits. The Rust files are outside the gate. The new `nuclides_full.rs` has 238 lines: about 140 of code and 95 of unit tests.

- As built (task 11.4):
  - *Files.* Kernel: `physics/nuclides.rs` (`BoundHint`, `bound_hint`), `physics/composition_api.rs` (`CompError::Unbound`, the split in `target`, `rejection_hint`), `lib.rs` (`wasm_tickle_hint`; the `wasm_tickle` code list) and `bin/qas_sim/commands.rs` (the `[tickle]` hint). JS: `simCoreCompCmds.js` (`unbound`, `decodeHint`, the `why` reply), `simClient.js` and `wasmBridgeCommands.js` (a `why` argument), `inspectorComp.js` (`tickleReason` takes the hint), the new `inspectorCompWhy.js` (the reasons, the barrier and the tooltip) and `inspectorCompButtons.js` (asks why; sets the tooltip). Parity: `scripts/parity/composition.js` (`cliRejections`) and the `compareComp.js` doc.
  - *Error codes (Req 27.2, 27.4).* `target` now looks the new (Z, N) up once:
    - no Full_Tier ground state: 8 `noNuclide`. The per-Z N ranges have no gaps, so this means outside the listed range: ²He, ⁸H, ¹⁴⁸I, ¹⁰⁵I, ²⁹⁶Og;
    - a listed row flagged `unbound`: 11 `unbound`, new. Examples are ⁴H, ⁵He, ⁸C and ²³C;
    - Z above 118 stays 4 `zAboveMax`, checked first, as task 11.3 built it.
    - `TICKLE_RESULTS[11]` is `unbound`. Electron ops and every other code are unchanged.
  - *CLI wording.* A rejected tickle still prints `[tickle] frame <f> slot <s> <op>: <reason>` with the new names. An `unbound` or `noNuclide` line adds the hint in nuclide notation:
    - `[tickle] frame 0 slot 3 +n: unbound (4H sheds 1n, nearest bound 3H, bound 1H-3H, listed 1H-7H)`
    - `[tickle] frame 0 slot 1 +p: noNuclide (2He sheds 1p, nearest bound 3He, bound 3He-8He, listed 3He-10He)`
    - `[tickle] frame 0 slot 24 +n: noNuclide (148I sheds 1n, nearest bound 147I, bound 106I-147I, listed 106I-147I)`
  - *Nearest bound isotope (decision: option 2, the kernel).* The kernel returns it with the rejection, and the page needs no table. The alternative was the page data when loaded, with a generic hint otherwise. It was not taken for three reasons:
    - `src/data/nuclides.js` has 57 entries, so it knows no bound neighbour for most Z;
    - the Nuclide_Page_Data is not loaded before task 11.6;
    - the `noNuclide` reason needs the listed range of Z anyway, which only the Full_Tier has.
    - *`nuclides::bound_hint(z, n)`* scans the rows of Z (at most 85) and returns a `BoundHint`:
      - `listed`: the listed ground-state N range;
      - `bound`: the smallest and largest N of a bound ground state;
      - `nearest`: the bound N nearest N. On a tie it goes towards stability: fewer neutrons for a nucleus that sheds neutrons (⁵He → ⁴He), more for one that sheds protons (⁹B → ¹⁰B);
      - `sheds`: +k neutrons or −k protons. For a listed resonance it is the first direct n…4n or p…3p mode (⁴H +1, ⁵H +2, ⁸C −2), and a unit test checks that each of the 108 has one. Outside the listed range it is the side N lies on (+1 above the middle of the range, −1 below). That is the Req 27.1 classification, not a measured mode.
    - *`composition_api::rejection_hint(st, slot, op)`* gives the target after the slot's queued ops, with its `BoundHint`, only when `target` says `Unbound` or `NoNuclide`. It reads the tables and allocates nothing.
    - *`wasm_tickle_hint(slot, op)`* returns `[z, n, listedMin, listedMax, boundMin, boundMax, nearest, sheds]` as f64, like `wasm_comp_events`, or an empty array.
  - *Worker and page.* The worker's `tickle` takes an optional `why: true`, and then returns `{ result, hint }`.
    - `hint` is the decoded `TickleHint` (`decodeHint`) for `unbound` or `noNuclide`, else null. It is read in the same command, at the same frame boundary as the tickle, so a double tap that queues ²H → ³H gets the hint of ⁴H.
    - Without `why` the reply is the reason string as before, so no parity leg's reply changed.
    - `simClient.tickle(id, op, why)` and `wasmTickle(id, op, why)` pass it on. `pressComp` asks why, and it still reads a plain string reply.
  - *Parity.* `cliRejections` reads the reason and skips the `(…)` hint, and `compareComp.js` maps codes through `TICKLE_RESULTS`. So the CLI, Wasm_Build and Sim_Worker legs compare `unbound` by name. The hint is compared in two places:
    - `tests/subatomic_parity.rs::two_cli_runs_are_byte_identical` now expects the CLI's `[tickle]` lines with the hint, written in the test from `api::rejection_hint`;
    - `src/sim/simCoreCompHint.test.js` compares the CLI lines with the worker's `why` replies on isotope_ch4.
    - The JS property harnesses (`experiments.test.js`, `parity-presets.js`) compare the reason names only, because their worker legs do not ask why.
    - The first full run failed `two_cli_runs_are_byte_identical` on the old expected line (`… +p: noNuclide`, atom_builder, 1 frame). proptest saved that case in the new `tests/subatomic_parity.proptest-regressions`. It is kept, as the repository keeps its other regression files, because it now checks the hint line.
  - *Inspector messages (Req 27.3, 27.4).* They name the nuclide, the drip line, what it sheds and the nearest bound isotope, in the maintainer's short form:

    | Case | Status line |
    | --- | --- |
    | `unbound`, past the last bound N | "⁴H is unbound: beyond the neutron drip line it sheds a neutron at once (try ³H)" |
    | `unbound`, before the first bound N | "⁸C is unbound: beyond the proton drip line it sheds two protons at once (try ⁹C)" |
    | `unbound`, between bound isotopes (19 of the 108) | "⁵He is unbound: though inside the neutron drip line, it sheds a neutron at once (try ⁴He)" |
    | `noNuclide`, ²He | "²He is unbound: two protons with no neutron can’t hold together (try ³He)" |
    | `noNuclide`, neutron side | "¹⁴⁸I is not known: NUBASE2020 lists ¹⁰⁶I to ¹⁴⁷I, so here it counts as past the neutron drip line (try ¹⁴⁷I)" |
    | `noNuclide`, proton side | "¹⁰⁵I is not known: NUBASE2020 lists ¹⁰⁶I to ¹⁴⁷I, so here it counts as past the proton drip line (try ¹⁰⁶I)" |
    | `zAboveMax` | "No element beyond oganesson (Z = 118) is known" |
    | no hint (an older worker) | "⁴H is unbound: it sheds a nucleon at once", "… is not known: NUBASE2020 does not list it"; ²He keeps its text |

    - The other reasons are unchanged ("No neutrons left to remove" for ¹H − n).
    - The target comes from the hint when there is one, so it is the kernel's target after queued ops, else the page's `afterOp`.
  - *Deviations from the wording above.*
    - "at once" replaces "within about 10⁻²² s (NUBASE2020: 139 ys)". The maintainer asked for short status lines, and the hint carries no half-life.
    - "(try ³H)" replaces "³H is the heaviest bound hydrogen." It is shorter, and it reads the same on either side of the valley.
    - The interior case says "though inside the … drip line". These 19 resonances lie between bound isotopes, not beyond the drip line: ⁵He, ⁷He, ¹⁰Li, ¹³Be, ⁹B, ¹⁶B, ¹⁸B, ²¹C, ²⁴N, ²⁵O, ²⁶O, ²⁷O, ²⁸F, ³⁰F, ³³Ne, ³⁶Na, ³⁸Na, ²⁵P and ⁸⁵Tc.
    - `noNuclide` says "so here it counts as past the … drip line" instead of "A nucleus this far past stability is expected to shed neutrons at once." NUBASE2020's list ends where measurements end, not where binding ends. The neutron drip line is established experimentally only for the lightest elements (up to neon), so an unlisted neutron-rich iodine such as ¹⁴⁸I is most likely bound and β⁻-radioactive, just not made yet. The text states the sandbox's Req 27.1 treatment rather than a physical claim.
  - *The ±p / ±n tooltip (Req 32.4).* While the buttons are enabled, the four nucleon buttons carry this `title`, computed for the shown atom: "These buttons place or remove the nucleon directly, as an editor would. In nature a slow neutron has no charge, so nothing pushes it away and it is captured readily. A free proton must climb the Coulomb barrier, about 10.6 MeV for ¹²⁷I, and at room temperature it has about 0.026 eV, so it never fuses. Real captures are not simulated yet."
    - *Barrier check.* Component 18's V_C = 1.44 MeV·fm·Z₁Z₂/R with R = 1.2·(A₁^⅓ + A₂^⅓) fm gives 10.55 MeV for p + ¹²⁷I, which matches the teaching note's 10.6 MeV. It gives 0.60 MeV for ¹H and 0.49 MeV for ³H.
    - *Other buttons.* The ±e buttons get no tooltip. A disabled button keeps its disabled reason as its `title`.
    - *Wording.* "Real captures are not simulated yet" stands for the maintainer's "Phase B adds the real captures", because the UI names no internal phases.
    - *Limitation.* A `title` tooltip shows on hover, not on touch. The buttons' `aria-describedby` is the status line, and that shows only reasons. A touch user therefore does not see the note. A short status-line note after an accepted +p or +n would cover touch, but it is not added here: the next Snapshot clears the status line within one 10 Hz tick, so it needs a change to that clearing rule. *Resolved at checkpoint 12:* a long press shows the title (Component 20, As built (checkpoint 12)).
  - *Wasm (Req 26.5).* Rebuilt with `node scripts/build-wasm.js`; uncommitted.

    | Build | Size | gzip -9 |
    | --- | --- | --- |
    | After task 11.3 | 559,040 B | 234,936 B |
    | This task, without `wasm_tickle_hint` (probe) | 558,880 B | 234,907 B |
    | This task (sha256 `ca678fbf…`) | 560,769 B | 236,478 B |
    | Growth over the 432,795 B / 164,895 B baseline | +127,974 B of 196,608 | +71,583 B of 73,728 |

    - *Cost.* The code split costs nothing. The hint (`wasm_tickle_hint`, `rejection_hint` and `bound_hint`) costs 1,889 B and 1,571 B gzip.
    - *Headroom.* 2,145 B gzip is left under the 72 KiB cap, down from 3,687 B. The cap was retired after checkpoint 12 (OD18), so this headroom no longer limits Phase B.
    - *Probes that did not help.* A `Vec<i32>` return is within 10 B of the f64 one. A `filter`/`min_by_key` form of `bound_hint`, with `is_bound` not inlined, grew the build by 1,055 B, because LLVM changed its inlining elsewhere. The simple loop stays. `wasm-size.out` has the numbers.
  - *Tests.*
    - `nuclides.rs::bound_hints_name_the_drip_line_the_nearest_bound_isotope_and_what_is_shed`: ⁴H, ⁵H, ⁵He, ²He, ⁹B, ⁸C, ¹⁴⁸I, ¹⁰⁵I and ²⁹⁶Og, every listed resonance, and every Z from 1 to 118.
    - `composition_api.rs` unit tests: the codes 1–11 and `target` for ⁴H, ⁸H, ²³C and ⁸C.
    - `tests/composition_api.rs`:
      - `invalid_ops_change_nothing_and_name_the_reason`: ⁴H → `unbound`, ¹H − n → `nNegative`, ²⁹⁵Og + p → `zAboveMax`, and ²He and ²⁹⁶Og → `noNuclide`. Each goes through `apply_op` and `tickle` and changes nothing. The queue test expects ⁴H as `unbound`.
      - The new `rejection_hints_name_the_target_and_its_nearest_bound_isotope`: ²He, ¹⁴⁸I, ¹⁰⁵I, and ⁴H after two queued +n. No hint for `nNegative`, for an accepted op or for a bad slot. Reading a hint changes nothing.
    - `commands.rs::applies_a_tickle_through_the_queue`: the hinted lines for ²He and ⁴H, and the plain `nNegative` line.
    - `src/sim/inspectorComp.test.js`: the reason for each case in the table, with and without a hint, and the tooltip with the barrier.
    - `src/sim/simCoreCompHint.test.js` (new): the worker's `why` replies on the vendored Wasm, the same state hash with and without `why`, the Inspector text from those replies, and the CLI lines against the replies.
    - `inspector-composition.test.js` (browser): a `{ result, hint }` reply shows the ⁴H reason, `zAboveMax` shows the oganesson text, the tooltip is on ±p and ±n only, and the layer-off title.
    - `simCoreCompCmds.test.js`: `TICKLE_RESULTS` has 12 names. `compArb.test.js`: a hinted `[tickle]` line parses, and code 11 compares as `unbound`.
  - *Verification* (logs in `.check/subatomic-11.4/`).

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` | 550 passed, 0 failed, 19 ignored, over two runs. The first run (`cargo-test.out`) passed `start_hashes.rs` (2064 s) and stopped at the old `[tickle]` expectation above. The rerun (`cargo-test-2.out`, `--no-fail-fast`, skipping only `start_of_feature_hashes_reproduce`) passed the other 549 after the test fix. The kernel code did not change between the runs. |
    | `capture-start.js --check` | 5078 cells identical, 62 within `allowed_changes`, 8 load rejections unchanged (2132.7 s) |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched (atom_builder: 7 atoms, 7 events, 1 rejected) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1206/1206 |
    | `scripts/test.js browser` | 225/225 (53 files) |
    | `spec.js imports`; prettier and eslint on the changed JS files | OK |
    | CLI spot check (`cli-spot.out`, the task 11.3 iodine fixture) | ¹⁴⁸I and ¹⁰⁵I `noNuclide` and ⁴H `unbound`, with the hints above |

  - *File sizes.* No file passes its limit. Code: `simCoreCompCmds.js` 103, `simClient.js` 131, `wasmBridgeCommands.js` 147, `inspectorComp.js` 131, `inspectorCompWhy.js` 85, `inspectorCompButtons.js` 118, `composition.js` 148 and `compareComp.js` 126. Tests: `inspectorComp.test.js` 160, `simCoreCompHint.test.js` 104, `simCoreCompCmds.test.js` 192, `compArb.test.js` 128 and `inspector-composition.test.js` 274. `wasmBridgeCommands.js` and `composition.js` are within 3 lines of 150. The Rust files are outside the gate.

- As built (task 11.6):
  - *Files.* New: `src/sim/nuclideFull.js` (the loader), `src/sim/inspectorCompFull.js` (the stability fields of a Full_Tier row and the loading and unavailable states) and `src/sim/inspectorCompFullText.js` (NUBASE2020 names and values). The tests are `src/sim/inspectorCompFull.test.js` (node) and `src/components/molecules/floating-panel/inspector-full-tier.test.js` (browser). Changed: `inspectorComp.js` (`compositionView` calls `fullTierView` when a composition has no `nuclides.js` row and is not `UNTABULATED`), `inspectorCompPanel.js` (the marker and the render after the fetch), `inspectorComp.test.js` (reads the page data from disk), `src/index.html` (`#inspStabilityTag`) and `default-panels.test.js` (the new id). `inspectorPanel.js` is unchanged.
  - *URL (deviation from the literal path).* `FULL_TIER_URL` is `new URL('../data/nuclidesFull.json', import.meta.url)`, as `wasmBridge.js` resolves its worker and Wasm. On the dev server that is `/data/nuclidesFull.json` (200, 183,757 B, `application/json`). Under web-test-runner, which serves the repository root, it is `/src/data/nuclidesFull.json`, where a literal `/data/…` would 404.
  - *Fetch and cache (Req 26.7).*
    - `loadFullTier(forKey)` starts the request on its first call. Later calls get the same in-flight promise, then the parsed `Map` keyed `z-n-iso`. It never rejects: a failure resolves null.
    - After a failure, the composition key that asked gets null with no new fetch, and a different key fetches again. So a re-render cannot loop, and the next new composition retries.
    - `fullTierEntry(z, n, iso)` is `undefined` until loaded, then the row or null. `fullTierStatus()` is `idle`, `loading`, `ready` or `failed`. `setFullTier(doc)` installs a parsed file (node tests), and `forgetFullTier()` acts as a new page load (tests).
    - *Render after the fetch.* `compositionView` returns `pending` (the in-flight promise) only while a fetch runs. `renderCompCard` attaches one `.then` per load (a `waiting` flag), which renders the shown atom again from its last composition and mass. The 10 Hz view key does not need to change, so `inspectorPanel.js` is untouched.
  - *Loading and unavailable (Req 26.8).* The nuclide, counts and net charge come from the Snapshot as before. The stability line is the Snapshot's "radioactive" or "stable" plus "· decay data loading…" or "· decay data unavailable", with the tone of the flag. A stable nuclide shows the suffix too, as Req 26.8 reads. The tooltip says the data is loading, or that it could not be loaded and is tried again for the next composition. While the data is not there, the Snapshot's `ESTIMATED` bit shows the marker with "AME2020 or NUBASE2020 estimates this nuclide’s mass or half-life from systematics", because the bit does not say which value.
  - *Wording (Req 26.11, 26.12).*

    | Nuclide | Stability line | Tooltip |
    | --- | --- | --- |
    | ¹²⁸Xe (¹²⁷I + p) | stable | Stable (NUBASE2020). |
    | ¹²⁸I (¹²⁷I + n) | radioactive · β⁻ / β⁺+EC · t½ 24.99 min | Half-life 24.99 min (NUBASE2020). Branches, in % of all decays: β⁻ 93.1 % · β⁺+EC 6.9 %. |
    | ¹⁸⁰Ta | radioactive · EC / β⁻ · t½ 8.154 h | … EC 85 % · β⁻ 15 %. |
    | ¹⁸⁰ᵐTa | stable | Stable (NUBASE2020). No decay has been seen; NUBASE2020 lists β⁻ as possible. |
    | ⁶⁰ᵐCo | radioactive · IT (γ) · t½ 10.467 min | … IT (γ) ≈ 100 % · β⁻ 0.25 %. |
    | ¹¹Li | radioactive · β⁻ · t½ 8.75 ms | … β⁻ 100 % · β⁻n 86.3 % · β⁻2n 4.1 % · … A β-delayed branch is part of its β branch. |
    | ⁵⁸Co | radioactive · β⁺+EC · t½ 70.844 d | … β⁺+EC 100 % · β⁺ 14.79 % · EC 85.21 %. β⁺+EC is the sum of its β⁺ and EC items. |
    | ²⁹³Og | radioactive · α · t½ 1 ms (est.), with the marker | … α ?. ? = branch not measured. |

    - *Names.* B- β⁻, B+ β⁺+EC, e+ β⁺, EC, A α, IT "IT (γ)" (as the Detailed rows), SF, 2B- 2β⁻, 2B+ 2β⁺. A β-delayed key is built from its parts (B-n β⁻n, B+pA β⁺pα), and a cluster is superscripted (¹⁴C, ²⁴Ne+²⁶Ne).
    - *Decision: "β⁺+EC" for NUBASE2020's B+, everywhere.* The task text has "β⁻ / β⁺+EC", and the guidance example has "β⁺/EC 6.9 %". " / " separates modes in the line, so "β⁻ / β⁺/EC" would read as three modes. The tooltip uses the same name, so one term stands for the concept; Req 26.12's "β⁺/EC branches" are these.
    - *Which modes the line names.* The main items, meaning not a β-delayed item and not an e+ or EC item listed after a B+ total. Of these it names those with a branch of at least 1 % that is not an upper limit, largest first. When none qualifies (all `?`), it names every main item. The tooltip lists every item in NUBASE2020's order with its branch as the source gives it, in % of all decays.
    - *Values.* `~` → "≈", `<` and `>` kept with a space, `#` → "(est.)", `?` kept with a legend, and "5.5e-5" → "5.5 × 10⁻⁵". The units m and us become min and µs. NUBASE2020's other units stay. A radioactive row with no half-life reads "t½ not measured" (⁴¹Mg).
    - *Detailed_Tier rows* keep their task 1.13 text (`nuclideFormat.js::decayText`), and their tests are unchanged.
  - *Illustrative_Marker.* `#inspStabilityTag`, an `.illustrative-tag` after the stability badge, shows when the half-life is flagged `HL_ESTIMATED` or `HL_LIMIT` or any listed branch has `#`, `<` or `>`. Its title names the values: "NUBASE2020 estimates t½ 1 ms from systematics, so this value is illustrative." or "NUBASE2020 gives β⁻2n < 1.5 % only as a limit, …". An approximate half-life, which task 11.1 flags `HL_LIMIT` (7 rows), adds "or an approximation". An approximate branch (`~100`) is not marked. A `MASS_ESTIMATED` row shows the mass tag with "AME2020 estimates this mass from systematics (#) rather than a measurement, so it is illustrative." The `UNTABULATED` mass keeps `MASS_WHY`.
    - *Layout.* The badge and the tag share one span. The header row now wraps (`flex-wrap`), so a long line with its tag moves under "Composition" instead of breaking mid-value (`1024x768-touch-inspector-293Og-probe.png`). ¹²⁸I's line stays on the title row.
  - *Isomers.* The Snapshot carries only the `ISOMER` bit, so the page reads i = 1 and falls back to the lowest listed isomer: 48 (Z, N) list an isomer only at i ≥ 2, such as ⁴⁶ⁿSc. The symbol is ᵐ, as in task 1.13. ²⁴ᵐNa stays a Detailed_Tier row. ¹⁸⁰ᵐTa reads stable because the Snapshot's `RADIOACTIVE` bit follows its `STABLE` flag. *Limitation:* for a (Z, N) with two listed isomers the page shows the first one. No op or scene makes a non-Detailed isomer today.
  - *Touch.* The branch percentages are in the badge's `title`, as task 1.13 put the Detailed branches, so a touch user sees the modes and half-life but not the percentages. The long-press tooltip is left to the orchestrator. *Resolved at checkpoint 12:* a long press on the badge shows them.
  - *Tests.*
    - `inspectorCompFull.test.js` (node), 5 tests: the index and its flag bits against the file header (4378 rows, ¹²⁸I's row, ¹⁴⁸I null, ¹⁸⁰ᵐTa, the ⁴⁶ⁿSc fallback, the URL); names, values and units; ¹²⁸Xe and ¹²⁸I (Req 26.11, 26.12) with the isomers, ¹⁸⁰Ta and ¹¹Li; the markers, and a sweep of all 4378 rows (a well-formed line, no raw NUBASE key in the tooltip, and the marker exactly on a flagged half-life or a `#`, `<` or `>` branch); and with a stubbed `fetch`, one request, the loading line for a radioactive and a stable nuclide, no fetch for a Detailed_Tier row, and after a 404 "unavailable" with no retry for the same composition and a retry for a new one.
    - `inspector-full-tier.test.js` (browser), 4 tests on the shipped markup, with `fetch` stubbed to hold the request and answer with the committed file or a 503: one request across ¹²⁸I, ¹²⁸Xe and three more compositions; the loading line and the render after release; the failed state and its retry; ¹²⁷I → ¹²⁸Xe stable (net +1) and ¹²⁸I with its branches tooltip, then ¹⁸⁰ᵐTa; and the marker and mass tag on ²⁹³Og, cleared for ¹²⁸I.
  - *Verification* (logs in `.check/subatomic-11.6/`).

    | Check | Result |
    | --- | --- |
    | `node --test` on `inspectorCompFull`, `inspectorComp` and `simCoreCompHint` tests | 14/14 |
    | `scripts/test.js browser` | 229/229 (54 files; 225 and 53 after task 11.4) |
    | prettier `--check` and eslint on the changed JS files; `spec.js imports` | OK |
    | `spec.js code lines` | the 15 violations are older files; none of this task's |

    - Not run, as instructed: `scripts/test.js node` (its prebuild runs cargo) and every cargo command. No kernel file changed.
    - *Live check* (`live.mjs`, at 1024×768 touch with the noReload hook). atom_builder was loaded with `loadClassicExperiment`, as task 1.13's check loads its scene, and its layer was already on. The Place_Tool's palette armed I, and a tap placed it; it bonded to the lone H as HI. A tap with the Hand tool selected it: "I (natural)", stable, and no page-data request yet. +p gave ¹²⁸Xe, net +1. With the response held 1.5 s by `page.route`, the line read "stable · decay data loading…", then "stable". −p and +n gave ¹²⁸I with "radioactive · β⁻ / β⁺+EC · t½ 24.99 min" and the branch tooltip, with no marker. There was exactly one request (`http://localhost:6342/data/nuclidesFull.json`) and no page errors. The check hides the Species bar, which covers the open Inspector at this size. Screenshots: `1024x768-touch-{placed,inspector-127I,inspector-128Xe-loading,inspector-128Xe,inspector-128I,page-128I,inspector-293Og-probe}.png`. The last is a layout probe that renders ²⁹³Og into the section, not an op.
  - *File sizes.* No file passes its limit. Code: `nuclideFull.js` 121, `inspectorCompFull.js` 109, `inspectorCompFullText.js` 107, `inspectorComp.js` 138 (was 131) and `inspectorCompPanel.js` 129 (was 109). Tests: `inspectorCompFull.test.js` 204, `inspectorComp.test.js` 165, `inspector-full-tier.test.js` 169 and `default-panels.test.js` 248.

- As built (task 3.19, Unbound_Breakup; Components 4 and 14; Req 27.5–27.7, 8.2):
  - *Files.* Kernel: the new `physics/breakup.rs` (`sheds`, `run`, `MAX_BREAKUP_STEPS`, `K_BREAKUP`, `Q_FLOOR_KEV`, `DF_BREAKUP`, `DF_Q_CARRIED`) and `physics/liquid_drop.rs` (`binding_mev`, `mass_u`, `mass_or_estimate`). `decay.rs`: `step` runs the breakup, `comp_mass` reads the liquid-drop mass and is `pub(super)`, `DecayEvent::flags` is u16, and `DecayStats` gains `breakup` and `breakup_capped`. `decay_products.rs`: `StepIn::k_nucleus`. `nuclides.rs`: `direct_emission_of`, which `bound_hint` now uses. `composition_api.rs`: `target` accepts unbound (Z, N), `unbound_hint` replaces `rejection_hint`, and `nuclear_mass` reads the liquid-drop mass. `composition.rs::derive` reads it too. `ledger.rs`: `Ledger::supplied`. `free_decay.rs`: the u16 flags. `lib.rs`: the `wasm_tickle` and `wasm_tickle_hint` docs. CLI `commands.rs`: the `[tickle]` hint suffix (`hint_text`) is gone. Worker: the new `src/sim/simCoreBreakup.js` (the watch, the capture and the `breakups` read), `simCoreCompCmds.js`, `simCoreDecayCmds.js` (`DECAY_FLAGS.BREAKUP` 256 and `Q_CARRIED` 512, `DECAY_READS`), `simCoreState.js::afterStep` and `simCore.js` (READS). Page: `wasmBridgeComp.js::wasmBreakups`, `inspectorCompWhy.js` (`unboundReason` and `breakupText` replace `nucleonReason`), `inspectorComp.js` (`tickleReason` loses its `unbound` and `noNuclide` entries and its hint; `afterOp` is gone) and `inspectorCompButtons.js` (`explainBreakup`). Parity: the new `scripts/parity/opScript.js` (the op script, moved out of `composition.js`, which re-exports it), `compareComp.js` (`compSummary` counts breakup steps), `composition.js` (`cliRejections` without the hint) and the `compArb.js` doc. Doc: `docs/physics-subatomic-composition.md` (the code table, Validation, the new "Unbound_Breakup" section in place of "What a refused op says", the things to try and the CLI example).
  - *What is accepted.* `target` accepts a nucleon op whenever 1 ≤ Z′ ≤ 118 and N′ ≥ 0. A listed resonance (the 108) and a (Z, N) outside the listed range are both accepted. Still refused: `zBelowOne`, `zAboveMax`, `nNegative`, `neNegative`, `neOverflow`, `unboundAnion`, `badSlot`, `badOp`, `layerOff` and `queueFull`. `noNuclide` (8) and `unbound` (11) are never returned now. Their variants, names and `TICKLE_RESULTS` entries stay, so every other code keeps its number. Capture (task 3.23) uses `apply_op`'s validation, so it accepts unbound products the same way.
  - *Which nucleon (`breakup::sheds`).* A listed resonance sheds by the sign of its first direct emission mode (`nuclides::direct_emission_of`): n for n…4n and p for p…3p. That is the mode `bound_hint` names; a unit test checks the two agree for all 108 and that each of their chains ends bound within 4 steps. A (Z, N) outside the listed range sheds a neutron when N is past the range's neutron end, and a proton otherwise. A bound (Z, N), or Z outside 1…118, sheds nothing. A 2n or 2p mode sheds one nucleon per step, as the design asks, so ⁵H → ⁴H + n → ³H + n and ⁶Be → ⁵Li + p → ⁴He + p. ²He becomes ¹H + p, as the guidance offered, because the atom keeps one of the two protons as its nucleus. This is the design's "two protons fly apart", and NUBASE2020 has no ²He entry (³Li's p mode points outside the table).
  - *Where and when (decision).* `decay::step` decides the free neutrons first, as in task 3.21, so a breakup's neutron waits for the next boundary. It then runs `breakup::run` on each slot, in slot order, just before that slot's decay decision. After a decay whose daughter is unbound, `run` goes again, continuing the slot's step count; ⁹C β⁺ → ⁹B → ⁸Be + p happens at one boundary (15 of 16 ⁹C in the test). The breakup runs at every Decay_Clock factor, 0 included, because an unbound nucleus lives about 10⁻²² s, which no clock factor stretches. A bound slot costs one flag read and draws nothing, so a layer-on run with no unbound atom is bit-identical to task 3.21. A nucleus that the breakup leaves bound gets its own decision at the same boundary, because the breakup is not a decision: at p = 1, ¹⁰He's ⁸He also β⁻-decays then. `tests/decay_products.rs::direct_nucleon_emitters_conserve_too` therefore runs at factor 0, so each of its channels is the breakup alone.
  - *Kinematics.* Each step is `decay_products::emit` with mode n or p, `last = true`, no level and `k_nucleus` = 32 + 2·step. That gives the two-body solve, the exact momentum balance, the relativistic nucleon, the recoil cap and the task 3.6 ledger bookings. Q is the step's release (M_parent − M_daughter − m_nucleon)·c² of the composition masses (`decay::comp_mass`), computed in the same f64 order as `emit` (so a normal step's carry is exactly 0). The atom keeps its electrons. The step clears `Composition::origin` like any decay (decision): ³H + n → ³H leaves an explicit-N ³H with the table mass, so the Snapshot drops `NATURAL` (atom_builder's `COMP 4 1 2 1 0 4`, was `… 6`).
  - *Masses of unlisted (Z, N) (decision; a deviation from the plain formula).* `liquid_drop::mass_u` is Bethe–Weizsäcker with Rohlf's set (J. W. Rohlf, *Modern Physics from α to Z⁰*, 1994: a_V 15.75, a_S 17.8, a_C 0.711 with Z(Z − 1), a_A 23.7, a_P 11.18 MeV/√A), checked against Wikipedia's "Semi-empirical mass formula" table. It is anchored on the listed ground state at the near end of Z's range: M(Z, N) = M(Z, N_e) + (N − N_e)·m_n − (B(Z, N) − B(Z, N_e))/c². The plain absolute formula is off by tens of MeV for light nuclei and would put a 62 MeV neutron on ⁸H → ⁷H + n; anchored, the step releases 16.3 MeV. The mass is a function of (Z, N), so `derive` (the MD mass), the op's dE and rest-mass booking, and the breakup's Q read the same number, and the ledger closes. A Z outside 1…118 keeps Z + N u. The (6, 20) pin in `tests/composition_model.rs` moves from 26 u to 26.11 u.
  - *Q floor (decision; the design said "clamped to 0").* Kinetic energy below 1 keV (`Q_FLOOR_KEV`) is raised to 1 keV. A Q of exactly 0 has no two-body root for a moving parent: `massive` needs the release to exceed the recoil the mass change alone gives. With a floor the nucleon spawns, moves and leaves. Debt (decision): energy a step borrows is repaid from the next steps of the same breakup before any goes to their products. Only the rest is the outside's, booked with `Ledger::supplied` against the rest-mass column. The sum is unchanged, and `external` shows the net. Both kinds of step carry `DF_Q_CARRIED` (512), and their Decay_Event Q is the kinetic energy they gave. Cases: ⁶Be's first proton (own Q −0.593 MeV) borrows, and ⁵Li → ⁴He + p repays it, so the pair shares the 2p Q of 1.372 MeV and nothing is supplied. ⁷H → ⁶H + n borrows, and ⁶H → ⁵H + n repays it (99.30 keV left). ¹⁴⁸I, which the formula calls bound by S_n = 1.964 MeV, takes 1964.18 keV from `external`; ¹⁴⁹I takes 5599.58 keV over its two steps.
  - *Cap.* `MAX_BREAKUP_STEPS` = 64 per slot per frame (the queue's `MAX_PENDING_OPS`, the most nucleons one boundary's ops can add), shared by the two calls. A breakup still unbound at the cap continues at the next boundary (new frame, new keys) and counts in `DecayStats::breakup_capped`. Only a hand-set composition reaches it: (1, 100) takes 64 steps and then 34. Every step removes a nucleon and ¹H is bound, so every breakup ends; in the unit test ²³⁸U + 64 n ends bound within the cap.
  - *Draw keys.* Step s of a slot within a frame draws its nucleon direction with `rng::isotropic` on (seed, `Decay`, frame, 0, slot, k = 32 + 2s), which uses k and k + 1. Task 3.6's keys are k < 32 with sub 0, and a free particle's keys have sub 1 (task 3.21), so no key collides. The tests check every step's direction against its key.
  - *Logs.* Each step writes one Decay_Event: mode `n` (5) or `p` (9), `DF_BREAKUP` (256), plus `DF_ILLUSTRATIVE` when the parent or daughter is unlisted (liquid-drop mass), `DF_Q_CARRIED` and the task 3.6 flags (`DF_RECOIL_MEDIUM` in nearly every case). `DecayEvent::flags` widened from u8 to u16; the row stores f64 and the DE line prints the integer, so no layout changed. Each step also writes a Composition_Event with cause `decay` and dE = −Q. `DecayStats::steps` counts breakup steps too.
  - *Spot results* (`tests/breakup.rs`, `breakup.out`; 16 lone atoms, half moving at 2 pm/fs). Each step balances baryons and charge exactly, energy to 10⁻⁹ and momentum to 10⁻⁹ (a capped recoil's momentum rebuilt from `medium_kev`). The ledger sum is unchanged to 10⁻¹² of the release.

    | Breakup | Q (keV) | Nucleon (keV, largest) | Recoil |
    | --- | --- | --- | --- |
    | ⁴H → ³H + n (AME2020 −S_n) | 1599.999 | 1199.08 (1198.76 at rest) | capped: 3.5 eV kept, 401.2 keV to `medium` |
    | ⁵He → ⁴He + n | 734.999 | 587.20 | capped |
    | ⁵Li → ⁴He + p | 1965.000 | 1569.99 | capped |
    | ²He → ¹H + p (liquid drop) | 30 999.43 | 15 441.36 | capped |
    | ¹⁴⁸I → ¹⁴⁷I + n (liquid drop, floor) | 1.000 | 1.0005 | none capped; 1964.18 keV from `external` |

    - *Chains.* ⁵H: 2 steps (200.0 and 1600.0 keV). ⁶Be: 2 steps with nothing supplied. ⁸C: 4 proton steps to ⁴He. ¹H + 10 n: 8 neutron steps to ³H, nothing supplied. ¹⁴⁹I: 2 floored steps. Each step's baryons and charge balance, and each chain's energy closes (and its momentum when no recoil is capped).
    - *The maintainer's case.* On atom_builder, ³H + n through the queue is accepted at Decay_Clock factors 0, 1 and 10²². At the next boundary ⁴H → ³H + n gives one Decay_Event and two Composition_Events (the user op +1.544·10⁸ kJ/mol, since ⁴H is above ³H + n, then the breakup −1.544·10⁸). The neutron leaves the box within its birth frame.
  - *²He finding.* The formula fails at A = 2: anchored on ³He it gives ²He a Q of 31.0 MeV, where the measured pp system is unbound by well under 1 MeV. The Decay_Event, the Inspector line ("liquid-drop masses, illustrative") and the doc mark it Illustrative. A small table of light-nucleus resonance energies (²He, ⁸H and the like) would fix it; no task plans one.
  - *Inspector.* `tickle` with `why: true` reads `wasm_tickle_hint` before queueing (the target after the queued ops) and replies `{ result, hint, frame }`. The hint is non-null only for an accepted op onto an unbound nucleus, and such an op watches its slot. After the next step, `captureBreakups` keeps that atom's `DF_BREAKUP` rows from `wasm_decay_log` (no other step reads the log). The page's `breakups` read, stamped `frame + 1`, waits for that step if it arrives early and finds the kept rows if it arrives late. `pressComp` then shows `breakupText`: the chain as decay events ("⁴H → ³H + n", "⁵H → ⁴H + n → ³H + n", and for more than four steps the first two, "…", the last and the count), then `unboundReason` from the hint, plus "(liquid-drop masses, illustrative)" when a step used one. The 10 Hz refresh keeps the line while the atom shows the start or the end composition. Removed as dead: the `unbound` and `noNuclide` reasons, their "(try ³H)" suggestions, the no-hint fallbacks for an older worker, and `afterOp`. `zAboveMax` and the other refusals keep their text. Live check (`live.mjs`, `live.out`, the running dev server): ³H + n reads "⁴H → ³H + n. ⁴H is unbound: beyond the neutron drip line it sheds a neutron at once" and the atom is ³H; H + p reads "²He → ¹H + p. ²He is unbound: two protons with no neutron can’t hold together (liquid-drop masses, illustrative)"; no page error. The screenshots show the Inspector collapsed; the line was read from the DOM.
  - *Parity.* The legs already compare every Decay_Event and particle row bit for bit, so the breakup's rows, neutrons and protons are compared once the ops make them. The fixed op script (`opScript.js`) gains ³H + n at 1/32 of the run (⁴H) and two at 3/32 (⁵H, two steps), both before atom_builder's ³H decays at frame 59, and H + p at 5/32 (²He). Its old ³H + p at 5/8, which hit ³He⁺ and was refused as ⁴Li, now breaks up to ³He⁺ + p, so the script refuses only ¹H − p. `compSummary` and the Property 6 diagnostic count the breakup steps. In `tests/subatomic_parity.rs` the replay no longer writes a hint, and `generated_cases_apply_and_reject_ops_on_both_halves` asserts that the generator makes breakups. `simCoreCompHint.test.js` compares the worker's `breakups` reads with the CLI's `DE` lines bit for bit.
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`; uncommitted until the interim commit. `wasm_kernel_bg.wasm` is 684,013 B and 283,932 B with `gzip -9` (sha256 `0f69ba5c…`). Task 3.21 measured 677,852 B and 281,527 B, so this task adds 6,161 B and 2,405 B gzip. That is 13.5 % of the 2 MiB Size_Ceiling, no flag. No new export.
  - *Verification* (logs in `.check/subatomic-3.19/`).

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` (`cargo-test.out`) | 640 passed, 0 failed, 21 ignored (631 at task 3.21 plus 9 new: 5 in `tests/breakup.rs`, 1 in `alloc.rs`, 3 unit tests in `breakup` and `liquid_drop`); `start_hashes.rs` 1546.3 s, `subatomic_inactive` 84.2 s, `subatomic_parity` 14.5 s |
    | `--test breakup -- --nocapture` (`breakup.out`); `--test subatomic_parity generated -- --nocapture` (`parity-generator.out`) | 5 passed, with the spot results above; the generator's 64 cases make 37 Decay_Events, 19 of them breakup steps |
    | `capture-start.js --check` (`capture-start-check.out`) | 5078 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged (1587.7 s); no golden file or manifest cell changed |
    | `parity-presets.js baseline` (`parity-baseline.out`) | 39 scenes, 0 mismatched; atom_builder 8 atoms, 19 events, 300 ledger rows, 8 decays (5 breakup steps), 120 particle rows, 1 born, 1 rejected (184.1 s) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched, each with 8 decays (5 breakup steps) and 1 rejected |
    | `scripts/parity/experiments.js` (`parity-experiments.out`) | 15 experiments, 0 mismatched; atom_builder 600 ledger rows, 8 decays (5 breakup steps), 117 particle rows, 1 born, 1 rejected, Sim_Worker vs CLI (175.6 s). The first run printed "0 breakup" because the summary counted the hex-encoded rows. The one-line fix decodes them, and the rerun is the log. |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` (`test-node.out`) | 1247/1247 (1246 at task 3.21, plus the breakup-text test); Property 6: 32 runs (17 atom_builder), 88 Composition_Events, 2576 ledger rows, 17 Decay_Events (4 breakup steps), 38 particles spawned, 232 particle rows, 3 atoms born, 43 rejected ops |
    | `scripts/test.js browser` (`test-browser.out`) | 234/234 (56 files) |
    | live check (`live.out`) | all ok |
    | `spec.js imports`; prettier and eslint on the changed JS | imports clean (441 files); prettier and eslint clean |
    | CLI spot checks (`cli-spot*.out`) | ³H + n, H + p, ³H + 2n, and H + 10 n on atom_builder; the `DE` lines quoted above |
  - *File sizes.* No JS file passes its limit. Code: `simCore.js` 149, `inspectorCompButtons.js` 148, `simCoreCompCmds.js` 146, `compareComp.js` 144, `compArb.js` 128, `composition.js` 126 (150 before; the op script moved to `opScript.js`, 43), `inspectorComp.js` 125, `simCoreDecayCmds.js` 109, `inspectorCompWhy.js` 103, `simCoreState.js` 95, `simCoreBreakup.js` 90 (new), `wasmBridgeComp.js` 47. Tests: `inspector-composition.test.js` 287, `simCoreCompCmds.test.js` 253, `inspectorComp.test.js` 206, `experiments.test.js` 171, `compArb.test.js` 158, `compareComp.test.js` 122, `simCoreCompHint.test.js` 119, `simCoreDecayCmds.test.js` 99. Docs: `docs/physics-subatomic-composition.md` 448. This design document, already past the docs limit, grows by this note. The Rust files are outside the gate (`breakup.rs` 214 new, `liquid_drop.rs` 110 new, `tests/breakup.rs` 348 new, `decay.rs` 407, `composition_api.rs` 555).
  - *Interim commit* (the Phase B work since `d6305aa`: tasks 3.2, 3.5, 3.6, 3.21 and 3.19). The kernel, worker and parity files are shared across the tasks, so the commits follow the layers, as checkpoint 2's did: `be5e39e` kernel with the vendored Wasm, `00d9ea8` worker, `74a9d2d` Inspector, `d08c8a1` parity, then the docs and spec files. `.check/subatomic-3.19/planClosure.mjs` checked before committing that each commit's imports resolve within itself and earlier commits, and `.check/subatomic-2/treeClosure.mjs d6305aa` checked the commits.
  - *Deviations.* The 1 keV floor and the debt instead of "Q clamped to 0, the deficit to `external`". The anchored liquid-drop mass instead of the absolute formula. The breakup interleaves with the decay decisions slot by slot instead of running for all slots before any decision. Free neutrons are still decided before both, so the breakup is not literally "at the start of `decay::step`".
  - *For later tasks.* Task 3.20 (Property 27): `tests/breakup.rs::check_single` and `chain` are the per-step and per-chain checks to draw over. Task 3.23: a capture that makes an unbound product (³H + n → ⁴H by capture) should call `breakup::run` on the slot at the same boundary. Its step index must not reuse the keys of a breakup the slot already had in that frame, so pass on the count, or give the capture's breakup its own sub key. Task 3.9: the breakup's unbound anion daughters (⁵Li with 3 electrons gives He⁻) are left for the electron shedding planned there. Task 3.16: document the breakup with the decay kinematics.

### 15. Element display records (Req 28)

- *Generator.* `scripts/tables/elements/build.js` writes `src/data/elementsAll.js`, 118 frozen rows `[Z, symbol, name, color, radiusPm]`, plus a `SOURCES` block. `check.js`, in the same directory, regenerates it and fails on any difference; it is a second `tables` check in `clearstack.spec.js`.
  - *Colours.* From Jmol `PAL.argbsCpk`, cached from Jmol-SwingJS commit 709fd54.
  - *Radii.* From Pyykkö–Atsumi 2009, Table 2 single-bond radii, transcribed once into a committed CSV with the paper's citation, because the paper has no machine-readable form.
  - *Names.* The IUPAC names.
  - *Z 110–118.* Jmol has no colour, so they take the Unsupported_Fallback grey `#94a3b8` with the note "no standard colour".
  - *Size.* If the module would pass the File_Size_Gate, it splits into two halves at the next checkpoint.
- *Draw and name by Z.* `src/sim/atomDraw.js` takes the record of the composition Z for any Z, in place of `fallbackElement`, and keeps the `unsupported` marker and the Inspector's "Unsupported element (shown as inert)" tag. `DISPLAY_ELEMENTS` (He–Ne) keeps its records, and `elementsAll.js` fills the rest. The 16 `ELEMENTS` records and every layer-off draw call stay the same.
- *Audio.* `audioPeriodic.js::symbolOf` already handles a symbol. The callers that voice a Snapshot atom pass the composition Z's symbol when Z differs from the page element: `sandboxAudioTool.js::onCompositionChange` and `audioSpecies.js`. Layer-off scenes keep every call.
- *Naming parity (Req 28.6).* `bin/qas_sim/molecules.rs::sym`, `simCoreReads.js::products` and `compareComp.js::mirrorSymbol` name an Unsupported_Element atom by `composition::SYMBOLS[z − 1]`, not by its Ne host.
  - *Why no cell moves.* Only an op can make such an atom, and the Start_Hash_Manifest cells carry no ops, so every cell's stdout is unchanged.
  - *Bonds.* The pair key in `molecules.rs` keeps the element index, because bonds follow the force field.
- *Lab_Gallery.* Cards name scenes, not elements. The product rows of the experiment HUD and the molecule classifier go through `asDrawn`, which now covers every Z.

- As built (task 11.7):
  - *Files.*
    - Generator, `scripts/tables/elements/`: `build.js`, `check.js`, `sources.js` (paths, the Jmol pin, the cache), `parse.js` (`parsePal`, `readCsv`), `records.js` (`assemble` and its checks), `emit.js`, the committed `pyykko2009.csv` and `iupacNames.csv`, and `elements.test.js`.
    - Generated: `src/data/elementsAll.js` with its halves `elementsAllP1to5.js` and `elementsAllP6to7.js`.
    - Page: the new `src/data/elementsUnsupported.js`; `atomDraw.js`, `moleculeClassifier.js`, `audioPeriodic.js`, `audioSpecies.js`, `audioChord.js`, `audioChordBed.js` and `simCoreReads.js`.
    - Parity and checks: `scripts/parity/compareComp.js` and `clearstack.spec.js`. Kernel: `bin/qas_sim/molecules.rs` only.
  - *Sources.*
    - *Colours.* `PAL.java` of Jmol-SwingJS commit `709fd54f917c3707f550cc6fd3a27c4d39d280fa` (Jmol 16.5.10, 2026-10-28), from `raw.githubusercontent.com/BobHanson/Jmol-SwingJS/<commit>/src/org/jmol/c/PAL.java`. `build.js` downloads it with `/usr/bin/curl -sL -o` into the git-ignored `.check/tables/elements/sources/`, with a `manifest.json` (retrieved 2026-12-11, SHA-256 `dbfaa54f…`), as task 1.4 caches its sources. `argbsCpk` has 110 entries, the dummy atom Xx and Z 1–109, so 109 elements get a Jmol colour. Ds to Og (Z 110–118) get the grey `#94a3b8` and the note "no standard colour".
    - *Radii.* Pyykkö–Atsumi 2009, single-bond radii r1 in pm, transcribed into `pyykko2009.csv` with the citation in its `#` header.
    - *Names.* The IUPAC Periodic Table of the Elements (4 May 2022), with the 2016 recommendations for Z 113, 115, 117 and 118, transcribed into `iupacNames.csv`. The first letter is capitalised, as the page's element cards write it. The spellings are IUPAC's: aluminium, caesium, sulfur.
    - *Cross-checks* (scratch `.check/subatomic-11.7/crossCheck.mjs`, `cross-check.out`). All 118 radii equal the single-bond column of the Wikipedia "Covalent radius" table (retrieved 2026-12-11). All 118 names and symbols equal PubChem's periodic table, apart from its US spellings Aluminum and Cesium. Every Jmol colour equals PubChem's `CPKHexColor` where PubChem gives one: PubChem drops Pd's leading zeros and gives no colour for Er.
    - *Table number.* "Table 2" in the citation comes from this design. The paper itself was not available here (the author's summary PDF did not download), so the table number is not confirmed.
  - *The generated module (decision: split by period).* With 118 rows, one module would have about 168 lines, over the 150-line limit. The page already splits element data (`elements.js` with `elementsHtoF.js` and its siblings), so `emit.js` writes three files now, not at the checkpoint:
    - `elementsAll.js` (46 lines): the header with the sources, `COL`, `FALLBACK_GREY`, `NO_STANDARD_COLOUR`, `SOURCES` (the source of each column, with the Jmol URL, date and SHA-256) and `ELEMENTS_ALL`, the merged table with every row frozen.
    - `elementsAllP1to5.js` (62 lines): Z 1–54. `elementsAllP6to7.js` (72 lines): Z 55–118.
    - The text passes prettier unchanged.
  - *Row (deviation).* The row is `[Z, symbol, name, color, radiusPm]`, as designed, plus a sixth field, the note, on Z 110–118 only. The record itself then states that no standard colour exists (Req 28.2).
  - *`check.js`.* It never uses the network.
    - With `PAL.java` cached, it rebuilds the three modules in memory and compares them byte for byte.
    - Without the cache, it rebuilds them from the committed CSVs and the colours and Jmol metadata already in `elementsAll.js`, and says so. That still checks every symbol (against `nuclideFormat.js::SYMBOLS`, the page copy of `composition::SYMBOLS`), name, radius and note, and the layout. Only the colours are not compared with Jmol.
    - `build.js` takes `--offline` and `--refresh`, as the subatomic build does.
  - *Spec stage (decision: `tables` becomes a parent).* Clearstack runs a scope as the checks whose `parent` is that scope. So the Nuclide_Table check is now `tables nuclides` and the new one `tables elements`. `node scripts/spec.js tables` runs both, as `lint` runs its children, and `spec.js all` runs both. The elements check watches `scripts/tables/elements` and the three modules.
  - *Drawing (Req 28.3, 28.7).*
    - *Lookup order.* `atomDraw.js::elementOfZ(z)` returns the `ELEMENTS` record, else the `DISPLAY_ELEMENTS` record, else `elementsUnsupported.js::unsupportedElement(z)`, else (past 118) `fallbackElement`. `recordOf(sym)` uses the same order by symbol.
    - *The Unsupported_Element record.* It carries the IUPAC name, the Jmol colour with a glow of it, `colorNote`, `radiusPm`, a `covRadius`, `unsupported: true` and `maxBonds: 0`, and has no isotope list or configuration. `unsupportedElement` returns null for the 21 kernel elements, so only Unsupported_Elements get one.
    - *Render-by-Z rule.* Unchanged from task 1.14: an atom draws by Z only when Z is not its page symbol's element. So every layer-off draw call, the 16 records and the Element_Palette stay the same, and `DISPLAY_ELEMENTS` keeps He–Ne.
    - *Drawing radius (decision).* The 16 page `covRadius` values are display values, compressed against the covalent radii: H 32, C 46, K 77 for r1 = 32, 75, 196 pm. An Unsupported_Element's `covRadius` is its r1 on the least-squares line through the 16 page elements' (r1, covRadius) pairs. The line is computed at load, a = 25.65 and b = 0.2667, giving Al 59, Xe 61, Pb 64, Og 68, U 71 and Cs 88. Using r1 directly would draw Xe at 131, almost twice iodine's 70. `radiusPm` keeps r1 for the splat elements of task 11.10.
  - *Naming (Req 28.3, 28.5).*
    - *Inspector card.* `inspectorCompPanel.js::cardName` already reads `recordOf`, so the card says "Xenon-128" without an edit to the task 11.6 files. `inspectorAtom.js` names nothing (its quark canvas reads Z), so it is unchanged.
    - *Classifier.* A lone atom takes `DISPLAY_ELEMENTS[sym] ?? unsupportedElementOf(sym)`, so ¹²⁸Xe⁺ reads "Xenon Ion" (Xe⁺), with "Lone xenon; every pair with it is non-bonding in this model". That holds for an Unsupported_Element, because its Ne host row is non-bonding (D4).
    - *Summary bar and species list.* The Inspector summary already took `symbolOf(comp.z)` ("Xe selected · Xenon Ion (Xe⁺)"). The species list and the HUD product rows go through the classifier.
  - *Audio (Req 28.4).*
    - *Census.* In `audioSpecies.js::speciesCensus`, a species' element is the symbol of the composition Z when Z is not the element of the atom's Snapshot index (by `EL_SYMBOLS`). So Xe on the Ne host row is voiced as Xe. He, Li, Be, B and Ne (indices 16–20, which the 16-element audio tables do not name) had no Element_Note before and now get theirs.
    - *Tie order.* `audioPeriodic.js::elementOrder` sorts an index as itself and a symbol after every index, by Z. The census sort, `audioChord.js::elementCensus` and the pad's note order in `audioChordBed.js` use it, so a mixed census sorts the same way every time. For an index it is the old order, so layer-off scenes make the same calls.
    - *Tool blip.* `sandboxAudioTool.js::onCompositionChange` already voiced `symbolOf(comp.z)` (task 1.13), the atom's Z before the op, so it is unchanged. A +n on the ¹²⁸Xe blips Xe.
  - *Naming parity (Req 28.6).*
    - *CLI.* `molecules.rs::sym(st, i)` gives `composition::symbol(z)` for a slot marked unsupported, else the element row's symbol. The molecules line (`formulas`), `atom_list`, `traj_frame` and `dipoles` use it. `bond_counts` and `bond_list` keep the element-index pair key.
    - *Worker.* `simCoreReads.js::products` reads `get_composition` and names a flagged atom by `ELEMENTS_ALL`. It imports `../data/elementsAll.js` (worker scope has no import map), so `simCoreReads.js` joins `WORKER_SCOPE`, the import-alias exemption in `clearstack.spec.js`.
    - *Harness mirror.* `compareComp.js::mirrorSymbol` is now `drawSymbol`.
    - *Not changed (decision).* The `--atoms` element column (`output.rs::print_atoms`) still names the element row in use (`Ne`), as its doc and D4 state. It is the force-field view that the Golden_Test `final_atoms` files compare, and its composition columns already name the nuclide (`128Xe`). The task 11.3 note expected this column to change here, but this component names only `molecules.rs::sym`.
    - *No existing output changes.* `.check/subatomic-11.7/unsupportedScan.mjs` loaded the 39 catalog scenes and the two JSON fixtures (5455 atoms) and read the `--comp` flags at frame 0 and frame 50. No atom is unsupported (`unsupported-scan.out`). `capture-start.js --check` confirms it (below).
    - *Three legs.* `namingParity.mjs` ran three cases through `caseLegs.js::runCase`. In each, the CLI molecules line, the worker Product_Counts and the mirror are equal, and all three hashes agree:
      - mol_nacl, Na⁺ + 2p: `{Al: 1, Cl: 1}`;
      - atom_builder, Na⁺ + 2p and Cl⁻ − 2p + p: `{Al: 1, H: 3, H2: 1, S: 1}`;
      - atom_builder, Na⁺ + 2p − p: `{ClMg: 1, H: 3, H2: 1}`.
  - *Wasm.* Only the CLI binary changed. A rebuild with `node scripts/build-wasm.js` gave byte-identical vendored files: `wasm_kernel_bg.wasm` is still 560,769 B, sha256 `ca678fbf…`. The gzip growth is unchanged at +71,583 B, which was 2,145 B under the 72 KiB cap that OD18 later retired.
  - *Tests.*
    - `elements.test.js` (2 tests): the `PAL.java` reader and its errors; the CSV reader; the 118 records, with the kernel's symbols, Xe, the nine notes and the IUPAC spellings; the committed modules equal the emitter's output; a wrong symbol or a missing row is reported.
    - `atomDraw.test.js`: Al now has its record (Aluminium, `#bfa6a6`, 126 pm). ¹²⁸Xe⁺ draws in `#429eb0` with an Xe label and reads "Xenon Ion". Og is grey with its note.
    - `simCoreSnapshotComp.test.js`, on the vendored Wasm: Na⁺ + 2p gives ²⁵Al flagged unsupported, and both the Product_Counts and the species census name it Al.
    - `molecules.rs::an_unsupported_element_is_named_by_its_z`: atom_builder's Na⁺ + 2p gives `Al` in `sym`, the formulas, `atom_list` and `traj_frame`, and no `Ne`.
  - *Verification* (logs in `.check/subatomic-11.7/`).

    | Check | Result |
    | --- | --- |
    | `elements/build.js` (online, then `--offline`) and `check.js` | 118 records, 109 Jmol colours, Ds–Og grey with the note; OK with and without the cache |
    | `spec.js tables` (also `tables elements`, `tables nuclides`) and `spec.js imports` | OK |
    | `cargo test --release --features cli` | 551 passed, 0 failed, 19 ignored; `start_hashes.rs` 1655 s |
    | `capture-start.js --check` | 5078 cells identical, 62 within `allowed_changes`, 8 load rejections unchanged (1606.8 s) |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched (atom_builder: 7 atoms, 7 events, 1 rejected) |
    | `scripts/parity/experiments.js` | 15 experiments, 0 mismatched |
    | Naming parity (`namingParity.mjs`) | 3 cases, 0 mismatched |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1214/1214 |
    | `scripts/test.js browser` | 229/229 (54 files) |
    | `build-wasm.js` | vendored files byte-identical |
    | Live check (`live.mjs`, 1024×768 touch, noReload hook) | 15/15, no page errors |

    - *Live check.* In atom_builder with the layer on, an iodine placed with the Place tool and given + p becomes ¹²⁸Xe. With the clouds off the canvas strokes it in `#429eb0` and labels it Xe 128 +1. With the clouds on it shows its Nucleus_Marker and the Xe label: it has no Orbital_Fit until task 11.10. The Inspector card reads "Xe · Xenon-128 · q = +1 · [Kr] 4d¹⁰ 5s² 5p⁵" with the Unsupported tag. The summary bar reads "Xe selected · Xenon Ion (Xe⁺)" and the species list "1× Xe⁺ Xenon Ion". In knallgas_3d with the layer off, all 192 atoms draw from their own `ELEMENTS` records with their old labels, clouds on and off.
    - *Screenshots.* `1024x768-touch-128Xe-clouds-{off,on}.png`, `-inspector-128Xe-card.png`, `-inspector-128Xe.png`, `-species-128Xe.png` and `-knallgas_3d-clouds-{off,on}.png`.
  - *File sizes.* No file passes its limit. Code: `elementsAll.js` 46, `elementsAllP1to5.js` 62, `elementsAllP6to7.js` 72, `elementsUnsupported.js` 85, `atomDraw.js` 115, `moleculeClassifier.js` 115, `simCoreReads.js` 111, `audioSpecies.js` 49, `audioPeriodic.js` 92, `audioChord.js` 118, `audioChordBed.js` 129, `compareComp.js` 127, `clearstack.spec.js` 92; the generator files are 45 to 121. Tests: `atomDraw.test.js` 152, `simCoreSnapshotComp.test.js` 131 and `elements.test.js` 76. The CSVs and the Rust file are outside the gate.

### 16. Composition clouds (Req 29)

- *Charge state (Req 29.1, 29.2).* `splatCharge.js::chargeStates(q, Z)` clamps to [minState(Z), Z] instead of [minState(Z), min(3, Z)]. Since `derive` keeps q = (Z − e) + polarisation, the drawn states centre on the composition's e. A bare nucleus (e = 0, q = Z) gives state Z, which `configuration` turns into no subshells, so no cloud is drawn. The Nucleus_Marker label then shows the charge, for example "He²⁺". Only atoms with q > 3 change, and no layer-off atom reaches that, so the 16 elements draw as before (Req 29.8).
- *Configuration.* The renderer keeps `slaterRules.js::configuration(Z, q)`: a cation loses its highest-n electrons first (Fe²⁺ is [Ar] 3d⁶), and an anion continues the Madelung order. For every e ≤ 18 this equals the isoelectronic Madelung filling of e electrons. For d- and f-block cations it is the more physical rule, and it differs from the kernel's `subshell_occupancy(ne)`, which the Inspector shows with an Illustrative tag (OD14).
- *Elements (Req 29.3).*
  - *Lookup.* `splatElements.js::splatElementOfZ(z)` returns a splat element for every Z 1–118 from `elementsAll.js` (colour, radius) and `DISPLAY_ELEMENTS`.
  - *f electrons.* `orbitalFitLookup.js::atomOrbitals` gives an f subshell the s shape of its n*, spherically averaged, as `orbitalSampling.js::ORBITALS[3]` already does for sampling, instead of `null`.
  - *Density_Mode.* `densityMixture` uses `DENSITY_FITS` and then `DENSITY_FITS_EXT` for a neutral atom, and `shellDensity` otherwise. `shellDensity` sums the subshells' s shapes, which needs no per-element fit.
- *Extension fits (Req 29.5–29.7).* `scripts/orbitals/fitOrbitalsExt.js` reuses `build.js`, `modules.js` and `emit.js` unchanged, with its own element and shape lists.
  - *What it fits.* Density_Mode fits for He, Li, Be, B and Ne, using Z from `DISPLAY_ELEMENTS`. Their orbitals need no new shape, because n* 1 and 2 are committed. It also fits the n* sets that Z ≤ 118 needs beyond the committed ones: n* = 4.2 (s, p, sp, sp², sp³, d) for n = 6 and 7, and the d sets at n* = 3.7 and 4.0 for the 4d and 5d.
  - *What it writes.* `src/sim/splat/orbitalShapes3_7d.js`, `orbitalShapes4d.js`, `orbitalShapes4_2.js`, `orbitalShapes4_2h.js`, `orbitalShapes4_2d.js`, `orbitalDensityExt.js`, and the index `orbitalFitsExt.js` (`ORBITAL_SHAPES_EXT`, `DENSITY_FITS_EXT`, `ORBITAL_FIT_WORST_EXT`).
  - *Lookup.* `shapeOf` reads `ORBITAL_SHAPES` and then `ORBITAL_SHAPES_EXT`.
  - *What it never writes.* `fitOrbitals.js`, `orbitalFits.js`, `orbitalDensity.js` and the committed shape modules. So `node scripts/orbitals/fitOrbitals.js --check` stays byte-identical (Req 29.6), and `fitOrbitalsExt.js --check` guards the new modules (Req 29.7).
  - *Bound and cost.* Every fit keeps the ORBITAL_FIT_BOUND of 0.1. The d set at one n* takes a few minutes on one core, the same as the committed sets.
- *Illustrative_Marker (Req 29.4).* The cloud label (`rendererCloudLabels`) adds the tag when the element is a Madelung exception (the `inspectorComp.js` list, extended to Z 118: Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, La, Ce, Gd, Pt, Au, Ac, Th, Pa, U, Np, Cm, Lr), when the atom is a d- or f-block ion, when the cloud has an f subshell, or when Z ≥ 87, where relativistic effects break Slater's rules.
- *Scope.* No kernel file changes. The Snapshot already carries Z and e, so the Golden_Test and the Start_Hash_Manifest cannot move.

- As built (task 11.9):
  - *Files.* `scripts/orbitals/fitOrbitalsExt.js` (the builder, with `--check`), `extModules.js` (the lists `EXT_DENSITY` and `EXT_SHAPES`, and the sources of the density and index modules) and `fitOrbitalsExt.test.js`. The builder writes `src/sim/splat/orbitalShapes3_7d.js`, `orbitalShapes4d.js`, `orbitalShapes4_2.js`, `orbitalShapes4_2h.js`, `orbitalShapes4_2d.js`, `orbitalDensityExt.js` and the index `orbitalFitsExt.js` (`ORBITAL_SHAPES_EXT`, `DENSITY_FITS_EXT`, `ORBITAL_FIT_WORST_EXT`). Nothing imports them yet; task 11.10 wires them into the lookup.
  - *Reuse (deviation: two optional parameters).* The design said `build.js`, `modules.js` and `emit.js` stay unchanged. Two optional parameters let the extension reuse them instead of copying code:
    - `build.js::buildDensity(symbol, Z = ELEMENTS[symbol].Z)`, because He, Li, Be, B and Ne are not in `ELEMENTS`. The Z comes from `DISPLAY_ELEMENTS`.
    - `modules.js::shapeModules(ns, set, by)`, so that the new shape modules name `fitOrbitalsExt.js` in their GENERATED header.
    - `modules.js` also exports `densityEntry`, the one-element line `densityModule` already wrote, so both density modules share one format. With the defaults, every committed module is byte-identical (see *Verification*).
  - *The d sets at n* = 3.7 and 4.0.* `fitShapes` has no d-only mode, and `shapes.js` is at its 150-line limit, so the builder runs the full `buildShapeSet(ns, true)` and keeps the d forms. Each fit is seeded by its own key (`dxy|3.7`), so the d set does not depend on the other forms. The s, p and hybrid forms it refits are compared with the committed `orbitalShapes3_7{,h}.js` and `orbitalShapes4{,h}.js` but never written. They are byte-identical, which shows the extension runs the committed pipeline. The refit costs about 30 s per n*.
  - *Errors.* Normalised L2 error on the 72×40×80 grid after rounding, against the bound of 0.1. Each set's d_xy, d_x²−y², d_xz and d_yz share one error, and so do its p forms.

    | Set | s | p | sp, sp², sp³ | d (d_z²) |
    | --- | --- | --- | --- | --- |
    | n* = 3.7 (4d) | committed | committed | committed | 0.0526 (0.0742) |
    | n* = 4.0 (5d) | committed | committed | committed | 0.0482 (0.0728) |
    | n* = 4.2 (n = 6, 7) | 0.0056 | 0.0459 | 0.0401, 0.0334, 0.0309 | 0.0457 (0.0718) |

    The Density_Mode errors are He 0.0097, Li 0.0170, Be 0.0170, B 0.0171 and Ne 0.0171. `ORBITAL_FIT_WORST_EXT` is s 0.0056, p 0.0459, hybrid 0.0401, d 0.0742 and density 0.0171. The committed worst d is 0.0828 (n* = 3, d_z²).
  - *Coverage.* Together with the committed shapes, every valence subshell that `valenceShell(Z, q)` gives for Z 1–118 and q from Z − 1 to −2 has a shape for its n* and form, with an f taking the s of its n*. Every s with n* > 1 has its three hybrids.
  - *Run time.* 160 s to write and 160–167 s for `--check`, on one core (165–370 s wall while other work loaded the machine). On the same machine `fitOrbitals.js --check` takes 169–174 s and `fitTextbook.js --check` 77–87 s.
  - *Sizes.* The seven modules total 36,783 B (10,772 B gzip). The largest is `orbitalShapes4_2h.js` at 8,003 B, and `orbitalDensityExt.js` is 1,157 B. The committed faithful set is 66,766 B (21,743 B gzip). The modules have 33–135 lines. They stay under the 150-line limit through the committed grouping (s, p and sp; sp² and sp³; the d set), not through an exemption.
  - *Loading (recommendation for task 11.10).* No module is large, so a static import from `orbitalFitLookup.js` is recommended. The lookups run synchronously when a mixture is first cached, and lazy loading would need a pending state for a transmuted heavy atom. A static import adds seven module requests and 10.8 KB gzip to the page load. If the default scenes should load nothing new, 11.10 can import `orbitalFitsExt.js` dynamically on the first lookup that `ORBITAL_SHAPES` cannot serve, and import `orbitalDensityExt.js` statically, because atom_builder reaches He in two ops.
  - *Verification* (logs in `.check/subatomic-11.9/`).
    - `fitOrbitals.js --check` (all 12 modules) and `fitTextbook.js --check` (all 5 modules) report every committed module byte-identical, both before and after the change.
    - `fitOrbitalsExt.js --check` reports the seven modules and the four refitted committed modules identical and exits 0 (`fitOrbitalsExt-check-final.out`). With He's stored error in `orbitalDensityExt.js` changed from 0.0097 to 0.0098, it names that file and exits 1 (`fitOrbitalsExt-check-tampered.out`). The file was then restored from a copy and compared byte for byte.
    - `node --test` passes 17 tests: the 5 of `fitOrbitalsExt.test.js` and the existing `fitOrbitals.test.js`, `fitTextbook.test.js` and `orbitalFits.test.js`. The new tests check the following:
      - The n* = 4.2 s shape, the five Density_Mode fits and the seeded n* = 4.2 p_z rebuild exactly.
      - Every extension fit is within the bound, has 4–16 Gaussians, is not already a committed form, and has the stored worst error of its family.
      - Every subshell above has a shape.
      - The new shapes, scaled in pm to the lightest and heaviest neutral element that uses them, keep their stored error within 0.005: Y and Ag (4d), Lu and Au (5d), Cs and Og (n* = 4.2 s and hybrids), Tl and Og (p), and Lr and Rg (6d).
    - No kernel, cargo or renderer file changed.

- As built (task 11.10):
  - *Files.*
    - Renderer: `src/sim/splat/splatCharge.js` (the clamp), `splatElements.js` (`splatElementOfZ` for every Z), `orbitalFitLookup.js` (the extension and f), `splatLobeList.js` (lobe symbols by `splatElementOfZ`), `splatScene.js` (doc only), the new `splatIllustrative.js`, `src/sim/rendererCloudLabels.js` and `rendererCloudLabelDraw.js` (the marker), and `src/sim/shellConfig.js` (exports `dfBlock` and `madelungException`). `src/data/elementsDisplay.js` changed only in its doc comment, which said He–Ne draw no cloud.
    - Tests: the new `src/sim/splat/splatComposition.test.js` (5 tests) and one new test in `rendererCloudLabels.test.js`. `atomDraw.test.js`, `splatScene.test.js` and `elementTable.test.js` assumed that He and Al have no cloud and He no Density_Mode fit, and now assert the opposite.
    - No kernel, Wasm, fit module, golden or manifest file changed. `splatMixtures.js` is unchanged.
  - *Charge state (Req 29.1, 29.2).* `chargeStates(q, Z)` clamps q to [minState(Z), Z]. `Q_MAX` is removed; nothing imported it. For q ≤ 3 the clamp equals the old one, so every page element from −2 to +3 gets the same states and the same mixtures (Req 29.8). A bare nucleus (q = Z) is one state with no electrons. It has an empty mixture in every Cloud_Mode, so the renderer skips it (`am.parts` is empty), and only its Nucleus_Marker and label draw. Be⁴⁺ and C⁶⁺ are bare now; before, they drew a Be³⁺ and a C³⁺ cloud.
  - *Elements (Req 29.3).* `splatElementOfZ(z)` returns the same `SPLAT_ELEMENTS` object as before for the 16 page elements. Every other Z from 1 to 118 gets a frozen entry, built once from its Element_Display_Record. Outside 1–118, and for a non-integer z, it returns null.
    - *Colour.* The entry takes the colour the canvas draws the atom in, in `atomDraw.elementOfZ`'s order: the `DISPLAY_ELEMENTS` colour for He–Ne, else the Unsupported_Element record's (Jmol, or the grey of Z 110–118).
    - *Radius (decision).* `covRadius` is the raw Pyykkö–Atsumi r1, as task 11.7 kept it. No cloud path reads it: the mixture is sized by Slater's n*·a₀/Z_eff (`shellUnit`). The electron-weighted ⟨r⟩ is 39.7 pm for He⁺, 46.7 pm for He, 125.3 pm for I, 115.5 pm for Xe, 110.8 pm for Xe⁺ and 126.6 pm for Og. Only `bondLength` reads the radius, as a pm bond length, which the page's compressed drawing radius would not give.
    - *Kernel index.* `splatElement(el)` is unchanged: indices 16–20 still have no entry. Only v1 Snapshots and test fixtures go by the index.
  - *Lookup.*
    - `shapeOf` reads `ORBITAL_SHAPES`, then `ORBITAL_SHAPES_EXT`.
    - `densityFit` reads `DENSITY_FITS`, then `DENSITY_FITS_EXT`, so `densityMixture` draws He–Ne's fits for a neutral atom. Deviation: the extension is read in `densityFit`, not in `densityMixture` as the task says. The result is the same, and `splatMixtures.js` stays at 150 lines.
    - `atomOrbitals` gives an f subshell one orbital of form `f`, holding all its electrons, with the s shape of its n* scaled by the subshell's 1/ζ. Its lobe key is `4f` and its label "4f". In the textbook style it keeps that faithful s, as every s does.
    - *Coverage.* `splatComposition.test.js` checks every Z from 1 to 118 and every state from minState(Z) to Z − 1, about 7000 states. Every orbital has a mixture, and the Density_Mode and Orbitals_Mode electrons equal the valence count.
    - *Sanity check, not the task 11.11 test.* For e ≤ 18, over the 1998 drawable states, the mean radius never grows with Z (`property23-sanity.out`).
  - *Loading (decision: static).* `orbitalFitLookup.js` imports `orbitalFitsExt.js` statically, as task 11.9 recommended.
    - *Why.* Mixtures are cached when first built (`stateMixture`, `lobeMixture`, `mixturePeak`). A lazily loaded module would leave those caches without the extension, or draw a transmuted heavy atom with no cloud until it arrived.
    - *Cost* (`loadTime.mjs`, 9 fresh WebGPU contexts per run). The page requests 456 JS modules (2,231,943 B), and the 7 extension modules are 36,783 B (1.6 %) of that.
    - *Times.* The medians of DOMContentLoaded, load and first clouds were 477, 748 and 759 ms before, on a busy machine (load 489–2666 ms), and 323, 481 and 499 ms in the first after run (324, 482 and 500 ms in the second). No regression is measurable. The before run's module count is not usable, because it read the resource-timing buffer, which holds only 250 entries.
  - *Illustrative_Marker (Req 29.4).*
    - *Rule.* `splatIllustrative.js::cloudIllustrative(Z, net, q)` is true when the cloud draws electrons and any of these holds: Z ≥ 87; Z is a Madelung exception; Z is a d- or f-block element with net ≠ 0; or a drawn state has an open f subshell.
    - *Exception list.* The list is `shellConfig.js`'s, extended to Z 118 as this component says, with Ac, Th, Pa, U, Np, Cm and Lr added. Side effect: the Inspector's configuration tag (`configIllustrative`) now also shows for those seven elements when neutral.
    - *Drawing.* `rendererCloudLabelDraw.js::illustrativeMark(v)` reads the atom's Snapshot composition (z, net) and its partial charge. A marked label gets a raised amber (`#fbbf24`) "≈" after its charge, and its box widens by one glyph. Only that label's entry in `lastCloudOverlay().boxes` carries `mark: '≈'`.
    - *Glyph (decision).* The canvas has no room for the Inspector's "illustrative" word tag, so the marker is "≈", read as "approximately". The corner orbital label already says why the clouds are illustrative.
    - *Cases.* Xe⁺ is a main-group ion, so it has no marker. Fe⁺ is a d-block ion, so it has one. A bare nucleus has no cloud and no marker. Among the page elements only an Fe ion meets a case, and no catalog scene has one.
  - *Bare-nucleus label (Req 29.1).* This needed no code change. With the layer on, `labelCharge` already shows the net charge Z − e, so the marker's label reads "H +1" or "He +2". With the layer off a bare nucleus cannot occur, because only an op removes the last electron.
  - *Canvas fallback, Canvas_LOD and Renderer_Readout.* No part of them depends on the element. The live Canvas run drew the compact mixtures of He⁺ (1s), Xe⁺ (5s, 5p) and Fe⁺ (4s, 3d). The Canvas_LOD picks atoms by position, and the identity probe below shows its draws unchanged. The Renderer_Readout reads as before, for example "splat-canvas (clouds on the Canvas), 21 splats".
  - *Byte identity, layer off.* Logs are in `.check/subatomic-11.10/`.
    - *Probe* (`identity.mjs`). It runs WebGPU on Metal, and Canvas with `navigator.gpu` hidden. Each scene (knallgas_3d, water_liquid, mol_h2o) is loaded while the sim is paused, with seed 1 at frame 0. For each of the 3 Cloud_Modes × 2 Lobe_Styles it records: the layer state; the Renderer_Readout face; `lastAtomPass()`; `lastCloudOverlay()` counts and a hash of the label boxes; SHA-256 of the density records, the summed Orbitals mixtures and the lobe records with their Gaussians and lobe list, built from that frame's Snapshot and view; and SHA-256 of a screenshot of the two canvases.
    - *Comparison* (`compareIdentity.mjs`). Two before runs and three after runs were compared. A config is compared only with a before run on the same Snapshot input and draw path, and the readout's timed Canvas_LOD frame rate is masked.
    - *Result.* 90 configs were compared and all 90 are identical in every field. 18 were not compared: in one Canvas run the boot scene loaded once more, so every atom id moved by 65,536 and the Snapshot input differed. 89 of the 90 screenshots equal a before run's. The remaining one is a timing case: the Canvas_LOD budget fell to the plain glow between the probe and the screenshot, and that screenshot equals the before runs' plain-glow screenshot.
    - *Controls.* The two before runs differ only in their WebGPU screenshots, which alternate between two values from run to run, and in the timed Canvas_LOD path (`identity-compare-control.out`).

      | Renderer, scene (combined, faithful) | Path | Atom pass: symbol / body / ghosts / fog | Markers, labels | Density, lobe records | Same as before |
      | --- | --- | --- | --- | --- | --- |
      | WebGPU knallgas_3d | webgpu | 192 / 0 / 0 / 0 | 192, 191 | 864, 424 | yes |
      | WebGPU water_liquid | webgpu | 384 / 0 / 0 / 0 | 384, 212 | 2304, 1257 | yes |
      | WebGPU mol_h2o | webgpu | 3 / 0 / 0 / 0 | 3, 3 | 18, 10 | yes |
      | Canvas knallgas_3d | splat-canvas, Canvas_LOD | 64 / 128 / 58 / 55 | 64, 64 | 293, 116 | yes |
      | Canvas water_liquid | splat-canvas, Canvas_LOD | 64 / 320 / 209 / 125 | 64, 35 | 399, 220 | yes |
      | Canvas mol_h2o | splat-canvas | 3 / 0 / 0 / 0 | 3, 3 | 18, 10 | yes |

    - *Orbital_Gallery.* Before and after (`gallery-{before,after}/`), all 352 PNGs (12 sheets and 340 tiles, WebGPU and Canvas) are byte-identical (`gallery-diff.out`). `gallery.json` is identical apart from its timestamp.
  - *Live check* (`live.mjs` with `liveProbe.mjs`, `live.out`). It ran at 1024×768 with the noReload hook, once on WebGPU with the task 15.2 flags and once on Canvas without WebGPU. All 44 checks passed with no page errors. In atom_builder, with the layer and the clouds on:
    - ¹H − e gives a bare proton: no density or lobe record, the marker, and "H +1".
    - + p is refused with "²He is unbound: two protons with no neutron can't hold together (try ³He)".
    - + n gives a bare deuteron. Deviation: this step is added because ¹H + p is the unbound ²He.
    - + p gives ³He²⁺: no cloud, and "He +2".
    - + e gives He⁺ with its 1s lobe, and + e gives He with its closed 1s² shell and the Density_Mode extension fit.
    - A placed I + p gives Xe⁺: a cloud (5s, 5p), "Xe +1" and no marker.
    - A placed Fe − e gives Fe⁺: a cloud (4s, 3d) and "Fe +1 ≈".
    - *Screenshots.* `{webgpu,canvas}-{bare-proton,He2plus,He1plus,He,Xe1plus,Fe1plus}.png`.
  - *Observed, not changed.* The molecule classifier writes a lone ion's charge as its sign only (`moleculeClassifier.js`, line 43). So ³He²⁺ reads "Helium Ion (He⁺)", and Mg²⁺ reads "Mg⁺". A fix would rename species in layer-off scenes, so it is left as a maintainer decision. *Fixed at checkpoint 12* (Component 20, As built (checkpoint 12)).
  - *Verification.*

    | Check | Result |
    | --- | --- |
    | `scripts/test.js node` | 1220/1220 |
    | `scripts/test.js browser` | 229/229 (54 files) |
    | `fitOrbitals.js --check` | all 12 modules identical, 168 s |
    | `fitTextbook.js --check` | all 5 modules identical, 77 s, exit 0 |
    | `fitOrbitalsExt.js --check` | 7 extension and 4 committed modules identical, 163 s |
    | Perf harness (noReload) | 7 of 8 budgets pass; the accepted Trap drag → drawn tail fails, at 1.5 frames against ≤ 1 (2 frames at checkpoint 2) |
    | `spec.js imports`, `code lines`, `tests` | OK; the same 15 code and 1 test violations as before, none in a file this task changed |
    | prettier and eslint on the changed files | clean |

    - *Perf.* knallgas_3d 58.0 fps (checkpoint 2: 58.2), water_liquid 30.4 fps (30.9), sim isolation 0.2 % and 3.5 %, Selection 1 frame, Trap Command 1.7 ms, Slingshot 1 frame.
  - *File sizes.* No file is over its limit. Four code files are at exactly 150 lines: `splatCharge.js`, `splatLobeList.js`, `rendererCloudLabels.js` and `rendererCloudLabelDraw.js`. The others are `splatElements.js` 71, `orbitalFitLookup.js` 135, `splatIllustrative.js` 45, `splatScene.js` 90 and `shellConfig.js` 106 lines. Tests: `splatComposition.test.js` 120, `rendererCloudLabels.test.js` 236, `atomDraw.test.js` 153, `splatScene.test.js` 134 and `elementTable.test.js` 87 lines.

### 17. Ionization_Table and electron-op energies (Req 30)

- *Sources.*
  - *NIST ASD.* The ionization-energy CSV for H–Og (research above), cached like the AMDC files. It gives 6019 stages for Z 1–110: Z 1–103 complete, Z 104–110 partial, Z 111–118 none.
  - *Ning and Lu 2022.* Their Table, transcribed once into the committed `scripts/tables/subatomic/data/ea-ning-lu-2022.csv` (Z, EA in eV, uncertainty, bound or unbound, and the paper's reference key), because the paper has no machine-readable form. The transcription is read twice by separate passes, and `check.js` checks that every bound EA is positive and every unbound element has no value.
- *Files.* `reference/ionization.subatomic.v1.json` holds `ie[z][q] = { ev, unc, mark }`, where mark is `''`, `[]` (semi-empirical) or `()` (theoretical), and `ea[z] = { ev, unc, bound }`. `wasm-kernel/src/tables/ionization.inc` holds `IE_EV: [f64; 7021]`, indexed by z(z − 1)/2 + q for Z 1–118 with NaN for a stage NIST does not list, `IE_FLAGS: [u8; 7021]`, `EA_EV: [f64; 119]` and `EA_BOUND: [u8; 119]`. That is about 63 KB of data in the Wasm_Build, measured in the Size_Record rather than fitted under a cap (D21). The build, the cache and `check.js` follow the Nuclide_Table pattern.
- *Semantics (Req 30.4–30.6).* For an atom of net charge q = Z − e:
  - −e books dE = +IE(Z, q), the ionization energy of the ion with charge q.
  - +e with q ≥ 1 books dE = −IE(Z, q − 1), because recombination releases the energy of the stage it restores.
  - +e with q = 0 books dE = −EA(Z) when the anion is bound.
  - +e with q = 0 and an unbound anion, or with q ≤ −1, is refused with code 12 `unboundAnion` (Req 30.7). The Inspector says "N⁻ is not stable: nitrogen does not bind an extra electron" or "No atom binds a second extra electron: O²⁻ exists only inside crystals and solutions".
- *Missing stages (Req 30.8).* A stage with no NIST value gets IE ≈ 13.605693 eV·(Z_eff/n*)² for the outermost electron of the q-ion, with Z_eff and n* from Slater's rules: the formula `slaterRules.js` and `composition.rs` already share, ported to Rust. It is flagged so the Inspector can mark it.
- *Round trip (Req 30.10).* −e followed by +e uses IE(Z, q) twice with opposite signs, so the two dE values cancel exactly in f64. This replaces task 1.9's NaN.
- *Booking (Req 30.9).* As in Component 6: `ionization` += dE and `external` += dE. The `CE` line and `wasm_comp_events` carry the dE.
- *Inspector.* The composition section adds "next ionization: 10.45 eV", or "electron affinity: 3.06 eV" for a neutral atom, from a small generated page module `src/data/ionization.js`, about 7000 values, split if it passes the File_Size_Gate. The `[]` and `()` marks show as an Illustrative_Marker.
- As built (task 3.17):
  - *Files.*
    - Pipeline (`scripts/tables/subatomic/`): `sourcesIon.js` (paths, citations, the NIST download), `parseIon.js` (the NIST CSV, the transcription, the paper's `0.754203832(4)` notation), `ionAssemble.js` (the JSON), `ionValidate.js`, `emitIonInc.js`, `emitIonPage.js`, `ionTier.js` (sources → JSON → outputs, and `checkIon`), the test `ionFiles.test.js`, and the committed transcription `data/ea-ning-lu-2022.csv`. `build.js` and `check.js` call them; `clearstack.spec.js` adds the page modules, the CSV directory and `.csv` to the `tables nuclides` watch.
    - Generated: `reference/ionization.subatomic.v1.json`, `wasm-kernel/src/tables/ionization.inc`, `src/data/ionization.js` with its halves `ionizationZ1to59.js` and `ionizationZ60to118.js`.
    - Kernel: the new `physics/ionization.rs` (`ie`, `ea`, `makes_unbound_anion`, `slater_ie`, `stage`, the flag constants), `composition_api.rs` (`CompError::UnboundAnion`, `target`, `electron_de_ev`), `physics/mod.rs`, and doc comments in `lib.rs` and `bin/qas_sim/output.rs`.
    - Page: `src/sim/ionizationEstimate.js` (the Slater estimate), `src/sim/inspectorCompIon.js` (the line, the marker, the `unboundAnion` reason), `inspectorComp.js`, `inspectorCompPanel.js`, `simCoreCompCmds.js` (`TICKLE_RESULTS[12]`) and `src/index.html` (`#inspIonization`, `#inspIonTag`).
  - *NIST ASD source.* `https://physics.nist.gov/cgi-bin/ASD/ie.pl?spectra=H-Og&units=1&format=2&order=0&at_num_out=on&ion_charge_out=on&e_out=0&unc_out=on`, fetched with `/usr/bin/curl -sL -o` on 2026-12-12 into the cache as `nist-asd-ie-v5.12-H-Og.csv` (376,221 B, SHA-256 `9220f2bcb8ddaa3234b1c4e8ee36a37c36a331f9473872f84dd73db236fab0b9`). The HTML form of the same request cites "NIST Atomic Spectra Database (ver. 5.12)", doi:10.18434/T4W30F. Two downloads gave the same bytes, so the file is cached exactly as served; the LiveChart row sorting of `sources.js` is not applied, so the SHA-256 is that of the download.
    - *Coverage.* 6019 rows: 5847 values and 172 blank rows. Z 1–103 have all 5356 stages. Z 104–108 lack 35 stages each, Z 109 lacks 41 and Z 110 lacks 42 (Z 109 and 110 start at q = 4 and 5). Z 111–118 are absent. So 1174 of the 7021 stages have no NIST value.
    - *Marks.* 919 values are semi-empirical `[ ]`, 4617 theoretical `( )` (H's 13.598434599702 eV among them) and 311 unmarked. NIST's help page defines the marks: brackets for interpolation, extrapolation or another semi-empirical procedure, parentheses for ab initio values or values not derived from evaluated experimental data.
    - *Uncertainties.* NIST gives none for 14 values (its note "(b) Uncertainties of some of the listed values are unknown"): 35+1, 40+1, 41+1, 41+2, 43+1, 43+2, 44+2, 45+1, 45+2, 46+2, 51+2, 85+3, 85+4 and 86+0. The JSON keeps them null, and `check.js` fails when the count differs from 14, naming the stages.
  - *Ning–Lu source.* The publisher's page returns a Cloudflare challenge (HTTP 403), so the transcription uses the authors' copy `https://info.phys.tsinghua.edu.cn/henucl/ning/148.pdf` (25 pages, retrieved 2026-12-12, SHA-256 `5504c5ac…9c8d`, kept in the git-ignored `.check/tables/subatomic/papers/`).
    - *Coverage.* Table 3 recommends values for Z 1–92. Table 2 adds theoretical values for Np–Lr (Ref. 157; Md Ref. 173), with Fm and No unbound. The Conclusions (Sec. 7) quote theoretical values for Rg 1.565, Nh 0.68, Mc 0.313, Lv 0.776, Ts 1.602 and Og 0.095 eV, and say Fl has no stable anion. The paper gives nothing for Rf–Ds and Cn. The CSV has one row per Z with `status` bound, unbound or unlisted, the eV and cm⁻¹ values as printed (digit-group spaces removed), the method, the references and where the value is.
    - *Read twice.* Pass 1 was the text layer (`pdftotext -layout`), parsed into rows. Pass 2 compared the CSV with the page images of Tables 2 and 3 at 220 dpi, row by row. A script compared 87 rows of the CSV with the text-layer cells and found no difference; the 5 rows the text layer wraps (Ca, Sr, Ba, Ra, Pa) were read from the images. `check.js` also requires the cm⁻¹ and eV columns of each Table 3 row to agree to their printed rounding (1 eV/hc = 8065.543937 cm⁻¹); the worst row uses 0.89 of the tolerance.
    - *Result.* 93 bound (68 measured, 23 calculated, Ho and Er as upper limits of 0.005 eV), 17 unbound (He, Be, N, Ne, Mg, Ar, Mn, Zn, Kr, Cd, Xe, Yb, Hg, Rn, Fm, No, Fl) and 8 unlisted. "Calculated" means the method names no experiment (H, Tc, Pm, Sm, Po, Fr, Ac, Pa, the Table 2 and Sec. 7 values). Yb is unbound: the paper prints <0 cm⁻¹, <0.0036 eV and no anion state.
  - *JSON (deviation from the sketched `ie[z][q] = { ev, unc, mark }`).* Positional rows, one per line, as the Full_Tier JSON has them: `ie` is `[z, q, ev, unc_ev, mark]` for each NIST row in file order, with NIST's decimal strings, null for a blank row, and mark `''`, `'[]'` or `'()'`. `ea` is `[z, symbol, status, ev, unc_ev, limit, kind, ea_cm, method, refs, where]` for Z 1–118. The header has the sources (the NIST file with URL, date and SHA-256; the CSV's SHA-256 and the PDF it was transcribed from), the counts and the column legends. 197,295 B.
  - *Include.* `IE_EV: [f64; 7021]` at z(z − 1)/2 + q with NaN where NIST has no value, `IE_FLAGS: [u8; 7021]` (1 semi-empirical, 2 theoretical, 4 no NIST uncertainty, 8 no NIST value), `EA_EV: [f64; 119]` (NaN unless bound; the limit for Ho and Er) and `EA_BOUND: [u8; 119]` (0 unbound, 1 bound, 2 not listed). The values are the JSON's decimal strings as Rust literals, so Rust and JavaScript parse them to the same f64. One line per Z. 79,619 B.
  - *Page modules.* One token per stage or element in the sources' own notation: the value as given, in `[ ]` or `( )`, `<x` for a limit, `<0` for no bound anion, `-` for none. `ionization.js` (30 lines) has the sources and `EA_TEXT` (7 strings, one per period); `ionizationZ1to59.js` and `ionizationZ60to118.js` (68 lines each) hold `IE_TEXT`, one string per Z, so every file is prettier-stable and within the File_Size_Gate. The uncertainties stay in the JSON. The page imports the modules (49,499 B in all); they are not Lazy_Page_Data, because the Inspector needs them for its first composition render and they are a quarter of the size of `nuclidesFull.json`.
  - *Check.* `checkIon` validates the JSON (sources and SHA-256s; every stage once, in order, with a positive value, a valid mark and an uncertainty except the 14; the counts; a finite positive Slater estimate for every missing stage; the EA sanity rules below), regenerates the include and the three page modules and compares them, and rebuilds the JSON from the cached CSV and the committed transcription. Without the NIST cache it still rebuilds the `ea` rows and the CSV hash and says what it skipped. Corrupting one page token makes `check.js` exit 1 with the line (`check-corrupt.out`).
    - *EA sanity rules.* One row per Z with the kernel's symbol; a bound EA is positive and below IE(Z, 0); it has an uncertainty unless it is a limit, a calculation or Ra's AMS estimate (0.17 eV, no uncertainty given); its cm⁻¹ and eV columns agree; an unbound or unlisted element has no value; He, Ne, Ar, Kr, Xe, Rn and N are unbound.
  - *dE as built (Req 30.4–30.6, 30.10; verified against the semantics above).* `electron_de_ev(c, op)` with q = Z − e: −e books +`ie(Z, q)`, +e books `0.0 − ie(Z, q − 1)`. `ionization::ie(z, q)` is the NIST value, or the Slater estimate where NIST has none, for q ≥ 0; for q = −1 it is EA(Z) when Ning and Lu list the anion bound; otherwise (an unbound or unlisted anion, or q ≤ −2) it is 0 eV flagged `IE_ESTIMATED`. The CE value is dE × `qeq::KJ_PER_EV` (96.48533212 kJ/mol per eV).

    | Op | dE (eV) | CE `dE_kj` |
    | --- | --- | --- |
    | H − e | +13.598434599702 | 1312.0494786643467 |
    | Na − e | +5.13907696 | 495.8455472758399 |
    | Cl + e | −3.612725 | −348.574971483227 |
    | Na⁺ + e | −5.13907696 | −495.8455472758399 |
    | Cl⁻ − e | +3.612725 | 348.574971483227 |
    | Og − e (Slater) | +20.655354979263883 | 1992.9387852307714 |

    - *Spot checks against the sources.* The brief's numbers from memory are right: NIST gives H 13.598434599702(12), Na 5.13907696(25) and I 10.451236(25) eV, and Ning and Lu give Cl 3.612725(28) eV.
    - *Zero.* `0.0 − x` keeps an unlisted element's +e at +0 rather than −0, so the CE line prints `0e0`.
    - *Round trip.* A remove then an add use the same f64 with opposite signs, so the two `dE_kj` sum to exactly 0 (Req 30.10), tested over 16 stages of H, Na, Cl, N, Na⁺ and Og and from Cl⁻.
  - *Booking (decision; Req 30.9 waits for task 3.1).* There is no ledger yet, so dE goes only into the Composition_Event (`CE_DE`), as task 1.9 did for a nucleon op's −S. The brief also named "the External_Work path", but task 1.9 never put a nucleon dE into `st.ext_work`: `OBS_EXT_WORK` is what the Energy_Readout shows as the work the user did, and the Trap tool reads it at a grab. Adding 1312 kJ/mol per ionised H there, while a nucleon op's 10⁸ kJ/mol stays out, would mix two conventions. So External_Work still carries only the momentum-keeping ΔKE of an explicit-N atom's m_e change, as before.
    - *For task 3.1.* In `apply_op`, after `log_event`, book from the event: for an electron op `ionization += de_kj` and `external += de_kj`; for a nucleon op `rest_mass += (M_after − M_before)·c²` and `external` the same (Component 6). `electron_de_ev` and the CE row already carry the value, so 3.1 needs no new table read. Decide there whether the ledger's `external` column also takes `st.ext_work`'s ΔKE terms.
  - *Unbound_Anion (Req 30.7).* `target` refuses +e with code 12 `unboundAnion` (after the e ≤ 255 check, so `neOverflow` keeps its meaning) when the atom's charge is −1 or lower, or it is neutral and Ning and Lu list its anion unbound. That covers `tickle`, the queue projection and `apply_op`, so nothing is queued or changed. The 17 unbound elements are listed above; the 8 unlisted ones (Rf–Ds, Cn) are allowed and book 0 eV, marked illustrative, because the paper does not say they are unbound.
    - *Wording.* "N⁻ is unbound: nitrogen doesn’t hold an extra electron" (the brief's wording, in the "⁴H is unbound: …" pattern of task 11.4) and, for a second extra electron, "Cl²⁻ is unbound: no free atom holds a second extra electron". The element name is the IUPAC name, lower-cased. When a queued +e already made the anion (the Snapshot still shows Cl), the refusal is for Cl²⁻, so the text names Cl²⁻. The CLI prints `[tickle] frame f slot s +e: unboundAnion` with no hint, and the parity readers compare the name.
  - *Missing stages (deviation from the formula above).* The orbital-energy form 13.605693 eV·(Z_eff/n*)² of the outermost electron overestimates low stages badly: neutral N gives 51.7 eV against NIST's 14.53, and over the 108 neutral atoms 5 % are more than 4.8 times NIST. Slater's own 1930 prescription, the total screened-hydrogenic energy E = −Ry Σ e·(Z_eff/n*)² of the ion with one electron fewer minus that of the ion, is still "a screened-hydrogenic estimate from Slater's rules" (Req 30.8) and is better: against all 5847 NIST values its median ratio is 0.95 (5th–95th percentile 0.71–1.17), and for neutral atoms 1.03 (0.74–2.24). N⁰ gives 12.93 eV. It is used in both `ionization.rs::slater_ie` (Rust, with `composition::subshell_occupancy` and the cation removal order of `slaterRules.js::configuration`) and `ionizationEstimate.js::slaterIe` (JavaScript, on `slaterRules.js`), with the same operation order; both tests pin Og⁰ 20.655354979263883 eV, Rf¹⁴⁺ 271.0254070100167 eV, N⁰ 12.925408466844338 eV, H exactly R∞hc and hydrogen-like Og R∞hc·118² to 10⁻¹². For n = 7, n* is n = 6's 4.2, as `slaterRules.js` has it. Relativity is ignored, so the estimate of a hydrogen-like superheavy ion is low (Lr¹⁰²⁺: 144 keV against NIST's 173 keV).
    - *Flags and marker.* The kernel flags every such stage `IE_ESTIMATED` (8). The Inspector shows "≈" with three significant digits and the Illustrative_Marker ("NIST ASD lists no value for this stage, so it is estimated with Slater’s rules.").
  - *Inspector.* `#inspIonization`, a line under the buttons, names what − e and + e book: "next ionization 13.60 eV · electron affinity 0.7542 eV" (H), "next ionization 14.53 eV · no bound anion" (N), "next ionization 47.29 eV" (Na⁺), "electron affinity 3.613 eV" (Cl⁻, whose − e costs EA), "no electrons" (H⁺), "next ionization ≈ 20.7 eV · electron affinity 0.095 eV" (Og), "… · electron affinity not known" (Rf) and "… · electron affinity < 0.005 eV" (Ho). Values have at most 4 significant digits and no more than the source; ≥ 1 keV shows in keV. The title gives the exact value and source, and for a cation what + e releases. `#inspIonTag` shows for a NIST `( )` or `[ ]` value, a calculated or limit affinity, a Slater estimate or an anion with no tabulated binding, with the reasons as its title. A long press shows either title on touch (`inspectorCompTip.js` already covers every titled element of the section).
    - *Decision: both values.* The design's "next ionization …, or electron affinity … for a neutral atom" reads as one value. A neutral atom has both buttons, and they book different energies, so the line shows both.
    - *H carries the marker.* NIST marks H's value `( )` because it is a QED calculation, and Ning and Lu recommend a calculated EA(H); the design asks for the marker on every `( )` value, so H shows it, with a title that says the value is calculated, not that it is poor.
  - *Tests.*
    - Kernel: `physics::ionization` unit tests (the index, the 5847 values and the flags, Z 1–103 complete and Z 111–118 absent, `ie` and `ea`, the estimates); `composition_api.rs` unit tests (codes 1–12, `target` for N⁻, Ar⁻, Cl²⁻, Cl⁻, Rf⁻, and `electron_de_ev`); the new `tests/ionization_table.rs` (the brief's seven cases through the queue and the CE log, bit for bit). `tests/composition_api.rs` changed where it assumed NaN (Na⁺ + e, the event log) or an accepted + e on Ar (the `forget_slot` case now queues − e), checks the exact electron round trip, and adds Ar⁻ and Cl²⁻ to the invalid ops.
    - JS: `ionFiles.test.js` (readers, counts, spot values, generated files, eleven defects), `inspectorCompIon.test.js` (every stage and affinity of the JSON through the page copy, the pinned estimates, the line and the reasons), `inspector-ionization.test.js` (browser: the line and marker on the shipped markup, and the N⁻ refusal), `simCoreCompCmds.test.js` (13 result names; worker H + e, H²⁻ and Ar⁻ refused, C − e, and the CLI `CE` dE bit for bit), `compArb.test.js` (a real electron dE in the CE fixture, a NaN still read, code 12 on every leg).
    - *For task 3.18 (Property 24).* An op can succeed while its inverse is refused: − e from an anion with charge ≤ −2 or from an unbound element's anion (only a loader makes those) leaves an anion that + e may not refill. The round-trip property should draw atoms whose + e is allowed after the − e, or expect `unboundAnion` for those.
    - No property test here: Property 24 is task 3.18's.
  - *CLI spot check* (`cli-spot.out`, atom_builder): H − e `1.3120494786643467e3`, Na⁺ + e `-4.958455472758399e2`, Cl⁻ − e `3.48574971483227e2`; a second + e on Cl prints `[tickle] frame 1 slot 6 +e: unboundAnion`; H⁺ + e `-1.3120494786643467e3`, H + e `-7.276960721669667e1` (−EA(H)), and a third + e (H²⁻) is refused.
  - *Size_Record (D21; growth over checkpoint 12).* gzip is `gzip -9` for the Wasm and Node's `zlib.gzipSync` default for the tables, as before. The vendored Wasm is rebuilt and uncommitted; its glue changed only in the two doc comments.

    | Item | Size | gzip | Growth since checkpoint 12 |
    | --- | --- | --- | --- |
    | `wasm_kernel_bg.wasm` (sha256 `b1c88469…`, was `ca678fbf…`) | 621,409 B | 255,202 B | +60,640 B, +18,724 B gzip |
    | `wasm-kernel/src/tables/ionization.inc` (compiled in) | 79,619 B | 20,126 B | new |
    | `src/data/ionization.js` + `ionizationZ1to59.js` + `ionizationZ60to118.js` (imported) | 2,487 + 14,862 + 32,150 = 49,499 B | 1,390 + 6,642 + 10,644 = 18,676 B | new |
    | `reference/ionization.subatomic.v1.json` | 197,295 B | 41,985 B | new |
    | `scripts/tables/subatomic/data/ea-ning-lu-2022.csv` | 6,671 B | 2,788 B | new |
    | `nuclides_full.bin`, `nuclidesFull.json`, `nuclides.full.v1.json` | 163,280 B, 183,757 B, 667,258 B | 67,276 B, 36,759 B | unchanged |
    | Size_Ceiling totals | Wasm_Build 255,202 B gzip of 2,097,152 B (12.2 %); Lazy_Page_Data 36,759 B gzip of 2,097,152 B (1.8 %) | | no flag |

    - *Why +60,640 B.* `IE_EV` is 56,168 B of f64 and `IE_FLAGS` 7,021 B, so the data is about 64 KB, as Component 17 estimated; the code adds little. The Ionization_Table page modules are imported, not lazily loaded, so they count in neither Size_Ceiling total.
  - *Verification* (logs in `.check/subatomic-3.17/`).

    | Check | Result |
    | --- | --- |
    | `tables/subatomic/build.js` (fetch once), then `--offline` | OK; the offline rebuild changes no committed file, and the Nuclide_Table files are byte-identical |
    | `tables/subatomic/check.js` | Nuclide_Table, Full_Tier and Ionization_Table OK; without the NIST cache it skips only the IE rebuild and says so (`check-nocache.out`); one corrupted page token exits 1 (`check-corrupt.out`) |
    | `node scripts/spec.js tables` | both checks pass |
    | `cargo test --release --features cli` (alone) | 559 passed, 0 failed, 19 ignored (551 at checkpoint 12 plus 3 `ionization` unit tests, 1 `composition_api` unit test and the 4 of `ionization_table.rs`); `start_hashes.rs` 1571.8 s |
    | `capture-start.js --check` | 5078 cells identical, 62 within `allowed_changes`, 8 load rejections unchanged (1582.6 s) |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched (atom_builder: 7 atoms, 7 events, 1 rejected; 188.8 s) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched |
    | `scripts/parity/experiments.js` | 15 experiments, 0 mismatched |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1231/1231 (1222 at checkpoint 12, plus 4 in `ionFiles.test.js`, 4 in `inspectorCompIon.test.js` and 1 in `simCoreCompCmds.test.js`) |
    | `scripts/test.js browser` | 234/234, 56 files (232 and 55 at checkpoint 12, plus `inspector-ionization.test.js`) |
    | `spec.js imports`; prettier `--check` and eslint on the changed JS files; markdownlint on the doc | OK; 0 markdownlint errors |
    | `spec.js code lines`, `spec.js tests` | the 12 older `scripts/` code files and `fidelity.test.js`, none of this task's (canvas-first-ui task 36.2 has removed the `.check/` entries) |

    - *Byte identity.* No golden file or manifest cell changed. Layer-off runs never call `apply_op`, so the new table reads and the `target` check cannot reach them.
  - *File sizes.* No file is over its limit. Code: `sourcesIon.js` 115, `parseIon.js` 109, `ionAssemble.js` 122, `ionValidate.js` 138, `emitIonInc.js` 79, `emitIonPage.js` 101, `ionTier.js` 75, `build.js` 87, `check.js` 89, `clearstack.spec.js` 98, `ionization.js` 30, `ionizationZ1to59.js` 68, `ionizationZ60to118.js` 68, `ionizationEstimate.js` 40, `inspectorCompIon.js` 136, `inspectorComp.js` 141 (was 138), `inspectorCompPanel.js` 135 (was 129), `simCoreCompCmds.js` 106, `compArb.js` 85 and `composition.js` 149, one line under the limit. Tests: `ionFiles.test.js` 145, `inspectorCompIon.test.js` 113, `inspector-ionization.test.js` 111, `simCoreCompCmds.test.js` 217 and `compArb.test.js` 141. Docs: `docs/physics-subatomic-composition.md` 442 (was 413). The Rust files, the `.inc`, the JSON and the CSV are outside the gate.
  - *Doc.* `docs/physics-subatomic-composition.md` gains the code-12 row, the electron-op rule in "Validation", a section "Electron-op energies: the Ionization_Table", the ionization line in the Inspector section, the table row in "Where the Data Lives", the table check and rebuild notes, two rows in the at-a-glance table and the two sources. "Files and budgets" is now "Files and sizes": the size policy with the Size_Ceilings and a table of the checkpoint 12 and task 3.17 sizes in place of the budgets and the 2,145 B headroom sentence.

### 18. Nucleon particles and capture (Req 31, 32, 33)

**Teaching note: what if a proton or a neutron hit the iodine atom and fused?**

- *A neutron.* It has no charge, so nothing pushes it away. A slow neutron that reaches ¹²⁷I is captured with a thermal cross section of 6.15 b (NIST NCNR) and forms ¹²⁸I in an excited state. The excitation is the neutron Separation_Energy, 6.83 MeV, which the nucleus sheds as γ rays within about 10⁻¹⁴ s. The γ recoil kicks the atom with about 0.2 keV, far more than any chemical bond holds. This is the Szilard–Chalmers effect: the iodine atom is knocked out of its molecule. ¹²⁸I is radioactive (t½ = 24.99 min). In 93.1 % of decays it emits an electron and becomes xenon-128, a noble gas that bonds to nothing. In 6.9 % it captures an electron or emits a positron and becomes tellurium-128. This is neutron activation, used in reactors and in neutron activation analysis.
- *A proton.* It carries charge +1, and the iodine nucleus carries +53. To touch the nucleus the proton must climb the Coulomb_Barrier of about 10.6 MeV. At room temperature a particle has about 0.026 eV, roughly 400 million times too little, so thermal protons never fuse in the sandbox. Only a beam from an accelerator above the barrier can get in. ¹²⁷I + p → ¹²⁸Xe then releases S_p = 8.17 MeV as γ rays. Real accelerator beams at these energies more often knock a neutron out, (p,n), than stay in, so the sandbox's (p,γ) cross section is an illustrative share.
- *The Phase A buttons.* The +n and +p buttons place the nucleon directly. They skip the approach and book the Separation_Energy as dE: −6826 keV for ¹²⁷I + n. The Inspector says so (Req 32.4). Phase B makes the real path visible: the Neutron_Source, capture, γ de-excitation and decay, with the tracks drawn as in a cloud chamber.

**Capture_Table (task 3.22, Req 31.3).** `scripts/tables/subatomic/capture.js` parses the cached NCNR HTML into `reference/capture.subatomic.v1.json` and `wasm-kernel/src/tables/capture.inc`, about 380 rows.

- *Rows.* Each row has (Z, A, or the element for a mono-isotopic element), σ_abs in barns with uncertainty, a `limit` flag for `<` values, and a `channel` flag: `ng`, or `np`/`na` for ³He, ⁶Li, ¹⁰B and ¹⁴N.
- *The `np`/`na` rows.* They are not captured as (n,γ) in v1 (OD11); the Inspector says "absorbs neutrons by (n,α), not simulated yet".
- *Missing rows.* A nuclide without a row has no capture.
- *Checks.* `check.js` covers the table, which is a Reference_Table under Property 9.

**Neutron capture (task 3.23, Req 31.4–31.6).** `wasm-kernel/src/physics/capture.rs::step(st)` runs after `particles::interact`. For each live neutron, in particle-slot order:

- *Candidates.* Atoms within r_int = 100 pm of the neutron's segment this frame, from `st.cell_list`.
- *Probability.* For each candidate in slot order, p = 1 − exp(−σ(E_rel)·k/(π r_int²)), with σ(E) = σ_th·√(0.0253 eV/E). The draw is `uniform(seed, Capture, frame, 0, particle_slot, 4 + candidate_index)`. The first hit captures (Property 26).
- *Merge.* The atom's composition becomes (Z, N + 1) through `apply_op(.., Cause::NucleonCapture)` (cause 5) with the user-op validation. Its velocity becomes the momentum-weighted merge (p_atom + p_n)/M′. The kinetic energy lost in the inelastic merge plus S_n = (M(Z,N) + m_n − M(Z,N+1))·c² is the Compound_Nucleus excitation E*.
- *De-excitation.* E* is shed by `decay::gamma_cascade(st, slot, E*, n_γ)`, the routine the γ decay uses: each photon is a two-body emission from the recoiling nucleus with exact energy and momentum balance. The count n_γ is 1–3 from draw k = 1, and each photon's share comes from draws k = 2…3. Both are illustrative (OD15).
- *After capture.* The product decays through the Nuclide_Table from the next frame boundary.
- *A note for later tasks.* The γ recoil after an MeV capture is about 10² eV, enough to break the atom's bonds. That is physical (Szilard–Chalmers), and the finiteness guard and Property 14 watch it.

**Proton capture (task 3.24, Req 32).** The same loop runs for proton particles, with σ_pγ(E_cm) = f_γ·πR²·(1 − V_C/E_cm)·k for E_cm > V_C and 0 otherwise.

- *Terms.* R = 1.2·(A₁^⅓ + A₂^⅓) fm, V_C = 1.44 MeV·fm·Z₁Z₂/R, and f_γ = 10⁻², the illustrative radiative share (OD15). This is the sharp-cutoff classical fusion cross section.
- *Tunnelling.* Below the barrier no capture is made; tunnelling stays with the deferred roadmap (Future Work 5).
- *Product.* A capture forms (Z + 1, N) and sheds S_p plus the kinetic energy lost in the merge through the same cascade.
- *Inspector.* It shows "Coulomb barrier for a proton: 10.6 MeV (4×10⁸ × the scene's kT)" for a selected atom while the layer is on (Req 32.3), and the +p/+n tooltip of Req 32.4.

**Neutron_Source (task 3.32, Req 33.1–33.3).** `src/pages/sandbox/sandboxFieldRadiationNeutron.js` is a Radiation-context Tool. A tap sets the source point and a drag sets the beam direction. The Tool_Chip and Mode_Chip follow canvas-first-ui.

- *Spectra.*
  - *Am-Be.* Fast neutrons sampled from a coarse illustrative shape with a mean of about 4 MeV, after ISO 8529-1.
  - *Moderated.* A thermal Maxwellian at the scene temperature (the default, because fast neutrons are rarely captured: σ falls as 1/v).
  - *Proton.* A mono-energetic proton beam, 0.1–20 MeV.
- *Rate.* Particles per second, capped by the particle buffer.
- *Command and CLI.* The tool sends `emitNucleon` Commands; the CLI mirror is `--beam` (Component 9).
- *Cross_Section_Scale.* The scene default is set so that the activation scene shows a capture every few seconds. It shows as "cross sections ×5×10⁶ (illustrative)" next to the capture count (Req 31.7).

**Neutron-activation scene (task 3.33, Req 33.4–33.6).** `neutron_activation`: about 24 I₂ molecules in the nacl_water box at 298 K, `subatomic: true`, with a moderated beam as a scene input (`Ignition::Beam`).

- *Clocks.* The Decay_Clock factor makes ¹²⁸I's apparent half-life about 5 s: s ≈ 1499 s/(5 s × 9×10⁻¹⁴ s per wall-clock second) ≈ 3×10¹⁵ (OD3). The Cross_Section_Scale is chosen so that about half the iodine is activated within the stated run.
- *Detailed_Tier.* ¹²⁸I, ¹²⁸Te and ¹²⁸Xe join it with their ENSDF levels through `nuclideList.js` (`used_by: neutron_activation`). Appending them leaves the 57 existing rows' values unchanged.
- *What the user sees.* Iodine atoms flash γ rays, get kicked out of their molecules, turn radioactive, and then turn into xenon, which drifts free.
- *Catalog.* It gets an entry in `experimentCatalogSubatomic.js` under "Atoms & nuclei", a Lab_Gallery card, and `capture-start.js --check --add-new` cells.
- *Validation.* A Target_Test in `subB.js` fits the ¹²⁸I half-life from the Decay_Log.

**Determinism and conservation (Req 31.8, 31.9, 32.5).** Every capture draw is keyed (seed, `Stream::Capture` = 8, frame, 0, particle slot, k) at the frame boundary. No shared counter is used, so CLI, Wasm and Worker agree (Property 6). Property 25 checks baryon number, charge, momentum and energy per capture, Property 26 the capture decisions and the barrier, and the ledger closure is Property 14.

**Roadmap link (Req 24.5).** The capture machinery is the foundation for the deferred fusion item. D + T fusion is a light-ion capture over a 0.44 MeV Coulomb_Barrier, or through it by tunnelling. Its Compound_Nucleus ⁵He* breaks up into α + n (17.6 MeV) instead of emitting γ. So fusion needs only three additions: deuteron and triton particles (the proton kind with Z = 1 and A = 2 or 3), a two-body breakup channel in place of `gamma_cascade`, and the Gamow tunnelling factor in place of the sharp barrier.

- As built (task 3.21, nucleon particles; Components 4 and 5; Req 31.1, 31.2, 11.1):
  - *Files.* Kernel: the new `physics/atom_add.rs` (`NewAtom`, `free_slot`, `place`, `born_rows`, `NOT_BORN`), `physics/particle_stop.rs` (`STOP_KT`, `stop_kev`, `atom_of`, `settle`) and `physics/free_decay.rs` (`SUB_PARTICLE`, `K_DECIDE`, `FreeBeta`, `net_kj`, `endpoint_kj`, `kinematics`, `step`). `particles.rs`: `Fate`, the stop test in `advance`, settling in `transport`, `Particles::remove`, `ParticleStats::settled` and `no_slot`. `decay.rs`: the free neutrons first in `step`, `DE_PARENT_PARTICLE` (stride 19), `DecayEvent::slot` as i64 and `parent_particle`, `DecayStats::free`; `log` and `step_cdf` are `pub(super)`. `decay_products.rs`: `Tally` is `pub(super)` with `Tally::new`. `types.rs`: `State::born`. `lib.rs`: `wasm_add_atom` runs `atom_add::place`, `wasm_remove_atom` clears the birth record, and the new exports `wasm_atoms_born` and `get_born_atoms`. CLI: `output.rs` (the DE line's `parent_particle`, the `[particles]` line's `settled` and `no_slot`, the `BORN` lines) and `single.rs`. Worker: `simCoreState.js` (`BORN_ID_BASE`, `adoptBorn`, `afterStep`), `simCore.js`, `simCoreParticleCmds.js` (`bornAtoms`, `PARTICLE_READS`), `simCoreDecayCmds.js`. Page: `wasmBridgeEntities.js`, `physics.js`. Parity: `particles.js`, `composition.js`, `compareComp.js`, `compArb.js`, `caseLegs.js`, `caseLegWasm.js`, `caseLegWorker.js`, `experimentsWorker.js`, `experiments.test.js`.
  - *Neutron (Req 31.1, 11.1).* A neutron is neutral: no slowing, scattering or ionisation runs for it here, and the stop rule never applies to it (`stop_kev` is 0). It goes straight with constant kinetic energy until it escapes at one box diagonal, decays or, from task 3.23, is captured. `tests/nucleon_particles.rs` spawns a thermal, a 1 eV and a 100 eV neutron on atom_builder, two of them through the Cl⁻ and the Na⁺. Over 40 frames, 89 frame moves equal u·reach to 10⁻⁹ pm, KE and direction stay bit-identical, and the atoms are bit-identical to the run without neutrons.
  - *Proton (Req 31.1).* A proton is a charged particle of z = 1 (`Kind::charge`). It flies ballistically as every charged kind does until task 3.27 slows and scatters it like an α.
  - *Stop rule (interim, decision).* With no slowing yet, a proton or α stops only when its kinetic energy is at or below E_stop = 3/2·k_B·T_bath, the mean kinetic energy of a bath atom: `STOP_KT` · `R_GAS` · T_bath, 3.852·10⁻⁵ keV at 298 K. A 0 K bath stops nothing. The test runs in `advance` before the particle moves (`Fate::Stopped`), so a slow spawn stops where it was placed. A 25.3 meV proton or α stops at its first boundary; a 1 eV proton flies on. Electrons and positrons never stop by this rule: their stop (electron capture, annihilation) is task 3.9's and 3.27's. *For task 3.27:* test the same `stop_kev` after each 25 pm segment's loss and end the walk there with `Fate::Stopped`. `settle` and the threshold function stay as they are, and 3.27 may raise the threshold (for example to its table's lowest energy) in `stop_kev` alone.
  - *The stopped α (decision).* A stopped α becomes He²⁺, bare ⁴He (Z 2, N 2, e 0), by the same path as H⁺ from a proton (¹H, Z 1, N 0, e 0). Each keeps its charge until electron capture (task 3.9) gives it electrons.
  - *Kernel-created atom path (decision).*
    - *Slot.* `settle` takes the lowest inactive slot (`atom_add::free_slot`) and writes the atom with `atom_add::place`. That is the body `wasm_add_atom`, the worker's `addAtom`, has always run, moved into the kernel; `wasm_add_atom` is byte-identical, including its slot-0 overwrite when every slot is taken. The kernel path adds nothing then: the particle stays, stopped and unmoved, and tries again at the next boundary (`no_slot`; tested with 512 atoms, then one freed). The slot list has `MAX_ATOMS` capacity, so nothing allocates.
    - *Composition and state.* Explicit N, then `derive`: the mass is the Nuclide_Table mass less Z electrons, which equals `Kind::rest_u` bit for bit (M(¹H) − m_e, M(⁴He) − 2m_e). The charge is +1 or +2 in `atoms[b+10]`, the position is the particle's, and the velocity is the particle's direction times √(2T/m). That gives the Newtonian atom the particle's kinetic energy T exactly; the momentum differs by T/4mc², 7·10⁻¹² at 25 meV. The atom's local temperature is the bath's.
    - *Identity.* `State::born[slot]` records the particle's run id (`NOT_BORN` otherwise; `place` and `wasm_remove_atom` clear it). The CLI, the Wasm_Build and the Sim_Worker agree on the slot and the particle id, since both are pure functions of the run. `get_born_atoms` lists `[slot, particle id]` for every live born atom, and `wasm_atoms_born` counts the births since the load.
    - *How the page learns of it.* Before this task every atom came from the page or a scene load, so the worker's slot ↔ id maps had no entry for a kernel-made slot, and the Snapshot would have written id −1. After each step the worker reads the counter (one call returning a number) and, when it changed, the list (`simCoreState.js::adoptBorn`, called from `afterStep`). Each born slot without an id gets `BORN_ID_BASE + particle id`, with `BORN_ID_BASE` = 2⁴⁸ (page ids grow by 2¹⁶ per scene load, and f64 holds the sum exactly). Both maps get it, so the Snapshot, bond events, Transition_Pairs and every id Command (tickle, drag, remove) name the atom. The page mirror already made a record for any new Snapshot id (`newAtom`). It now names the element by the kernel's 21-row order (`KERNEL_SYMBOLS`, so He is "He", not "?") and knows Z for He, Li, Be, B and Ne. `physics.js::animate` read `ELEMENTS[symbol].Z` for every unbonded cation and threw on He (the live check found it). It now skips an element the page table lacks, which keeps the He²⁺ display charge too. The worker read `bornAtoms` returns `[slot, particle id, page id]`.
  - *Ledger (Component 6).* The conversion books −T in `particle_ke`; the atom's T arrives in `atom_ke`, read from the atoms. `rest_mass` does not move: Component 6 counts a live particle's rest mass and an atom's composition mass in the same column, and here they are equal. In the test, `ledger_sum` equals the no-proton run's on every frame through the conversion frame within 10⁻³ kJ/mol, and across the conversion itself (no force call between) `ledger::sum_now` moves by < 10⁻⁹ kJ/mol. `particle_ke` returns to 0.0 exactly. *Known gap, measured:* the next force call adds the new ion's pair and self-energy terms, −196.371 kJ/mol for an H⁺ on atom_builder under `baseline`, almost all of it the DSF self term of one unit of Σq² (−196.36). This is the task 3.1 frame-boundary force-field change; task 3.9 books it.
  - *Free-neutron decay (Req 31.2).*
    - *Rate.* λ = ln 2 / t½ from the Full_Tier neutron row (`decay::lambda`, NUBASE2020 609.8 ± 0.6 s; the f32 table value is within 2·10⁻⁸ of it). The Decay_Clock factor multiplies λ, and the neutron's Lorentz factor γ = 1 + T/m_nc² divides it, so p = −expm1(−(λ/γ)·s·Δt_frame). *Decision:* the half-life is a rest-frame quantity; the dilation is 2.7·10⁻¹⁴ for a thermal neutron, 4.3·10⁻³ at 4 MeV and 2.1·10⁻² at 20 MeV. The test drew 2000 decisions at 20 MeV and p = 0.4927 (0.5 at rest): every one follows the keyed rule with λ/γ, and 18 draws fall between the two probabilities.
    - *Order.* `decay::step` decides the free neutrons first, then the atoms. A neutron an atom emits at a boundary is first decided at the next one, as a radioactive daughter is (tested with ⁵He → ⁴He + n at p = 1). Deciding after the atoms had decayed task 3.6's emitted neutrons within their birth step and broken `decay_engine.rs` and `decay_products.rs`.
    - *Keys (decision).* Each draw is (seed, `Decay`, frame, sub = `SUB_PARTICLE` = 1, the particle's id, k), with k = 0 the decision, 5 the β energy, 6–7 the electron direction and 8–9 the antineutrino direction (the `K_*` of an atom's β⁻). Every atom key has sub = 0 and the slot: k 0–31 for task 3.6, and k ≥ 32 for task 3.19's 32 + 2·step. So no particle key equals an atom key, for any k on either side, and 3.19 keeps its whole range. The per-run id never repeats, so no particle key repeats either.
    - *Kinematics (exact, relativistic).* In the rest frame the electron takes x·T_max along its keyed direction. T_max = Q(Q + 2m_pc²)/2Mc² is 781.596 keV; x comes from the neutron's Full_Tier β⁻ CDF (the allowed shape with Z = 1, the β cache row filled on first use). The antineutrino's energy along its keyed direction solves the proton's relativistic energy-momentum relation in closed form (`free_decay.rs`), and the proton recoils against both. A Lorentz boost along the neutron's motion takes the three to the lab. Q = (m_n − m_p − m_e)c² comes from the particles' own rest masses, 782.347 keV, summed in u. The proton stays a relativistic particle here, so no Newtonian approximation enters at any neutron energy.
    - *Products and records.* The neutron's record is removed first, then the proton and the electron are spawned at its position with consecutive ids, proton first. The antineutrino is booked as escaped (OD5). A product the full buffer drops is booked as escaped with `DF_UNSPAWNED` (`Tally::put`, as for an atom). The ledger books `rest_mass` += −Q, `particle_ke` −T_n + the products' KE, and `escaped` += E_ν.
    - *Decay_Log naming (decision).* The Decay_Event gains a 19th column, `parent_particle`: −1 for an atom's decay, the particle's id for a free neutron's, whose `slot` is −1. `sub` stays 0. The row has (Z, N) (0, 1) → (1, 0), parent and daughter the Full_Tier rows of n and ¹H, mode β⁻ and Q 782.347 keV. Its flags are the channel's `DF_ILLUSTRATIVE`, since the neutron has no Detailed_Tier entry and the spectrum is the allowed shape. `recoil_kev` is the proton's kinetic energy in the neutron's rest frame (at most 0.7512 keV), and `nu_kev` is the lab antineutrino energy. No Composition_Event is written: no atom changed. The DE line, `wasm_decay_log`, the worker's `decayLog` and `DECAY_COLUMNS` carry the column.
  - *Evidence* (`tests/nucleon_particles.rs`, `nucleon-particles.out`).
    - *Statistics.* 400 thermal neutrons on atom_builder at s = 1.185·10¹⁶ (p = 0.02 per frame, apparent t½ 5.1·10⁻¹⁴ s). Each decayed at the first frame whose keyed draw fell below p, with one Decay_Event (slot −1, its id); 106 survived 60 frames against 119.0 ± 9.1 expected (−1.42σ). No decay happens at s = 0 or at the real half-life over 30 frames.
    - *β spectrum.* 500 free-decay electrons have a mean of 303.53 keV against the CDF's 301.17 keV (+0.32 SE), all below the endpoint.
    - *Conservation.* Neutrons of 25.3 meV, 1 eV, 1 keV, 100 keV, 1 MeV, 4 MeV and 20 MeV decayed at p = 1. Baryons and charge are exact (n → p + e⁻), and the products are born at the neutron. The worst relative energy error was 2.0·10⁻¹⁶ (T_n + Q against T_p + T_e + E_ν). The missing momentum equals E_ν/c to 4.9·10⁻¹⁴ of the momentum scale, the largest rest-frame recoil was 0.5345 keV, and the ledger sum moved 2.2·10⁻⁴ kJ/mol, the rounding of a rest-mass column of seven injected neutrons (6.3·10¹¹ kJ/mol).
    - *Kinematics unit test.* Five neutron energies by five x values, including x = 0 and 1, close energy to 10⁻¹² and momentum to 10⁻⁹, with recoils below the 0.7512 keV two-body maximum.
    - *The atoms.* A 25.3 meV proton at (1700, 200) on atom_builder is H⁺ in slot 7 after its first boundary: Z 1, N 0, e 0, element H, mass `Kind::Proton.rest_u()` bit for bit, charge +1, the spawn position, and the velocity √(2T/m) along its direction. `born_rows` gives [7, 0]. An α gives He²⁺: Z 2, N 2, e 0, element 16, charge +2.
    - *Layer off.* atom_builder switched off and water_cluster refuse every spawn (`layerOff`), and their atoms are bit-identical to the plain runs, with no birth record and no free decay. `tests/support/layer_off.rs` gains the `LAYER_OFF_CHECKS` entry `no atom made from a particle`. `DecayStats::free` and the new `ParticleStats` counters are covered by the existing default-value checks.
    - *Worker and mirror* (`src/sim/simCoreBorn.test.js`, the vendored Wasm). A thermal proton and α spawned on the worker core become slots 7 and 8 with ids 2⁴⁸ and 2⁴⁸ + 1 right after their step; the Snapshot lists them by those ids, and the page mirror makes H (net +1) and He (n 2, net +2) records. A `tickle` by the H⁺'s id gives it its electron, a `removeAtom` by the He's id frees slot 8 for the next stopped proton (id 2⁴⁸ + 3), and a load starts the count again. The `bornAtoms` read is not logged.
    - *Allocation.* `tests/alloc.rs::nucleon_particles_step_without_allocating` runs 4 rounds of 24 spawns with 3 frames each. 48 thermal protons and α particles become atoms (55 atoms at the end), neutrons decay at s = 10³⁰ (the β cache row is filled inside the counted region), and 1 eV protons fly on: 0 allocations.
  - *Parity.*
    - *Rust (Property 7).* `tests/subatomic_parity.rs` compares the `BORN` lines of the CLI with the replay's, and `de_lines` prints the new column. `KES`' thermal 25.3 meV stops a generated proton or α. Over the 64 deterministic draws: 7 atoms born, 2 free-neutron decays, 18 Decay_Events.
    - *Fixed JS script.* `particles.js::particleScript` gains a 25.3 meV proton at 13/16 of the run, at (1700, 200, 0), which becomes H⁺ in slot 7 of atom_builder. Under `DECAY_SCALE` = 10²² the script's thermal neutron now decays at its first boundary, so atom_builder compares 3 Decay_Events: the ³H, the ²⁴Na and the free neutron. Its particle rows fall from 395 to 119 in 300 frames, since the neutron no longer drifts for the whole run.
    - *Legs.* `wasmCompRun`, `caseLegWasm.js` (`get_born_atoms`), the CLI legs (`BORN` lines) and the Worker legs (a `bornAtoms` read stamped at the last frame) compare the born rows (`compMismatch`, `legsCompMismatch` part `born`). Each Worker leg also requires every born atom's page id to be `BORN_ID_BASE + particle id` and to be in the mirrored SimState. It keys that atom's composition row by its kernel slot, so the final composition, which includes the new atom, is compared with the CLI's.
    - *Property 6.* `compArb.js::particle` draws the thermal 25.3 meV in a quarter of the spawns, so generated cases make kernel-born atoms; the diagnostic counts them.
  - *Browser (live, `live.mjs`, `live.out`, `1024x768-born.png`; the running dev server, never started or stopped).* On /sandbox with atom_builder, a thermal proton and a thermal α sent as worker `particle` commands become slot 7 and slot 8. The page holds 9 atoms, ids 2⁴⁸ and 2⁴⁸ + 1 with H⁺ (z 1, ne 0, net +1, charge 1) and He²⁺ (z 2, n 2, ne 0, net +2, charge 2, symbol He). Both are in the renderer's last view, drawn as bare-nucleus markers labelled H⁺¹ and He⁺², and no particle or page error is left. The first run found the `physics.js` throw above.
  - *Wasm.* Rebuilt with `node scripts/build-wasm.js`; uncommitted. `wasm_kernel_bg.wasm` is 677,852 B and 281,527 B with `gzip -9` (sha256 `db985f81…`), against task 3.6's 667,748 B and 275,709 B: +10,104 B and +5,818 B gzip, 13.4 % of the 2 MiB Size_Ceiling; no flag. New exports `wasm_atoms_born` and `get_born_atoms`.
  - *Verification* (logs in `.check/subatomic-3.21/`).

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` (`cargo-test.out`) | 631 passed, 0 failed, 21 ignored (615 at task 3.6 plus 16 new: 10 in `tests/nucleon_particles.rs`, 1 in `alloc.rs`, 5 unit tests in `atom_add`, `particle_stop` and `free_decay`); `start_hashes.rs` 1544.9 s, `subatomic_inactive` with the new layer-off check 85.4 s, `subatomic_parity` 15.0 s |
    | `--test nucleon_particles -- --nocapture` (`nucleon-particles.out`) | 10 passed, with the evidence above |
    | `capture-start.js --check` (`capture-start-check.out`) | 5078 cells identical, 62 `baseline` cells within `allowed_changes`, 8 load rejections unchanged (1552.2 s); no golden file or manifest cell changed |
    | `parity-presets.js baseline` (`parity-baseline.out`) | 39 scenes, 0 mismatched; atom_builder 8 atoms, 9 events, 300 ledger rows, 3 decays, 119 particle rows, 1 born, 2 rejected (192.6 s) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched, each with 8 atoms, 3 decays and 1 born |
    | `scripts/parity/experiments.js` | 15 experiments, 0 mismatched; atom_builder 600 ledger rows, 3 decays, 118 particle rows, 1 born, Sim_Worker vs CLI (175.1 s); its products now include the H₃ the born H⁺ forms with H₂ |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` (`test-node.out`) | 1246/1246 (1244 at task 3.6, plus `simCoreBorn.test.js` and the BORN-line test in `particles.test.js`); Property 6: 32 runs (19 atom_builder), 104 Composition_Events, 3259 ledger rows, 17 Decay_Events, 38 particles spawned, 560 particle rows, 7 atoms born, 55 rejected ops |
    | `scripts/test.js browser` | 234/234 (56 files) |
    | live check (`live.out`) | all ok |
    | `spec.js imports`; prettier and eslint on the changed JS | imports clean (440 files); prettier clean; eslint's one warning (`caseLegWorker.js` unused `log`) predates this task |

  - *File sizes.* No JS file is over its limit. Code: `scripts/parity/composition.js` 150 (at the limit; the new `born` part shares a line), `simCore.js` 149, `experimentsWorker.js` 148, `caseLegWorker.js` 146, `compareComp.js` 140, `compArb.js` 128, `particles.js` 126, `caseLegs.js` 115, `simCoreReads.js` 111, `physics.js` 103, `simCoreDecayCmds.js` 99, `simCoreState.js` 90, `wasmBridgeEntities.js` 83, `simCoreParticleCmds.js` 77, `caseLegWasm.js` 75. Tests: `experiments.test.js` 169, `compareComp.test.js` 120, `simCoreBorn.test.js` 107 (new), `particles.test.js` 96. This design document, already past the docs limit, grows by this note. The Rust files are outside the gate (`particles.rs` 487, `decay.rs` 383, `free_decay.rs` 255 new, `particle_stop.rs` 146 new, `atom_add.rs` 105 new, `tests/nucleon_particles.rs` 387 new).
  - *Deviations.*
    - Req 31.2 states the half-life times the Decay_Clock. The rate is also divided by γ (time dilation), at most 2.1 % below 20 MeV.
    - Component 5 says a proton "slows below the capture threshold of an ion". With no slowing until task 3.27, the threshold is the thermal stop rule above, and the electrons come later by electron capture (task 3.9).
  - *For later tasks.* Task 3.9: book the new atom's frame-boundary PE change, and the electron capture that makes H⁺ into H and He²⁺ into He. Task 3.23: capture runs in `advance`'s segment loop before the stop test of task 3.27, and a neutron's capture removes its record as `Fate` does. Task 3.27: the per-segment stop above. Tasks 3.13 and 3.32: a Neutron_Source's slow protons become atoms through the same path, with no new code. Task 3.16: document the stop rule, the atom path, the ids and the free decay.

### 19. Track_Renderer, Photon_Rays and the photon palette (Req 34, 35)

- *Files.*
  - `src/sim/trackBuffer.js` (pure): the ring.
  - `src/sim/trackStyle.js` (pure): per-kind width, the energy colour map, and the Bragg brightness.
  - `src/sim/rendererTracks.js`: draws tracks and rays on the Canvas_Renderer's overlay.
  - `src/sim/particlePalette.js` (pure): photon energy → colour.
  - `src/pages/sandbox/sandboxCloudChamber.js`: the toggle and its persistence in `ui.view`.
- *Track_Buffer (Req 34.10).* One `Float32Array` ring of 16 384 segments × 10 floats (x0, y0, z0, x1, y1, z1, ke, birth, kind, flags), 640 KiB. It is allocated on the first snapshot that carries a track vertex and never resized. Each snapshot appends one segment per consecutive vertex pair of the same id, using the previous frame's last vertex of that id and breaking at a wrap flag; the oldest segment is overwritten first.
  - *When it costs nothing.* While the layer is off, or no segment is younger than the maximum age, `rendererTracks` returns at once: no loop and no allocation.
  - *At the vertex cap.* If the 1024-vertex Snapshot cap overflows, the trail shortens, and the kernel's overflow counter shows in the Developer_Drawer.
- *Fade (Req 34.3).* Opacity a(t) = exp(−t/τ) with τ = 0.5 s of wall-clock time, and 0 at t ≥ t_max = 2 s (where exp(−4) ≈ 0.018 would be the last visible step). So a segment is clearly visible for about 1–2 s. While the simulation is paused the clock holds, so a paused frame keeps its tracks for inspection (OD16).
- *Styles (Req 34.4–34.8).*

  | Kind | Width | Shape (from the kernel transport) | Brightness |
  | --- | --- | --- | --- |
  | α | 3 px | short, straight (θ₀ small for z = 2, high mass) | ∝ S(E)/S(E₀): rises toward the end (Bragg peak) |
  | p | 2 px | medium range, nearly straight | ∝ S(E)/S(E₀) |
  | e⁻ (β⁻, photo-, Compton, δ electrons) | 1 px | long, wiggly (θ₀ large) | constant |
  | e⁺ (β⁺) | 1 px | long, wiggly, ends in an annihilation flash (radial glow, 0.3 s) with the two 511 keV Photon_Rays | constant |
  | photon, neutron, neutrino | none | no Ionisation_Track; seen only through the charged particles they set moving | |

  - *Colour.* Every charged track is coloured by the kinetic energy at each vertex: log₁₀ E from 1 keV to 10 MeV on the viridis map (N. Smith and S. van der Walt, "A Better Default Colormap for Matplotlib", SciPy 2015). The map is perceptually uniform and readable with colour-vision deficiency.
  - *Brightness.* S(E) comes from the same dry-air stopping table as the kernel, copied into the generated page module `src/data/stopping.js`.
- *Drawing cost (Req 34.11).* Segments are bucketed by (kind, 8 opacity steps, 16 colour bins), so a full ring is at most 4·8·16 = 512 `stroke()` calls, each a path of many `moveTo`/`lineTo`. Budget: ≤ 2 ms per frame at a full ring on the Reference_Device, with `knallgas_3d` still ≥ 57 fps. The perf harness measures both with a synthetic full ring.
- *Cloud_Chamber_View (Req 34.9).* A toggle in the Radiation context, persisted as `ui.view.cloudChamber`. While it is on, the Canvas_Renderer skips atoms, bonds, clouds, labels and Photon_Rays, and draws the box outline and the tracks over a near-black background. Off is the default.
- *Photon_Rays (Req 35.1–35.5).*
  - *Drawing.* Each ray appears in the frame its photon was born and fades with τ = 0.1 s and t_max = 0.4 s, a flash. Rays are drawn additively, so N photons along one path are N times brighter up to saturation, which shows intensity (photons per second) (Req 35.4).
  - *Ray options.* A toggle in the same context, on by default.
  - *Squiggle (Req 35.5).* Optional, off by default: a sine drawn along the ray whose screen period is 4 px at 10 MeV rising to 24 px at 1 eV, log-linear in λ, labelled "wavelength not to scale". At 511 keV, λ = 2.43 pm is in fact smaller than an atom. Visible light is 10⁵ times wider than the box.
- *Particle_Palette (Req 35.3).*
  - *Visible (1.65–3.26 eV, 380–750 nm).* λ = 1239.841984/E, then the Wyman–Sloan–Shirley CIE 1931 fit → XYZ → linear sRGB → clip by desaturating toward white → sRGB gamma.
  - *Infrared (< 1.65 eV).* Deep red to dark maroon, dashed.
  - *Ultraviolet (3.26–124 eV).* Violet to magenta, dashed.
  - *X-ray (124 eV–100 keV).* Teal to cyan, double line.
  - *γ (≥ 100 keV).* Pale gold to white, double line.
  - *Labels.* The legend and the Spectrometer label each non-visible band. All hues are chosen apart from the viridis track map.
  - *Band edges.* Physicists name a photon X-ray or γ by its origin (atomic shell or nucleus), not by its energy. The palette bands by energy and says so in its legend.
- *Help text (Req 35.6).* The Radiation context's help says, gently: "A photon's colour, energy and wavelength are one property: E = hc/λ ≈ 1239.84 eV·nm ÷ λ. A brighter ray means more photons per second, not more energy per photon. Charged particles leave tracks; light and neutrons show only through the electrons and protons they knock loose."

### 20. File-size gate (Req 25.6–25.9)

What `scripts/spec.js` enforces (through `@techninja/clearstack` 0.4.x and `.env`), as checked on 2026-12-11 and re-run by task 11.12 (clearstack 0.4.43):

| Gate | Command (check-only) | Files | Limit |
| --- | --- | --- | --- |
| code | `node scripts/spec.js code lines` | `.js`, `.css` except `*.test.js` | 150 (`SPEC_CODE_MAX_LINES`) |
| tests | `node scripts/spec.js tests` | `*.test.js` | 300 (clearstack default) |
| docs | `node --input-type=module -e "import { check } from '@techninja/clearstack/lib/check.js'; await check(process.cwd(), 'docs');"` | `.md` except paths containing `.kiro/` (`SPEC_DOCS_IGNORE`) | 500 (`SPEC_DOCS_MAX_LINES`) |

- *Scope (OD17, resolved after checkpoint 12; Req 25.6, 25.9).* The gate covers only code, tests and docs in the codebase. The `.check/` scratch tree, which `.gitignore` already ignores, and any other git-ignored scratch file are outside it. canvas-first-ui task 36.2 implements this through clearstack's ignore settings, so the three commands below stop reporting scratch files and the violation baseline drops by the `.check/` entries.
- *Covered.* Every `.js`, `.css` and `.md` file outside `SPEC_IGNORE_DIRS` (`node_modules`, `src/vendor`, `.git`, `.configs`, `wasm-kernel/target`, `wasm-kernel/pkg`) and, once canvas-first-ui task 36.2 lands, outside `.check/`, because `SPEC_CODE_EXTENSIONS` is `.js,.css` and `SPEC_DOCS_EXTENSIONS` is `.md`. That includes the generated page modules (`src/data/nuclides.js`, `elementsAll*.js`, the `src/sim/splat/orbital*.js` fits), which their emitters keep under 150 lines by splitting, and the docs under `docs/`. Lines are counted after trimming trailing whitespace (`spec-scan.js`).
- *Not covered.* Rust files (`wasm-kernel/`, for example `physics/composition.rs` at 593 lines), the `.kiro/specs` documents (the docs check skips `.kiro/`; this design has 1742 lines), `.mjs` scratch files, `src/index.html`, the vendored Wasm glue under `src/vendor/`, and every data file: `.json`, `.bin`, `.inc` and `.csv` (`reference/nuclides.full.v1.json` has 4793 lines and `src/data/nuclidesFull.json` 4380). The `.check/` scratch tree and other git-ignored files are outside the gate (OD17). Before canvas-first-ui task 36.2 the commands still scan `.check/`, because it is not in `SPEC_IGNORE_DIRS`, and the gate ignores those reports; after 36.2 the commands skip it. `node scripts/spec.js docs` opens the clearstack docs browser, so the docs gate uses the one-liner above; the dynamic form `import('@techninja/clearstack/lib/check.js').then((m) => m.check(process.cwd(), 'docs'))` gives the same report. `node scripts/spec.js all` is never run, because it rewrites files.
- *Violations, whole tree, before canvas-first-ui task 36.2 (unchanged from 2026-12-11 at task 11.12 and at checkpoint 12).* Code 15: 12 in `scripts/` (`diag/eeqbc-dataset.js`, `golden/capture-start.js`, and in `validate/` `fidelity.js`, `fidelityMetrics.js`, `parse.js`, `reference.js`, `registryRun.js`, `tests/baseline.js`, `tests/phaseA1.js`, `tests/phaseA2.js`, `tests/phaseB.js`, `tests/phaseBT48.js`) and 3 in `.check/` (`cfui-22` and `cfui-24/pretty-toolbarItems.js`, `subatomic-1.2/vendor-before/wasm_kernel.js`). Tests 1: `scripts/validate/fidelity.test.js` (405). Docs 9: `UPGRADE_TODO.md` (1178), `docs/physics-engine.md` (506), `docs/physics-gaps.md` (797) and 6 in `.check/cfui-18/`. Every one predates the feature or is a scratch file.
- *Violations, whole tree, after canvas-first-ui task 36.2 (expected).* Code 12 (the 12 `scripts/` files above), tests 1 (`scripts/validate/fidelity.test.js`) and docs 3 (`UPGRADE_TODO.md`, `docs/physics-engine.md` and `docs/physics-gaps.md`): the 3 code and 6 docs entries in `.check/` drop out. The first gate run after 36.2 records the actual counts here, and any difference from the expected counts is a finding for that run.
- *When.* At each checkpoint, after the feature's tests pass, over the files added or changed since the previous checkpoint (`git diff --name-only <last checkpoint commit>`). During a task, a file over its limit is recorded in the task's as-built notes as a flag ("`rendererTracks.js` 171 lines: split at checkpoint"), and the task goes on.
- *Decomposition.* The checkpoint splits each flagged file into modules within the limit, along a real seam (pure logic from DOM, one concern per module, as the existing `*Panel.js`/`*Buttons.js` splits do), reruns the tests, and then commits. Files that predate the feature and that the feature did not change stay as they are: the 12 `scripts/` code files, the 405-line `fidelity.test.js`, and the 3 in-tree docs.
- As built (task 11.12):
  - *Doc.* `docs/physics-subatomic-composition.md`, 413 lines (Req 25.5, 23.1, 23.2): the Atom_Composition and the Composition_API; the two tiers with their sources, files and budgets; the Particle_Unbound_Nuclides and the drip lines; the Unsupported_Fallback and the Element_Display_Records; the Composition_Clouds (Slater's rules, the f subshells spherically averaged, the "≈" cases); the teaching note of Component 18 with the Phase B task pointers; how to use atom_builder, the drawer switch, the Inspector buttons and the CLI; where the data lives and how to rebuild and check it; and an exact-versus-illustrative table. markdownlint (`.configs/.markdownlint.jsonc`) reports 0 errors.
  - *Index link.* The repository has no docs index, and `docs/physics-engine.md` is already over the docs limit (506 lines), so a link there would make it a changed file over its limit. The link is a short paragraph in the README's Specification section (426 lines), which also names `physics-engine.md`.
  - *Numbers checked against the tables* (`.check/subatomic-11.12/facts.mjs`, `facts.out`). From `reference/nuclides.full.v1.json` and CODATA 2018 u·c²: S_n(¹²⁸I) = 6826.13 keV, S_p(¹²⁸Xe) = 8166.29 keV, ¹²⁸I t½ 24.99 ± 0.02 min with β⁻ 93.1 ± 0.8 % (Q 2122.50 keV) and B+ 6.9 ± 0.8 % (Q_EC 1255.76 keV), ¹²⁸Xe stable, ¹²⁸Te 2.25 Yy (2β⁻), iodine listed ¹⁰⁶I–¹⁴⁷I, and the header counts (4378 entries, 3558 ground states, 820 isomers, 108 unbound, 7216 modes, 2171 unknown branches). V_C is 10.553 MeV for p + ¹²⁷I, 0.600 for p + p, 2.189 for p + ¹²C and 0.444 for d + t; kT is 0.0257 eV at 298 K and 0.0259 eV at 300 K, so the barrier is 4.1×10⁸ kT. One 6.826 MeV photon gives a ¹²⁸I recoil of 195.5 eV. The NCNR table (fetched with `/usr/bin/curl` on 2026-12-11) gives iodine σ_abs = 6.15 b. The vendored Wasm is 560,769 B and 236,478 B with `gzip -9`, sha256 `ca678fbf…`, as after task 11.4. A CLI run of atom_builder (`cli-demo.stderr`) gives the `[tickle]` hint line and `COMP` rows the doc quotes, and its `CE` dE values are −2.2246 MeV (¹H + n) and −5.4935 MeV (²H + p).
  - *Table and fit checks.* `scripts/tables/subatomic/check.js` (both tiers), `scripts/tables/elements/check.js`, `node scripts/spec.js tables` and `fitOrbitalsExt.js --check` (162 s, all 11 modules identical) pass.
  - *Gate re-run.* The three commands above give the same 15 code, 1 test and 9 docs violations as on 2026-12-11, and the new doc is not among them. Both forms of the docs one-liner give the same report. Over the 139 gated files added or changed since checkpoint 2 (`git diff --name-only 4f14ad3` plus untracked files; 104 code, 32 test and 3 docs, including other specs' work on this branch), none is over its limit (`.check/subatomic-11.12/changedSince.mjs`, `changed-since-cp2.out`). Ten are within 3 lines of it. Six are at exactly 150 (`app-toolbar.js`, `appToolbarActions.js`, `rendererCloudLabelDraw.js`, `rendererCloudLabels.js`, `splatCharge.js` and `splatLobeList.js`), and `toolbarItems.js` is at 149, so any further line in them needs a split.
- As built (checkpoint 12, Phase A follow-ups). Logs and screenshots are in `.check/subatomic-12/`.
  - *Fix 1: long-press tooltips on touch (Req 32.4, 26.12).* A `title` shows on hover only, so a touch user could not read the ±p / ±n teaching note (task 11.4) or the branch percentages of the stability badge (task 11.6).
    - *Extraction.* `src/utils/longPressTip.js` (118 lines) holds the Toolbar's long-press logic and placement, moved out of `appToolbarTip.js` (now 72 lines): `TIP_MS` (500 ms), `TIP_HOLD_MS`, `placeTip(tip, el, text)` and `watchLongPress(host, { targetOf, show, hide, holdMs, click })`. The Toolbar's behaviour is unchanged: `appToolbarTip.js` keeps its exports, re-exports `TIP_MS` and `TIP_HOLD_MS`, and passes the disabled-button "tap shows why" as the `click` hook. `app-toolbar-tip.test.js` and `app-toolbar-clouds.test.js` pass unchanged.
    - *Inspector.* `src/sim/inspectorCompTip.js` (57 lines) watches `#inspComp`. A 500 ms press on an element of the section that has a `title` shows that title in the new `#inspCompTip` (`role="tooltip"`), and the release does not fire a button. A tap still fires it. The targets are the four nucleon buttons, the stability badge and its Illustrative_Marker, the nuclide and the Unsupported_Element tag. The ±e buttons have no title, so a long press on them is an ordinary press. A press that moves past the tap slop is no long press, as on the Toolbar.
    - *Hold (decision).* The note is about 70 words, so the tooltip stays `COMP_TIP_HOLD_MS` (15 s) after the release, instead of the Toolbar's 1.5 s, or until the next press anywhere on the page (a capture-phase `pointerdown` listener on the document).
    - *Markup and style.* `index.html` adds `#inspCompTip` and the class `comp-section` (the tooltip's offset parent) to `#inspComp`. `inspector-comp.css` copies the Toolbar tooltip's look into `.comp-tip` and turns off text selection and the touch callout on `.comp-btn` and `.comp-stability`. `bindCompButtons` boots the tooltips and returns their cleanup.
    - *Test.* `inspector-comp-tip.test.js` (browser, 3 tests): a long press on +p shows the ³H note inside the section and sends no tickle, the tooltip stays after the release, and a tap sends one tickle and hides it; −n too; a long press on ²⁴ᵐNa's stability badge shows its IT (γ) and β⁻ 0.05 % branches, and a press outside hides it; a long press on +e still sends.
  - *Fix 2: the ion charge magnitude (display only).* `moleculeClassifier.js::ionCharge` writes the magnitude of an integer charge of 2 or more in a lone ion's formula: He²⁺, Mg²⁺, Ca²⁺, O²⁻, Fe³⁺. A charge of ±1 keeps each branch's old text (`Na+`, `Cl⁻`, `He⁺`, `Xe⁺`), and so does a fractional partial charge (`O⁻` for −0.834). `macroName` is unchanged ("Helium Ion").
    - *What matches on the classifier.* `reactionRules.js::countFormulas` counts clusters by `info.key`, and `hudVerdict.js::evaluateProducts` looks the expected products up in those counts, so the HUD product rows and the verdict read the key. A lone atom's key is its symbol (`H+` for a bare proton, `Ar`), and the fix does not touch it. No expected product names a lone ion (the catalog's product formulas are molecules and `Ar`). The Reaction log writes the spec's equation and the bond events' symbols, never a classifier name. Only display reads `formula`: the species list (which also groups by it, so He⁺ and He²⁺ are now two rows), the canvas molecule labels, the Inspector's molecule line and its summary.
    - *Layer-off scenes that change (`ionScan.mjs`, `ion-scan.out`).* Each of the 39 kernel scenes was loaded in the worker core on the vendored Wasm, with each atom's page charge taken from its first Snapshot as `newAtom` does, and every lone atom was classified at frames 0, 1, 5, 20, 50, 200 and 600. Only caf2_precipitate changes: its Ca²⁺ ions read "Ca²⁺ · Calcium Ion" (was "Ca+") while free, which is 8 ions at frame 0 and 2 at frames 1–20; from frame 50 on all are bonded. No other scene has an atom with an integer charge of magnitude 2 or more.
    - *Kernel and golden.* No kernel file, golden file or manifest cell changes; `capture-start.js --check` and the parity runs below confirm it.
    - *Test.* `src/data/moleculeClassifier.test.js` (node, 2 tests): the magnitudes with the key kept, and the unchanged singly charged, fractional and neutral cases.
  - *Live check (`live.mjs`, `live.out`).* It ran against the dev server with the noReload hook and the WebGPU flags of `.check/cfui-15.2/webgpuArgs.mjs`, in three runs: WebGPU at 1024×768 touch (CDP touches), WebGPU at 1280×800 (mouse), and Canvas at 1024×768 touch with `navigator.gpu` hidden. All 84 checks (28 per run) passed with no page errors. In atom_builder with the layer and the clouds on:
    - ¹H − e gives a bare proton: the Nucleus_Marker and "H +1", no cloud.
    - + p is refused with "²He is unbound: two protons with no neutron can’t hold together (try ³He)". *Adjustment:* as task 11.10 found, ¹H + p is the unbound ²He, so the path goes through + n (a bare deuteron) and then + p to ³He²⁺. Its marker reads "He +2", it has no cloud, and the classifier names it "Helium Ion (He²⁺)" in the Inspector, the summary ("He selected · Helium Ion (He²⁺)") and the species list ("1× He²⁺ Helium Ion").
    - + e + e gives He with its closed 1s² shell cloud (Density_Mode extension fit).
    - ³H + n is refused with "⁴H is unbound: beyond the neutron drip line it sheds a neutron at once (try ³H)".
    - A long press on +p (touch, or the mouse held in the 1280×800 run) shows the ³H teaching note and sends no op; the next press hides it.
    - An iodine placed with the Place tool, + p, gives ¹²⁸Xe: "stable", the card "Xe · Xenon-128 · q = +1", the classifier's "Xenon Ion (Xe⁺)", and the canvas label "Xe +1". Then − p and + n give ¹²⁸I, "radioactive · β⁻ / β⁺+EC · t½ 24.99 min" (+ n from ¹²⁷I, as task 11.6 did). A long press on the stability badge shows "Half-life 24.99 min (NUBASE2020). Branches, in % of all decays: β⁻ 93.1 % · β⁺+EC 6.9 %."
    - *Screenshots.* `{webgpu-1024x768-touch,webgpu-1280x800,canvas-1024x768-touch}-{bare-proton,He2plus,He2plus-inspector,He,3H-plus-n-refused,long-press-plus-p-tooltip,long-press-plus-p-tooltip-panel,128Xe,128Xe-inspector,128I-stability-tooltip,128I-stability-tooltip-panel}.png`.
  - *Verification.*

    | Check | Result |
    | --- | --- |
    | `cargo test --release --features cli` (alone) | 551 passed, 0 failed, 19 ignored; `start_hashes.rs` 1587.7 s |
    | `capture-start.js --check` | 5078 cells identical, 62 within `allowed_changes`, 8 load rejections unchanged (1565.1 s) |
    | `parity-presets.js baseline` | 39 scenes, 0 mismatched (atom_builder: 7 atoms, 7 events, 1 rejected; 184.3 s) |
    | `parity-presets.js --all --scenes atom_builder` | 66 presets, 0 mismatched |
    | `scripts/parity/experiments.js` | 15 experiments, 0 mismatched |
    | `validate.js --gates-only` | 15/15 |
    | `scripts/test.js node` | 1222/1222 (1220 after task 11.10, plus the 2 classifier tests) |
    | `scripts/test.js browser` | 232/232, 55 files (229 and 54 before, plus `inspector-comp-tip.test.js`) |
    | `tables/subatomic/check.js`, `tables/elements/check.js`, `spec.js tables` | both tiers OK; the Element_Display_Records OK |
    | `fitOrbitals.js --check` | all 12 modules identical (219 s) |
    | `fitTextbook.js --check` | all 5 modules identical (125 s) |
    | `fitOrbitalsExt.js --check` | the 7 extension and 4 committed modules identical (213 s) |
    | Perf harness (noReload) | 7 of 8 budgets pass; the accepted Trap drag → drawn tail fails at 2 frames against ≤ 1 (1.5 at task 11.10, 2 at checkpoint 2) |
    | `spec.js imports`; prettier, eslint and stylelint on the 142 changed code and test files | OK |
    | markdownlint on the two changed docs | 0 errors |

    - *Perf.* knallgas_3d 58.6 fps (task 11.10: 58.0), water_liquid 30.5 fps (30.4), sim isolation 0.2 % and 2.5 %, Selection 1 frame, Trap Command 1.8 ms, Slingshot 1 frame.
    - *Markdown and prettier.* Prettier would realign tables in `README.md` that predate this feature, and the repository's docs are not prettier-formatted, so markdown is checked with markdownlint only.
  - *Sizes against the budgets (Req 26.5, 26.6, 7.7).* Measured on the files committed at checkpoint 12. gzip is Node's `zlib.gzipSync` at its default level for the tables, as task 11.1 measured, and `gzip -9` for the Wasm, as tasks 11.3 and 11.4 measured.

    | Item | Measured | Budget |
    | --- | --- | --- |
    | `reference/nuclides.full.v1.json` | 667,258 B | ≤ 700 KB |
    | `wasm-kernel/src/tables/nuclides_full.bin` | 163,280 B (67,276 B gzip) | ≤ 176 KiB (180,224 B) |
    | `src/data/nuclidesFull.json` | 183,757 B, 36,759 B gzip | ≤ 192 KB, ≤ 48 KB gzip |
    | `wasm_kernel_bg.wasm` (sha256 `ca678fbf…`) | 560,769 B, 236,478 B gzip -9 | |
    | Wasm_Build growth over 432,795 B / 164,895 B | +127,974 B, +71,583 B gzip | ≤ 196,608 B (192 KiB), ≤ 73,728 B (72 KiB) gzip |

    The gzip margin left under the 72 KiB cap was 2,145 B, as after task 11.4, and checkpoint 12 changed no kernel file. After checkpoint 12 the maintainer retired the caps (OD18). This table is the baseline of the first Size_Record (checkpoint 4), and the Ionization_Table and the Capture_Table are recorded there rather than fitted into the 2,145 B ("Size policy", Component 14).
  - *File_Size_Gate.* The three commands give the same 15 code, 1 test and 9 docs violations as at task 11.12, all in files that predate the feature or in `.check/`. Over the 145 gated files added or changed since checkpoint 2 (108 code, 34 test, 3 docs; `changed-since-cp2.out`), none is over its limit, so nothing is split. The same ten are within 3 lines of it. The files this checkpoint added or changed: `longPressTip.js` 118, `appToolbarTip.js` 72, `inspectorCompTip.js` 57, `inspectorCompButtons.js` 123, `moleculeClassifier.js` 129, `inspector-comp.css` 145, `inspector-comp-tip.test.js` 118, `moleculeClassifier.test.js` 35 and `docs/physics-subatomic-composition.md` 413.
  - *Commits.* `e0dcbdc` kernel (tasks 11.3 and 11.4 kernel side, the vendored Wasm, the worker's `why` reply, the parity readers); `12cb191` the Element_Display_Records and naming by Z (11.7); `c19fd60` the orbital fit extension and Composition_Clouds (11.9, 11.10); `9af3505` the Inspector (11.4 page side, 11.6, and both fixes above); then the docs and spec commit. `moleculeClassifier.js` went in twice: its task 11.7 hunk with `12cb191`, the charge fix with `9af3505`. `.check/subatomic-2/treeClosure.mjs e4a9a3f` resolves every reference in its own commit tree apart from two lines it misreads: the `import` statements inside the string literals that `scripts/tables/elements/emit.js` writes into `src/data/elementsAll.js`, whose targets are in `src/data/` in the same commit.

## Data Models

### KernelConfig and State additions

```rust
// config.rs: built as { name, subatomic: true, ..BASELINE } — never edits BASELINE
pub struct KernelConfig { /* …existing… */ pub subatomic: bool }

// types.rs State additions (all preallocated at scene load, no step-loop alloc)
pub subatomic:   bool,
pub comp:        composition::Composition,   // z, n, ne, nuclide, unsupported
pub level:       Vec<u8>,                     // current electronic level per atom
pub level_timer: Vec<f32>,                    // frames until spontaneous emission
pub particles:   particles::Particles,        // capped radiation SoA
pub decay_scale: f64,                          // Decay_Clock factor s
pub decay_log:   Vec<i64>,                      // MAX_DECAY_LOG events
pub n_decay:     usize,
pub comp_events: Vec<f64>,                      // MAX_COMP_EVENTS
pub n_comp:      usize,
pub pending_ops: [ (u64, u32, u8); 64 ],        // frame, slot, op ring
pub ledger:      ledger::Ledger,                // 9 energy columns (medium added at checkpoint 2)
// checkpoint 2 revision
pub xs_scale:    f64,                           // Cross_Section_Scale k
pub range_scale: f64,                           // Range_Scale R_s
pub track_verts: Vec<f64>,                      // MAX_TRACK_VERTS × 6 per frame
pub n_verts:     usize,
pub photon_rays: Vec<f64>,                      // MAX_PHOTON_RAYS × 8 per frame
pub n_rays:      usize,
pub beta_cdf:    Vec<f64>,                      // load-time CDFs of Full_Tier-only β emitters
```

Atom_Capacity for the new per-atom buffers follows the current `MAX_ATOMS` sizing by default (Open Decision 7); the realism design's scene-load Atom_Capacity (up to 4096) is inherited if present.

### Observables extension

`OBS_LEN` grows past 12 to add: cumulative decay count by mode, live particle count, decay/particle/comp overflow, `ledger_sum`, `ledger_drift_max`, and (checkpoint 2) cumulative neutron and proton captures, track-vertex and photon-ray overflow. `simProtocolLayout.js::OBS_LEN` tracks it. No `state_hash` reads `st.obs`.

### Snapshot v2 (float64)

- Header: a `VERSION` field set to 2.
- Per-atom composition block appended to the atom record: `z, n, ne, netCharge, flags`.
- Radiation_Particle block: `nParticles` in the header, then `[kind, x, y, z, ke]` per particle.
- `snapshotLen(nAtoms, nBonds, nTrans, nEvents, nParticles)` extended. Version-1 decode path kept.
- Checkpoint 2: the particle record is `[id, kind, x, y, z, ke]`, followed by the track-vertex block (`H.N_TRACK_VERTS`, stride 6) and the Photon_Ray block (`H.N_PHOTON_RAYS`, stride 8), as Component 9 describes; the composition flags gain bit 32 `ESTIMATED`.

### Reference tables (JSON → Rust include; Req 7)

- `reference/nuclides.subatomic.v1.json` — per Nuclide: `z, n, symbol, mass_u, mass_unc_u, half_life_s, half_life_unc_s, abundance, modes[{mode, branch, q_kev, q_unc_kev, spectrum_cdf}], source{mass, decay, url}`.
- `reference/spectra.subatomic.v1.json` — per element: strong lines `{wavelength_nm, rel_intensity, source}`; hydrogen marked `rydberg: true`.
- `reference/xray.subatomic.v1.json` — per element: `{k_alpha_ev, k_beta_ev, source}`.
- `reference/stopping.subatomic.v1.json` — ESTAR/PSTAR/ASTAR stopping power vs energy, labelled illustrative: dry air from task 3.27 (the Track_Renderer's slowing-down), extended with water and argon by task 7.2.
- Checkpoint 2 additions:
  - `reference/nuclides.full.v1.json` → `wasm-kernel/src/tables/nuclides_full.bin` + `nuclides_full.inc` and `src/data/nuclidesFull.json` (the Full_Tier, Component 14).
  - `reference/ionization.subatomic.v1.json` → `wasm-kernel/src/tables/ionization.inc` and `src/data/ionization.js` (Component 17).
  - `reference/capture.subatomic.v1.json` → `wasm-kernel/src/tables/capture.inc` (Component 18).
  - `src/data/elementsAll.js` from `scripts/tables/elements/` (Component 15).
  - `src/data/stopping.js` (a page copy of the dry-air stopping table for the Bragg brightness).
  - Each has a `check.js` that regenerates it from the cached or committed sources and fails on any difference. Each runs in the Check_Command `spec` stage as a `tables` extension, with its paths in the `clearstack.spec.js` watch list.
- Generators `scripts/tables/subatomic/build.js` and `check.js`; the check runs in the Check_Command `spec` stage and fails on any JSON↔include mismatch or any missing source/uncertainty (Property 9).
- As built (task 1.4):
  - *Sources and cache.* `build.js` downloads with `/usr/bin/curl -sL -o` the AME2020 `mass_1.mas20.txt` (masses, Q_β) and `rct1.mas20.txt` (Q_α) and the NUBASE2020 `nubase_4.mas20.txt` (half-lives, branches, abundances, isomers) from `https://www-nds.iaea.org/amdc/ame2020/`, and the ENSDF decay radiations of each radioactive Nuclide from the IAEA LiveChart API (`https://nds.iaea.org/relnsd/v1/data?fields=decay_rads&nuclides=<A><sym>&rad_types=<bm|bp|a|g>`, 28 files for 7 parent keys; ²⁴Na and ²⁴ᵐNa share `24na`). All were retrieved 2026-12-10. They are cached, not committed, in `.check/tables/subatomic/sources/` (git-ignored, as the EEQBC Fortran inputs of realism task 5.34 are kept out of the tree), with a `manifest.json` of URL, retrieval date and SHA-256. The committed JSON repeats that metadata per file. A file already cached is not fetched again, `--offline` refuses the network, and `--refresh` downloads everything again. The LiveChart API returns the same rows in a varying order, so the cache stores each CSV with its data rows sorted and the build orders fed levels by energy; two `--refresh` runs give byte-identical outputs.
  - *Files.* `scripts/tables/subatomic/`: `build.js`, `check.js`, `sources.js` (paths, citations, cache), `nuclideList.js` (the committed set and why), `parseAmdc.js` (fixed-width AME/NUBASE readers; numbers kept as the source's decimal strings), `parseLivechart.js`, `modeBranches.js` (branches and Q-values), `modes.js` (fed levels, particle energies, γ cascades), `betaSpectrum.js`, `entry.js`, `assemble.js`, `emitRust.js`, `validate.js`, with `parse.test.js` and `validate.test.js`. The kernel side is `wasm-kernel/src/physics/nuclides.rs` (types, `find`, `find_state`, `most_abundant`, `max_z`) including the generated `wasm-kernel/src/tables/nuclides.inc` (`NUCLIDES`, `DECAY_MODES`, `DECAY_LEVELS`, `GAMMAS_KEV`, `BETA_CDF`). Nothing in the step loop reads them yet; tasks 1.6 and 3.x do.
  - *Committed Nuclides (Req 7.7).* 57 entries. 49 are stable: every NUBASE `stbl` isotope of the 21 Element_Table elements, because Natural_Mode takes the most abundant one and the Composition_API add/remove-neutron operations step between them (Req 2.3, 3.6), plus ²⁰⁶Pb, the α daughter of ²¹⁰Po. 8 are radioactive, each with its user recorded in `used_by`: ³H (tritium_decay), ⁸Be (α inside the element set), ¹⁴C (β⁻), ²²Na (β⁺/EC, 511 keV target), ²⁴Na (neutron activation of ²³Na), ²⁴ᵐNa (isomeric γ, Req 8.7), ⁴⁰K (β⁻/EC/β⁺ branching, Radioactive_Source) and ²¹⁰Po (α with visible recoil). Every daughter is in the table. Pb (Z 82) and Po (Z 84) have no Element_Table row, so they will use the Unsupported_Fallback (task 1.6), and `max_z()` is 84.
  - *Entry contents.* Per entry: neutral-atom mass and uncertainty (AME2020; an isomer adds E_exc/(u c²)), half-life in s with uncertainty and the source's value and unit (NUBASE2020, 1 y = 365.24219878 d), abundance, a source citation with DOI or URL, and per-quantity provenance. Per mode: daughter, branch (NUBASE2020; a `B+` total without the e⁺/EC split is split by the ENSDF β⁺ : EC intensity sums and says so in `derivation`), Q-value and uncertainty (AME2020: Q_β⁻; Q_EC from the daughter's row; Q_β⁺ = Q_EC − 2m_ec²; Q_α from rct1; an isomer adds E_exc), emitted and absorbed particles, and the fed levels with branch, particle energy (β endpoint Q − E_level, α energy from ENSDF or the two-body split, 0 for EC and IT) and the dominant γ cascade. A level with no ENSDF γ out of it and a share below 10⁻⁶ of its mode is listed in `omitted_levels` (one ²¹⁰Po α level). Each β branch has a 65-point CDF of the allowed shape with the non-relativistic Fermi function, an Illustrative_Marker quantity for forbidden transitions such as ⁴⁰K. Branch uncertainties are `null` where the source states none. Two field layouts differ from the Data Models sketch above: the β CDF is per fed level (`levels[].cdf`) rather than per mode (`spectrum_cdf`), because one mode can feed several levels with different endpoints (²²Na, ²⁴Na); and `source` is `{citation, doi, url}` with a per-quantity `provenance` object in place of `{mass, decay, url}`. A stable entry has `half_life_s: null`.
  - *Checks.* `validate.js` reports, with the entry id: a missing citation, mass, half-life or Q uncertainty; a daughter absent from the table; nucleon number or charge not conserved with the emitted and absorbed particles (Req 7.6); a Q-value more than 3σ from the tabulated mass difference; level branches not summing to 1; a γ cascade that does not carry the level energy; a β CDF that is not monotone from 0 to 1. `check.js` validates the committed JSON, regenerates the include in memory and compares it byte for byte, and, when the cache is present, rebuilds the JSON from it and compares that too (skipped, and said so, when the cache is absent, so the check never needs the network). It runs in the Check_Command `spec` stage as the `tables` extension in `clearstack.spec.js`; `node scripts/spec.js tables` runs it alone. The Property 9 property test is task 1.5.
  - *Element set (D4, realism D23).* `layout::EL_SYMS` appends He, Li, Be, B, Ne at indices 16–20 and `N_ELEMENTS` is 21, so every existing `el_idx`, pair cell and Snapshot element id keeps its meaning; `N_ELEMENTS_V1 = 16` names the old count. Realism D23 also listed Al and Si; no committed Nuclide or scene needs them, so they are left for a later task. `el_mass` adds the CIAAW standard atomic weights (conventional values for Li and B). The `EL_TABLE` rows take lj_sig = van der Waals radius (Bondi 1964 for He, Li, Ne; Mantina et al. 2009 for Be, B), the convention of the 16 rows; uffX1/uffD1 from UFF Table 1 (He4+4, Li, Be3+2, B_3, Ne4+4); lj_eps = uffD1, because the 16 rows' lj_eps carry no recorded source; maxBonds = reaxV = the common valence (0 for He and Ne, which also selects the Noble_Wall); reaxKover = reaxCsat = 0.
  - *Pair table and remaps.* `PAIR_TABLE_V1` is the 16-element `pair_table.inc` and `PAIR_TABLE = widen_pair_table(&PAIR_TABLE_V1)` is built at compile time: cell (a, b) moves from a·16 + b to a·21 + b, and every pair with an appended element is `PAIR_NONBONDING` (D_e = r0 = α = 0, noble flag 1, no π term), so it interacts through LJ, and Coulomb when charged, only. `State::load_pair_table` copies a 21-element table as is and reads any other length as a 16-element table exactly as before (cells past a short input keep their value) with the appended pairs non-bonding. `copy_el_table` copies a 21-element table as is, reads the stride-6 and stride-8 16-element formats as before, and fills rows 16–20 from `EL_TABLE`. So the legacy JSON scenes, the fixtures and the browser's 16-element tables load the same cells as before (Req 1.6). `State::new` keeps zeros for the 16×16 block and starts the appended pairs non-bonding.
  - *Charge models.* The per-element arrays grow by five rows, read only for atoms of the new elements: `QEQ_PARAMS` from Open Babel `qeq.txt`; the EEQBC element parameters, Pauling electronegativities and D3 vdW radii from the pinned multicharge 4bb6c96 and mctc-lib 71a21af files by the parsing of `eeqbc-dataset.js`; `SO_EPS` = 0 (He, Li, Be, Ne have no fine structure in the ground term; B is not a Spin_Orbit_Centre while its pairs are non-bonding); no HSTF row and covalent radius 0 for SQE, which covers them as noble at q = 0. Every new value was checked against a fresh download of its source. The loops that run over all elements (the pair-list completeness check, the `so-quench` rebase, the SQE fallback report, the EEQBC r_tail over the elements present) skip noble pairs or absent elements, and the element bitsets stay u32 with a compile-time assertion `N_ELEMENTS ≤ 32` (`MISSING_PAIR_WORDS` sizes the SQE pair bitset). No existing row changed.
  - *JS side (decision).* The page keeps its 16 force-field elements: `EL_SYMBOLS` in `src/sim/elementTable.js` (and the worker copy in `simCoreReads.js`), `ELEMENTS` in `src/data/elements.js`, the Element_Palette, the spawn list, the periodic-table picker, the Orbital_Fits, the splat elements and the audio tables are unchanged. The new rows are LJ-only with an lj_eps no Gate_Test has validated, so offering them in the palette would put unvalidated physics in front of the user. A kernel index 16–20 takes the existing unknown-index fallbacks: no splat element, the largest contact σ, no Element_Note and no Density_Mode fit (`elementTable.test.js` pins this). No scene and no UI path can create such an atom in Phase A before the Composition model; the Snapshot v2 and Inspector tasks (1.11, 1.13) give them a display path.
  - *Wasm.* The vendored build changes because the element tables grow (`node scripts/build-wasm.js`, `wasm_kernel_bg.wasm` sha256 `57418210…`); it stays uncommitted.
  - *Tests.* `wasm-kernel/tests/element_set.rs`: indices only append and SMILES parses the new symbols; every original pair cell survives the widening and every appended pair is `PAIR_NONBONDING`; 16-element pair tables of any length and the stride-6, stride-8 and short element tables load the same cells as the pre-expansion code; one atom of each new element next to a water molecule never bonds and stays finite for 200 frames under `baseline` and for 60 frames under each of the 66 presets. `physics::nuclides` unit tests pin the ³H row, the natural isotopes, the ²⁴ᵐNa isomer and the index ranges. `parse.test.js` and `validate.test.js` cover the parsers, the β CDF, the CSV canonical order, the committed set and each kind of defect.
  - *Bit identity.* `cargo test --release --features cli` passes (495 tests; `start_hashes.rs` in 1438 s), `capture-start.js --check` gives 4946 cells identical, 62 `baseline` cells within `allowed_changes` and 8 load rejections unchanged, `parity-presets.js baseline` gives 38 scenes with 0 mismatched, and the Gate_Tests pass 15/15. No golden file or manifest cell changed.

### New wasm exports

`wasm_set_subatomic(on)`, `wasm_tickle(slot, op)`, `wasm_comp_events()`, `wasm_set_decay_scale(s)`, `wasm_decay_log()`, `get_composition()`, `get_particles()`, `wasm_emit_photon(x, y, dir, wl_nm)`, `wasm_emit_electron(x, y, dir, ke)`, `wasm_source(slot, z, n)`, `wasm_irradiate(slot, kind)`. Checkpoint 2: `wasm_emit_nucleon(kind, x, y, z, dx, dy, dz, spectrum, ke, count)`, `wasm_set_cross_section_scale(k)`, `get_track_verts()`, `get_photon_rays()`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Numbering is for this spec and restarts at 1. Each property below is implemented by a single property-based test (Rust `proptest`, or `fast-check` for JS), tagged with the feature name and the property number and title in a comment, at a minimum of 100 iterations.

### Compatibility, determinism, and parity

### Property 1: Existing scenes and presets reproduce their start-of-feature output

*For all* existing Scene_Catalog scenes, KernelConfig_Presets, seeds, and frame counts, with the Subatomic_Layer flag off, the final state hash and the standard output equal the values recorded in the Golden_Test and the Start_Hash_Manifest at the start of this feature, except manifest cells added to `allowed_changes` for a flag-on scene.

**Validates: Requirements 1.2, 1.3, 1.4, 1.5**

### Property 2: Inactive layer leaves legacy random sequences unchanged

*For all* scenes and seeds, the thermostat and plasma-break random sequences are identical whether the Subatomic_Layer flag is on or off.

**Validates: Requirements 6.4**

### Property 3: Derived identity follows the composition

*For all* valid compositions (Z, N, e) the kernel accepts, the derived element equals f(Z), the net integer charge equals Z − e, and the mass equals the Nuclide_Table atomic mass for an explicit N or the Element_Table standard weight for Natural_Mode, updated before the next force evaluation.

**Validates: Requirements 2.2, 2.4**

### Property 4: Composition operations round-trip and invalid ones change nothing

*For all* atoms and operations, an add operation followed by the matching remove operation restores the Atom_Composition and the external-work total within 1e-9 kJ/mol, and an operation that would produce Z < 1, N < 0, e < 0, or a (Z, N) pair absent from the Nuclide_Table leaves the atom unchanged and returns an error code.

**Validates: Requirements 3.6, 3.8**

### Property 5: Any proton count is representable and stays finite

*For all* Z from 1 to the largest Z the Nuclide_Table covers, an atom of that Z is represented by an Element_Table row or by the Unsupported_Fallback, and stepping it produces no panic and no non-finite position, velocity, or force.

**Validates: Requirements 4.3**

### Property 6: CLI, Wasm, and Worker give bitwise-equal results

*For all* scenes, seeds, presets, and frame counts, the final state hash, the per-atom Z, N, e, and net charge, the Decay_Log, the Composition_Events, and the Radiation_Particle buffer from the Wasm_Build and the Sim_Worker are bitwise equal to those from the CLI_Harness.

**Validates: Requirements 5.6, 6.5**

### Property 7: Runs are reproducible across repeats

*For all* scenes, seeds, and frame counts, running the CLI_Harness twice with the same inputs produces byte-identical output, including the Decay_Log, Composition_Events, and the Radiation_Particle buffer.

**Validates: Requirements 6.3**

### Property 8: Composition round-trips through the Snapshot

*For all* Atom_Compositions the kernel accepts, encoding the composition into the Snapshot layout and decoding the Snapshot yields the same (Z, N, e) and net charge.

**Validates: Requirements 2.7**

### Reference tables

### Property 9: Generated tables equal their source and are fully cited

*For all* Reference_Table entries, the generated Rust include equals the JSON source, every entry carries a source and the required uncertainties, and every tabulated decay conserves proton-plus-neutron count and charge with its emitted particles and names a daughter Nuclide that is present in the Nuclide_Table.

**Validates: Requirements 7.4, 7.5, 7.6**

### Decay

### Property 10: Decay decisions follow the per-frame probability

*For all* decay constants λ, Decay_Clock factors s, and frames, an atom decays exactly when the keyed Random_Stream draw is below p = 1 − exp(−λ·s·Δt_frame).

**Validates: Requirements 8.1**

### Property 11: Decay events conserve nucleons, charge, momentum, and energy

*For all* Decay_Events, the daughter proton-plus-neutron count plus emitted nucleons equals the parent's, the daughter charge plus emitted-particle charge equals the parent's, the daughter momentum plus emitted-particle momentum equals the parent's within 1e-9 relative, and the total energy including the Q-value is accounted within 1e-6 relative.

**Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5**

### Property 12: Decay statistics match the half-life

*For all* seeds of a scene with at least 1000 atoms of one radioactive Nuclide, the half-life fitted from the surviving-atom count, divided by the Decay_Clock factor, lies within the 3σ binomial band of the Nuclide_Table half-life.

**Validates: Requirements 9.5**

### Property 13: The Decay_Clock does not change a no-decay trajectory

*For all* scenes with no radioactive atom and all Decay_Clock factors, the final state hash is independent of the Decay_Clock factor.

**Validates: Requirements 9.3**

### Particles and interactions

### Property 14: Interactions close momentum and energy and stay finite

*For all* interaction scenes with no thermostat, the Observables energy-bookkeeping sum (atom kinetic, potential, particle, rest-mass, ionization, escaped) is constant within 1e-6 relative, the momentum given to atoms plus the momentum of remaining Radiation_Particles equals the pre-interaction momentum within 1e-9 relative, and no atom has a non-finite position, velocity, or force.

**Validates: Requirements 13.2, 13.3, 13.5**

### Property 15: The particle buffer bounds itself without stopping the run

*For all* spawn sequences, the live Radiation_Particle count never exceeds the buffer capacity, particles beyond capacity are counted in the overflow counter, the run continues, and the step loop allocates no heap memory.

**Validates: Requirements 11.3, 11.6**

### Property 16: Photoelectric emission respects the binding threshold

*For all* photon energies and atoms, an electron is emitted only when the photon energy exceeds the atom's binding energy, and the emitted electron's kinetic energy equals the photon energy minus the binding energy.

**Validates: Requirements 12.2, 12.3**

### Property 17: The Compton shift follows the formula

*For all* scattering angles θ, the photon wavelength shift applied equals (h / m_e c)(1 − cos θ) within tolerance.

**Validates: Requirements 12.4**

### Property 18: Annihilation produces two opposite 511 keV photons

*For all* positron-electron annihilation inputs, exactly two photon Radiation_Particles are produced, each of 511 keV, with momenta that sum to the pre-annihilation momentum within tolerance.

**Validates: Requirements 12.7**

### Excitation and X-rays

### Property 19: Hydrogen Balmer lines match the Rydberg formula

*For all* hydrogen transitions from n ≥ 3 to n = 2, the emitted wavelength matches 1/λ = R(1/2² − 1/n²) within the stated tolerance.

**Validates: Requirements 14.6**

### Property 20: Excitation conserves energy between photon and level change

*For all* absorptions and spontaneous emissions, the atom's energy-level change equals the absorbed or emitted photon energy within 1e-6 relative.

**Validates: Requirements 14.7**

### Property 21: Characteristic Kα rises with Z and follows Moseley

*For all* covered elements, the characteristic Kα energy increases with Z and lies within the stated tolerance of the Moseley value 10.2 eV·(Z − 1)².

**Validates: Requirements 16.6**

### Checkpoint 2 revision

The prework for Requirements 26–35 and the amended criteria found that the table criteria (7.6, 26.1–26.4, 30.1–30.3, 31.3) are all "the generated table equals its source, is cited and flagged, and the tiers agree". Property 9 already states that for every Reference_Table, and the glossary now names the Full_Tier, the Ionization_Table and the Capture_Table as Reference_Tables, so they extend Property 9 rather than adding a property. Free-neutron decay (31.2) extends Property 10, the medium column (13.3) extends Property 14, the any-Z fallback (28.7) extends Property 5 to Z 118, and beam Commands (33.3) extend Property 6. The remaining universal criteria reduce to the eight properties below.

### Property 22: Composition operations follow the two-tier Nuclide_Table

*For all* atoms (Z, N, e) the kernel accepts and all nucleon operations, the operation is accepted exactly when the target (Z′, N′) has a Full_Tier ground state that is not a Particle_Unbound_Nuclide and Z′ ≤ 118. An accepted operation takes the target's mass and stability from the Detailed_Tier when it has a row there and from the Full_Tier otherwise. A refused operation returns `unbound` for a listed resonance, `noNuclide` for a (Z′, N′) outside the listed range, or `zAboveMax`, and leaves every atom column, the composition, External_Work, the event log, and the queue unchanged.

**Validates: Requirements 26.9, 26.10, 27.1, 27.2, 27.4**

### Property 23: The cloud draws the composition's electrons and a bare nucleus draws none

*For all* Z from 1 to 118 and e from 0 to Z plus the bound-anion limit, with the partial charge equal to Z − e, every occupied valence subshell of the drawn cloud has a mixture, the cloud's total electron weight equals the valence electron count of the e-electron configuration (zero exactly when e = 0), and for each fixed e ≤ 18 the electron-weighted mean cloud radius is non-increasing in Z. *For all* atoms of the 16 page elements with a partial charge between −2 and +3, the drawn mixture equals the mixture drawn before the revision.

**Validates: Requirements 29.1, 29.2, 29.3, 29.8, 29.10**

### Property 24: Electron operations book the Ionization_Table energies and round-trip to zero

*For all* atoms of net charge q and all electron operations: a remove-electron operation books dE = +IE(Z, q); an add-electron operation books dE = −IE(Z, q − 1) when q ≥ 1 and dE = −EA(Z) when q = 0 and the anion is bound; an add-electron operation that would make an Unbound_Anion is refused and changes nothing. Every accepted operation leaves the energy-ledger sum unchanged, and a remove-electron operation followed by an add-electron operation books dE values that sum to exactly zero.

**Validates: Requirements 30.4, 30.5, 30.6, 30.7, 30.9, 30.10**

### Property 25: Captures conserve baryon number, charge, momentum, and energy

*For all* neutron and proton captures on any target the Nuclide_Table holds, the nucleon count and the charge of the incoming nucleon plus the target equal those of the product atom plus the emitted photons exactly, the momentum agrees within 1e-9 relative, and the total energy (rest masses, kinetic energies, and photon energies) agrees within 1e-6 relative.

**Validates: Requirements 31.5, 31.8, 32.2**

### Property 26: Capture decisions follow the cross-section model and the Coulomb barrier

*For all* nucleon kinetic energies, targets, Cross_Section_Scales, and keyed draws, a neutron is captured exactly when the draw is below p = 1 − exp(−σ_th·√(0.0253 eV/E)·k/(π r²)), and a proton is captured exactly when its centre-of-mass energy exceeds the Coulomb_Barrier and the draw is below the probability from the stated proton cross section; in particular no proton below the barrier, and therefore no thermal proton, is ever captured.

**Validates: Requirements 31.4, 31.9, 32.2, 32.5**

### Property 27: Unbound nuclei fall apart at once and conserve nucleons and charge

*For all* compositions that reach a Particle_Unbound_Nuclide through an operation, a decay, or a capture while Unbound_Breakup is provided, after the same frame boundary the atom holds a bound Nuclide, every emitted nucleon is a Radiation_Particle, the nucleon count and the charge of the final atom plus the emitted nucleons equal those of the unbound composition, and each emission step balances momentum within 1e-9 relative.

**Validates: Requirements 27.5, 27.6, 27.7**

### Property 28: Track opacity decays monotonically and neutral particles leave no track

*For all* sequences of Snapshot track vertices and wall-clock times, the drawn opacity of every segment is non-increasing in its age and zero at and after the maximum age, the Track_Buffer never holds more than its capacity, no segment belongs to a photon, neutron, or neutrino, and the kinetic energy along the vertices of one charged particle never increases.

**Validates: Requirements 34.2, 34.3, 34.8, 34.10, 34.12**

### Property 29: Photon energy and wavelength round-trip and the palette is monotone in energy

*For all* photon energies from 10⁻³ eV to 10⁸ eV, converting the energy to a wavelength with λ = hc/E and back returns the energy within 1e-12 relative, the palette position is non-decreasing in energy, and every energy in the visible band maps to the spectral colour of its wavelength.

**Validates: Requirements 35.3, 35.7**

## Error Handling

- **Invalid composition operation.** `apply_op` validates before mutating; on `ZBelowOne`, `NNegative`, `NeNegative`, `NoNuclide`, or `BadSlot` it returns the error and leaves the atom unchanged (Property 4). `wasm_tickle` returns the code; the Inspector disables a button that would be invalid for the selected atom.
- **Unknown or unsupported element.** A Z without a force-field row uses the Unsupported_Fallback and sets the marker rather than failing (Property 5). The Inspector labels it.
- **Buffer capacity.** The Decay_Log, Composition_Events, and Radiation_Particle buffers are fixed-capacity; overflow drops the newest entry and increments an Observables overflow counter without allocation or stopping the run (Property 15). A pending-ops ring full at enqueue drops the op and counts it.
- **Non-finite guard.** After the interaction pass, a finiteness check scans active atoms and in-flight particles; a non-finite value sets an Observables fault code and stops the step, and the property test asserts it never fires on valid scenes (Property 14).
- **Scene rejection.** A scene whose Subatomic_Layer preset is incompatible with the box (for example a long-range electrostatics preset on a small box, inherited from realism) is rejected at load with a message naming the box, leaving the state empty, as `load_scene_checked` already does.
- **Reference-table failure.** `scripts/tables/subatomic/check.js` exits non-zero naming the entry when a generated include differs from its JSON source or an entry lacks a source or uncertainty (Property 9); it runs in the Check_Command `spec` stage.
- **Snapshot version mismatch.** `simProtocolDecode.js` reads the header version and decodes a version-1 Snapshot (no composition or particle blocks) without error, so an older worker build still renders.
- **Checkpoint 2 additions.**
  - *Unbound nuclides and anions.* `unbound` (11) and `unboundAnion` (12) join the `CompError` codes. Both validate before any write, so a refusal changes nothing (Properties 22, 24). The Inspector turns each code into a teaching reason (Components 14 and 17). From task 3.19 on, neither `unbound` nor `noNuclide` is returned, because Unbound_Breakup accepts the composition (As built (task 3.19), Component 14).
  - *Nuclide_Page_Data fetch failure.* `loadFullTier()` resolves to an empty map after a failed fetch, logs one warning, and never retries within the page load. The Inspector shows the Snapshot flags with "decay data unavailable" (Req 26.8).
  - *Missing table values.* An ionization stage with no NIST value uses the Slater estimate with its flag. An unlisted (Z, N) uses the liquid-drop mass with its flag. A nuclide with no Capture_Table row has no capture. None of these can produce a NaN or an error.
  - *Track and ray caps.* The Snapshot vertex and ray blocks drop new entries past `MAX_TRACK_VERTS` and `MAX_PHOTON_RAYS` and count them in the Observables. The Track_Buffer overwrites its oldest segment. Neither stops the run or allocates.
  - *Recoil kicks.* An MeV capture γ or an α decay can give an atom 10²–10⁵ eV of recoil. The kick is applied in full, so momentum closes; the finiteness guard stops the step with a fault code if the integrator ever produces a non-finite value (Property 14).
- **Size above a Size_Ceiling (post-checkpoint-12).** The checkpoint writes a size flag that names the item, its gzip size and the ceiling into the Size_Record and its report, and goes on. No test, task or checkpoint fails on size (Req 26.6, D21).

## Testing Strategy

### Libraries and placement

- **Rust kernel:** `proptest` for properties (256 cases for pure functions, 100 for kernel-state properties, 32 for binary-spawning parity), example/edge tests with `#[test]`, and an `alloc.rs`-style no-allocation test extended to the new engines. Files under `wasm-kernel/tests/` (for example `subatomic_inactive.rs`, `composition_ops.rs`, `decay_conservation.rs`, `particles_closure.rs`, `excitation_lines.rs`, `xray_moseley.rs`, `start_hashes.rs` extension).
- **JavaScript:** `node --test` with `fast-check` for snapshot round-trip and worker parity; web-test-runner for the Inspector, the Radiation toolbar, particle rendering, the Track_Renderer, and the Geiger channel. Every JS/CSS file added or changed passes `node scripts/spec.js imports` when its task completes (`#` aliases; worker-scope relative imports). The line limits (code 150, tests 300, docs 500) are the File_Size_Gate, applied at each checkpoint after the tests pass to the code, tests and docs in the codebase, not to `.check/` scratch (Component 20). Never run `node scripts/spec.js all`.
- **Checkpoint 2 property tests.** Property 22 in `wasm-kernel/tests/composition_tiers.rs` (proptest, 256 cases; the reference set is built from `reference/nuclides.full.v1.json`). Property 23 in `src/sim/splat/compositionCloud.test.js` (fast-check, 200 runs). Property 24 in `wasm-kernel/tests/electron_energy.rs` (256 cases). Properties 25 and 26 in `wasm-kernel/tests/capture_conservation.rs` and `capture_decisions.rs` (100 cases each, kernel state). Property 27 in `wasm-kernel/tests/unbound_breakup.rs` (100 cases). Properties 28 and 29 in `src/sim/trackBuffer.test.js` and `src/sim/particlePalette.test.js` (fast-check, 200 runs). The Property 9 extension for the Full_Tier, the Ionization_Table and the Capture_Table goes in `scripts/tables/subatomic/fullTier.test.js` and `wasm-kernel/tests/nuclide_full.rs`.
- **Validation and parity:** `scripts/validate/tests/subA.js`…`subD.js` register the Target_Tests; `scripts/diag/parity-presets.js` and `scripts/parity/experiments.js` extend to the new scenes and presets; `scripts/golden/capture-start.js --check --add-new` guards the manifest.

### Dual approach

- **Property tests** (the 29 properties) verify the universal guarantees: backward-compat regression, derived identity, round-trips, parity, determinism, conservation, closure, thresholds, the Rydberg/Moseley relations, and from checkpoint 2 the two-tier op acceptance, the composition clouds, electron energies, capture, unbound breakup, track fading, and the photon palette.
- **Not property-tested (checkpoint 2).** The Size_Record (Req 26.5, 26.6) is a measurement each checkpoint writes, not a test, and the fit `--check` runs are smoke checks. The Inspector texts, the 118 Element_Display_Records (exhaustive examples over all Z), the Neutron_Source, the Cloud_Chamber_View and the track styles are example or browser tests. The track draw budget is a perf harness Target_Test. The iodine-128 half-life is a Validation_Suite Target_Test.
- **Unit and example tests** cover the concrete mechanisms the properties do not: the flag plumbing, CLI print columns, each decay mode with a fixed key, each interaction path, the version-1 decode fallback, the Illustrative_Marker presence, and the toolbar/audio wiring.
- **Integration tests** (Validation_Suite Target_Tests) compare measured quantities with the sourced Reference_Tables: half-life fit, Moseley Kα trend, hydrogen Balmer lines, photoelectric threshold, Compton shift, and 511 keV annihilation.
- **Performance tests** (perf harness Target_Tests) measure the Reference_Device frame rate for `knallgas_3d` (≥57 fps) and `water_liquid` (≥28.5 fps) with the flag on, and the CLI mean frame time for `water_cluster` and `knallgas_3d` (≤1.05× start-of-feature). A single measurement each; running them 100× adds no value.

### Why some criteria have no property

UI wiring (Inspector fields, toolbar context, particle sprites, audio routing), CLI option plumbing, scene presence, documentation, and the honesty labels are example, integration, or smoke checks: their behaviour does not vary meaningfully with a random input, or they test an external surface (the DOM, the audio graph, a measured frame rate) rather than kernel logic. The performance and validation-target criteria are integration tests against fixed references, not property tests.

## Risks

- **R1. Snapshot-size growth.** The composition and particle blocks widen every Snapshot. Mitigation: the blocks are per-atom small (5 floats) and particle-count-bounded; the triple buffer already sizes per frame. Measured against the render budget (Req 21).
- **R2. Determinism of frame-boundary sampling.** Drawing per atom and per particle at the frame boundary must stay order-independent of thread count in the Matrix_Sweep. Mitigation: keyed Random_Streams with slot and draw-index in the key (no shared counter), the realism determinism-repeat test extended to the new streams.
- **R3. Energy closure with illustrative cross sections.** Illustrative magnitudes must still conserve energy and momentum per event. Mitigation: the ledger and the per-event momentum balance are enforced in code and checked by Property 14, independent of the cross-section magnitude.
- **R4. Scope creep from "as much as we can".** Mitigation: Phase E items are documentation only (Req 24); each phase has a checkpoint, and the open decisions below bound the first build.
- **R5. Coexistence with parked realism physics.** The composition type overlaps the realism Phase C sketch. Mitigation: this spec owns composition behind its flag, builds presets on the current `BASELINE` without editing it, and does not touch the parked gates; a later realism resume converges on the same type.
- **R6. Wasm and repository growth (checkpoint 2; revised after checkpoint 12).** The Full_Tier added 127,974 B to the Wasm_Build (+71,583 B gzip) and 667,258 B of committed JSON, and Phase B–D add more code and tables. The maintainer accepts the growth for an experimental feature (OD18). Mitigation: the Size_Record at each checkpoint shows every jump, and the 2 MiB gzip Size_Ceilings flag an accident (Req 26.5, 26.6; D21). Large page data stays lazily loaded, and the kernel reads its tables without a copy. A slow first load on a poor host is the remaining exposure, and compressed transfer and long caching are deferred to deployment (Future Work, "Deferred note: hosting"). The binary blob is opaque in diffs, but the JSON next to it is reviewable, and `check.js` proves that the two agree.
- **R7. Silent change of existing resolutions.** A Full_Tier lookup could re-resolve existing atoms (natural Br would become ⁸⁰Br). Mitigation: D13's Detailed-first rule, Property 1 (the start hashes) and `composition_model.rs`'s every-catalog-atom resolution test.
- **R8. Estimated data shown as fact.** 369 ground-state half-lives and 1008 masses are estimated from systematics. Mitigation: the `estimated` flags, the `ESTIMATED` Snapshot bit, and the Illustrative_Marker in the Inspector.
- **R9. Electron-affinity transcription.** Ning and Lu 2022 has no machine-readable form. Mitigation: a committed CSV with the paper's reference keys, read twice by separate passes, plus `check.js` sanity rules; OD10 lists the alternatives.
- **R10. Large recoils in the MD.** Capture γ recoils and α recoils are 10²–10⁵ eV, while the force field is tuned for eV-scale chemistry. Mitigation: they are physical (the Szilard–Chalmers effect) and kept in full for momentum closure. The finiteness guard and Property 14 watch the integrator, and the activation scene's Target_Test runs over many seeds.

## Open Decisions

Recorded with a recommended default and the alternatives, per the maintainer's standing approval to proceed. Each can be revised at a phase checkpoint without reworking earlier phases.

- **OD1. Atom_Capacity for the new buffers.** *Default:* size the composition, level, and particle buffers to the current `MAX_ATOMS = 512` like the existing buffers, and keep `MAX_PARTICLES = 512`, `MAX_DECAY_LOG = 256`. *Alternatives:* adopt the realism-expansion scene-load Atom_Capacity (up to 4096) now, which is more work and touches `types.rs` widely; or make the particle cap per-scene. *Reason for default:* smallest change that meets every requirement; capacity can grow later without changing behaviour (the hash is capacity-independent).
- **OD2. Charged-particle fields in v1.** *Default:* ballistic motion only (no field) for electrons, positrons, and alphas, as Req 11.5 allows, with a per-scene field flag reserved. *Alternatives:* a simple uniform or Coulomb field now. *Reason:* fields add cost and a parity surface for little teaching gain in v1; the flag keeps the door open.
- **OD3. Decay_Clock scope.** *Default:* a per-scene factor with a CLI/worker override, one global clock per run. *Alternatives:* per-nuclide clocks (lets a fast and a slow nuclide show together). *Reason:* one clock is simpler and matches the tritium and chain demos; per-nuclide is a later refinement.
- **OD4. Spectrum accumulation site.** *Default:* the kernel exposes emitted-photon wavelengths in the Snapshot and the UI accumulates the Spectrum_Readout histogram. *Alternatives:* the kernel keeps the histogram. *Reason:* keeping the histogram in the UI keeps the kernel lean and the parity surface small; the readout is a display, not a validated quantity, so it need not be in the hash.
- **OD5. Antineutrino display.** *Default:* record the antineutrino as escaped energy and do not render it. *Alternatives:* draw it as a faint non-interacting track. *Reason:* it never interacts; showing it adds particles for no interaction. A toggle can add it later.
- **OD6. Excitation level depth.** *Default:* hydrogen exact (Rydberg) plus a small committed set of strong lines per other element (enough for the sodium D line and flame colours). *Alternatives:* a fuller term diagram per element. *Reason:* strong lines give the visible teaching result at a small, sourced table; depth can grow per element on demand.
- **OD7. X-ray inner-shell model.** *Default:* a single K-shell vacancy per atom with Kα/Kβ fill, Moseley or tabulated energies. *Alternatives:* L-shell lines and multi-vacancy cascades. *Reason:* Kα/Kβ is the classic X-ray-tube result; higher shells are a later addition.
- **OD8. First build order of Phase B scenes.** *Default:* tritium decay first (simplest, one mode, clean β⁻ spectrum and the ³He product), then the decay chain. *Alternatives:* start with an α emitter for the visible recoil. *Reason:* tritium is the maintainer's named demo and the smallest conservation test.

Open decisions added at checkpoint 2:

- **OD9. Unmodelled decay modes.** *Default:* model α, β⁻, β⁺, EC, IT, direct n/2n/p/2p, and β-delayed n/p as two steps. Spontaneous fission, cluster emission and double β decay are listed in the Inspector, and the modelled branches are renormalised with an Illustrative_Marker. *Alternatives:* treat an unmodelled branch as "no decay" (the atom stays, which understates the rate); or add fission fragments now (that is Phase E item 3). *Reason:* it keeps the half-life honest and affects very few nuclides a sandbox reaches.
- **OD10. Electron-affinity source.** *Default:* Ning and Lu, J. Phys. Chem. Ref. Data 51, 021502 (2022), transcribed into a committed CSV. *Alternatives:* Andersen, Haugen and Hotop (1999), which is older and also needs transcription; Rienstra-Kiracofe et al. (2002), which is broader and includes molecules; or the PubChem periodic-table JSON, which is machine-readable but has weaker per-value provenance. *Reason:* the newest critical compilation, and it marks the unbound anions that Req 30.7 needs.
- **OD11. Capture cross-section source and channels.** *Default:* NIST NCNR (Sears 1992) thermal absorption, used as (n,γ) except for the four nuclides whose absorption is a charged-particle reaction (³He, ⁶Li, ¹⁰B, ¹⁴N), which are marked and not captured in v1. *Alternatives:* ENDF/B-VIII.0 MT102 at 0.0253 eV, which is exact (n,γ) for every nuclide but needs an ENDF-6 parser and about 557 files; or modelling ¹⁰B(n,α)⁷Li and ¹⁴N(n,p)¹⁴C now, which are good teaching reactions and are how ¹⁴C is made. *Reason:* one small, citable, fetchable table; the charged-particle channels can follow on the same machinery.
- **OD12. Mass of an unlisted (Z, N).** *Default:* the Bethe–Weizsäcker liquid-drop formula with one fixed textbook coefficient set, marked Illustrative, used only for Unbound_Breakup and the op dE. *Alternatives:* refuse such ops even in Phase B; or use a modern mass model (FRDM). *Reason:* it keeps every op finite and conserving, and these nuclei last less than a frame.
- **OD13. Cloud screening constants.** *Default:* keep Slater's rules (Component 16). *Alternatives:* Clementi–Raimondi exponents for neutral atoms up to Z 86, with Slater's rules for ions and heavier elements. *Reason:* Clementi–Raimondi would change every committed cloud and cover only neutral atoms; Slater's rules already size the committed fits.
- **OD14. Configuration rule for d- and f-block cations.** *Default:* the clouds keep the renderer's rule (lose the highest n first, so Fe²⁺ is [Ar] 3d⁶), and the Inspector keeps the kernel's isoelectronic Madelung occupancy with its Illustrative tag. *Alternatives:* make both use one rule; changing the kernel's `subshell_occupancy` would also change what the Excitation_Engine reads later. *Reason:* both are approximations for these ions, the two agree for every e ≤ 18, and neither change is needed for the feedback.
- **OD15. Capture γ cascade and the proton radiative share.** *Default:* 1–3 photons with randomly split energies, and f_γ = 10⁻² of the sharp-cutoff fusion cross section for (p,γ), both illustrative. *Alternatives:* the measured prompt-γ lines of the EGAF database for a few targets; a Gamow tunnelling factor below the barrier. *Reason:* the teaching points are the energy scale and the barrier, not the line list; tunnelling is roadmap item 5.
- **OD16. Track fade clock.** *Default:* wall-clock time with the clock held while the simulation is paused, τ = 0.5 s, t_max = 2 s, 16 384 segments. *Alternatives:* simulated time (tracks would fade within femtoseconds of simulated time and never be seen); a user-set persistence. *Reason:* a cloud-chamber trail is a visual memory, and holding it while paused lets a user inspect a frame.
- **OD17. `.check/` and the File_Size_Gate.** *Resolved by the maintainer after checkpoint 12:* "Definitely ignore scratch from spec checks, really only for code and tests and docs in the codebase and that's ignored".
  - *Decision.* The File_Size_Gate covers only code, tests and docs in the codebase. `.check/` (already in `.gitignore`) and any other git-ignored scratch are outside it (Req 25.6, 25.9; D20).
  - *Where it is built.* canvas-first-ui task 36.2 excludes `.check/` through clearstack's ignore settings. This spec still changes no project setting. The whole-tree baseline drops from 15 code, 1 test and 9 docs violations before 36.2 to an expected 12, 1 and 3 after it (Component 20).
  - *Former default.* The gate looked only at files the feature added or changed outside `.check/`, and `.env` was left as it was. The alternative was adding `.check` to `SPEC_IGNORE_DIRS` in `.env`, which is close to what the maintainer chose.

Decisions recorded after checkpoint 12:

- **OD18. Wasm and page-data size budgets.** *Resolved by the maintainer after checkpoint 12.* After task 11.4 the Wasm_Build's gzip growth was +71,583 B against the 72 KiB cap of Req 26.5, which left 2,145 B for the Phase B kernel and tables. The maintainer: "That's fine and I'm not worried about size too much here, that doesn't sound too bad anyways and this is an experimental concept that people should be willing to wait for assuming I can figure out how to host it properly".
  - *Decision.* The hard caps of Req 26.5 and 26.6 become a Size_Record at each checkpoint, with soft Size_Ceilings as a sanity bound that flag and never fail (D21; Component 14, "Size policy").
  - *Default ceilings, which the maintainer can change.* 2 MiB (2,097,152 B) gzip for the Wasm_Build and 2 MiB gzip for the Lazy_Page_Data total. At checkpoint 12 they stand at 236,478 B and 36,759 B gzip.
  - *Kept.* Lazy loading of large page data, for the first paint, and the zero-copy kernel table reads.
  - *Alternatives.* A higher hard cap, which would fail a checkpoint at the next unplanned jump. Fetching the larger tables at run time instead of compiling them in, which gives up the in-place `include_bytes!` reads that keep the CLI and the Wasm reading the same bytes. No ceiling at all, which would let an accident such as a debug build go unflagged.
  - *Deferred.* Compressed transfer and long-cache headers belong to hosting (Future Work, "Deferred note: hosting").

## Future Work (deferred roadmap, out of scope for this spec — Req 24)

Recorded, not built. No task in this spec implements any of these.

1. **Nucleon and quark structure inside the nucleus.** Give the nucleus explicit protons and neutrons (and illustrative quark triplets, as the Inspector already draws) with a binding model, so the mass defect and the exploding erase have a physical basis. First, because the exploding erase and fission/fusion depend on a binding-energy model.
2. **The exploding erase.** The canvas-first-ui spec deferred an erase that, once nuclei are modelled, releases the nuclear Binding_Energy_Release (the mass defect from the Nuclide_Table) as particles that affect neighbours. Built on item 1; it is the maintainer's named "sounds like fun" feature. It reuses the Particle_System and the Impulse_Channel; the energy is the mass defect, so it needs the binding model to be honest rather than a fixed number.
3. **Fission and fusion.** Neutron-induced fission and light-nucleus fusion, with the Q-values from the Nuclide_Table. After item 1; shares the decay and particle machinery. The checkpoint 2 capture machinery (Component 18) is its foundation (Req 24.5).
   - *What exists after Phase B.* Nucleon particles, the Coulomb_Barrier gate, Compound_Nucleus formation with exact momentum merge, γ de-excitation with exact two-body recoil, the Cross_Section_Scale, and per-capture conservation checks (Property 25).
   - *D + T needs three additions.* Deuteron and triton particles (the proton kind with A = 2 or 3), a two-body breakup channel in place of `gamma_cascade` (⁵He* → α + n, Q = 17.6 MeV), and a Gamow tunnelling factor in place of the sharp 0.44 MeV barrier.
   - *Fission needs more.* A fragment-yield table and a multi-body breakup.
4. **Pair production.** A high-energy photon near a nucleus producing an electron-positron pair — the inverse of the annihilation this spec builds. After the X-ray/γ work of Phase D, since it needs γ photons above 1.022 MeV.
5. **Tunnelling.** The realism-expansion spec already designs and plans hydrogen tunnelling (its Requirement 36, the Feynman–Hibbs `fh-tunnel` preset, parked before its Phase D). This roadmap does not duplicate it; if a subatomic tunnelling demo is wanted (for example α-decay tunnelling through the Coulomb barrier), it builds on item 1 and cites the realism tunnelling model. Noted per Req 24.2.
6. **Spin and Stern–Gerlach.** Give particles a spin label and a Stern–Gerlach scene that splits a beam in an inhomogeneous field. After the charged-particle field option (OD2); mostly a rendering and a field addition.
7. **Pauli shell-filling visualisation.** Show the electron configuration filling shells by the Pauli principle, tied to the existing orbital-cloud renderer. A UI addition on the composition model; low physics risk. The checkpoint 2 Composition_Clouds (Component 16) already draw the e-electron configuration for any Z; this item adds the step-by-step filling view on top.
8. **The double slit.** An interference demo for photons or electrons. Last, because it needs a wave treatment the classical kernel does not have and is the furthest from the current model.

**Ordering reason:** items 1–4 form a dependency chain rooted in a nuclear binding model (nucleons → erase/fission/fusion → pair production), which is the maintainer's main excitement and unlocks the most confirmed behaviours; items 5–7 are smaller additions on the models this spec and realism build; the double slit (8) is last because it needs physics outside the classical kernel.

**Deferred note: hosting (OD18; not a Req 24 roadmap item).** Serving QAS publicly is a deployment matter and out of scope for this spec. The note records what a host needs, so the size decision stays sound:

- *Compressed transfer.* The dev server (`src/server.js`) sends files uncompressed. A host should serve the Wasm_Build, its glue and the Lazy_Page_Data with gzip, or brotli where the client accepts it (`Content-Encoding`). The gzip column of the Size_Record is the transfer size to expect.
- *Long caching.* Long-lived cache headers (for example `Cache-Control: public, max-age=31536000, immutable`) need a versioned or content-hashed URL, because the vendored file names are fixed (`wasm_kernel_bg.wasm`). Without one, the host should revalidate (`ETag`) instead.
- *No task.* No task in this spec builds either. The maintainer accepts a longer first load for this experimental feature until hosting is set up.
