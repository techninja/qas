# Requirements Document

## Introduction

This feature builds on three specs in this repository: `.kiro/specs/canvas-first-ui/` (the canvas-first front end, the Lab_Gallery of its Requirement 14, the Toolbar and its Interaction_Contexts, the Audio_Engine, the perf harness), `.kiro/specs/subatomic-expansion/` (the Subatomic_Layer, decay, capture, the Radiation tools and the Geiger_Counter), and `.kiro/specs/physics-platform-buildout/` (the kernel, the golden files and the parity tooling). It adds a game layer of guided lab experiments, a lighter experiment picker that always says what is loaded, a shareable experiment format, and a CPU complexity rating.

The maintainer's feedback, verbatim:

> "Everything else generally working very well, I've been thinking that the 'game' aspect of this really comes in as some kind of tutorial for how to complete a lab experiment. Maybe we should load with one where the answer is for the user to put them together and something happens? in that same line the lab item selection feels heavy handed and gives little obvious indication of what experiment is currently loaded, I'm not sure the best UI here but I'm trying to think it terms of a sharable format that maybe comes with screenshots to entice the user? Some specific kind of rating for CPU complexity? Something to think on as we build out a bunch more of these and need an interface for user selection"

The maintainer framed this as "something to think on". The design therefore records each open decision with a recommended default and its alternatives, and the maintainer confirms them at the first checkpoint.

The guiding rules carried from the previous specs are binding here:

- **Page-side only.** The lab system reads Snapshots and page state and changes the simulation only through Commands the Command_Channel already accepts. The Golden_Test output, the Start_Hash_Manifest cells, and CLI/Wasm/Worker parity stay byte-identical. The only kernel change allowed is a new Lab_Scene in the Scene_Catalog, which gets its own manifest cells through `capture-start --add-new`.
- **Declarative and safe.** A Guided_Lab's success conditions and demonstrations come from a small closed vocabulary of JSON objects. A lab carries no code, so a shared lab can be opened safely.
- **Touch first.** Every new surface works on a tablet with 44 px targets, works from the keyboard, and names its controls for assistive technology.
- **Engineering rules.** The File_Size_Gate (code 150, tests 300, docs 500 lines) runs at each checkpoint. Tests run through `node scripts/test.js node|browser`. The development server on port 6342 is used as found and is never started or stopped by a task.

The work is one spec in four phases, each ending with a checkpoint that stops for the maintainer:

1. **Phase A: Current experiment and picker.** The Current_Experiment_Chip and its Experiment_Details, the Lab_Picker sheet with Thumbnails, and the Complexity_Rating for every built-in scene.
2. **Phase B: Guided labs.** The Lab_Engine, the Condition_Vocabulary, the Lab_Coach with hints and Show_Me demonstrations, tool restrictions and highlights, the Completion_Moment, progress persistence, the Starter_Lab on first visit, and six Launch_Labs, the last two of them Beam_Labs.
3. **Phase C: Experiment packages.** The versioned Experiment_Package format, its validation, file import and export, and Share_Links.
4. **Phase D: Authoring, deferred.** The in-app "save this as an experiment" flow and inline scenes are recorded in the design without tasks.

The canvas-first-ui spec is being revised in parallel to add accordion groups to the Toolbar, and the subatomic-expansion spec to add a radiation analysis panel and sonification. This spec depends on neither revision. It states how a Tool_Highlight finds a Toolbar_Item inside a collapsed Accordion_Group, and the Geiger condition reads the Geiger_Counter's page state, which the analysis panel shares.

**Beam labs revision.** The maintainer's feedback on beams, verbatim:

> "sending things into the beam to see what happens is going to be a great way to introduce players to the concept of high energy 'particles' making real changes to the makeup of the matter they hit over time."

The maintainer also found that the radiation scenes lack a clear emitter or visible emission. In parallel, subatomic-expansion task group 15 adds the Beam_Target_Scene (a steady, visible beam from an Emitter_Marker across an empty target zone), the Beam_Control, the frame-stamped Beam_Command with CLI_Harness parity, the Nuclide_Population mode of the Radiation_Analysis, and the Nucleus_View in the Inspector. canvas-first-ui task 41 adds all 118 elements to the Element_Palette, placed through Z_Placement. Their scene id and exact names are not final, so this spec names them by role. This revision adds:

- the "Into the beam" Guided_Lab, the sixth Launch_Lab (Requirement 33);
- "Turn iodine into xenon" moved to the Beam_Target_Scene, so that its beam is visible and stoppable (Requirement 34);
- the beam settings, demonstrations and highlights a Guided_Lab needs (Requirement 35), and an optional Bonus_Goal (Requirement 36);
- four Condition_Leaf kinds, `transmuted`, `placed`, `beam` and `analysis`, read from the Snapshots, the Radiation_Deliveries and the page state with no new kernel call (Requirements 12 and 13).

The Beam_Labs depend on subatomic-expansion task group 15 (through its checkpoint 16), and "Into the beam" also on canvas-first-ui task 41. The Beam_Target_Scene, the Beam_Control and the Beam_Command belong to subatomic-expansion; this feature adds no kernel change for them.

Out of scope: an account system or server-side sharing, scoring and leaderboards, inline scene descriptions in a package (deferred to Phase D), and any change to the physics.

## Glossary

