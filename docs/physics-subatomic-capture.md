# Nucleon Capture, the Coulomb Barrier and Particle Tracks

In Phase B of the subatomic-expansion spec, neutrons and protons became particles that fly through the box, and atoms can capture them. This page describes that model as built (tasks 3.21–3.24 and 3.27–3.33). The first half covers capture: the Capture_Table, the 1/v cross section, the Cross_Section_Scale, the Compound_Nucleus and its γ cascade, the Coulomb barrier that keeps thermal protons out, and the Szilard–Chalmers recoil that knocks a capturing atom out of its molecule. The second half covers how charged particles slow down and scatter, how the Track_Renderer draws their fading tracks, and how photons are drawn and coloured. The last sections collect what is exact and what is illustrative, show how to try it, and describe how capture leads to the deferred D + T fusion item.

Related pages: [physics-subatomic-composition.md](physics-subatomic-composition.md) covers Z, N and e, the Nuclide_Table and the +n and +p buttons. [physics-subatomic-decay.md](physics-subatomic-decay.md) covers the Decay_Engine, the Decay_Clock, the particle transport and the energy ledger. [physics-subatomic-views.md](physics-subatomic-views.md) covers the Emitter_Markers, visible neutrons, light-source rays, Scene_Beam_Switch, Beam_Target scene and Nucleus_View. The design and the full as-built record are in `.kiro/specs/subatomic-expansion/design.md`, Components 5, 18 and 19.

Everything here runs only while the Subatomic_Layer is on. "Exact" means the number is taken from a cited evaluation or follows from a stated rule without approximation. "Illustrative" means it is a simplification, which the UI marks with an Illustrative_Marker.

---

## Neutron Capture

### The Capture_Table

`reference/capture.subatomic.v1.json` and its kernel copy `wasm-kernel/src/tables/capture.inc` hold the thermal (2200 m/s) neutron absorption cross section σ_th of every nuclide in the NIST NCNR table of Sears (1992). `scripts/tables/subatomic/capture.js` builds them from the cached page, and `check.js` regenerates and compares them.

- **Rows.** 302 nuclides from ¹H to ²⁴⁸Cm: 275 isotope rows and 27 rows of a mono-isotopic element, of which ¹²⁷I is one.
- **Natural elements.** The 69 natural-element rows stay in the JSON for reference (natural B 767 ± 8 b, Cd 2520 ± 50 b, Gd 49 700 ± 125 b) but not in the kernel, because every atom names a nuclide. A Natural_Mode boron atom is ¹¹B and captures at ¹¹B's 0.0055 b, not at the 767 b average that ¹⁰B dominates.
- **Uncertainties.** 97 nuclides have one, 4 are upper limits (⁹⁸Ru, ¹²⁸Xe, ¹³⁰Xe, ²⁰⁰Hg) and 201 have none. The NCNR page was typed in by hand and kept only the uncertainties that Sears printed with a decimal point. Sears gives ¹²⁷I as 6.15(6) b; the page gives 6.15. No kernel or page code reads the uncertainty.
- **Zero and missing.** ³H and ⁴He are listed as 0 and never capture. A nuclide with no row, such as ¹²⁸I, never captures either.

| Nuclide | σ_abs (b) | Channel |
| --- | --- | --- |
| ¹H | 0.3326 | ng |
| ³He | 5333 ± 7 | np |
| ⁶Li | 940 ± 4 | na |
| ¹⁰B | 3835 ± 9 | na |
| ¹⁴N | 1.91 | np |
| ¹⁷O | 0.236 | na |
| ¹¹³Cd | 20 600 ± 400 | ng |
| ¹²⁷I | 6.15 | ng |
| ¹²⁸Xe | < 8 (limit) | ng |
| ¹⁵⁷Gd | 259 000 ± 700, the largest | ng |
| ²³⁵U | 680.9 ± 1.1 | nf |

### The channel caveat

The table gives absorption: how often a nucleus swallows a thermal neutron, by any reaction. For most nuclei that reaction is radiative capture, (n,γ): the neutron stays and γ rays leave. For a few it is something else, and the `channel` column marks them.

| Channel | Nuclides | What really happens |
| --- | --- | --- |
| `ng` | 294 rows | radiative capture, which the sandbox simulates |
| `np` | ³He, ¹⁴N | ³He(n,p)³H and ¹⁴N(n,p)¹⁴C |
| `na` | ⁶Li, ¹⁰B, ¹⁷O | ⁶Li(n,t)⁴He, ¹⁰B(n,α)⁷Li and ¹⁷O(n,α)¹⁴C |
| `nf` | ²³³U, ²³⁵U, ²³⁹Pu | mostly fission: about 92 %, 86 % and 74 % of absorptions |

- **What v1 does.** It simulates only `ng`. A neutron that meets an `np`, `na` or `nf` nucleus flies on and is counted as `other_channel`. The Inspector says, for example, "absorbs neutrons by (n,α), not simulated yet".
- **Why fission is marked.** Fission is not a charged-particle reaction, but read as (n,γ) the table would turn ²³⁵U into ²³⁶U at 680.9 b, about seven times the real (n,γ) rate.
- **The shares.** They are rounded ENDF/B-VIII.0 thermal values, kept as text in the JSON's `marked` list. The build reads no number from them.
- **Limits.** A limit row does not capture either; it is counted as `limit`. Capturing at the bound would overstate the rate, and in the activation scene ¹²⁸Xe (< 8 b), the decay product of ¹²⁸I, would take neutrons faster than ¹²⁷I (6.15 b).

### When a neutron is captured

The transport walks each neutron in 25 pm segments. For each segment, `capture.rs` takes the atoms whose closest approach to the segment is within r_int = 100 pm, from the cell list, and tests each candidate in order with

p = 1 − exp(−σ(E)·k / (π·r_int²))

- **Terms.** σ(E) is the cross section at the relative energy (next section), and k is the Cross_Section_Scale. π·r_int² is 3.14×10⁴ pm², and 1 b = 10⁻⁴ pm².
- **How rare.** At k = 1, one pass of a thermal neutron within 100 pm of an ¹²⁷I captures with p = 2.0×10⁻⁸, and one near ¹H with p = 1.1×10⁻⁹. Nuclei are tiny targets.
- **The draw.** Each candidate's test is one keyed draw, uniform(seed, `Capture` = 8, frame, 0, neutron id, 4 + c), where c counts every atom met in the frame's walk. The first draw below p captures and ends the walk. Only a nucleus that can capture draws, so no key depends on another draw's outcome, and the CLI, the Wasm build and the Sim_Worker agree bit for bit.
- **Birth atom.** On its first walk a neutron skips the atom it was born at.

### Why σ falls as 1/v

