# Subatomic Views, Emitters and the Beam Target

This page documents the view and scene follow-ups built after Phase B of the subatomic-expansion spec: the Scene_Beam_Switch, Emitter_Markers, visible neutrons, light-source Photon_Rays, the `beam_target` scene, and the Nucleus_View with its nucleon zoom. The capture equations and particle transport remain in [physics-subatomic-capture.md](physics-subatomic-capture.md); composition and nuclide data remain in [physics-subatomic-composition.md](physics-subatomic-composition.md).

“Exact” below means that a displayed value comes from kernel state, a cited table, or a stated calculation. “Illustrative” means that the page chooses a placement, duration, shape, or acceleration to make the process visible. The UI labels each new illustrative quantity where it appears.

---

## Emitter_Markers

`src/sim/emitterMarker.js` derives one marker from the loaded scene’s `ignition` record. `rendererEmitter.js` draws it without sending a Command or changing simulation state.

### Scene beams

A scene-beam marker uses the kernel scene metadata directly:

- `pos` and `dir` give the source origin and beam axis;
- `el_a` and `mode` give the neutron or proton kind and its spectrum;
- `energy_kj` gives a monoenergetic proton’s energy;
- a thermal marker shows kT = k_B T, where k_B = 8.617333262×10⁻⁵ eV/K and T is the kernel Bath_Target. At 298 K it reads 25.7 meV.

These values are exact properties of the modelled source. The thermal value is the mode of the Maxwellian flux spectrum, not the energy of every emitted neutron. The marker dims and adds “stopped” while the Scene_Beam_Switch is off.

### Light sources

A photolysis scene has no spatial lamp in the kernel. The kernel picks and kicks molecular bonds; it stores no photon origin or flight. The page therefore places the lamp or photon-mode Spark at the centre of the box’s left face, (0, H/2, 0) pm. The marker labels this as an **illustrative origin**.

The photon energy is exact in the model. The marker converts the scene’s energy from kJ/mol to eV and then to wavelength with

λ = hc/E, with hc = 1239.841984 eV·nm.

For example, ozone’s 984 kJ/mol kick is 10.2 eV and 121.6 nm. The lamp colour and line style come from the Particle_Palette. The Lab_Gallery card for every beam or light scene also states where the displayed source sits.

---

## Scene_Beam_Switch

The Source palette shows a “Scene beam” toggle whenever the loaded scene has `Ignition::Beam`. It sends the frame-stamped worker Command

```json
{"type":"sceneBeam","on":false}
```

The Commands_File form adds `"atFrame": f`; the CLI form is `--scene-beam <frame>:<on|off>`. At the next frame boundary the kernel changes only whether future scene bursts are emitted. Particles already in flight continue to move, capture, decay, or escape. Reloading a scene turns its beam on again. A stop also gives the Detector_Plot a new anchor after the in-flight particles have cleared or after its bounded wait.

The switch has no illustrative quantity. Its state and command frame are exact.

---

## Visible Neutrons

In the normal view, each live neutron is a bright hollow ring at its mirrored kernel position. `src/sim/neutronTrail.js` keeps up to 48 recent Snapshot positions for each of 256 neutron ids. A point remains for 48 frames, 0.8 s at 1×, and four age bands make the trail thinner and fainter. A periodic face crossing starts a new segment instead of drawing across the box.

The positions are exact Snapshot positions. The ring size, 0.8 s persistence, widths, opacity bands, and slate colour are display conventions. The Source palette’s Illustrative_Marker names the 0.8 s page-side trail and states that it is not an ionisation track.

The Cloud_Chamber_View draws neither the neutron sprite nor this trail. Its legend says “neutrons: neutral, no track”, because a neutron does not directly ionise the chamber medium.

---

## Photon_Rays From Light Sources

Every photolysis kick records `[slot_i, slot_j, energy_kj, source, frame]` in the read-only Photolysis_Record. The record is outside the state hash and reaches the page in the Radiation_Delivery, with slots translated to stable page atom ids.

The renderer draws one ray from the Light_Source marker to the kicked pair’s midpoint and a short bar across the two atoms. One ray represents one molecule split, not one ray per atom. The ray uses the recorded energy’s Particle_Palette colour. It fades with τ = 0.3 s and disappears after 1.2 s of wall-clock drawing time. The Cloud_Chamber_View hides it, as it hides every photon ray.

The kicked pair, kick energy, source kind, and firing frame are exact kernel records. The source-to-pair path, lamp origin, fade, line width, and pair bar are illustrative display choices. The on-canvas emitter label marks the origin as illustrative; the existing photon key labels invisible-band colours and the optional wave squiggle as stand-ins or not to scale.

The six covered scene paths are `ozone`, `knallgas_3d_ign`, `h2_cl2`, `knallgas`, `knallgas_3d`, and `h2_f2`. The photon-mode Spark uses the same path.

---

## Beam_Target Scene

The Lab_Gallery entry “Put any element in a neutron beam” loads `beam_target`:

- an empty 2000 × 1200 × 400 pm box at 298 K;
- a moderated thermal-neutron source at (60, 600, 0) pm, directed along +x;
- one neutron every 15 frames, four per second at 1×;
- a 200 pm-wide collimated beam, sampled uniformly across a disc of radius 100 pm;
- Cross_Section_Scale 10⁸ and the Decay_Speed_Control on Auto.