- **QAS**: The Quantum Atomic Sandbox application in this repository.
- **Physics_Kernel**: The Rust crate in `wasm-kernel/`, the single source of truth for the physics.
- **CLI_Harness**: The native `qas_sim` binary built from `wasm-kernel/src/bin/qas_sim.rs`.
- **Wasm_Build**: The `wasm-pack` build of the Physics_Kernel in `src/vendor/wasm-kernel/`.
- **Sim_Worker**: The Web Worker (`src/sim/simWorker.js`, `src/sim/simCore*.js`) that steps the Wasm_Build on its own loop.
- **Command**: One Sim_Worker command message (for example `loadScene`, `clear`, `setBounds`, `addAtom`, `addAtomZ`, `removeAtom`, `trap`, `impulse`, `spark`, `fireIgnition`, `bath`, `gamma`, `config`, `tickle`, `subatomic`, `decayScale`, `crossSectionScale`, `rangeScale`, `particle`, `emitNucleon`, `pause`, `speed`, and, from subatomic-expansion task group 15, the Beam_Command).
- **Command_Channel**: The Sim_Worker command protocol (`src/sim/simProtocol*.js`, `src/sim/simCore*Cmds.js`) that carries Commands.
- **Commands_File**: The CLI_Harness `--commands` JSON file of frame-stamped Commands.
- **Snapshot**: One read-only simulation frame the Sim_Worker publishes: header, Observables, atoms, bonds, bond events, compositions, particles, track vertices and photon rays (`src/sim/simProtocolLayout.js`).
- **Observables**: The per-frame scalar block of a Snapshot, including the temperature `OBS.T` (`src/sim/wasmBridgeViews.js`).
- **Atom_Composition**: The per-atom (Z, N, e) a Snapshot carries (subatomic-expansion Requirement 2).
- **Subatomic_Layer**: The scene-level flag that enables the subatomic processes (subatomic-expansion Requirement 1).
- **Decay_Clock**, **Cross_Section_Scale**, **Range_Scale**: The illustrative time, capture and range factors of the subatomic-expansion spec.
- **Decay_Speed_Control** / **Auto_Clock**: The Sandbox_UI control that sets the Decay_Clock factor, and its Auto mode, which holds the shortest half-life present at about 1 s at 1× (subatomic-expansion Requirement 42).
- **Transmutation**: A change of an atom's Z, recorded as the atom id, the Z before, the Z after and the frame.
- **Decay_Event** / **Capture_Event**: One decay, and one neutron or proton capture, as a row of the Radiation_Delivery with the atom's page id and its Z and N before and after (subatomic-expansion Requirements 8 and 31).
- **Radiation_Delivery**: The message the Sim_Worker posts after each Snapshot whose frames produced radiation data, with the Particle_Births, Decay_Events, Capture_Events and Interaction_Events of every frame since the previous Snapshot (subatomic-expansion Requirement 44.4); the page receives every one in order.
- **Transmutation_Ledger**: The per-epoch list of Transmutations that the lab keeps from the Radiation_Deliveries and the Snapshot compositions.
- **Coulomb_Barrier**: The kinetic energy a proton must exceed before a nucleus can capture it, V_C = 1.44 MeV·fm × Z / (1.2 fm × (1 + A^⅓)) in the Physics_Kernel (subatomic-expansion Requirement 32.1).
- **Nuclide_Table**: The subatomic-expansion table of nuclide masses, half-lives, decay modes and branchings (NUBASE2020 and AME2020) that the Physics_Kernel and the page share.
- **Z_Placement**: The Sim_Worker `addAtomZ` channel that places an atom by proton count (subatomic-expansion Requirement 41).
- **Page_Elements**: The 16 elements the Place_Tool places through `addAtom`: H, C, N, O, F, Na, Mg, P, S, Cl, Ar, K, Ca, Fe, Br and I.
- **Beam_Target_Scene**: The Scene_Catalog scene that subatomic-expansion task group 15 adds: a steady, visible scene beam from an Emitter_Marker across an empty target zone. Its id is not final.
- **Emitter_Marker**: The on-canvas mark of a scene beam's source, from subatomic-expansion task group 15.
- **Beam_Control**: The Sandbox_UI control, from subatomic-expansion task group 15, that sets the scene beam's particle (neutron, or proton), its energy preset, and on or off.
- **Beam_Command**: The frame-stamped scene-beam Command, with CLI_Harness parity, that subatomic-expansion task group 15 adds: on or off, with the particle and energy preset where the Beam_Control sends them in it. Its name is not final.
- **Beam_Path**: The region the scene beam crosses, as the Beam_Control's page state gives it: the beam axis from the Emitter_Marker and a half-width in pm.
- **Radiation_Analysis**: The Floating_Panel of subatomic-expansion Requirement 44 with its Energy, Detector, Tracks and Spectrum modes, opened by the `analysis` Toolbar_Item.
- **Nuclide_Population**: The Radiation_Analysis mode, from subatomic-expansion task group 15, that plots each nuclide's count over time.
- **Nucleus_View**: The Inspector view of the selected atom's nucleus, from subatomic-expansion task group 15.
- **Beam_Lab**: A Guided_Lab on the Beam_Target_Scene: "Turn iodine into xenon" and "Into the beam".
- **Illustrative_Marker**: The UI label that marks a modelled quantity as illustrative rather than exact.
- **KernelConfig_Preset**: A named kernel configuration (`wasm-kernel/src/physics/config.rs`), chosen with the `config` Command.
- **Scene_Catalog**: The Rust scene definitions in `wasm-kernel/src/scenes.rs`, loaded by id.
- **Lab_Scene**: A Scene_Catalog scene added by this feature for a Guided_Lab.
- **Experiment_Catalog**: The display metadata in `src/data/experimentCatalog*.js`.
- **Layman_Title**: An entry's plain-language title (canvas-first-ui Requirement 14).
- **Sandbox_UI**: The sandbox page in `src/pages/sandbox/` and its components.
- **Lab_Gallery**: The full-canvas experiment picker of canvas-first-ui Requirement 14 (`src/sim/labGallery.js`, `src/components/organisms/lab-gallery/`), which the Lab_Picker replaces.
- **Experiment_HUD**: The `#expGuideHud` element that shows the staged scene's title, state badge, prompt and product rows (`src/sim/experimentHud.js`).
- **Toolbar**: The movable control bar over the canvas (`<app-toolbar>`).
- **Toolbar_Item**: One Toolbar button, keyed by its `data-toolbar-item` key (`src/utils/toolbarItems.js`).
- **Tool**: A selectable pointer-interaction mode; exactly one Tool is active at a time.
- **Explore_Tool**: The Tool that selects and pans (canvas-first-ui Requirement 38).
- **Interaction_Context**: A labelled Toolbar group of Tools: Explore, Push/pull, Build and Radiation (`src/utils/toolbarContexts.js`).
- **Accordion_Group**: An Interaction_Context drawn as a group that can collapse to its header, from the canvas-first-ui revision in progress.
- **Toolbar_Overflow**: The Toolbar's More menu holding the items that do not fit the row.
- **Toolbar_Handle**: The small affordance the Toolbar shows while it autohides.
- **Tool_Chip** / **Mode_Chip**: The chip naming the active Tool on the Toolbar_Handle, and the on-canvas chip naming an active editing mode.
- **Selection**: The selected atom or molecule shown in the Inspector.
- **Inspector**: The panel that shows the selected atom's or molecule's properties.
- **Place_Tool** / **Element_Palette**: The Build Tool that places the armed element at a tapped point through `addAtom` (a Page_Element) or Z_Placement (any other element), and its element picker, which offers all 118 elements from canvas-first-ui task 41 on.
- **Placed_Atom**: An atom that the Place_Tool or a Show_Me placed since the last load, reset or clear.
- **Optical_Tweezer** / **Force_Hand**: The gentle grab Tool and the strong grab Tool that drags atoms 1:1 and tears bonds, both through `trap` Commands.
- **Geiger_Counter**: The Radiation Tool that places a detector disc and counts the particles that cross it (`src/pages/sandbox/sandboxFieldRadiationGeiger.js`).
- **Radioactive_Source**: The Radiation Tool that places an emitter of a chosen particle kind.
- **Floating_Panel**: A movable control surface over the canvas.
- **Audio_Engine**: The audio module (`src/utils/audioSynth.js` and its parts) that reads Snapshots and is off by default.
- **Mixer_Channel**: One Audio_Mixer channel with its own fader and mute (`src/utils/audioChannels.js`); the `cue` channel carries the reaction cue.
- **Calm_Preset**: The Audio_Mixer preset that caps every channel at 60 % of its default.
- **Reduced_Motion**: The `prefers-reduced-motion` user or system setting.
- **Startup_Loader** / **Boot_Stage** / **Page_Ready**: The loading screen, its staged boot steps (`app`, `worker`, `kernel`, `scene`, `frame`), and the `data-ready` signal on `<html>` (canvas-first-ui Requirement 44).
- **Renderer_Readout**: The Developer_Drawer block that reports the renderer drawn and whether WebGPU is available (`src/pages/sandbox/sandboxRendererReadout.js`).
- **Renderer_Path**: The renderer kind the orbital layer draws with: `webgpu`, `splat-canvas`, or `canvas` (`src/sim/splat/splatStatus.js`).
- **Reference_Device**: The perf harness's Playwright Chromium at 1024 × 768 and device scale factor 1 (`scripts/perf/perfBudgets.js`).
- **Zoom_Fit**: The camera framing that shows the whole stage (canvas-first-ui Requirement 36).
- **Golden_Test**: The Rust test that compares CLI_Harness output with the recorded golden files under preset `legacy-40a8639`.
- **Start_Hash_Test** / **Start_Hash_Manifest**: The test that replays every recorded scene × preset cell, and its manifest `wasm-kernel/tests/golden/start/manifest.json`.
- **Parity_Gates**: The gates that compare the CLI_Harness, the Wasm_Build and the Sim_Worker, run by `npm run check`.
- **File_Size_Gate**: The line limits of `scripts/spec.js` (code 150, tests 300, docs 500 lines) run at each checkpoint over the files changed since the previous one; `.kiro/specs`, Rust files and `.check/` are outside it.
- **Size_Record**: A table of file sizes and their growth since the previous checkpoint, written in the design's as-built notes.
- **Picker_Entry**: One item the Lab_Picker lists: a Guided_Lab or a Free_Scene.
- **Free_Scene**: A Picker_Entry with no Guided_Lab: an Experiment_Catalog scene, or an Experiment_Package without a Guided_Lab.
- **Free_Play**: Running a scene with no Guided_Lab, after Skip, Exit guide, Free play or Keep playing.
- **Current_Experiment_Chip**: The always-visible compact chip over the canvas that names the loaded Picker_Entry and its progress or state.
- **Experiment_Details**: The panel the Current_Experiment_Chip opens, with the entry's description, steps or product rows, and its controls.
- **Edited_Marker**: The "edited" mark the Current_Experiment_Chip shows after the user adds or erases atoms since the last load.
- **Lab_Picker**: The experiment picker sheet that replaces the Lab_Gallery dialog.
- **Picker_Card**: One Picker_Entry's card in the Lab_Picker.
- **Lab_Details**: The view inside the Lab_Picker that shows one Picker_Entry before it loads.
- **Continue_Section** / **Featured_Section**: The Lab_Picker sections of unfinished Guided_Labs and of the Launch_Labs ("Start here").
- **Thumbnail** / **Screenshot**: A Picker_Entry's 400 × 250 px card image and its 800 × 500 px detail images.
- **Thumbnail_Script**: The script `scripts/labs/captureThumbs.js` that captures Thumbnails and Screenshots from the served page with Playwright.
- **Complexity_Rating**: An integer from 1 (Very light) to 5 (Very heavy) that rates how much of a device's processing an entry uses.
- **Load_Index**: max(R / 16.67, 60 / F), where R is the 95th-percentile render frame time in ms at 1× speed and F the Sim_Worker frames per second at maximum speed, on the Reference_Device.
- **Tablet_Factor**: The factor 2 by which a mid-range tablet is taken to be slower than the Reference_Device (a default for the maintainer to confirm).
- **Projected_Load**: The Tablet_Factor times the Load_Index.
- **Complexity_Script**: The script `scripts/labs/measureComplexity.js` that measures every built-in entry and writes the Ratings_File.
- **Ratings_File**: The committed file `src/data/complexityRatings.json` of measured Complexity_Ratings and the estimate coefficients.
- **Complexity_Estimator** / **Complexity_Estimate**: The page module that rates an entry without a Ratings_File record from its atom count and layers, and the rating it gives.
- **Device_Probe** / **Device_Speed**: The page module that measures the device against the Reference_Device, and the ratio of the device's render frame time to the Reference_Device's on the same entry and Renderer_Path.
- **Slow_Device_Warning**: The "may run slowly here" badge and note on a Picker_Entry predicted to overload the device.
- **Guided_Lab**: A scene with a Lab_Goal, ordered Lab_Steps, a Lab_Summary and an optional Bonus_Goal.
- **Bonus_Goal**: A Guided_Lab's optional extra goal, shaped like a Lab_Step, that does not count toward the lab's completion.
- **Lab_Goal**: The one-sentence aim of a Guided_Lab.
- **Lab_Step**: One step of a Guided_Lab: title, instruction, Hints, Success_Condition, optional Tool_Restriction, Tool_Highlight and Show_Me.
- **Hint**: One escalating help text of a Lab_Step.
- **Success_Condition**: The declarative test that completes a Lab_Step, built from the Condition_Vocabulary.
- **Condition_Vocabulary**: The closed set of Condition_Leaf kinds and Combinators a Success_Condition may use.
- **Condition_Leaf** / **Combinator**: A single test of the Condition_Vocabulary, and the `all` and `any` groupings of tests.
- **Atom_Selector**: A JSON object that picks atoms by formula, element or nuclide, optionally nearest a point given as box fractions.
- **Lab_Observation**: The summary of one Snapshot, the Transmutation_Ledger and the page state that the Condition_Evaluator reads.
- **Step_Baseline**: The Lab_Observation recorded when a Lab_Step becomes current; relative counts are measured from it.
- **Lab_Start_Baseline**: The Step_Baseline of Lab_Step 1 in the current epoch, against which a Bonus_Goal is measured.
- **Lab_Observer**: The pure module that derives a Lab_Observation (`src/sim/labObserve.js`).
- **Condition_Evaluator**: The pure module that evaluates a Success_Condition (`src/sim/labConditionEval.js`).
- **Lab_Engine**: The page module that runs a Guided_Lab's steps, baselines, restrictions and completion.
- **Lab_Coach**: The on-canvas card that shows the current Lab_Step with its Hint, Show_Me and Skip controls.
- **Hint_Ladder**: The rule that reveals a Lab_Step's Hints one at a time and then promotes Show_Me.
- **Nudge_Delay**: The 25 s of unpaused time on a Lab_Step after which the Lab_Coach offers a Hint.
- **Show_Me**: A Lab_Step's demonstration: a list of Demo_Actions that performs the step for the user.
- **Demo_Action**: One step of a Show_Me from the closed set `tool`, `arm`, `place`, `drag`, `action`, `geiger`, `source`, `select`, `wait`, `beam`, `analysis`.
- **Demo_Runner**: The page module that performs a Show_Me through the existing Tool paths and Commands.
- **Tool_Restriction**: A Lab_Step's list of the Restrictable_Items it allows; the others take a disabled face.
- **Tool_Highlight**: A Lab_Step's list of Toolbar_Items, and optionally the Beam_Control, to mark with a ring.
- **Tool_Gate**: The module that applies Tool_Restrictions and Tool_Highlights to the Toolbar.
- **Restrictable_Item**: A Tool other than the Explore_Tool, or one of the Toolbar actions Heat, Cool, Spark and Clear.
- **Always_Available_Item**: Every Toolbar_Item that is not a Restrictable_Item, such as Lab, Reset, Pause, Audio and Fullscreen.
- **Reveal_Target**: The visible control that a Tool_Highlight marks when its Toolbar_Item is hidden.
- **Completion_Moment**: The short celebration shown when a Guided_Lab's last Lab_Step completes.
- **Celebration_Cue**: The completion sound the Audio_Engine plays on the `cue` Mixer_Channel.
- **Lab_Summary**: A Guided_Lab's "what happened" and "why" texts, with an optional equation and ΔH.
- **Lab_Progress** / **Lab_Progress_Store**: The per-lab progress record and the module that keeps it in the `ui.labs` record.
- **First_Visit**: A page load with no `ui.labs` record or with its first-visit flag unset.
- **Starter_Lab**: The Guided_Lab the page opens on a First_Visit: "Make water".
- **Launch_Labs**: The six Guided_Labs this feature ships, from easy to advanced.
- **Welcome_Back_Card**: The card a returning visitor with an unfinished Guided_Lab sees at load.
- **Lab_Boot**: The boot module that chooses between the Starter_Lab, the Welcome_Back_Card, a Share_Link and the plain boot scene.
- **Lab_Walkthrough_Test**: The node test that solves every Built_in_Package with its own Show_Me demonstrations against the real Wasm_Build.
- **Experiment_Package**: The versioned JSON format that holds a Scene_Ref, Layer_Settings, an optional Guided_Lab, Package_Meta, Package_Media and a complexity block.
- **Package_Schema**: The JSON Schema document that describes the Experiment_Package.
- **Scene_Ref**: A package's scene: a Scene_Catalog id with an optional seed, or an empty box.
- **Layer_Settings**: A package's optional KernelConfig_Preset, Subatomic_Layer flag, Decay_Clock (a factor, or Auto), Cross_Section_Scale, Range_Scale and beam setting.
- **Package_Meta**: A package's title, hook, description, author, tags, Difficulty, estimated minutes and category.
- **Difficulty**: One of Beginner, Intermediate and Advanced.
- **Package_Media**: A package's Thumbnail and Screenshots.
- **Built_in_Package**: An Experiment_Package committed in `src/data/labs/`.
- **Package_Validator**: The page module that checks an Experiment_Package against the Package_Schema rules and limits.
- **Package_Codec** / **Canonical_Form**: The serializer and parser of Experiment_Packages, and the one text form the serializer writes.
- **Package_File**: An Experiment_Package saved as a `.qaslab.json` file.
- **Share_Link** / **Link_Limit**: A page URL whose fragment carries a Built_in_Package id or a compressed package, and the 4,000-character cap on that fragment.
- **Import_Review**: The dialog that shows an imported package before anything loads.
- **Authoring_Flow**: The deferred in-app "save this as an experiment" flow.
- **Inline_Scene**: A scene described inside a package rather than referenced by id; deferred.
- **Phase_Checkpoint**: The checkpoint task that ends each phase.
- **Touch_Check**: The live Playwright check on the served page at 390 × 844, 768 × 1024 and 1024 × 768 with touch and at 1280 × 800 with a mouse.