σ(E) = σ_th·√(E_th/E), with E_th = 0.0253 eV, the energy of a 2200 m/s neutron. Since E grows as v², this is σ ∝ 1/v: a slow neutron spends longer near the nucleus. A neutron with 100 times the energy is captured a tenth as often, and a 4 MeV neutron from an Am-Be source sees a cross section about 12 600 times smaller than a thermal one. This is why the Neutron_Source's default is the moderated, thermal spectrum.

- **Relative energy (decision).** E is the neutron's kinetic energy in the atom's rest frame, ½·m_n·|v_n − v_atom|², so a thermal hydrogen atom's own motion counts. It matters less for heavy atoms, which move more slowly.
- **Checked.** With k set so that p = ½ at 25.3 meV on an ¹H at rest, 2000 neutrons at 25.3 meV gave 1002 captures (1000 ± 22 expected) and 2000 at 2.53 eV gave 141 (134 ± 11 expected at p = 0.0670, a tenth of the cross section).
- **Limit.** The 1/v law holds below a nucleus's first resonance. Above it, real cross sections have sharp resonance peaks, which the sandbox leaves out, so captures of fast neutrons are illustrative.

### The Cross_Section_Scale

Real captures are too rare to watch in a box a few nanometres wide, so the Cross_Section_Scale k multiplies every capture cross section, for neutrons and protons alike.

- **Default.** k = 1 after every scene load, so the tabulated values apply. `neutron_activation` sets k = 10⁸: a thermal neutron passing within 100 pm of an ¹²⁷I is then captured with p = 0.86 at 25.3 meV, and 0.75 at the beam's mean energy of 2kT.
- **Range (decision).** Any finite k ≥ 0. k = 0 turns capture off without a draw; the glossary's k ≥ 1 was relaxed for that.
- **Setting it.** The CLI's `--cross-section-scale <k>` (applied after the load), the Commands_File entry `{"atFrame": f, "type": "crossSectionScale", "scale": k}`, the worker command `crossSectionScale`, or `wasm_set_cross_section_scale`. The page has no control for it yet.
- **Shown.** Whenever k ≠ 1 the Inspector's capture line shows the scale with an Illustrative_Marker, for example "n capture: σ 6.15 b × 10⁸ · 3 captures; last ¹²⁷I + n → ¹²⁸I, 6.83 MeV in 2 γ". The activation scene's card shows "cross sections ×10⁸", and its tag's title gives the measured 6.15 b. A limit row reads "σ < 8 b (upper limit), not captured", and a nuclide with no row "no thermal data, not captured".

### The Compound_Nucleus and the γ cascade

When ¹²⁷I captures a neutron it becomes ¹²⁸I in a highly excited state, the Compound_Nucleus. In nature it sheds that energy as γ rays within about 10⁻¹⁴ s; the sandbox sheds it at the same frame boundary.

- **Composition.** `apply_op(.., AddN, Cause::NucleonCapture)` turns the atom into (Z, N + 1) with its electrons unchanged. The `CE` line shows cause `nucleonCapture` and dE = −S_n.
- **Momentum.** The atom takes the merged momentum P = M·v + p_n, so its new velocity is P/M′.
- **Excitation.** E\* = S_n plus the kinetic energy that the inelastic merge loses, which is the centre-of-mass energy. S_n = [M(Z, N) + m_n − M(Z, N + 1)]·c² from the AME2020 masses: 6826.13 keV for ¹²⁷I + n and 2224.57 keV for ¹H + n.
- **Cascade.** `decay::gamma_cascade`, the routine the γ decay uses, sheds E\* as 1–3 photons. Each photon is a two-body emission from the recoiling nucleus with exact energy and momentum. The count comes from draw k = 1. Two photons split E\* at one uniform fraction, and three at two sorted uniforms (k = 2 and 3), so every split is equally likely. A product with A ≤ 4 (²H, ³H, ³He, ⁴He) has no bound excited state and emits one photon.
- **¹H(n,γ)²H.** One photon of 2223.25 keV. The other 1.31 keV of S_n is the deuteron's recoil, E²/(2Mc²).
- **¹²⁷I(n,γ)¹²⁸I.** Over 24 test captures, 1, 2 and 3 photons came 7, 7 and 10 times, for example 2874.95 + 3951.01 keV. The activation scene's first capture (frame 211) gave 1248.76, 630.26 and 4946.99 keV.
- **Real cascades.** A real ¹²⁸I de-excitation has many lines, which the EGAF prompt-γ database lists. The split here is illustrative; the total is exact.
- **What follows.** A radioactive product decays through the Decay_Engine from the next frame boundary: ¹²⁸I (t½ 24.99 min) becomes ¹²⁸Xe by β⁻ (93.1 %) or ¹²⁸Te by β⁺ and EC (6.9 %). In a test, 24 captures at a Decay_Clock of 10³⁰ gave 23 ¹²⁸Xe and 1 ¹²⁸Te. An unbound product breaks up at once (Unbound_Breakup, in the composition page): ⁴He + n → ⁵He → ⁴He + n.
- **Ledger.** `particle_ke` loses the neutron's energy and gains the photons', `rest_mass` books −S_n, the recoil cap's excess goes to `medium`, and a photon the full buffer drops goes to `escaped`. Per capture, baryon number and charge are exact, momentum closes to 10⁻⁹, energy to 10⁻⁹ of E\*, and the ledger sum moves less than 10⁻⁶ kJ/mol.
- **Keys.** (seed, `Capture`, frame, sub, neutron id, k): sub 0 has k 1 for the count, k 2–3 for the split and k 4 + c for the decisions; sub 1 has k 2j and 2j + 1 for the direction of photon j.

---

## Proton Capture and the Coulomb Barrier

### The barrier

A proton and a nucleus are both positive. Before the strong force can hold the proton, it has to climb the Coulomb barrier, the electrostatic energy of the two when their surfaces touch:

V_C = 1.44 MeV·fm · Z₁Z₂ / R, with R = 1.2·(A₁^⅓ + A₂^⅓) fm

`capture::barrier_kev` computes it with the target's A = Z + N. The constant is 1.44 MeV·fm, as in the design and the Inspector; the kernel's more precise 1.439964 would move ¹²⁷I by 0.2 keV.

| Pair | V_C |
| --- | --- |
| d + t | 444.09 keV |
| p + ³H | 491.35 keV |
| p + ²H | 530.99 keV |
| p + ¹H | 600.00 keV |
| p + ¹²C | 2.19 MeV |
| p + ²³Na | 3434.04 keV |
| p + ³⁵Cl | 4776.32 keV |
| p + ¹²⁷I | 10 553.34 keV |

### Why thermal protons never fuse

