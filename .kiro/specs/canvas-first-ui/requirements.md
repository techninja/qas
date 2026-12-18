# Requirements Document

## Introduction

This feature reworks the Quantum Atomic Sandbox front end from a developer-oriented, multi-panel page into a canvas-first interactive environment. The goal is a drop-in tablet experience where a person immediately taps and drags atoms and molecules, crashes them together, and gets an intuitive feel for how infinitely small particles move and interact to produce everyday macroscopic behaviour. The canvas renderer becomes the primary surface; controls become movable, expandable toolbars and panels over it; developer-only tools move into an advanced drawer.

This is a UI and interaction spec. It does not change physics. The Physics_Kernel is parked at the current BASELINE (see `.kiro/specs/realism-expansion/`). The only kernel additions are two deterministic input channels — a Trap (external spring force) command and an Impulse command — that let the UI hand user interaction to the kernel as frame-stamped commands. With no such input, every trajectory, the Golden_Test output, and the start-of-feature state hashes stay byte-identical to the values at the start of this feature.

The work is one spec in three phases, in this order, each ending with a checkpoint that stops for the maintainer:

1. **Phase 1 — Canvas-first shell and interaction.** Remove the Antigravity Spec button and the Gaussian Splat PoC badge; make the canvas the primary surface; add a movable, autohiding top toolbar; three-state floating panels; the Selection model; the kernel-owned Trap (Optical_Tweezer default, AFM_Tip option) and Slingshot interaction with kilojoule-per-mole and "energy you put in" readouts; the new kernel Trap and Impulse commands with CLI replay and CLI/Wasm/Worker parity, Golden, and start-hash tests; the full-canvas Lab_Gallery; the Developer_Drawer; Lucide icon unification; accessibility; and measurable tablet-class performance budgets.
2. **Phase 2 — 3D focal-plane renderer and orbital splats.** The Focal_Slab 3D view (sharp and interactive inside the slab, blurred and dimmed outside, moved by scroll, drag, or pinch) with the 2D orthographic view kept as a mode; the WebGPU Gaussian Splat_Renderer sampling illustrative valence-orbital densities, with a Canvas_Renderer fallback; locality and zoom controls that render only the region of interest.
3. **Phase 3 — Audio.** The core Audio_Engine layer: a per-species algorithmic synth with vibrational-frequency-to-pitch mapping, bond form and break notes, and collision clicks, off by default.

Conventions carried over from `.kiro/specs/realism-expansion/`, binding for every phase:

- The Wasm_Build in the Sim_Worker is the single source of truth for simulation state. The Sandbox_UI reads Snapshots and sends Commands only; it calls no Physics_Kernel function on the main thread.
- The Wasm_Build and the CLI_Harness are compiled from the same Physics_Kernel source and stay bitwise equal, and the Sim_Worker path stays equal to the CLI_Harness.
- No physics change beyond the Trap and Impulse input channels. Existing scenes, presets, Golden_Test output, and start-of-feature state hashes stay unchanged.
- Rendering never blocks the simulation: a slow render frame drops Snapshots and never lowers kernel steps per second.
- Every JavaScript and CSS file added or changed passes the check-only scopes `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports` (≤ 150 lines per code file after formatting, `#` import aliases; worker-scope files use relative imports). No task runs `node scripts/spec.js all`, because that scope rewrites files across the repository.
- Tests run through `node scripts/test.js node|browser` (node `--test` with `fast-check`, component tests with web-test-runner) and the Rust and CLI suites through `npm run check`.
- The development server on `http://localhost:6342` is never started or stopped by this work.

Out of scope: physics changes of any kind beyond the two input channels; new elements, scenes, or reactions; and server or deployment changes. The audio layers once deferred (spatial panning, the temperature-noise texture, the reaction-heat swell, and the mixer) are brought in by the checkpoint 24 round in their minimal forms, because they are what keeps the sound from becoming a cacophony (Requirement 23, revised).

**Phase 1 follow-ups (checkpoint 13 feedback, 2026-12-01).** The maintainer tested Phase 1 in desktop browsers and on a tablet. Zoom works well and tablet performance is good. The windowing and the Toolbar are much closer to the goal but not finished. Accepted as-is for now: the 2–3-frame tail of the trap-drawn latency, the busy Lab_Gallery, and the prettier and eslint formatting output. The follow-ups rework the Floating_Panel states (Requirement 3), restore the Selection highlight and Inspector update (Requirement 5), make grab tools work the same with a mouse as on touch (Requirement 6), restore the Slingshot with a desktop affordance and an aim pause (Requirement 8), add the decomposition and commit rules (Requirement 19), and add the trap visualization, the fullscreen toggle, and the paused-display freeze (Requirements 24–26). New criteria are appended to the existing requirements; no existing requirement is renumbered.

**Phase 1 follow-ups (hands-on testing, 2026-12-01).** A second round of maintainer testing found the Optical_Tweezer barely moves anything — it is physically honest at piconewtons, below the thermal wander (the Requirement 19.3 diagnosis: the capped drift speed is cap/(m·γ), about 3 pm/s for the 50 pN tweezer and 150 pm/s for the 2.5 nN AFM_Tip, invisible against thermal wander) — and the AFM_Tip lags the pointer. Destruction is part of a sandbox, so the follow-ups add the Force_Hand, an explicitly unphysical 1:1 mover (Requirement 27); make the default Tool depend on the Primary_Pointer, so a desktop click-and-drag aims the Slingshot and a tablet touch-drag moves 1:1 (Requirement 28, changing Requirement 4.4); extend the Trap channel with an optional damping term and target velocity (Requirement 12.7); keep the Optical_Tweezer physically honest and say so in its tool description (Requirement 7.5); extend the trap visualization to every grab Tool and the Slingshot with a force-field hint and a distinct Force_Hand style (Requirements 24.9–24.12); add composite tool icons built from Lucide glyphs (Requirements 16.4–16.6); and add a Toolbar_Overflow so the Toolbar never wraps at 768 px (Requirement 29). New criteria are appended; no existing requirement is renumbered.