## Requirements

### Requirement 1: Page-Side Labs and Byte-Identical Kernel Output

**User Story:** As the maintainer, I want the lab system to live in the page and use only the existing Commands, so that the kernel, the golden files and parity stay exactly as they are.

#### Acceptance Criteria

1. THE Lab_Engine, the Demo_Runner, the Lab_Picker and the Lab_Boot SHALL change the simulation only by sending Commands of the kinds the Command_Channel accepted at the start of this feature, and the Beam_Command.
2. THE Golden_Test SHALL pass against the golden files recorded before this feature, with preset `legacy-40a8639`.
3. THE Start_Hash_Test SHALL pass for every scene × preset cell recorded in the Start_Hash_Manifest at the start of this feature, with no entry added to `allowed_changes` by this feature.
4. WHEN this feature adds a Lab_Scene, THE QAS repository SHALL record that scene's cells in the Start_Hash_Manifest as new cells through `node scripts/golden/capture-start.js --check --add-new`.
5. THE Parity_Gates SHALL pass at every Phase_Checkpoint, with the CLI_Harness, the Wasm_Build and the Sim_Worker bitwise equal on every scene they compared at the start of this feature.
6. THE Physics_Kernel SHALL change in this feature only by the addition of Lab_Scene definitions to the Scene_Catalog.
7. WHILE no Guided_Lab runs, THE Sandbox_UI SHALL send for each user input the same Commands it sent at the start of this feature.

### Requirement 2: Current Experiment Chip

**User Story:** As a student on a tablet, I want to see at a glance which experiment is loaded and how far I am, so that I always know where I am.

#### Acceptance Criteria

1. THE Current_Experiment_Chip SHALL be visible over the canvas from Page_Ready onward, including while the Toolbar autohides and while every Floating_Panel is hidden.
2. THE Current_Experiment_Chip SHALL show the loaded Picker_Entry's category icon and its Layman_Title, or its name when it has no Layman_Title.
3. WHILE a Guided_Lab runs, THE Current_Experiment_Chip SHALL show "Step k of n" and a progress ring, where k is the current Lab_Step number and n the number of Lab_Steps.
4. WHILE a Free_Scene with expected products is loaded, THE Current_Experiment_Chip SHALL show the highest verdict reached (waiting, partial or complete) as a status word and a status dot.
5. WHEN the user adds or erases an atom after a load or reset, THE Current_Experiment_Chip SHALL show the Edited_Marker until the next load, reset or clear.
6. WHEN the field is cleared, THE Current_Experiment_Chip SHALL show "Empty field".
7. WHEN a load starts, THE Current_Experiment_Chip SHALL show the incoming entry's title with a loading state within one animation frame, and WHEN the load completes, THE Current_Experiment_Chip SHALL show the loaded state within one animation frame.
8. THE Current_Experiment_Chip SHALL be at least 44 × 44 CSS px, SHALL have an accessible name that states the full title and the progress or state, and SHALL open the Experiment_Details on a tap, a click, Enter or Space.
9. THE Current_Experiment_Chip SHALL truncate a title wider than its maximum width, the smaller of 60 % of the viewport width and 360 CSS px, with an ellipsis, and SHALL keep the full title in its accessible name.
10. THE Current_Experiment_Chip SHALL keep a gap of at least 8 CSS px to the bounding boxes of the Toolbar, the Toolbar_Handle, the Mode_Chip and the Lab_Coach at every Touch_Check viewport and every Toolbar position.

### Requirement 3: Experiment Details

**User Story:** As a student, I want one place that tells me about the loaded experiment and lets me reset or change it, so that I do not hunt through panels.

#### Acceptance Criteria

1. WHEN the user activates the Current_Experiment_Chip, THE Experiment_Details SHALL open anchored to the chip and show the entry's title, technical name, formula, ΔH, description, Illustrative_Markers and state badge.
2. WHILE a Free_Scene with expected products is loaded, THE Experiment_Details SHALL show each expected product's live count against its minimum count and the highest verdict reached.
3. WHILE a Guided_Lab runs, THE Experiment_Details SHALL show the Lab_Goal and every Lab_Step's title, each marked done, current or upcoming.
4. THE Experiment_Details SHALL offer Reset and Change experiment, and WHILE a Guided_Lab runs, THE Experiment_Details SHALL also offer Restart lab and Exit guide.
5. WHEN the user activates Change experiment, THE Experiment_Details SHALL close and open the Lab_Picker.
6. WHEN the user presses Escape, taps outside the Experiment_Details, or activates the Current_Experiment_Chip again, THE Experiment_Details SHALL close and return focus to the Current_Experiment_Chip.
7. THE Experiment_Details SHALL fit within 92 % of the viewport height at every Touch_Check viewport and SHALL scroll its body when its content is taller.
8. WHEN the Current_Experiment_Chip and the Experiment_Details are in place, THE Sandbox_UI SHALL retire the Experiment_HUD element and keep the reaction announcement of `src/sim/reactionRules.js`: the ring waves, the sound and the reaction-log line.

### Requirement 4: Lab Picker Layout

**User Story:** As a student, I want a lighter experiment picker that keeps the current scene in view, so that choosing an experiment does not feel like leaving the sandbox.

#### Acceptance Criteria

1. THE Lab_Picker SHALL replace the full-canvas Lab_Gallery dialog and SHALL open from the Toolbar `lab` Toolbar_Item and from the Experiment_Details Change experiment control.
2. WHILE the viewport is at least 768 CSS px wide and wider than it is tall, THE Lab_Picker SHALL open as a side sheet from the left edge, between 360 and 480 CSS px wide, with the rest of the canvas visible beside it.
3. WHILE the viewport is narrower than 768 CSS px or taller than it is wide, THE Lab_Picker SHALL open as a bottom sheet at 62 % of the viewport height, with a grab handle that expands the sheet to 92 % and that dismisses the sheet when dragged down by at least 30 % of the sheet height.
4. THE Lab_Picker SHALL keep the simulation's pause state and speed as they were when it opened.
5. THE Lab_Picker SHALL be a modal dialog: focus moves into the sheet when it opens, Tab and Shift+Tab stay inside it, Escape closes it, and focus returns to the control that opened it.
6. WHEN the user taps the scrim outside the sheet, THE Lab_Picker SHALL close.
7. WHEN the user opens the Lab_Picker, THE Lab_Picker SHALL show its first section within 300 ms on the Reference_Device.
8. THE Lab_Picker SHALL keep the behaviour of canvas-first-ui Requirement 14: category groups, the Layman_Title as the card title, search over name, formula and tags, tag filters, loading by Scene_Catalog id, and a card for every Experiment_Catalog entry.

### Requirement 5: Picker Organisation, Search and Filters

**User Story:** As a student, I want the picker to show what to try first, what I was doing and everything else by topic, so that I can find an experiment quickly as the catalog grows.

#### Acceptance Criteria

1. THE Lab_Picker SHALL list its sections in this order: the Continue_Section, the Featured_Section, then one section per category in the `LAB_CATEGORIES` order.
2. THE Continue_Section SHALL list the Guided_Labs that the Lab_Progress records as started and not completed, most recently played first, at most 3, and THE Lab_Picker SHALL hide the Continue_Section while it has no entry.
3. THE Featured_Section SHALL list the Launch_Labs in their launch order under the heading "Start here".
4. THE Lab_Picker SHALL list each Picker_Entry in exactly one category section, with Guided_Labs before Free_Scenes, each kind in launch or catalog order.
5. THE Lab_Picker SHALL search the title, hook, technical name, formula, description and tags of every Picker_Entry, folding case and sub- and superscript digits as the Lab_Gallery search does.
6. THE Lab_Picker SHALL offer the filters Guided only, Difficulty, Runs well here (no Slow_Device_Warning) and tag, and SHALL list only the entries that pass every active filter and the search.
7. THE Lab_Picker SHALL hide Validation-category entries by default and SHALL offer a control, labelled with their count, that shows them.
8. WHILE a filter or a search is active, THE Lab_Picker SHALL hide the Continue_Section and the Featured_Section and list the matching entries by category.
9. IF no entry passes the filters and the search, THEN THE Lab_Picker SHALL show "No experiments match" with a Clear filters control.

### Requirement 6: Picker Cards and Lab Details