At 298 K, kT = 0.02568 eV, and a bath atom's mean kinetic energy is 3/2·kT = 0.0385 eV. The ¹²⁷I barrier is 4.1×10⁸ kT. Real nuclei can tunnel through a barrier they cannot climb, but at thermal energies the chance is effectively zero, and the sandbox models no tunnelling.

- **The rule.** A proton is captured only when its centre-of-mass energy E_cm is above V_C. At or below it no draw is made, and the encounter is counted as `below_barrier`.
- **No scale gets around it.** Protons of 1 eV, 1 keV and 100 keV aimed past every atom of atom_builder, with an ¹²⁷I in place of the Cl, made no capture at k = 1, 10¹², 10³⁰ or 10³⁰⁰. At k = 10³⁰⁰, where any σ > 0 gives p = 1, E_cm = V_C·(1 − 10⁻⁹) is not captured on ¹H, ³⁵Cl or ¹²⁷I, and V_C·(1 + 10⁻⁹) is.
- **In the activation scene.** The protons from free-neutron decay carry at most 0.75 keV. In a 900-frame CLI run of `neutron_activation` they met atoms 13 times, all below the barrier, and none was captured.

### Above the barrier

σ_pγ(E_cm) = f_γ·πR²·(1 − V_C/E_cm) for E_cm > V_C, and 0 otherwise.

- **Where it comes from.** It is the sharp-cutoff classical fusion cross section. A classical proton aimed at impact parameter b reaches the distance R only if b² < R²·(1 − V_C/E_cm), so πR² is the geometric target and the bracket is the share the barrier lets in.
- **The radiative share.** f_γ = 10⁻² is illustrative. At these energies a proton that gets in more often knocks a neutron out, (p,n) to ¹²⁷Xe for iodine, than stays in as (p,γ). v1 models only (p,γ).
- **Numbers.** For ¹²⁷I, f_γ·πR² = 16.43 mb. A 20 MeV proton has E_cm = 19 840.73 keV, so σ_pγ = 7.69 mb and p = 2.4×10⁻¹¹ per pass at k = 1. The probability is the neutron's formula with σ_pγ in place of σ(E), and k enters it once.
- **Checked.** 2000 protons each at 20 and 10 MeV on a ³⁵Cl⁻ at rest, with k set so that p = ½ at 20 MeV, gave 1024 and 733 captures against 1000 ± 22 and 747 ± 22 expected.
- **E_cm (decision).** The invariant centre-of-mass kinetic energy of the proton (relativistic) and the atom (its MD mass and velocity). On an atom at rest it is about T·M/(M + m): 13.30 MeV for a 20 MeV proton on ²H, 19.84 MeV on ¹²⁷I.
- **Order in a segment (decision).** Each 25 pm segment runs the capture test first, on the energy the proton brings into the segment, and then the segment's ionisation encounters if the proton was not captured. The slowing-down below feeds the next segment's test.
- **Keys.** As for a neutron, on subs 2 (count, split, decisions) and 3 (photon directions).

### The product

The Compound_Nucleus is (Z + 1, N) with the electrons unchanged, so the atom's net charge rises by one and charge is conserved. E\* = S_p plus the kinetic energy lost in the merge, shed through the same cascade.

- **¹²⁷I + p → ¹²⁸Xe.** S_p = 8166.29 keV. At 20 MeV, E\* = 28 006.98 keV, for example as three photons of 7229.68, 16 521.00 and 4227.72 keV. ¹²⁸Xe is stable and has no force-field row, so it is inert (Unsupported_Fallback).
- **Light targets at 20 MeV.** ²H + p → ³He⁺ emits one 17 478.91 keV photon, and ³H + p → ⁴He one of 32 869.51 keV.
- **Other outcomes.** ¹²C + p → ¹³N is radioactive and decays to ¹³C. ¹H + p → ²He is unbound and breaks back into ¹H + p.

### In the Inspector

Under the neutron-capture line the Inspector shows, while the layer is on, "Coulomb barrier for a proton: 10.55 MeV ≈ 4.1×10⁸ kT" for ¹²⁷I at 298 K. When a proton capture changed the selected atom it adds, for example, " · 2 captures; last ¹²⁷I + p → ¹²⁸Xe, 28.01 MeV in 3 γ".

- **Sources.** The barrier is the kernel's (`wasm_coulomb_barrier_kev`). kT is the bath's, because the Snapshot carries no per-atom temperature. At 0 K the ratio reads "(the bath is at 0 K)".
- **Marker.** The Illustrative_Marker is always on. Its reason names the touching-spheres barrier, the missing tunnelling, the 1 % radiative share and the missing (p,n).
- **Buttons.** The tooltip of the +p and +n buttons is described in the composition page.

---

## The Szilard–Chalmers Recoil

A nucleus that emits a photon of energy E recoils with momentum E/c and kinetic energy E²/(2Mc²). One 6.83 MeV photon would give ¹²⁸I 195 eV; a cascade of several gives less, of order 10² eV. The I–I bond of I₂ holds 151 kJ/mol, about 1.6 eV, so the capturing atom is knocked out of its molecule. Szilard and Chalmers used this in 1934 to separate radioactive iodine chemically from the irradiated compound.

### The recoil cap

The force field is tuned for eV-scale chemistry, and a 195 eV atom would push the integrator past its limits. So the capture sets the atom's velocity through the Impulse_Channel cap: over a frame's interactions its velocity may change by at most min(15 pm/fs, √(2·2000 kJ/mol / M′)).

- **¹²⁸I.** It keeps 2000 kJ/mol, 20.73 eV, still 13 times the I–I bond energy.
- **²H.** The 15 pm/fs speed cap leaves it 2.35 eV of the 1.31 keV recoil.
- **The excess.** The rest of the energy, with its momentum, goes to the ledger's `medium` column, and the Capture_Event is flagged as capped.

### The thermostat finding

The scenes' Langevin thermostat damps fast atoms. At the usual friction γ = 0.05 fs⁻¹ (τ = 20 fs) the ¹²⁸I loses its 20.7 eV before it gets away, and the I₂ stays bonded. A sweep over 4 seeds × 3600 frames with 8 I₂ counted the bonds the recoil broke against the captures on a bonded iodine:

| γ (fs⁻¹) | Bonds broken / captures on a bonded I |
| --- | --- |
| 0.005 | 20/38 |
| 0.01 | 6/32 |
| 0.02 | 2/32 |
| 0.05 | 0/27 |

So `neutron_activation` runs at γ = 0.005 fs⁻¹. Over seeds 313–333 at the scene's settings, 98 of 177 captures on a bonded iodine broke the bond. The cost is a warm gas, about 3 times the bath's kinetic energy (2.97 times over 4 seeds). Every run stayed finite.

