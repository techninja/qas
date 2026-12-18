# Design Document: Guided Labs

## Overview

The maintainer asked for three things and one open question ("something to think on"): a game layer that teaches how to complete a lab experiment, a first load where the answer is to put things together and see something happen, a picker that is lighter and always says what is loaded, and a sharable format with screenshots and a CPU complexity rating. This design answers each with a page-side system that reads Snapshots and sends only the Commands that exist today:

1. **Guided labs (Phase B).** A Guided_Lab adds a Lab_Goal, ordered Lab_Steps, a Lab_Summary and an optional Bonus_Goal to a scene. Each Lab_Step has an instruction, up to three Hints, a Show_Me demonstration, an optional Tool_Restriction and Tool_Highlight, and a Success_Condition from a closed Condition_Vocabulary of fifteen leaf kinds and two Combinators. The Lab_Engine evaluates the current step on each mirrored Snapshot, latches it when true, and ends with a Completion_Moment: a short visual, the Celebration_Cue on the existing `cue` Mixer_Channel, and a summary of what happened and why.
2. **Start with a lab (Phase B).** A First_Visit opens the Starter_Lab "Make water": the user pushes O₂ into H₂ with the Force_Hand, presses Spark, and water forms with a bang. Five more Launch_Labs climb from easy to advanced; the last two, "Turn iodine into xenon" and "Into the beam", are Beam_Labs on the Beam_Target_Scene. Returning visitors continue, pick, or play freely, and Skip is always one tap away.
3. **Picker and chip (Phase A).** A Current_Experiment_Chip over the canvas always names the loaded experiment and its progress, and opens the Experiment_Details. The full-canvas Lab_Gallery becomes the Lab_Picker, a responsive sheet (side sheet in landscape, bottom sheet in portrait) with Thumbnails, hooks, Difficulty, a Complexity_Rating badge, Continue and Start here sections, search and filters.
4. **Complexity rating (Phase A).** A Complexity_Script measures every built-in entry on the Reference_Device with the perf harness instruments, rates it 1–5 from its render and simulation cost, and commits the Ratings_File. The page estimates unmeasured entries and warns when an entry is predicted to overload the device it runs on.
5. **Experiment packages (Phase C).** The versioned Experiment_Package JSON carries the Scene_Ref, Layer_Settings, Guided_Lab, Package_Meta, Package_Media and a complexity block. It is validated against a committed JSON Schema before anything loads, exported as a `.qaslab.json` file, and shared by link. The Launch_Labs ship as packages from Phase B on, so Phase C adds import and export without migrating them.
6. **Authoring (Phase D, deferred).** "Save this as an experiment" and Inline_Scenes are recorded with options, without tasks (Component 26).

### Beam labs revision

The maintainer wants players to send things into a beam and see what happens: high-energy particles making real changes to the matter they hit, over time. The maintainer also found that the radiation scenes have no clear emitter or visible emission. subatomic-expansion task group 15 answers the second point with the Beam_Target_Scene (a steady, visible beam from an Emitter_Marker across an empty target zone), the Beam_Control (particle, energy preset, on/off), the frame-stamped Beam_Command with CLI_Harness parity, the Nuclide_Population mode of the Radiation_Analysis, and the Nucleus_View in the Inspector. canvas-first-ui task 41 puts all 118 elements in the Element_Palette, placed through Z_Placement. This revision builds the game side on them:

- **"Into the beam"** (Component 19, lab 6; Requirement 33): place any element in the beam, turn the beam on, watch a Placed_Atom transmute, and read the Nuclide_Population. The Bonus_Goal is to make ¹⁹⁸Hg, which the Show_Me reaches by putting gold in the neutron beam. It is the sixth Launch_Lab (OD26).
- **"Turn iodine into xenon" moves to the Beam_Target_Scene** (Component 19, lab 5; Requirement 34), so its beam is visible and the user switches it off to watch ¹²⁸I decay with no new captures (OD27).
- **Four new Condition_Leaf kinds**, `transmuted`, `placed`, `beam` and `analysis` (Component 10), read from the Snapshot compositions, a Transmutation_Ledger folded from the Radiation_Deliveries the page already receives, and page state (Component 11). No kernel call is added on the main thread.
- **Beam settings, demonstrations and highlights** (Components 9, 14, 15; Requirement 35): a `beam` Layer_Setting, a Decay_Clock of `"auto"`, the `beam` and `analysis` Demo_Actions, and a Beam_Control Tool_Highlight.
- **The Bonus_Goal** (Components 12, 13, 16; Requirement 36; OD28): one optional extra goal per lab that never blocks completion.

The scene id and the exact names of group 15 are not final; this design names them by role. The Beam_Labs' tasks wait for subatomic-expansion group 15 (through its checkpoint 16) and, for "Into the beam", canvas-first-ui task 41.

### Guiding rules

- **Byte-identical kernel.** This feature adds no Command type, Snapshot field or kernel function. The only kernel change is an optional Lab_Scene for the Starter_Lab, which adds new Start_Hash_Manifest cells through `capture-start.js --check --add-new` and changes no existing cell (Requirement 1). The Beam_Target_Scene, the Beam_Control and the Beam_Command belong to subatomic-expansion task group 15, which records their own cells and parity; the lab system only uses them.
- **Declarative, no code.** Conditions and demonstrations are JSON objects from closed sets; package text is inserted as text and images only through `<img>` (Requirements 12, 16, 25).
- **Same paths as the user.** A Show_Me performs a step through the same page functions and Commands the Tools use, so a demonstration can do nothing a user could not (Requirement 16).
- **Touch first.** 44 px targets, keyboard operation, accessible names, Reduced_Motion (Requirement 31).
- **Small modules.** Code files stay within 150 lines, tests 300, docs 500; the File_Size_Gate runs at each checkpoint (Requirement 32).

### Phases

| Phase | Builds | Ends with |
| --- | --- | --- |
| A | Current_Experiment_Chip, Experiment_Details, Lab_Picker sheet, Thumbnails, Complexity_Rating and Slow_Device_Warning for the Experiment_Catalog | Checkpoint 2 |
| B | Package_Schema v1 for labs, Condition_Vocabulary, Lab_Observer, Lab_Engine, Lab_Coach, Hint_Ladder, Show_Me, Tool_Gate, Completion_Moment, Lab_Progress_Store, Lab_Boot, Lab_Scene, six Launch_Labs, Lab_Walkthrough_Test; then, after subatomic-expansion group 15 and canvas-first-ui task 41, the Transmutation_Ledger, the beam leaves and settings, the Bonus_Goal and the two Beam_Labs | Checkpoint 4 |
| C | Full Package_Validator (media, limits), Package_Codec, Package_File export and import, Share_Links, Import_Review, schema agreement test | Checkpoint 6 |
| D | Authoring_Flow and Inline_Scenes, recorded only (Component 26) | No build; its notes land with checkpoint 6 |

### Decisions at a glance

Each has a recommended default and alternatives in "Open Decisions" at the end.

| Topic | Default | Decision |
| --- | --- | --- |
| Picker layout | Responsive sheet: side sheet in landscape ≥ 768 px, bottom sheet otherwise | OD1 |
| Card tap | Opens Lab_Details; Start or Load from there | OD2 |
| Experiment_HUD | Absorbed into the chip and the Experiment_Details | OD3 |
| Rating scale | 1–5 with words, measured; Tablet_Factor 2 | OD5, OD6 |
| Starter scene | New Lab_Scene `lab_water` with H₂ and O₂ apart, gated by a feasibility test; fallback `knallgas` | OD10 |
| Package validation | A subset interpreter of the committed JSON Schema, plus semantic checks | OD18 |
| Inline scenes | Deferred to Phase D | OD24 |
| "Into the beam" placement | The sixth Launch_Lab, after "Turn iodine into xenon", Advanced | OD26 |
| "Turn iodine into xenon" scene | The Beam_Target_Scene, beam off at load, stopped by the user | OD27 |
| Optional second goal | One Bonus_Goal per lab, measured from the lab start, never blocking completion | OD28 |
| "Into the beam" decay clock | The Decay_Speed_Control's Auto mode (`decayClock: "auto"`) | OD29 |
| New leaf names | `transmuted`, `placed`, `beam` with `on`, `analysis`; nuclide presence through `atoms` | OD30 |

## Research Findings

### What the code offers today

These findings were confirmed in the repository on 2026-12-16 and shape the design:

- **Scene loading is by id only.** The Wasm_Build exports `wasm_load_scene(id)` and `wasm_load_scene_seeded(id, seed)` (`wasm-kernel/src/lib.rs`), and `wasm_get_scene_meta(id)`. The page loads through `loadClassicExperiment(id, { autoTrigger, seed, frame })` (`src/sim/experiments.js`), which dispatches `preset-loaded` at the end. The boot calls `loadPreset('hf_water')` in `src/pages/sandbox/sandbox-view.js` twice: at DOMContentLoaded and again in the `initWasm` ready callback when nothing loaded.
- **The legacy JSON scene loader is CLI-only.** `load_legacy_scene` in `wasm-kernel/src/bin/qas_sim.rs` reads a serde JSON scene (atoms, bonds, angles, element table, pair table) behind the `cli` feature. The Wasm_Build has no JSON scene import. The Commands_File (`wasm-kernel/src/bin/qas_sim/commands.rs`) has bath, gamma, config, spark, trap, impulse, tickle, subatomic, decayScale, crossSectionScale, rangeScale, particle and emitNucleon entries, and no addAtom entry. `--dump-init` prints only the frame-0 elements, positions and velocities. So an Inline_Scene needs either a new kernel import or a page-side replay that the CLI cannot reproduce (Component 26).
- **The Commands a lab needs already exist.** The Sim_Worker accepts `loadScene` (with `seed`, `autoSpark`), `clear`, `setBounds`, `addAtom`, `removeAtom`, `seedBond`, `trap` (single and group, with damping), `impulse`, `bath`, `gamma`, `config`, `spark`, `fireIgnition`, `pause`, `speed`, `tickle`, `subatomic`, `decayScale`, `crossSectionScale`, `rangeScale`, `particle` and `emitNucleon` (`src/sim/simCore*Cmds.js`). The Radioactive_Source already emits through frame-stamped `particle` Commands from a pure schedule (`src/sim/radiationSources.js`).
- **Snapshots carry what conditions need.** A Snapshot holds the epoch, the frame, atoms with ids and element indices, the reported bonds, up to 256 bond-event records, exact cumulative `H.FORMED` and `H.BROKEN` counters, the Observables (temperature `OBS.T`), and in layout version 2 the per-atom composition (z, n, ne, net, flags), particles, track vertices and photon rays (`src/sim/simProtocolLayout.js`). Decay, capture and composition event logs are worker reads (`decayLog`, `captureLog`, `compEvents`) that the page does not poll, so the Lab_Observer derives element changes from the composition block instead.
- **Molecule detection.** `detectMolecules()` (`src/sim/moleculeDetector.js`) walks the page mirror in `SimState`; the naming rule `classifyCluster` (`src/data/moleculeClassifier.js`) is pure. The reaction watcher (`src/sim/reactionRules.js`) polls at most every 150 ms and announces a rising verdict with ring waves, a sound and a log line.
- **The Experiment_HUD** (`#expGuideHud` in `src/index.html`, `src/sim/experimentHud.js`, `src/sim/experimentBadge.js`) shows the staged scene's title, badge, prompt and product rows. A scene loaded with `loadPreset` hides it, which is why the boot scene shows no title anywhere today.
- **The Lab_Gallery** (`src/components/organisms/lab-gallery/`) is a full-canvas modal over `#appShell` with category groups, search, tag chips and a validation toggle. Its rules are pure in `src/sim/labGallery.js` (`fold`, `matchesQuery`, `filterEntries`, `groupEntries`, `buildGallery`, `cardView`) and are reused here.
- **The Toolbar** items are in `src/utils/toolbarItems.js`, the Interaction_Contexts in `src/utils/toolbarContexts.js`. A non-Tool item fires `toolbar-action` with its key (`appToolbarActions.js`); toggles such as `chamber` fire it too. The explanatory disabled face (`aria-disabled`, focusable, reason in the name, tap shows a tip) exists for the Radiation tools (`radiationFace` in `src/utils/toolbarRadiation.js`).
- **The Geiger_Counter** keeps its detector, total and hit hook in page state (`placeGeiger`, `geiger()`, `onGeigerHit` in `src/pages/sandbox/sandboxFieldRadiationGeiger.js`); its counting rule is pure (`src/sim/geigerCount.js`). The detector is a 100 pm disc through the box depth.
- **Audio.** `CHANNELS` in `src/utils/audioChannels.js` has a `cue` channel (events submix, level 0.6) for the reaction cue. The Audio_Engine is off on every load until the user enables it.
- **Persistence.** `uiGet` and `uiSet` (`src/utils/uiPersist.js`) never throw and fall back to defaults; an object default keeps only its own keys and takes a nested object value whole.
- **Perf harness.** `scripts/perf/perfProbe.js` installs in-page instruments (`installProbe`, `loadScene`, `measureWindow`) that log drawn frames with their begin time and read the worker frame counter at a set speed. `REFERENCE` in `scripts/perf/perfBudgets.js` is headless Playwright Chromium at 1024 × 768, scale factor 1. The last runs (`.check/perf/simFps-20261203T011848Z.json` and two before it, on a Mac14,10 with an Apple M2 Pro and SwiftShader) measured `knallgas_3d` (192 atoms) at draw p95 3.5–4.5 ms with the worker at about 175 frames/s at maximum speed, and `water_liquid` (384 atoms) at draw p95 21–23 ms and 31–33 fps.
- **Renderer_Path.** The orbital layer's `state()` gives `kind` (`webgpu`, `splat-canvas`, `canvas`) and the Canvas cloud limit `CANVAS_SPLAT_MAX_ATOMS = 64` (`src/sim/splat/splatChoice.js`); `readoutFace` in `src/sim/splat/splatStatus.js` words it for the Renderer_Readout. The Canvas_LOD already measures the render frame rate (`lodFps` in `src/pages/sandbox/sandboxOrbitalsLod.js`).
- **Node tests run the real kernel.** `src/sim/simWorker.test.js` drives `createSimCore(kernel, memory)` on the vendored Wasm_Build in the test thread, which is how the Lab_Walkthrough_Test runs every lab without a browser.
- **Atom counts** of the Scene_Catalog (CLI `--dump-init`, 2026-12-16): 2 (`mol_hf`, `mol_hcl`, `mol_nacl`), 3 (`mol_h2o`), 5–9 (`neutralization`, `hf_water`, `sodium_water`, `atom_builder`, `water_dimer`, `nacl_water`, `isotope_ch4`), 16 (`h2_f2`, `neutron_activation`), 24 (`knallgas`, `peroxide_decomp`), 36–64 (`water_sphere`, `methane_burn`, `decay_chain`, `water_cluster`, `tritium_decay`, `argon_water`, `argon_cluster`), 128–216 (eight 3D gas scenes, `knallgas_3d`, `water_vapor`, `nh3_hcl`, `methane_burn_3d`), 256 (`argon_liquid`, `argon_phase`), 376–384 (`water_liquid`, `neutralization_3d`, `nacl_dissolve_3d`, `caf2_*`), 496 (`oil_water`) and 512 (`nacl_crystal`).
- **Place adds atoms only.** Molecule_Stamps are deferred in canvas-first-ui (design §30), so a lab cannot stamp an H₂ or O₂ molecule; the Starter_Lab therefore starts with the molecules in the scene.
- **JSON Schema tooling.** The only `ajv` in `node_modules` is 6.15.0, a transitive dependency of eslint, which supports draft-07 but not draft 2020-12.

### What the code offers the Beam_Labs

Confirmed in the repository on 2026-12-17, after subatomic-expansion checkpoint 14:

- **The Radiation_Delivery reaches the page.** `radiationDelivery` (`src/sim/simCoreEvents.js`, subatomic task 13.1) follows each Snapshot whose frames produced any births or events, and `onTrackDelivery` (`src/sim/snapshotTick.js`) hands the page every delivery in order, including those of Snapshots the newest-only mirror skipped. No delivery arrives while the Subatomic_Layer is off. A Decay_Event row has 19 f64 columns (`DECAY_COLUMNS` in `src/sim/simCoreDecayCmds.js`: `frame`, `sub`, `slot`, `z0`, `n0`, `z1`, `n1`, `parent`, `daughter`, `mode`, …) and a Capture_Event row 22 (`CAPTURE_COLUMNS` in `src/sim/simCoreCaptureCmds.js`: `frame`, `particle`, `kind`, `slot`, `z0`, `n0`, `z1`, `n1`, …). The delivery's copy turns `slot` into the page atom id, −1 for none (a free neutron's decay). A delivery keeps at most `MAX_SNAP_EVENT_ROWS` = 1,024 rows of each log and counts the rest in `trackInfo.snapshotDropped` (`src/sim/simProtocolTracks.js`). `audioTransmute.js::atomDecays` and `radiationIngest.js` already read these rows, so the lab reads data the page already receives.
- **Z_Placement exists.** The worker's `addAtomZ` (`src/sim/simCoreAddAtomZ.js`) and `wasmAddAtomZ` (`src/sim/wasmBridgeAddAtomZ.js`) landed with subatomic task 13.3. The 16 Page_Elements (`EL_SYMBOLS` in `src/sim/simCoreReads.js`) keep `addAtom`; canvas-first-ui task 41.1 adds `src/sim/atomPlacer.js::placement`, which routes the other 102 elements through `addAtomZ`. Gold (Z 79) therefore needs task 41; iodine is a Page_Element and does not.
- **Scene beams start on and cannot be stopped today.** `wasm-kernel/src/physics/beam.rs` emits a scene's `Ignition::Beam` at every frame boundary whose count is a multiple of `every`, from frame 0, so a scene starts with its beam, and no Command stops it. That is why `neutron_activation`'s beam runs for the whole scene. The Beam_Command of group 15 adds on and off.
- **Capture physics.** `capture.rs` captures a neutron with probability from the Capture_Table's thermal cross section (Sears 1992), scaled as 1/v and by the Cross_Section_Scale, and captures a proton only above the Coulomb_Barrier V_C = 1,440 keV·fm × Z / (1.2 fm × (1 + A^⅓)) (`proton_barrier_kev`: 10.55 MeV for ¹²⁷I in its test, and 13.9 MeV for ¹⁹⁷Au by the same formula). The Compound_Nucleus sheds its excitation as 1 to 3 γ photons. Capture_Table rows: ¹⁹⁷Au 98.65 b, ¹¹⁵In 202 b, ¹⁰⁷Ag 37.6 b, ¹²⁷I 6.15 b, ²⁷Al 0.231 b.
- **Half-lives** (`src/data/nuclidesFull.json`): ¹⁹⁸Au 2.695 d, 100 % β⁻; ¹²⁸I 24.99 min, 93.1 % β⁻ and 6.9 % β⁺/EC; ²⁸Al 2.245 min, 100 % β⁻.
- **The Radiation_Analysis** (`src/components/organisms/radiation-analysis/`) has the modes `energy`, `detector`, `tracks` and `spectrum` (`radiationAnalysisModes.js`) and opens from the `analysis` Toolbar_Item in the Radiation context (`ANALYSIS_KEY`, `src/utils/toolbarRadiation.js`). Group 15 adds the Nuclide_Population mode.
- **The Decay_Speed_Control** (`src/sim/decaySpeedState.js`, `decaySpeedStore.js`) offers fixed factors and Auto. Auto uses the worker's shortest-half-life read (subatomic-expansion Requirement 42.6); that read belongs to the control, so selecting Auto adds no read to the lab.