**User Story:** As a student, I want each experiment to show a picture, a one-line hook, how hard and how heavy it is, so that I am drawn in and can choose well.

#### Acceptance Criteria

1. THE Picker_Card SHALL show the entry's Thumbnail, title, one-line hook, Complexity_Rating badge and up to 3 tags, and for a Guided_Lab also its Difficulty and estimated minutes.
2. THE Picker_Card SHALL give each tappable area at least 44 × 44 CSS px and SHALL have an accessible name with the title, the kind (guided lab or free scene), the Difficulty where it has one, and the Complexity_Rating word.
3. WHERE an entry has no Thumbnail, THE Picker_Card SHALL show the entry's category icon on a tile of the Thumbnail's size.
4. THE Picker_Card SHALL load its Thumbnail lazily into a box of fixed width and height, so that a loading image moves no card.
5. WHEN the user activates a Picker_Card, THE Lab_Picker SHALL show that entry's Lab_Details inside the sheet, with a Back control that returns to the list at the same scroll position.
6. THE Lab_Details SHALL show up to 3 Screenshots, or the Thumbnail when there are none, the description, the Lab_Goal and number of Lab_Steps of a Guided_Lab, the Illustrative_Markers, the Complexity_Rating with its word, the Slow_Device_Warning where it applies, and the tags.
7. WHEN the user activates Start lab in the Lab_Details of a Guided_Lab, THE Lab_Picker SHALL close and THE Lab_Engine SHALL load the lab's Scene_Ref and start at Lab_Step 1.
8. WHEN the user activates Free play in the Lab_Details of a Guided_Lab, or Load in the Lab_Details of a Free_Scene, THE Lab_Picker SHALL close and load the entry's scene without a Guided_Lab, framed at the Zoom_Fit.
9. WHILE the Lab_Details show more than one Screenshot, THE Lab_Details SHALL change the Screenshot on a horizontal swipe, on the previous and next controls, and on the left and right arrow keys.

### Requirement 7: Thumbnails and Screenshots

**User Story:** As the maintainer, I want the card pictures captured by a script from the real page, so that adding an experiment does not mean hand-making images.

#### Acceptance Criteria

1. THE Thumbnail_Script SHALL capture one Thumbnail for every Experiment_Catalog entry and every Built_in_Package, and the Screenshots each Built_in_Package lists, from the served sandbox page with the repository's Playwright.
2. THE Thumbnail_Script SHALL use the page at `http://localhost:6342/sandbox` by default and, IF the page is unreachable, THEN THE Thumbnail_Script SHALL print the reason and exit with code 1, starting and stopping no server.
3. THE Thumbnail_Script SHALL capture each entry on its catalog layout seed, at its configured capture frame, framed at the Zoom_Fit, with an image of the canvas layers only, so that the Toolbar, panels, chips and HUDs are out of the image.
4. THE Thumbnail_Script SHALL write each Thumbnail as a 400 × 250 px WebP of at most 40 KB to `src/data/thumbs/<entry id>.webp` and each Screenshot as an 800 × 500 px WebP of at most 120 KB to `src/data/thumbs/<entry id>-<n>.webp`.
5. THE Thumbnail_Script SHALL accept `--only=<ids>`, which recaptures only the listed entries and leaves the other files unchanged.
6. WHEN the Thumbnail_Script finishes, THE Thumbnail_Script SHALL print each file's size and the total, for the checkpoint's Size_Record.
7. THE QAS repository SHALL contain a node test that fails when an Experiment_Catalog entry or a Built_in_Package has no Thumbnail, or when a Thumbnail or Screenshot breaks its dimensions, byte limit or WebP signature.

### Requirement 8: Complexity Rating

**User Story:** As a student on a modest tablet, I want to know how heavy an experiment is before I start it, so that I pick one my device runs smoothly.

#### Acceptance Criteria

1. THE Complexity_Rating SHALL be an integer from 1 to 5 shown with the words Very light, Light, Medium, Heavy and Very heavy.
2. THE Complexity_Script SHALL measure on the Reference_Device, for every Experiment_Catalog entry and every Built_in_Package and for every Renderer_Path the device offers, the 95th-percentile render frame time R in ms at 1× speed and the Sim_Worker frames per second F at maximum speed, with the perf harness instruments of `scripts/perf/perfProbe.js`.
3. THE Complexity_Script SHALL compute the Load_Index as max(R / 16.67, 60 / F) and the Projected_Load as the Tablet_Factor times the Load_Index.
4. THE Complexity_Script SHALL assign Complexity_Rating 1 to a Projected_Load below 0.2, 2 below 0.4, 3 below 0.8, 4 below 1.6, and 5 to any other Projected_Load.
5. THE Complexity_Script SHALL measure each entry in its busiest phase: a scene with an ignition after the ignition fires, a Subatomic_Layer scene after its first decay or capture, and a Built_in_Package while its Show_Me demonstrations run.
6. THE Complexity_Script SHALL write the Ratings_File with, per entry, the atom count, the layers, R and the Complexity_Rating per Renderer_Path, F, the Reference_Device record and the measurement date, and SHALL record an unmeasured Renderer_Path as null.
7. THE Complexity_Script SHALL use the page at `http://localhost:6342/sandbox` by default, starting and stopping no server.
8. THE QAS repository SHALL contain a node test that fails when an Experiment_Catalog entry or a Built_in_Package has no Ratings_File record or when a record breaks the Ratings_File schema.
9. FOR ALL Load_Index values a ≤ b, the Complexity_Rating of a SHALL be at most the Complexity_Rating of b, and every Complexity_Rating SHALL lie between 1 and 5 (monotonicity property).

### Requirement 9: Complexity Estimate for Unmeasured Entries

**User Story:** As a student opening a shared experiment, I want a rating even when nobody measured it, so that I still know what to expect.

#### Acceptance Criteria

1. WHERE an entry has no Ratings_File record for its Scene_Ref and Layer_Settings, THE Complexity_Estimator SHALL compute a Complexity_Estimate from the atom count, the Subatomic_Layer flag, the charge model of the KernelConfig_Preset, whether the box is periodic in three dimensions, and the Renderer_Path.
2. THE Complexity_Script SHALL fit the Complexity_Estimate coefficients by non-negative least squares on the measured records and SHALL write the coefficients to the Ratings_File.
3. THE Lab_Picker SHALL show a Complexity_Estimate with the label "estimated".
4. WHERE an entry references a Scene_Catalog scene that has a Ratings_File record, THE Complexity_Estimator SHALL give a Complexity_Estimate of at least that scene's measured Complexity_Rating.
5. THE Complexity_Estimator SHALL compute the rating of an imported Experiment_Package on the device and SHALL disregard the package's own complexity block.
6. FOR ALL atom counts m ≤ n and layer sets A ⊆ B, the Complexity_Estimate for (m, A) SHALL be at most the Complexity_Estimate for (n, B) (monotonicity property).

### Requirement 10: Slow-Device Warning

**User Story:** As a student on a weak device, I want the picker to warn me about experiments my device will struggle with, so that I am not surprised by a stutter.

#### Acceptance Criteria

1. THE Device_Probe SHALL read the Renderer_Path from the orbital layer state that the Renderer_Readout reads.
2. WHILE the loaded entry runs at 1× in a visible tab, THE Device_Probe SHALL measure the median render frame time over at least 120 drawn frames and SHALL compute the Device_Speed as that time divided by the loaded entry's Reference_Device render frame time on the same Renderer_Path, clamped to the range 0.25–16.
3. THE Device_Probe SHALL take the render frame times from the page's existing render loop timing.
4. WHILE the Device_Speed is known, THE Lab_Picker SHALL show the Slow_Device_Warning on each entry whose Device_Speed times Load_Index on the device's Renderer_Path is at least 0.9.
5. WHILE the Device_Speed is unknown, THE Lab_Picker SHALL show the Slow_Device_Warning on each entry with a Complexity_Rating of 4 or 5 when the Renderer_Path is `canvas` or `navigator.hardwareConcurrency` is at most 4.
6. WHERE the Renderer_Path is `canvas` or `splat-canvas` and an entry has more than 64 atoms (the Canvas cloud limit), THE Lab_Details SHALL state that the orbital clouds draw as a plain glow on this device.
7. THE Lab_Picker SHALL keep Start lab, Free play and Load available on an entry with a Slow_Device_Warning.
8. FOR ALL entries and Device_Speeds d1 ≤ d2, the predicted load at d1 SHALL be at most the predicted load at d2, and the Slow_Device_Warning SHALL show exactly when the predicted load is at least 0.9 (monotonicity property).

### Requirement 11: Guided Lab Model

**User Story:** As an educator, I want an experiment to come with a goal and ordered steps, so that a student learns by doing it.

#### Acceptance Criteria

1. THE Guided_Lab SHALL hold a Scene_Ref, optional Layer_Settings, a Lab_Goal of at most 120 characters, 1 to 12 ordered Lab_Steps, a Lab_Summary, and an optional Bonus_Goal.
2. THE Lab_Step SHALL hold an id, a title of at most 40 characters, an instruction of at most 280 characters, 0 to 3 Hints of at most 200 characters each, one Success_Condition, an optional Tool_Restriction, an optional Tool_Highlight, and an optional Show_Me of 1 to 16 Demo_Actions.
3. THE Lab_Summary SHALL hold a "what happened" text and a "why" text of at most 600 characters each, and an optional equation and ΔH.
4. THE Scene_Ref SHALL name either a Scene_Catalog id with an optional layout seed, or an empty box with its width, height and depth in pm, its bath temperature in K and its γ.
5. WHEN a Guided_Lab loads, THE Lab_Engine SHALL send, after the scene load, the existing `config`, `subatomic`, `decayScale`, `crossSectionScale` and `rangeScale` Commands, and then the Commands the Beam_Control sends for the beam setting, for each setting the Layer_Settings give, in that order.
6. WHEN an empty-box Scene_Ref loads, THE Lab_Engine SHALL send the existing `clear`, `setBounds`, `bath` and `gamma` Commands with the Scene_Ref's values, in that order.
7. WHERE Layer_Settings set a Decay_Clock, Cross_Section_Scale or Range_Scale, THE Experiment_Details and the Lab_Details SHALL show that factor with an Illustrative_Marker.
8. THE Guided_Lab SHALL hold its texts as plain Unicode text.
9. FOR ALL valid Layer_Settings and Scene_Refs, THE Lab_Engine SHALL send exactly the Commands of criteria 5 and 6 for the values set, in the fixed order, and no layer Command for empty Layer_Settings (mapping property).

### Requirement 12: Condition Vocabulary

**User Story:** As an educator, I want to say when a step is done in a few safe words, so that a lab can be shared without carrying code.

#### Acceptance Criteria