### Limitations

- **Lost recoil energy.** The cap sends most of a fast recoil's energy to `medium`: 188 keV of the ¹²⁸Xe's after a 20 MeV proton, and 7.84 MeV of a ³He's. A real recoil ion that fast would ionise along its own short track.
- **Missed encounters.** Atoms are met at their positions at the frame boundary. A target that moves toward the neutron faster than the neutron closes on it can be missed, which undercounts thermal neutrons on light atoms by about v_atom/v_n.
- **Periodic images.** The first-walk skip covers only the birth point, so after a wrap a particle can meet the image of the atom it came from.

---

## The Neutron_Source and the Activation Scene

### The Neutron_Source

The Neutron_Source is seven kinds in the Source Tool's palette (Radiation context), in a row captioned "Neutrons and protons". It is placed and aimed like the Radioactive_Source: a tap sets the point, a drag past 8 px sets the beam direction, and no drag means isotropic.

| Kind | Spectrum | Energies | Rate per second at 1× |
| --- | --- | --- | --- |
| n kT (the default) | moderated: the Maxwellian flux f(E) ∝ E·e^(−E/kT) at the bath temperature | most probable kT (25.68 meV at 298 K), mean 2kT | 4 |
| n ≈4M | Am-Be, a coarse histogram after ISO 8529-1 | eleven 1 MeV bins from 0 to 11 MeV, mean 4.16 MeV | 4 |
| p 0.1M to 20M | a mono-energetic proton beam | 0.1, 1, 5, 10 or 20 MeV | 2 |

- **Thermal.** The flux spectrum, not the density √E·e^(−E/kT), because a source port emits a current. E = −kT·ln(u₁u₂) samples it exactly. At a 0 K bath the kernel uses 293.6 K, the 2200 m/s point.
- **Am-Be (decision).** The standard's tables are not public. The histogram keeps its fluence-average energy (4.16 MeV) and end point (11 MeV); the shape between is not the standard's, and the palette's Illustrative note says so, along with the rates.
- **The proton presets.** 1 and 5 MeV bracket the ³⁵Cl barrier (4.78 MeV), and 10 and 20 MeV the ¹²⁷I barrier (10.55 MeV). The palette's hint reads "Protons fuse only above the Coulomb barrier (¹²⁷I: 10.55 MeV, ³⁵Cl: 4.78 MeV); select an atom to see its barrier in the Inspector".
- **Command.** A placed source sends `emitNucleon { kind, x, y, z, dx, dy, dz, spectrum, ke, count }` (`wasm_emit_nucleon`) once per Snapshot, at most 4 nucleons a burst. The kernel draws each energy and each isotropic direction on the `Particle` stream at (seed, `Particle`, frame, 0, id, k), with k 4–5 for the energy and 6–7 for the direction. The reply is the number spawned or a reason: `badKind`, `badPosition`, `badDirection`, `badEnergy`, `layerOff` or `badCount`.
- **CLI and scenes.** `--beam <frame>:<n|p>:<thermal|ambe|keV>:<x,y,z>:<dx,dy,dz>:<count>` emits a burst from the CLI. A scene's `Ignition::Beam(SceneBeam { beam, every })` emits one every `every` frames from frame 0, and the Spark button fires one more.
- **Stopping the scene beam (subatomic-expansion task 15.5).** The source palette's "Scene beam" toggle, shown only for a scene with a beam, sends the Scene_Beam_Switch `sceneBeam { on }` (`wasm_scene_beam`). While it is off the kernel emits no scene burst and changes nothing else; the Spark still fires its one burst, and every load turns the beam on again. The worker logs the switch frame-stamped, the Commands_File takes `{"atFrame": f, "type": "sceneBeam", "on": false}` and the CLI `--scene-beam <frame>:<on|off>`, and each switch prints `[beam] frame=<f> on=<true|false>`. The Detector_Plot re-anchors on a stop, as it does when the last source stops.

### The activation scene

`neutron_activation` is the Lab_Gallery card "Make iodine radioactive with neutrons" under "Atoms & nuclei".

- **Contents.** 8 I₂ molecules as a gas in the nacl_water box (2000 × 1200 × 400 pm) at 298 K, catalog seed 325. The design planned about 24, but in a dense box the recoiling ¹²⁸I hits a neighbour instead of leaving its molecule.
- **Source.** One thermal neutron every 45 frames (about 1.3 a second at 1×) from (60, 600, 0) pm, isotropic, drawn as an "n" disc with a ring at each burst.
- **Layer values.** Decay_Clock 3.33×10¹⁵, which shows ¹²⁸I's 24.99 min half-life as 300 frames (5.0 s at 1×) and the free neutron's as 122 frames (2.0 s). Cross_Section_Scale 10⁸. Range_Scale 0. Thermostat γ = 0.005 fs⁻¹.
- **Why the medium is off.** At this clock most neutrons decay in flight, and with the default medium each decay's proton stops in the box as an H⁺ ion: 259 of them in 4 seeds × 3600 frames, heating the gas to 141 times the bath. With the medium off, those protons and the β electrons leave the box. The cost is straight β tracks.
- **What happens.** Over 60 s with the catalog seed: the first capture at 3.5 s (frame 211); 11 captures, 10 of them on a bonded iodine, 8 of which broke the bond; the first ¹²⁸Xe at 8.5 s; 10 β⁻ decays and 1 EC. At 60 s the box holds 10 ¹²⁸Xe, 1 ¹²⁸Te, 5 ¹²⁷I and no ¹²⁸I.
- **The card.** Its description quotes the clock, "3.3×10¹⁵ times faster, so half of it is gone in about 5 s at 1× speed", and its Illustrative_Marker line reads "cross sections ×10⁸".

---

## Slowing Down and Scattering

Charged particles (e⁻, e⁺, p, α) move through an implicit chamber gas that fills the box between the atoms. Neutrons and photons do not interact with it. The code is in `wasm-kernel/src/physics/stopping.rs`, `tracks.rs` and `particles.rs`.

### The chamber gas and the Range_Scale

The gas is dry air of density ρ = 1.2048×10⁻³ g/cm³, scaled by the Range_Scale R_s. Real ranges are centimetres and the box is nanometres, so R_s = 7.25×10⁷ by default. That value makes a 5 MeV α stop within a quarter of a 2000 pm box (its ASTAR range of about 3.63 cm over 500 pm). Every kind uses the same R_s, so the ratios of ranges stay physical.