**Phase 2 follow-ups (checkpoint 16 feedback, 2026-12-02).** The maintainer reviewed the Phase 2 orbital clouds and found them messier than an atom's electron cloud should look, asking whether they follow the wave function. They do — each cloud is a Monte Carlo sample of a Slater-type radial density times the real s/p/d harmonics, filled by Hund's rule — but three things make them read as messy: each template is about 1024 Monte Carlo points drawn as small isotropic Gaussians, a grainy sample rather than the density itself; Hund's-rule partial p subshells oriented by the first bond give lopsided shapes (F 2p⁵, O 2p⁴); and the 2D atom circles are drawn on top. A free atom's total electron density is in fact essentially spherical (Unsöld's theorem for closed subshells, plus the average over the degenerate ground state); the textbook lobes are individual orbitals. The maintainer's decision: offer both display modes — Orbitals and Density — drawn as fitted Gaussian splats, with Orbitals as the default, the atom circles removed while the clouds are on, and a thin outline kept only on the selected atom. These become Requirement 30; no existing requirement is renumbered.

**Phase 2 follow-ups (checkpoint 22 feedback, 2026-12-03).** The maintainer reviewed the fitted-Gaussian clouds at checkpoint 22 and asked for five changes. The Orbitals_Mode lobes read as overlapping rimmed ellipses or bubbles rather than isosurfaces, because each lobe is drawn as one moment-matched Gaussian normalised to its own peak and combined by a per-pixel max; the maintainer wants true teardrop silhouettes shaded like a surface, with clearer contrast, positions, labels, and orientation. Sodium's very diffuse 3s cloud is physically the largest here but is nearly invisible, because the global tone map fades a low-peak density away; diffuse clouds must stay visible and comparable in size next to compact atoms like fluorine at one zoom. The positive and negative phases must stay distinguishable where they overlap, with no muddy mixed tint, and lobe edges must hold contrast against the dark background. Positions, labels, and orientation need to be clearer: crisp nucleus markers, legible element labels, optional per-lobe labels at close zoom, a 3D orientation gizmo, and a hint of the selected atom's lobe axis or nodal plane. Finally the maintainer leaned toward a combined visualization, so a third Combined_Mode draws the total density as a translucent backdrop under the orbital lobe silhouettes and becomes the default Cloud_Mode. These become Requirement 31, change Requirement 30.14 (the default Cloud_Mode), and extend the Orbital_Gallery of Requirement 30.27; no existing requirement is renumbered. The Toolbar overflow at 1024 px is accepted as-is.

**Checkpoint 24 feedback (2026-12-04).** The maintainer reviewed the orbital visual clarity work and accepted it: the Density colour look and the atoms drawn at true size are correct. Two decisions follow. First, the maintainer asked for a textbook lobe style the user can choose between: the current faithful shape (the measured |ψ|² egg lobes of the checkpoint 22 round, the §24 task 23.1 finding that thresholding the true fit gives an egg blunt toward the nucleus, not a cusped teardrop) stays the default, and a new textbook style draws the classic teardrop from the angular part times a smooth radial envelope so the size still matches the element. This becomes Requirement 32 and leaves Requirement 31 unchanged. Second, the maintainer turned to Phase 3 audio with one worry — making sound without a cacophony — and a guess that the overall volume should scale with the total temperature, while inviting other ideas. Requirement 23 is revised and extended to specify an anti-cacophony design (event aggregation and a voice budget, consonance by pitch quantisation, a limiter with sub-linear loudness, a temperature-coupled ambient bed, spatial and focus attenuation, a reaction cue, accessibility, and a minimal mixer), keeping the parked-physics rule that audio reads Snapshots only and stays off by default; the previously deferred mixer and panning layers are brought in now in minimal form. New criteria are appended and some existing criteria of Requirement 23 are revised in place; no existing requirement is renumbered.

**Checkpoint 18 feedback (2026-12-05).** The maintainer listened to the rendered WAV clips (`.check/audio-clips/`) of the Phase 3 audio and liked the bond "bloops" but found the rest turning into a white-noise wash "like the ocean", asked whether the per-species sounds could be patterned after the elements' places in the periodic table, found the collision clicks good but lost, and asked that audio always start muted so there are no surprises. The measurements behind the feedback: in the knallgas clip all eight event voices were busy for the first three seconds and Event_Aggregation fired only once in ten seconds, so individual clicks saturated the budget; in the Force_Hand clip a lone released hydrogen clicked about 25 times a second from thermostat kicks with no partner within 1000 pm; the mix was nearly mono because the unpanned noise bed dominated, and that bed was not seeded identically between renders; and a bond formed across the periodic boundary sounded from mid-box because `audioEvents.js` took the raw pair midpoint without the minimum image. Requirement 33 reworks the tone: it keeps the bond form and break notes exactly as built, removes broadband noise from the default sound (the Ambient_Bed becomes a tonal Element_Chord pad and the aggregated-bin texture becomes a tonal strum), patterns each element's voice after its periodic-table position (the Element_Note, which supersedes the reference-spring pitch of Requirement 23.2 and the noise texture of Requirement 23.9), makes collision clicks need a real Contact_Partner on their own voice budget and fixes the minimum-image bond midpoint, and adds a Soft_Start so audio stays off and unmuted on every load and fades in with no burst. The kernel and physics are unchanged: audio still reads Snapshots only. New criteria are appended as Requirement 33; no existing requirement is renumbered.

**Checkpoint 18 follow-up (audio mixer, 2026-12-05).** After listening to the live build of the tone rework the maintainer liked the tones but still heard broadband noise drowning out the rest, and asked for an audio mixer that turns each noise source up and down by ear while it plays, so the mix can be tuned before a tidy-up commit and the larger tablet testing. Requirement 33 is extended (33.29–33.41): the Audio_Mixer gives every sound-producing source its own Mixer_Channel with a level fader, a mute, and an activity meter; the optional noise texture defaults to silence, so the default graph stays free of broadband noise; the Calm_Preset caps every channel and a Reset mix restores the defaults; the per-channel levels persist in `ui.audio` with a migration from the old four-fader record; and every control keeps the Requirement 17 touch, keyboard, and accessible-name rules on a tablet. New criteria are appended to Requirement 33; no existing requirement is renumbered.

**Tablet round 1 feedback (hands-on tablet testing, 2026-12-06).** After checkpoint 27 the maintainer did the first hands-on tablet testing, on a Pixel Tablet (Android Chrome, touch only, a small screen) and on desktop. The sounds, the mixer, the three push/pull interactions, the trap visualization, and the "window" resize and dock all land well. The things holding the tablet experience back are all interaction, shell, and rendering, not physics, so this round adds no physics and keeps the parked-physics rule: audio and rendering read Snapshots and the existing input channels only, the Physics_Kernel is unchanged, and the Golden_Test output, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical. The follow-ups are: gesture arbitration on touch, so interacting, editing a scene, and looking around stop fighting (Requirement 34); an adaptive, world-anchored grid and a scale ruler, replacing the offset fixed-spacing grid (Requirement 35); periodic-stage clarity and cost, fading and culling the eight PBC ghost tiles and rubber-banding the zoom-out (Requirement 36); scene editing on touch with an Add tool and an Erase tool, because placement only worked with Shift on desktop (Requirement 37); toolbar labels and discoverability, because the unlabelled icons are inscrutable with no hover on touch (Requirement 38); reclaiming the header's screen space on the small tablet (Requirement 39); clearer floating-panel affordances for drag, close, and reopen (Requirement 40); renderer consistency, so the knallgas "coloured circle" fallback is diagnosable and the view toggle never silently does nothing (Requirement 41); and audio follow-ups, remembering the enable preference and giving the tools their own audible Mixer_Channel (Requirement 42). The physics roadmap the maintainer raised (radiation, X-ray and photon emission, electrons) is out of scope for this round and is parked for a separate discussion. New criteria are appended as Requirements 34–42; Requirement 34 changes the entry condition of Requirement 6.6 (two-finger molecule splitting now requires the first finger to have held an atom past the Gesture_Window) and Requirement 42 supersedes the off-on-every-load rule of Requirements 23.1 and 33.22 for a returning user who enabled audio; no existing requirement is renumbered.

**Tablet round 1 plan review (2026-12-06).** The maintainer reviewed the tablet round 1 plan and approved it with two refinements and one parked idea. First, the framing must account for the stage's aspect ratio against the display's, so the user always sees the whole simulation box with a little room outside it. The Zoom_Fit now takes both the box's projected aspect ratio and the Fit_Rect's aspect ratio, is the default framing of every scene and the rubber-band zoom-out limit, and is recomputed on every canvas resize, orientation change, fullscreen toggle, header collapse, docked-panel change, and 2D/3D switch (Requirement 36.8 changed; 36.10–36.16 added). The small-cluster framing the plan proposed for 36.8 was not existing behaviour, so it is dropped in favour of the Zoom_Fit with centring. Second, the maintainer agreed to manage tool context with the autohiding Toolbar: the Toolbar groups its Tools into three labelled Interaction_Contexts (Explore, Push/pull, Build); the Toolbar_Handle's Tool_Chip keeps the active Tool and its context visible while the Toolbar is hidden and returns to the Device_Default_Tool on a tap; a Mode_Chip stays on the canvas while an editing Tool is active; and two-finger Camera gestures work in every context (Requirements 37.11–37.15 and 38.9–38.19 added; 38.6 changed; 38.13 refines Requirement 9.4 for the Explore_Tool only). The maintainer's idea of an erase that explodes the atom, once nuclei are modelled, is deferred to the planned physics-expansion spec. No existing requirement is renumbered.

**Tablet round 2 feedback (2026-12-08).** After checkpoint 33 the maintainer found the Place_Tool with its Element_Palette far better than the legacy Spawn_Popover and its Periodic_Picker, which no longer fit the canvas-first design, and asked for both to go. Requirement 43 retires them: the Toolbar loses its `spawn` item, the page loses the Spawn_Popover and the Periodic_Picker with their styles, icon, and tests, the Element_Palette alone holds the armed element and charge that every placement uses (Shift+click on a fine pointer included), and each retired control is either moved (the + Spawn button becomes the palette's Centre_Place, so an atom can still be added from the keyboard alone), covered by an existing control (+H⁺ by placing H at q = +1; +OH⁻ by the Developer_Drawer's Molecule JSON catalog), or recorded as dropped with its reason. The maintainer also set the timing of the file-size rule: line count is a proxy for the complexity that builds up over feature work, so the spec.js line limits (code 150, tests 300, docs 500) become the File_Size_Gate, checked at each checkpoint once the feature's tests pass, and only a flag to note during a task (Requirement 19.9–19.14, amending the timing of 19.1, 19.4, and 19.5). No physics or kernel file changes. No existing requirement is renumbered.

**Tablet round 2 follow-up (start-up and gate scope, 2026-12-11).** After checkpoint 35 the maintainer gave three pieces of feedback.

- *Centre_Place confirmed.* The Centre_Place default of Requirement 43 stays as built ("That's fine, most of my testing will be on touch devices for this phase"), so that default is no longer open.
- *Gate scope.* The File_Size_Gate is "really only for code and tests and docs in the codebase", and scratch is ignored. Requirement 19.15–19.18 narrows the scope of 19.9. The git-ignored `.check/` scratch folder is excluded through clearstack's `SPEC_IGNORE_DIRS` setting in `.env`.
- *Start-up flash.* On start-up the maintainer saw "some flash of ugly content": the old UI elements, the developer panel, and a header showed until the canvas took over, and a loader would help while the page gets ready. The design (§38) traces the flash to two causes. The Tailwind runtime attaches its styles only after an asynchronous build. The light-DOM custom elements show their content in place until their modules have loaded. The page also shows no message when the Sim_Worker or the Wasm_Build fails to start. Requirement 44 adds a Startup_Loader, the only visible content from the first paint until Page_Ready. It shows the Boot_Stages and fades out after the first frame. When a stage fails or times out it shows a readable error with a Retry button. It keeps the Live_Reload_Pill working and records the time to first frame.
- *Amendment for the Playwright scripts.* The existing scripts wait on their own signals: the Sim_Worker ready and a drawn view with atoms. They may switch to Page_Ready. The two committed wait helpers add it, so that no script acts while the loader still covers the page (Requirement 44.25).

No Physics_Kernel file changes. No existing requirement is renumbered.

**Tablet round 3 feedback (2026-12-15).** After checkpoint 37 the subatomic-expansion spec added a fourth Interaction_Context, Radiation, holding the Radioactive_Source, the Geiger_Counter, and the Cloud_Chamber_View toggle labelled "Tracks". It also added Element_Display_Records for all 118 elements, composition-driven clouds, and the Subatomic_Layer with a Developer_Drawer switch and the Inspector's Composition_Section. With four groups and the view controls, the row no longer fits a portrait tablet: at 768 px the Lab_Gallery opener has moved into the "more" menu. The maintainer, who tests mostly on a Pixel Tablet, asked for the following.

- Better toolbar groupings, perhaps accordion groups (Requirement 45).
- The 2D/3D switch out of the Developer_Drawer, in a view group next to the clouds control (Requirement 46).
- Orbital lobes coloured per element, as the density clouds are, in place of the same amber and blue for every element (Requirement 47).
- Every known element in the Element_Palette (Requirements 48 and 49).
- A look at the flicker of a placed iron atom's orbitals (Requirement 50).
- The Subatomic_Layer switch on the toolbar or beside the Composition_Section (Requirement 51).
- A clearer name for the "Tracks" button, which hides everything else (Requirement 52). The track analysis panel is subatomic-expansion's Radiation_Analysis (its Requirements 44–47).

The round adds no physics. The 97 elements without a Physics_Kernel element row are placed with the subatomic-expansion Unsupported_Fallback, through the Z_Placement channel that subatomic-expansion adds for this palette (its Requirement 41) with each element's Placement_Default (its Requirement 43). Both are dependencies of this spec, which adds no kernel export or input channel of its own. The 16 Element_Table elements keep the existing addAtom path, so the Golden_Test output, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical. Requirement 45 replaces the Toolbar_Overflow "more" menu of Requirements 29, 38.5, and 38.7 with the Menu_Group, and refines Requirement 39.1: the brand glyph now leads the row as the App group. Requirement 46 moves the 2D/3D switch of Requirement 20.5 out of the Developer_Drawer. Requirement 48 extends Requirements 37.2 and 43.7 to all 118 elements. No existing requirement is renumbered.

**Tablet round 3 additions (2026-12-17).** Before round 3 started, subatomic-expansion's group 13 landed (its checkpoint 14). It added an `analysis` toggle to the Radiation context, the Radiation_Analysis Floating_Panel, the Decay_Speed_Control (`mountDecaySpeed`), and the layer-off note on the Inspector's stability line (its OD20). Round 3's tasks are amended to match; no requirement of round 3 changes number. The maintainer also asked for three more things, added to round 3 so that checkpoint 42 covers them:

- The scene's bath temperature and the simulation speed "labeled clearly next to our dynamic scale legend there at minimum" (Requirement 53, the Scene_Readout).
- "Some kind of panel (or permanent UI fixture with collapsed mode?) for controlling/viewing the scene properties like bath temp, and simulation speed per sim frame, other important things from developer panel" (Requirement 54, the Scene_Panel).
- For performance, "to force the sim time step distance, basically slowing down the sim more to do less per sim frame dynamically" (Requirements 55 and 56, Auto_Speed). Auto_Speed lowers the Sim_Speed, the number of fixed kernel frames run per wall-clock second. It never changes the integrator timestep, so every frame's physics, the Golden_Test output, the start-of-feature hashes, and CLI/Wasm/Worker replay stay identical.

Requirement 54 changes Requirements 15.1 and 51.6: the bath temperature, thermostat, and sim speed controls and the "Subatomic layer (this scene)" box move from the Developer_Drawer to the Scene_Panel. Requirement 56 refines Requirement 18.4 and the parked-physics rule that a slow render frame never lowers kernel steps per second. That rule still holds while Auto_Speed is off; with Auto_Speed on, the governor's `speed` Command is the only path from the render rate to the steps per second. No Physics_Kernel file changes and no existing requirement is renumbered.

**Bath from the kernel (maintainer decision, 2026-12-17).** The first design of Requirement 53 showed the bath from a page model of the scene's thermal pulse, because the Snapshot did not carry the kernel's bath target. That model is already wrong in two scenes. methane_burn_3d's thermal pulse moves the kernel's target to 3000 K, which no page value follows. After peroxide_decomp loads, the page shows 450 K while the kernel stays at 220 K. The maintainer chose the alternative: show the kernel's actual bath target through a small read-only export. subatomic-expansion owns the export, because it owns the Snapshot layout (its Requirement 63, task 15.23). The Snapshot carries the value from layout version 3, and the page mirrors it as `SimState.kernelBathTemp`. Requirement 53.2 changes and Requirement 53 gains criteria 23–25. Requirement 54 gains criterion 27 for the Scene_Panel's bath label. This spec's tasks still edit no Physics_Kernel file, and no requirement is renumbered.

| Phase | Requirements |
|---|---|
| Phase 1 (shell, interaction, kernel commands) | 1–19 |
| Phase 1 follow-ups (checkpoint 13 feedback) | 3 (reworked), 5.7–5.9, 6.9–6.10, 8 (8.1, 8.2, and 8.6 changed; 8.7–8.10 added), 19 (19.1 changed; 19.5–19.8 added), 24–26 |
| Phase 1 follow-ups (hands-on testing) | 4.1 and 4.4 (changed), 7.5, 12.7, 16.4–16.6, 24.9–24.12, 27–29 |
| Phase 2 (3D focal slab, orbital splats) | 20–22 |
| Phase 2 follow-ups (orbital rendering rework) | 30 |
| Phase 2 follow-ups (orbital visual clarity, checkpoint 22 feedback) | 30.14 (changed), 31 |
| Phase 2 follow-ups (textbook lobe style, checkpoint 24 feedback) | 32 |
| Phase 3 (audio) | 23 (revised: 23.1 and 23.7 changed; 23.8–23.19 added) |
| Phase 3 follow-up (audio tone rework, checkpoint 18 feedback) | 33 (supersedes the pitch source of 23.2 and the noise texture of 23.9; 33.29–33.41 add the per-source Audio_Mixer channels) |
| Tablet round 1 follow-ups (hands-on tablet testing) | 34 (changes the 6.6 entry condition), 35, 36, 37, 38, 39, 40, 41, 42 (supersedes the off-on-load rule of 23.1 and 33.22 for a returning user) |
| Tablet round 1 plan review (framing and tool context) | 36.8 and 38.6 (changed), 36.10–36.16, 37.11–37.15, 38.9–38.19 (38.13 refines 9.4 for the Explore_Tool) |
| Tablet round 2 feedback (legacy Spawn retired, file-size gate timing) | 19.9–19.14 (set the timing of 19.1, 19.4, and 19.5), 43 (the Place_Tool with its Element_Palette becomes the spawn control of 4.1) |
| Tablet round 2 follow-up (start-up loader, gate scope) | 19.15–19.18 (narrow the File_Size_Gate scope of 19.9), 44 |
| Tablet round 3 (toolbar groups, element colours, all elements, flicker, subatomic switch) | 45 (replaces the "more" menu of 29, 38.5, and 38.7 with the Menu_Group; refines 39.1), 46 (moves the 2D/3D switch of 20.5 out of the drawer), 47, 48 (extends 37.2 and 43.7 to 118 elements), 49, 50, 51, 52 |
| Tablet round 3 additions (scene readout, scene panel, automatic speed) | 53, 54 (changes 15.1 and 51.6), 55, 56 (refines 18.4) |
| Tablet round 3 additions, bath from the kernel (maintainer decision) | 53.2 (changed), 53.23–53.25, 54.27 (all read subatomic-expansion Requirement 63) |

## Glossary

- **QAS**: The Quantum Atomic Sandbox application in this repository.
- **Physics_Kernel**: The Rust crate in `wasm-kernel/`, the single source of truth for forces, integration, bonds, boundaries, and now the Trap and Impulse input channels.
- **CLI_Harness**: The native `qas_sim` binary built from `wasm-kernel/src/bin/qas_sim.rs` and `wasm-kernel/src/bin/qas_sim/`.
- **Wasm_Build**: The `wasm-pack` build of the Physics_Kernel copied to `src/vendor/wasm-kernel/`.
- **Sim_Worker**: The Web Worker (`src/sim/simWorker.js` and `src/sim/simCore*.js`) that steps the Wasm_Build on its own loop, independent of rendering.
- **Command_Channel**: The Sim_Worker command protocol (`src/sim/simProtocol*.js`, `src/sim/simCore*Cmds.js`) through which the Sandbox_UI sends frame-stamped Commands to the Sim_Worker.
- **Command**: One Command_Channel message, optionally carrying an `atFrame` frame stamp, applied at a frame boundary.
- **Snapshot**: One read-only simulation frame the Sim_Worker publishes through the triple buffer (`src/sim/simProtocol*.js`), carrying atom ids, positions, velocities, bonds, and Observables.
- **Observables**: The per-frame scalar block in a Snapshot (frame, temperature, pressure, energies, counts), extended by this feature with External_Work.
- **Scene_Catalog**: The Rust scene definitions in `wasm-kernel/src/scenes.rs` and `wasm-kernel/src/layout.rs`.
- **Experiment_Catalog**: The display metadata in `src/data/experimentCatalog*.js`.
- **Sandbox_UI**: The sandbox page in `src/pages/sandbox/` and its controls, components, and renderer modules.
- **Canvas_Renderer**: The 2D canvas renderer (`src/sim/renderer.js`, `src/sim/renderView.js`, and the `renderer*.js` passes) that draws the newest Snapshot.
- **Splat_Renderer**: The WebGPU Gaussian-splat renderer added in Phase 2 that draws illustrative orbital densities, with the Canvas_Renderer as its fallback.
- **Toolbar**: The primary control bar docked over the canvas, movable by the user and able to autohide.
- **Floating_Panel**: A control surface over the canvas that the user can move and that has a Panel_State of bar, window, or docked.
- **Panel_State**: One of the three states of a Floating_Panel: `bar` (the minimum: the Panel_Header only), `window` (a small floating window whose height fits its content up to 40 % of the panel layer height), or `docked` (pinned to the left or right edge of the canvas at the full available height below the Toolbar). The earlier `collapsed` (handle or icon only) and `tall` (full scrollable window) states are retired; persisted records holding them are migrated to `bar` and `window`.
- **Panel_Header**: The header strip of a Floating_Panel. The Panel_Header holds the panel title, the panel's one-line summary where the panel provides one, and the panel's buttons. The whole Panel_Header except its buttons is the drag handle.
- **Hide_All_Toggle**: The Toolbar control, also bound to the `H` key, that hides every Floating_Panel and the Developer_Drawer at once and shows them again in their previous states.
- **Fullscreen_Toggle**: The Toolbar control that enters and exits fullscreen through the Fullscreen API or its WebKit-prefixed form.
- **Tether**: The view-only line the Canvas_Renderer draws from a trapped atom, or from a trapped molecule's centre of mass, to the Trap target.
- **Pointer_Events_API**: The W3C Pointer Events interface (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`, and pointer capture), which reports mouse, pen, and touch input through one event model.
- **Long_Press_Slop**: The distance, in CSS pixels, that a press may move during the long-press time and still count as a long press.
- **Tool**: A selectable pointer-interaction mode of the Sandbox_UI (for example Optical_Tweezer, AFM_Tip, Force_Hand, Slingshot). Exactly one Tool is active at a time.
- **Default_Tools**: The Tools and controls shown in the default view: Optical_Tweezer grab, AFM_Tip, Force_Hand, Slingshot, the Lab_Gallery opener, a spawn control, a temperature control, the Spark control, the Audio toggle, pause and step, and reset and clear. Since tablet round 2 the spawn control is the Place_Tool with its Element_Palette (Requirement 43).
- **Developer_Drawer**: The advanced panel holding the developer-oriented controls moved out of the default view: the quark and nucleon view, the Morse-well and electronegativity view, the KernelConfig preset selector, the raw physics sliders, single-step, plane alignment, and the temperature and total-energy chart with raw statistics. From the tablet round 3 additions, the bath temperature, thermostat, and sim speed controls and the "Subatomic layer (this scene)" box move to the Scene_Panel (Requirement 54).
- **Selection**: The current user selection: a selected molecule (a set of atom ids), a marked atom within a selection, or nothing.
- **Trap**: A kernel-applied external spring force on one atom, F = −k·(x_atom − x_target), optionally with a damping term −c·(v_atom − v_target), limited by a Force_Cap, where x_target is the pointer position in simulation coordinates. A Trap is set, updated, and cleared through the Trap_Command.
- **Optical_Tweezer**: The piconewton Trap Tool, with a Force_Cap on the order of piconewtons, too weak to break a covalent bond or to drag a molecule against thermal motion.
- **AFM_Tip**: A Trap Tool, with a Force_Cap on the order of nanonewtons, strong enough to rupture a covalent bond (single-molecule covalent rupture is on the order of 1–4 nN; see the design for the cited source).
- **Force_Hand**: An unphysical sandbox Tool that moves a grabbed atom, or a selected molecule's centre of mass, nearly 1:1 with the pointer. It is a stiff, near-critically-damped Trap with a large Force_Cap (tens of nanonewtons or more), so it can rip bonds apart. It is labelled a sandbox force, not a real instrument.
- **Primary_Pointer**: The device's primary pointing device, classified as fine (a mouse or stylus, `matchMedia('(pointer: fine)')`) or coarse (touch), used to pick the Device_Default_Tool.
- **Device_Default_Tool**: The Tool active on first load when no Tool is persisted: the Slingshot where the Primary_Pointer is fine, the Force_Hand where it is coarse.
- **Toolbar_Overflow**: A Toolbar "more" menu or collapsible tool group that holds the controls that do not fit on one Toolbar row, so the Toolbar never wraps onto the panels. From tablet round 3 the Toolbar_Groups and the Menu_Group take this role, and the "more" menu is retired (Requirement 45).
- **Force_Cap**: The maximum magnitude of a Trap force, in kernel force units, set by the active Trap Tool.
- **Slingshot**: The Tool that aims a kick at an atom or at the Selection. Aim mode starts on a drag or a long press while the Slingshot is the active Tool, on a secondary-button mouse drag under any Tool, or on a long press with any grab Tool where the Primary_Pointer is coarse. While the user aims, the Slingshot pauses the simulation and maps the pull-back vector to a direction and a Kick_Energy; on release the Slingshot applies an Impulse to the targeted atoms and restores the previous run state.
- **Kick_Energy**: The translational kinetic energy a Slingshot release imparts to the targeted atoms, displayed in kilojoules per mole.
- **External_Work**: The cumulative work, in kilojoules per mole, that Traps and Slingshots have done on the atoms since the last scene load, computed in the Physics_Kernel and reported in the Observables.
- **Energy_Readout**: The Sandbox_UI display of the current External_Work ("energy you put in") and of the live Kick_Energy while aiming a Slingshot.
- **Camera**: The view transform of the Canvas_Renderer and Splat_Renderer: pan, zoom, and, in 3D, focal depth.
- **Trap_Command**: The Command that sets, updates, or clears a Trap on one atom by id, carrying the Tool's Force_Cap and spring constant and the target position; frame-stamped like every other Command.
- **Impulse_Command**: The Command that applies one velocity impulse to one atom by id (the existing `impulse` message), used by the Slingshot.
- **Commands_File**: The CLI_Harness `--commands` JSON file of frame-stamped Commands replayed by one `qas_sim` run.
- **Parity_Harness**: The scripts in `scripts/parity/` that run the browser modules under node and compare their results with the CLI_Harness.
- **Golden_Test**: The Rust test comparing CLI_Harness output under preset `legacy-40a8639` with the recorded files in `wasm-kernel/tests/golden/`.
- **Start_Hash_Test**: The Rust test `wasm-kernel/tests/start_hashes.rs` that replays every recorded scene × preset cell and compares the final state hash and standard output.
- **Time_Scale**: The ratio of simulated time to wall-clock time, about 10¹² (simulated time runs about 10¹² times slower than wall time).
- **Finger_Speed_Map**: The deliberate mapping from pointer speed on the canvas to injected atom velocity, bounded by the Speed_Cap.
- **Speed_Cap**: The maximum atom velocity, in kernel velocity units, that any pointer gesture may inject.
- **Lab_Gallery**: The full-canvas visual experiment picker that replaces the current Lab drawer dropdown, showing category-grouped cards with a layman title, formula, and icon, plus search and tag filters.
- **Layman_Title**: A plain-language experiment name (for example "Burning hydrogen") shown with the chemical formula as a subtitle, where a plain-language name is available.
- **Icon_Set**: The Lucide icon set, loaded through `src/icons.json` and the `app-icon` atom, used for every Sandbox_UI glyph in place of emoji.
- **Focal_Slab**: The in-focus depth region of the 3D view: atoms inside the slab are drawn sharp and are interactive; atoms outside are blurred and dimmed.
- **Audio_Engine**: The Phase 3 audio synthesis module (`src/utils/audioSynth.js` and its additions) that reads Snapshots and plays the core audio layer, off by default.
- **Reference_Device**: The defined tablet-class browser, viewport, and scene set used to measure the performance budgets, recorded in the design and the performance script.
- **Performance_Budget**: A measurable render frame rate, simulation-isolation, or interaction-latency target verified by the performance harness (`scripts/perf/simFps.js` and its additions).
- **Reduced_Motion**: The user or operating-system setting exposed as the `prefers-reduced-motion` media query.
- **Element_Table**: The kernel element list (`src/sim/elementTable.js` `EL_SYMBOLS`): H, C, N, O, F, Na, Mg, P, S, Cl, Ar, K, Ca, Fe, Br, and I.
- **Orbital_Fit_Builder**: The build-time script (for example `scripts/orbitals/fitOrbitals.js`) that fits the illustrative orbital densities to small Gaussian mixtures and writes the Orbital_Fits module.
- **Orbital_Fits**: The generated, committed data module (for example `src/sim/splat/orbitalFits.js`) holding, per Element_Table element, the fitted Gaussian mixtures for each valence orbital, each hybrid, and the spherically averaged total valence density.
- **Orbital_Fit_Bound**: The stated maximum per-orbital fit error (a normalised L2 or KL measure) that every Orbital_Fits entry must meet.
- **Cloud_Mode**: The orbital-cloud display mode, one of Orbitals_Mode, Density_Mode, or Combined_Mode, persisted in the `ui.view` record.
- **Orbitals_Mode**: The Cloud_Mode that draws the textbook valence and hybrid orbitals as fitted-Gaussian lobes with the orbital phase shown in two colours.
- **Density_Mode**: The Cloud_Mode that draws the summed, near-spherical total valence density (the promolecule) from the fitted total-density Gaussians.
- **Combined_Mode**: The Cloud_Mode that draws the total valence density as a translucent backdrop with the Orbitals_Mode lobe silhouettes drawn on top; the default Cloud_Mode after the checkpoint 22 follow-up (Requirement 31).
- **Orbital_Gallery**: The visual review harness (for example `scripts/diag/orbitalGallery.js`, Playwright plus WebGPU flags) that renders a contact sheet of single atoms and molecules in the Cloud_Modes at two zoom levels, plus a single-zoom size-comparison row of atoms, for maintainer review.
- **Nucleus_Marker**: The small crisp dot or crosshair the Canvas_Renderer draws at each atom's nucleus on top of the clouds, marking the atom's position once the core disc is removed while the clouds draw.
- **Orientation_Gizmo**: The small corner widget drawn in the 3D view showing the x, y, and z camera axes.
- **Size_Reference**: The optional per-atom size cue (a faint radius ring at the atom's valence mean radius ⟨r⟩ or maximum radial density r_max, or a ruler or legend in picometres) that makes cloud sizes comparable across atoms.
- **Lobe_Style**: The shape style of the Orbitals_Mode and Combined_Mode lobes, one of Faithful_Lobe or Textbook_Lobe, persisted in the `ui.view` record as `lobeStyle`.
- **Faithful_Lobe**: The default Lobe_Style: the measured |ψ|² lobe silhouette from the full fitted Gaussian mixture (the checkpoint 22 round, Requirement 31), which thresholds to an egg blunt toward the nucleus (the §24 task 23.1 finding).
- **Textbook_Lobe**: The alternative Lobe_Style: the classic teardrop silhouette drawn from the orbital's angular part |Y(θ,φ)|² (or the hybrid's angular combination) times a smooth radial envelope peaked at the orbital's valence mean radius ⟨r⟩, so the lobe is cusped toward the nucleus and bulbous away while its size still matches the element.
- **Audio_Engine**: The Phase 3 audio synthesis module (`src/utils/audioSynth.js` and its additions) that reads Snapshots and plays the audio layers, off by default.
- **Master_Bus**: The single output stage of the Audio_Engine carrying a master volume, a master mute, and a compressor/limiter that caps the output level.
- **Voice_Budget**: The fixed maximum number of concurrent event voices the Audio_Engine plays; when more events arrive than voices, the Audio_Engine steals voices by priority (event energy and proximity to the Camera focus or the Selection).
- **Event_Aggregation**: The binning of Snapshot bond and collision events per frame and per spatial region, with rate limiting, so that above a rate threshold many events become one textured sound rather than many separate clicks.
- **Consonance_Scale**: The musical scale (for example pentatonic or a chosen mode) that event pitches are quantised to so simultaneous notes harmonise; its key or mode is choosable.
- **Ambient_Bed**: The continuous background audio layer (filtered noise or a granular texture) whose density and brightness are driven by the bath or kinetic temperature of the newest Snapshot.
- **Temperature_Coupling**: The mapping from the Snapshot temperature to the Ambient_Bed and the master or ambient level, on a perceptual curve (for example log T), quiet near 0 K and capped; the mapping can be switched off.
- **Audio_Mixer**: The small mixer panel or Developer_Drawer section exposing the master, ambience, events, and collisions levels, the Consonance_Scale choice, and the Temperature_Coupling on/off control; extended by Requirement 33.29–33.41 to one Mixer_Channel per sound source.
- **Calm_Preset**: A built-in Audio_Mixer preset that lowers the event and collision levels and the Temperature_Coupling for a quieter, sparser soundscape.
- **Element_Note**: The note assigned to an element from its place in the periodic table (checkpoint 18, Requirement 33): the period sets the register (a later period is never higher), the main-group column sets the ascending scale degree with the noble gas on the register's home degree, and the block (s, p, d, f) sets a gentle timbre; the note is quantised to the current Consonance_Scale and key. The Element_Note replaces the reference-spring pitch of the per-species voice.
- **Isotope_Step**: The downward shift applied to the Element_Note of a heavier isotope of one element, at least one Consonance_Scale degree per step up the element's isotope list, so that a heavier isotope sounds lower than a lighter one even after quantisation (preserving the behaviour of Requirement 23.2).
- **Element_Chord**: The tonal Ambient_Bed pad (checkpoint 18, Requirement 33) built from the Element_Notes of the elements present in the newest Snapshot, weighted by element abundance and capped at the four most abundant elements; it replaces the filtered-noise bed. Temperature drives its brightness and movement, not any noise density, and it ducks a few decibels while event voices sound.
- **Contact_Partner**: The second fragment a collision click now requires (checkpoint 18, Requirement 33): two bonded-atom fragments within a contact distance (derived from the covalent or van der Waals radii) whose centre-of-mass velocities change with opposing impulses between two Snapshots. A thermostat kick on an isolated atom and a Trap's own pull with no partner have no Contact_Partner and make no click.
- **Soft_Start**: The no-surprises enable behaviour (checkpoint 18, Requirement 33): audio is off and unmuted on every load (neither the master enable nor the master mute is persisted), the Toolbar Audio toggle shows its off face on every load, enabling audio fades in from silence over about 1.5 seconds, and a scene load or reset plays no sound, including no reaction cue and no texture or strum from the first Snapshots after an enable.
- **Mixer_Channel**: One Audio_Mixer channel for a single sound-producing source (checkpoint 18 follow-up, Requirement 33): the Element_Chord pad (with the per-species voices folded into it, Requirement 33.30), the bond formed notes, the bond broken notes, the collision clicks, the aggregation strum, the reaction cue, the optional noise texture, and the Tool_Channel (tablet round 1, Requirement 42). Each Mixer_Channel has its own gain (a level fader from silence to about 6 dB above its default and a mute) and an activity meter, and sits before its submix in the graph (channel gain → submix → master × Temperature_Coupling → limiter). The optional noise-texture Mixer_Channel defaults to silence.
- **Pointer_Count**: The number of the Sandbox_UI's own active canvas pointers, counted from the Pointer_Events_API pointerdown and pointerup/pointercancel events, independent of each event's `pointerType` (Requirement 28.7).
- **Gesture_Window**: The short interval after a first canvas pointer goes down (default about 200 ms, within a 150–250 ms band) during which a second pointer landing reclassifies the gesture as a Camera gesture; a Trap the first pointer began within the Gesture_Window is released with no Impulse (tablet round 1, Requirement 34).
- **Adaptive_Grid**: The Canvas_Renderer background grid whose lines are anchored in world coordinates (pm) and move exactly with Camera pan and zoom, spaced on a 1-2-5 sequence so the on-screen spacing stays within the readable band, with major and minor lines and a smooth fade between levels (tablet round 1, Requirement 35). It replaces the fixed 48-px screen-spaced grid of `rendererFrame.js`.
- **Readable_Band**: The on-screen spacing band (default 40–120 CSS px) the Adaptive_Grid keeps its minor-line spacing within by choosing the 1-2-5 Grid_Level for the current zoom.
- **Grid_Level**: One step of the 1-2-5 spacing sequence (…, 10, 20, 50, 100, 200, 500, … pm) the Adaptive_Grid draws at for the current zoom; adjacent levels fade in and out across the Readable_Band.
- **Scale_Bar**: The corner ruler the Canvas_Renderer draws with a unit-aware label (pm, Å, or nm) giving the world length of a round on-screen segment at the current zoom; view-only, updated with zoom (tablet round 1, Requirement 35).
- **Periodic_Ghost**: A periodic-boundary copy of an atom (or of a bond) the Canvas_Renderer draws in a neighbouring PBC tile (`rendererAtomPass.js`, `rendererBonds.js`). A Periodic_Ghost is view-only and never pickable.
- **Ghost_Margin**: The distance outside the simulation box edge, as a fraction of the box size (default about 10–15 %), within which Periodic_Ghosts are drawn and faded to nothing; tiles entirely beyond the Ghost_Margin are not drawn, so they cost nothing (tablet round 1, Requirement 36).
- **Zoom_Fit**: The zoom at which the whole simulation box plus the Ghost_Margin fits inside the Fit_Rect, computed from both the box's projected aspect ratio (W:H in the 2D view; the projected footprint of the W×H×D box in the 3D view, whose near face draws largest) and the Fit_Rect's aspect ratio. The limiting dimension decides it and the box is centred, so a wide box on a portrait tablet still shows whole with a margin on every side. The Zoom_Fit is the default framing of every scene; the Camera resists zooming out past it and springs back to it on release (the rubber-band), and pan is limited softly so that part of the box stays in view. The Zoom_Fit is recomputed on every canvas resize, orientation change, fullscreen toggle, header collapse, docked-panel change, and 2D/3D switch (tablet round 1, Requirement 36; plan review).
- **Fit_Rect**: The part of the canvas the Zoom_Fit frames the simulation box in: the canvas rect minus the columns of any docked Floating_Panels (Requirement 3.8), or the whole canvas when no panel is docked. The Fit_Rect's centre is the Camera's projection centre (tablet round 1, Requirement 36; plan review).
- **Place_Tool**: The scene-editing Tool that, while active, places the chosen Element_Palette element at a tapped empty-space point (at the Focal_Slab depth in 3D) through the existing addAtom input channel (tablet round 1, Requirement 37).
- **Element_Palette**: The compact element picker the Place_Tool opens, listing the elements the Physics_Kernel supports with the most recently placed elements first, optionally with a few Molecule_Stamps (tablet round 1, Requirement 37). From tablet round 3 it lists all 118 elements in the Periodic_Grid below the recent row (Requirement 48).
- **Molecule_Stamp**: An optional Element_Palette entry that stamps a small preset molecule from an existing scene template rather than a single atom; a recorded stretch item (tablet round 1, Requirement 37).
- **Erase_Tool**: The scene-editing Tool that, while active, removes a tapped atom through the existing removeAtom input channel, and on a second tap on the same molecule within the Erase_Window removes the whole molecule (the Selection model's tap-to-narrow in reverse) (tablet round 1, Requirement 37).
- **Erase_Window**: The short interval after an atom is erased during which a second tap on the same molecule removes the whole molecule rather than one atom.
- **Edit_Undo**: The undo of the last Place_Tool add or Erase_Tool erase, expressed through the existing addAtom and removeAtom input channels where feasible; otherwise deferred in the design (tablet round 1, Requirement 37).
- **Toolbar_Label**: The short text label shown under a Toolbar button's icon, on by default on a coarse Primary_Pointer, hidden by a persisted setting (tablet round 1, Requirement 38).
- **Toolbar_Handle**: The small persistent affordance the Toolbar shows while autohidden, marking where the Toolbar is, carrying the Tool_Chip, and summoning the Toolbar on a tap outside the Tool_Chip (tablet round 1, Requirement 38).
- **Interaction_Context**: One of the three labelled, visually separated Toolbar groups that hold the Tools and their controls, each with its own tint (tablet round 1, Requirement 38; plan review): **Explore** (the Explore_Tool for select and inspect, and the Fit_View camera control), **Push/pull** (the Optical_Tweezer, AFM_Tip, Force_Hand, and Slingshot), and **Build** (the Place_Tool with its Element_Palette, the Erase_Tool, and Edit_Undo). Each Tool belongs to exactly one Interaction_Context. subatomic-expansion added a fourth, **Radiation** (the Radioactive_Source and the Geiger_Counter). From tablet round 3 the Interaction_Contexts are the Tool_Groups (Requirement 45), and Fit_View moves to the View group.
- **Explore_Tool**: The Explore Interaction_Context's Tool: a tap on an atom updates the Selection (Requirement 5) and the Inspector, and a one-pointer drag pans the Camera wherever the drag begins. The Explore_Tool holds no Trap, sends no Command, and moves no atom (tablet round 1, Requirement 38; plan review).
- **Fit_View**: The Explore Interaction_Context's camera control that frames the scene at the Zoom_Fit, centred on the simulation box (tablet round 1, Requirement 38; plan review).
- **Tool_Chip**: The part of the Toolbar_Handle that, while the Toolbar is autohidden, shows the active Tool's icon in its Interaction_Context's tint, plus the Element_Palette's chosen element while the Place_Tool is active. A tap on the Tool_Chip returns to the Device_Default_Tool (tablet round 1, Requirement 38; plan review).
- **Mode_Chip**: The small view-only chip on the canvas shown exactly while an editing Tool (the Place_Tool or the Erase_Tool) is active, naming the mode, for example "Placing O" or "Erasing", so that a user never edits the scene by surprise (tablet round 1, Requirement 37; plan review).
- **Brand_Button**: The small brand/logo button at the start of the Toolbar in the sandbox that opens the About_Sheet, into which the page header collapses by default to free canvas height (tablet round 1, Requirement 39).
- **About_Sheet**: The sheet the Brand_Button opens, holding the branding and the About/menu content moved out of the collapsed header (tablet round 1, Requirement 39).
- **Panel_Grip**: The visible grip drawn on a Floating_Panel's Panel_Header so that the header reads as draggable from the design alone (tablet round 1, Requirement 40).
- **Panels_Menu**: The Toolbar or More-overflow menu that reopens closed Floating_Panels; the closed state of each panel persists (tablet round 1, Requirement 40).
- **Renderer_Readout**: The Developer_Drawer readout of the orbital-cloud renderer state: WebGPU available, lost, or absent; the renderer kind drawn; and the atom count against the fallback thresholds (tablet round 1, Requirement 41).
- **Canvas_LOD**: The Canvas-fallback level-of-detail that, above `CANVAS_SPLAT_MAX_ATOMS` atoms, draws clouds for the atoms nearest the Camera focus or the Selection and the plain glow for the rest, when the performance budget holds (tablet round 1, Requirement 41).
- **Audio_Arm**: The persisted audio preference (tablet round 1, Requirement 42): once the user has enabled audio, the next load arms audio so that the first user gesture on the page starts it with the Soft_Start fade; it does not create an AudioContext before that gesture and does not persist the live master enable or the master mute.
- **Tool_Channel**: The Audio_Mixer Mixer_Channel for the user's tool interactions (tablet round 1, Requirement 42): gentle tonal sounds for grab, tether tension, release, slingshot launch, place, and erase, so interaction sources are audible in the mixer; it reads Snapshots and UI events only and sends no Command.
- **Spawn_Popover**: The legacy Toolbar popover the `spawn` item ("Spawn atoms") opened, `#spawnPopover` in `src/index.html`: an element select, a charge select, a "+ Spawn" button, a "Browse Table" button that opens the Periodic_Picker, "+H⁺" and "+OH⁻" buttons, and an "or Shift+click the canvas" hint. Retired by Requirement 43 (tablet round 2).
- **Periodic_Picker**: The legacy full-screen periodic-table overlay titled "Spawn Element" (`src/sim/elementPicker.js`, `src/sim/elementPickerGrid.js`) that the Spawn_Popover's "Browse Table" button opened, with a search by name or symbol, greyed elements the kernel does not support, and a click that spawned an element near the canvas centre. Retired by Requirement 43 (tablet round 2).
- **Free_Point**: A canvas point inside the Fit_Rect with no drawn atom, and no Centre_Place point placed since the last drawn frame, within the pick radius of the Place_Tool's tap (tablet round 2, Requirement 43).
- **Centre_Place**: The Element_Palette control that places the armed element with the armed charge at the Free_Point nearest the Fit_Rect centre, through the Place_Tool's placement path, so that an atom can be added from the keyboard alone; it replaces the Spawn_Popover's "+ Spawn" button (tablet round 2, Requirement 43).
- **File_Size_Gate**: The complexity gate formed by the check-only clearstack line-limit checks over files after formatting: at most 150 lines for each JavaScript or CSS code file (`node scripts/spec.js code lines`, which skips test files), at most 300 lines for each test file (`node scripts/spec.js tests`), and at most 500 lines for each Markdown document outside `.kiro/` (the clearstack `docs` check). It is run at each checkpoint after the feature's tests pass, and is a flag to note during a task (tablet round 2, Requirement 19.9–19.14). Since the tablet round 2 follow-up it covers only the codebase's code, test, and documentation files: the git-ignored `.check/` scratch folder is excluded through `SPEC_IGNORE_DIRS` (Requirement 19.15–19.18).
- **Startup_Loader**: The loading screen defined in `src/index.html` with inline styles. It is shown over the page background from the first paint until Page_Ready. It holds an atom-themed figure, the Boot_Stages with their states, a line naming the stage in progress, and, after a failure, an error message with a Retry button (tablet round 2 follow-up, Requirement 44).
- **Boot_Stage**: One named step of the sandbox start-up that the Startup_Loader reports. In order: styles (the page stylesheets, the utility styles, and the web fonts), app (the page modules and the custom elements), worker (the Sim_Worker started), kernel (the Wasm_Build fetched and instantiated in the Sim_Worker), scene (the boot scene's first Snapshot mirrored), and frame (the first frame drawn). Each Boot_Stage is waiting, in progress, done, or failed (Requirement 44).
- **Stage_Timeout**: The longest time a Boot_Stage may stay the stage in progress before it counts as failed. The design sets its value (Requirement 44.17).
- **Page_Ready**: The page-ready signal: the `data-ready` attribute on the `<html>` element. It is set once per page load, when the frame Boot_Stage completes after every other Boot_Stage, and never after a failure. Tests and Playwright scripts wait on it (Requirement 44).
- **Live_Reload_Pill**: The "Updated · tap to reload" button that `src/utils/liveReload.js` shows away from localhost when the development server reports a change. The `?live=auto` and `?live=off` parameters change when it shows (`auto` reloads by itself, `off` opens no reload stream).
- **Toolbar_Group**: One labelled, tinted set of Toolbar controls that opens and closes as one accordion section (tablet round 3, Requirement 45). There are eight: the four Tool_Groups and the four Setting_Groups. Every control outside the Pinned_Controls belongs to exactly one Toolbar_Group.
- **Tool_Group**: A Toolbar_Group holding Tools and their controls, in its Interaction_Context tint: **Explore** (the Explore_Tool), **Push/pull** (the Optical_Tweezer, AFM_Tip, Force_Hand, and Slingshot), **Build** (the Place_Tool, the Erase_Tool, and Edit_Undo), and **Radiation** (the Subatomic_Switch toggle, the Radioactive_Source, the Geiger_Counter, and the Radiation_Analysis toggle of subatomic-expansion task 13.17).
- **Setting_Group**: A Toolbar_Group holding non-Tool controls: **Scene** (the Scene_Panel opener of Requirement 54, the Lab_Gallery opener, Heat, Cool, Spark, Reset, and Clear), **View** (the Projection_Toggle, the Cloud_Mode control, the Lobe_Style control, the Orbital_Colour control, the Cloud_Chamber_View toggle, Fit_View, the Toolbar_Labels setting, and the Fullscreen_Toggle), **Sound** (the Audio toggle and the Mixer_Shortcut), and **App** (the About_Sheet opener, the Developer_Drawer opener, the Hide_All_Toggle, the Panels_Menu, the Group_Mode setting, and autohide).
- **Pinned_Controls**: Pause and Step, the controls that stay on the Toolbar row at every width, outside every Toolbar_Group.
- **Group_Button**: The button that stands for a collapsed Toolbar_Group on the row, at least 44 by 44 CSS pixels. It shows the group's icon, or for a Tool_Group holding the active Tool that Tool's icon, with the group's tint and Toolbar_Label. A tap opens or closes its Group_Tray.
- **Group_Tray**: The one-row set of an open Toolbar_Group's member buttons. It shows inline in the row beside its Group_Button when the row has room, and otherwise as one row attached under the bar below its Group_Button. At most one Group_Tray is open at a time.
- **Group_Mode**: The persisted Toolbar setting `ui.toolbar.groupMode`, one of Auto_Expand (the default) and Compact.
- **Auto_Expand**: The Group_Mode in which Toolbar_Groups show their members inline on the row, expanded in the Expand_Order while the row fits, with the other groups shown as Group_Buttons.
- **Compact**: The Group_Mode in which every Toolbar_Group shows as a Group_Button at every width.
- **Expand_Order**: The order in which Auto_Expand expands Toolbar_Groups inline as the Toolbar width allows (design §39).
- **Fold_Order**: The order in which Toolbar_Groups fold into the Menu_Group when even the row of Group_Buttons does not fit: the Setting_Groups first, then the Radiation group (design §39).
- **Menu_Group**: The single Group_Button that folded Toolbar_Groups become on a narrow Toolbar, such as a phone's. Its Group_Tray shows each folded group's members directly, under that group's label. It replaces the Toolbar_Overflow "more" menu.
- **Group_Layout**: The pure layout result for a Toolbar width, a Group_Mode, and the shown controls: which Toolbar_Groups are expanded inline, collapsed, or folded into the Menu_Group. It replaces the Toolbar_Overflow's `OVERFLOW_ORDER` and `overflowKeys` (design §39).
- **Projection_Toggle**: The View group control that switches between the 2D orthographic view and the 3D view (Requirement 20.5), moved from the Developer_Drawer (tablet round 3, Requirement 46).
- **Mixer_Shortcut**: The Sound group control that opens the Developer_Drawer at its Audio_Mixer section.
- **Cloud_Chamber_View**: The display mode of subatomic-expansion Requirement 34 that draws only the particle tracks and the box outline on a near-black chamber, with the atoms hidden but still simulated. From tablet round 3 its Toolbar toggle is named "Chamber view" (Requirement 52).
- **Radiation_Analysis**: The subatomic-expansion Floating_Panel (its Requirements 44–47) with an Energy_Histogram, a Detector_Plot, and track inspection, opened from the Radiation group. It is the track analysis panel of the maintainer's feedback, specified in subatomic-expansion, not in this spec.
- **Subatomic_Layer**: The per-scene opt-in layer of subatomic-expansion under which the Physics_Kernel models each atom's protons, neutrons, and electrons, with decay and radiation. The frame-stamped `subatomic` Command switches it for the loaded scene until the next scene load (subatomic-expansion task 1.13).
- **Subatomic_Switch**: A control that turns the Subatomic_Layer on or off for the loaded scene through the `subatomic` Command. There are three: the Radiation group toggle, the Composition_Section button, and the box "Subatomic layer (this scene)" (tablet round 3, Requirement 51). The box is in the Developer_Drawer until the Scene_Panel takes it (Requirement 54).
- **Inspector**: The `#panelInspector` Floating_Panel that shows the Selection's molecule and its marked atom (Requirement 5.9).
- **Composition_Section**: The Inspector section titled "Composition" (subatomic-expansion task 1.13). It shows the selected atom's protons, neutrons, electrons, nuclide, and stability, with its composition buttons.
- **Orbital_Colour**: The colouring of the Orbitals_Mode and Combined_Mode lobes, one of Element_Colour and Phase_Colour, persisted in the `ui.view` record as `orbitalColour` (tablet round 3, Requirement 47).
- **Element_Colour**: The default Orbital_Colour. Each lobe takes its atom's Element_Hue, with the positive phase drawn in the Light_Tone and the negative phase in the Dark_Tone, and the negative phase keeps its inner rim.
- **Phase_Colour**: The Orbital_Colour of Requirements 30.15 and 31.12: the amber (+) and blue (−) phase palette, the same for every element.
- **Element_Hue**: The OKLCH hue of the colour an element's Density_Mode cloud is drawn in (`splatElementOfZ`). That colour is the page element colour for the 16 Element_Table elements, the display colour for He, Li, Be, B, and Ne, and the Jmol CPK colour of the Element_Display_Record for every other element.
- **Light_Tone**: The Element_Colour tone of the positive phase: the Element_Hue at the fixed OKLab lightness of design §41 (L = 0.86), with the chroma reduced only as far as the sRGB gamut needs.
- **Dark_Tone**: The Element_Colour tone of the negative phase: the Element_Hue at the fixed OKLab lightness of design §41 (L = 0.62), with the chroma reduced only as far as the sRGB gamut needs.
- **Element_Display_Record**: One row of `src/data/elementsAll.js` (subatomic-expansion task 11.7): the atomic number Z, the symbol, the IUPAC name, the Jmol colour, and the covalent radius.
- **Kernel_Element**: An element with a Physics_Kernel element row: the 16 Element_Table elements and He, Li, Be, B, and Ne, 21 in all.
- **Unsupported_Fallback**: The stand-in physics of an element that is not a Kernel_Element (subatomic-expansion Requirement 4): neon's Lennard-Jones parameters, Coulomb when charged, no bonds, and an illustrative size.
- **Inert_Stand_In**: An atom of an element that is not a Kernel_Element, placed with the Unsupported_Fallback and labelled "inert stand-in (illustrative)" in the Element_Palette and the Inspector (tablet round 3, Requirement 48).
- **Periodic_Grid**: The Element_Palette's table of all 118 elements: 18 group columns by 7 period rows, with the lanthanides (Z 57–71) and the actinides (Z 89–103) in two rows below the main table.
- **Magnified_Row**: The one-row strip of 44 px cells that the Element_Palette shows for the Periodic_Grid row under a touch when the Periodic_Grid cells are smaller than 44 by 44 CSS pixels.
- **Element_Detail_Line**: The Element_Palette line that names the armed element, its Placement_Default with the half-life where it is radioactive, and whether it is a Kernel_Element or an Inert_Stand_In.
- **Placement_Default**: The nuclide the Element_Palette places for an element when no isotope is chosen, recorded per Z in the Element_Display_Records by subatomic-expansion (its Requirement 43, task 13.7). The rule is the most abundant isotope, else the longest-lived bound ground state with a measured half-life and decay energy, else the kernel's natural nuclide (subatomic-expansion task 11.3). For oganesson it gives ²⁹⁴Og.
- **Half_Life_Badge**: The small mark on a Periodic_Grid cell whose Placement_Default is radioactive. The half-life itself is in the cell's accessible name and in the Element_Detail_Line.
- **Z_Placement**: The input channel of subatomic-expansion (its Requirement 41, task 13.3) that adds one atom by proton count Z, an optional neutron count N, and a net charge, and derives its composition at add time: the `wasm_add_atom_z` export, the Sim_Worker `addAtomZ` Command, and the Commands_File `addAtom` entry. The Element_Palette uses it for every element outside the 16 Element_Table elements (tablet round 3, Requirement 49).
- **Drawn_Configuration**: What the Splat_Renderer draws for one atom in one frame, apart from its position and its weights: its drawn charge states, the lobe keys and phase signs of each state, the order of its lobe instances, its atom frame and hybrid set, and its Canvas_LOD membership (tablet round 3, Requirement 50).
- **Charge_Hysteresis**: The band of partial charge around the charge an atom first drew at, with a half-width of 0.03 e by default (design §43). While the partial charge stays in the band, the atom's Drawn_Configuration changes at most once and never returns to a configuration it has left.
- **Rate_HUD**: The `<sim-hud>` overlay at the canvas's bottom-right corner (task 24.7). It shows the KernelConfig preset, the Sim_Worker's measured steps per second, the render frames per second, and the kernel frame, refreshed every 250 ms.
- **Kernel_Frame**: One Physics_Kernel frame: 6 BAOAB substeps of 0.25 fs (`N_SUB` and `DT` in `wasm-kernel/src/physics/types.rs`), so 1.5 fs of simulated time. Commands apply at frame boundaries, and the Commands_File stamps them by frame.
- **Sim_Speed**: The Sim_Worker's speed setting: the Kernel_Frames it runs per wall-clock second, divided by 60. At 1× it runs 60 frames, 90 fs of simulated time, per second. At max it runs as fast as the kernel goes. The page sends it with the `speed` Command and reads it back from the Snapshot as `SimState.simSpeed`, with Infinity for max (tablet round 3 additions).
- **Sim_Time_Rate**: The simulated time per wall-clock second: the Sim_Worker's measured steps per second (`SimState.simStepsPerSec`, from the Snapshot) times 1.5 fs.
- **Bath_Temperature**: The thermostat target in kelvin that the Physics_Kernel uses (`State.bath_temp`, subatomic-expansion's Bath_Target). It is the scene's bath at load, the temperature of the last `bath` Command, or a scene thermal pulse's temperature during the pulse's window. From Snapshot layout version 3 the Snapshot carries it (`H.BATH_T`, subatomic-expansion Requirement 63), and the page mirrors it as `SimState.kernelBathTemp` (design §45). The page's `SimState.bathTemp` and `SimState.targetBathTemp` are the control values the page last sent or loaded, not the Bath_Temperature.
- **Thermostat**: The Langevin friction of the integrator's O step, γ in fs⁻¹, set by the `gamma` Command. At γ = 0 the thermostat is off and the run conserves energy.
- **Scene_Readout**: The compact labelled readout beside the Scale_Bar that shows the Bath_Temperature, the Sim_Speed, and the Sim_Time_Rate, in a collapsed and an expanded state. A tap on it opens the Scene_Panel (tablet round 3 additions, Requirement 53).
- **Readout_Slot**: One of the two places the Scene_Readout may take: **Beside**, right of the Scale_Bar's widest box and level with its bottom edge, and **Above**, over the Scale_Bar and aligned with its left edge (design §45).
- **Readout_Obstacle**: A box the Scene_Readout must not overlap: the Orientation_Gizmo, the Scale_Bar's widest box, the Rate_HUD, the Toolbar and the Toolbar_Handle, the Mode_Chip, the focal-depth gauge, and the Cloud_Chamber_View legend while it shows.
- **Scene_Panel**: The Floating_Panel with the `panel-id` `scene` that holds the scene controls moved out of the Developer_Drawer, the Scene_Facts, and the Reset scene action (tablet round 3 additions, Requirement 54).
- **Scene_Facts**: The Scene_Panel's read-only lines: the scene id and Layman_Title, the KernelConfig preset name, the layout seed, the box size with its periodicity, and the isotropic confinement where the scene has one.
- **Speed_Ceiling**: The Sim_Speed the user chose: 0.25×, 0.5×, 1×, 2×, 4×, 8×, 16×, or max. It is 1× on every load. Auto_Speed never goes above it.
- **Auto_Speed**: The optional governor that lowers and raises the Sim_Speed between the Speed_Floor and the Speed_Ceiling, from the render rate and the Sim_Worker's measured steps per second (tablet round 3 additions, Requirement 55).
- **Governed_Speed**: The Sim_Speed that Auto_Speed has set, always a Speed_Ladder level.
- **Speed_Ladder**: The Governed_Speed levels, each about √2 times the one below: 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6, 8, 11, and 16 times, then max.
- **Speed_Floor**: 0.25×, the lowest Governed_Speed.
- **Display_Rate**: The display's refresh rate as the page estimates it from the requestAnimationFrame timestamps, never below 60 Hz (design §47).
- **Governor_Window**: One 500 ms sample for Auto_Speed: the render frames per second over the window, the Display_Rate, the measured steps per second from the newest Snapshot, and whether the simulation is paused, held by a Slingshot aim, or on a hidden page.
- **Render_Lag**: A Governor_Window whose render rate is below 85 % of the Display_Rate.
- **Worker_Lag**: A Governor_Window, at a finite Governed_Speed, whose measured steps per second are below 90 % of the 60 × Governed_Speed steps per second asked for.
- **Headroom**: A Governor_Window whose render rate is at least 95 % of the Display_Rate and, at a finite Governed_Speed, whose measured steps per second are at least 97 % of those asked for.
- **Failed_Level**: A Speed_Ladder level that Auto_Speed raised to and then lowered from within 10 s. Auto_Speed does not raise to it again until the next Governor_Reset.
- **Render_Bound**: The latch Auto_Speed sets when lowering the Governed_Speed for Render_Lag did not raise the render rate. While it is set, Render_Lag lowers nothing.
- **Governor_Reset**: An event after which Auto_Speed clears its Failed_Levels and its Render_Bound latch: a scene load, reset, or clear; a Speed_Ceiling change; Auto_Speed turned on; a projection, Cloud_Mode, or renderer-kind change; a canvas resize; or an atom count 10 % or more away from the count at the last Governor_Reset.

## Requirements

### Requirement 1: Canvas-First Shell

**User Story:** As a drop-in tablet user, I want the simulation canvas to fill the view with controls floating over the canvas, so that I interact with atoms directly instead of reading a developer dashboard.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL render the simulation canvas as the primary surface that fills the available viewport below the header.
2. THE Sandbox_UI SHALL place every control over the canvas as a Toolbar or a Floating_Panel rather than in fixed left and right columns.
3. THE Sandbox_UI SHALL remove the Antigravity Spec button and the architecture modal that the button opens.
4. THE Sandbox_UI SHALL remove the Gaussian Splat PoC badge from the header.
5. WHILE a render frame takes longer than the Snapshot interval, THE Canvas_Renderer SHALL skip the missed Snapshots and SHALL NOT reduce the Sim_Worker steps per second.
6. WHEN the viewport is resized, THE Sandbox_UI SHALL resize the canvas to the new viewport within one animation frame.

### Requirement 2: Movable Autohiding Toolbar

**User Story:** As a tablet user, I want a primary toolbar I can move and that gets out of the way, so that the canvas stays unobstructed while I play.

#### Acceptance Criteria

1. THE Toolbar SHALL dock at the top edge of the canvas by default.
2. WHEN the user drags the Toolbar, THE Toolbar SHALL move to the drag position and SHALL stay within the canvas bounds.
3. WHERE autohide is enabled, WHEN no pointer input reaches the canvas for the idle interval, THE Toolbar SHALL hide.
4. WHILE the Toolbar is hidden, WHEN a pointer event reaches the canvas, THE Toolbar SHALL reappear.
5. WHILE Reduced_Motion is active, THE Toolbar SHALL appear and disappear without a motion transition.
6. THE Sandbox_UI SHALL persist the Toolbar position and the autohide setting in local storage and SHALL restore both on the next load.

### Requirement 3: Three-State Floating Panels

**User Story:** As a user, I want each panel to shrink to a header bar, open as a small window, or dock to one side, and I want to hide every panel at once, so that I can show, hide, and move things out of the way to watch reactions.

#### Acceptance Criteria

1. THE Floating_Panel SHALL have exactly three Panel_States: `bar`, `window`, and `docked`.
2. WHEN the user activates a Floating_Panel's state control, THE Floating_Panel SHALL advance to the next Panel_State in the order `bar` → `window` → `docked` → `bar`.
3. WHILE a Floating_Panel is in the `bar` state, THE Floating_Panel SHALL show only the Panel_Header.
4. WHILE a Floating_Panel is in the `window` or `docked` state and content exceeds the panel height, THE Floating_Panel SHALL scroll content within the panel.
5. WHEN the user drags a Floating_Panel by the Panel_Header, THE Floating_Panel SHALL move to the drag position and SHALL stay within the canvas bounds.
6. THE Sandbox_UI SHALL persist each Floating_Panel's Panel_State, position, dock side, and window height in local storage and SHALL restore them on the next load.
7. WHILE a Floating_Panel is in the `window` state, THE Floating_Panel SHALL fit its height to its content, up to 40 % of the panel layer height.
8. WHILE a Floating_Panel is in the `docked` state, THE Floating_Panel SHALL pin to the left or right edge of the canvas and SHALL fill the available height below the Toolbar.
9. WHEN a Floating_Panel enters the `docked` state, THE Floating_Panel SHALL dock to the canvas edge nearer the panel's centre.
10. WHEN the user drags a docked Floating_Panel by the Panel_Header past the drag threshold, THE Floating_Panel SHALL change to the `window` state and SHALL follow the drag.
11. WHEN the user presses a button inside the Panel_Header, THE Floating_Panel SHALL activate that button and SHALL start no drag.
12. WHERE window resizing is provided, WHEN the user drags the resize grip of a Floating_Panel in the `window` state, THE Floating_Panel SHALL set the window height within the panel layer bounds.
13. WHEN the Sandbox_UI restores a persisted panel record whose Panel_State is the retired `collapsed` or `tall` value, THE Sandbox_UI SHALL restore `collapsed` as `bar` and `tall` as `window` and SHALL keep the stored position.
14. WHILE the Floating_Panels are shown, WHEN the user activates the Hide_All_Toggle, THE Sandbox_UI SHALL hide every Floating_Panel and the Developer_Drawer.
15. WHILE the Floating_Panels are hidden by the Hide_All_Toggle, WHEN the user activates the Hide_All_Toggle, THE Sandbox_UI SHALL show every Floating_Panel in its previous Panel_State and position and SHALL reopen the Developer_Drawer when the Developer_Drawer was open before hiding.
16. THE Sandbox_UI SHALL offer the Hide_All_Toggle as a Toolbar control and as the `H` key while keyboard focus is outside a text field.

### Requirement 4: Tool Set and Tool Selection

**User Story:** As a drop-in user, I want a small set of obvious tools by default, so that I am not overwhelmed and advanced controls stay out of the way.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL present the Default_Tools in the default view: Optical_Tweezer grab, AFM_Tip, Force_Hand, Slingshot, the Lab_Gallery opener, a spawn control, a temperature control, the Spark control, the Audio toggle, pause and step, and reset and clear.
2. THE Sandbox_UI SHALL place controls not in the Default_Tools in the Developer_Drawer.
3. WHEN the user selects a Tool, THE Sandbox_UI SHALL make that Tool the active Tool and SHALL deactivate the previously active Tool.
4. WHEN the Sandbox_UI loads with no persisted Tool, THE Sandbox_UI SHALL set the Device_Default_Tool (Requirement 28) as the active Tool.
5. THE Sandbox_UI SHALL show which Tool is active.

### Requirement 5: Selection Model

**User Story:** As a user, I want tapping to select a whole molecule and then a single atom, so that tools act on exactly what I mean.

#### Acceptance Criteria

1. WHEN the user taps an atom without dragging and no Selection contains that atom, THE Selection SHALL become the molecule containing that atom, with that atom marked.
2. WHEN the user taps an atom without dragging and the Selection already contains that atom's molecule, THE Selection SHALL narrow to that single atom.
3. WHEN the user taps empty space without dragging, THE Selection SHALL become empty.
4. WHILE the Selection is non-empty, THE Sandbox_UI SHALL show the selected molecule information and the marked atom information together in the Inspector.
5. WHILE a whole molecule is selected, a Tool action SHALL act on the whole molecule.
6. WHILE a single atom is selected, a Tool action SHALL act on that atom.
7. WHILE a whole molecule is selected, THE Canvas_Renderer SHALL draw the selection highlight around the selected molecule and SHALL mark the marked atom.
8. WHILE a single atom is selected, THE Canvas_Renderer SHALL draw the selection highlight around that atom.
9. WHEN the Selection changes, THE Sandbox_UI SHALL update the Inspector to the new Selection within one animation frame.

### Requirement 6: Real-Time Grab Trap

**User Story:** As a user, I want to grab an atom and feel it jitter and resist, so that dragging and throwing feel physical rather than scripted.

#### Acceptance Criteria

1. WHEN the user begins a drag on an atom with the Optical_Tweezer or AFM_Tip active, THE Sandbox_UI SHALL send a Trap_Command that attaches a Trap to that atom with the active Tool's Force_Cap.
2. WHILE a Trap is attached, THE Physics_Kernel SHALL apply the force F = −k·(x_atom − x_target) to the trapped atom, limited in magnitude to the Force_Cap, where x_target is the pointer position in simulation coordinates.
3. WHILE a Trap is attached, THE Physics_Kernel SHALL keep the trapped atom under the thermostat so that the trapped atom jitters thermally and so that work done by wiggling the Trap is drained by the thermostat.
4. WHEN the user releases a Trap, THE Sandbox_UI SHALL send a Trap_Command that clears the Trap, and THE Physics_Kernel SHALL keep the atom's current velocity.
5. WHILE more than one pointer is active, THE Sandbox_UI SHALL maintain one independent Trap per pointer.
6. WHEN two pointers trap two atoms of one molecule and move apart, THE Physics_Kernel SHALL apply each Trap independently so that the molecule is pulled apart.
7. WHILE the Selection is a whole molecule and the user drags it, THE Sandbox_UI SHALL send a Trap that acts on the molecule's centre of mass and SHALL distribute the force across the molecule's atoms in proportion to mass.
8. THE Sandbox_UI SHALL move no atom position directly and SHALL change atom positions only through Commands applied by the Physics_Kernel.
9. THE Sandbox_UI SHALL receive canvas pointer input from mouse, pen, and touch through the Pointer_Events_API.
10. WHEN the user drags an atom with the primary button of a mouse, with a pen, or with a touch along the same path, THE Sandbox_UI SHALL send the same sequence of Trap_Commands.

### Requirement 7: AFM Tip Tool

**User Story:** As a curious user, I want a stronger tool that can tear atoms off a molecule, so that I can break bonds on purpose.

#### Acceptance Criteria

1. THE Optical_Tweezer Force_Cap SHALL be on the order of piconewtons and SHALL be too weak to rupture a covalent bond.
2. WHERE the AFM_Tip is the active Tool, THE AFM_Tip Force_Cap SHALL be on the order of nanonewtons and SHALL be able to rupture a covalent bond.
3. THE design document SHALL cite a source for the covalent rupture force range used to set the AFM_Tip Force_Cap, or SHALL mark the value pending a source.
4. WHEN the user drags a single atom of a molecule with the AFM_Tip active and past the rupture force, THE Physics_Kernel SHALL let the bond break through the existing bond dynamics.
5. THE Sandbox_UI SHALL present the Optical_Tweezer tool description stating that a real optical trap cannot drag a molecule against thermal motion, so the Optical_Tweezer pull is deliberately small.

### Requirement 8: Slingshot

**User Story:** As a user, I want to pull back and launch an atom like a molecular beam, so that I can aim collisions with a known energy.

#### Acceptance Criteria

1. WHEN the user long-presses an atom or the Selection with the Slingshot active, or with any grab Tool active WHERE the Primary_Pointer is coarse, THE Slingshot SHALL enter aim mode.
2. WHILE the Slingshot is in aim mode, THE Sim_Worker SHALL pause the simulation so that no frame advances.
3. WHILE the Slingshot is in aim mode, THE Slingshot SHALL map the pull-back vector to a fire direction and a Kick_Energy.
4. WHILE the Slingshot is in aim mode, THE Energy_Readout SHALL show the current Kick_Energy in kilojoules per mole next to the relevant bond energies and reaction barriers.
5. WHEN the user releases the Slingshot, THE Sandbox_UI SHALL send an Impulse_Command to each targeted atom that applies the aimed Kick_Energy.
6. WHEN the user releases or cancels the Slingshot, THE Sim_Worker SHALL restore the run state (running or paused) and the simulation speed that were in effect before aim mode began.
7. WHILE the Slingshot is the active Tool, WHEN the user presses an atom or the Selection and drags past the drag threshold, THE Slingshot SHALL enter aim mode without waiting for a long press.
8. WHERE the pointer is a mouse, WHEN the user drags an atom or the Selection with the secondary mouse button, THE Slingshot SHALL enter aim mode.
9. WHEN a press on an atom stays within the Long_Press_Slop for the long-press time and a long press enters aim mode under the active Tool and Primary_Pointer (criterion 1), THE Slingshot SHALL enter aim mode for mouse, pen, and touch input alike.
10. WHEN the user releases the Slingshot, THE Sandbox_UI SHALL send the Impulse_Commands before restoring the run state, so that the Impulse applies at the first frame that runs after the aim.

### Requirement 9: Camera Gestures

**User Story:** As a user, I want dragging empty space to move the camera, so that panning and zooming never fight with grabbing atoms.

#### Acceptance Criteria

1. WHEN the user begins a drag on empty space, THE Camera SHALL pan.
2. WHEN the user performs a two-pointer pinch on empty space, THE Camera SHALL zoom.
3. WHERE the view is 3D, WHEN the user performs the focal-depth gesture, THE Camera SHALL move the focal depth.
4. WHILE a drag began on an atom, THE Sandbox_UI SHALL treat the drag as a Trap or Slingshot and SHALL NOT move the Camera.
5. WHILE a drag began on empty space, THE Sandbox_UI SHALL treat the drag as a Camera gesture and SHALL NOT create a Trap.

### Requirement 10: Energy Readouts

**User Story:** As a learner, I want to see how much energy I am putting in, so that I can relate my pushes to bond energies.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL accumulate the External_Work done by every Trap and Impulse since the last scene load and SHALL report the External_Work in the Observables.
2. THE Energy_Readout SHALL show the current External_Work in kilojoules per mole, read from the latest Snapshot.
3. WHEN a scene is loaded or cleared, THE Physics_Kernel SHALL reset the External_Work to zero.
4. THE Energy_Readout SHALL read every displayed value from Snapshots and SHALL call no Physics_Kernel function on the main thread.

### Requirement 11: Time-Scale and Finger-Speed Mapping

**User Story:** As a user, I want a casual swipe to inject a sensible amount of energy, so that flicking an atom does not create plasma.

#### Acceptance Criteria

1. THE design document SHALL define the Finger_Speed_Map from pointer speed on the canvas to injected atom velocity, together with the Time_Scale it is derived from.
2. THE Sandbox_UI SHALL limit the atom velocity injected by any pointer gesture to the Speed_Cap.
3. WHEN a pointer gesture would map to an atom velocity above the Speed_Cap, THE Sandbox_UI SHALL clamp the injected velocity to the Speed_Cap.
4. THE design document SHALL state the Speed_Cap value and the reasoning that keeps casual swipes below plasma-level energies.

### Requirement 12: Kernel-Owned Trap and Impulse Input Channels

**User Story:** As a maintainer, I want all interaction to reach the kernel as frame-stamped commands, so that the kernel stays the single source of truth and sessions replay exactly.

#### Acceptance Criteria

1. THE Physics_Kernel SHALL provide a Trap input channel that sets, updates, and clears a Trap on one atom with a spring constant, a Force_Cap, and a target position.
2. THE Physics_Kernel SHALL provide an Impulse input channel that applies one velocity impulse to one atom.
3. THE Command_Channel SHALL carry the Trap_Command and the Impulse_Command as frame-stamped Commands addressed by atom id.
4. WHEN the Sandbox_UI applies a Trap or an Impulse, THE Sandbox_UI SHALL send the corresponding Command to the Sim_Worker and SHALL NOT change atom positions or velocities on the main thread.
5. WHEN a Trap_Command or an Impulse_Command carries the frame stamp f, THE Sim_Worker SHALL apply the Command at the start of frame f, as the CLI_Harness applies the same Command at frame f.
6. THE CLI_Harness Commands_File parser SHALL accept the Trap and Impulse command types in addition to the existing command types.
7. THE Trap input channel SHALL accept an optional damping coefficient and an optional target velocity, and WHILE neither is supplied THE Physics_Kernel SHALL apply the undamped capped spring force exactly as before, so that a run with no damping input keeps every trajectory, the Golden_Test output, and the start-of-feature state hashes byte-identical.

### Requirement 13: Determinism, Parity, and Backward Compatibility

**User Story:** As a maintainer, I want the input channels to leave all validated physics untouched and to replay identically everywhere, so that the UI rework cannot silently change results.

#### Acceptance Criteria

1. WHILE no Trap, Impulse, or Slingshot input is applied, THE Physics_Kernel SHALL produce the same final state hash and standard output for every Scene_Catalog scene, preset, seed, and frame count as the Physics_Kernel produced at the start of this feature.
2. THE Golden_Test SHALL pass against the golden files recorded before this feature, with preset `legacy-40a8639`.
3. THE Start_Hash_Test SHALL pass for every recorded scene × preset cell.
4. FOR ALL scenes, seeds, presets, frame counts, and a given Commands_File of Trap and Impulse Commands, the Wasm_Build final state hash SHALL be bitwise equal to the CLI_Harness final state hash for the same inputs.
5. THE Parity_Harness SHALL drive the Sim_Worker path for a Commands_File that contains Trap and Impulse Commands and SHALL compare its final state hash with the CLI_Harness.
6. THE QAS test suite SHALL include a replay test that runs one recorded session of Trap and Impulse Commands through the CLI_Harness and the Sim_Worker and SHALL assert their final state hashes are equal.

### Requirement 14: Lab Gallery

**User Story:** As an educator, I want a visual experiment picker with plain-language names, so that a student can find an experiment without reading formulas.

#### Acceptance Criteria

1. THE Lab_Gallery SHALL present the Experiment_Catalog as category-grouped cards, each card showing the experiment's Layman_Title, chemical formula, and icon.
2. WHERE an experiment has a Layman_Title, THE Lab_Gallery SHALL show the Layman_Title as the card title and the chemical formula as a subtitle.
3. THE Lab_Gallery SHALL provide a text search over experiment name, formula, and tags, and SHALL provide tag filters.
4. WHEN the user selects an experiment card, THE Lab_Gallery SHALL load that experiment's scene through the Sim_Worker by Scene_Catalog id and SHALL close the Lab_Gallery.
5. THE Lab_Gallery SHALL list every Experiment_Catalog entry that the current Lab drawer lists.

### Requirement 15: Developer Drawer

**User Story:** As a developer, I want the advanced kernel controls collected in one drawer, so that the default view stays simple while the tools remain available.

#### Acceptance Criteria

1. THE Developer_Drawer SHALL contain the quark and nucleon view, the Morse-well and electronegativity view, the KernelConfig preset selector, the raw physics sliders, the single-step control, the plane-alignment toggle, and the temperature and total-energy chart with raw statistics.
2. THE Sandbox_UI SHALL keep the atom and molecule Inspector, the reaction log, and the live species list in the default view.
3. WHILE the Developer_Drawer is closed, THE Sandbox_UI SHALL hide every control listed in the Developer_Drawer.
4. WHEN the user opens or closes the Developer_Drawer, THE Sandbox_UI SHALL show or hide the Developer_Drawer without reloading the scene.
5. THE Developer_Drawer controls SHALL send Commands and read Snapshots through the same Command_Channel and Snapshot path as the rest of the Sandbox_UI.

### Requirement 16: Icon Unification

**User Story:** As a user, I want consistent, legible icons, so that the interface looks coherent across devices.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL render every toolbar and control glyph through the Icon_Set.
2. WHEN a new glyph is needed, THE QAS repository SHALL add the Lucide icon to the `src/icons.json` build input rather than embed an emoji or inline SVG in a component.
3. THE Sandbox_UI SHALL replace the emoji glyphs on the Default_Tools controls with Icon_Set icons.
4. WHERE a Default_Tools glyph is not expressed by a single Lucide icon, THE QAS repository SHALL build a composite icon by combining Lucide glyphs into a small custom SVG generated alongside `src/icons.json` by `scripts/build-icons.js`.
5. THE composite icons SHALL keep Lucide's stroke style, and THE QAS repository SHALL attribute them under Lucide's ISC licence in `THIRD_PARTY_NOTICES.md`.
6. THE QAS test suite SHALL include a test that every composite icon is generated and resolves through the Icon_Set.

### Requirement 17: Accessibility

**User Story:** As a user with accessibility needs, I want large touch targets, keyboard operation, reduced motion, and silence by default, so that the sandbox is usable for me.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL give every Toolbar and Default_Tools control a touch target of at least 44 by 44 CSS pixels.
2. THE Sandbox_UI SHALL make every Toolbar and Default_Tools control operable by keyboard, including focusing the control and activating the control.
3. WHILE Reduced_Motion is active, THE Sandbox_UI SHALL omit non-essential motion transitions.
4. THE Audio_Engine SHALL be off by default and SHALL produce no sound until the user enables audio.
5. THE Sandbox_UI SHALL give each interactive control an accessible name.

### Requirement 18: Performance Budgets

**User Story:** As a user on a tablet, I want the sandbox to stay smooth, so that interaction feels immediate.

#### Acceptance Criteria

1. THE design document SHALL define the Reference_Device, viewport, and scenes used to measure every Performance_Budget.
2. WHILE rendering the reference scene of about 200 atoms on the Reference_Device, THE Canvas_Renderer SHALL sustain at least 60 render frames per second.
3. WHILE rendering the heavy reference scene of about 400 atoms on the Reference_Device, THE Canvas_Renderer SHALL sustain at least 30 render frames per second.
4. WHILE a render frame is deliberately slowed, THE Sim_Worker SHALL keep its steps per second unchanged within the measurement tolerance.
5. WHEN the user starts a Trap, Slingshot, or Selection gesture, THE Sandbox_UI SHALL reflect the gesture within one animation frame of the pointer event.
6. THE performance harness SHALL measure the render frame rate, the simulation isolation, and the interaction latency and SHALL report each against its Performance_Budget.

### Requirement 19: Conventions and Test Workflow

**User Story:** As a maintainer, I want the rework to follow the project rules and existing test commands, so that the next session starts from a clean, verified state.

#### Acceptance Criteria

1. THE JavaScript and CSS files added or changed by this feature SHALL pass the check-only scopes `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports`, including the 150-line code-file limit and the `#` import-alias rule, with worker-scope files using relative imports.
2. THE component behaviour added by this feature SHALL be covered by tests that run through `node scripts/test.js node` and `node scripts/test.js browser`.
3. THE work SHALL neither start nor stop the development server on `http://localhost:6342`.
4. WHEN a Sandbox_UI module needs helper logic beyond 150 lines, THE QAS repository SHALL split the logic into additional modules under the existing component or `src/sim/` layout rather than exceed the file limit.
5. WHEN formatting with the project's prettier and eslint configuration brings a JavaScript or CSS file added or changed by this feature past 150 lines, THE QAS repository SHALL split that file into modules of at most 150 lines that keep the file's exports and behaviour.
6. THE work SHALL check the file rules from a task through the check-only spec.js scopes only, because `node scripts/spec.js all` rewrites files across the repository.
7. WHEN the Phase 1 follow-up implementation tasks are complete, THE work SHALL commit Phase 1 and the follow-ups to the branch `physics-platform-buildout` in logical commits that stage explicit paths, and SHALL push the branch without force.
8. THE work SHALL leave the maintainer's own changes in `src/components/atoms/app-button/` uncommitted unless formatting changed those files, and SHALL report any formatting change to those files.
9. THE File_Size_Gate SHALL limit each JavaScript or CSS code file to 150 lines (`node scripts/spec.js code lines`), each test file to 300 lines (`node scripts/spec.js tests`), and each Markdown document outside `.kiro/` to 500 lines (the clearstack `docs` check), counted after formatting.
10. WHILE a task is in progress, WHEN a file the task adds or changes exceeds its File_Size_Gate limit, THE work SHALL record that file and its line count as a flag in the task report and SHALL continue the task.
11. WHEN a checkpoint runs, THE work SHALL run the File_Size_Gate and the `node scripts/spec.js imports` scope over the files changed since the previous checkpoint after the feature's node and browser tests pass.
12. IF a file changed since the previous checkpoint exceeds its File_Size_Gate limit at a checkpoint, THEN THE work SHALL decompose that file into files within the limit that keep its exports and behaviour, and SHALL re-run the tests, before the checkpoint commits.
13. IF the File_Size_Gate reports a file that no change since the previous checkpoint touched, THEN THE work SHALL list that file in the checkpoint report and SHALL leave that file unchanged.
14. THE work SHALL meet the file limits of criteria 1, 4, and 5 at each checkpoint under criteria 11 and 12, rather than as a condition for finishing each task (tablet round 2 timing amendment).
15. THE File_Size_Gate SHALL check only the code files, test files, and Markdown documents of the QAS codebase, and SHALL exclude scratch output (tablet round 2 follow-up scope amendment to criterion 9).
16. THE File_Size_Gate SHALL exclude the git-ignored `.check/` scratch folder through the clearstack `SPEC_IGNORE_DIRS` setting in the tracked `.env`, so that the `code lines`, `tests`, and `imports` scopes and the docs line check all skip that folder.
17. IF a git-ignored folder that `SPEC_IGNORE_DIRS` does not list holds files of a type the File_Size_Gate checks, THEN THE work SHALL add that folder to `SPEC_IGNORE_DIRS`, because clearstack does not read `.gitignore`.
18. WHEN the File_Size_Gate scope changes, THE design document SHALL record the violation count of each check before and after the change.

### Requirement 20: Focal-Slab 3D View (Phase 2)

**User Story:** As a user, I want to explore the simulation like a microscope slide, so that I can focus on one depth and see the rest softly behind it.

#### Acceptance Criteria

1. THE Camera SHALL provide a Focal_Slab defined by a focal depth and a slab thickness.
2. WHILE the 3D view is active, THE Canvas_Renderer SHALL draw atoms inside the Focal_Slab sharp and SHALL draw atoms outside the Focal_Slab blurred and dimmed with increasing depth distance.
3. WHILE the 3D view is active, a Tool SHALL act only on atoms inside the Focal_Slab.
4. WHEN the user scrolls, drags the focal control, or pinches the focal gesture, THE Camera SHALL move the Focal_Slab depth.
5. THE Sandbox_UI SHALL keep a 2D orthographic view as a selectable mode, equivalent to a thin Focal_Slab viewed straight on.
6. WHEN the user switches between the 2D orthographic view and the 3D view, THE Sandbox_UI SHALL keep the current Selection and the loaded scene.

### Requirement 21: Orbital Splat Renderer (Phase 2)

**User Story:** As a learner, I want atoms drawn as orbital clouds rather than flat circles, so that the visualization is both engaging and closer to how electrons are distributed.

#### Acceptance Criteria

1. WHERE the browser supports WebGPU, THE Splat_Renderer SHALL draw each atom as a Gaussian splat cloud sampled from an illustrative valence-orbital density built from the atom's quantum numbers.
2. WHERE the browser does not support WebGPU, THE Sandbox_UI SHALL fall back to the Canvas_Renderer orbital drawing.
3. THE Splat_Renderer SHALL map an atom's partial charge to the cloud size and colour.
4. WHILE two atoms are bonded, THE Splat_Renderer SHALL blend the two atoms' densities across the bond.
5. THE Sandbox_UI SHALL label the orbital visualization as illustrative, because the Physics_Kernel is classical and carries no electrons.
6. THE Splat_Renderer SHALL read atom positions, charges, and bonds from Snapshots and SHALL call no Physics_Kernel function on the main thread.
7. WHILE rendering the reference scenes on the Reference_Device, THE Splat_Renderer SHALL meet the same render-frame-rate Performance_Budgets as the Canvas_Renderer or SHALL fall back to the Canvas_Renderer.

### Requirement 22: Locality and Zoom (Phase 2)

**User Story:** As a user, I want to zoom into a region and have only that region drawn, so that large scenes stay responsive.

#### Acceptance Criteria

1. WHEN the user zooms in 2D or 3D, THE Camera SHALL change the visible scale about the gesture focus.
2. WHILE a locality region is set, THE Canvas_Renderer SHALL draw only atoms within the region of interest around the Camera focus.
3. WHEN the user changes the zoom or the locality region, THE Sandbox_UI SHALL keep the simulation state unchanged.

### Requirement 23: Audio Layer (Phase 3)

**User Story:** As a curious user, I want to optionally hear the molecules, so that motion and bonding become audible without becoming a cacophony, while silence stays the default.

#### Acceptance Criteria

1. THE Audio_Engine SHALL be off by default, SHALL start producing sound only after the user enables audio, and SHALL present a clear master control for enabling and disabling audio.
2. WHILE audio is enabled, THE Audio_Engine SHALL synthesize a per-species voice whose pitch is the species' vibrational frequency scaled into the audible range, so that a heavier isotope sounds lower, and SHALL keep the per-species voice subtle.
3. WHEN a bond forms or breaks while audio is enabled, THE Audio_Engine SHALL play a note whose pitch comes from the bond type and vibrational frequency and whose loudness comes from the bond energy.
4. WHEN two atoms collide while audio is enabled, THE Audio_Engine SHALL play a click whose loudness comes from the impact speed.
5. THE Audio_Engine SHALL provide a master mute and a master volume control.
6. THE Audio_Engine SHALL derive every sound from Snapshots and SHALL call no Physics_Kernel function on the main thread.
7. THE design document SHALL record which audio layers are built in minimal form by this spec (the Audio_Mixer, spatial panning, the temperature-driven Ambient_Bed, and the reaction cue) and which remain deferred.
8. WHILE audio is enabled, THE Audio_Engine SHALL aggregate the Snapshot bond and collision events per frame and per spatial region through Event_Aggregation before synthesizing sound.
9. WHILE the aggregated event rate is at or above the Event_Aggregation rate threshold, THE Audio_Engine SHALL play the events as one textured sound rather than one sound per event.
10. THE Audio_Engine SHALL play at most Voice_Budget concurrent event voices, and WHEN more events than available voices arrive, THE Audio_Engine SHALL steal voices by priority, keeping the voices of higher event energy and of greater proximity to the Camera focus or the Selection.
11. WHILE audio is enabled, THE Audio_Engine SHALL quantise every event pitch to the current Consonance_Scale, so that simultaneous notes harmonise.
12. THE Audio_Mixer SHALL let the user choose the Consonance_Scale key or mode.
13. THE Master_Bus SHALL apply a compressor or limiter that caps the output level at the limiter ceiling for every input.
14. WHILE the aggregated event density increases, THE Audio_Engine SHALL scale the summed event loudness sub-linearly in the event count (for example by a √N or log N law), so that many simultaneous events do not grow louder in proportion to their number.
15. WHILE audio is enabled, THE Audio_Engine SHALL drive the Ambient_Bed density and brightness from the newest Snapshot's bath or kinetic temperature.
16. THE Audio_Engine SHALL set the master or ambient level from the Snapshot temperature on a perceptual curve through Temperature_Coupling, so that the level is quiet near 0 K, rises with temperature, is non-decreasing in temperature, and is capped at the Temperature_Coupling ceiling.
17. WHILE audio is enabled, THE Audio_Engine SHALL pan each event by its screen x position and SHALL attenuate each event by its distance from the Camera focus, by the Focal_Slab, and by the locality region, so that out-of-focus events are quieter, and SHALL give the selected molecule a gentle loudness emphasis.
18. WHEN a net exothermic burst (a reaction-heat spike) occurs while audio is enabled, THE Audio_Engine SHALL play a distinct reaction cue, rate-limited so that repeated bursts do not stack.
19. THE Audio_Mixer SHALL provide the master, ambience, events, and collisions levels, the Consonance_Scale choice, the Temperature_Coupling on/off control, and a Calm_Preset, and WHILE Reduced_Motion is active THE Audio_Engine SHALL leave audio off and unchanged.

### Requirement 24: Trap Visualization (Phase 1 follow-up)

**User Story:** As a user, I want to see the pull of my grab, so that I can tell how hard the tool is pulling and how much energy I am adding.

#### Acceptance Criteria

1. WHILE a single-atom Trap is attached, THE Canvas_Renderer SHALL draw a Tether from the trapped atom to the Trap target.
2. WHILE a molecule Trap is attached, THE Canvas_Renderer SHALL draw a Tether from the trapped molecule's centre of mass to the Trap target.
3. THE Canvas_Renderer SHALL colour each Tether by the Tool that set the Trap.
4. WHILE a Trap is attached, THE Canvas_Renderer SHALL increase the Tether thickness and glow with the Trap force as a fraction of the Force_Cap, reaching the maximum thickness and glow at the Force_Cap.
5. WHILE a Trap is attached, THE Sandbox_UI SHALL show next to the Trap target the current Trap force, in piconewtons below 1 nN and in nanonewtons at or above 1 nN.
6. WHILE a Trap is attached, THE Sandbox_UI SHALL show next to the Trap target the External_Work added since the grab began, in kilojoules per mole.
7. THE Canvas_Renderer SHALL draw the Tether and the force readout in both the 2D orthographic view and the 3D perspective view.
8. THE Canvas_Renderer SHALL derive the Tether and the force readout from Snapshots and the held Trap parameters and SHALL send no Command.
9. WHILE any grab Tool (Optical_Tweezer, AFM_Tip, or Force_Hand) holds a Trap, THE Canvas_Renderer SHALL draw the Tether, the force-field hint, and the force and work readouts for that Trap.
10. WHILE a Trap is attached, THE Canvas_Renderer SHALL draw a force-field hint around the grab point whose scale follows the Trap force as a fraction of the Force_Cap.
11. WHERE the Trap was set by the Force_Hand, THE Canvas_Renderer SHALL draw the Tether and the force-field hint in a distinct "impossible force" style different from the Optical_Tweezer and AFM_Tip styles.
12. THE Canvas_Renderer SHALL draw the Tether, the force-field hint, and the readouts legibly at both the tablet and the desktop reference viewport sizes.

### Requirement 25: Fullscreen Toggle (Phase 1 follow-up)

**User Story:** As a tablet or desktop user, I want one button for fullscreen, so that the canvas can use the whole screen.

#### Acceptance Criteria

1. WHERE the browser supports the Fullscreen API or its WebKit-prefixed form, THE Toolbar SHALL show the Fullscreen_Toggle.
2. IF the browser supports neither the Fullscreen API nor its WebKit-prefixed form, THEN THE Toolbar SHALL omit the Fullscreen_Toggle.
3. WHILE the page is not in fullscreen, WHEN the user activates the Fullscreen_Toggle, THE Sandbox_UI SHALL request fullscreen for the page.
4. WHILE the page is in fullscreen, WHEN the user activates the Fullscreen_Toggle, THE Sandbox_UI SHALL exit fullscreen.
5. WHILE the page is not in fullscreen, THE Fullscreen_Toggle SHALL show the Lucide `maximize` icon and the accessible name "Enter fullscreen".
6. WHILE the page is in fullscreen, THE Fullscreen_Toggle SHALL show the Lucide `minimize` icon and the accessible name "Exit fullscreen".
7. THE Fullscreen_Toggle SHALL be focusable by keyboard and SHALL activate on Enter and Space.
8. WHEN the page enters or exits fullscreen by any means, including the Escape key, THE Sandbox_UI SHALL resize the canvas within one animation frame and SHALL update the Fullscreen_Toggle icon and accessible name.
9. IF a fullscreen request is rejected, THEN THE Sandbox_UI SHALL keep the current view, SHALL keep the Fullscreen_Toggle in its not-fullscreen face, and SHALL log a warning.

### Requirement 26: Paused Display (Phase 1 follow-up)

**User Story:** As a learner, I want a paused simulation to hold still, so that I can read the values of one frozen moment.

#### Acceptance Criteria

1. WHILE the simulation is paused, THE Sim_Worker SHALL advance no frame and SHALL keep the published frame number constant.
2. WHILE the simulation is paused, THE Sandbox_UI SHALL show every per-atom and per-molecule readout, including the temperature labels, as a value derived from the last Snapshot that stays constant across render frames.
3. WHEN the user steps one frame while the simulation is paused, THE Sim_Worker SHALL advance exactly one frame, and THE Sandbox_UI SHALL update the readouts once from that frame's Snapshot.
4. WHILE the simulation is paused, THE Sandbox_UI SHALL keep Camera pan and zoom available and SHALL keep every readout value unchanged when the Camera moves.
### Requirement 27: Force Hand (Phase 1 follow-up)

**User Story:** As a sandbox user, I want a tool that drags an atom or molecule almost exactly with my pointer regardless of the physics, so that I can forcibly move and tear things apart, because destruction is one aspect of a sandbox.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL present the Force_Hand as a sandbox force and SHALL NOT present the Force_Hand as a physical instrument.
2. WHEN the user drags a single atom with the Force_Hand active, THE Sandbox_UI SHALL send a Trap_Command that attaches a Trap tracking the pointer with the Force_Hand spring constant, the Force_Hand damping coefficient, and the Force_Hand Force_Cap, so that the atom follows the pointer nearly 1:1.
3. WHILE the Selection is a whole molecule and the user drags it with the Force_Hand active, THE Sandbox_UI SHALL send a group Trap that moves the molecule's centre of mass with the Force_Hand spring, damping, and Force_Cap.
4. WHILE a Force_Hand Trap is attached, THE Physics_Kernel SHALL apply the force F = −k·(x − x_target) − c·(v − v_target) to the trapped atom or centre of mass, limited in magnitude to the Force_Hand Force_Cap.
5. THE Force_Hand Force_Cap SHALL be on the order of tens of nanonewtons or more, large enough to rupture covalent bonds and pull molecules apart.
6. THE Force_Hand spring constant SHALL keep ω·DT below the integrator stability limit for the lightest supported atom (hydrogen, 1 u), where ω = √(k/m).
7. THE Force_Hand damping coefficient SHALL be near critical damping for the Force_Hand spring.
8. THE Physics_Kernel SHALL include the damping term in the External_Work accumulation, so that External_Work counts F·dx including the work done by the damping force.

### Requirement 28: Device-Dependent Default Tool (Phase 1 follow-up)

**User Story:** As a user, I want the default tool to match my device, so that a desktop click-and-drag aims the Slingshot and a tablet touch-drag moves things 1:1 without an unintuitive tap-and-hold.

#### Acceptance Criteria

1. WHERE the Primary_Pointer is fine (`matchMedia('(pointer: fine)')` matches), THE Sandbox_UI SHALL set the Slingshot as the Device_Default_Tool.
2. WHERE the Primary_Pointer is coarse, THE Sandbox_UI SHALL set the Force_Hand as the Device_Default_Tool.
3. WHILE the Slingshot is the active Tool, WHEN the user drags an atom, THE Slingshot SHALL enter aim mode and release SHALL fire.
4. WHILE the Force_Hand is the active Tool, WHEN the user drags an atom, THE Force_Hand SHALL move the atom with the pointer.
5. WHERE the Primary_Pointer is coarse, WHEN the user long-presses an atom, THE Slingshot SHALL enter aim mode.
6. WHEN a persisted `ui.tool` value exists, THE Sandbox_UI SHALL use the persisted Tool and SHALL override the Device_Default_Tool.
7. THE Sandbox_UI SHALL derive the Device_Default_Tool from the Primary_Pointer granularity once, and SHALL NOT branch Tool behaviour on the per-event pointerType; event handling SHALL stay uniform under the Pointer_Events_API.

### Requirement 29: Toolbar Overflow (Phase 1 follow-up)

**User Story:** As a user on a narrow viewport, I want extra toolbar controls to collapse into an overflow control, so that the toolbar never wraps onto the panels at a 768 px viewport and stays usable on a phone.

#### Acceptance Criteria

1. WHILE the Toolbar's controls would exceed the available Toolbar width, THE Toolbar SHALL move the controls that do not fit into a Toolbar_Overflow.
2. WHEN the user activates the Toolbar_Overflow control, THE Toolbar SHALL show the overflowed controls.
3. WHILE the viewport is 768 CSS pixels wide, THE Toolbar SHALL keep its controls on one row within the canvas width and SHALL NOT wrap onto the Floating_Panels.
4. WHILE the viewport is phone-sized, THE Toolbar SHALL keep every control reachable through the row and the Toolbar_Overflow.
5. THE Toolbar_Overflow control and the controls it holds SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.

### Requirement 30: Orbital Rendering Rework (Phase 2 follow-up)

**User Story:** As a learner, I want the atom clouds drawn as smooth orbital and electron-density shapes fitted from the wave function, so that they read as electron clouds rather than a grainy dot sample.

#### Acceptance Criteria

1. THE Orbital_Fit_Builder SHALL write the Orbital_Fits data module from the Slater radial functions and the real spherical harmonics already in `src/sim/splat/slaterRules.js` and `src/sim/splat/orbitalSampling.js`.
2. WHEN the Orbital_Fit_Builder runs, THE Orbital_Fit_Builder SHALL fit, for each Element_Table element and each occupied valence orbital (s, p_x, p_y, p_z, and the d set where occupied) and each hybrid (sp, sp², sp³), the orbital density |ψ|² with between 4 and 16 anisotropic 3D Gaussians, each carrying a weight, a mean, and a covariance, by least squares or expectation-maximisation on a dense grid or sample set.
3. WHEN the Orbital_Fit_Builder fits an orbital, THE Orbital_Fit_Builder SHALL record that orbital's fit error as a normalised L2 or KL measure and SHALL keep the fit error at or below the Orbital_Fit_Bound.
4. WHEN the Orbital_Fit_Builder runs, THE Orbital_Fit_Builder SHALL fit each Element_Table element's spherically averaged total valence density as a few concentric isotropic Gaussians for Density_Mode, with the core shown faintly or omitted as designed.
5. THE Orbital_Fits data module SHALL be deterministic across builds and SHALL be committed to the repository.
6. THE QAS test suite SHALL include a node test that verifies the Orbital_Fit_Bound, the normalisation of each fitted density to its electron count, and the symmetry of the p and hybrid lobe fits.
7. THE Splat_Renderer SHALL draw each fitted Gaussian as an anisotropic 3D Gaussian projected to a 2D ellipse by the projection Σ' = J·W·Σ·Wᵀ·Jᵀ.
8. THE Splat_Renderer SHALL composite the projected Gaussians in back-to-front order or by weighted order-independent blending.
9. WHEN the Splat_Renderer draws an atom, THE Splat_Renderer SHALL transform that atom's fitted Gaussians by the atom's orientation frame.
10. THE Splat_Renderer SHALL drive each cloud's size and colour from the atom's partial charge, as Requirement 21.3 requires.
11. THE Splat_Renderer SHALL keep the Focal_Slab defocus (`slabFactor`), the locality culling about the view locality centre (`view.center`), the illustrative label, the Canvas_Renderer fallback, and the device-loss fallback of the Phase 2 renderer.
12. WHILE rendering the reference scene of about 200 atoms on the Reference_Device with WebGPU, THE Splat_Renderer SHALL sustain at least 60 render frames per second.
13. WHEN the atom count exceeds the measured Canvas-fallback threshold, THE Sandbox_UI SHALL fall back to the Canvas_Renderer orbital drawing.
14. THE Cloud_Mode SHALL default to Orbitals_Mode.
15. WHILE Orbitals_Mode is active, THE Splat_Renderer SHALL draw each valence orbital as lobes built from its fitted Gaussians and SHALL colour the orbital phase in two colours for the positive and negative sign.
16. WHILE Orbitals_Mode is active and an atom is bonded, THE Splat_Renderer SHALL draw hybrid orbitals selected from the bond-order graph and the atom's coordination, orienting the lobes by the bond vectors and the VSEPR geometry: sp³ for oxygen in H₂O with two bonding and two lone-pair lobes, sp³ for nitrogen in NH₃ and carbon in CH₄, and sp² or sp where the bond order marks a multiple bond.
17. WHILE Orbitals_Mode is active and an atom is unbonded, THE Splat_Renderer SHALL draw the atom's valence orbitals in a fixed lab frame, or the spherical average for a closed-shell atom.
18. WHILE Orbitals_Mode is active, THE Splat_Renderer SHALL draw a bond's σ overlap as the meeting of the two atoms' hybrid lobes rather than as a drawn bond stick.
19. WHILE Orbitals_Mode is active, THE Sandbox_UI SHALL show the label "Orbitals: illustrative (classical kernel)".
20. WHILE Density_Mode is active, THE Splat_Renderer SHALL draw each atom's smooth, near-spherical valence density from the fitted total valence density.
21. WHILE Density_Mode is active, THE Splat_Renderer SHALL sum the bonded atoms' fitted densities as a promolecule so that bonded atoms merge into shared density, with an optional bond-region enhancement proportional to bond order.
22. WHILE Density_Mode is active, THE Splat_Renderer SHALL draw the density smoothly, so that no sample graininess is visible.
23. WHILE Density_Mode is active, THE Sandbox_UI SHALL show the label "Electron density: illustrative (classical kernel)".
24. THE Sandbox_UI SHALL present a Density / Orbitals switch where the render toggles live and SHALL persist the Cloud_Mode in the `ui.view` record.
25. WHILE the Splat_Renderer draws clouds, THE Canvas_Renderer SHALL limit atom-body drawing to the symbols and labels and a thin outline on the selected atom and on the marked atom of a molecule selection.
26. WHILE the Splat_Renderer draws clouds, THE Canvas_Renderer SHALL draw the Selection, the Tether, the Slingshot aim overlay, and the other overlays on top of the clouds.
27. THE Orbital_Gallery SHALL render a contact sheet of the single atoms H, C, N, O, F, Na, Cl, and Ar and the molecules H₂, H₂O, NH₃, CH₄, HF, NaCl, O₂, and N₂ in both Cloud_Modes at two zoom levels for maintainer review.

### Requirement 31: Orbital Visual Clarity (Phase 2 follow-up)

**User Story:** As a learner comparing atoms side by side, I want the orbital lobes to read as 3D isosurfaces, diffuse clouds to stay visible and comparable, and clear colours, labels, and orientation, so that I can tell what I am looking at and compare atoms at one zoom.

#### Acceptance Criteria

1. WHILE Orbitals_Mode or Combined_Mode is active, THE Splat_Renderer SHALL render each lobe from that lobe's full fitted multi-Gaussian mixture rather than from a single moment-matched Gaussian.
2. WHILE Orbitals_Mode or Combined_Mode is active, THE Splat_Renderer SHALL form each lobe silhouette by thresholding the lobe's projected column density at the Orbitals_Mode iso level.
3. WHILE Orbitals_Mode or Combined_Mode is active, THE Splat_Renderer SHALL shade each lobe with a surface normal derived from the column-density gradient, a key light, and a rim light, so that the lobe reads as a three-dimensional surface and the lobe orientation is visible.
4. WHILE Orbitals_Mode or Combined_Mode is active, THE Splat_Renderer SHALL draw the positive and negative phase colours on the shaded lobes.
5. WHERE the active renderer is the Canvas_Renderer fallback, THE Sandbox_UI SHALL draw each lobe as a per-lobe-type silhouette derived from the fit, rotated and scaled to the lobe's orientation and size.
6. WHILE rendering the reference scene of about 200 atoms on the Reference_Device with WebGPU, THE Splat_Renderer SHALL sustain at least 60 render frames per second while drawing the teardrop lobes.
7. THE Splat_Renderer SHALL apply a display mapping that keeps each atom's cloud extent legible regardless of the atom's absolute peak density.
8. WHILE a diffuse atom and a compact atom are drawn at the same zoom, THE Splat_Renderer SHALL draw the diffuse atom's cloud silhouette larger than the compact atom's cloud silhouette in proportion to their valence mean radii, so that sodium's 3s cloud reads larger than fluorine's.
9. THE Splat_Renderer SHALL encode each atom's absolute density in the cloud brightness or saturation while keeping the cloud extent legible.
10. WHERE the Size_Reference is enabled, THE Sandbox_UI SHALL draw each atom's Size_Reference at the atom's valence mean radius or maximum radial density.
11. THE Sandbox_UI SHALL state the display mapping in the illustrative label tooltip.
12. THE Splat_Renderer SHALL draw the positive and negative phases in a colour-blind-safe palette whose two phases differ in both hue and luminance on the WebGPU path and on the Canvas_Renderer path.
13. WHERE positive and negative phase regions overlap, THE Splat_Renderer SHALL keep the two phases distinguishable with a second cue on the negative phase, an outline or hatching, rather than blending the two phases into a single mixed tint.
14. THE Splat_Renderer SHALL draw each lobe edge at a luminance contrast of at least 3:1 against the dark canvas background.
15. WHILE the Splat_Renderer draws clouds, THE Canvas_Renderer SHALL draw a Nucleus_Marker at each atom's nucleus on top of the clouds.
16. WHILE the Splat_Renderer draws clouds, THE Canvas_Renderer SHALL keep each element label legible at every zoom and SHALL draw a leader line from the label to its atom where the label would otherwise overlap a cloud.
17. WHERE per-lobe labels are enabled and the zoom is at or above the per-lobe-label zoom threshold, THE Sandbox_UI SHALL draw a descriptive label on each lobe of the selected atom in Orbitals_Mode and Combined_Mode.
18. WHILE the 3D view is active, THE Sandbox_UI SHALL draw an Orientation_Gizmo showing the x, y, and z camera axes in a corner of the canvas.
19. WHILE Orbitals_Mode or Combined_Mode is active and an atom is selected, THE Splat_Renderer SHALL hint the selected atom's lobe principal axis or nodal plane.
20. THE Cloud_Mode SHALL include a third mode, Combined_Mode, that draws the total valence density as a translucent backdrop with the Orbitals_Mode lobe silhouettes drawn on top.
21. THE Cloud_Mode SHALL default to Combined_Mode, updating Requirement 30.14.
22. THE Sandbox_UI SHALL persist the Cloud_Mode as one of Orbitals_Mode, Density_Mode, or Combined_Mode in the `ui.view` record.
23. IF a persisted Cloud_Mode value is none of Orbitals_Mode, Density_Mode, or Combined_Mode, THEN THE Sandbox_UI SHALL restore the default Cloud_Mode.
24. THE Developer_Drawer SHALL offer the three Cloud_Modes as radios.
25. THE Toolbar Cloud_Mode control SHALL cycle the three Cloud_Modes.
26. WHILE Combined_Mode is active, THE Sandbox_UI SHALL show a combined illustrative label naming both the density and the orbital lobes.
27. THE Orbital_Gallery SHALL render its contact sheet in Orbitals_Mode, Density_Mode, and Combined_Mode.
28. THE Orbital_Gallery SHALL render a size-comparison row of the single atoms H, C, N, O, F, Na, Cl, and Ar at one zoom.
### Requirement 32: Textbook Lobe Style (Phase 2 follow-up, checkpoint 24 feedback)

**User Story:** As a learner, I want to choose between the faithful measured orbital lobes and the classic textbook teardrop shape, so that I can see either the shape the model actually computes or the shape chemistry textbooks draw.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL provide a Lobe_Style setting with exactly two values, Faithful_Lobe and Textbook_Lobe.
2. THE Lobe_Style SHALL default to Faithful_Lobe, the measured |ψ|² egg lobes drawn from the full fitted Gaussian mixture (Requirement 31).
3. WHILE the Lobe_Style is Textbook_Lobe, THE Splat_Renderer SHALL draw each orbital or hybrid lobe from its angular part |Y(θ,φ)|² times a smooth radial envelope peaked at the orbital's valence mean radius ⟨r⟩.
4. WHILE the Lobe_Style is Textbook_Lobe, THE Splat_Renderer SHALL size each lobe so that the lobe extent matches the drawing element's valence extent, as the Faithful_Lobe style does.
5. WHILE the Lobe_Style is Textbook_Lobe and a hybrid lobe is drawn, THE Splat_Renderer SHALL use the hybrid's angular combination of the valence s and p orbitals for the lobe's angular part.
6. THE Textbook_Lobe silhouette SHALL be cusped toward the nucleus and bulbous away from it, so that its width at 75 % of its length from the nucleus exceeds its width at 25 % of its length, which is the opposite asymmetry of the Faithful_Lobe egg.
7. THE Orbital_Fit_Builder SHALL fit the Textbook_Lobe angular-envelope silhouettes with the same Gaussian-fitting pipeline (`scripts/orbitals/`) into a second committed fit set, or the Splat_Renderer SHALL draw them from an analytic polar-shape silhouette, keeping each fit at or below the Orbital_Fit_Bound where the Gaussian-fitting pipeline is used.
8. WHILE the Lobe_Style is Textbook_Lobe, THE Sandbox_UI SHALL show a label naming the textbook shape as illustrative, for example "Orbitals (textbook shape): illustrative".
9. THE Lobe_Style SHALL apply in Orbitals_Mode and Combined_Mode and SHALL NOT change Density_Mode.
10. THE Sandbox_UI SHALL place the Lobe_Style switch next to the Cloud_Mode radios in the Developer_Drawer.
11. THE Sandbox_UI SHALL persist the Lobe_Style in the `ui.view` record as `lobeStyle`.
12. IF a persisted `lobeStyle` value is neither Faithful_Lobe nor Textbook_Lobe, THEN THE Sandbox_UI SHALL restore the default Lobe_Style.
13. THE Splat_Renderer SHALL draw both Lobe_Styles on the WebGPU path and on the Canvas_Renderer fallback.
14. WHILE rendering the reference scenes on the Reference_Device, THE Splat_Renderer SHALL meet the same render-frame-rate Performance_Budgets in the Textbook_Lobe style as in the Faithful_Lobe style, or SHALL fall back to the Canvas_Renderer.
15. THE Orbital_Gallery SHALL render the Lobe_Style variant, so that the Faithful_Lobe and Textbook_Lobe shapes can be compared.
### Requirement 33: Audio Tone Rework (Phase 3 follow-up, checkpoint 18 feedback)

**User Story:** As a listener, I want the bond notes kept, the ocean-like noise wash replaced with tones patterned after the periodic table, the collision clicks honest and audible, and audio to start muted with no surprises, so that the soundscape reads as music rather than a cacophony.

#### Acceptance Criteria

1. THE Audio_Engine SHALL keep the bond form and break notes unchanged in timbre, pitch mapping, and loudness law (Requirement 23.3), and the audio tone rework SHALL leave the bond notes untouched.
2. THE Audio_Engine SHALL omit broadband noise, whether white or band-passed, from the default soundscape.
3. WHILE audio is enabled, THE Audio_Engine SHALL render the Ambient_Bed as an Element_Chord pad built from the Element_Notes of the elements present in the newest Snapshot, weighted by element abundance and limited to the four most abundant elements.
4. WHILE audio is enabled, THE Audio_Engine SHALL drive the Element_Chord brightness and movement rate from the newest Snapshot temperature through the Temperature_Coupling curve of Requirement 23.16, and SHALL NOT drive any noise density from the temperature.
5. WHILE event voices sound, THE Audio_Engine SHALL duck the Element_Chord pad by the Element_Chord duck depth so that the pad sits under the events.
6. WHEN the simulation is paused or audio is disabled, THE Audio_Engine SHALL fade the Element_Chord pad to silence.
7. THE Element_Chord pad SHALL produce byte-identical output across repeated offline renders of the same Snapshot sequence.
8. WHILE the aggregated event rate is at or above the Event_Aggregation rate threshold, THE Audio_Engine SHALL play the bin as a short strum or roll of quantised Consonance_Scale notes drawn from that bin's elements, superseding the noise grain of Requirement 23.9.
9. THE Audio_Engine SHALL set the Event_Aggregation rate threshold so that a knallgas-ignition burst aggregates into strums rather than holding every event voice busy for seconds.
10. THE Audio_Engine SHALL assign each element an Element_Note derived from the element's period and periodic-table group, quantised to the current Consonance_Scale and key.
11. THE Element_Note mapping SHALL place a later-period element's register no higher than an earlier-period element's register.
12. THE Element_Note mapping SHALL assign, within one period, a non-decreasing Element_Note from the leftmost group to the noble gas, and SHALL place the noble gas on the home degree of that period's register.
13. THE Element_Note mapping SHALL select each Element_Note's timbre from the element's block: a sine for the s-block, a low-passed triangle for the p-block, a soft FM bell for the d-block, and a softer bell for the f-block.
14. THE Element_Note mapping SHALL map every d-block or f-block element to the single d/f column, −9 semitones from the register home, which sits between group 2 (−10) and group 13 (−8), so that the chromatic target stays non-decreasing left to right across a period that includes the d and f blocks.
15. WHERE two isotopes of one element differ in mass, THE Audio_Engine SHALL place the heavier isotope at least one Consonance_Scale degree below the lighter isotope through the Isotope_Step.
16. THE Audio_Engine SHALL pitch the per-species voice and the Element_Chord notes from the Element_Note, superseding the vibrational-reference-spring pitch of Requirement 23.2 while preserving Requirement 23.2's heavier-isotope-sounds-lower behaviour.
17. WHEN two fragments within the Contact_Partner contact distance change centre-of-mass velocity with opposing impulses between two Snapshots while audio is enabled, THE Audio_Engine SHALL play a collision click whose loudness comes from the impact speed (Requirement 23.4).
18. IF a fragment's velocity changes with no Contact_Partner, including a thermostat kick on an isolated atom and a Trap's own pull, THEN THE Audio_Engine SHALL NOT play a collision click.
19. THE Audio_Engine SHALL give a collision click a short transient timbre crisper than and distinct from the bond notes.
20. THE Audio_Engine SHALL play collision clicks from a collision Voice_Budget of four voices separate from the eight note voices, so that note voices never steal collision-click voices.
21. THE Audio_Engine SHALL compute a bond event's position as the minimum-image midpoint of the two bonded atoms across the periodic boundary.
22. THE Audio_Engine SHALL remain off on every load and SHALL NOT persist the master enable.
23. THE Audio_Engine SHALL NOT persist the master mute, so that audio is unmuted on every load.
24. WHEN the user enables audio, THE Audio_Engine SHALL fade in from silence over the Soft_Start interval of about 1.5 seconds.
25. WHEN a scene loads or resets, THE Audio_Engine SHALL play no sound, including no reaction cue and no texture or strum from the first Snapshots after an enable.
26. THE Toolbar Audio toggle SHALL show its off face on every load.
27. THE audioClips diagnostic SHALL re-render the knallgas-ignition, water-liquid-ambience, and Force_Hand bond-break clips and their Calm variants.
28. THE audioClips diagnostic SHALL render a periodic-table-tour clip that plays the Element_Notes of H, He, Li, C, N, O, F, Ne, Na, Mg, Al, Si, P, S, Cl, and Ar in order, one note each.
29. THE Audio_Mixer SHALL give each sound-producing source its own Mixer_Channel: the Element_Chord pad, the bond formed notes, the bond broken notes, the collision clicks, the aggregation strum, the reaction cue, and the optional noise texture.
30. WHERE the per-species voices remain a sound source separate from the Element_Chord pad after the Element_Note rework, THE Audio_Mixer SHALL give the per-species voices their own Mixer_Channel, and otherwise THE Audio_Mixer SHALL fold the per-species voices into the Element_Chord pad Mixer_Channel.
31. THE optional noise-texture Mixer_Channel SHALL default to a level of zero, so that the default audio graph produces no broadband noise (Requirement 33.2).
32. THE Audio_Mixer SHALL give each Mixer_Channel a level fader spanning silence to about 6 dB above the channel's default level and a mute toggle.
33. WHILE the Audio_Mixer drawer section is open, THE Audio_Mixer SHALL show a per-Mixer_Channel activity indicator from an AnalyserNode on that channel's gain, refreshed at most once per render frame.
34. WHILE the Audio_Mixer drawer section is closed, THE Audio_Mixer SHALL stop refreshing the per-Mixer_Channel activity indicators.
35. WHEN the user changes a Mixer_Channel level or mute, THE Audio_Engine SHALL apply the change within one render frame without rebuilding the audio graph.
36. WHILE the Calm_Preset is active, THE Audio_Mixer SHALL cap each Mixer_Channel level and SHALL NOT raise any Mixer_Channel level above its default level.
37. WHEN the user activates the Reset mix control, THE Audio_Mixer SHALL restore every Mixer_Channel to its default level.
38. THE Audio_Mixer SHALL persist the per-Mixer_Channel levels in the `ui.audio` record, and SHALL leave the master enable, the master mute, and the per-Mixer_Channel mutes unpersisted (Requirements 33.22, 33.23).
39. WHEN a stored `ui.audio` record holds the four-fader layout, THE Audio_Mixer SHALL migrate it to the per-Mixer_Channel levels, mapping the master level to the master, the ambience level to the Element_Chord pad Mixer_Channel (the per-species voices are folded into the pad, Requirement 33.30, so there is no per-species Mixer_Channel), the events level to the bond formed, bond broken, and aggregation strum Mixer_Channels, and the collisions level to the collision-clicks Mixer_Channel, and SHALL set the reaction-cue Mixer_Channel to its default level.
40. THE Audio_Mixer SHALL give every Mixer_Channel control the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.
41. WHILE the viewport is a tablet reference viewport in portrait or landscape, THE Audio_Mixer SHALL keep the mixer section usable, with every Mixer_Channel control reachable and operable.

### Requirement 34: Touch Gesture Arbitration (tablet round 1)

**User Story:** As a tablet user, I want two fingers to always move the camera and one finger to interact or pan, so that interacting, editing, and looking around stop fighting each other.

#### Acceptance Criteria

1. WHILE the Pointer_Count is two or more, THE Sandbox_UI SHALL treat the gesture as a Camera gesture (pinch-zoom about the midpoint, two-finger pan, or the focal-depth gesture), whatever lies under the pointers, and SHALL send no Command for that gesture.
2. WHEN one pointer goes down on an atom and no second pointer is down, THE Sandbox_UI SHALL run the active Tool's interaction for that pointer.
3. WHEN one pointer goes down on empty space and no second pointer is down, THE Sandbox_UI SHALL pan the Camera.
4. IF a second pointer goes down within the Gesture_Window of the first pointer, THEN THE Sandbox_UI SHALL release any Trap the first pointer began, SHALL apply no Impulse for that release, and SHALL make the gesture a Camera gesture.
5. WHERE the first pointer has held an atom past the Gesture_Window and a second pointer goes down on an atom, THE Sandbox_UI SHALL keep both single-atom Traps, so that two fingers pull a molecule apart; this changes the entry condition of Requirement 6.6.
6. IF a second pointer goes down on an atom when the first pointer has not held an atom past the Gesture_Window, THEN THE Sandbox_UI SHALL make the gesture a Camera gesture.
7. THE Sandbox_UI SHALL leave the desktop mouse interactions of Requirements 6, 8, and 9 unchanged.
8. THE Sandbox_UI SHALL derive the arbitration from the Pointer_Count and the Gesture_Window timing and SHALL NOT branch the arbitration on the per-event `pointerType`, keeping the uniform Pointer_Events_API handling of Requirement 28.7.
9. THE design document SHALL state the Gesture_Window default and its 150–250 ms band.

### Requirement 35: Adaptive Grid and Scale Ruler (tablet round 1)

**User Story:** As a user looking around the scene, I want a grid that stays put under pan and zoom and a ruler that shows the scale, so that I can judge sizes and distances like a microscope reticle.

#### Acceptance Criteria

1. THE Canvas_Renderer SHALL anchor the Adaptive_Grid lines in world coordinates (pm) through the drawn view transform, so that the grid moves exactly with Camera pan and zoom.
2. THE Canvas_Renderer SHALL space the Adaptive_Grid lines on a 1-2-5 sequence and SHALL choose the Grid_Level for the current zoom so that the on-screen minor-line spacing stays within the Readable_Band.
3. THE Canvas_Renderer SHALL draw the Adaptive_Grid with major and minor lines and SHALL fade smoothly between adjacent Grid_Levels as the zoom crosses the Readable_Band.
4. THE Canvas_Renderer SHALL draw the Scale_Bar in a canvas corner with a unit-aware label in picometres, ångström, or nanometres.
5. WHEN the Camera zoom changes, THE Canvas_Renderer SHALL update the Scale_Bar length and label so that the label states the world length of the drawn segment at the new zoom.
6. THE Canvas_Renderer SHALL draw the Adaptive_Grid and the Scale_Bar in the 2D orthographic view and in the 3D Focal_Slab view, drawing them at the Focal_Slab depth in the 3D view.
7. THE Adaptive_Grid and the Scale_Bar SHALL be view-only and SHALL send no Command.
8. THE design document SHALL state the Readable_Band default spacing and the unit thresholds between picometres, ångström, and nanometres.

### Requirement 36: Periodic Stage Clarity and Cost (tablet round 1)

**User Story:** As a user zooming out, I want the simulation box drawn clearly, framed whole for my screen's shape with a little room around it, and the periodic copies faded away, so that I can tell what I am looking at and the renderer does not pay for eight copies of the scene.

#### Acceptance Criteria

1. THE Canvas_Renderer SHALL draw the simulation box boundary clearly.
2. THE Canvas_Renderer SHALL fade each Periodic_Ghost by its distance outside the box edge, reaching full transparency at the Ghost_Margin.
3. THE Canvas_Renderer SHALL draw only the Periodic_Ghosts within the Ghost_Margin and SHALL draw no ghost copies for tiles entirely beyond the Ghost_Margin.
4. THE Sandbox_UI SHALL keep every Periodic_Ghost non-pickable, so that picking and every gesture act only on the primary atoms.
5. WHILE the user zooms out past the Zoom_Fit, THE Camera SHALL resist the further zoom-out and SHALL spring back to the Zoom_Fit when the gesture is released.
6. WHILE the user pans past the soft pan limit, THE Camera SHALL resist the further pan and SHALL spring back within the limit when the gesture is released.
7. THE Canvas_Renderer SHALL fade and cull the wrap-edge ghost bonds consistently with the Periodic_Ghost atoms.
8. WHEN the user loads a scene from the Lab_Gallery or resets the scene, THE Camera SHALL frame the scene at the Zoom_Fit, centred on the simulation box in the Fit_Rect.
9. THE design document SHALL state the Ghost_Margin default and the Zoom_Fit framing rule.
10. THE Camera SHALL compute the Zoom_Fit from both the simulation box's projected aspect ratio (W:H in the 2D view, and the projected footprint of the W×H×D box in the 3D view) and the Fit_Rect's aspect ratio, taking the limiting dimension, so that the box plus the Ghost_Margin lies inside the Fit_Rect on both axes and meets the Fit_Rect's edges on the limiting axis.
11. WHILE the Camera is at the Zoom_Fit, THE Camera SHALL centre the simulation box in the Fit_Rect with at least the Ghost_Margin between the box and every Fit_Rect edge, so that a wide box on a portrait canvas shows whole with a margin on every side.
12. WHEN the canvas is resized, the device orientation changes, fullscreen is entered or exited, the page header collapses or expands, a Floating_Panel docks or leaves its dock, or the view switches between 2D and 3D, THE Camera SHALL recompute the Fit_Rect and the Zoom_Fit within one animation frame.
13. WHEN the Zoom_Fit is recomputed and the Camera was at or further out than the previous Zoom_Fit, THE Camera SHALL frame the scene at the new Zoom_Fit, centred on the simulation box.
14. WHEN the Zoom_Fit is recomputed and the Camera was closer in than the previous Zoom_Fit, THE Camera SHALL keep the user's drawn scale and the world point at the Fit_Rect centre, and SHALL frame the scene at the new Zoom_Fit instead if that drawn scale is further out than the new Zoom_Fit.
15. THE Camera SHALL place the soft pan limit so that part of the simulation box stays inside the Fit_Rect at every zoom from the Zoom_Fit inward.
16. WHEN the page loads, THE Camera SHALL restore a persisted Camera with its zoom clamped to no further out than the Zoom_Fit and its pan clamped to the soft pan limit, or SHALL frame the scene at the Zoom_Fit, centred, when no Camera is persisted.

### Requirement 37: Scene Editing on Touch — Add and Erase (tablet round 1)

**User Story:** As a tablet user, I want to place and remove atoms by tapping, so that I can build and edit a scene without a keyboard.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL present a Place_Tool in the Toolbar that opens the Element_Palette.
2. THE Element_Palette SHALL list the elements the Physics_Kernel supports (the Element_Table) with the most recently placed elements first.
3. WHILE the Place_Tool is active and an element is chosen, WHEN the user taps empty space, THE Sandbox_UI SHALL place that element at the tapped point through the existing addAtom input channel, at the Focal_Slab depth in the 3D view, with the scene's spawn velocity.
4. THE Sandbox_UI SHALL present an Erase_Tool in the Toolbar.
5. WHILE the Erase_Tool is active, WHEN the user taps an atom, THE Sandbox_UI SHALL remove that atom through the existing removeAtom input channel.
6. WHILE the Erase_Tool is active, WHEN the user taps the same molecule a second time within the Erase_Window, THE Sandbox_UI SHALL remove the whole molecule, mirroring the Selection model's tap-to-narrow in reverse.
7. THE Place_Tool and the Erase_Tool SHALL coexist with the Optical_Tweezer, AFM_Tip, Force_Hand, and Slingshot through the existing Tool registry, and THE Sandbox_UI SHALL show which Tool is active (Requirement 4.5).
8. WHERE the Primary_Pointer is fine, THE Sandbox_UI SHALL keep the Shift+click placement on the canvas working.
9. WHERE the existing addAtom and removeAtom Commands allow it, THE Sandbox_UI SHALL provide an Edit_Undo of the last add or erase; otherwise THE design document SHALL record Edit_Undo as deferred and state why.
10. THE Sandbox_UI SHALL NOT bind a two- or three-finger tap to Add or Erase by default, because such a tap conflicts with Requirement 34; THE design document SHALL record the multi-finger-tap shortcut as deferred.
11. WHILE the Place_Tool or the Erase_Tool is active, THE Sandbox_UI SHALL show the Mode_Chip on the canvas naming the mode ("Placing" with the chosen element's symbol for the Place_Tool, for example "Placing O", or "Erasing" for the Erase_Tool), whether the Toolbar is shown or autohidden.
12. WHILE neither the Place_Tool nor the Erase_Tool is active, THE Sandbox_UI SHALL hide the Mode_Chip.
13. WHILE any Tool is active, including the Explore_Tool, the Place_Tool, and the Erase_Tool, THE Sandbox_UI SHALL treat a gesture with two or more pointers as a Camera gesture under Requirement 34 and SHALL send no addAtom or removeAtom Command for that gesture.
14. THE Mode_Chip SHALL be view-only, sending no Command and passing canvas taps beneath it to the active Tool.
15. THE Mode_Chip SHALL expose its text to assistive technology as a polite status message.

### Requirement 38: Toolbar Labels and Discoverability (tablet round 1)

**User Story:** As a new tablet user with no mouse to hover, I want labels on the toolbar, tools grouped by what I am doing, a way to summon the toolbar, and the active tool visible while the toolbar is hidden, so that the icons are not inscrutable and I always know what a touch will do.

#### Acceptance Criteria

1. WHERE the Primary_Pointer is coarse, THE Toolbar SHALL show a Toolbar_Label under each toolbar icon by default.
2. THE Sandbox_UI SHALL provide a setting that hides the Toolbar_Labels and SHALL persist that setting in local storage.
3. WHEN the user long-presses a Toolbar button, THE Toolbar SHALL show that button's tooltip and SHALL NOT activate the button.
4. WHEN the user taps a Toolbar button, THE Toolbar SHALL activate the button.
5. THE Toolbar_Overflow "more" menu SHALL list a label next to each icon.
6. WHILE the Toolbar is autohidden, THE Toolbar SHALL show a persistent Toolbar_Handle marking its position, and WHEN the user taps the Toolbar_Handle outside its Tool_Chip, THE Toolbar SHALL reappear.
7. WHEN the user chooses an item from the Toolbar_Overflow "more" menu, THE Toolbar SHALL close the "more" menu, so that it does not stay open over the Developer_Drawer.
8. THE Toolbar_Labels, the Toolbar_Handle, and the "more" menu items SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.
9. THE Toolbar SHALL group its Tools into the Explore, Push/pull, and Build Interaction_Contexts, in that order, drawing each Interaction_Context as a visually separated group in its own tint.
10. WHILE the Toolbar_Labels are shown, THE Toolbar SHALL show each Interaction_Context's label with its group.
11. THE Toolbar SHALL place the Explore_Tool and the Fit_View control in the Explore context; the Optical_Tweezer, AFM_Tip, Force_Hand, and Slingshot in the Push/pull context; and the Place_Tool with its Element_Palette, the Erase_Tool, and Edit_Undo (where Requirement 37.9 builds it) in the Build context, so that each Tool belongs to exactly one Interaction_Context.
12. WHILE the Explore_Tool is active, WHEN the user taps an atom, THE Sandbox_UI SHALL update the Selection by the Selection model of Requirement 5 and SHALL send no Command.
13. WHILE the Explore_Tool is active, WHEN the user drags with one pointer, THE Camera SHALL pan whether the drag began on an atom or on empty space, and THE Sandbox_UI SHALL send no Command for the drag; this refines Requirement 9.4 for the Explore_Tool only.
14. WHEN the user activates the Fit_View control, THE Camera SHALL frame the scene at the Zoom_Fit, centred on the simulation box (Requirement 36.11).
15. WHILE the Toolbar is autohidden, THE Toolbar_Handle SHALL show the Tool_Chip with the active Tool's icon in its Interaction_Context's tint.
16. WHILE the Toolbar is autohidden and the Place_Tool is active, THE Tool_Chip SHALL show the Element_Palette's chosen element.
17. WHEN the user taps the Tool_Chip while the active Tool differs from the Device_Default_Tool, THE Sandbox_UI SHALL make the Device_Default_Tool the active Tool.
18. WHEN the user taps the Tool_Chip while the active Tool is the Device_Default_Tool, THE Toolbar SHALL reappear.
19. THE Interaction_Context groups, the Explore_Tool, the Fit_View control, and the Tool_Chip SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17, with each group exposed as a named group, the Tool_Chip's accessible name stating the active Tool, its Interaction_Context, and the tap action, and the tint never the only cue to the Interaction_Context.

### Requirement 39: Reclaim Screen Space — Header (tablet round 1)

**User Story:** As a tablet user on a small screen, I want the branding header to stop eating canvas height, so that I have room to work.

#### Acceptance Criteria

1. WHILE the sandbox page is shown, THE Sandbox_UI SHALL collapse the page header by default into a Brand_Button at the start of the Toolbar.
2. WHEN the user activates the Brand_Button, THE Sandbox_UI SHALL open the About_Sheet holding the branding and the About/menu content.
3. WHILE the header is collapsed, THE Sandbox_UI SHALL give the canvas the full viewport height below the Toolbar.
4. THE Sandbox_UI SHALL keep the branding reachable through the Brand_Button and the About_Sheet.
5. THE Brand_Button SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.
6. THE design document SHALL record the alternative of auto-hiding the header instead of collapsing it into the Brand_Button, so that the maintainer may choose.

### Requirement 40: Floating Panel Affordances (tablet round 1)

**User Story:** As a user, I want panels that read as draggable and that I can close and reopen directly, so that I can manage them without guessing.

#### Acceptance Criteria

1. THE Floating_Panel SHALL draw a visible Panel_Grip on the Panel_Header, so that the header reads as draggable.
2. THE Floating_Panel SHALL present explicit Panel_Header buttons for the direct transitions: collapse to `bar`, float to `window`, dock to `docked`, and close.
3. WHEN the user activates a direct-transition button, THE Floating_Panel SHALL change to that Panel_State, or close, without cycling through the other Panel_States.
4. WHEN the user closes a Floating_Panel, THE Sandbox_UI SHALL hide that panel and SHALL persist its closed state in local storage.
5. THE Sandbox_UI SHALL present a Panels_Menu that reopens a closed Floating_Panel, and WHEN the user reopens a panel, THE Sandbox_UI SHALL restore it to a shown Panel_State.
6. THE Sandbox_UI SHALL keep the Hide_All_Toggle and the `H` key of Requirement 3.14–3.16 and the Toolbar hide mode working.
7. THE Panel_Grip, the direct-transition buttons, and the Panels_Menu controls SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.

### Requirement 41: Renderer Consistency (tablet round 1)

**User Story:** As a user and a maintainer, I want to know which renderer is drawing and never have the view toggle silently do nothing, so that the knallgas "coloured circle" view is understood and controllable.

#### Acceptance Criteria

1. THE Developer_Drawer SHALL show a Renderer_Readout giving whether WebGPU is available, lost, or absent, the renderer kind drawn, and the atom count against the Canvas-fallback thresholds.
2. IF the active renderer cannot draw clouds, THEN THE Sandbox_UI SHALL show the Cloud_Mode and view toggle in a disabled or explanatory state rather than letting it do nothing silently.
3. WHILE the active renderer can draw clouds, THE Sandbox_UI SHALL keep the Cloud_Mode and view toggle active.
4. WHERE the active renderer is the splat Canvas fallback and the atom count exceeds `CANVAS_SPLAT_MAX_ATOMS` and the performance budget holds, THE Splat_Renderer SHALL draw clouds for the `CANVAS_SPLAT_MAX_ATOMS` atoms nearest the Camera focus or the Selection (Canvas_LOD) and the Canvas_Renderer SHALL draw the plain glow for the rest.
5. IF the Canvas_LOD performance budget does not hold, THEN THE Sandbox_UI SHALL keep the plain glow and the explanatory state of criterion 2.
6. WHEN the renderer falls back from WebGPU to a Canvas path, or from clouds to the plain glow, THE Sandbox_UI SHALL log a console note naming the reason.
7. THE Periodic_Ghost fade and cull of Requirement 36 SHALL apply on the Canvas_LOD path and the plain-glow path alike.

### Requirement 42: Audio Follow-ups — Remembered Enable and Tool Sounds (tablet round 1)

**User Story:** As a returning user, I want the sandbox to remember that I had sound on and to make my tool interactions audible, so that the sound comes back without a hunt and I can hear what I am doing in the mixer.

#### Acceptance Criteria

1. WHEN the user first visits with no stored audio preference, THE Audio_Engine SHALL stay off, superseding the off-on-every-load rule of Requirements 23.1 and 33.22 only for a returning user.
2. WHEN the user enables audio, THE Audio_Engine SHALL store the Audio_Arm preference so that a later load arms audio.
3. WHILE audio is armed on a load, WHEN the first user gesture reaches the page, THE Audio_Engine SHALL start audio with the Soft_Start fade of Requirement 33.24.
4. WHILE audio is armed on a load and before the first user gesture, THE Audio_Engine SHALL create no AudioContext.
5. WHEN the user disables audio, THE Audio_Engine SHALL clear the Audio_Arm preference so that the next load stays off.
6. THE Audio_Engine SHALL NOT persist the live master enable or the master mute, so that audio makes no sound until the arming gesture and is unmuted on every load; the design document SHALL justify keeping the master mute unpersisted.
7. THE Toolbar Audio toggle SHALL show the armed state on load.
8. THE Audio_Mixer SHALL give the user's tool interactions their own Tool_Channel with its own level fader, mute, and activity meter.
9. WHEN the user grabs, releases, launches a Slingshot, places an atom, or erases an atom while audio sounds, THE Audio_Engine SHALL play a gentle tonal sound for that interaction on the Tool_Channel.
10. WHILE a Trap tether holds, THE Audio_Engine SHALL play a quiet hum on the Tool_Channel whose pitch rises with the Trap force as a fraction of the Force_Cap.
11. WHEN the Audio_Engine plays a place or erase sound, THE Audio_Engine SHALL pitch it from the element's Element_Note.
12. THE Tool_Channel SHALL default to a modest level, SHALL be capped by the Calm_Preset, and SHALL follow the Mixer_Channel migration rule of Requirement 33.39, taking its default level when migrated from an older record.
13. THE Tool_Channel SHALL read Snapshots and UI events only and SHALL send no Command.
14. THE Tool_Channel controls SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.

### Requirement 43: Retire the Legacy Spawn Popover and Periodic Picker (tablet round 2 feedback)

**User Story:** As a tablet or desktop user, I want one way to add atoms, the Place_Tool with its Element_Palette, so that the Toolbar carries no older spawn popover and periodic-table overlay that duplicate it in a design that no longer fits.

#### Acceptance Criteria

1. THE Toolbar SHALL render its row and its Toolbar_Overflow "more" menu without a `spawn` item.
2. THE Sandbox_UI SHALL render the sandbox page without the Spawn_Popover and without the Periodic_Picker.
3. THE Place_Tool with its Element_Palette SHALL be the spawn control of the Default_Tools of Requirement 4.1.
4. THE Element_Palette SHALL hold the single armed element and armed charge of the Sandbox_UI.
5. WHEN the Place_Tool places an atom on a tap or a Centre_Place, THE Sandbox_UI SHALL place the Element_Palette's armed element with the armed charge.
6. WHERE the Primary_Pointer is fine, WHEN the user Shift+clicks the canvas under any Tool, THE Sandbox_UI SHALL place the Element_Palette's armed element with the armed charge at the world point under the cursor, keeping Requirement 37.8.
7. THE Element_Palette SHALL offer every element and charge the Spawn_Popover offered: the 16 Element_Table elements and the charges q = 0, +1, and −1.
8. WHEN the user activates the Centre_Place control, THE Sandbox_UI SHALL place the armed element with the armed charge at the Free_Point nearest the Fit_Rect centre, at the Focal_Slab depth in the 3D view, through the existing addAtom input channel.
9. IF the Fit_Rect holds no Free_Point when the user activates the Centre_Place control, THEN THE Sandbox_UI SHALL place no atom, and THE Element_Palette SHALL state in a polite status message that the view has no free spot.
10. WHEN a Centre_Place places an atom, THE Sandbox_UI SHALL report the placement to the same placement listeners as a Place_Tool tap, so that the recent list, Edit_Undo, and the Tool_Channel place sound follow the placement.
11. WHERE the Primary_Pointer is fine, THE Element_Palette SHALL name the Shift+click placement in its hint line.
12. THE Developer_Drawer SHALL keep the Molecule JSON catalog with its +Spawn control for each catalog molecule, including the hydroxide ion (OH⁻) that takes over from the retired "+OH⁻" button.
13. THE design document SHALL list every Spawn_Popover and Periodic_Picker control with its replacement or with the reason the control is dropped.
14. THE Toolbar_Overflow SHALL move the remaining controls in their existing least-used-first order with the `spawn` key removed from that order.
15. THE Toolbar SHALL keep the Lab_Gallery opener first in its own separated control group after the Interaction_Context groups.
16. THE Centre_Place control and the other Element_Palette controls SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.
17. THE QAS repository SHALL hold no code, style, icon, Toolbar_Label, or test that refers to the `spawn` Toolbar item, to the Spawn_Popover's element ids, or to the Periodic_Picker.
18. THE retirement SHALL leave every Physics_Kernel file unchanged, so that the Golden_Test output, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical.

### Requirement 44: Startup Loader Without a Flash of Unstyled or Legacy Content (tablet round 2 feedback)

**User Story:** As a tablet or desktop user opening the sandbox, I want a short loading screen that shows what is starting, so that I never see half-styled controls, the developer panel, or old header content before the canvas is ready, and so that I can retry when start-up fails.

#### Acceptance Criteria

1. WHEN the sandbox page loads, THE Sandbox_UI SHALL show the Startup_Loader over the page background colour from the first paint until Page_Ready.
2. WHILE Page_Ready is unset, THE Sandbox_UI SHALL keep every page element other than the Startup_Loader and the Live_Reload_Pill invisible, including the page heading, the canvas HUDs, the Toolbar, the About_Sheet branding and readouts, the Floating_Panel content, and the Developer_Drawer content.
3. THE Startup_Loader SHALL be defined in `src/index.html` with inline styles, so that the Startup_Loader appears before any external stylesheet, web font, or script has loaded.
4. THE Startup_Loader SHALL list the Boot_Stages in their order with a plain-language label for each, and SHALL show each stage's state (waiting, in progress, done, or failed) by text and shape as well as by colour.
5. WHEN a Boot_Stage completes, THE Startup_Loader SHALL mark that stage done and SHALL show the first Boot_Stage that is not done as the stage in progress.
6. THE Startup_Loader SHALL keep the stage it shows in progress at the same or a later position in the Boot_Stage order at every update.
7. THE Startup_Loader SHALL show an atom-themed animation built from inline markup and inline styles.
8. WHILE Reduced_Motion is active, THE Startup_Loader SHALL show the atom figure without motion and SHALL leave the page without a fade.
9. WHEN the frame Boot_Stage completes after every other Boot_Stage has completed, THE Sandbox_UI SHALL set Page_Ready.
10. THE Sandbox_UI SHALL set Page_Ready at most once per page load, and SHALL leave Page_Ready unset after any Boot_Stage has failed.
11. WHEN Page_Ready is set, THE Startup_Loader SHALL fade out within 300 ms and then leave the page.
12. WHEN Page_Ready is set, THE Startup_Loader SHALL stop intercepting pointer, touch, and keyboard input.
13. THE Startup_Loader SHALL have an accessible name and SHALL announce the stage in progress through a polite `role="status"` region.
14. WHILE Page_Ready is unset, THE Sandbox_UI SHALL mark the page shell with `aria-busy="true"`.
15. THE Startup_Loader SHALL fit inside the viewport without scrolling at 1280 × 800, 1024 × 768, 768 × 1024, and 390 × 844 CSS pixels, with its Retry button keeping the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.
16. IF a Boot_Stage fails, including a failed Wasm_Build fetch, a Sim_Worker that does not start, or a boot scene that does not load, THEN THE Startup_Loader SHALL show a readable message naming the failed stage and a Retry button in place of a blank or partly drawn page.
17. IF the Boot_Stage in progress has not completed within its Stage_Timeout, THEN THE Startup_Loader SHALL treat that stage as failed under criterion 16 and SHALL state that the stage timed out.
18. WHEN a Boot_Stage fails, THE Startup_Loader SHALL announce the error message and SHALL move keyboard focus to the Retry button.
19. WHEN a Boot_Stage fails, THE Sandbox_UI SHALL log the failed stage and its cause to the console.
20. WHEN the user activates the Retry button, THE Sandbox_UI SHALL reload the page at the same URL, query string included.
21. WHILE the Startup_Loader is shown, THE Live_Reload_Pill SHALL show above the Startup_Loader and SHALL stay operable.
22. THE Sandbox_UI SHALL keep the `?live=auto` and `?live=off` parameters working as before, while the Startup_Loader is shown and after Page_Ready.
23. WHEN Page_Ready is set, THE Sandbox_UI SHALL record the time from navigation start to the completion of each Boot_Stage as performance marks, and SHALL log those times in one console line.
24. THE design document SHALL record the measured time to first frame at 1024 × 768 with touch and at 1280 × 800 with a mouse, both unthrottled and under the throttled CPU and network profile of checkpoint 37.
25. THE committed Playwright wait helpers (`waitReady` in `scripts/perf/perfProbe.js` and the sandbox wait in `scripts/diag/orbitalGalleryPage.js`) SHALL keep their existing signals and SHALL also wait for Page_Ready.
26. THE start-up work SHALL leave every Physics_Kernel file unchanged, so that the Golden_Test output, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical.
### Requirement 45: Accordion Toolbar Groups (tablet round 3)

**User Story:** As a tablet user, I want the toolbar's many buttons gathered into a few labelled groups that open one at a time, so that the bar stays one tidy row and every control is at most two taps away.

#### Acceptance Criteria

1. THE Toolbar SHALL arrange its row as the App, Explore, Push/pull, Build, Radiation, Scene, View, and Sound Toolbar_Groups in that order, followed by the Pinned_Controls.
2. THE Toolbar SHALL place every control in exactly one Toolbar_Group, with the members that the Tool_Group and Setting_Group glossary entries list, or among the Pinned_Controls.
3. THE Toolbar SHALL draw each Toolbar_Group in its own tint, each Tool_Group in its Interaction_Context tint, with every tint at least 3:1 against the bar background and never the only cue to the group.
4. WHILE a Toolbar_Group is collapsed, THE Toolbar SHALL show the group as a Group_Button carrying the group's tint, its Toolbar_Label, and its icon.
5. WHILE a collapsed Tool_Group holds the active Tool, THE Group_Button SHALL show the active Tool's icon and SHALL name the active Tool in its accessible name.
6. WHERE a Toolbar_Group has one member, THE Toolbar SHALL show that member's own button in the group's place, so that one tap runs the member.
7. THE App group's Group_Button SHALL show the brand glyph, so that the branding stays at the start of the Toolbar (refining Requirement 39.1).
8. WHEN the user taps a collapsed Group_Button, THE Toolbar SHALL open that group's Group_Tray and SHALL close any other open Group_Tray.
9. WHEN the user taps the Group_Button of the open Group_Tray, THE Toolbar SHALL close that Group_Tray.
10. THE Toolbar SHALL keep at most one Group_Tray open.
11. WHEN the user chooses a member of the open Group_Tray, THE Toolbar SHALL run that member and SHALL close the Group_Tray.
12. WHEN the chosen member opens its own popover (the Element_Palette, the source palette, the About_Sheet, or the Panels_Menu), THE Toolbar SHALL close the Group_Tray and SHALL open that popover under the bar.
13. WHEN the user presses outside the open Group_Tray and its Group_Button, THE Toolbar SHALL close the Group_Tray.
14. WHEN the user presses Escape while a Group_Tray is open, THE Toolbar SHALL close the Group_Tray and SHALL move keyboard focus to its Group_Button.
15. WHILE the row has room for the open group's members beside its Group_Button, THE Toolbar SHALL show the Group_Tray inline in the row.
16. WHILE the row has no room for the open group's members, THE Toolbar SHALL show the Group_Tray as one row attached under the bar below its Group_Button.
17. WHEN the user long-presses a Group_Button, THE Toolbar SHALL show a tooltip naming the group and its members and SHALL leave the group closed, as Requirement 38.3 does for a button.
18. WHERE the Group_Mode is Auto_Expand, THE Toolbar SHALL show the members of the Toolbar_Groups inline on the row, expanding groups in the Expand_Order while the row fits the Toolbar width, and SHALL show every other group as a Group_Button.
19. WHERE the Group_Mode is Compact, THE Toolbar SHALL show every Toolbar_Group as a Group_Button.
20. IF the row with every Toolbar_Group collapsed exceeds the Toolbar width, THEN THE Toolbar SHALL fold Toolbar_Groups into the Menu_Group in the Fold_Order until the row fits.
21. WHILE Toolbar_Groups are folded, THE Menu_Group's Group_Tray SHALL show the members of each folded group directly, under that group's label, so that no folded member needs a third tap.
22. THE Toolbar SHALL keep its row on one line within the Toolbar width at 390, 768, 1024, and 1280 CSS pixel viewport widths with touch and with a mouse, with the Pinned_Controls on the row.
23. THE Toolbar SHALL make every shown control reachable in at most two taps from the row: one tap on a control shown on the row, or one tap on a Group_Button followed by one tap on the member.
24. THE Group_Mode SHALL default to Auto_Expand and SHALL persist in the `ui.toolbar` record as `groupMode`.
25. IF a persisted `groupMode` is neither Auto_Expand nor Compact, THEN THE Toolbar SHALL restore Auto_Expand and SHALL keep the rest of the `ui.toolbar` record.
26. THE App group SHALL hold the Group_Mode setting.
27. THE Toolbar SHALL keep the open Group_Tray in session state only, so that every page load starts with no Group_Tray open.
28. WHILE a Group_Tray holds keyboard focus, WHEN the user presses an arrow key, Home, or End, THE Toolbar SHALL move focus among that group's members.
29. WHEN the user presses Enter, Space, or ArrowDown on a collapsed Group_Button, THE Toolbar SHALL open its Group_Tray and SHALL move focus to the group's active member, or to its first member when none is active.
30. THE Group_Buttons and the Group_Tray members SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17, with each Group_Button exposing `aria-expanded` and `aria-controls`, and each open Group_Tray exposed as a group named by its group's label.
31. WHILE Reduced_Motion is active, THE Toolbar SHALL open and close Group_Trays without animated transitions.
32. WHILE the Toolbar is autohidden, THE Toolbar_Handle SHALL show the Tool_Chip of Requirements 38.15–38.18 unchanged.
33. THE Group_Layout SHALL replace the Toolbar_Overflow's `OVERFLOW_ORDER` and "more" menu, and THE Menu_Group SHALL keep the "more" menu's rules of Requirements 29.4, 29.5, 38.5, and 38.7.
34. THE design document SHALL record the Group_Layout at 390, 768, 1024, and 1280 CSS px with touch and with a mouse, what replaces `OVERFLOW_ORDER`, and the existing toolbar tests that change with it.

### Requirement 46: View Group and the 2D/3D Switch (tablet round 3)

**User Story:** As a user, I want the 2D/3D switch and the other view settings together in one View group next to the cloud controls, so that I can change how the scene looks without opening the Developer drawer.

#### Acceptance Criteria

1. THE View group SHALL hold, in this order, the Projection_Toggle, the Cloud_Mode control, the Lobe_Style control, the Orbital_Colour control, the Cloud_Chamber_View toggle, the Fit_View control, the Toolbar_Labels setting, and the Fullscreen_Toggle.
2. WHEN the user activates the Projection_Toggle, THE Sandbox_UI SHALL switch between the 2D orthographic view and the 3D view and SHALL keep the Selection and the loaded scene (Requirement 20.6).
3. WHEN the projection changes, THE Sandbox_UI SHALL recompute the Zoom_Fit (Requirement 36.12) and SHALL persist the projection in the `ui.view` record as `mode`.
4. THE Projection_Toggle SHALL show the projection drawn in its icon, in its Toolbar_Label ("2D" or "3D"), and in its accessible name, which also names the projection that a tap switches to.
5. THE Developer_Drawer SHALL keep the locality control and its other advanced view controls and SHALL hold no 2D/3D select.
6. WHEN the user activates the View group's Lobe_Style control, THE Sandbox_UI SHALL switch between Faithful_Lobe and Textbook_Lobe.
7. WHEN the user activates the View group's Orbital_Colour control, THE Sandbox_UI SHALL switch between Element_Colour and Phase_Colour.
8. THE Developer_Drawer SHALL keep its Cloud_Mode and Lobe_Style radios (Requirement 32.10) and SHALL add Orbital_Colour radios beside them.
9. WHEN the Cloud_Mode, the Lobe_Style, or the Orbital_Colour changes from any control, THE Sandbox_UI SHALL show the new value on the View group control and on the Developer_Drawer radios before the next drawn frame.
10. IF the active renderer cannot draw clouds, THEN THE Sandbox_UI SHALL show the Lobe_Style and Orbital_Colour controls in the explanatory disabled state of Requirement 41.2, as it shows the Cloud_Mode control.
11. THE View group controls SHALL change view state only and SHALL send no Command (Property 10).
12. THE View group controls SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.

### Requirement 47: Element-Coloured Orbitals (tablet round 3)

**User Story:** As a learner, I want the orbital lobes coloured by element as the density clouds are, with the phase still readable, so that I can tell elements apart in the Orbitals and Combined views.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL provide an Orbital_Colour setting with exactly two values, Element_Colour and Phase_Colour.
2. THE Orbital_Colour SHALL default to Element_Colour.
3. WHILE the Orbital_Colour is Element_Colour and Orbitals_Mode or Combined_Mode is active, THE Splat_Renderer SHALL draw every lobe of an atom in that atom's Element_Hue.
4. WHILE the Orbital_Colour is Element_Colour, THE Splat_Renderer SHALL draw the positive phase in the Light_Tone and the negative phase in the Dark_Tone of the atom's Element_Hue.
5. WHILE the Orbital_Colour is Element_Colour, THE Splat_Renderer SHALL keep a relative-luminance contrast of at least 2:1 between the Light_Tone and the Dark_Tone of every element, and of at least 1.7:1 under the simulated protanopia, deuteranopia, and tritanopia of the palette checks of Requirement 31.12.
6. WHILE the Orbital_Colour is Element_Colour, THE Splat_Renderer SHALL keep the negative phase's second cue, the inner rim of Requirement 31.13, so that the phase is never shown by hue alone.
7. WHILE the Orbital_Colour is Element_Colour, THE Splat_Renderer SHALL draw each lobe edge at a luminance contrast of at least 3:1 against the dark canvas background for every element from Z = 1 to Z = 118 (extending Requirement 31.14).
8. IF an element's Density_Mode colour has an OKLCH chroma below the neutral threshold of design §41, THEN THE Splat_Renderer SHALL draw both of that element's tones as neutral greys separated by luminance alone.
9. WHILE the Orbital_Colour is Element_Colour, THE Splat_Renderer SHALL keep the partial-charge tint of Requirement 21.3 on both tones, at most PHASE_TINT_MAX toward electron-rich blue or electron-poor red at each tone's own luminance.
10. WHILE the Orbital_Colour is Phase_Colour, THE Splat_Renderer SHALL draw the lobes in the amber and blue phase palette of Requirement 31.12, unchanged.
11. THE Orbital_Colour SHALL apply in Orbitals_Mode and Combined_Mode and SHALL leave Density_Mode and the Combined_Mode density backdrop unchanged.
12. THE Splat_Renderer SHALL draw both Orbital_Colour values on the WebGPU path and on the Canvas_Renderer fallback.
13. THE Splat_Renderer SHALL derive each tone from the element, the phase, and the partial charge alone, so that one element draws the same tones in every scene, view, and frame.
14. THE Sandbox_UI SHALL persist the Orbital_Colour in the `ui.view` record as `orbitalColour`.
15. IF a persisted `orbitalColour` value is neither Element_Colour nor Phase_Colour, THEN THE Sandbox_UI SHALL restore the default Orbital_Colour and SHALL keep the rest of the `ui.view` record.
16. THE Sandbox_UI SHALL state in the orbital illustrative label's tooltip which Orbital_Colour is drawn and how it shows the phase, for example "Lobe colour: element; light +, dark − phase".
17. WHILE rendering the reference scenes on the Reference_Device, THE Splat_Renderer SHALL meet the same render-frame-rate Performance_Budgets with Element_Colour as with Phase_Colour, or SHALL fall back to the Canvas_Renderer as Requirement 21.7 allows.
18. THE Orbital_Gallery SHALL render its contact sheet in both Orbital_Colour values side by side, with a row of heavier atoms (Fe, Cu, Xe, Au, and U) next to H, C, N, O, and Na.
19. THE design document SHALL record the colour math and, for every element from Z = 1 to Z = 118, the measured contrast between its two tones, under the three simulations, and against the background.

### Requirement 48: All 118 Elements in the Element_Palette (tablet round 3)

**User Story:** As a curious user, I want to place any of the 118 known elements from a compact periodic table, so that I can build with the whole table and see at a glance which elements are fully simulated and which are stand-ins.

#### Acceptance Criteria

1. THE Element_Palette SHALL list all 118 elements in the Periodic_Grid, each element in the column of its group and the row of its period, with the lanthanides and the actinides in the two rows below the main table.
2. THE Element_Palette SHALL keep its row of recently placed elements above the Periodic_Grid, most recent first and without duplicates (Requirement 37.2).
3. THE Element_Palette SHALL show each element's cell with its symbol, its atomic number, and its Density_Mode colour.
4. WHERE the Element_Palette width gives each Periodic_Grid cell at least 44 by 44 CSS pixels, THE Element_Palette SHALL arm an element on a tap on its cell.
5. WHERE the Periodic_Grid cells are smaller than 44 by 44 CSS pixels, WHEN the user touches the Periodic_Grid, THE Element_Palette SHALL show the Magnified_Row for the Periodic_Grid row under the touch, scrolled so that the touched element's cell shows.
6. WHEN the user taps a Magnified_Row cell, THE Element_Palette SHALL arm that cell's element.
7. THE Element_Palette SHALL let the user arm any of the 118 elements in at most two taps after the palette opens.
8. THE Element_Palette SHALL mark each element that is not a Kernel_Element as an Inert_Stand_In, with a visible mark on its cell and the words "inert stand-in (illustrative)" in its accessible name.
9. WHEN an Inert_Stand_In atom is selected, THE Inspector SHALL label the atom "inert stand-in (illustrative)" in place of the tag "Unsupported element (shown as inert)".
10. THE Element_Palette SHALL place each element as its Placement_Default from the Element_Display_Records (subatomic-expansion Requirement 43), so that, for example, oganesson places as ²⁹⁴Og.
11. WHERE an element's Placement_Default is radioactive, THE Element_Palette SHALL show a Half_Life_Badge on its cell and SHALL give the half-life in the cell's accessible name and in the Element_Detail_Line, for example "²⁹⁴Og, t½ 0.7 ms".
12. WHERE a Placement_Default's half-life is an estimate or a limit, or its mass is estimated, THE Element_Palette SHALL mark the value with the Illustrative_Marker of subatomic-expansion.
13. WHEN the user arms an element, THE Element_Detail_Line SHALL show the element's name, its Placement_Default, the half-life where that nuclide is radioactive, and whether the element is a Kernel_Element or an Inert_Stand_In.
14. WHILE the Periodic_Grid holds keyboard focus, WHEN the user presses an arrow key, THE Element_Palette SHALL move focus to the neighbouring cell in that direction across the main table and the two f-block rows, with the Periodic_Grid as one tab stop.
15. THE Element_Palette SHALL keep the Charge row, the Centre_Place control, and the fine-pointer Shift+click placement of Requirement 43 for every element.
16. THE Tool_Chip and the Mode_Chip SHALL show the armed element's symbol for any of the 118 elements.
17. THE Element_Palette SHALL fit inside the viewport at 390 × 844, 768 × 1024, 1024 × 768, and 1280 × 800 CSS pixels, with scrolling only inside the Magnified_Row.
18. WHEN the `ui.palette` record is read, THE Element_Palette SHALL keep only symbols of the 118 elements in the recent list.
19. THE recent row cells, the Magnified_Row cells, and every Periodic_Grid cell that arms an element on a tap SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.

### Requirement 49: Placing Any Element Through Z_Placement (tablet round 3)

**User Story:** As a user, I want an atom of any element placed through a frame-stamped channel, so that a session with heavy or exotic atoms replays the same on the CLI, the Wasm build, and the Worker.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL place each of the 16 Element_Table elements through the existing addAtom Command with its default isotope mass, unchanged from before tablet round 3.
2. THE Sandbox_UI SHALL place every other element through the Z_Placement channel of subatomic-expansion (its Requirement 41), sending the element's atomic number, the neutron count of its Placement_Default, and the armed charge.
3. THE Sandbox_UI SHALL use the placement paths of criteria 1 and 2 for a Place_Tool tap, a Centre_Place, a fine-pointer Shift+click, and an Edit_Undo re-add.
4. WHEN the user undoes the erase of an atom that a Z_Placement added, THE Sandbox_UI SHALL re-add it through the Z_Placement channel with the atomic number and neutron count of its composition before the erase.
5. IF a Z_Placement is refused, THEN THE Sandbox_UI SHALL keep no page atom for it, and THE Element_Palette SHALL show the reason in its polite status line.
6. WHEN a Z_Placement places an atom, THE Sandbox_UI SHALL draw, label, name, and voice the atom by its composition's atomic number, as subatomic-expansion Requirements 28, 29, and 41.9 specify.
7. WHILE the vendored Wasm_Build has no Z_Placement export, THE Element_Palette SHALL show each element that needs Z_Placement as not yet placeable, with the reason in its accessible name, and SHALL keep placing the 16 Element_Table elements.
8. THE work SHALL take the Z_Placement channel, its Sim_Worker Command, and its Commands_File entry from subatomic-expansion task 13.3, and SHALL add no kernel export or input channel of its own.
9. WHEN a session places atoms through Z_Placement, THE CLI_Harness SHALL replay it from the Sim_Worker's frame-stamped `addAtomZ` log with a bitwise-equal state hash (subatomic-expansion Requirements 41.5 and 41.8).
10. THE Golden_Test output, the Start_Hash_Test cells, and every existing parity cell SHALL stay byte-identical, because the 16 Element_Table elements keep the existing addAtom path.
11. THE design document SHALL record the Z_Placement interface this spec uses and that it is a subatomic-expansion dependency.

### Requirement 50: Stable Orbital Drawing, the Iron Flicker (tablet round 3)

**User Story:** As a user placing iron, I want its orbitals drawn steadily, so that a flicker does not read as physics the sandbox does not model.

#### Acceptance Criteria

1. THE work SHALL diagnose the orbital flicker of a placed iron atom by recording, for each drawn frame, the atom's partial charge, its drawn charge states and weights, its lobe list, its atom frame and bonds, its Canvas_LOD membership, its d-shell fit lookups, and its lobe instance order, and SHALL record the cause in the design document.
2. THE design document SHALL state that the flicker is a rendering artefact and not a quantum superposition, and SHALL give the reason.
3. WHILE an atom's composition is constant and its partial charge stays within the Charge_Hysteresis band, THE Splat_Renderer SHALL change the atom's Drawn_Configuration at most once and SHALL never return to a Drawn_Configuration it has left.
4. WHEN an atom's partial charge leaves the Charge_Hysteresis band, THE Splat_Renderer SHALL change the drawn charge-state weights by at most the per-frame step of design §43.
5. THE Splat_Renderer SHALL order each atom's lobe instances by a key that does not change from frame to frame, so that lobes at equal depth keep their order.
6. IF the diagnosis finds another frame-to-frame change of the Drawn_Configuration at constant composition, such as a change of Canvas_LOD membership or of the atom frame, THEN THE work SHALL hold that part steady with a hysteresis band or a stable key and SHALL record the change in the design document.
7. WHEN an atom first draws at a partial charge, THE Splat_Renderer SHALL draw the charge states and weights that `chargeStates` gives for that charge, so that an atom at rest looks as it did before the fix.
8. THE fix SHALL keep the render-frame-rate Performance_Budgets and SHALL leave every Physics_Kernel file unchanged.
9. THE work SHALL verify the fix by drawing a placed iron atom in `knallgas_3d` and in `water_liquid` for 10 s on the WebGPU path and on the Canvas path, recording each change of its Drawn_Configuration with its partial charge, and that no Drawn_Configuration the atom has left returns within 0.25 s.

### Requirement 51: Subatomic Layer Switch Where It Is Needed (tablet round 3)

**User Story:** As a user, I want to turn the subatomic layer on from the toolbar or right beside the composition buttons, so that I do not hunt in the Developer drawer when a radiation tool or a composition button tells me the layer is off.

#### Acceptance Criteria

1. THE Composition_Section SHALL show the Subatomic_Layer state of the loaded scene as "Subatomic layer: off" or "Subatomic layer: on for this scene", with a Subatomic_Switch button labelled "Turn on for this scene" or "Turn off".
2. THE Radiation group SHALL hold a Subatomic_Switch toggle as its first member, pressed while the Subatomic_Layer is on.
3. WHEN the user activates a Subatomic_Switch, THE Sandbox_UI SHALL send one frame-stamped `subatomic` Command through the existing path of subatomic-expansion task 1.13.
4. WHEN a Subatomic_Switch sends a `subatomic` Command, THE Sandbox_UI SHALL show the requested state on every Subatomic_Switch until a Snapshot with a later command sequence confirms or replaces that state.
5. THE Sandbox_UI SHALL show on every Subatomic_Switch the Subatomic_Layer state of the newest Snapshot, so that a scene load or a reset updates every switch.
6. THE Developer_Drawer SHALL keep its "Subatomic layer (this scene)" box as a Subatomic_Switch.
7. THE accessible name and tooltip of each Subatomic_Switch SHALL state that the switch changes this scene's physics until the next scene load.
8. WHILE the Subatomic_Layer is off, THE Radiation Tools' disabled reason SHALL name the Radiation group's Subatomic_Switch, and the composition buttons' disabled reason SHALL name the Composition_Section's Subatomic_Switch.
9. IF no Sim_Worker runs when the user activates a Subatomic_Switch, THEN THE Sandbox_UI SHALL leave the switch off and SHALL state that the simulation is not running.
10. THE Subatomic_Switches SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.
11. WHILE the Subatomic_Layer is off and the selected atom's nuclide is radioactive, THE Composition_Section SHALL show subatomic-expansion's note that decay is off beside its Subatomic_Switch (subatomic-expansion Requirement 43.7).

### Requirement 52: Chamber View Naming (tablet round 3)

**User Story:** As a user, I want the track-only view named for what it shows and described where I tap it, so that I know it hides the atoms on purpose and how to get them back.

#### Acceptance Criteria

1. THE Toolbar SHALL name the Cloud_Chamber_View toggle "Chamber view", with the Toolbar_Label "Chamber".
2. THE Chamber view toggle's accessible name and long-press tooltip SHALL describe the view in one sentence: it hides the atoms and shows only the particle tracks, it needs the Subatomic_Layer, and the atoms keep moving while hidden.
3. WHILE the Cloud_Chamber_View is in effect, THE Canvas_Renderer SHALL head the chamber's energy legend with the line "Chamber view · atoms hidden".
4. WHERE a Toolbar_Label is wider than its 44 px button at the label size, THE Toolbar SHALL widen that button to fit its Toolbar_Label.
5. THE Toolbar SHALL keep the Cloud_Chamber_View's state, its persistence in the `ui.view` record as `cloudChamber`, and its disabled face while the Subatomic_Layer is off (subatomic-expansion task 3.28).
6. THE design document SHALL reference the Radiation_Analysis panel as specified in subatomic-expansion, and THE work SHALL add no Radiation_Analysis control beyond giving its toggle a place in the Radiation group.

### Requirement 53: Scene Readout Beside the Scale Bar (tablet round 3 additions)

**User Story:** As a tablet user, I want the bath temperature and the simulation speed labelled next to the scale legend, so that I can see at a glance how hot the scene is and how fast simulated time runs.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL show the Scene_Readout over the canvas in a Readout_Slot beside the Scale_Bar, in the 2D view and in the 3D view.
2. THE Scene_Readout SHALL show the Bath_Temperature that the newest Snapshot carries, in kelvin, under the label "Bath".
3. WHILE the Thermostat is off, THE Scene_Readout SHALL show "thermostat off" with the Bath_Temperature.
4. WHILE Auto_Speed is off, THE Scene_Readout SHALL show the Sim_Speed under the label "Speed" as "N×" for a finite speed or as "max".
5. WHILE Auto_Speed is on, THE Scene_Readout SHALL show the Governed_Speed under the label "Speed" as "Auto ×N" or as "Auto max".
6. WHILE the simulation runs, THE Scene_Readout SHALL show the Sim_Time_Rate in femtoseconds per second below 1000 fs/s and in picoseconds per second from 1000 fs/s.
7. WHILE the simulation is paused, THE Scene_Readout SHALL show "paused" in place of the Sim_Time_Rate.
8. WHILE the Scene_Readout is collapsed, THE Scene_Readout SHALL show the Bath_Temperature on one line and the speed with the Sim_Time_Rate on a second line.
9. WHILE the Scene_Readout is expanded, THE Scene_Readout SHALL add the Speed_Ceiling, the measured steps per second, the simulated time per rendered frame, the kinetic temperature from the Observables, and the Auto_Speed reason of Requirement 55.21.
10. WHEN the user activates the Scene_Readout's expand control, THE Scene_Readout SHALL switch between collapsed and expanded and SHALL persist the state in the `ui.scene` record as `readout`.
11. THE Scene_Readout SHALL start collapsed when no `readout` value is stored.
12. IF a stored `readout` value is neither `collapsed` nor `expanded`, THEN THE Scene_Readout SHALL restore collapsed and SHALL keep the rest of the `ui.scene` record.
13. WHEN the user taps the Scene_Readout outside its expand control, THE Sandbox_UI SHALL open the Scene_Panel, or SHALL move keyboard focus to the Scene_Panel when the Scene_Panel already shows.
14. THE Scene_Readout SHALL lie inside the canvas and SHALL overlap no Readout_Obstacle at 390 × 844, 768 × 1024, 1024 × 768, and 1280 × 800 CSS pixels, with touch and with a mouse, in the 2D view and in the 3D view.
15. IF no Readout_Slot holds the Scene_Readout's current state clear of every Readout_Obstacle, THEN THE Scene_Readout SHALL take its collapsed state in the first Readout_Slot that holds the collapsed state.
16. IF no Readout_Slot holds the collapsed state, THEN THE Scene_Readout SHALL show a 44 by 44 CSS pixel chip that opens the Scene_Panel in the first Readout_Slot that holds the chip, and SHALL hide when no Readout_Slot holds the chip.
17. WHEN the canvas resizes, the projection changes, the Toolbar moves, hides, or shows, the Mode_Chip shows or hides, or the Cloud_Chamber_View legend shows or hides, THE Scene_Readout SHALL choose its Readout_Slot again before the next drawn frame.
18. THE Scene_Readout SHALL refresh its values every 250 ms, as the Rate_HUD does.
19. THE Scene_Readout SHALL read the Snapshot mirrors and page state only and SHALL send no Command.
20. THE Scene_Readout's face and expand control SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17, with the face's accessible name reading the values in words, for example "Bath 298 kelvin, speed 1 times, 90 femtoseconds of simulated time per second; opens the Scene panel".
21. THE Sandbox_UI SHALL remove the `#speedBadge` slow-motion badge, which no code shows while `SimState.timeScale` stays at 1, so that the bottom-left corner holds only the Orientation_Gizmo, the Scale_Bar, and the Scene_Readout.
22. THE design document SHALL record the Readout_Slots, the Readout_Obstacles, and the Scene_Readout boxes measured at the four viewports of criterion 14 in the 2D view and in the 3D view.
23. THE Scene_Readout SHALL take the Bath_Temperature from the Snapshot mirror `SimState.kernelBathTemp` and SHALL keep no page model of a scene's ignition.
24. IF the newest Snapshot carries no Bath_Temperature, THEN THE Scene_Readout SHALL show "Bath –" in place of a temperature.
25. WHEN the Bath_Temperature that the Snapshot carries differs from the bath the page last sent or loaded, as during methane_burn_3d's thermal pulse (3000 K) or after peroxide_decomp loads (220 K), THE Scene_Readout SHALL show the Snapshot's value.

### Requirement 54: Scene Panel (tablet round 3 additions)

**User Story:** As a user, I want one panel that shows and sets the scene's temperature, thermostat, and speed beside the scene's key facts, so that I can steer the scene without opening the Developer drawer.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL provide the Scene_Panel as a closable Floating_Panel with the `panel-id` `scene` and the three Panel_States of Requirement 3.
2. THE Scene_Panel SHALL start closed when no `ui.panel.scene` record is stored.
3. THE Sandbox_UI SHALL persist the Scene_Panel's Panel_State, position, and closed state in `ui.panel.scene`, as it does for the other Floating_Panels (Requirements 3.6 and 40.4), and SHALL restore them on the next load.
4. WHEN the user activates the Scene group's Scene_Panel member or taps the Scene_Readout while the Scene_Panel is closed, THE Sandbox_UI SHALL reopen the Scene_Panel as a `window` and SHALL move keyboard focus to the Scene_Panel's Panel_Header.
5. WHEN the user opens the Scene_Panel while a Hide_All is in effect, THE Sandbox_UI SHALL show the Scene_Panel and SHALL leave the other panels hidden.
6. WHILE the Scene_Panel shows, THE Scene group's Scene_Panel member SHALL be pressed.
7. WHEN the user activates the pressed Scene_Panel member, THE Sandbox_UI SHALL close the Scene_Panel.
8. THE Scene_Panel SHALL hold the Bath_Temperature control with its temperature presets and its thermal domain line, moved from the Developer_Drawer.
9. THE Scene_Panel SHALL hold a Thermostat switch and the friction γ control moved from the Developer_Drawer.
10. WHEN the user turns the Thermostat switch off, THE Sandbox_UI SHALL send γ = 0 in one `gamma` Command and SHALL keep the γ in effect before.
11. WHEN the user turns the Thermostat switch on, THE Sandbox_UI SHALL send the kept γ in one `gamma` Command, or 0.05 fs⁻¹ when no γ above 0 was kept.
12. THE Scene_Panel SHALL hold the Speed_Ceiling choice and the Auto_Speed switch of Requirement 55.
13. WHEN the user chooses a Speed_Ceiling while Auto_Speed is off, THE Sandbox_UI SHALL send the Speed_Ceiling in one `speed` Command.
14. THE Scene_Panel SHALL show the time scale that the Sim_Time_Rate gives, as the simulated time one wall-clock second runs and the factor by which simulated time is slowed, for example "1 s here = 90 fs simulated, slowed ×1.1×10¹³".
15. THE Scene_Panel SHALL hold a Decay_Speed_Control, mounted through subatomic-expansion's `mountDecaySpeed`, that shares the state of the Decay_Speed_Control's other mounts and shows while the Subatomic_Layer is on.
16. THE Scene_Panel SHALL hold the "Subatomic layer (this scene)" Subatomic_Switch, moved from the Developer_Drawer (changing Requirement 51.6).
17. THE Scene_Panel SHALL show the Scene_Facts.
18. WHEN a scene loads, resets, or clears, or the box size changes, THE Scene_Panel SHALL show the new Scene_Facts within 250 ms.
19. THE Scene_Panel SHALL hold a Reset scene action that reloads the loaded scene as the Toolbar's Reset does.
20. WHILE the Scene_Panel is in the `bar` Panel_State, THE Scene_Panel's Panel_Header SHALL show the Scene_Readout's collapsed text as its summary.
21. THE Scene_Panel's controls SHALL send only the existing `bath`, `gamma`, `speed`, `subatomic`, `decayScale`, and scene-load Commands, and THE work SHALL add no Command type and no Physics_Kernel behaviour.
22. THE Developer_Drawer SHALL keep every control that the Scene_Panel does not hold (changing Requirement 15.1).
23. THE Developer_Drawer SHALL show, where the moved controls were, a line naming the controls that moved and a button that closes the Developer_Drawer and opens the Scene_Panel.
24. THE Developer_Drawer's physics controls SHALL hold only the KernelConfig preset selector, the locality control, the volume control, plane alignment, and single step.
25. THE Scene_Panel's controls SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17.
26. THE design document SHALL record the choice of a Floating_Panel over a collapsible fixed fixture, with the alternative, and the moved controls with their element ids.
27. WHEN a Snapshot arrives whose Bath_Temperature differs from the one the Scene_Panel's bath label shows, THE Scene_Panel SHALL show that Bath_Temperature in the bath label and its thermal domain line.

### Requirement 55: Auto_Speed Governor (tablet round 3 additions)

**User Story:** As a tablet user, I want the simulation to slow itself when the screen or the simulation cannot keep up, and to speed up again when both can, so that motion stays smooth without my choosing a speed.

#### Acceptance Criteria

1. THE Sandbox_UI SHALL provide Auto_Speed as an on/off setting persisted in the `ui.scene` record as `auto`.
2. THE Auto_Speed setting SHALL default to on when no `auto` value is stored.
3. IF a stored `auto` value is not a boolean, THEN THE Sandbox_UI SHALL restore the default and SHALL keep the rest of the `ui.scene` record.
4. WHILE Auto_Speed is off, THE Sandbox_UI SHALL run the simulation at the Speed_Ceiling, as before tablet round 3.
5. WHILE Auto_Speed is on, THE Auto_Speed governor SHALL keep the Governed_Speed on the Speed_Ladder from the Speed_Floor up to the Speed_Ceiling.
6. WHEN Auto_Speed turns on, THE Auto_Speed governor SHALL start at the Speed_Ceiling.
7. WHEN Auto_Speed turns off, THE Sandbox_UI SHALL send the Speed_Ceiling in one `speed` Command.
8. WHEN the user chooses a Speed_Ceiling below the Governed_Speed while Auto_Speed is on, THE Auto_Speed governor SHALL set the Governed_Speed to the new Speed_Ceiling at once, in one `speed` Command.
9. WHILE Auto_Speed is on, THE Auto_Speed governor SHALL take one Governor_Window every 500 ms.
10. WHEN three consecutive counted Governor_Windows at a finite Governed_Speed show Render_Lag or Worker_Lag, THE Auto_Speed governor SHALL lower the Governed_Speed by one Speed_Ladder level, to no lower than the Speed_Floor.
11. WHEN three consecutive counted Governor_Windows at the max Governed_Speed show Render_Lag, THE Auto_Speed governor SHALL lower the Governed_Speed to the highest Speed_Ladder level at or below 0.9 × the measured steps per second ÷ 60, to no lower than the Speed_Floor.
12. WHEN ten consecutive counted Governor_Windows show Headroom, THE Auto_Speed governor SHALL raise the Governed_Speed by one Speed_Ladder level, to no higher than the Speed_Ceiling and to no Failed_Level.
13. WHEN a counted Governor_Window shows none of Render_Lag, Worker_Lag, and Headroom, THE Auto_Speed governor SHALL keep the Governed_Speed and SHALL restart both dwell counts.
14. WHEN the Auto_Speed governor lowers the Governed_Speed within 10 s of raising the Governed_Speed to that level, THE Auto_Speed governor SHALL record the level the Governed_Speed left as a Failed_Level.
15. IF a lowering made for Render_Lag raises the mean render rate of the next three counted Governor_Windows by less than 3 % of the Display_Rate over the mean of the three counted Governor_Windows before the lowering, THEN THE Auto_Speed governor SHALL return to the level before the lowering and SHALL set the Render_Bound latch.
16. WHILE the Render_Bound latch is set, THE Auto_Speed governor SHALL lower the Governed_Speed for Worker_Lag only.
17. WHILE the simulation is paused, a Slingshot aim holds the simulation, or the page is hidden, THE Auto_Speed governor SHALL count no Governor_Window and SHALL keep the Governed_Speed.
18. WHEN a pause, a Slingshot aim, or a hidden page ends, a Governor_Reset occurs, or the Governed_Speed changes, THE Auto_Speed governor SHALL count neither of the next two Governor_Windows.
19. IF a Governor_Window brings no new Snapshot, THEN THE Auto_Speed governor SHALL leave that Governor_Window out of both dwell counts.
20. WHEN a Governor_Reset occurs, THE Auto_Speed governor SHALL clear the Failed_Levels and the Render_Bound latch.
21. WHILE Auto_Speed holds the Governed_Speed below the Speed_Ceiling, THE Scene_Readout and the Scene_Panel SHALL show the reason: Render_Lag, Worker_Lag, a Failed_Level above the Governed_Speed, or the Render_Bound latch.
22. WHEN the Auto_Speed governor changes the Governed_Speed after a Governor_Window, THE Sandbox_UI SHALL send the Governed_Speed in one `speed` Command through the existing path, at least 1.5 s after the previous `speed` Command.
23. THE Auto_Speed governor SHALL send `speed` Commands only.
24. THE Sandbox_UI SHALL estimate the Display_Rate from the requestAnimationFrame timestamps, at no less than 60 Hz.
25. WHEN the page is resized or becomes visible again, THE Sandbox_UI SHALL restart the Display_Rate estimate.
26. THE Scene_Readout and the Scene_Panel SHALL show the Governed_Speed that the newest Snapshot carries.
27. THE Auto_Speed switch SHALL keep the 44-by-44 CSS pixel touch target, keyboard operation, and accessible name of Requirement 17, with an accessible name stating that Auto_Speed changes how fast simulated time runs and not the physics of each step.
28. THE design document SHALL record the control loop with its thresholds, dwell counts, and Speed_Ladder, the reason for each value, and the default of Auto_Speed with its alternative.

### Requirement 56: Auto_Speed Keeps the Physics and Replay Identical (tablet round 3 additions)

**User Story:** As a maintainer, I want the automatic speed to change only how many fixed frames run per second, so that the validated physics, the golden output, and replay stay exactly as they are.

#### Acceptance Criteria

1. THE Auto_Speed governor SHALL change only the number of Kernel_Frames per wall-clock second, leaving the integrator timestep of 0.25 fs, the 6 substeps per Kernel_Frame, and every other per-step quantity unchanged.
2. THE work SHALL edit no Physics_Kernel file.
3. THE Sim_Worker SHALL reach the same state hash at every Kernel_Frame for any session of frame-stamped Commands under any sequence of `speed` Commands as with no `speed` Command.
4. THE Golden_Test output, the Start_Hash_Test cells, and every CLI/Wasm/Worker parity cell SHALL stay byte-identical with Auto_Speed on and with Auto_Speed off.
5. WHEN a session recorded with Auto_Speed on is replayed on the CLI_Harness from the Sim_Worker's frame-stamped log, THE CLI_Harness SHALL reach the Sim_Worker's final state hash.
6. THE Finger_Speed_Map SHALL give the same injected velocity for a pointer speed at every Governed_Speed, so that a gesture's injected velocity and Kick_Energy are the same with Auto_Speed on and off.
7. WHILE Auto_Speed is off, THE Sim_Worker SHALL keep its steps per second unchanged within the measurement tolerance while a render frame is deliberately slowed (Requirement 18.4).
8. WHILE Auto_Speed is on, THE Sandbox_UI SHALL change the Sim_Worker's steps per second from the render rate through the Auto_Speed governor's `speed` Commands only, and THE Sim_Worker SHALL keep stepping without waiting on the renderer.
9. THE performance harness SHALL measure the simulation isolation budget of Requirement 18.4 with Auto_Speed off.
10. THE performance harness SHALL report, with Auto_Speed on, the Governed_Speed changes over 20 s on `knallgas_3d` at a 1× Speed_Ceiling, and on `knallgas_3d` at the max Speed_Ceiling with every render frame deliberately slowed.
11. THE design document SHALL state why the integrator timestep is not varied: a varied timestep changes every trajectory, breaks the Golden_Test, the start-of-feature hashes, the validated results, and CLI/Wasm/Worker replay, and can destabilise the integrator for the fastest bond vibrations.