1. THE Condition_Vocabulary SHALL consist of the 15 Condition_Leaf kinds `molecules`, `atoms`, `changed`, `bonds`, `near`, `tool`, `action`, `geiger`, `selected`, `elapsed`, `temperature`, `transmuted`, `placed`, `beam` and `analysis`, and the Combinators `all` and `any`.
2. THE Success_Condition SHALL be a JSON object whose `kind` names one Condition_Vocabulary member and whose other keys are only the parameters that member defines.
3. THE Condition_Evaluator SHALL evaluate a Success_Condition from the Step_Baseline and the current Lab_Observation only.
4. THE `molecules` leaf SHALL compare with a value the number of molecules with a given formula, counted as the increase since the Step_Baseline by default or as the total when its `measure` is `total`.
5. THE `atoms` leaf SHALL compare with a value the number of atoms of a given element symbol or nuclide, counted as the increase since the Step_Baseline by default or as the total when its `measure` is `total`.
6. THE `changed` leaf SHALL compare with a value the number of atom ids present in the Step_Baseline whose element differs now, filtered by an optional `from` element and an optional `to` element.
7. THE `bonds` leaf SHALL compare with a value the number of bonds formed or broken since the Step_Baseline, taken from the Snapshot bond counters, or, when it names an element pair, the number of bonds between atoms of those elements present in the Step_Baseline and absent now (broken) or absent in the Step_Baseline and present now (formed).
8. THE `near` leaf SHALL be true when an atom of a molecule matching its first Atom_Selector lies within its distance in pm, by the minimum-image convention, of an atom of a different molecule matching its second Atom_Selector.
9. THE `tool`, `action`, `geiger`, `selected`, `elapsed` and `temperature` leaves SHALL test, in turn, the active Tool, the number of times a Toolbar action ran since the Step_Baseline, the Geiger_Counter's placement or its count since the Step_Baseline, the Selection's element, nuclide or formula, the simulated frames since the Step_Baseline, and the Observables temperature in K.
10. THE `all` Combinator SHALL be true when every child is true, and THE `any` Combinator SHALL be true when at least one child is true.
11. THE Condition_Vocabulary SHALL limit a Success_Condition to a nesting depth of 3 and at most 8 Condition_Leaves, its comparison operators to `>=`, `<=` and `==`, its counts to integers from 0 to 10,000, its distances to 10–5,000 pm, its temperatures to 1–20,000 K, its frame counts to integers from 1 to 36,000, its proton numbers to integers from 1 to 118, its beam particles to neutron and proton, and its Radiation_Analysis modes to the mode keys the Radiation_Analysis defines.
12. IF a Success_Condition names an unknown kind, holds an unknown or missing parameter, or breaks a limit, THEN THE Package_Validator SHALL reject the Guided_Lab with an error that names the JSON Pointer path of the fault.
13. FOR ALL Success_Conditions, Step_Baselines and Lab_Observations, THE Condition_Evaluator SHALL return the same result for the same inputs and SHALL return a result without throwing (determinism property).
14. THE `transmuted` leaf SHALL compare with a value the number of distinct atom ids that have at least one Transmutation in the Transmutation_Ledger since the Step_Baseline, filtered by an optional `fromZ` (the Z before), an optional `toZ` (the Z after), and, when its `placed` is true, by the Placed_Atoms.
15. THE `placed` leaf SHALL compare with a value the number of Placed_Atoms placed since the Step_Baseline and present now, filtered by an optional element and, when its `inBeam` is true, by an atom position inside the Beam_Path.
16. THE `beam` leaf SHALL be true when the Beam_Control reports the scene beam on while its `on` is true, or off while its `on` is false, and, when the leaf names a particle, set to that particle.
17. THE `analysis` leaf SHALL be true while the Radiation_Analysis is open in the mode the leaf names.

### Requirement 13: Lab Observation

**User Story:** As a developer, I want every condition to read one plain summary of the frame, so that conditions are cheap, testable and identical in the page and in node.

#### Acceptance Criteria

1. THE Lab_Observer SHALL derive one Lab_Observation from one decoded Snapshot and the page state, holding the Snapshot epoch and frame, the molecule count per formula, the atom count per element and per nuclide, the element of each atom id, the reported bonds by atom-id pair, the bond formed and broken counters, the Observables temperature, the active Tool, the Selection, the Geiger_Counter placement and total count, and the count of each Toolbar action since the last load.
2. THE Lab_Observer SHALL compute molecules as the connected components of the Snapshot's reported bonds and name each by the formula key that `classifyCluster` (`src/data/moleculeClassifier.js`) gives.
3. THE Lab_Observer SHALL take an atom's element from its Atom_Composition Z while the Subatomic_Layer is on and from its element index while the layer is off.
4. THE Lab_Observer SHALL read the Snapshot, the Radiation_Deliveries the Sim_Worker already posts, and the page state only, with no Sim_Worker read and no kernel call on the main thread.
5. FOR ALL Snapshots, the per-element atom counts of the Lab_Observation SHALL sum to the Snapshot's atom count (invariant).
6. FOR ALL sets of atoms and bonds, the molecule counts of the Lab_Observation SHALL equal the counts that `detectMolecules` gives for the same atoms and bonds (model-based property).
7. THE Lab_Observer SHALL add to the Lab_Observation the Placed_Atoms with their current positions, the Beam_Control's on/off state, particle, energy preset and Beam_Path, the Radiation_Analysis's open state and mode, and the Transmutations of the Transmutation_Ledger up to that observation.
8. WHEN a Radiation_Delivery arrives, THE Transmutation_Ledger SHALL record one Transmutation for each of its Decay_Events and Capture_Events that belongs to an atom and changes that atom's Z.
9. IF an atom's Z in a Snapshot composition differs from its Z at the previous reconciled Lab_Observation, and the Transmutation_Ledger, folded through that Snapshot's frame, holds no Transmutation of that atom since then, THEN THE Transmutation_Ledger SHALL record one Transmutation from the earlier Z to the later Z.
10. WHEN a Radiation_Delivery or a Snapshot of a new epoch arrives, THE Transmutation_Ledger SHALL start empty for that epoch, and THE Transmutation_Ledger SHALL hold at most 10,000 Transmutations per epoch.
11. FOR ALL Z histories of atoms within one epoch, delivered as Snapshots and Radiation_Deliveries in any order the Sim_Worker allows and with any event rows dropped, the Transmutation_Ledger SHALL hold each atom's Transmutations as a chain whose Z before equals the previous Z after and that ends at the atom's latest reconciled Z, and with no row dropped SHALL hold each delivered Transmutation exactly once (model-based property).

### Requirement 14: Lab Engine Step Progression

**User Story:** As a student, I want each step to tick off the moment I achieve it, so that the lab feels responsive and fair.

#### Acceptance Criteria

1. WHEN a Guided_Lab starts, THE Lab_Engine SHALL make Lab_Step 1 current and record its Step_Baseline from the first Lab_Observation of the loaded scene.
2. WHILE a Guided_Lab runs, THE Lab_Engine SHALL evaluate the current Lab_Step's Success_Condition on the newest Snapshot the page mirrors, at most once per 150 ms.
3. WHEN the current Lab_Step's Success_Condition is true, THE Lab_Engine SHALL mark that Lab_Step done, make the next Lab_Step current, and record the next Step_Baseline from the same Lab_Observation.
4. THE Lab_Engine SHALL keep a done Lab_Step done until the Guided_Lab restarts.
5. WHEN the last Lab_Step is done, THE Lab_Engine SHALL start the Completion_Moment.
6. WHEN the scene reloads, resets or clears while a Guided_Lab runs, THE Lab_Engine SHALL restart the Guided_Lab at Lab_Step 1 with a Step_Baseline from the new epoch's first Lab_Observation.
7. IF a Lab_Observation carries an epoch other than the current Step_Baseline's epoch, THEN THE Lab_Engine SHALL discard that Lab_Observation.
8. WHEN the user loads another entry, activates Exit guide or activates Skip, THE Lab_Engine SHALL stop the Guided_Lab, save its Lab_Progress, and lift every Tool_Restriction and Tool_Highlight.
9. THE Lab_Engine SHALL take at most 2 ms per evaluation on the Reference_Device for a 512-atom Snapshot.
10. THE Lab_Engine and the reaction watcher of `src/sim/reactionRules.js` SHALL share one molecule detection per poll.
11. FOR ALL Guided_Labs and sequences of Lab_Observations, THE Lab_Engine SHALL complete Lab_Steps in order, keep the number of done Lab_Steps non-decreasing within an epoch, and complete each Lab_Step at the first Lab_Observation on which its Success_Condition is true (latch property).

### Requirement 15: Lab Coach and Hints

**User Story:** As a student, I want the current step in front of me with help when I am stuck, so that I keep going instead of giving up.

#### Acceptance Criteria

1. WHILE a Guided_Lab runs, THE Lab_Coach SHALL show the current Lab_Step's title and instruction, a dot for every Lab_Step, a Hint control, a Show_Me control and a Skip control.
2. THE Lab_Coach SHALL sit at the bottom centre of the canvas, above the safe area, at most 520 CSS px wide, and SHALL keep a gap of at least 8 CSS px to the Toolbar, the Current_Experiment_Chip and the Mode_Chip at every Touch_Check viewport.
3. WHEN the user activates the Lab_Coach's collapse control, THE Lab_Coach SHALL collapse to one line with the step title, and WHEN the user activates it again, THE Lab_Coach SHALL expand.
4. WHEN the user activates the Hint control, THE Hint_Ladder SHALL reveal the current Lab_Step's next unrevealed Hint.
5. WHEN every Hint of the current Lab_Step is revealed, or the Lab_Step has no Hint, THE Lab_Coach SHALL make Show_Me its primary control.
6. WHEN the current Lab_Step has been current for the Nudge_Delay without completing, THE Lab_Coach SHALL pulse the Hint control once and label it "Need a hint?".
7. WHEN a Lab_Step completes, THE Lab_Coach SHALL mark its dot done, announce "Step k done" through a polite live region, and show the next Lab_Step's instruction within 300 ms.
8. WHEN the user activates Skip, THE Lab_Coach SHALL close and the scene SHALL stay loaded as Free_Play.
9. THE Lab_Coach SHALL insert every Guided_Lab text as text content, so that markup in a text shows as characters.
10. FOR ALL Lab_Steps and sequences of Hint activations, THE Hint_Ladder SHALL reveal Hints in their order, reveal at most the Lab_Step's number of Hints, and make Show_Me primary only once no Hint is left to reveal (state-machine property).

### Requirement 16: Show Me Demonstrations

**User Story:** As a student who is stuck, I want the lab to show me the step, so that I learn the gesture by watching it.

#### Acceptance Criteria