- **Off.** R_s = 0 turns the medium off: no slowing, no scattering, and e⁻ and e⁺ never stop.
- **Scenes.** `decay_chain` sets 10⁷ and `neutron_activation` 0.
- **Setting it.** `--range-scale <r>`, the worker command `rangeScale`, or `wasm_set_range_scale`. The Cloud_Chamber_View's legend shows "ranges ÷ 7.25×10⁷ · illustrative".

### Continuous slowing-down

The stopping table is the NIST ESTAR, PSTAR and ASTAR output for "Air, Dry (near sea level)": 81 electron, 132 proton and 121 α rows in `reference/stopping.subatomic.v1.json`, with the kernel copy `stopping.inc` and the page copy `src/data/stopping.js`.

- **Each segment.** A 25 pm segment takes the particle from T to T′ = R⁻¹(R(T) − Δx·ρ·R_s), where R is the CSDA range, interpolated in (ln T, ln R).
- **Why the range table (deviation).** The design had one step ΔE = S(E)·Δx·R_s per segment. Walking the range table integrates the same table's 1/S exactly, so a particle in the gas alone travels its CSDA range over R_s for any segment length, and its energy falls fastest near the end, where S peaks: the Bragg peak.
- **Ledger.** Every segment's loss moves from `particle_ke` to `medium`.

| Particle and energy | Range in the box | Range in air |
| --- | --- | --- |
| α, 1 MeV | 76.7 pm | 0.556 cm |
| α, 5 MeV | 500.1 pm | 3.625 cm |
| p, 1 MeV | 328.2 pm | 2.380 cm |
| p, 5 MeV | 4777 pm | |
| e⁻, 18.6 keV (the ³H endpoint) | 98.5 pm | |
| e⁻, 100 keV | 1858 pm | 13.5 cm |
| e⁻, 1 MeV | 56.2 nm | |

So an α stops inside the box with its Bragg region in the last 15 % of its path. Protons of a few MeV and β electrons above about 170 keV reach the path cap of one box diagonal (2366 pm on atom_builder) and escape there with long tracks, and a tritium β stops within 100 pm.

### Multiple scattering

At each segment end but the walk's last, the direction turns by θ = θ₀·√(−2·ln(1 − u₁)) about the azimuth φ = 2π·u₂, drawn at (seed, `Particle`, frame, 1 + segment index, id, k 8 and 9). θ₀ is Highland's formula (PDG 2024 eq. 34.15):

θ₀ = 13.6 MeV / (βcp) · z · √(x/X₀) · [1 + 0.038·ln(x·z² / (X₀·β²))]

Here x is the segment's air in g/cm² including R_s, X₀ = 36.62 g/cm² is the radiation length of air (PDG 2024), the bracket is floored at 0, and θ₀ is evaluated at the segment's mean energy.

- **Numbers.** θ₀ is 13.59 mrad per segment for a 1 MeV electron, about 8 times that at 100 keV, and 5.45 mrad for a 5 MeV α. The α ends 499.94 pm from its start after a 500.07 pm path. A 100 keV electron ends 1554 pm from its start after an 1858 pm path, 0.84 of it. That is the straight α track and the wiggly β track.
- **Limitation.** The log term takes each segment's thickness (x/X₀ ≈ 6×10⁻⁶, outside Highland's validated range of 10⁻³ to 100), so N segments give √N times the segment's θ₀, up to about 20 % below Highland's θ₀ for the whole path (Lynch and Dahl 1991). It is illustrative either way.

### Where a particle stops

A particle stops when its energy reaches E_stop = 3/2·k_B·T_bath (3.85×10⁻⁵ keV at 298 K). This applies to p and α always, and to e⁻ and e⁺ while R_s > 0. The last segment is shortened to the stop point, so no atom beyond it is met.

- **α and proton.** It becomes a bare He²⁺ or H⁺ atom at the stop point, through the same path a thermal proton takes. It gets electrons only from a slow electron that reaches it.
- **Electron.** The nearest cation within 100 pm captures it, with a recombination photon. With no cation it joins the gas: its kinetic energy goes to `medium` and its rest energy leaves as an escaped particle's.
- **Positron.** It annihilates with an electron of the gas at its stop, never in flight. Two photons of 510.99895 keV leave the stop point back to back along a keyed isotropic direction, and the gas electron's rest energy is supplied from outside. The positron's last vertex and the two rays are flagged for the annihilation flash.

### Track vertices and Photon_Rays

The kernel records each frame's tracks for the renderer in `st.tracks`.

- **Vertex.** `[id, x, y, z, ke_kev, flags]`: the start; a segment end every 4 segments, or once the energy is below 0.8 of the last vertex's, or once the direction has turned by more than about 11.5°; both sides of a periodic-face crossing; and the last point, flagged as the end (with annihilation or capture) when the particle is gone or stopped. Vertices are never more than 100 pm apart. A particle still flying at the frame's end continues in the next frame. A 5 MeV α leaves 11 vertices and a 100 keV electron about 50. Neutrons and photons leave none.
- **Kind.** The flags' second byte holds the particle kind: e⁻ 256, e⁺ 512, α 768, p 1280. Task 3.28 added it because nearly every MeV track is born and ends within one frame, before the particle block could name it.
- **Ray.** `[x0, y0, z0, x1, y1, z1, e_ev, flags]` for each photon: its emission point, where it left the box, and its energy. The flags are escaped 1, absorbed 2, scattered 4 (for Phase C) and annihilation 8.
- **Caps.** 1024 vertices and 256 rays per frame. More are dropped and counted (the ledger row's `track_overflow` and `ray_overflow`). 200 electrons of 1 MeV in one frame make 7983 vertices, of which 6959 are dropped.
- **Delivery.** The worker collects every step's vertices and rays. Each published Snapshot carries them, and the worker posts them once more as a Track_Delivery message, so the page loses none when it skips a Snapshot. They are not in `state_hash`; the parity legs compare them bit for bit.

---

## Drawing the Tracks

The Track_Renderer is `src/sim/trackBuffer.js`, `trackStyle.js` and the `rendererTracks*.js` modules. The shapes come from the kernel's transport; the renderer joins and draws the vertices.

| Kind | Width | Shape | Brightness |
| --- | --- | --- | --- |
| α | 3 px | short, straight | rises toward the end (the Bragg peak) |
| p | 2 px | medium range, nearly straight | rises toward the end |
| e⁻ (β⁻, δ electrons) | 1 px | long, wiggly | constant |
| e⁺ (β⁺) | 1 px | long, wiggly, ending in a flash and two 511 keV rays | constant |
| photon, neutron, neutrino | none | no track | |

- **How widths are drawn (deviation).** Every core is a 1 px stroke: a proton's is laid three times and an α's five times, 0.9 px apart. While at most 3000 segments show, a glow in the halo colour, 3 px wider at 0.28 of the opacity, draws under them. The Reference_Device rasterises the canvas in software, where wide strokes and the additive blend were too slow (the designed glow drew a full ring at 18.6 fps). Tracks draw with `source-over`, so crossing tracks do not add up.
- **Colour.** The kinetic energy at the segment's first vertex, as log₁₀ E from 1 keV to 10 MeV in 16 bins on viridis. Viridis is perceptually uniform and readable with colour-vision deficiency. The core is mixed 30 % toward white, so a keV β still reads on a dark background.
- **Bragg brightness.** For α and p the brightness is 0.4·S(E)/S(E₀), up to 1, from `src/data/stopping.js`, the same table as the kernel's. A 5.49 MeV α starts at 0.4, reaches 1 near 1 MeV (the α's stopping power in air peaks at 0.7 MeV) and dims past the peak; its last 1 keV segment draws at 0.05.