The Place tool and Z_Placement put any element into the path. The model offers thermal and Am-Be neutrons and proton presets because the kernel models neutron capture and proton capture above the Coulomb_Barrier. Choosing a replacement preset stops the built-in beam and uses the ordinary aimed nucleon source. Alpha-induced reactions remain deferred.

The source geometry, sampled neutron positions, and Scene_Beam_Switch state are exact within this scene definition. The card’s Illustrative_Marker labels “decay clock Auto · cross sections ×10⁸”; its tooltip explains that Auto accelerates decay time and that the measured capture cross sections are multiplied so a capture can happen within seconds. Those are the scene’s two illustrative physics quantities.

Auto also accelerates free-neutron decay. A short-lived product can therefore make the visible beam fade near its source; selecting Decay ×1 restores the real free-neutron half-life.

---

## Nucleus_View

The Inspector’s composition section and the enlargeable `nucleus-view` Floating_Panel draw the selected atom’s Z protons and N neutrons. `src/sim/nucleusLayout.js` places exactly A = Z + N markers in a projected sphere whose teaching radius is

R = 1.2·A^(1/3) fm.

The count line reads “Z p (uud) + N n (udd) = 3A valence quarks”. Composition and decay deliveries animate an added nucleon, an emitted 2p2n alpha cluster, beta flips, gamma flashes, capture, and breakup. A beta-minus sketch shows d → u with W⁻ → e⁻ + antineutrino; beta-plus and electron capture show the reverse. Reduced_Motion stills the animated parts. The view does no layout or drawing while hidden and targets at most 1.5 ms per visible frame.

Z, N, A, the proton/neutron count, and the event kind come from kernel Snapshots and event records. The sphere radius is a standard empirical nuclear-radius estimate. Marker positions, packing, projection, colours, transitions, and the W sketch are illustrative. Both the Inspector and enlarged panel carry an Illustrative_Marker that calls the result a teaching picture rather than solved nuclear structure.

### Nucleon zoom

Tapping a marker shows three valence quarks: uud for a proton and udd for a neutron, with red, green, and blue colour charges. Dashed Gluon_Flux lines connect them, and uū and dd̄ Sea_Quark pairs appear and vanish with zero net flavour. Reduced_Motion fixes the flux and sea phases.

The flavour content and the zero-net-flavour rule are the teaching facts represented. Quark positions, colour assignment to a particular valence quark, flux geometry, and sea timing are illustrative. The view’s existing Illustrative_Marker covers them. Its mass note cites the Particle Data Group: u ≈ 2.16 MeV, d ≈ 4.70 MeV, proton 938.272 MeV, and neutron 939.565 MeV; it explains that valence-quark rest masses are about 1% of a nucleon’s mass and that gluon-field and sea energy supply most of the rest.

The deferred roadmap remains view-only here. It orders quark-level editing after fusion, maps d↔u to the existing beta composition operation n↔p, and keeps the nucleon as the kernel unit. Confinement prevents a free quark; pulling one away causes string breaking and new hadrons rather than an isolated quark.

---

## Exact and Illustrative, at a Glance

| Quantity or display | Status | UI marker or reason |
| --- | --- | --- |
| Beam origin, direction, kind, configured energy, and switch state | exact in the model | kernel scene metadata and frame-stamped Command |
| Thermal marker kT | exact calculation for the configured bath | labels the spectrum’s mode, not each neutron |
| Light photon energy, wavelength, kicked pair, and firing frame | exact in the model | scene energy and Photolysis_Record |
| Light-source origin and source-to-pair Photon_Ray | illustrative, marked | emitter label says “origin illustrative” |
| Neutron Snapshot positions | exact in the model | mirrored particle block |
| Neutron ring and 0.8 s trail | display convention, marked | Source palette Illustrative_Marker |
| Photon_Ray fade, width, pair bar, and invisible-band colours | display conventions, labelled | photon key and emitter marker |
| `beam_target` geometry and emission cadence | exact scene parameters | catalog description |
| Cross_Section_Scale 10⁸ and Auto decay time | illustrative, marked | Lab_Gallery card and Decay_Speed_Control |
| Nucleus Z, N, A, and marker counts | exact composition | Snapshot; exactly Z proton and N neutron markers |
| R = 1.2·A^(1/3) fm and packed marker positions | empirical estimate and illustrative layout, marked | Nucleus_View Illustrative_Marker |
| Proton uud, neutron udd, and neutral sea-pair flavour | exact teaching content | count line and zoom |
| Quark positions, Gluon_Flux, sea animation, and transition sketches | illustrative, marked | Nucleus_View Illustrative_Marker |

## Sources

- Particle Data Group, Review of Particle Physics 2024, quark summary table: <https://pdg.lbl.gov/2024/tables/rpp2024-sum-quarks.pdf>.
- G. S. Bali et al., “Observation of String Breaking in QCD”, Phys. Rev. D 71, 114513 (2005): <https://arxiv.org/abs/hep-lat/0505012>.
- Thermal capture data, stopping data, and nuclide sources are listed in [physics-subatomic-capture.md](physics-subatomic-capture.md) and [physics-subatomic-composition.md](physics-subatomic-composition.md).