1. THE Show_Me SHALL consist of Demo_Actions of the kinds `tool`, `arm`, `place`, `drag`, `action`, `geiger`, `source`, `select`, `wait`, `beam` and `analysis`.
2. WHEN the user activates Show_Me, THE Demo_Runner SHALL perform the current Lab_Step's Demo_Actions in order through the same page paths and Commands that the matching Tools and Toolbar actions use.
3. WHILE a Show_Me runs, THE Demo_Runner SHALL draw a ghost pointer at each Demo_Action's target, and THE Lab_Coach SHALL read "Showing you…" with a Stop control.
4. WHEN the user touches the canvas, presses a key, or activates Stop while a Show_Me runs, THE Demo_Runner SHALL stop within one animation frame, clear every Trap it set, and return control to the user.
5. WHEN a Demo_Action starts, THE Demo_Runner SHALL resolve its Atom_Selector against the newest Snapshot.
6. IF an Atom_Selector matches no atom, THEN THE Demo_Runner SHALL stop that Show_Me, send no further Command for it, and show "Couldn't show this step here. Try Reset." in the Lab_Coach.
7. THE Demo_Runner SHALL finish or stop each Show_Me within 30 s at 1× speed.
8. WHERE Reduced_Motion is set, THE Demo_Runner SHALL draw the ghost pointer at each target without animating its path.
9. FOR ALL Demo_Actions and Snapshots, THE Demo_Runner's translation SHALL produce only Commands of the kinds the Command_Channel accepted at the start of this feature and the Beam_Command, with finite parameters inside the box and inside each Command's limits (closure property).

### Requirement 17: Tool Restrictions and Highlights

**User Story:** As a student, I want the lab to point at the tool I need and set aside the ones I do not, so that I am not lost in a full toolbar.

#### Acceptance Criteria

1. WHILE a Lab_Step with a Tool_Restriction is current, THE Tool_Gate SHALL give every Restrictable_Item outside the restriction's list the explanatory disabled face of canvas-first-ui task 31.2: `aria-disabled`, focusable, the reason in its accessible name, and a tap that shows the reason as a tip.
2. THE Tool_Gate SHALL keep every Always_Available_Item enabled during every Lab_Step.
3. WHILE a Guided_Lab runs, THE Tool_Gate SHALL restrict the Clear action unless the current Lab_Step's Tool_Restriction lists it.
4. WHEN a Lab_Step becomes current while a Tool its Tool_Restriction excludes is active, THE Tool_Gate SHALL make the Explore_Tool active.
5. WHILE a Lab_Step with a Tool_Highlight is current, THE Tool_Gate SHALL draw a ring of at least 3:1 contrast that pulses on the Reveal_Target of each highlighted Toolbar_Item.
6. THE Tool_Gate SHALL take as the Reveal_Target the Toolbar_Item itself while it is visible, and otherwise the first visible of its collapsed Accordion_Group header, the Toolbar_Overflow's More button, and the Toolbar_Handle.
7. WHEN the user opens the control that holds a highlight, THE Tool_Gate SHALL move the ring to the revealed Toolbar_Item within one animation frame.
8. WHERE Reduced_Motion is set, THE Tool_Gate SHALL draw the ring without pulsing.
9. WHEN the Guided_Lab stops, THE Tool_Gate SHALL restore every Toolbar_Item to its face without the Guided_Lab.
10. FOR ALL Tool_Restrictions and Toolbar states, applying and then lifting a Tool_Restriction SHALL restore every Toolbar_Item face, and every Always_Available_Item SHALL keep its enabled face while a Tool_Restriction applies (round-trip property).

### Requirement 18: Completion Moment

**User Story:** As a student, I want a small celebration and a plain explanation when I finish, so that I feel the win and understand what I did.

#### Acceptance Criteria

1. WHEN the last Lab_Step completes, THE Lab_Engine SHALL show the Completion_Moment: a visual of at most 1.5 s, followed by the Lab_Summary card.
2. WHERE the Audio_Engine is on, THE Audio_Engine SHALL play the Celebration_Cue on the `cue` Mixer_Channel, under the master fader, the Calm_Preset and the channel's mute.
3. WHILE the Audio_Engine is off, THE Completion_Moment SHALL show the same visual and Lab_Summary card without sound.
4. WHERE Reduced_Motion is set, THE Completion_Moment SHALL show a static done badge in place of the animated visual.
5. THE Lab_Summary card SHALL show the Lab_Summary's "what happened" and "why" texts, the equation and ΔH where the Lab_Summary gives them, the Illustrative_Markers of the lab's scene and Layer_Settings, and the time the lab took.
6. THE Lab_Summary card SHALL offer Next lab (the next Launch_Lab in launch order, where one exists), Replay, Keep playing and Pick another.
7. WHEN the Completion_Moment starts, THE Lab_Coach SHALL announce "Lab complete:" and the lab's title through a polite live region.
8. WHEN the Completion_Moment starts, THE Lab_Progress_Store SHALL record the Guided_Lab as completed with the completion time.

### Requirement 19: Lab Progress Persistence

**User Story:** As a returning student, I want the sandbox to remember which labs I started and finished, so that I can pick up where I left off.

#### Acceptance Criteria

1. THE Lab_Progress_Store SHALL keep one `ui.labs` record through `uiGet` and `uiSet` (`src/utils/uiPersist.js`), holding a version number, the First_Visit flag, the last Guided_Lab id, and for each Guided_Lab id the furthest Lab_Step reached, a done flag, the completion time, a Bonus_Goal done flag, the number of Hints revealed, the number of Show_Me runs and the last-played time.
2. WHEN a Lab_Step completes, a Hint is revealed, or a Show_Me runs, THE Lab_Progress_Store SHALL write the record within 1 s.
3. IF the stored record is absent, corrupt or of an unknown version, THEN THE Lab_Progress_Store SHALL use the defaults, log one warning, and keep the page running.
4. IF a per-lab entry is malformed, THEN THE Lab_Progress_Store SHALL drop that entry and keep the others.
5. WHILE a Guided_Lab is shown, THE Experiment_Details SHALL offer Reset progress, which clears that Guided_Lab's Lab_Progress.
6. FOR ALL Lab_Progress states, writing the record and reading it back SHALL give the same state (round-trip property).

### Requirement 20: Starter Lab and Returning Visitors

**User Story:** As a first-time visitor, I want to be dropped into a small lab with an obvious goal, so that I discover what the sandbox can do by doing it.

#### Acceptance Criteria

1. WHEN the page loads on a First_Visit, THE Lab_Boot SHALL load the Starter_Lab and start it at Lab_Step 1, in place of loading the `hf_water` scene as a plain preset.
2. THE Lab_Boot SHALL report the Starter_Lab's scene load as the `scene` Boot_Stage, so that the Startup_Loader reaches Page_Ready after the Starter_Lab's scene has loaded.
3. WHILE the Starter_Lab runs on a First_Visit, THE Lab_Coach SHALL show Skip, and WHEN the user activates Skip, THE Lab_Progress_Store SHALL record the First_Visit as done.
4. WHEN the Starter_Lab completes or is skipped, THE Lab_Progress_Store SHALL record the First_Visit as done.
5. WHEN the page loads for a returning visitor whose last Guided_Lab is unfinished, THE Lab_Boot SHALL load that Guided_Lab's scene and show the Welcome_Back_Card with Continue, Pick a lab and Free play.
6. WHEN the user activates Continue on the Welcome_Back_Card, THE Lab_Engine SHALL restart that Guided_Lab at Lab_Step 1 and mark the Lab_Steps done in an earlier session as "done before".
7. WHEN the page loads for a returning visitor with no unfinished Guided_Lab, THE Lab_Boot SHALL load the `hf_water` scene as a plain preset.
8. IF the Starter_Lab's package fails to load or to validate, THEN THE Lab_Boot SHALL load the `hf_water` scene as a plain preset and log one warning.
9. WHEN the page loads with a Share_Link fragment, THE Lab_Boot SHALL handle the Share_Link before the First_Visit and returning-visitor choices.
10. FOR ALL stored Lab_Progress records and address fragments, THE Lab_Boot SHALL choose exactly one of the Share_Link, the Starter_Lab, the Welcome_Back_Card and the plain `hf_water` preset (decision property).

### Requirement 21: Launch Labs

**User Story:** As a new student, I want a short ladder of labs from easy to advanced, so that I learn the tools one at a time.

#### Acceptance Criteria

1. THE QAS repository SHALL ship 6 Launch_Labs as Built_in_Packages, in this launch order: "Make water" (the Starter_Lab), "Build a water molecule", "Snap a bond", "Watch tritium decay", "Turn iodine into xenon" and "Into the beam".
2. THE Launch_Labs SHALL use existing Scene_Catalog scenes, Tools and Commands, at most one Lab_Scene, for the Starter_Lab, and, for the Beam_Labs, the Beam_Target_Scene, the Beam_Control and the Beam_Command of subatomic-expansion task group 15.
3. THE Starter_Lab SHALL ask the user to bring O₂ and H₂ together, then to press Spark, and SHALL complete when water forms.
4. THE Launch_Labs SHALL have the Difficulty Beginner for the first three, Intermediate for "Watch tritium decay", and Advanced for "Turn iodine into xenon" and "Into the beam".
5. THE Launch_Labs SHALL each complete within 5 minutes of simulated time at 1× when followed by Show_Me alone, including the Bonus_Goal of a lab that has one, by the Lab_Walkthrough_Test.
6. THE Launch_Labs SHALL each have a Thumbnail, 1 to 3 Screenshots, a Ratings_File record, and a Lab_Summary that says which quantities are exact and which are illustrative.

### Requirement 22: Lab Scene for the Starter Lab

**User Story:** As the maintainer, I want the first lab to need the user's push, so that "putting them together" is the answer and not something the gas does on its own.

#### Acceptance Criteria

1. WHERE the Starter_Lab uses a Lab_Scene, THE Scene_Catalog SHALL define it with H₂ and O₂ in two separate groups, the knallgas Spark ignition, and the Subatomic_Layer off.
2. THE Lab_Scene SHALL keep the nearest distance between an H₂ atom and an O₂ atom above 250 pm for at least 20 s at 1× without user input, on its catalog seed and the next 3 seeds, measured by a node test that runs the Sim_Worker core on the vendored Wasm_Build.
3. THE Lab_Scene SHALL form at least one H₂O within 10 s at 1× after the Starter_Lab's Show_Me push and Spark, on its catalog seed and the next 3 seeds, measured by the Lab_Walkthrough_Test.
4. IF no Lab_Scene layout meets criteria 2 and 3, THEN THE Starter_Lab SHALL use the `knallgas` scene with Spark as its first Lab_Step, and the design SHALL record the measured layouts.
5. WHERE the Starter_Lab uses a Lab_Scene, THE Experiment_Catalog SHALL hold a Combustion entry for it with a Layman_Title, so that it also loads as a Free_Scene.

### Requirement 23: Lab Walkthrough Test

**User Story:** As the maintainer, I want a test that proves every shipped lab can be finished, so that a kernel or tool change never strands a student on a step.

#### Acceptance Criteria