### External references

- The Compression Streams API is supported in all current browsers since 2023 ([web.dev](https://web.dev/blog/compressionstreams)), and the `deflate-raw` format is available to about 96 % of users ([caniuse](https://caniuse.com/mdn-api_compressionstream_compressionstream_deflate-raw)). Node 18 and later also expose `CompressionStream`, so the Share_Link codec runs unchanged in node tests. Content was rephrased for compliance with licensing restrictions.
- JSON Schema draft 2020-12 is the current published draft; ajv 8 validates it through `ajv/dist/2020`. A browser `canvas.toDataURL(type)` falls back to PNG when it cannot encode the requested type, so WebP capture is done in Playwright's Chromium.

## Architecture

```mermaid
flowchart LR
  subgraph Page["Sandbox_UI (main thread)"]
    Boot[Lab_Boot] --> Engine[Lab_Engine]
    Picker[Lab_Picker] --> Engine
    Chip[Current_Experiment_Chip] --> Details[Experiment_Details]
    Engine --> Coach[Lab_Coach]
    Engine --> Gate[Tool_Gate]
    Engine --> Demo[Demo_Runner]
    Engine --> Obs[Lab_Observer]
    Obs --> Eval[Condition_Evaluator]
    Ledger[Transmutation_Ledger] --> Obs
    Beam[Beam_Control, group 15] -- page state --> Obs
    RA[Radiation_Analysis mode] -- page state --> Obs
    Demo -- beam Demo_Action --> Beam
    Engine --> Store[Lab_Progress_Store]
    Picker --> Rate[Complexity lookup and Estimator]
    Probe[Device_Probe] --> Picker
    Codec[Package_Codec and Validator] --> Engine
    State[experimentState] --> Chip
  end
  subgraph Worker["Sim_Worker"]
    Core[simCore + Wasm_Build]
  end
  Engine -- existing Commands --> Core
  Demo -- existing Commands through Tool paths --> Core
  Core -- Snapshots --> Obs
  Core -- Snapshots --> State
  Core -- Radiation_Deliveries --> Ledger
  Beam -- Beam_Command --> Core
  subgraph Repo["Committed data"]
    Pkgs[src/data/labs/*.qaslab.json]
    Thumbs[src/data/thumbs/*.webp]
    Ratings[src/data/complexityRatings.json]
    Schema[experiment-package.v1.schema.json]
  end
  Pkgs --> Codec
  Schema --> Codec
  Thumbs --> Picker
  Ratings --> Rate
  subgraph Scripts["Scripts (served page on 6342, never started by them)"]
    Cap[Thumbnail_Script] --> Thumbs
    Meas[Complexity_Script] --> Ratings
  end
  Walk[Lab_Walkthrough_Test, node] --> Core
```

The Lab_Engine is a pure reducer (`src/sim/labEngine.js`) driven by a page adapter (`src/pages/sandbox/sandboxLab.js`) that feeds it Lab_Observations and carries out its effects (send Commands, update the Lab_Coach, the Tool_Gate and the chip). The same reducer, the Lab_Observer, the Condition_Evaluator and the Demo_Action translation run in node for the Lab_Walkthrough_Test.

### First visit

```mermaid
sequenceDiagram
  participant V as sandbox-view.js
  participant B as Lab_Boot
  participant S as Lab_Progress_Store
  participant E as Lab_Engine
  participant W as Sim_Worker
  V->>B: boot (replaces loadPreset('hf_water'))
  B->>B: read location.hash (Share_Link?)
  B->>S: read ui.labs
  S-->>B: absent (First_Visit)
  B->>B: fetch make-water.qaslab.json, validate
  B->>E: start(pkg)
  E->>W: loadScene lab_water (then layer Commands, none here)
  W-->>E: first Snapshot (epoch e)
  E->>E: Step 1 current, Step_Baseline
  B-->>V: scene Boot_Stage done, Page_Ready
  E->>V: Lab_Coach shows Step 1, Tool_Gate highlights the Force hand
```

### Lab_Engine states

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Loading: start(lab)
  Loading --> Running: first Snapshot of the new epoch
  Running --> Running: step k done → step k+1 (latch)
  Running --> Loading: reset / reload / clear (new epoch, restart at step 1)
  Running --> Completing: last step done
  Completing --> Summary: visual ≤ 1.5 s
  Summary --> Idle: Keep playing / Pick another
  Summary --> Loading: Replay / Next lab
  Summary --> Bonus: Try the bonus (Bonus_Goal not done)
  Bonus --> Summary: Bonus_Goal done
  Bonus --> Idle: Skip / Exit guide / load another entry
  Running --> Idle: Skip / Exit guide / load another entry
```

The Bonus_Goal is evaluated in Running, Completing, Summary and Bonus against the Lab_Start_Baseline and latches on its own; it never moves the engine out of Running (Property 25).

### Module map

New modules are split along real seams so each stays within the 150-line code limit. Paths use the existing aliases (`#sim/`, `#data/`, `#utils/`, `#molecules/`, `#organisms/`, `#pages/`); no new alias is added.

| Module | Responsibility | Phase |
| --- | --- | --- |
| `src/sim/experimentState.js` | The loaded entry: id, kind, title, loading, edited, empty, verdict, lab progress; emits `experiment-change` | A |
| `src/sim/experimentChipFace.js` | Pure chip face and accessible name | A |
| `src/sim/experimentChipAnchor.js` | Pure chip placement that avoids the Toolbar, the Toolbar_Handle, the Mode_Chip and the Lab_Coach | A |
| `src/components/molecules/experiment-chip/` | The chip element, template, CSS | A |
| `src/components/molecules/experiment-details/` | The details panel, product rows (moved from `experimentHud.js`), controls | A |
| `src/data/experimentHooks.js` | One-line hook per Experiment_Catalog id | A |
| `src/sim/pickerEntries.js` | Picker_Entries from the catalog, Built_in_Packages and imports | A, B |
| `src/sim/pickerSections.js` | Continue, Start here, categories, filters; reuses `labGallery.js` | A |
| `src/components/organisms/lab-picker/` | The sheet, head, sections, cards, Lab_Details, sheet drag | A |
| `src/sim/labPickerBind.js` | Toolbar `lab` opener (replaces `labGalleryBind.js`) | A |
| `src/sim/complexityRating.js` | Load_Index, Projected_Load, rating and words | A |
| `src/sim/complexityEstimate.js` | Complexity_Estimate from the committed coefficients | A |
| `src/sim/complexityLookup.js` | Ratings_File fetch and per-path lookup | A |
| `src/sim/deviceSpeed.js` | Pure Device_Speed, predicted load and warning rule | A |
| `src/pages/sandbox/sandboxDeviceProbe.js` | Reads frame times from the render loop and the Renderer_Path | A |
| `scripts/labs/captureThumbs.js`, `thumbPlan.js`, `thumbEncode.js` | Thumbnail_Script | A |
| `scripts/labs/measureComplexity.js`, `complexityFit.js`, `complexityRecord.js` | Complexity_Script | A |
| `src/data/labs/experiment-package.v1.schema.json` | Package_Schema | B (labs), C (media) |
| `src/sim/labSchemaCheck.js` | Subset JSON Schema interpreter used as the Package_Validator core | B |
| `src/sim/labCondition.js` | Condition_Vocabulary table and semantic checks | B |
| `src/sim/labConditionEval.js` | Condition_Evaluator | B |
| `src/sim/labObserve.js`, `labObserveMolecules.js` | Lab_Observer | B |
| `src/sim/labEngine.js` | Pure step reducer | B |
| `src/sim/labLayers.js` | Scene_Ref and Layer_Settings to Commands | B |
| `src/sim/labDemo.js`, `labDemoSelect.js` | Demo_Action translation and Atom_Selector resolution | B |
| `src/sim/labHints.js` | Hint_Ladder reducer | B |
| `src/sim/labHighlight.js` | Reveal_Target choice | B |
| `src/utils/toolbarLab.js` | Tool_Gate faces (beside `toolbarRadiation.js`) | B |
| `src/sim/labProgress.js` | Lab_Progress_Store | B |
| `src/sim/labBootChoice.js` | Pure boot decision | B |
| `src/pages/sandbox/sandboxLab.js`, `sandboxLabEvents.js`, `sandboxLabDemo.js`, `sandboxLabGhost.js`, `sandboxLabHighlight.js`, `sandboxLabCelebrate.js`, `sandboxLabBoot.js` | Page adapters | B |
| `src/components/molecules/lab-coach/`, `lab-summary/`, `welcome-back/` | Lab surfaces | B |
| `src/utils/audioLabCue.js` | Celebration_Cue | B |
| `src/data/labs/labList.js`, `src/data/labs/*.qaslab.json` | Built_in_Packages and launch order | B |
| `src/sim/labTransmute.js` | Transmutation_Ledger: fold Radiation_Deliveries, reconcile with Snapshot compositions | B (beam) |
| `src/sim/labConditionBeam.js` | Evaluation of `transmuted`, `placed`, `beam` and `analysis`, so `labConditionEval.js` stays within 150 lines | B (beam) |
| `src/sim/labEngineBonus.js` | Bonus_Goal latch and the `bonus` status of the reducer | B (beam) |
| `src/pages/sandbox/sandboxLabBeam.js` | Page adapter: feeds the ledger from `onTrackDelivery`, reads the Beam_Control, Radiation_Analysis and Decay_Speed_Control state, records Placed_Atoms | B (beam) |
| `scripts/labs/walkthroughBeam.js` | Walkthrough shim for the Beam_Control, the Radiation_Analysis mode, the Auto_Clock rule and the ledger | B (beam) |
| `src/sim/labPackageCheck.js`, `labPackageMedia.js` | Full Package_Validator: limits, media, scene ids | C |
| `src/sim/labPackageCodec.js` | Canonical_Form serialize and parse | C |
| `src/sim/labLink.js` | Share_Link encode and decode | C |
| `src/pages/sandbox/sandboxLabShare.js` | Export, Copy link, Import wiring | C |
| `src/components/molecules/import-review/` | Import_Review dialog | C |

## Components and Interfaces

### Component 1: Boundary

The lab system is page code. It may:

- read decoded Snapshots, `SimState`, the Toolbar state, the Selection and the Geiger_Counter page state;
- read the Radiation_Deliveries through `onTrackDelivery`, and the page state of the Beam_Control, the Radiation_Analysis and the Decay_Speed_Control (Beam_Labs);
- send the Commands listed in "What the code offers today" through `simClient`, directly or through the existing Tool and Toolbar paths, and the Beam_Command only through the Beam_Control's own path;
- add one Lab_Scene `SceneDef` (Component 20).

It does not add a Command type, a Snapshot field, a worker read or a kernel export. Requirement 1.7 holds because the Tool_Gate is the only code in the input path, and with no Guided_Lab running it returns every item's original face and passes every input through unchanged (Property 17).

Small refactors of existing Tool modules expose pure Command builders that the Demo_Runner shares: the Place_Tool's addAtom arguments, the tweezer and Force_Hand trap parameters, the Radioactive_Source emission schedule (already pure), and the Selection setter. Each refactor keeps the Commands byte-for-byte equal, which the existing tool tests and the Commands_File parity legs confirm. From canvas-first-ui task 41 on, the Place_Tool's builder is `atomPlacer.js::placement`, which gives `addAtomZ` for an element outside the Page_Elements; the Demo_Runner uses it unchanged. For the Beam_Labs the Demo_Runner and the Lab_Engine also use the Beam_Control's Command builder and setter. If group 15 does not export them as pure functions, the beam-lab task exposes them the same way, keeping the Commands equal.

The lab adds no worker read for the Beam_Labs. The beam state, the Beam_Path and the Radiation_Analysis mode are page state the controls already hold; the Transmutations come from the Radiation_Deliveries the page already receives and from the Snapshot compositions.

### Component 2: Current entry state

`src/sim/experimentState.js` holds the one record the chip, the details and the Lab_Engine read:

```js
/** @typedef {{ id: string, kind: 'scene' | 'lab' | 'empty' | 'none', title: string, name: string,
 *   icon: string, loading: boolean, edited: boolean, epoch: number,
 *   verdict: 'NONE' | 'PARTIAL' | 'COMPLETE' | null, badge: string,
 *   lab: { id: string, step: number, steps: number, done: number } | null }} CurrentEntry */
export function currentEntry() {}            // the record
export function onEntryChange(fn) {}         // subscribe; returns the unsubscribe
export function noteLoadStart(entry) {}      // from loadClassicExperiment and the Lab_Engine
export function noteLoadDone(epoch) {}
export function noteEdit() {}                // Place_Tool, Erase_Tool, Edit_Undo
export function noteClear() {}               // clearField
export function noteVerdict(verdict, rows) {} // from experimentHud's adapters
export function noteLab(progress) {}         // from the Lab_Engine
```

`loadClassicExperiment` calls `noteLoadStart` before it awaits the kernel and `noteLoadDone` after `syncSceneState`. A load by `loadPreset` (the boot scene) is a `scene` entry too, so the chip names the boot scene where nothing did before. The Edited_Marker is set by the Place_Tool, Erase_Tool and Edit_Undo paths and cleared by any load, reset or clear (Requirement 2.5).

### Component 3: Current_Experiment_Chip and Experiment_Details

**Chip face** (`experimentChipFace.js`, pure):

| State | Visible text | Dot | Ring |
| --- | --- | --- | --- |
| Guided_Lab running | `<icon> Make water · Step 2 of 3` | — | done / n |
| Free_Scene with expected products | `<icon> Hydrogen and oxygen explode into water · Waiting` (Partial, Complete) | amber, amber, green | — |
| Subatomic Free_Scene | `<icon> Watch tritium decay · Radioactive` (the `experimentBadge.js` kind, shortened) | yellow | — |
| Other Free_Scene | `<icon> Hydrofluoric acid in water` | — | — |
| Edited | the face plus `· edited` | — | — |
| Cleared | `Empty field` | — | — |
| Loading | `Loading Make water…` | pulsing (static under Reduced_Motion) | — |

The accessible name is the full sentence: "Current experiment: Make water. Step 2 of 3. Open details." The title truncates with an ellipsis at min(60 vw, 360 px) (Requirement 2.9).

**Placement** (`experimentChipAnchor.js`, pure): the default anchor is the canvas container's top-left corner, inset 12 px. The function takes the chip size, the viewport and the obstacle rectangles (Toolbar, Toolbar_Handle, Mode_Chip, Lab_Coach) and returns the first candidate that keeps an 8 px gap: top-left, below the Toolbar's rectangle, right of a vertically docked Toolbar, top-right. The page recomputes it on resize, on the Toolbar's `move` and autohide changes, and when the Mode_Chip or Lab_Coach shows. OD4 records the alternatives.

**Experiment_Details** is a non-modal popover anchored under the chip, max 420 px wide and 92 % of the viewport height with a scrolling body. It shows:

- the title, technical name, formula and ΔH (the `enthalpy` view of `labGallery.js`), the badge and the Illustrative_Markers;
- for a Free_Scene with expected products, the product rows and the highest verdict that `updateProductHud` drew into `#expGuideHud`;
- for a Guided_Lab, the Lab_Goal and the step titles marked done, current, upcoming or "done before";
- Reset, Change experiment, and for a Guided_Lab Restart lab, Exit guide and Reset progress; in Phase C, Export and Copy link.

**Retiring the Experiment_HUD (OD3).** `#expGuideHud` leaves `src/index.html`. `experimentHud.js` keeps its exported names (`updateExperimentHud`, `updateProductHud`) as adapters that call `noteVerdict`, so `reactionRules.js` and `experiments.js` change by at most their import lines, and the announcement (waves, `playQuantumSound`, `addReactionLog`) stays. The Startup_Loader's live-check list in the canvas-first-ui checkpoint 37 helper names `#expGuideHud`; the Phase A checkpoint replaces it with the chip's id.

### Component 4: Lab_Picker sheet

**Layout options (OD1).**

| Option | Shape | For | Against |
| --- | --- | --- | --- |
| **A. Responsive sheet (recommended)** | Side sheet from the left in landscape ≥ 768 px (clamp(360 px, 36 vw, 480 px) wide, full height), bottom sheet otherwise (62 % height, grab handle to 92 %) | The loaded scene stays in view behind a light scrim; one component; the standard tablet pattern; the bottom sheet is in thumb reach on a phone | Fewer cards per screen than the full canvas; the sheet drag must not fight the list scroll (Requirement 31.5) |
| B. Restyled full-canvas gallery | Today's dialog with Thumbnails added | Most browsing room; least new code | Hides the scene; the "heavy handed" complaint stays |
| C. Chip popover plus "Browse all" | A short list under the chip; B for browsing | Lightest quick switch | Two surfaces to maintain; Thumbnails do not fit; on a 390 px phone the popover becomes a sheet anyway |
| D. Separate launcher route (`/labs`) | A page of cards linking to `/sandbox#lab=<id>` | Linkable, room for rich media | Leaves the live canvas; every pick reboots the Wasm_Build (seconds) |

Option A is recommended because it answers both complaints with one surface: the scene and the Current_Experiment_Chip stay visible while browsing, and the sheet is lighter than a full-screen takeover. Option C's quick switch is mostly covered by the Continue_Section and the chip's Change experiment.

**Structure.** `<lab-picker id="labPicker">` is a light-DOM hybrids organism like the Lab_Gallery it replaces:

```
lab-picker (role=dialog, aria-modal, labelled "Experiments")
├── scrim (tap closes)
└── sheet  [data-shape="side" | "bottom"] [data-size="half" | "full"]
    ├── grab handle (bottom shape only) + header: title, Import (Phase C), Close
    ├── search field + filter chips (Guided only, Difficulty ×3, Runs well here, tags ▸, Show validation (n))
    ├── list view
    │   ├── Continue (≤ 3, horizontal row)        hidden while filtering or empty
    │   ├── Start here (Launch_Labs, horizontal row) hidden while filtering
    │   └── one section per category: Guided_Labs then Free_Scenes, 2-column card grid
    └── details view (Lab_Details) with Back
```

The shape follows `matchMedia('(min-width: 768px) and (orientation: landscape)')` and updates on change. The bottom sheet's drag uses Pointer Events on the handle and header only: release above 77 % of the viewport height expands to 92 %, a drag down past 30 % of the sheet height closes, otherwise it springs back. Reduced_Motion removes the slide and spring.

**Card** (Picker_Card): a 16:10 Thumbnail tile (fixed size, `loading="lazy"`, `decoding="async"`), the title (2 lines max), the hook (2 lines max), a meta row (Difficulty and minutes for a Guided_Lab; the Complexity_Rating badge; the Slow_Device_Warning icon), and up to 3 tags. The whole card is one button with the accessible name "Make water. Guided lab, Beginner, about 3 minutes. Complexity: Very light." Cards sit in a 2-column grid at sheet widths of 360–520 px (each at least 160 px wide), so a 390 px phone and a 480 px side sheet both show two columns.

**Lab_Details** shows a Screenshot carousel (swipe, previous and next buttons, arrow keys, dots), the title, hook and description, a meta row (Difficulty, minutes, Complexity_Rating with its word and "measured" or "estimated", the device prediction), "What you'll do" (the Lab_Goal and "3 steps", with the step instructions kept for the run, OD25), the Illustrative_Markers and the tags. Buttons: Start lab (primary) and Free play for a Guided_Lab; Load for a Free_Scene. Back returns to the list at the saved scroll position.

**Sections and filters** (`pickerSections.js`, pure) reuse `fold`, `matchesQuery`, `groupEntries` and the validation rule of `labGallery.js`. The search text of an entry adds its hook. The Featured_Section is a view, and each entry is still listed in exactly one category section (Property 3).

**Card tap (OD2).** A tap opens the Lab_Details; Start or Load is the second tap. This gives the Screenshots and the warning room, and it avoids the accidental reload that a one-tap load causes today, which discards the user's scene. The alternative is a one-tap load with an Undo toast.

### Component 5: Picker_Entry model

```js
/** @typedef {{ id: string, kind: 'lab' | 'scene', source: 'catalog' | 'builtin' | 'imported',
 *   title: string, name: string, hook: string, desc: string, formula: string, dH: string,
 *   category: string, icon: string, tags: string[], difficulty: '' | 'beginner' | 'intermediate' | 'advanced',
 *   minutes: number, thumb: string, shots: string[], sceneRef: object, layers: object,
 *   markers: { text: string, why: string }[], featured: number, steps: number, goal: string }} PickerEntry */
export function catalogEntries(catalog, hooks) {}  // Free_Scenes from the Experiment_Catalog
export function packageEntry(pkg, source) {}       // a Guided_Lab or Free_Scene from a package
export function allEntries({ catalog, hooks, builtins, imported }) {}
```

A catalog entry's hook comes from `src/data/experimentHooks.js` (one line per id, at most 100 characters); a missing hook falls back to the first sentence of the description, and the catalog test requires a hook for every id. A package's title, hook, description, Difficulty, minutes and tags come from its Package_Meta.

### Component 6: Thumbnails and the Thumbnail_Script

```
node scripts/labs/captureThumbs.js [url=http://localhost:6342/sandbox] [--only=a,b] [--shots] [--headed]
```

- **Plan** (`thumbPlan.js`): per entry id, the capture frame (default 90 frames, 1.5 s), whether to arm the scene's ignition (`autoTrigger`, so a combustion card shows the reaction), and for a Built_in_Package the Screenshot frames, each after a given number of its Show_Me steps (for "Make water": the start, after the push, after the water forms).
- **Capture.** One Chromium page at 1280 × 800 (16:10, so the Zoom_Fit frames the stage like the card). For each entry: load it through `loadClassicExperiment(id, { frame: true })` or the lab loader, pause at the capture frame with the worker's `pauseAt` Command, add a style tag that hides everything over the canvas layers (the Toolbar, `#panelLayer`, the chip, the Lab_Coach, the Mode_Chip, `#speedBadge`), and take an element screenshot of `#canvasContainer`.
- **Encode** (`thumbEncode.js`, in the page): draw the PNG into a 400 × 250 (or 800 × 500) canvas with `createImageBitmap`, then `toDataURL('image/webp', q)` from q = 0.82 down in steps of 0.08 until the file fits 40 KB (120 KB for a Screenshot), and write `src/data/thumbs/<id>.webp` (`<id>-<n>.webp`).
- **Server.** The script checks the URL first; unreachable means a message and exit code 1. It never starts or stops a server.
- **Check.** `scripts/labs/thumbs.test.js` reads every catalog id and Built_in_Package and checks that the file exists, has the RIFF/WEBP signature, decodes to the right dimensions (the VP8/VP8L/VP8X header), and is within its byte limit.

At about 15–25 KB per Thumbnail, 48 Thumbnails come to about 1 MB and the 6 labs' Screenshots to about 1.2 MB more. Each checkpoint's Size_Record lists them.

**Beam_Labs.** Their plan entries capture the Thumbnail after the Show_Me of the `beam-on` step, so the card shows the beam, its Emitter_Marker and the target atoms (Requirement 35.9). The Screenshots follow the same rule as the other labs: each after a given number of Show_Me steps, the last one after the transmutation.

### Component 7: Complexity_Rating

**Formula.** For an entry on Renderer_Path p, on the Reference_Device:

- R_p = the 95th-percentile render cost per frame in ms at 1× speed, taken as `t − begin` of each drawn frame in the `perfProbe.js` frame log (the main-thread time from the frame's start to the end of drawing);
- F = the Sim_Worker frames per second at speed Infinity (the worker steps in 8 ms slices and yields, so F includes that overhead);
- Load_Index L_p = max(R_p / 16.67, 60 / F): the share of a 60 Hz frame the renderer needs, or the share of a core the simulation needs at 1×, whichever is larger;
- Projected_Load P_p = Tablet_Factor × L_p, with Tablet_Factor 2 (OD6);
- Complexity_Rating: 1 Very light (P < 0.2), 2 Light (P < 0.4), 3 Medium (P < 0.8), 4 Heavy (P < 1.6), 5 Very heavy (P ≥ 1.6).

**Calibration against the last perf runs.** `knallgas_3d`: R ≈ 4.5 ms (0.27) and F ≈ 175 (0.34), so L = 0.34, P = 0.69, Medium. `water_liquid`: R ≈ 22.6 ms, so L ≥ 1.36, P ≥ 2.7, Very heavy; it already runs at 31 fps on the Reference_Device. The 24-atom `knallgas` is expected to rate Very light. The atom count, the Subatomic_Layer, the charge model and the 2D or 3D box enter through the measured R and F, and through the estimate below.

**Busiest phase.** The script measures after the activity starts, because a scene is cheapest before its reaction: a scene with an ignition is loaded with `autoTrigger` and measured 1 s after the ignition frame; a Subatomic_Layer scene is measured from 1 s after its first composition change (at most 10 s); a Built_in_Package is measured while its Show_Me demonstrations run.

**Procedure** (`measureComplexity.js`, reusing `installProbe`, `measureWindow` and `referenceDevice`):

```
node scripts/labs/measureComplexity.js [url] [--only=ids] [--seconds=3] [--trials=2] [--headed]
```

For each entry: load, wait for the busiest phase, a 3 s window at 1× (R), a 3 s window at maximum speed (F), two trials, median of each. The Renderer_Path is the one the page draws: headless Chromium usually reports `splat-canvas` (≤ 64 atoms) or `canvas`; a `--headed` run, or Chromium flags that enable WebGPU, adds the `webgpu` path. An unmeasured path is `null` (OD7).

**Ratings_File** (`src/data/complexityRatings.json`):

```json
{
  "version": 1,
  "measuredAt": "2026-12-20T10:00:00Z",
  "device": { "machine": "Mac14,10", "cpu": "Apple M2 Pro × 12", "browser": "chromium 158 (headless)", "gpu": "SwiftShader" },
  "tabletFactor": 2,
  "thresholds": [0.2, 0.4, 0.8, 1.6],
  "entries": {
    "knallgas_3d": {
      "atoms": 192, "layers": { "subatomic": false, "config": "baseline", "periodic3d": true },
      "simFps": 175,
      "paths": { "canvas": { "renderP95Ms": 4.5, "load": 0.34, "rating": 3 }, "splat-canvas": null, "webgpu": null }
    }
  },
  "model": { "render": { "canvas": [0.3, 0.011, 0], "webgpu": null }, "sim": [0.05, 0.0021, 0.004, 0.006] }
}
```

**Complexity_Estimate** (`complexityEstimate.js`). For an entry without a matching record (an imported package with other Layer_Settings, or a scene a newer build added):

- R̂_p = r0 + r1·n + r2·n·[clouds drawn on p];
- Ŝ (ms per frame at maximum speed) = s0 + s1·n + s2·n·[Subatomic_Layer] + s3·n·[Ewald charge model];
- the 3D-periodic flag adds s4·n when the fit finds it significant, else it is dropped;
- L̂ = max(R̂_p / 16.67, Ŝ · 60 / 1000), rated by the same thresholds, labelled "estimated";
- for a package on a built-in scene, the estimate is at least that scene's measured rating (Requirement 9.4).

`complexityFit.js` fits the coefficients by non-negative least squares (projected gradient over the measured records), so every coefficient is ≥ 0 and the estimate is monotone in the atom count and in each layer flag (Property 6). The fit and its residuals are printed for the checkpoint notes.

**Badge.** The card shows the word and a five-segment meter; the Lab_Details add "measured on a reference laptop; projected for a mid-range tablet" or "estimated".

### Component 8: Device_Probe and Slow_Device_Warning

- **Path.** `pageOrbitals()?.state().kind` gives the Renderer_Path, the same state the Renderer_Readout reads (Requirement 10.1).
- **Frame times.** The page's render loop already calls `noteRenderFrame()` after drawing; the probe keeps a 240-entry ring of `performance.now()` differences between frame start and the end of drawing, filled only while the tab is visible, the scene runs at 1×, and no sheet or dialog animation runs. No extra timer or animation frame is added (Requirement 10.3).
- **Device_Speed** D = median local render time / the loaded entry's R on the same path, from at least 120 frames, clamped to 0.25–16. A loaded entry whose R is below 1 ms gives no D (too small to compare); D stays unknown until a heavier entry runs. D is kept for the page's life and updated on each qualifying run.
- **Prediction** for a candidate c: P_local(c) = D × L_p(c). The Slow_Device_Warning shows when P_local ≥ 0.9, a small margin under a full frame.
- **Unknown D.** Warn on ratings 4 and 5 when the path is `canvas` or `navigator.hardwareConcurrency` ≤ 4.
- **Clouds note.** On `canvas` or `splat-canvas` with more than 64 atoms, the Lab_Details say "Orbital clouds draw as a plain glow on this device" (Requirement 10.6).
- **Never blocking.** Start lab, Free play and Load stay enabled; the Lab_Details add "This may run slowly here" (Requirement 10.7).

`deviceSpeed.js` is pure: `deviceSpeed(localMs, refMs)`, `predictedLoad(d, entryLoad)`, `slowWarning({ d, rating, path, cores, load })`.

### Component 9: Guided_Lab model

A Guided_Lab is the `lab` member of an Experiment_Package (Component 22). The model limits (Requirement 11):

| Field | Type and limit |
| --- | --- |
| `goal` | string ≤ 120 |
| `steps` | 1–12 Lab_Steps |
| `steps[].id` | `[a-z0-9-]{1,24}`, unique in the lab |
| `steps[].title` | string ≤ 40 |
| `steps[].instruction` | string ≤ 280 |
| `steps[].hints` | 0–3 strings ≤ 200 |
| `steps[].success` | Success_Condition (Component 10) |
| `steps[].tools` | `{ only?: Restrictable_Item[], highlight?: (Toolbar_Item key or `beam` for the Beam_Control)[], why?: string ≤ 80 }` |
| `steps[].showMe` | 1–16 Demo_Actions (Component 14) |
| `summary` | `{ what: ≤ 600, why: ≤ 600, equation?: ≤ 80, dH?: ≤ 16 }` |
| `bonus` | optional; one Lab_Step with the same fields and limits, its id unique among the step ids (Requirement 36) |

**Scene_Ref** is `{ "builtin": "<Scene_Catalog id>", "seed"?: integer ≥ 0 }` or `{ "empty": { "box_pm": [w, h, d], "bath_k": T, "gamma": γ } }` with 400 ≤ w, h ≤ 12,000, 200 ≤ d ≤ 12,000, 1 ≤ T ≤ 5,000, 0 ≤ γ ≤ 1.

**Layer_Settings** is `{ "config"?: preset name, "subatomic"?: boolean, "decayClock"?: ≥ 1 or "auto", "crossSection"?: ≥ 1, "rangeScale"?: ≥ 0, "beam"?: { "on": boolean, "particle"?: "neutron" | "proton", "energy"?: Beam_Control preset key } }`. A `beam` setting needs a scene with a scene beam (Requirement 25.9).

**Load order** (`labLayers.js`, pure; Property 9):

1. a built-in Scene_Ref: `loadClassicExperiment(id, { seed, frame: true })`, which sends `loadScene`; an empty-box Scene_Ref: `clear`, `setBounds { w, h, d }`, `bath { t }`, `gamma { g }`, and the experiment state becomes `kind: 'empty'` with the package's title;
2. then, for each setting present, in this order: `config { name }`, `subatomic { on }`, `decayScale { scale }` (or, for `"auto"`, the page op `decayMode: 'auto'`, which selects the Decay_Speed_Control's Auto mode and sends no Command at load), `crossSectionScale { scale }`, `rangeScale { scale }`;
3. then the beam setting, as the page op `beam { on, particle, energy }`, which calls the Beam_Control's setter. The Beam_Control sends its own Commands (the Beam_Command), so the control shows the lab's state and a later tap on it starts from there (Requirement 35.2).

`labLayers.js` returns direct Commands and page ops in one ordered list; the page adapter carries out the ops, and the walkthrough shim carries them out with the same builders (Component 21).

A Reset during a Guided_Lab replays this list, so an empty-box lab resets to its own box (`resetExperiment` alone would do nothing, since an empty box has no Scene_Catalog id), and a Beam_Lab resets with its beam off.

Package text is plain Unicode; formulas use Unicode sub- and superscripts as the catalog does.

### Component 10: Condition_Vocabulary

A Success_Condition is a JSON object with `kind` and only that kind's parameters. Counts default to the increase since the Step_Baseline; `"measure": "total"` reads the absolute count. `op` is `>=` by default.

| Kind | Parameters | True when |
| --- | --- | --- |
| `molecules` | `formula`, `op`, `value`, `measure` | the molecule count with that formula key (for example `H2O`) compares true |
| `atoms` | `element` or `nuclide` (`I-128`), `op`, `value`, `measure` | the atom count of that element or nuclide compares true |
| `changed` | `from`?, `to`?, `op`, `value` | the number of atom ids in the Step_Baseline whose element is now different (filtered by from and to) compares true |
| `bonds` | `event` (`formed`, `broken`), `pair`? ([el, el]), `op`, `value` | without `pair`: the change of the Snapshot's `formed` or `broken` counter since the Step_Baseline; with `pair`: the bonds of that element pair present in the Step_Baseline and absent now (broken), or absent then and present now (formed) |
| `near` | `a`, `b` (Atom_Selectors), `within_pm` | an atom of a molecule matching `a` is within `within_pm` (minimum image in the periodic axes) of an atom of another molecule matching `b` |
| `tool` | `tool` | the active Tool is that Tool |
| `action` | `action`, `op`, `value` | the Toolbar action ran that many times since the Step_Baseline (`spark`, `hot`, `cold`, `reset`, `chamber`, `fit`, `pause`, `clouds`) |
| `geiger` | `placed: true`, or `op`, `value` | the detector exists, or the Geiger_Counter counted that many particles since the Step_Baseline |
| `selected` | `element`, `nuclide` or `formula` | the Selection is an atom of that element or nuclide, or a molecule of that formula |
| `elapsed` | `frames` | that many simulated frames passed since the Step_Baseline (it holds still while paused) |
| `temperature` | `op`, `kelvin` | the Observables temperature compares true |
| `transmuted` | `fromZ`?, `toZ`?, `placed`?, `op`, `value` | the number of distinct atom ids with at least one Transmutation in the Transmutation_Ledger since the Step_Baseline (filtered by the Z before, the Z after, and the Placed_Atoms when `placed` is true) compares true |
| `placed` | `element`?, `inBeam`?, `op`, `value` | the number of Placed_Atoms placed since the Step_Baseline and present now (of that element; inside the Beam_Path when `inBeam` is true) compares true |
| `beam` | `on`, `particle`? | the Beam_Control reports the scene beam on (`on: true`) or off (`on: false`), with that particle when given |
| `analysis` | `mode` | the Radiation_Analysis is open in that mode (for example the Nuclide_Population mode) |
| `all` | `of`: 1–8 conditions | every child is true |
| `any` | `of`: 1–8 conditions | at least one child is true |

**Limits** (Requirement 12.11): depth ≤ 3, at most 8 leaves, counts 0–10,000, `within_pm` 10–5,000, `kelvin` 1–20,000, `frames` 1–36,000, element symbols from the Element_Display_Records (Z 1–118), nuclides as `<symbol>-<A>` with A from Z to 300, `fromZ` and `toZ` integers 1–118, `particle` `neutron` or `proton`, `mode` from the Radiation_Analysis mode keys (`energy`, `detector`, `tracks`, `spectrum` and the Nuclide_Population key of group 15), formulas matching `^[A-Z][A-Za-z0-9+−-]{0,31}$`, tool and action keys from fixed lists.

**Atom_Selector**: `{ "formula": "O2" }`, `{ "element": "H" }` or `{ "nuclide": "He-3" }`, with an optional `"nearest": [fx, fy]` (box fractions 0–1) for demonstrations; `near` ignores `nearest`.

**What the beam leaves read** (Requirements 12.14–12.17, 13.4, 13.7). None makes a worker read or a kernel call on the main thread.

| Leaf | Reads | Source |
| --- | --- | --- |
| `transmuted` | the Transmutations after the Step_Baseline's ledger length, up to the observation's | the Transmutation_Ledger: Decay_Event and Capture_Event rows of the Radiation_Deliveries (`slot` as page id, `z0`, `z1`, `frame`), reconciled with the Snapshot compositions' Z (Component 11) |
| `placed` | the Placed_Atom ids after the Step_Baseline's count, each atom's element and position | page state: the Place_Tool path reports each placed id; the element and the position come from the Snapshot (Z from the composition block while the layer is on) |
| `beam` | on/off, particle, energy preset | page state the Beam_Control keeps when it sends the Beam_Command |
| `analysis` | open, mode | page state of the Radiation_Analysis panel |

`placed` with `inBeam` tests the atom's distance from the beam axis against the Beam_Path half-width, from the Beam_Control's page state, and across a periodic axis by the minimum image. `transmuted` with `placed` keeps only Transmutations of Placed_Atom ids, so an atom born from the beam (a stopped proton that picks up an electron) cannot complete a step meant for the user's target.

**Why these fifteen.** The first eleven cover the maintainer's examples ("a water molecule forms": `molecules`; "an atom changes element": `changed`; "the Geiger counts 10 particles": `geiger`; "a bond breaks": `bonds`) and what the Launch_Labs need to teach a tool (`tool`, `action`, `selected`), to ask for a gesture (`near`), and to pace a step (`elapsed`, `temperature`). The Beam_Labs add four. `transmuted` counts Transmutations as events: unlike `changed`, it sees an atom placed after the baseline's start, and a chain such as ¹⁹⁷Au → ¹⁹⁸Au → ¹⁹⁸Hg as one Z change from 79 to 80. `placed` asks for "an atom of any element in the beam", which `atoms` cannot say. `beam` with `on` covers both "turn the beam on" and "stop the beam" without negation. `analysis` checks that the user opened the view the step teaches. A nuclide's presence (the brief's `nuclidePresent { z, n }`) is already `{ "kind": "atoms", "nuclide": "Hg-198", "measure": "total" }`, so no fifth leaf is added (OD30). There is deliberately no `not` and no arithmetic: a step says what should happen, and without negation a condition cannot be true "vacuously" at the step start.

**Latching.** A step completes the first time its condition is true on an observation after it became current. A condition that later turns false does not undo it (Property 13).

### Component 11: Lab_Observer

`observe(snap, page)` in `src/sim/labObserve.js` is pure:

```js
/** @typedef {{ epoch: number, frame: number, atoms: number,
 *   molecules: Map<string, number>, elements: Map<string, number>, nuclides: Map<string, number>,
 *   elementOf: Map<number, string>, bonds: Set<string>, bondPairs: Map<string, number>,
 *   formed: number, broken: number, temperature: number, box: number[],
 *   tool: string, selection: { id: number, element: string, nuclide: string, formula: string } | null,
 *   geiger: { placed: boolean, total: number }, actions: Map<string, number>,
 *   placed: readonly number[], placedAt: Map<number, number[]>,
 *   beam: { present: boolean, on: boolean, particle: '' | 'neutron' | 'proton', energy: string,
 *           path: { origin: number[], dir: number[], halfWidthPm: number } | null },
 *   analysis: { open: boolean, mode: string },
 *   transmutations: readonly Transmutation[], ledgerLen: number }} LabObservation
 * @typedef {{ id: number, z0: number, z1: number, frame: number, source: 'decay' | 'capture' | 'composition' }} Transmutation */
export function observe(snap, page, ledger) {}
```

- **Molecules** (`labObserveMolecules.js`): union-find over the Snapshot's reported bonds by atom id, then `classifyCluster` on each component's atoms for the formula key. This equals `detectMolecules` on the page mirror (Property 12) and costs O(n + bonds).
- **Elements**: Z from the composition block while `H.SUBATOMIC` is 1, else the element index's symbol; nuclides as `<symbol>-<Z+N>` from the composition (Natural_Mode N resolved by the kernel).
- **Bonds**: the reported bonds as `min(id):max(id)` keys, and a per-element-pair count; `formed` and `broken` from the header counters.
- **Page state**: the active Tool (the Toolbar's `tool`), the Selection (`SimState.selectedAtomId` and its molecule), the Geiger_Counter (`geiger()` and its total), and the per-action counters that `sandboxLabEvents.js` keeps from `toolbar-action` events since the last load.
- **Beam_Lab page state** (`sandboxLabBeam.js`, Requirement 13.7): the Placed_Atom ids in placement order, which the Place_Tool path reports beside its `noteEdit` call and a load, reset or clear empties; `placedAt`, the current positions of the Placed_Atoms still present, from the Snapshot; the Beam_Control's on/off, particle, energy preset and Beam_Path (`present: false` on a scene without a scene beam); and the Radiation_Analysis's open state and mode. Each list is append-only within an epoch, so an observation holds a read-only prefix and its length, and a Step_Baseline's length marks "since the baseline".
- **Transmutation_Ledger** (`labTransmute.js`, pure; Requirements 13.8–13.11, Property 24). One ledger per epoch, folded by the page adapter from every Radiation_Delivery that `onTrackDelivery` hands it, before the next poll reads it:
  - `foldDelivery(ledger, d)` appends one Transmutation for each Decay_Event row and each Capture_Event row with a page atom id ≥ 0 and `z1 ≠ z0`, in row order, and sets `through` to the delivery's frame. A neutron capture keeps Z, so only a decay or a proton capture is a Transmutation. A row of a free particle (id −1) is skipped.
  - `reconcile(ledger, obs)` runs only for an observation whose frame is at most `through`, so the delivery that follows a Snapshot is always folded first. For each atom present both now and at the previous reconciled observation whose Z differs, with no Transmutation of that atom in the ledger since then, it appends one `composition` Transmutation from the earlier Z to the later Z. This covers rows a delivery dropped over `MAX_SNAP_EVENT_ROWS`.
  - A delivery or Snapshot of another epoch starts a new ledger. The ledger keeps at most 10,000 Transmutations and counts the rest in `overflow`; the counts it feeds never exceed the vocabulary's 10,000 limit.
  - The Snapshot composition block also gives `atoms` and `selected` their nuclides, as before, so `{ "kind": "atoms", "nuclide": "Xe-128", "measure": "total" }` and the Nucleus_View read the same Z and N.
- **Sharing**: the page adapter computes one observation per poll and hands its molecule map to `reactionRules.js` through an optional argument of `countFormulas`, so the molecules are found once per poll (Requirement 14.10).
- **Cost**: for 512 atoms the observation is a few linear passes and one union-find; `near` uses the candidate atoms of the two selectors only; the ledger fold is linear in a delivery's rows (at most 1,024 per log) and the reconcile linear in the atoms. The target is ≤ 2 ms per evaluation on the Reference_Device (Requirement 14.9), checked by a node micro-benchmark at the checkpoint.

### Component 12: Lab_Engine

`src/sim/labEngine.js` is a pure reducer; the page adapter carries out the effects it returns.

```js
/** @typedef {{ lab: object, status: 'idle' | 'loading' | 'running' | 'completing' | 'summary',
 *   step: number, baseline: LabObservation | null, epoch: number, done: string[],
 *   doneBefore: string[], startedAt: number }} EngineState */
export function start(lab, { doneBefore = [] } = {}) {}  // → { state, effects: [load, layers, gate, coach] }
export function onObservation(state, obs) {}           // → { state, effects }
export function onEpoch(state, epoch) {}               // new load/reset/clear → restart at step 1
export function stop(state, reason) {}                 // skip, exit, other entry → lift gate, save
```

- **Start**: status `loading`, effects: the Scene_Ref and Layer_Settings Commands (Component 9), the Tool_Gate for step 1, the Lab_Coach.
- **First observation of the new epoch**: status `running`, step 1 current, baseline = that observation.
- **Each poll** (≤ every 150 ms, newest Snapshot): an observation with another epoch is dropped (Requirement 14.7). Otherwise the current step's condition is evaluated against the baseline; when true, the step id is appended to `done`, the next step becomes current with the same observation as its baseline, and the effects are the coach update, the Tool_Gate for the next step and a progress write.
- **Last step done**: status `completing`, effects: the Completion_Moment, the progress write with `done` and the time.
- **New epoch while running** (a Reset, Restart lab, or a reload): restart at step 1 (OD17).
- **Stop**: lift the Tool_Gate, close the coach, write progress, status `idle`.
- **Bonus_Goal** (`labEngineBonus.js`, pure; Requirement 36, Property 25, OD28). `EngineState` gains `bonus: { done: boolean } | null` and the status `bonus`. On every observation in `running`, `completing`, `summary` and `bonus`, the reducer evaluates the Bonus_Goal's condition against the Lab_Start_Baseline (step 1's baseline in this epoch) and latches `done` the first time it is true, with the effects "Bonus done" on the live region and a progress write. The step logic never reads `bonus`, so the steps complete as they would without it. `tryBonus(state)` from `summary` sets status `bonus`, the coach shows the Bonus_Goal as a step (its Hints, Show_Me and Tool_Restriction apply), and the latch returns the engine to `summary`. A new epoch restarts the lab and clears the latch; the stored progress keeps `bonus: true` once earned.

The adapter (`sandboxLab.js`) subscribes to the snapshot tick that `stepPhysics` already runs, to `experiment-change`, and to `toolbar-action`; it holds no timer of its own except the Nudge_Delay clock, which counts unpaused frames from the Snapshots.

### Component 13: Lab_Coach and Hint_Ladder

**Lab_Coach** (`<lab-coach>`, light DOM): a card at the bottom centre, above the safe-area inset, max 520 px wide (90 vw on a phone):

```
[ ● ● ○ ]  Step 2 of 3 · Add a spark                       [ – ]
Now press Spark to give the mixture a kick.
[ Hint ]  [ Show me ]                                    [ Skip ]
```

- The dots are buttons only in the sense of an accessible list of step states; they are not navigation.
- Collapse shows `Step 2 of 3 · Add a spark` on one line (Requirement 15.3).
- On completion of a step: the dot fills, a polite live region says "Step 2 done", and the next instruction shows within 300 ms (Requirement 15.7).
- The card takes pointer events only inside itself (Requirement 31.6).
- Skip calls `stop('skip')`; on a First_Visit it also sets the first-visit flag done.
- A lab with a Bonus_Goal shows one more line under the dots, "☆ Bonus: Make mercury-198", which turns to "★ Bonus done" when it latches; the line is not a dot and not counted in "Step k of n" (Requirement 36.5). In the `bonus` status the card reads "Bonus · Make mercury-198" with the Bonus_Goal's instruction and the usual Hint, Show me and Skip.

**Hint_Ladder** (`labHints.js`, pure): state `{ revealed: number, nudged: boolean }` per step. `hint()` reveals hint `revealed + 1` while one is left. `tick(frames)` sets `nudged` once after the Nudge_Delay of 25 s of unpaused time (1,500 frames at 1×) and the coach pulses the Hint button once and labels it "Need a hint?" (Reduced_Motion: no pulse). Once no hint is left (or the step has none), Show me becomes the primary button. Hints and Show_Me runs are counted in the Lab_Progress; there is no score (OD16).

### Component 14: Show_Me and the Demo_Runner

| Demo_Action | Parameters | Performed through |
| --- | --- | --- |
| `tool` | `tool` | the Toolbar's `selectTool` path (opens the Element_Palette for Place, as a tap does) |
| `arm` | `element`, `charge`? | the Element_Palette's armed element and charge |
| `place` | `at`: [fx, fy] | the Place_Tool's placement at that box point (an `addAtom` Command) |
| `drag` | `target`: Atom_Selector, `to`: [fx, fy] or Atom_Selector, `ms`: 200–5,000, `with`: `tweezer` or `hand` | `trap` Commands with the chosen Tool's parameters: a group trap on the target's molecule, its target moved along a straight path each frame, cleared at the end |
| `action` | `action` | a `toolbar-action` event with that key on the Toolbar host, so the page's own handler runs (Spark sends `fireIgnition` or `spark` as it does for a tap) |
| `geiger` | `at` | `placeGeiger` |
| `source` | `kind`, `at`, `aim`? | the Radioactive_Source placement, a beam when `aim` is given; its emissions are the existing `particle` Commands |
| `select` | `target`: Atom_Selector | the Selection setter (opens the Inspector) |
| `wait` | `frames` (1–1,800) or `until: "success"` with `max` frames | waits on simulated frames |
| `beam` | `on`, `particle`?, `energy`? | the Beam_Control's setter, the path a tap on the control takes; the control sends the Beam_Command (Requirement 35.4) |
| `analysis` | `mode` | the Radiation_Analysis opener of the `analysis` Toolbar_Item, then its mode switch (Requirement 35.5) |

For an element outside the Page_Elements, `arm` and `place` go through the 118-element Element_Palette and `atomPlacer.js::placement`, so a demonstrated gold atom is the same `addAtomZ` a tap sends. A `beam` action on a page without the Beam_Control (a scene without a scene beam, or a build before group 15) stops the Show_Me with the unmatched-selector message (Requirement 35.8).

`labDemo.js` translates one action and the newest Snapshot into effects: `{ ghost: [x, y] }` for the pointer, `{ page: op, args }` for page paths, `{ commands: [...] }` for direct Commands, `{ wait }`. Every Command builder it uses is the one the Tool uses, so the Commands are the same (Property 16). `labDemoSelect.js` resolves an Atom_Selector: the matching molecules or atoms, then the one nearest `nearest` (default the box centre), by minimum image.

**Demo_Runner** (`sandboxLabDemo.js`): runs the actions in order, one per frame or wait. It stops within one animation frame on a `pointerdown` on the canvas, a `keydown`, or Stop, clears every trap it set, and restores the Tool that was active before the demo when the demo selected another one. If a selector matches nothing, it stops and the coach says "Couldn't show this step here. Try Reset." (Requirement 16.6). A Show_Me is capped at 30 s at 1×.

**Ghost pointer** (`sandboxLabGhost.js`): a 40 px translucent fingertip element in the canvas container, moved with a CSS transform to each action's target in screen space (from the Camera transform), and along a drag path; under Reduced_Motion it jumps to each target.

### Component 15: Tool_Gate

`src/utils/toolbarLab.js` adds one more face layer, after `radiationFace` in `toolbarFace`'s default branch:

```js
export const RESTRICTABLE = Object.freeze(['tweezer', 'afm', 'hand', 'slingshot', 'place', 'erase', 'undo',
  'source', 'geiger', 'hot', 'cold', 'spark', 'clear']);
/** @param {ItemFace} f @param {string} key @param {ToolbarView} v — v.labAllow: string[] | null, v.labWhy */
export function labFace(f, key, v) {}
```

- While `v.labAllow` is a list, a Restrictable_Item outside it gets `disabled: false, ariaDisabled: true` and the name "<label> (not needed for this step)" or the step's `why`; a tap shows that name as a tip (the `appToolbarTip.js` path) and runs nothing.
- Every other item is untouched, so the Always_Available_Items (brand, explore, fit, lab, reset, pause, step, audio, developer, clouds, panels, panes, fullscreen, labels, autohide, chamber) stay enabled (Requirement 17.2).
- Clear is in the restricted set while a Guided_Lab runs unless the step lists it (Requirement 17.3).
- `v.labAllow = null` (no lab) returns `f` unchanged (Property 17).
- When a step starts with a restricted Tool active, the gate selects the Explore_Tool (Requirement 17.4).

**Highlights** (`labHighlight.js`, pure; `sandboxLabHighlight.js`, DOM): `revealTarget(key, layout)` returns the item when visible; otherwise its collapsed Accordion_Group header (from the canvas-first-ui accordion revision, identified by its context key), the More button of the Toolbar_Overflow, or the Toolbar_Handle, the first visible. The DOM side draws a 3 px ring with a 2 px dark halo (at least 3:1 against both the bar and the canvas) around the target's bounding box and pulses it at 1 Hz (Reduced_Motion: steady). A `MutationObserver` on the Toolbar and the `toolbar-action`/popover events move the ring within one animation frame when the target becomes visible (Requirement 17.7). Until the accordion revision lands, the header step is skipped; the function takes the layout as data, so it is tested with both layouts.

**Beam_Control highlight** (Requirement 35.6). The highlight key `beam` names the Beam_Control. `revealTarget('beam', layout)` returns the Beam_Control's on/off control while it is visible; otherwise it takes the Toolbar_Item that opens the Beam_Control (from group 15's layout) through the same chain: the item, its collapsed Accordion_Group header, More, the Toolbar_Handle. The Beam_Control is not a Restrictable_Item, so `labFace` never disables it (Requirement 35.7).

### Component 16: Completion_Moment

- **Visual** (`sandboxLabCelebrate.js`): three ring waves through the existing `SimState.waves` at the centroid of the molecules the last step counted (or the canvas centre), and the Lab_Coach's check badge scaling in, all within 1.2 s. Reduced_Motion: no waves, a static badge (Requirement 18.4).
- **Celebration_Cue** (`audioLabCue.js`): a rising major triad (root, third, fifth) of the lab's first product element's Element_Note, quantised to the Consonance_Scale, about 600 ms, through `startTone` into the `cue` Mixer_Channel's gain, so the master fader, the Calm_Preset and the mute apply and the Voice_Budget counts its three voices. It plays only while the Audio_Engine is on; the visual and the summary are the same without it (OD15).
- **Lab_Summary card** (`<lab-summary>`): "What happened" and "Why", the equation and ΔH, the Illustrative_Markers (the scene's `marker` and the Layer_Settings factors), the time taken, and Next lab (the next Launch_Lab in `labList.js`), Replay, Keep playing, Pick another. A polite live region says "Lab complete: Make water".
- **Bonus row** (Requirement 36.6): for a lab with a Bonus_Goal, a row under the summary: "★ Bonus done: Make mercury-198", or "☆ Bonus: Make mercury-198" with Try the bonus. Try the bonus closes the card and starts the `bonus` status; when the Bonus_Goal latches the card shows again with the row done.

### Component 17: Lab_Progress_Store

`src/sim/labProgress.js` keeps `ui.labs`:

```json
{
  "v": 1,
  "firstVisitDone": true,
  "last": "make-water",
  "labs": {
    "make-water": { "step": 3, "doneSteps": ["push", "spark", "water"], "done": true,
                    "doneAt": "2026-12-20T10:03:12Z", "hints": 1, "demos": 0, "played": "2026-12-20T10:03:12Z" },
    "into-the-beam": { "step": 4, "doneSteps": ["place", "beam-on", "change", "population"], "done": true,
                       "doneAt": "2026-12-21T09:40:02Z", "bonus": true, "hints": 0, "demos": 2, "played": "2026-12-21T09:40:02Z" }
  }
}
```

- Read with `uiGet('labs', DEFAULTS)`; the nested `labs` object is taken whole by `uiGet` and each entry is then checked by hand: a malformed entry is dropped, the others kept (Requirement 19.4).
- An unknown `v` falls back to the defaults with one warning.
- Writes are coalesced to at most one per second (Requirement 19.2) and also flushed on `pagehide`.
- At most 64 lab entries are kept; the least recently played are dropped first.
- Imported packages are session-only in Phase C, so their progress entries are written but they do not appear in the Continue_Section after a reload unless the package is opened again (OD22).

### Component 18: Lab_Boot

`labBootChoice.js` is pure:

```js
/** @returns {{ kind: 'share', value: string } | { kind: 'starter' } | { kind: 'welcome', id: string } | { kind: 'plain' }} */
export function bootChoice({ hash, progress, starterOk }) {}
```

1. A `#lab=` or `#pkg=` fragment → `share` (Phase C; before Phase C a fragment is ignored).
2. No record, or `firstVisitDone` false → `starter` (when `starterOk`), else `plain`.
3. `last` names an unfinished lab → `welcome`.
4. Otherwise → `plain`, which loads `hf_water` as a plain preset as today (OD14).

`sandboxLabBoot.js` replaces both `loadPreset('hf_water')` calls in `sandbox-view.js` with `labBoot()`, which returns the load promise that `boot.reportScene` waits on, so the Startup_Loader's `scene` Boot_Stage covers the Starter_Lab's load and Page_Ready follows it (Requirement 20.2). The starter's package (about 4 KB) is fetched during the `app` stage; a fetch or validation failure logs one warning and falls back to `plain` (Requirement 20.8).

**Welcome_Back_Card**: a small card at the Lab_Coach's place: "Welcome back. Continue Make water?" with Continue, Pick a lab and Free play. Continue starts the lab at step 1 with the earlier `doneSteps` shown as "done before" in the coach's dots and in the Experiment_Details (OD13).

### Component 19: Launch_Labs

All six are Built_in_Packages in `src/data/labs/`, listed in this order in `labList.js`. Values marked "to confirm" are set by the Lab_Walkthrough_Test before the package is committed. Labs 1–4 need nothing new; labs 5 and 6 are the Beam_Labs and wait for subatomic-expansion group 15, and lab 6 also for canvas-first-ui task 41.

**1. Make water** (`make-water`, the Starter_Lab). Scene `lab_water` (Component 20; fallback `knallgas`). Beginner, about 3 min. Goal: "Make water from hydrogen and oxygen."

| Step | Instruction (shortened) | Success_Condition | Tools | Show_Me |
| --- | --- | --- | --- | --- |
| `push` "Push them together" | White pairs are hydrogen (H₂), red pairs are oxygen (O₂). Grab an oxygen pair with the Force hand and push it into the hydrogen. | `near` {formula O2} {formula H2} within 250 pm | only tweezer, hand; highlight hand; Spark restricted with "Mix the gases first" | `tool` hand; `drag` {formula O2, nearest [0.75, 0.5]} to {formula H2} 1,500 ms with hand |
| `spark` "Add a spark" | Press Spark to give the mixture a kick. | `action` spark ≥ 1 | only tweezer, hand, spark; highlight spark | `action` spark |
| `water` "Water!" | The spark splits O₂ and the oxygen atoms tear into the hydrogen. Watch for a water molecule. | `molecules` H2O ≥ 1 | only tweezer, hand, spark | `wait` until success, max 600 |

Hints for `water`: "No water yet? Push more oxygen into the hydrogen and press Spark again." Summary: what happened, "You pushed oxygen into hydrogen and sparked it. Water formed, and the heat it released is the bang."; why, "The spark breaks the O=O bond. Each free oxygen atom pulls a hydrogen off an H₂ and frees another atom to attack, a chain reaction. Making 2 mol of water releases 484 kJ. The bond energies are measured values; the tiny box and dense gas are illustrative, so the reaction runs within seconds." Equation 2H₂ + O₂ → 2H₂O, ΔH −484.

**2. Build a water molecule** (`build-water`). Scene: empty box 1600 × 1000 × 400 pm, 298 K, γ 0.05 (OD11). Beginner, about 3 min.

| Step | Success_Condition | Tools | Show_Me |
| --- | --- | --- | --- |
| `place-tool` "Pick Place" | `tool` place | only place; highlight place | `tool` place |
| `oxygen` "Place an oxygen" | `atoms` element O ≥ 1 | only place, tweezer | `arm` O; `place` [0.5, 0.5] |
| `hydrogen` "Add two hydrogens" | `atoms` element H ≥ 2 | only place, tweezer | `arm` H; `place` [0.47, 0.5]; `place` [0.53, 0.5] |
| `bond` "They bond" | `molecules` H2O ≥ 1 | only place, tweezer, erase, undo; highlight tweezer | `drag` {element H, nearest [0.47, 0.5]} to {element O} 800 ms with tweezer; `wait` until success, max 600 |

Summary: oxygen has room for two bonds and hydrogen for one; the bonds settle near 96 pm at about 104.5°. Risk: two hydrogens may pair into H₂ first; the Show_Me places them on opposite sides of the oxygen to avoid it, and the walkthrough confirms it on 4 seeds. If it fails, the fallback lab starts on `mol_h2o`, asks the user to pull one hydrogen off with the Force_Hand and let it rebond, and keeps the title "Build a water molecule" (OD11).

**3. Snap a bond** (`snap-a-bond`). Scene `mol_hcl` (2 atoms). Beginner, about 2 min.

| Step | Success_Condition | Tools | Show_Me |
| --- | --- | --- | --- |
| `hand` "Pick the Force hand" | `tool` hand | only hand, tweezer; highlight hand | `tool` hand |
| `pull` "Pull until it snaps" | `bonds` broken pair [H, Cl] ≥ 1 | only hand, tweezer | `drag` {element H} to [0.9, 0.5] 2,000 ms with hand |
| `watch` "Let go" | `elapsed` 120 frames | only hand, tweezer | `wait` 120 |

Summary: the H–Cl bond holds with about 431 kJ/mol; the Force hand is a sandbox force, not a real instrument, and the Energy readout shows the work it did as external work.

**4. Watch tritium decay** (`tritium-decay`). Scene `tritium_decay` (48 atoms, Decay_Clock ×4.3×10²⁰). Intermediate, about 4 min.

| Step | Success_Condition | Tools | Show_Me |
| --- | --- | --- | --- |
| `decay` "Watch atoms change" | `changed` from H to He ≥ 3 | only geiger, source | `wait` until success, max 1,800 |
| `geiger-tool` "Pick the Geiger counter" | `tool` geiger | only geiger, source; highlight geiger | `tool` geiger |
| `detector` "Place the detector" | `geiger` placed | only geiger, source | `geiger` [0.5, 0.5] |
| `count` "Count 10 clicks" | `geiger` ≥ 10 (to confirm) | only geiger, source; highlight source | `source` beta- at [0.3, 0.5] aim [0.5, 0.5]; `wait` until success, max 1,200 |
| `helium` "Find a helium-3" | `selected` nuclide He-3 | only geiger, source | `select` {nuclide He-3} |

Feasibility (OD12): with the default Range_Scale a tritium β⁻ stops within about 100 pm, so only decays within about 200 pm of the 100 pm detector's axis are counted: roughly 5 % of the 1,600 × 1,600 pm cross-section, about 2–3 counts from all 48 decays. Ten counts from tritium alone are out of reach, so step `count` teaches range: "Tritium's electrons are slow and stop within a few atoms, so few reach the detector. Aim a stronger β⁻ source at it." A ⁹⁰Sr-like β⁻ source emits 4 per second at 1×, and its 546 keV electrons cross the box, so an aimed beam reaches 10 counts in a few seconds. The summary states the ideal-counter marker and the decay clock.

**5. Turn iodine into xenon** (`iodine-xenon`, a Beam_Lab; Requirement 34, OD27). Scene: the Beam_Target_Scene (id from group 15). Layer_Settings: `subatomic: true`, `crossSection: 1e8` (the `neutron_activation` value, to confirm), a fixed `decayClock` at which ¹²⁸I's 24.99 min shows as about 10 s at 1× (about 1.7×10¹⁵, to confirm), and `beam: { on: false, particle: "neutron" }`. Advanced, about 5 min. Iodine is a Page_Element, so this lab needs group 15 but not canvas-first-ui task 41.

| Step | Success_Condition | Tools | Show_Me |
| --- | --- | --- | --- |
| `iodine` "Put iodine in the beam" | `placed` element I, `inBeam`, ≥ 3 | only place, tweezer, erase, undo; highlight place | `tool` place; `arm` I; `place` three points on the beam line (to confirm) |
| `beam-on` "Turn on the neutrons" | `beam` on, particle neutron | same; highlight beam | `beam` on, neutron |
| `capture` "Catch a neutron" | `atoms` nuclide I-128 ≥ 1 | same | `wait` until success, max 1,800 |
| `inspect` "Read its half-life" | `selected` nuclide I-128 | same | `select` {nuclide I-128} |
| `beam-off` "Stop the beam" | `beam` off | same; highlight beam | `beam` off |
| `xenon` "Watch it become xenon" | `atoms` element Xe ≥ 1, `measure: total` | same | `wait` until success, max 1,800 |

Instructions (shortened): `inspect` says "Tap the iodine-128. The Nucleus_View shows 53 protons and 75 neutrons, and its half-life is 25 minutes, shown here in about 10 s. Press Pause first if it moves too fast." `beam-off` says "No beam, no new iodine-128: from now on the count only falls." The xenon test counts the total, so a ¹²⁸I that decayed during the earlier steps still completes it. Inspecting comes before the beam stops, so a fresh ¹²⁸I can still form if the first one decays before the tap. Hint for `capture`: "Turn on the cloud chamber to see the γ flash when a nucleus catches a neutron."

Summary: ¹²⁷I + n → ¹²⁸I + γ, then ¹²⁸I → ¹²⁸Xe⁺ + e⁻ + ν̄ (93.1 %; 6.9 % become tellurium by β⁺ or electron capture). With the beam off, no new ¹²⁸I forms, so its count only falls, halving every 25 minutes of real time. The masses, half-lives and branchings are NUBASE2020's; the Cross_Section_Scale and the decay clock are illustrative. Equation ¹²⁷I + n → ¹²⁸I → ¹²⁸Xe + e⁻ + ν̄.

**Alternative (OD27).** On `neutron_activation` with group 15's Emitter_Marker, the lab keeps its four steps (`chamber` → `capture` → `inspect` → `xenon` with `changed` from I to Xe), its scene and its factors, and loses the beam-off step.

**6. Into the beam** (`into-the-beam`, a Beam_Lab; Requirement 33, OD26). Scene: the Beam_Target_Scene. Layer_Settings: `subatomic: true`, `decayClock: "auto"` (OD29), `crossSection` only if the walkthrough needs one (to confirm), and `beam: { on: false, particle: "neutron" }`. Advanced, about 5 min. Goal: "Put an element in a particle beam and see what it turns into."

| Step | Success_Condition | Tools | Show_Me |
| --- | --- | --- | --- |
| `place` "Into the beam" | `placed` `inBeam` ≥ 1 | only place, tweezer, erase, undo; highlight place | `tool` place; `arm` Au; `place` a point on the beam line (to confirm) |
| `beam-on` "Turn the beam on" | `beam` on | same; highlight beam | `beam` on, neutron |
| `change` "Watch it change" | `transmuted` `placed` ≥ 1 | same | `wait` until success, max 1,800 |
| `population` "Count the nuclides" | `analysis` mode = the Nuclide_Population key | same; highlight analysis | `analysis` the Nuclide_Population key |

Bonus_Goal `mercury` "Make mercury-198": `atoms` nuclide Hg-198 ≥ 1, `measure: total`, measured from the Lab_Start_Baseline. Instruction: "Gold-197 is the only stable gold. Put gold in a neutron beam and make mercury-198." Show_Me: `tool` place; `arm` Au; `place` on the beam line; `beam` on, neutron; `wait` until success, max 1,800.

Instructions and hints (shortened): `place` says "Pick Place, choose any element from the periodic table, and drop one atom on the beam line." Its hints are "Every element is in the Place palette.", then "Drop it on the dashed beam line, or drag it in with the tweezer." `change` says "Most neutrons fly straight through. Now and then a nucleus catches one, flashes a γ ray, and later β-decays into the next element." Its hints are "More atoms in the beam means more catches.", then "Gold catches neutrons far more readily than most elements." `population` says "Open the analysis panel's nuclide view: each line is one nuclide's count over time."

**Why gold for the Show_Me.** ¹⁹⁷Au is the only stable gold isotope, so the Natural_Mode gives one nuclide. Its thermal cross section, 98.65 b, is 16 times iodine's, so captures come quickly at a modest Cross_Section_Scale. ¹⁹⁸Au β⁻ decays to ¹⁹⁸Hg in 100 % of cases (2.695 d), so one path gives one answer, and turning gold into mercury is a memorable hook. Gold is not a Page_Element, so this lab needs canvas-first-ui task 41. Because the Show_Me places gold, a user who follows it finishes the Bonus_Goal on the way. A user who places another element sees "Try the bonus" on the summary card.

**Why Auto for the decay clock (OD29).** The user may place any element. The Auto_Clock shows the shortest half-life present as about 1 s at 1×, so ²⁸Al (2.2 min), ¹²⁸I (25 min), ¹⁹⁸Au (2.7 d) and ⁶⁰Co (5.3 y) each change in view. Any fixed factor that suits gold would run aluminium in a blink and leave cobalt frozen. The Auto_Clock is the Decay_Speed_Control's, so the lab sends no `decayScale` of its own.

Summary (each text within 600 characters):

- **What happened**: "You put atoms in a neutron beam. A nucleus caught a neutron and became a heavier isotope of the same element, flashing a γ ray as it settled. That isotope was unstable: β⁻ decay turned one of its neutrons into a proton, so the atom became the next element up. With gold: gold-197 became gold-198, then mercury-198. The Nuclide population view shows each nuclide's count over time."
- **Why**: "A neutron has no charge, so nothing pushes it away and a nucleus can catch it at any energy. The new nucleus is excited and sheds the extra energy as γ rays; β⁻ decay then changes the element. A proton must first beat the Coulomb barrier, about 13.9 MeV for gold-197 here, so only a fast proton beam is caught. Exact: the Q-values and the half-lives from the nuclide tables. Illustrative: the decay clock, the cross-section scale and the Range_Scale."
- **Equation**: ¹⁹⁷Au + n → ¹⁹⁸Au + γ; ¹⁹⁸Au → ¹⁹⁸Hg + e⁻ + ν̄.

The Coulomb_Barrier of the summary is the kernel's own V_C for ¹⁹⁷Au (Research Findings); if a proton energy preset of the Beam_Control lies above it, the "Why" text names that preset, and otherwise it says that the page's presets stay below it.

**Media and rating.** The Thumbnail is captured after the `beam-on` Show_Me, with the gold atom in the beam and the Emitter_Marker in view (Requirement 35.9). The Screenshots are taken after `beam-on`, at the first capture (the γ flash), and after `change` (the mercury atom). The Complexity_Script measures it while its Show_Me runs (Requirement 8.5); a few atoms and one beam are expected to rate Very light or Light.

### Component 20: Lab_Scene `lab_water`

A `SceneDef` in `wasm-kernel/src/scenes.rs` with `Geometry::Explicit` atom and bond arrays generated once by `scripts/labs/genLabWater.js` (the pattern of `scripts/gen_scene_knallgas.js`) and committed:

- box 2000 × 1200 × 400 pm (the 2D slab of `hf_water`), pad 75;
- 8 H₂ on a jittered grid centred at x = 500 pm and 4 O₂ centred at x = 1500 pm, so the groups start about 600 pm apart;
- the knallgas ignition `Ignition::Spark { frame: 10, mode: Photon, el_a: 3, el_b: 3, energy_kj: 600.0 }`, fired by the Spark button and never armed at load;
- `subatomic: false`; bath temperature and γ chosen by the feasibility sweep.

**Feasibility sweep** (`scripts/labs/labWater.test.js`, node, Sim_Worker core on the Wasm_Build, seeds +0..+3): over bath ∈ {150, 298} K, γ ∈ {0.005, 0.01, 0.02} fs⁻¹ and group separation ∈ {600, 800} pm, a layout passes when (a) the nearest H₂–O₂ atom distance stays above 250 pm for 1,200 frames without input and (b) after the `push` Show_Me and a Spark, H₂O ≥ 1 within 600 frames. The trade-off is the one the knallgas presets met: a low γ lets the chain run but also lets the gases drift together; a cold bath slows the drift but can starve the chain. The first passing layout (lowest γ first) is committed and the table of all results goes into the as-built notes. If none passes, the Starter_Lab uses `knallgas` and its first step is the Spark (Requirement 22.4, OD10).

The catalog entry goes in a new split `src/data/experimentCatalogLabs.js`: `layman: 'Hydrogen and oxygen, kept apart'`, category Combustion, `equation: '2H₂ + O₂ → 2H₂O'`, `dH: '−484'`, tags `combustion`, `spark`, the knallgas `expected_products`. The scene's cells enter the Start_Hash_Manifest through `capture-start.js --check --add-new` and its golden and parity coverage follows the subatomic-expansion pattern for new scenes.

### Component 21: Lab_Walkthrough_Test

`scripts/labs/walkthrough.test.js` (with `walkthroughKit.js`) runs under `node scripts/test.js node`:

1. Initialise the vendored Wasm_Build in the test thread and build a core with `createSimCore(kernel, memory)`, as `simWorker.test.js` does.
2. For each Built_in_Package and seed (catalog, +1, +2, +3): validate the package; send its Scene_Ref and Layer_Settings Commands from `labLayers.js`.
3. For each step: translate its Show_Me with `labDemo.js` against the newest decoded Snapshot; apply direct Commands with `atFrame` stamps; apply page effects to a page-state shim (Tool, armed element, Selection, Geiger detector, action counters, sources) that builds the same Commands the page builds (the Place_Tool's addAtom builder, the trap builder, the source schedule); step the core; decode a Snapshot every frame for labs with a `geiger` condition (so the counting rule sees every track) and every 10 frames otherwise; observe; evaluate.
4. A step must be true within 3,600 frames after its Show_Me starts; otherwise the test fails with "<lab> seed <s> step <id>: not done after 3600 frames" and the last observation's relevant counts.
5. Record the frames each step took; the sum is the lab's walkthrough time, which must be under 5 minutes of simulated time at 1× (18,000 frames, Requirement 21.5).
6. For a lab with a Bonus_Goal, evaluate it on every observation against the Lab_Start_Baseline. If it is not done when the last step completes, play its Show_Me and require it true within 3,600 frames; the bonus frames count toward the 18,000 (Requirements 23.6, 21.5).

The same run measures the `lab_water` feasibility (Component 20) and confirms the "to confirm" values of Component 19 before each package is committed.

**Beam_Labs** (`walkthroughBeam.js`, Requirements 23.4, 23.7, 33.11). The shim extends the page state with the Placed_Atom ids (from each `place` it applies), a Beam_Control stand-in that holds on/off, particle, energy and the Beam_Path from the scene and builds the Beam_Command with the Beam_Control's own builder, and the Radiation_Analysis mode. It folds the delivery that `core.snapshot()` returns into the Transmutation_Ledger before it observes, and while `decayClock` is `"auto"` it applies the Decay_Speed_Control's Auto_Clock rule (`decaySpeedState.js`) to the core with the same shortest-half-life read the page uses, at most once per 60 frames (one wall-clock second at 1×). The Place_Tool builder is `atomPlacer.js::placement`, so a gold atom is the same `addAtomZ` the page sends. Snapshots are decoded every 10 frames, as for the other labs; the ledger misses nothing because each delivery covers every frame since the previous Snapshot.

### Component 22: Experiment_Package and Package_Schema

**Schema outline** (version 1). Keys appear in this order in the Canonical_Form:

| Key | Type | Limits | Notes |
| --- | --- | --- | --- |
| `format` | const `"qas.experiment"` | | |
| `schemaVersion` | const `1` | | a newer version is rejected with "made by a newer QAS" |
| `id` | string | `^[a-z0-9][a-z0-9-]{2,47}$` | |
| `meta.title` | string | 1–60 | |
| `meta.hook` | string | 1–100 | the card's one line |
| `meta.description` | string | 0–600 | |
| `meta.author` | `{ name }` | name 1–60 | shown "not verified" on import |
| `meta.tags` | string[] | 0–8, each 1–24, `^[a-z0-9 &+-]+$` | |
| `meta.difficulty` | enum | `beginner`, `intermediate`, `advanced` | |
| `meta.minutes` | integer | 1–60 | |
| `meta.category` | string | 1–24 | an unknown category is listed after the known ones |
| `meta.created` | string | ISO date, optional | |
| `scene` | Scene_Ref | Component 9 | `builtin` must be an id this build's Experiment_Catalog lists |
| `layers` | Layer_Settings | Component 9 | optional; `decayClock` a number ≥ 1 or `"auto"`; `beam` only on a scene with a scene beam |
| `lab` | Guided_Lab | Components 9, 10, 14 | optional; absent = Free_Scene; `lab.bonus` optional (Requirement 36) |
| `media.thumbnail` | Image_Ref | | required |
| `media.screenshots` | Image_Ref[] | 0–3 | |
| `complexity` | `{ rating 1–5, source: measured or estimated, atoms }` | | informational; the page recomputes it (Requirement 9.5) |

An Image_Ref is `{ "file": "make-water.webp" }` (Built_in_Packages only, a file name inside `src/data/thumbs/`) or `{ "data": "data:image/webp;base64,…" }`. Every object has `additionalProperties: false` (OD20).

The schema is committed as `src/data/labs/experiment-package.v1.schema.json` (draft 2020-12, `$id` `https://qas.local/schemas/experiment-package.v1.json`). Phase B commits the parts the Launch_Labs use (everything except data-URL media); Phase C completes media and adds the agreement test.

**Example** (shortened):

```json
{
  "format": "qas.experiment",
  "schemaVersion": 1,
  "id": "make-water",
  "meta": {
    "title": "Make water",
    "hook": "Push hydrogen and oxygen together and add a spark",
    "description": "Hydrogen and oxygen sit apart. Push them together, light a spark, and watch water form with a bang.",
    "author": { "name": "QAS" },
    "tags": ["combustion", "spark"],
    "difficulty": "beginner",
    "minutes": 3,
    "category": "Combustion"
  },
  "scene": { "builtin": "lab_water" },
  "lab": {
    "goal": "Make water from hydrogen and oxygen.",
    "steps": [
      {
        "id": "push",
        "title": "Push them together",
        "instruction": "White pairs are hydrogen (H₂), red pairs are oxygen (O₂). Grab an oxygen pair with the Force hand and push it into the hydrogen.",
        "hints": ["The Force hand is in the Push/pull tools.", "Drag a red pair right into the white ones."],
        "success": { "kind": "near", "a": { "formula": "O2" }, "b": { "formula": "H2" }, "within_pm": 250 },
        "tools": { "only": ["tweezer", "hand"], "highlight": ["hand"], "why": "Mix the gases first" },
        "showMe": [
          { "do": "tool", "tool": "hand" },
          { "do": "drag", "target": { "formula": "O2", "nearest": [0.75, 0.5] }, "to": { "formula": "H2" }, "ms": 1500, "with": "hand" }
        ]
      }
    ],
    "summary": { "what": "…", "why": "…", "equation": "2H₂ + O₂ → 2H₂O", "dH": "−484" }
  },
  "media": { "thumbnail": { "file": "make-water.webp" }, "screenshots": [{ "file": "make-water-1.webp" }] }
}
```

Demo_Actions use `do` for their kind so that a Success_Condition's `kind` and an action's kind can never be confused by a reader or the validator.

### Component 23: Package_Validator

**Core: a schema subset interpreter (OD18).** `labSchemaCheck.js` walks a value against the committed schema using only the keywords the schema uses: `type`, `const`, `enum`, `minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `multipleOf: 1` for integers, `items`, `minItems`, `maxItems`, `uniqueItems`, `properties`, `required`, `additionalProperties: false`, `$ref` to `$defs`, and `oneOf` keyed by a discriminator (`kind` for conditions, `do` for Demo_Actions, `builtin`/`empty` for Scene_Refs). It reports JSON Pointer paths and stops after 5 errors. A keyword it does not know fails a node test, so the schema cannot drift into keywords the page ignores.

**Semantic checks** (`labPackageCheck.js`, `labCondition.js`, `labPackageMedia.js`): the Scene_Catalog id exists in this build (from the Experiment_Catalog ids); a `beam` Layer_Setting, `beam` leaf, `beam` Demo_Action or `beam` highlight appears only on a scene with a scene beam, from the scene-beam flag that group 15 publishes for its catalog entries (Requirement 25.9); the `beam` energy preset and the `analysis` mode are keys the Beam_Control and the Radiation_Analysis define; element symbols and nuclides exist; `fromZ` and `toZ` lie in 1–118; condition depth ≤ 3 and leaves ≤ 8; step ids, with the Bonus_Goal's id, unique; Tool and action keys known; the media `data:` URL's MIME is WebP, PNG or JPEG and its decoded leading bytes match (`RIFF....WEBP`, `\x89PNG\r\n\x1a\n`, `\xFF\xD8\xFF`); decoded sizes ≤ 60 KB (Thumbnail) and ≤ 200 KB (Screenshot); image dimensions from the header ≤ 1280 × 800; the JSON without media ≤ 64 KiB; nesting ≤ 12 levels.

**Totality.** `checkPackage(text | value)` parses inside a `try`, measures depth with an explicit stack before walking (so a deeply nested input cannot overflow the call stack), and returns `{ ok: true, pkg } | { ok: false, errors }` for every input (Requirement 25.3).

**No code paths.** The validated package is plain data. Nothing in it is evaluated, used as a selector string, a URL, an event name or an HTML string. Text goes through `textContent`; images through `img.src` with a `data:` URL or a same-origin `src/data/thumbs/` path (Requirement 25.6).

### Component 24: Package_Codec, Package_File and Share_Link

- **Canonical_Form** (`labPackageCodec.js`): `serialize(pkg)` writes the keys in schema order (object members in the order the schema's `properties` list them), `JSON.stringify` with two-space indentation, and a final newline. `parse(text)` is `checkPackage` then a deep freeze. Property 21: `parse(serialize(p))` equals p and `serialize(parse(serialize(p)))` equals `serialize(p)`.
- **Export** (`sandboxLabShare.js`): a Blob of the Canonical_Form with media inlined (built-in files fetched and base64-encoded), downloaded through a temporary `<a download="<id>.qaslab.json">`. A Free_Scene export builds the package from its catalog entry: Scene_Ref `builtin`, Package_Meta from the Layman_Title, hook, description and tags, Difficulty `beginner`, minutes 5, its Thumbnail, no `lab`.
- **Import**: an `<input type="file" accept=".json,application/json">` and a drop zone on the sheet; `file.size` ≤ 1 MiB is checked before `file.text()`.
- **Share_Link** (`labLink.js`): a Built_in_Package's link is `<origin>/sandbox#lab=<id>`. Any other package's link is `#pkg=` + base64url(deflate-raw(UTF-8(Canonical_Form without `media`))), through `CompressionStream('deflate-raw')`. The Link_Limit is 4,000 characters for the fragment (OD21); a longer package offers Export instead. Decoding reverses it with `DecompressionStream`, a 256 KiB cap on the inflated bytes, and `checkPackage`; every failure is a result, not an exception (Property 23). After a fragment is read, `history.replaceState` removes it so a reload does not import again. A linked package has no media, so its card shows the category tile, or its scene's Thumbnail when its Scene_Ref is built-in.

The fragment never reaches the server: the `#` part of a URL is not sent in HTTP requests, so a shared lab is not logged by the static server.

### Component 25: Import_Review

A modal dialog (`<import-review>`) shown before anything loads: Thumbnail, title, hook, description, "by <author> (not verified)", Difficulty, minutes, steps count, the Scene_Ref's scene title, the Layer_Settings with Illustrative_Markers, and the Complexity_Rating computed on the device with "estimated" when it is. Buttons: Start (primary), Free play, Cancel. It sends no Command before Start or Free play (Requirement 29.2). Escape is Cancel. Focus returns to the opener, or to the Current_Experiment_Chip when the review opened at load. An accepted package is added to the Lab_Picker's Imported section for the page's life.

### Component 26: Authoring_Flow and Inline_Scenes (deferred, Phase D)

**Authoring_Flow** ("save this as an experiment"), recorded only:

1. From the Experiment_Details: "Save as experiment".
2. A form for the Package_Meta (title, hook, description, tags, Difficulty, minutes) with live limits.
3. A Thumbnail from the canvas layers (the Thumbnail_Script's composite in the page; a browser that cannot encode WebP gives PNG).
4. A goal and steps built from templates of the Condition_Vocabulary ("when N molecules of … form", "when a bond between … breaks", "when the Geiger counts N") with pickers fed by the current Lab_Observation, so an author never types JSON. Show_Me steps recorded from the author's own Tool gestures as Demo_Actions.
5. Export through Component 24.

**The scene problem.** A lab built on a built-in scene needs nothing new. A lab that starts from the author's edited state needs an Inline_Scene:

| Option | How | For | Against |
| --- | --- | --- | --- |
| **1. Kernel state export and import (recommended when built)** | New `wasm_export_scene` / `wasm_import_scene` (and a CLI `--scene-json`) for a versioned full state: atoms with compositions, reported and seeded bonds, Morse seeds, angles, traps, thermostat and Random_Stream counters, frame | Bit-exact restore; the CLI, the Wasm_Build and the Sim_Worker can replay it, so parity and golden cells extend to shared scenes | A kernel change with its own parity legs and a format to keep stable; the import must validate force-field values to keep the state finite |
| 2. Page-side export replayed with Commands | Write positions, velocities, elements, charges and bonds from the Snapshot; load with `clear`, `setBounds`, `addAtom`, `seedBond` | No kernel change | Approximate: loses thermostat state, Morse seeds, angle terms, Formal_Charge and explicit neutron counts; the Commands_File has no addAtom, so the CLI cannot reproduce it |
| 3. The legacy JSON scene loader in the Wasm_Build | Expose `load_legacy_scene` | Reuses existing code | It takes element and pair tables from the file (arbitrary force-field values), predates the Subatomic_Layer, and is not a full state |

Recommendation: defer; when authoring is built, use option 1 with a new `scene.inline` Scene_Ref kind in `schemaVersion` 2. Version 1 readers reject version 2 packages with "made by a newer QAS", which is the intended upgrade path.

### Component 27: Checkpoints, File_Size_Gate and Touch_Check

Each phase ends with a Phase_Checkpoint (tasks 2, 4 and 6):

1. `node scripts/test.js node` and `node scripts/test.js browser` pass.
2. `npm run check`: the Golden_Test, the Start_Hash_Test (pre-feature cells unchanged; `lab_water` cells new; the Beam_Target_Scene's cells are subatomic-expansion's, recorded by its group 15) and the Parity_Gates pass.
3. The File_Size_Gate over the files changed since the previous checkpoint (`git diff --name-only` against its commit plus uncommitted changes): `node scripts/spec.js code lines`, `node scripts/spec.js tests`, `node scripts/spec.js imports`, and the docs line check through `check(process.cwd(), 'docs')`. Each changed file over its limit is decomposed and the tests re-run before the commit. Pre-existing violations in untouched files are listed and left.
4. The Touch_Check (`scripts/labs/touchCheck.js`, Playwright, served page on 6342): 390 × 844, 768 × 1024 and 1024 × 768 with `hasTouch` and touch taps, and 1280 × 800 with a mouse. It opens the Lab_Picker, scrolls, opens Lab_Details, starts a lab, uses Hint and Show_Me, completes the Starter_Lab through Show_Me (Phase B on), runs "Into the beam" through Show_Me with the Beam_Control ring found at each viewport (once the Beam_Labs land), and checks that every control is at least 44 × 44, that the chip, the Lab_Coach, the Toolbar and the Mode_Chip keep their 8 px gaps, and that no surface needs a horizontal scroll. Screenshots go to `.check/labs-<checkpoint>/`.
5. A Size_Record of `src/data/thumbs/`, `src/data/labs/` and the Ratings_File.
6. Logical commits staging explicit paths, push without force to the working branch, other specs' files and the maintainer's uncommitted changes left unstaged; then stop for the maintainer.

## Data Models

### Success_Condition grammar

```
Condition  := Leaf | { "kind": "all" | "any", "of": [Condition × 1..8] }        depth ≤ 3, leaves ≤ 8
Leaf       := { "kind": "molecules", "formula": F, "op"?: Op, "value": N, "measure"?: "increase" | "total" }
            | { "kind": "atoms", ("element": E | "nuclide": U), "op"?: Op, "value": N, "measure"?: … }
            | { "kind": "changed", "from"?: E, "to"?: E, "op"?: Op, "value": N }
            | { "kind": "bonds", "event": "formed" | "broken", "pair"?: [E, E], "op"?: Op, "value": N }
            | { "kind": "near", "a": Sel, "b": Sel, "within_pm": 10..5000 }
            | { "kind": "tool", "tool": ToolKey }
            | { "kind": "action", "action": ActionKey, "op"?: Op, "value": N }
            | { "kind": "geiger", "placed": true } | { "kind": "geiger", "op"?: Op, "value": N }
            | { "kind": "selected", ("element": E | "nuclide": U | "formula": F) }
            | { "kind": "elapsed", "frames": 1..36000 }
            | { "kind": "temperature", "op": Op, "kelvin": 1..20000 }
            | { "kind": "transmuted", "fromZ"?: Z, "toZ"?: Z, "placed"?: true, "op"?: Op, "value": N }
            | { "kind": "placed", "element"?: E, "inBeam"?: true, "op"?: Op, "value": N }
            | { "kind": "beam", "on": true | false, "particle"?: Particle }
            | { "kind": "analysis", "mode": ModeKey }
Op         := ">=" | "<=" | "=="            N := integer 0..10000          Z := integer 1..118
Sel        := { ("formula": F | "element": E | "nuclide": U), "nearest"?: [0..1, 0..1] }
ToolKey    := explore | tweezer | afm | hand | slingshot | place | erase | source | geiger
ActionKey  := spark | hot | cold | reset | chamber | fit | pause | clouds
Particle   := neutron | proton
ModeKey    := energy | detector | tracks | spectrum | <the Nuclide_Population key of group 15>
```

The brief's `transmuted { fromZ?, toZ?, count }` is written here in the vocabulary's comparison form: `value` is the count and `op` defaults to `>=`, as for every counting leaf.

### Demo_Action grammar

```
Action := { "do": "tool", "tool": ToolKey }
        | { "do": "arm", "element": E, "charge"?: -3..3 }
        | { "do": "place", "at": [fx, fy] }
        | { "do": "drag", "target": Sel, "to": [fx, fy] | Sel, "ms": 200..5000, "with": "tweezer" | "hand" }
        | { "do": "action", "action": spark | hot | cold | chamber | fit }
        | { "do": "geiger", "at": [fx, fy] }
        | { "do": "source", "kind": alpha | beta- | beta+ | gamma | <nucleon kind>, "at": [fx, fy], "aim"?: [fx, fy] }
        | { "do": "select", "target": Sel }
        | { "do": "wait", "frames": 1..1800 } | { "do": "wait", "until": "success", "max": 1..1800 }
        | { "do": "beam", "on": true | false, "particle"?: Particle, "energy"?: EnergyKey }
        | { "do": "analysis", "mode": ModeKey }
EnergyKey := a preset key of the Beam_Control (group 15)
```

### Layer_Settings and Bonus_Goal

```
Layers := { "config"?: Preset, "subatomic"?: boolean, "decayClock"?: number ≥ 1 | "auto",
            "crossSection"?: number ≥ 1, "rangeScale"?: number ≥ 0,
            "beam"?: { "on": boolean, "particle"?: Particle, "energy"?: EnergyKey } }
Lab    := { "goal", "steps": [Step × 1..12], "summary", "bonus"?: Step }
```

### Lab_Observation

As in Component 11. Maps are keyed by formula key, element symbol, nuclide string (`H-3`), bond key `a:b` and element-pair key `Cl-H` (sorted symbols).

### Transmutation_Ledger

`{ epoch, through: frame, list: Transmutation[] (≤ 10,000), overflow: number, lastZ: Map<id, Z> }`, one per epoch (Component 11). `list` only grows within an epoch; an observation holds its length, and a leaf reads the slice between the Step_Baseline's length and its own.

### Lab_Progress record

As in Component 17, with `bonus: boolean` per lab, false when absent. Defaults: `{ v: 1, firstVisitDone: false, last: '', labs: {} }`.

### Ratings_File

As in Component 7. Schema checked by `scripts/labs/complexity.test.js`: every Experiment_Catalog id and Built_in_Package id has an entry; `rating` is 1–5 per non-null path; `load` ≥ 0; `simFps` > 0; `model` coefficients ≥ 0.

### Picker_Entry and chip face

As in Components 5 and 3.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

This feature's pure cores suit property-based testing: the Condition_Evaluator, the Lab_Observer, the Transmutation_Ledger, the Lab_Engine reducer and its Bonus_Goal latch, the Hint_Ladder, the Tool_Gate faces, the Demo_Action translation, the Complexity_Rating and estimate, the Device_Speed rule, the picker sections and filters, the chip and card faces, the layer-to-Command mapping, the Package_Validator and the Package_Codec. These are the parts where behaviour varies with input and 100+ generated cases find edge cases a handful of examples miss. The DOM surfaces (the chip, the Experiment_Details, the Lab_Picker sheet, the Lab_Coach, the carousel, the Import_Review), the scripts (Thumbnail_Script, Complexity_Script) and the kernel-touching gates (Golden_Test, Start_Hash_Test, Parity_Gates, the live Touch_Check and the perf measurement) are covered by example-based browser tests, node fixture tests, and the existing integration gates instead, as the prework classified them.

After the prework the properties were consolidated to remove redundancy: the many per-leaf condition criteria (12.4–12.10) fold into one evaluation property driven by a reference interpreter; the model limits of Requirements 11, 12 and 24 fold into the condition and package validation properties; the "only pre-existing Commands" criteria (1.1, 1.7, 16.2) fold into the demo-closure, layer-mapping and Tool_Gate properties; and the several monotonicity criteria (8.9, 9.6, 10.8) stay as three distinct properties because each ranges over different inputs.

The beam labs revision was reflected the same way. The four new leaves (12.14–12.17) and the observation fields (13.7) extend Property 10's reference interpreter rather than adding one property per leaf. The ledger criteria (13.8–13.11) become Property 24, and the Bonus_Goal criteria (36.1–36.4, 36.9) become Property 25. The beam setting and the Auto Decay_Clock (35.2, 35.3) extend Property 9, the `beam` and `analysis` Demo_Actions (35.4, 35.5) extend Property 16, the Beam_Control's enabled face (35.7) extends Property 17, the bonus flag (36.8) extends Property 18, and the beam-scene and bonus limits (25.9, 35.1, 36.1) extend Property 20. The Beam_Lab packages, their summaries and their walkthroughs (33, 34, 21.5, 23.6, 23.7) are fixed content on the real kernel, covered by example tests and the Lab_Walkthrough_Test.

### Property 1: Chip face states the entry and its progress

*For any* CurrentEntry, the chip face's visible text and accessible name contain the entry's Layman_Title (or its name when it has none); a running Guided_Lab adds "Step k of n" with 1 ≤ k ≤ n; a Free_Scene with expected products adds its highest verdict word; an edited entry adds the Edited_Marker; and a cleared entry reads "Empty field".

**Validates: Requirements 2.2, 2.3, 2.4, 2.5, 2.6, 2.8, 2.9**

### Property 2: Edited marker tracks edits and loads

*For any* sequence of load, reset, clear and edit events applied to the experiment state, the Edited_Marker is set exactly when at least one edit followed the most recent load, reset or clear.

**Validates: Requirements 2.5**

### Property 3: Picker sections partition the visible entries

*For any* set of Picker_Entries and Lab_Progress, the Lab_Picker's sections are the Continue_Section, then the Featured_Section, then one section per category in `LAB_CATEGORIES` order; each visible non-featured entry appears in exactly one category section with Guided_Labs before Free_Scenes; the Continue_Section holds only started-and-unfinished Guided_Labs, most recent first, at most 3; and while a filter or search is active the Continue_Section and Featured_Section are empty.

**Validates: Requirements 4.8, 5.1, 5.2, 5.3, 5.4, 5.8**

### Property 4: Filters and search are sound and complete

*For any* set of Picker_Entries and any filter and search state, an entry is listed if and only if it passes every active filter (Guided only, Difficulty, Runs well here, tag, validation toggle) and matches the folded search over its title, hook, name, formula, description and tags, matching a straightforward reference predicate.

**Validates: Requirements 4.8, 5.5, 5.6, 5.7**

### Property 5: Card and chip faces carry the required fields

*For any* Picker_Entry, the Picker_Card view contains the title, hook, Complexity_Rating word and up to 3 tags, adds the Difficulty and minutes for a Guided_Lab, shows the category tile when the entry has no Thumbnail, carries the "estimated" label when the rating is an estimate, and produces an accessible name holding the title, the kind, the Difficulty where present and the rating word.

**Validates: Requirements 6.1, 6.2, 6.3, 9.3**

### Property 6: Complexity rating is bounded and monotone

*For any* Load_Index values a ≤ b, the Complexity_Rating of a is at most that of b; and *for any* atom counts m ≤ n and layer sets A ⊆ B, the Complexity_Estimate for (m, A) is at most that for (n, B); every rating and estimate lies between 1 and 5.

**Validates: Requirements 8.1, 8.3, 8.4, 8.9, 9.1, 9.6**

### Property 7: Estimate respects measured floors and ignores the package block

*For any* Experiment_Package whose Scene_Ref names a built-in scene with a measured record, the Complexity_Estimate on the device is at least that scene's measured Complexity_Rating; and changing the package's own complexity block leaves the computed rating unchanged.

**Validates: Requirements 9.4, 9.5**

### Property 8: Slow-device prediction is monotone and gates the warning

*For any* entry and Device_Speeds d1 ≤ d2, the predicted load at d1 is at most that at d2; and the Slow_Device_Warning shows exactly when the predicted load is at least 0.9, with the stated fallback when the Device_Speed is unknown.

**Validates: Requirements 10.2, 10.4, 10.5, 10.8**

### Property 9: Layer settings map to the fixed Command sequence

*For any* valid Scene_Ref and Layer_Settings, the Lab_Engine's load produces exactly the Commands and page ops of the mapping (a `loadScene`, or `clear`/`setBounds`/`bath`/`gamma` for an empty box, followed by `config`, `subatomic`, `decayScale` or the Auto-mode op for `"auto"`, `crossSectionScale`, `rangeScale`, and last the Beam_Control op, only for the settings present) in the fixed order, with no layer Command for empty Layer_Settings, and every Command of a kind the Command_Channel accepted at the start of this feature or the Beam_Command that the Beam_Control's builder gives for the beam setting.

**Validates: Requirements 1.1, 11.5, 11.6, 11.9, 35.2, 35.3**

### Property 10: Condition evaluation matches the reference interpreter

*For any* Success_Condition over the fifteen Condition_Leaf kinds, Step_Baseline and Lab_Observation, the Condition_Evaluator returns the same truth value as a straightforward reference interpreter of the Condition_Vocabulary (relative counts measured from the baseline; `near` by minimum image; `transmuted` as the distinct atom ids in the ledger slice after the baseline's length, filtered by Z before, Z after and Placed_Atoms; `placed` as the Placed_Atoms after the baseline's count that are present, of the element and within the Beam_Path half-width of the axis by a brute-force distance; `beam` and `analysis` as equality on the page state; `all`/`any` as boolean conjunction and disjunction), returns a boolean without throwing, and depends only on the baseline and the observation.

**Validates: Requirements 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.13, 12.14, 12.15, 12.16, 12.17, 13.7, 33.3**

### Property 11: The near leaf is invariant under periodic shifts

*For any* two atom groups and any whole-box translation along a periodic axis, the `near` leaf returns the same result, equal to a brute-force minimum-image distance check over the groups' atoms.

**Validates: Requirements 12.8**

### Property 12: Observation molecules match detectMolecules

*For any* set of atoms and reported bonds, the Lab_Observation's molecule counts equal the counts `detectMolecules` with `classifyCluster` gives for the same atoms and bonds, and the per-element atom counts sum to the Snapshot's atom count.

**Validates: Requirements 13.1, 13.2, 13.3, 13.5, 13.6**

### Property 13: The engine latches steps in order

*For any* Guided_Lab and any sequence of Lab_Observations within one epoch, the Lab_Engine completes Lab_Steps strictly in order, keeps the number of done steps non-decreasing, completes each step at the first observation on which its Success_Condition is true, never un-completes a step, and starts the Completion_Moment exactly when the last step is done.

**Validates: Requirements 14.1, 14.3, 14.4, 14.5, 14.11**

### Property 14: A new epoch restarts the lab

*For any* engine state and any observation, an observation whose epoch differs from the current Step_Baseline's epoch is discarded, and an epoch change (reload, reset or clear) restarts the Guided_Lab at Lab_Step 1 with a baseline from the new epoch's first observation.

**Validates: Requirements 14.6, 14.7**

### Property 15: The hint ladder reveals hints then promotes Show Me

*For any* Lab_Step and any sequence of Hint activations and frame ticks, the Hint_Ladder reveals Hints in order, reveals at most the step's number of Hints, makes Show_Me the primary control only once no Hint is left to reveal, and sets the nudge exactly once after the Nudge_Delay of unpaused frames.

**Validates: Requirements 15.4, 15.5, 15.6, 15.10**

### Property 16: Show Me translation is closed over existing Commands

*For any* Demo_Action (including `beam` and `analysis`) and any Snapshot and page state, the Demo_Runner's translation produces only Commands of the kinds the Command_Channel accepted at the start of this feature and the Beam_Command, the latter equal to the Beam_Control builder's, with finite parameters inside the box and inside each Command's limits, equal to the Commands the matching Tool builds for the resolved target; an Atom_Selector is resolved against that Snapshot; and a selector that matches no atom yields an error effect and no Command.

**Validates: Requirements 1.1, 16.2, 16.5, 16.6, 16.9, 35.4, 35.5**

### Property 17: Restrictions apply and lift without residue

*For any* Tool_Restriction and Toolbar state, applying then lifting the restriction restores every Toolbar_Item face; every Always_Available_Item keeps its enabled face while a restriction applies; each Restrictable_Item outside the allow list takes the explanatory disabled face; the Beam_Control keeps its enabled face under every restriction; and with no Guided_Lab running (`labAllow` null) every item face is returned unchanged.

**Validates: Requirements 1.7, 17.1, 17.2, 17.3, 17.10, 35.7**

### Property 18: Progress round-trips through storage

*For any* Lab_Progress state, including the Bonus_Goal done flags, writing the `ui.labs` record and reading it back gives the same state, and a record that is absent, of an unknown version, or carrying a malformed per-lab entry falls back to the defaults or drops only that entry.

**Validates: Requirements 19.1, 19.3, 19.4, 19.6, 36.8**

### Property 19: Boot chooses exactly one path

*For any* stored Lab_Progress and address fragment, the Lab_Boot chooses exactly one of the Share_Link, the Starter_Lab, the Welcome_Back_Card and the plain `hf_water` preset, with the Share_Link taking precedence and the Starter_Lab chosen only on a First_Visit.

**Validates: Requirements 20.9, 20.10**

### Property 20: Package validation rejects every single invalid edit

*For any* valid Experiment_Package and any single edit of a kind the spec lists (an unknown key, a wrong type, an out-of-range value, an unknown Condition_Vocabulary or Demo_Action kind, a missing build scene id, a beam setting, `beam` leaf, `beam` action or Beam_Control highlight on a scene without a scene beam, a second Bonus_Goal or a Bonus_Goal id equal to a step id, or a `schemaVersion` other than 1), the Package_Validator rejects the edited package with an error whose JSON Pointer names the edited path, the committed JSON Schema rejects it too, and the Package_Validator returns a result for every input—including non-JSON text, deeply nested values and very large numbers—without throwing.

**Validates: Requirements 11.1, 11.2, 11.3, 11.4, 12.1, 12.2, 12.11, 12.12, 24.2, 24.3, 25.2, 25.3, 25.8, 25.9, 35.1, 36.1**

### Property 21: Canonical form round-trips

*For any* valid Experiment_Package p, parsing the Canonical_Form of p gives a package equal to p, and serializing that package gives the same text.

**Validates: Requirements 26.1, 26.2**

### Property 22: Share links round-trip and never throw

*For any* valid media-free Experiment_Package whose fragment fits the Link_Limit, decoding its Share_Link gives a package equal to the original; and *for any* string, decoding a fragment returns a package or an error without throwing.

**Validates: Requirements 28.3, 28.7, 28.8**

### Property 23: Package text is inserted as text

*For any* Guided_Lab and Experiment_Package text, including text that contains HTML markup, the Lab_Coach, the Experiment_Details, the Lab_Summary card and the Import_Review insert it as text content, so markup appears as characters and runs no code.

**Validates: Requirements 11.8, 15.9, 25.6**

### Property 24: The Transmutation_Ledger matches the atoms' Z histories

*For any* Z histories of atoms within one epoch, rendered as Snapshots and as Radiation_Deliveries that each follow their Snapshot, polled in any order the Sim_Worker allows and with any event rows dropped, the folded and reconciled Transmutation_Ledger holds each atom's Transmutations as a chain whose Z before equals the previous Z after and that ends at the atom's latest reconciled Z; with no row dropped it holds each Z-changing Decay_Event and Capture_Event of an atom exactly once and nothing else; a row of a free particle or a Z-keeping capture adds nothing; and a new epoch starts it empty.

**Validates: Requirements 13.8, 13.9, 13.10, 13.11**

### Property 25: The Bonus_Goal latches on its own and never changes the steps

*For any* Guided_Lab with a Bonus_Goal and any sequence of Lab_Observations within one epoch, the Lab_Engine completes the Lab_Steps, and starts the Completion_Moment, at the same observations as for the same lab without the Bonus_Goal; it marks the Bonus_Goal done at the first observation on which the Bonus_Goal's condition is true against the Lab_Start_Baseline, keeps it done for the rest of the epoch, and leaves it out of the n of "Step k of n".

**Validates: Requirements 36.1, 36.2, 36.3, 36.4, 36.9**

## Error Handling

- **A malformed or unsafe package** is rejected by the Package_Validator before any Command is sent, with up to 5 JSON-Pointer-tagged errors (Requirement 25). File import, Share_Link decode and the Import_Review show the errors and keep the loaded scene; the validator returns a result for every input and never throws (Property 20).
- **A failed Starter_Lab or share package** at boot falls back to loading `hf_water` as a plain preset and logs one warning, so the page always reaches Page_Ready (Requirements 20.8, 28.6).
- **A corrupt or unknown-version `ui.labs` record** falls back to the defaults through `uiGet`; a single malformed per-lab entry is dropped and the others kept (Requirement 19.3, 19.4). Writes that fail (quota, private mode) warn and leave the page running, as `uiSet` already does.
- **A Show_Me whose Atom_Selector matches nothing** stops the demonstration, sends no further Command, clears any trap it set, and tells the user to try Reset (Requirement 16.6). Any user touch, key or Stop halts a demo within one frame (Requirement 16.4).
- **An other-epoch observation** (a Snapshot from a scene that has since reloaded) is discarded by the Lab_Engine, so a late Snapshot cannot complete a step in the new scene (Requirement 14.7, Property 14).
- **A Share_Link too large for the fragment** is refused with a message that points to Export (Requirement 28.4); a decoded package is capped at 256 KiB inflated before parsing.
- **A missing Thumbnail or Ratings_File record** is a card that shows the category tile and an estimated rating; the committed node tests fail the build so a built-in entry is never shipped without them (Requirements 7.7, 8.8, 26.4).
- **An unreachable dev server** makes the Thumbnail_Script and Complexity_Script print the reason and exit 1, starting no server (Requirements 7.2, 8.7).
- **A WebGPU loss or absence** changes only the Renderer_Path the Device_Probe and the Complexity lookup read; the picker still rates and warns, and the Lab_Details note the plain-glow fallback over 64 atoms (Requirement 10.6).
- **A kernel or tool change that strands a step** is caught by the Lab_Walkthrough_Test, which fails naming the lab, seed and step (Requirement 23.3), or the Bonus_Goal (Requirement 23.6).
- **Dropped delivery rows** (more than 1,024 rows of a log in one Snapshot's delivery) are recovered by the ledger's reconcile from the Snapshot compositions, one Transmutation per atom whose Z changed, so `transmuted` still sees the change (Requirement 13.9, Property 24). A ledger over 10,000 Transmutations counts the rest in `overflow` and logs one warning per epoch.
- **A late delivery** (the Radiation_Delivery follows its Snapshot) cannot cause a double count: the reconcile waits until the ledger is folded through the observation's frame.
- **A beam lab without its beam**: a package that sets a beam, or uses the `beam` leaf, action or highlight, on a scene without a scene beam is rejected by the Package_Validator (Requirement 25.9). A `beam` Demo_Action that finds no Beam_Control stops the Show_Me with "Couldn't show this step here. Try Reset." (Requirement 35.8).
- **A Placed_Atom that leaves the box or is erased** no longer counts for `placed`, and its earlier Transmutations stay in the ledger, so a step already latched stays done.
- **A Beam_Lab in a build without group 15 or canvas-first-ui task 41** cannot ship: its Scene_Ref fails the build-scene check, and the Lab_Walkthrough_Test cannot place gold or turn the beam on. The tasks stop and ask before they start (tasks notes).

## Testing Strategy

The feature uses the repository's two runners: `node scripts/test.js node` (node `--test` with `fast-check` for properties, and the vendored Wasm_Build for the walkthrough) and `node scripts/test.js browser` (web-test-runner with Playwright for the DOM surfaces). The Golden_Test, Start_Hash_Test and Parity_Gates run under `npm run check`.

### Property-based tests

Each property above is implemented by one fast-check test, at least 100 runs, tagged `Feature: guided-labs, Property N: <property text>`:

- **Pure cores** (node): the Condition_Evaluator (Properties 10, 11), the Lab_Observer (Property 12), the Transmutation_Ledger (Property 24), the Lab_Engine reducer (Properties 13, 14) and its Bonus_Goal latch (Property 25), the Hint_Ladder (Property 15), the Demo_Action translation (Property 16), the Tool_Gate faces (Property 17), the layer mapping (Property 9), the Complexity_Rating and estimate (Properties 6, 7), the Device_Speed rule (Property 8), the picker sections and filters (Properties 3, 4), the card and chip faces (Properties 1, 2, 5), the Package_Validator (Property 20), the Package_Codec (Property 21), the Share_Link codec (Property 22), and progress storage (Property 18).
- **Generators** build valid Guided_Labs (with and without a Bonus_Goal) and Experiment_Packages, random Lab_Observations (atoms, bonds, compositions, page state, Placed_Atoms of any Z 1–118, beam state and Beam_Path, Radiation_Analysis mode, ledger prefixes), random Success_Conditions over the fifteen leaf kinds within the limits, random Demo_Actions including `beam` and `analysis`, random Z histories rendered as Snapshots and delivery rows with drops and interleavings (Property 24), and random layout rectangles. The condition and package properties compare against small reference interpreters; the observation property compares against `detectMolecules`; the demo-closure property compares against the Tool builders.
- **Property 23** (text as text) runs in the browser: it renders each surface with a text that contains `<img onerror>`-style markup and asserts the markup appears as characters and loads nothing.

### Unit and example tests

- **Browser** (web-test-runner): the Current_Experiment_Chip visibility and activation, the Experiment_Details content and focus handling, the Lab_Picker sheet shapes and modal behaviour, the card grid and Lab_Details carousel, the Lab_Coach, the Lab_Summary card, the Welcome_Back_Card, the Import_Review, and the retirement of `#expGuideHud` with the reaction announcement kept.
- **Node**: the Thumbnail and Ratings_File coverage and schema tests with bad-file fixtures, the reachability helpers of both scripts, the plan filters, the `complexityFit` recovery of a known model, and the Lab_Observer "no Sim_Worker read" import check.

### Integration and walkthrough

- **Lab_Walkthrough_Test** (node, Requirement 23): every Built_in_Package solved by its own Show_Me against the vendored Wasm_Build through `createSimCore`, on 4 seeds, each step and each unfinished Bonus_Goal true within 3,600 frames, each lab under 18,000 frames. It also runs the `lab_water` feasibility sweep (Component 20) and fixes the "to confirm" lab values. The Beam_Labs run with the beam shim, the ledger fold and the Auto_Clock rule (Component 21); "Into the beam" places gold through `addAtomZ`.
- **Beam_Lab examples** (node and browser): the package tests check both Beam_Labs' scene, layers, step kinds, order and summary terms (the capture chain, the Coulomb_Barrier value, the exact and illustrative lists) and the Decay_Clock arithmetic of Requirement 34.3; `labHighlight` unit tests cover the Beam_Control ring with the control visible, hidden behind its Toolbar_Item and behind a collapsed group; `thumbPlan` tests check that the Beam_Labs' Thumbnails follow the `beam-on` Show_Me; browser tests cover the Beam_Control state after a load and a reset, the coach's bonus line and the summary's bonus row.
- **Checkpoint gates**: `npm run check` (Golden_Test, Start_Hash_Test with pre-feature cells unchanged and `lab_water` cells new, Parity_Gates), the File_Size_Gate, the Lab_Engine micro-benchmark (≤ 2 ms at 512 atoms), the Touch_Check at 390/768/1024/1280, and the Complexity_Script and Thumbnail_Script runs with their Size_Record.

### Not property-tested, and why

The DOM layout and gesture behaviour (sheet drag, carousel swipe, chip placement against real toolbars), the capture and measurement scripts (they drive a real browser and write files), and the kernel-output gates (deterministic, better served by the existing golden and parity harness) are covered by example and integration tests, as the prework classified criteria 2.1, 2.7, 3.x, 4.x, 6.4–6.9, 7.x, 8.2, 8.5, 10.1, 10.3 and the checkpoint criteria.

## Open Decisions

Each has a recommended default (built in) and alternatives, for the maintainer to confirm at the first checkpoint. The maintainer framed the whole feature as "something to think on", so these are the thinking points.

- **OD1 — Picker layout.** *Default:* the responsive sheet (Component 4, Option A): a left side sheet in landscape ≥ 768 px, a bottom sheet otherwise. *Alternatives:* a restyled full-canvas gallery (B), a chip popover plus "Browse all" (C), a separate `/labs` route (D). *Why the default:* it keeps the scene and the Current_Experiment_Chip in view, which answers "little indication of what is loaded" and "heavy handed" at once.
- **OD2 — Card activation.** *Default:* a card tap opens the Lab_Details; Start or Load is a second tap. *Alternative:* one-tap load with an Undo toast. *Why:* a two-tap path gives the Screenshots and the Slow_Device_Warning room and avoids discarding the user's current scene by accident.
- **OD3 — Experiment_HUD.** *Default:* retire `#expGuideHud`; the chip and the Experiment_Details carry its title, badge and product rows, with the reaction announcement kept. *Alternative:* keep the HUD and add the chip beside it. *Why:* two overlays saying the same thing is the clutter the maintainer noticed.
- **OD4 — Chip placement.** *Default:* top-left of the canvas, with the fallbacks of `experimentChipAnchor.js`. *Alternatives:* top-centre; docked into the Toolbar as its first element. *Why:* top-left is clear of the Toolbar's usual top-centre and of the right-docked panels.
- **OD5 — Rating scale.** *Default:* 1–5 with the words Very light … Very heavy. *Alternatives:* three bands (Light/Medium/Heavy); a raw percentage. *Why:* five steps separate the 24-atom scenes from the 500-atom ones without false precision.
- **OD6 — Tablet_Factor.** *Default:* 2. *Alternatives:* 3 or 4 (harsher), or a measured factor from a real tablet once one is tested. *Why:* a factor of 2 puts `water_liquid` at Very heavy and `knallgas_3d` at Medium on the current numbers, which matches how they feel; the maintainer can retune it after a tablet session, and the Ratings_File records the factor so a change is one number.
- **OD7 — WebGPU measurement.** *Default:* measure the paths headless Chromium offers (usually `splat-canvas` and `canvas`) and record `webgpu` as null until a headed or WebGPU-enabled run fills it. *Alternative:* require a WebGPU-capable CI runner. *Why:* the default keeps the script runnable anywhere; the estimator covers the gap meanwhile.
- **OD10 — Starter scene.** *Default:* a new Lab_Scene `lab_water` with H₂ and O₂ in separate groups, gated by the feasibility sweep; fallback to `knallgas` with Spark as step 1. *Alternative:* always use `knallgas` and ask only for the Spark. *Why:* "put them together and something happens" is the maintainer's own framing; a scene that starts mixed loses that. The sweep keeps us honest if no layout both stays apart and reacts.
- **OD11 — "Build a water molecule" scene.** *Default:* an empty box the user fills with Place. *Alternative:* start on `mol_h2o` and have the user pull an atom off and let it rebond. *Why:* building from nothing teaches Place best; the fallback is the record if two hydrogens pair into H₂ too often (the walkthrough decides).
- **OD12 — Tritium counting.** *Default:* step `count` teaches range and uses an aimed β⁻ source to reach 10 counts, because tritium's own electrons rarely reach the detector. *Alternative:* count any 3 decays from the gas and drop the "10 particles" wording. *Why:* the maintainer asked for "count 10 particles with the Geiger"; the aimed source keeps that number honest.
- **OD13 — Welcome back.** *Default:* restart the unfinished lab at step 1, marking earlier steps "done before". *Alternative:* resume at the furthest step. *Why:* a lab's physics is not saved, so resuming mid-way could land on a state the step no longer matches; restarting is always valid. The furthest step is shown so the user sees their progress.
- **OD14 — Returning default scene.** *Default:* `hf_water` as today. *Alternative:* the last Free_Scene the user loaded. *Why:* keeping today's boot scene is the least surprising; remembering the last scene is a small follow-up.
- **OD15 — Celebration sound.** *Default:* a short rising triad on the existing `cue` Mixer_Channel, only when audio is on. *Alternative:* a dedicated `celebrate` channel. *Why:* reusing `cue` needs no mixer migration; a dedicated channel is worth it only if the maintainer wants a separate fader.
- **OD16 — Scoring.** *Default:* none; progress records hints and Show_Me counts without a score. *Alternative:* a star rating per lab from hints used. *Why:* the maintainer asked for a tutorial, not a game with scores; the counts are there if a rating is wanted later.
- **OD17 — Reset during a lab.** *Default:* a Reset restarts the lab at step 1 (new epoch). *Alternative:* Reset leaves the guide and loads the scene as Free_Play. *Why:* a student who resets usually wants to try the lab again, not leave it; Exit guide is the explicit way out.
- **OD18 — Validation engine.** *Default:* a small subset JSON Schema interpreter in the page (`labSchemaCheck.js`) plus semantic checks, with the committed draft-2020-12 schema as the shared source of truth and a node agreement test. *Alternatives:* bundle ajv 8 (about 120 KB), or hand-write the checks with no schema file. *Why:* the only ajv present is 6.15.0 (draft-07, a transitive dep); bundling ajv 8 adds weight to every page load for a rarely used path, and a hand-written checker with no schema file drifts. The subset interpreter is small, and the agreement test keeps it equal to the schema.
- **OD19 — Thumbnail format.** *Default:* WebP, captured in Chromium. *Alternative:* PNG (larger, universal encoding). *Why:* WebP at q ≈ 0.8 is a third of the PNG size at these dimensions; the repository already runs Chromium for the perf harness.
- **OD20 — Unknown package keys.** *Default:* reject (`additionalProperties: false`). *Alternative:* ignore unknown keys for forward compatibility. *Why:* rejecting keeps a v1 reader from silently dropping meaning; forward compatibility is handled by the `schemaVersion` bump instead.
- **OD21 — Link limit.** *Default:* 4,000 characters for the fragment. *Alternative:* 2,000 (safest across old proxies) or 8,000. *Why:* 4,000 comfortably carries a compressed lab without media while staying under common URL limits; a larger lab uses Export.
- **OD22 — Imported package persistence.** *Default:* session-only; an imported package is kept while the page is open and must be re-imported or re-opened by link next time. *Alternative:* persist imported packages in `ui.labs`. *Why:* persisting arbitrary shared data (with inlined images) grows local storage without a clear cap; a link or file re-opens it cheaply.
- **OD23 — Catalog scenes as Free_Scenes.** *Default:* every Experiment_Catalog entry is a Free_Scene in the picker, and a Guided_Lab is added only for the six Launch_Labs. *Alternative:* wrap more scenes in short guided labs now. *Why:* the six cover the ladder; more labs are content the maintainer can add as packages without code.
- **OD24 — Inline scenes.** *Default:* deferred to Phase D; version 1 Scene_Refs are built-in ids or empty boxes only. *Alternative:* ship a page-side Inline_Scene (Component 26, option 2) now. *Why:* a page-side inline scene cannot be reproduced by the CLI, so it would break the parity guarantee for shared scenes; the kernel export (option 1) is the right way and belongs with authoring.
- **OD25 — Lab_Details step detail.** *Default:* show the Lab_Goal and the number of steps, not every instruction, before Start. *Alternative:* list every step's title. *Why:* a short "what you'll do" entices without spoiling; the step titles are a small change if the maintainer prefers them.

The beam labs revision adds OD26–OD30 (OD8 and OD9 are unused numbers). They have recommended defaults built in, and the maintainer confirms them with the others at checkpoint 2, before any Beam_Lab task starts.

- **OD26 — "Into the beam" placement.** *Default:* the sixth Launch_Lab, after "Turn iodine into xenon", Advanced: it is in the Featured_Section, and the fifth lab's Lab_Summary offers it as Next lab. *Alternative:* a Guided_Lab outside the ladder, listed only in the Radiation category. `labList.js` would then gain a list of built-in labs outside the launch order, and Requirements 21.1, 21.4 and 33.10 would move it there. *Why:* it is the open-ended payoff of the radiation labs and reuses the Beam_Control that lab 5 teaches. *Against:* the ladder's last lab then depends on two other specs (group 15 and canvas-first-ui task 41). If only task 41 slips, the ladder stops at five labs until it lands; if group 15 slips, at four, because lab 5 needs it too under OD27's default.
- **OD27 — "Turn iodine into xenon" scene.** *Default:* the Beam_Target_Scene with the beam off at load; the user places iodine, turns the neutron beam on, and later stops it to watch ¹²⁸I decay with no new captures (Component 19, lab 5). *Alternative:* keep `neutron_activation` with group 15's Emitter_Marker and the lab's four steps. *Why:* the beam is visible and stoppable, which answers the maintainer's finding, and stopping it shows a half-life on its own. *Against:* two more steps, a new walkthrough tuning (Cross_Section_Scale, Decay_Clock), recaptured media and rating, and a wait for group 15. With the alternative, this lab needs group 15 only for the marker.
- **OD28 — The optional second goal.** *Default:* one Bonus_Goal per lab, shaped like a Lab_Step, measured from the Lab_Start_Baseline, latched on its own, never blocking completion, and offered from the summary card with Try the bonus (Requirement 36). *Alternative:* an optional last Lab_Step that the user may skip. *Why:* a skippable step makes "complete" ambiguous and changes the step latch and the chip's "Step k of n"; a separate Bonus_Goal leaves the step model unchanged (Property 25).
- **OD29 — "Into the beam" decay clock.** *Default:* `decayClock: "auto"`, which selects the Decay_Speed_Control's Auto mode, so the shortest half-life present shows as about 1 s for any element placed. *Alternative:* a fixed Decay_Clock tuned for gold. *Why:* the user picks the element; a factor that suits ¹⁹⁸Au (2.7 d) runs ²⁸Al (2.2 min) in a blink and leaves ⁶⁰Co (5.3 y) frozen. "Turn iodine into xenon" keeps a fixed factor because its ¹²⁸I must live long enough to be tapped.
- **OD30 — Names of the new leaves.** *Default:* `transmuted { fromZ?, toZ?, placed?, op, value }`, `placed { element?, inBeam?, op, value }`, `beam { on, particle? }` and `analysis { mode }`, with a nuclide's presence tested by the existing `{ "kind": "atoms", "nuclide": "Hg-198", "measure": "total" }`. *Alternative:* the brief's names, `nuclidePresent { z, n, count }` and `beamOn`, with a `beamOff` for the stop step. *Why:* one meaning per leaf; `beam` with `on` covers both the "turn on" and "stop" steps without negation; the counting leaves keep the vocabulary's `op` and `value` form. Adding `nuclidePresent` as an alias would cost a schema branch and an evaluator case for no new test.

## Deferred / Future Work

- **Authoring_Flow and Inline_Scenes** (Component 26, Phase D): recorded with options and a recommendation (kernel state export in `schemaVersion` 2), no task in this spec.
- **Server-side sharing and accounts:** out of scope; sharing is by file and link only.
- **A `/labs` launcher page** (OD1, option D): a possible later addition that reuses the Picker_Card and Lab_Details views.
- **Remembering the last Free_Scene** across visits (OD14) and **persisting imported packages** (OD22): small follow-ups if wanted.
- **More beam labs:** a proton-beam lab built around the Coulomb_Barrier (step the energy preset past the barrier and watch captures begin), and a lab that shows the other Radiation scenes' sources with group 15's Emitter_Marker. Both are packages on the same vocabulary, with no new code.