### The fade

A segment's opacity is a(t) = exp(−t/τ) with τ = 0.5 s of wall-clock time, and 0 from t_max = 2 s on, where exp(−4) ≈ 0.018 would have been the last visible step. It is drawn in 8 steps of half an e-fold with the brightness folded in, so the opacity never rises with age.

- **Why wall-clock time.** A track lasts femtoseconds of simulated time and would never be seen. A cloud-chamber trail is a visual memory.
- **Paused.** The fade clock holds while the simulation is paused, so a paused frame keeps its tracks for inspection.
- **Seen live.** A β⁻ source's trail at 1024 × 768 went 238 → 168 → 94 → 36 → 7 visible segments at 0, 0.5, 1, 1.5 and 2.2 s.

### The annihilation flash

A radial glow, warm white through pink, at peak opacity 0.75 falling linearly over 0.3 s while it grows from 8 to 22 px. Under Reduced_Motion it holds at 14 px and only fades. The two 511 keV rays draw with the photon palette below.

### The Cloud_Chamber_View

The Radiation context's "Tracks" toggle ("Cloud chamber view: show only the particle tracks") is persisted as `ui.view.cloudChamber`, off by default, and takes effect only in a scene with the layer on.

- **Drawn.** A near-black `#030509` background, the box outline, the tracks, the flashes and an energy legend: a viridis bar "1 keV … 10 MeV", "track colour: kinetic energy (log)" and "ranges ÷ 7.25×10⁷ · illustrative".
- **Hidden.** Atoms, bonds, clouds, labels, the grid, the Selection, the particle sprites and the Photon_Rays.
- **Kept.** The tool overlays: sources, the detector, Tethers, the aim, the Scale_Bar and the gizmo.

### Cost

- **Ring.** 16 384 segments × 10 floats (640 KiB), allocated on the first segment and never resized; the oldest segment is overwritten first.
- **Idle.** With the layer off there is no vertex, no delivery and no allocation. With no segment younger than 2 s the pass returns before any loop.
- **Full ring.** Segments are bucketed by (kind, opacity step, colour bin), at most 512 strokes. On knallgas_3d with a full ring the track pass took 1.6 ms at p95 and the page held 59.6 fps (budgets 2 ms and 57 fps). A later run on a heavily loaded machine measured 2.5 ms and 51.9 fps, and an A/B run put the drop down to the load.

---

## Photons: Colour, Wavelength and Brightness

### Showing waves, their strength, and trails

The maintainer asked how to show electromagnetic waves and their strength, and whether photons could leave fading trails as in a cloud chamber. The design answers with two visual channels.

- **Colour is energy, and energy is also the wavelength.** E = hc/λ with hc = 1239.841984 eV·nm, which is exact in the SI (h, c and e are defined values) and given here to 10 digits. A photon's colour, energy and wavelength are one number, so the sandbox does not draw the wavelength as a separate channel.
- **Brightness is intensity.** In the wave picture a wave's strength (its amplitude squared) is its intensity. In the photon picture intensity is the photon energy times the photons per second. Colour already fixes the energy per photon, so the strength left to show is the count: a brighter ray means more photons, not more energy per photon.
- **No photon trails.** A real cloud chamber shows only charged particles, which ionise the vapour as they pass. A photon leaves no trail. It shows only through the electrons it knocks loose (the photoelectric effect and Compton scattering), as a neutron in a real chamber shows only through the nuclei it knocks into motion. So a photon draws as a brief flash, and the Cloud_Chamber_View hides it. In the sandbox a neutron leaves no track either; it shows through what it causes, such as a capture's γ flash or the proton and electron of its free decay.

| Photon | Energy | λ = hc/E |
| --- | --- | --- |
| red edge of the visible | 1.65 eV | 750 nm |
| sodium D line | 2.105 eV | 589 nm |
| violet edge of the visible | 3.26 eV | 380 nm |
| UV to X-ray edge | 124 eV | 10 nm |
| annihilation | 511 keV | 2.43 pm |
| ¹H(n,γ)²H | 2.223 MeV | 0.558 pm |
| ¹²⁷I(n,γ), all in one photon | 6.83 MeV | 0.182 pm |

A γ ray's wavelength is far smaller than an atom (about 100 pm), and a 500 nm light wave is 250 times longer than the 2000 pm box.

In Phase B every photon (capture and decay γ rays, annihilation pairs, recombination photons) flies straight out of the box. Phase C adds the photoelectric effect and Compton scattering, and then photons will show in the chamber through the electrons they knock loose.

### The palette

`src/sim/particlePalette.js` colours a photon by its energy in five bands, each with a line style as a second cue:

| Band | Range | Colour (sRGB) | Line |
| --- | --- | --- | --- |
| Infrared | below 1.65 eV (over 750 nm) | maroon (96 16 40) to crimson (168 32 56), a stand-in | dashed |
| Visible | 1.65–3.26 eV (750–380 nm) | the true spectral colour of λ = hc/E | solid |
| Ultraviolet | 3.26–124 eV (380–10 nm) | violet (167 139 250) to magenta (217 70 239), a stand-in | dashed |
| X-ray | 124 eV–100 keV | pale cyan (125 232 246) to cyan-white (236 254 255), a stand-in | double |
| γ | 100 keV and up | gold (250 200 90) to white (255 255 250) from 10 MeV, a stand-in | double |