1. THE Lab_Walkthrough_Test SHALL run every Built_in_Package in node against the vendored Wasm_Build through the Sim_Worker core (`createSimCore` in `src/sim/simCore.js`), on the scene's catalog seed and the next 3 seeds.
2. THE Lab_Walkthrough_Test SHALL play each Lab_Step's Show_Me through the Demo_Runner's translation and evaluate the Lab_Step's Success_Condition on the decoded Snapshots with the Lab_Observer and the Condition_Evaluator.
3. IF a Lab_Step's Success_Condition is not true within 3,600 frames (60 s at 1×) after its Show_Me starts, THEN THE Lab_Walkthrough_Test SHALL fail and name the lab, the seed and the Lab_Step.
4. THE Lab_Walkthrough_Test SHALL apply each Demo_Action's page-side effects (the Tool selected, the Selection, the Geiger_Counter placement and count, the Toolbar action, the Placed_Atoms, the Beam_Control state, the Radiation_Analysis mode and the Decay_Speed_Control mode) to the page state of the Lab_Observation, and SHALL fold the core's Radiation_Deliveries into the Transmutation_Ledger.
5. THE Lab_Walkthrough_Test SHALL run under `node scripts/test.js node`.
6. WHERE a Guided_Lab has a Bonus_Goal that is not done when its last Lab_Step completes, THE Lab_Walkthrough_Test SHALL play the Bonus_Goal's Show_Me, and IF the Bonus_Goal's Success_Condition is not true within 3,600 frames after that Show_Me starts, THEN THE Lab_Walkthrough_Test SHALL fail and name the lab, the seed and the Bonus_Goal.
7. WHILE the Decay_Speed_Control is in its Auto mode during a walkthrough, THE Lab_Walkthrough_Test SHALL apply the Auto_Clock rule of the Decay_Speed_Control to the core, as the page does.

### Requirement 24: Experiment Package Format

**User Story:** As an educator, I want an experiment to be one shareable file with its pictures and steps, so that I can send a lab to my class.

#### Acceptance Criteria

1. THE Experiment_Package SHALL be a UTF-8 JSON object whose `format` is "qas.experiment" and whose `schemaVersion` is the integer 1.
2. THE Experiment_Package SHALL hold an `id` of 3 to 48 characters from a–z, 0–9 and the hyphen, a Package_Meta, a Scene_Ref, optional Layer_Settings, an optional Guided_Lab, Package_Media and an optional complexity block.
3. THE Package_Meta SHALL hold a title of at most 60 characters, a hook of at most 100, a description of at most 600, an author name of at most 60, 0 to 8 tags of at most 24 characters each, a Difficulty, estimated minutes from 1 to 60, and a category of at most 24 characters.
4. THE Package_Media SHALL hold one Thumbnail and 0 to 3 Screenshots, each either a file name inside `src/data/thumbs/` (Built_in_Packages only) or a `data:` URL of type `image/webp`, `image/png` or `image/jpeg`.
5. THE QAS repository SHALL hold the Package_Schema as a JSON Schema draft 2020-12 document at `src/data/labs/experiment-package.v1.schema.json`, and a node test that checks every Built_in_Package against it.
6. WHERE an Experiment_Package has no Guided_Lab, THE Lab_Picker SHALL list it as a Free_Scene.
7. THE Scene_Ref of a version 1 Experiment_Package SHALL name a Scene_Catalog id or an empty box, with Inline_Scenes deferred to the Authoring_Flow.

### Requirement 25: Package Validation and Safety

**User Story:** As a student opening a lab a stranger shared, I want the sandbox to refuse anything malformed or unsafe, so that opening a lab cannot harm my device or my data.

#### Acceptance Criteria

1. THE Package_Validator SHALL validate every Experiment_Package before the Lab_Engine sends any Command for it.
2. IF an Experiment_Package holds an unknown key, a value of the wrong type, a value outside its limit, an unknown Condition_Vocabulary or Demo_Action kind, a Scene_Catalog id that this build lacks, or a `schemaVersion` other than 1, THEN THE Package_Validator SHALL reject the package with at most 5 errors, each naming the JSON Pointer path of its fault.
3. THE Package_Validator SHALL return a result for every input, including text that is not JSON, deeply nested values and very large numbers, without throwing.
4. IF a Package_File is larger than 1 MiB, the package's JSON without its media is larger than 64 KiB, a Thumbnail is larger than 60 KB, a Screenshot is larger than 200 KB, an image is larger than 1280 × 800 px, or the JSON nests deeper than 12 levels, THEN THE Package_Validator SHALL reject the package.
5. THE Package_Validator SHALL check each media item's leading bytes against its declared type and SHALL reject SVG and every type other than WebP, PNG and JPEG.
6. THE Sandbox_UI SHALL insert every Experiment_Package text as text content and SHALL show every package image through an `img` element.
7. THE Import_Review SHALL label every package author "not verified".
8. FOR ALL valid Experiment_Packages and each single invalid edit of a kind listed in criterion 2, THE Package_Validator SHALL reject the edited package with an error naming the edited path, and the Package_Schema SHALL reject it too (error-condition property).
9. IF an Experiment_Package sets a beam in its Layer_Settings, or its Guided_Lab uses a `beam` Condition_Leaf, a `beam` Demo_Action or a Beam_Control Tool_Highlight, on a Scene_Ref whose scene has no scene beam, THEN THE Package_Validator SHALL reject the package with an error naming the JSON Pointer path of the first such use.

### Requirement 26: Package Serialization and Built-in Packages

**User Story:** As the maintainer, I want one stable text form for packages and the shipped labs stored in it, so that diffs stay small and an export equals the file in the repository.

#### Acceptance Criteria

1. THE Package_Codec SHALL serialize an Experiment_Package to its Canonical_Form: keys in Package_Schema order, two-space indentation, and a final newline.
2. FOR ALL valid Experiment_Packages p, parsing the Canonical_Form of p SHALL give a package equal to p, and serializing that package SHALL give the same text (round-trip property).
3. THE QAS repository SHALL keep each Built_in_Package at `src/data/labs/<id>.qaslab.json` in Canonical_Form, and the launch order in `src/data/labs/labList.js`.
4. THE QAS repository SHALL contain a node test that fails when a listed Built_in_Package is missing, invalid, not in Canonical_Form, or without its Thumbnail or Ratings_File record.
5. WHEN the Lab_Picker first opens, THE Lab_Picker SHALL fetch the listed Built_in_Packages once and keep them for the life of the page.

### Requirement 27: File Import and Export

**User Story:** As an educator, I want to save an experiment as a file and open one I was sent, so that I can share labs by email or a class drive.

#### Acceptance Criteria

1. THE Experiment_Details SHALL offer Export, which saves the loaded entry as a Package_File named `<id>.qaslab.json` in Canonical_Form with its media inlined as `data:` URLs.
2. WHEN the loaded entry is a Free_Scene, THE Export SHALL save a package with its Scene_Ref, its Layer_Settings, a Package_Meta from its Experiment_Catalog entry and its Thumbnail, and no Guided_Lab.
3. THE Lab_Picker SHALL offer Import, which opens a file chooser for `.json` files, and SHALL accept a Package_File dropped on the sheet.
4. WHEN the user chooses or drops a file, THE Lab_Picker SHALL check the file size before reading the file and SHALL pass the text to the Package_Validator.
5. WHEN a file passes the Package_Validator, THE Lab_Picker SHALL open the Import_Review.
6. IF a file fails the Package_Validator, THEN THE Lab_Picker SHALL show the errors and keep the loaded scene as it is.

### Requirement 28: Share Links

**User Story:** As an educator, I want a link I can paste into a chat that opens the lab, so that students start with one tap.

#### Acceptance Criteria

1. THE Experiment_Details SHALL offer Copy link, which copies the entry's Share_Link to the clipboard.
2. THE Share_Link of a Built_in_Package SHALL be the page URL with the fragment `#lab=<id>`.
3. THE Share_Link of any other Experiment_Package SHALL be the page URL with the fragment `#pkg=` followed by the base64url text of the deflate-raw-compressed Canonical_Form without media.
4. IF the `#pkg=` fragment would be longer than the Link_Limit, THEN THE Experiment_Details SHALL offer Export and state that the package is too large for a link.
5. WHEN the page loads with a `#lab=` or `#pkg=` fragment, THE Lab_Boot SHALL decode it, pass the package to the Package_Validator, show the Lab_Details of a `#lab=` Built_in_Package or the Import_Review of a `#pkg=` package, and remove the fragment from the address with `history.replaceState`.
6. IF a fragment fails to decode or to validate, THEN THE Lab_Boot SHALL show the error and continue with the First_Visit or returning-visitor choice.
7. FOR ALL valid Experiment_Packages without media whose fragment fits the Link_Limit, decoding the Share_Link SHALL give a package equal to the original (round-trip property).
8. FOR ALL strings, decoding a fragment SHALL return a package or an error without throwing (error-condition property).

### Requirement 29: Import Review

**User Story:** As a student, I want to see what a shared experiment is before it runs, so that I choose to open it.

#### Acceptance Criteria

1. THE Import_Review SHALL show the package's title, hook, description, author marked "not verified", Difficulty, number of Lab_Steps, Thumbnail, the title of its Scene_Ref scene, its Layer_Settings with Illustrative_Markers, and the Complexity_Rating computed on the device.
2. THE Import_Review SHALL offer Start, Free play and Cancel, and SHALL send no Command before the user activates Start or Free play.
3. WHEN the user activates Cancel or presses Escape, THE Import_Review SHALL close and keep the loaded scene as it is.
4. THE Import_Review SHALL be a modal dialog with focus inside it, and WHEN it closes, THE Import_Review SHALL return focus to its opener, or to the Current_Experiment_Chip when it opened at load.
5. WHILE the page stays open, THE Lab_Picker SHALL list each imported package in an Imported section.

### Requirement 30: Authoring Roadmap (Deferred)

**User Story:** As the maintainer, I want the authoring path thought through now, so that the package format does not block it later.

#### Acceptance Criteria

1. THE design document SHALL record an Authoring_Flow, "save this as an experiment", that captures the Package_Meta, a Thumbnail from the canvas, Lab_Steps built from Condition_Vocabulary templates, and the scene, as deferred work with no task in this spec.
2. THE design document SHALL record the Inline_Scene options, a kernel export and import of the current state with parity or a page-side export replayed through existing Commands, with their trade-offs and a recommended option.
3. THE design document SHALL record that the legacy JSON scene loader exists only in the CLI_Harness and that the Wasm_Build loads scenes by Scene_Catalog id only.

### Requirement 31: Touch and Accessibility

**User Story:** As a student on a tablet, with a keyboard, or with a screen reader, I want every lab surface to work for me, so that the game layer is open to everyone.

#### Acceptance Criteria