- **Visible.** λ = hc/E, then the Wyman–Sloan–Shirley fit of the CIE 1931 2° colour-matching functions, XYZ to linear sRGB (IEC 61966-2-1), an out-of-gamut colour mixed toward white, the brightest channel scaled to 1, and the sRGB curve. For example 450 nm draws (117 0 255), 520 nm (0 255 168), 589 nm (255 140 0) and 620 nm (255 0 58). The sodium D line reads orange rather than yellow: that is the faithful sRGB rendering of its chromaticity.
- **Held tails (deviation).** Below 410 nm and above 650 nm the colour holds at its 410 and 650 nm value. There the true colour barely changes, but the fit drifts: unheld, 380 nm drew sky blue and 750 nm green.
- **Full brightness (decision).** Every wavelength draws at full brightness, because brightness is the intensity channel. The eye's lower sensitivity at the ends of the visible band is not drawn.
- **Bins.** 54 colour bins in order of energy; γ has 6 of half a decade, so 511 keV and ²²Na's 1274.5 keV draw differently. Every stand-in colour is more than 60 RGB units from every visible one, and the hues were chosen apart from the viridis track colours.
- **Names.** The bands go by energy. Physicists name an X-ray or a γ ray by its source (the atomic shell or the nucleus), and the legend says so.

### Brightness is photon count

Each ray draws in the frame its photon was born and fades with τ = 0.1 s, gone at t_max = 0.4 s: a flash.

- **Accumulation (deviation).** The design asked for an additive blend, which the Reference_Device draws too slowly. Instead, rays of one colour bin whose projected ends fall in the same 2 px cells share one path, of weight W = Σ exp(−age/τ). The path draws once at a level that grows with log₂ W: one fresh ray at opacity 0.66, four coincident fresh rays at 0.99 and mixed 0.48 toward white. So N photons along one path draw about N times the light and saturate toward white, as added light does.
- **What adds.** The photons of a collimated beam add; rays that only cross do not.
- **Lines.** All 1 px: visible solid, IR and UV dashed, X and γ a double line 2.5 px apart. While at most 400 paths show, each straight ray lies on a 3 px dark casing so that pale γ rays stay visible over light clouds.

### The wave squiggle

An option, off by default, draws each ray as a sine whose period follows the wavelength on a log scale: 4 px at 10 MeV to 24 px at 1 eV, so 7.7 px at 511 keV and 23 px at 590 nm. The real wavelengths cannot be drawn to scale, so the toggle reads "Wave · not to scale" and the canvas key adds "wave: not to scale".

### Toggles, key and help

- **Toggles.** In the source palette under "Photon rays": "Rays" (`ui.view.photonRays`, on by default) and "Wave · not to scale" (`ui.view.raySquiggle`, off). No Toolbar button was added. With "Rays" off no ray is kept.
- **Canvas key.** In the canvas's bottom-right corner, while rays are on and one was born in the last 3 s: "photon colour: energy = wavelength", a bar from IR to γ labelled "IR visible UV X γ", and "IR, UV, X, γ: stand-in colours".
- **Legend.** The palette lists each band with its range and whether its colour is true or a stand-in, then "Bands go by energy; physicists name an X or γ ray by its source."
- **Help (Req 35.6).** "A photon’s colour shows its energy, and its energy and wavelength are one property: E = hc/λ ≈ 1239.84 eV·nm ÷ λ. Brighter rays mean more photons, not more energy per photon. Infrared, UV, X-ray and gamma colours are a stand-in palette: real ones are invisible. The cloud chamber view hides the rays, as a real chamber shows no photons: there light shows only through the electrons it knocks loose."

---

## Exact and Illustrative, at a Glance

| Quantity | Status | Why |
| --- | --- | --- |
| Thermal cross sections σ_th | measured, as tabulated | Sears 1992 via NIST NCNR; 201 rows lack the uncertainty Sears printed |
| The `np`, `na` and `nf` marks | a classification; the shares are rounded text | ENDF/B-VIII.0 thermal values |
| σ ∝ 1/v | exact below the first resonance, illustrative above it | no resonances |
| Cross_Section_Scale | illustrative, marked | makes captures visible within seconds |
| S_n, S_p and E\* | exact | AME2020 masses and the centre-of-mass energy |
| Number of capture γ rays and their split | illustrative | the real lines are in EGAF |
| Charge, baryon number, momentum and energy per capture | exact (momentum and energy to 10⁻⁹) | two-body kinematics |
| Coulomb barrier | a standard estimate, marked | touching spheres, 1.44 MeV·fm, R = 1.2·(A₁^⅓ + A₂^⅓) fm |
| No capture at or below the barrier | the model's rule | no tunnelling, which is negligible at thermal energies |
| σ_pγ shape and f_γ = 10⁻² | illustrative, marked | sharp cutoff; (p,n) left out |
| Recoil E²/(2Mc²) | exact | |
| Recoil cap and the energy sent to `medium` | illustrative | the integrator's limits |
| Thermal source spectrum | exact form | the Maxwellian flux at the bath temperature |
| Am-Be spectrum and source rates | illustrative, marked | a histogram with the ISO 8529-1 mean |
| Stopping powers and ranges in air | exact | NIST ESTAR, PSTAR, ASTAR |
| Range_Scale | illustrative, in the chamber legend | centimetres shrunk to picometres |
| Multiple scattering | illustrative | Highland per 25 pm segment |
| Annihilation photons | exact | two of 510.99895 keV, back to back |
| Annihilation only at rest, with a gas electron | illustrative | in-flight annihilation is Phase C |
| E = hc/λ | exact | hc exact in the SI |
| Visible ray colour | the true spectral colour, held below 410 and above 650 nm | the Wyman–Sloan–Shirley fit and sRGB |
| IR, UV, X-ray and γ colours | stand-ins, labelled | those photons are invisible |
| Track widths, the viridis colour, the fade | display conventions | |
| Scene-beam origin, direction and Scene_Beam_Switch state | exact in the model | kernel metadata and a frame-stamped Command |
| Light-source origin and source-to-target ray | illustrative, marked | the marker labels its page-chosen origin |
| Neutron positions; the ring and 0.8 s trail | exact positions; display convention, marked | Snapshot positions; Source palette note |
| Beam_Target Cross_Section_Scale and Auto clock | illustrative, marked | Lab_Gallery card and Decay_Speed_Control |
| Bragg brightening | follows the tabulated stopping power | ASTAR and PSTAR |
| Wave squiggle | illustrative, "not to scale" | |

---

## Trying It

### In the sandbox

1. Open the Lab_Gallery, choose "Atoms & nuclei" and then "Make iodine radioactive with neutrons". Watch for γ flashes, then select an iodine that drifted away from its partner: the Inspector names ¹²⁸I with its half-life and shows the capture and barrier lines.
2. Turn on "Tracks" in the Radiation context to see only the tracks. In this scene they are the straight β tracks and the protons of free-neutron decay.
3. In atom_builder, open the Source Tool's palette, pick "p 1M" and drag from just above the Cl⁻ toward it. The proton's track stops about 330 pm from its start, and the Cl⁻ stays chlorine: 1 MeV is below its 4.78 MeV barrier. A 20 MeV proton is above it but, at k = 1, is captured with a chance of about 2×10⁻¹¹ per pass; the live checks raised k with a worker command.
4. In tritium_decay or decay_chain, place a β⁻ or α source and compare the thin wiggly β tracks with the short, straight α tracks that brighten at their ends.