1. THE Current_Experiment_Chip, the Experiment_Details, the Lab_Picker, the Lab_Details, the Lab_Coach, the Lab_Summary card, the Welcome_Back_Card and the Import_Review SHALL give every tappable control a target of at least 44 × 44 CSS px.
2. THE surfaces of criterion 1 SHALL work by keyboard alone with a visible focus ring, and SHALL give every control an accessible name.
3. THE surfaces of criterion 1 SHALL have a text contrast of at least 4.5:1 and a non-text contrast of at least 3:1 against their backgrounds.
4. WHERE Reduced_Motion is set, THE surfaces of criterion 1 SHALL open and close without sliding or fading.
5. THE Lab_Picker SHALL start its sheet drag only on the grab handle and the sheet header, so that a drag in the card list scrolls the list.
6. THE Current_Experiment_Chip and the Lab_Coach SHALL take pointer input only inside their own bounds, so that canvas gestures elsewhere keep working while they show.

### Requirement 32: Phase Checkpoints and Conventions

**User Story:** As the maintainer, I want each phase to end tested, measured and committed, so that I can try it on a tablet and decide the next phase.

#### Acceptance Criteria

1. THE work SHALL run in the phase order A, B, C, with Phase D recorded only.
2. THE Phase_Checkpoint SHALL run `node scripts/test.js node` and `node scripts/test.js browser` and SHALL pass both.
3. THE Phase_Checkpoint SHALL run `npm run check` and confirm that the Golden_Test, the Start_Hash_Test and the Parity_Gates pass with every pre-feature cell unchanged.
4. THE Phase_Checkpoint SHALL run the File_Size_Gate over the files changed since the previous checkpoint after the tests pass, and SHALL decompose each changed file over its limit before it commits.
5. THE Phase_Checkpoint SHALL run the Touch_Check on the served page, save its screenshots under `.check/labs-<checkpoint>/`, and record its findings in the design's as-built notes.
6. THE Phase_Checkpoint SHALL write a Size_Record of the Thumbnails, Screenshots, Built_in_Packages and Ratings_File.
7. THE Phase_Checkpoint SHALL commit in logical commits that stage explicit paths, push without force, leave other specs' files and the maintainer's uncommitted changes unstaged, and stop for the maintainer.
8. THE tasks of this feature SHALL use the development server on port 6342 as found, starting and stopping no server.
9. THE property tests of this feature SHALL use fast-check with at least 100 runs each and SHALL carry the tag "Feature: guided-labs, Property N: <property text>".
10. THE JavaScript and CSS files that this feature adds or changes SHALL pass `node scripts/spec.js imports`, with `#` import aliases in page code and relative imports in worker-scope code.

### Requirement 33: "Into the Beam" Lab

**User Story:** As a student, I want to drop any element into a particle beam and watch what it becomes, so that I learn that high-energy particles change the makeup of the matter they hit over time.

#### Acceptance Criteria

1. THE QAS repository SHALL ship "Into the beam" as a Built_in_Package whose Guided_Lab uses the Beam_Target_Scene with the Subatomic_Layer on and a beam setting that starts the beam off.
2. THE "Into the beam" lab SHALL hold four Lab_Steps in this order: place an atom into the Beam_Path, turn the beam on, watch a Placed_Atom transmute, and open the Nuclide_Population mode of the Radiation_Analysis.
3. THE first Lab_Step of the "Into the beam" lab SHALL complete for a Placed_Atom of any of the 118 elements of the Element_Palette inside the Beam_Path, including an element outside the Page_Elements that the Place_Tool places through Z_Placement.
4. THE third Lab_Step's Success_Condition SHALL be true when at least one Placed_Atom has a Transmutation since that Lab_Step became current.
5. THE "Into the beam" lab SHALL hold a Bonus_Goal to make one named nuclide, with a Show_Me that reaches that nuclide on the Beam_Target_Scene.
6. THE Lab_Summary of the "Into the beam" lab SHALL explain the chain from a neutron capture to an excited nucleus, its γ emission, its β decay and the new element.
7. THE Lab_Summary of the "Into the beam" lab SHALL state that a nucleus captures a proton only above the Coulomb_Barrier, and SHALL give the Coulomb_Barrier of the target nuclide of the lab's Show_Me.
8. THE Lab_Summary of the "Into the beam" lab SHALL name the Q-values and the half-lives from the Nuclide_Table as exact, and the Decay_Clock, the Cross_Section_Scale and the Range_Scale as illustrative.
9. THE "Into the beam" lab SHALL have the Difficulty Advanced, a Ratings_File record with its Complexity_Rating, a Thumbnail and 1 to 3 Screenshots.
10. THE launch order in `src/data/labs/labList.js` SHALL list "Into the beam" sixth, after "Turn iodine into xenon", so that the Lab_Summary card of "Turn iodine into xenon" offers it as Next lab.
11. THE Lab_Walkthrough_Test SHALL complete the "Into the beam" lab and its Bonus_Goal with Show_Me alone within 5 minutes of simulated time at 1×, on the Beam_Target_Scene's catalog seed and the next 3 seeds.

### Requirement 34: "Turn Iodine into Xenon" on the Beam Target Scene

**User Story:** As a student, I want to see the beam that turns iodine into xenon and to switch it off, so that I know what the beam does and can watch the new nucleus decay on its own.

#### Acceptance Criteria

1. THE "Turn iodine into xenon" lab SHALL use the Beam_Target_Scene, with a neutron beam that is off at load, in place of the `neutron_activation` scene.
2. THE "Turn iodine into xenon" lab SHALL hold six Lab_Steps in this order: place iodine atoms into the Beam_Path, turn the neutron beam on, catch a neutron so that an ¹²⁸I appears, select the ¹²⁸I to see its nucleus in the Nucleus_View and read its half-life in the Inspector, turn the beam off, and watch xenon appear.
3. THE "Turn iodine into xenon" lab SHALL set a fixed Decay_Clock at which the ¹²⁸I half-life shows as 5 to 20 s at 1× speed.
4. THE beam-off Lab_Step's Success_Condition SHALL be true when the Beam_Control reports the beam off.
5. THE xenon Lab_Step's Success_Condition SHALL be true when at least one xenon atom is present, whether that atom formed before or after the Lab_Step became current.
6. THE Lab_Summary of "Turn iodine into xenon" SHALL state the capture ¹²⁷I + n → ¹²⁸I + γ and the decay ¹²⁸I → ¹²⁸Xe + e⁻ + ν̄ with its 93.1 % branch, and SHALL say that the ¹²⁸I count only falls once the beam is off.
7. THE Lab_Summary of "Turn iodine into xenon" SHALL name the half-lives and branchings from the Nuclide_Table as exact, and the Cross_Section_Scale and the Decay_Clock as illustrative.
8. THE "Turn iodine into xenon" lab SHALL have its Thumbnail, its Screenshots and its Ratings_File record taken on the Beam_Target_Scene.

### Requirement 35: Beam Controls in a Guided Lab

**User Story:** As an educator, I want a lab to set up, demonstrate and point at the beam, so that a beam lab is as guided as the others.

#### Acceptance Criteria

1. THE Layer_Settings SHALL accept an optional beam setting that holds on or off, an optional particle (neutron or proton), and an optional energy preset key of the Beam_Control.
2. WHEN a Guided_Lab with a beam setting loads or resets, THE Lab_Engine SHALL apply the beam setting through the Beam_Control's own page path, after the other Layer_Settings Commands, so that the Beam_Control shows the state the lab set.
3. WHERE the Layer_Settings set the Decay_Clock to Auto, THE Lab_Engine SHALL select the Auto mode of the Decay_Speed_Control in place of sending a `decayScale` Command.
4. WHEN a `beam` Demo_Action runs, THE Demo_Runner SHALL set the beam on or off, and its particle and energy preset where the action gives them, through the Beam_Control's page path.
5. WHEN an `analysis` Demo_Action runs, THE Demo_Runner SHALL open the Radiation_Analysis in the named mode through the Radiation_Analysis's own opener.
6. WHERE a Lab_Step's Tool_Highlight names the Beam_Control, THE Tool_Gate SHALL draw the ring on the Beam_Control's on/off control while that control is visible, and otherwise on the Reveal_Target of the Toolbar_Item that opens the Beam_Control.
7. THE Tool_Gate SHALL keep the Beam_Control enabled during every Lab_Step.
8. IF the Beam_Control is absent when a `beam` Demo_Action runs, THEN THE Demo_Runner SHALL stop that Show_Me, send no further Command for it, and show "Couldn't show this step here. Try Reset." in the Lab_Coach.
9. THE Thumbnail_Script SHALL capture each Beam_Lab's Thumbnail after the Show_Me of the lab's beam-on Lab_Step, so that the beam and its Emitter_Marker show.

### Requirement 36: Bonus Goal

**User Story:** As a student who has finished a lab, I want an optional extra challenge, so that I can go further without the lab holding me back.

#### Acceptance Criteria

1. THE Guided_Lab SHALL hold at most one Bonus_Goal, with the fields and limits of a Lab_Step, and THE Lab_Engine SHALL leave the Bonus_Goal out of the n of "Step k of n".
2. WHILE a Guided_Lab with a Bonus_Goal runs or shows its Lab_Summary card, THE Lab_Engine SHALL evaluate the Bonus_Goal's Success_Condition against the Lab_Start_Baseline on each poll.
3. WHEN the Bonus_Goal's Success_Condition is first true, THE Lab_Engine SHALL mark the Bonus_Goal done until the Guided_Lab restarts, and THE Lab_Coach SHALL announce "Bonus done" through a polite live region.
4. THE Lab_Engine SHALL complete the Guided_Lab when its last Lab_Step is done, whether or not the Bonus_Goal is done.
5. WHILE a Guided_Lab with a Bonus_Goal runs, THE Lab_Coach SHALL show the Bonus_Goal's title on one line below the step dots, marked done once the Bonus_Goal is done.
6. THE Lab_Summary card SHALL show the Bonus_Goal's title marked done or not done, and WHILE the Bonus_Goal is not done, THE Lab_Summary card SHALL offer Try the bonus.
7. WHEN the user activates Try the bonus, THE Lab_Coach SHALL show the Bonus_Goal's instruction with its Hint, Show_Me and Skip controls, and WHEN the Bonus_Goal is then done, THE Lab_Summary card SHALL show again with the Bonus_Goal marked done.
8. WHEN the Bonus_Goal is done, THE Lab_Progress_Store SHALL record the Bonus_Goal done flag for that Guided_Lab within 1 s.
9. FOR ALL Guided_Labs with a Bonus_Goal and sequences of Lab_Observations within one epoch, THE Lab_Engine SHALL complete the Lab_Steps exactly as it does for the same Guided_Lab without the Bonus_Goal, and SHALL mark the Bonus_Goal done at the first Lab_Observation on which its Success_Condition is true against the Lab_Start_Baseline (independence property).