### From the CLI

Build the CLI with `cargo build --release --features cli --bin qas_sim` in `wasm-kernel/`. The runs below are logged in `.check/subatomic-3.34/`; tabs are shown as spaces.

A 20 MeV proton fired along +y at atom_builder's Cl⁻ (slot 6, at x = 836 pm), with the Cross_Section_Scale raised so the capture is near certain:

```
./target/release/qas_sim atom_builder 2 --beam 0:p:20000:836,100,0:0,1,0:1 --cross-section-scale 1e12 --events --comp --no-timing
CE 0 6 17 18 18 18 18 18 nucleonCapture -8.207989425665855e8
COMP 6 18 18 18 0 0
[capture] xs_scale=1e12 captured=1 encounters=1 other_channel=0 limit=0 breakups=0 capped=1 unspawned=0 log_overflow=0 protons=1 below_barrier=0
```

³⁵Cl⁻ became neutral ³⁶Ar (Z 18, N 18, e 18), and dE = −8.208×10⁸ kJ/mol is −S_p = −8506.98 keV. The `NC` line, the Capture_Event, gives E_cm = 19 309.9 keV, σ_pγ = 6.21 mb, p = 0.99999999974, E\* = 27 809.04 keV in two photons of 26 572.47 and 1221.34 keV, 20.73 eV kept by the atom and 577.5 keV sent to `medium`. Its 22 columns are `frame, particle, kind, slot, z0, n0, z1, n1, b_pm, e_rel_ev, sigma_b, p, s_kev, e_star_kev, n_gamma, first_photon, e1_kev, e2_kev, e3_kev, recoil_kev, medium_kev, flags`. Its flags 25 are capped (1), split (8) and scaled (16).

The same run with a 1 MeV proton from y = 600 pm and `--tracks` gives `below_barrier=1` and no capture. The proton still ionises the Cl⁻ as it passes (a `CE ... ionization` line with dE = +3.61 eV, chlorine's electron affinity) and stops 327 pm from its start, where it becomes an H⁺ atom. Its `TV` lines carry the flags 1281 (proton, start), 1280 and 1282 (proton, end).

The activation scene for 900 frames (15 s at 1×):

```
./target/release/qas_sim neutron_activation 900 --events --no-timing
[decay] decay_scale=3.33e15 decays=14 log_overflow=0 void_ec=0
[capture] xs_scale=1e8 captured=5 encounters=20 other_channel=0 limit=0 breakups=0 capped=5 unspawned=0 log_overflow=0 protons=0 below_barrier=13
```

The first capture is at frame 211, on slot 13: a neutron with E_rel = 0.0632 eV passed at 57.6 pm, σ(E) = 6.15 b·√(0.0253/0.0632) × 10⁸ gave p = 0.710, and E\* = 6826.13 keV left as the three photons quoted above. All five ¹²⁸I had decayed by frame 900, four to ¹²⁸Xe by β⁻ and one to ¹²⁸Te by EC. The other nine of the 14 decays are free neutrons.

---

## Roadmap: From Capture to D + T Fusion

Fusion is deferred (design, Future Work 3), but the capture machinery is its foundation (Req 24.5). D + T fusion is a light-ion capture over a 444 keV Coulomb barrier, or through it by tunnelling. Its Compound_Nucleus, ⁵He\*, does not emit γ rays: it breaks up into α + n with Q = 17.6 MeV. By momentum balance the neutron takes about four fifths of it, 14.1 MeV, and the α 3.5 MeV.

- **Already built.** Nucleon particles, the Coulomb_Barrier gate, Compound_Nucleus formation with the exact momentum merge, de-excitation with exact two-body recoil, Unbound_Breakup, the Cross_Section_Scale, and per-capture conservation checks (Property 25).
- **Three additions for D + T.**
  1. Deuteron and triton particles: the proton kind with Z = 1 and A = 2 or 3.
  2. A two-body breakup channel in place of `gamma_cascade`: ⁵He\* → α + n. The capture path already sends an unbound product to Unbound_Breakup instead of the cascade (⁴He + n → ⁵He → ⁴He + n), which is the shape this channel needs.
  3. The Gamow tunnelling factor in place of the sharp barrier, since real D + T fusion happens far below 444 keV.
- **Fission needs more.** A fragment-yield table and a multi-body breakup.

---

## Sources

- Thermal neutron cross sections: V. F. Sears, Neutron News 3(3), 26–37 (1992), doi:10.1080/10448639208218770, as tabulated by NIST NCNR, <https://www.ncnr.nist.gov/resources/n-lengths/list.html> (fetched 2026-12-13).
- Channel shares: ENDF/B-VIII.0 thermal values, rounded; recorded as text, not fetched.
- AME2020: M. Wang et al., Chin. Phys. C 45, 030003 (2021), doi:10.1088/1674-1137/abddaf. NUBASE2020: F. G. Kondev et al., Chin. Phys. C 45, 030001 (2021), doi:10.1088/1674-1137/abddae.
- Stopping powers and ranges: M. J. Berger, J. S. Coursey, M. A. Zucker and J. Chang, ESTAR, PSTAR and ASTAR, NIST Standard Reference Database 124 (2017), doi:10.18434/T4NC7P, material 104 (dry air); ICRU Reports 37 and 49.
- Radiation length of air and Highland's formula: Particle Data Group, Review of Particle Physics (2024), "Atomic and nuclear properties of air (dry, 1 atm)", <https://pdg.lbl.gov/2024/AtomicNuclearProperties/HTML/air_dry_1_atm.html>, and the passage-of-particles review, eq. 34.15.
- G. R. Lynch and O. I. Dahl, "Approximations to multiple Coulomb scattering", Nucl. Instrum. Methods B 58, 6 (1991).
- Am-Be reference spectrum: ISO 8529-1:2021, <https://www.iso.org/standard/80060.html>.
- L. Szilard and T. A. Chalmers, "Chemical Separation of the Radioactive Element from its Bombarded Isotope in the Fermi Effect", Nature 134, 462 (1934), doi:10.1038/134462b0.
- N. Smith and S. van der Walt, "A Better Default Colormap for Matplotlib", SciPy 2015 (viridis).
- C. Wyman, P.-P. Sloan and P. Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching Functions", JCGT 2(2), 1–11 (2013).
- IEC 61966-2-1:1999, the sRGB colour space.
- CODATA 2018: hc = 1239.841984 eV·nm, m_e·c² = 510.99895 keV.
