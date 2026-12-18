# Implementation Plan: Guided Labs

## Overview

The work runs in three building phases and one recorded-only phase, each building phase ending with a checkpoint that stops for the maintainer:

1. **Phase A — Current experiment and picker.** The experiment state, the Current_Experiment_Chip and Experiment_Details (absorbing the Experiment_HUD), the Lab_Picker sheet with Thumbnails, and the Complexity_Rating, estimate and Slow_Device_Warning for the Experiment_Catalog. Checkpoint 2 stops for the maintainer's confirmation of the open decisions.
2. **Phase B — Guided labs.** The Package_Schema (the lab parts), the Condition_Vocabulary, the Lab_Observer, the Lab_Engine, the Lab_Coach and Hint_Ladder, Show_Me, the Tool_Gate, the Completion_Moment, the Lab_Progress_Store, the Lab_Boot, the Lab_Scene, the first four Launch_Labs and the Lab_Walkthrough_Test (3.1–3.29). Then the Beam_Labs (3.30–3.44, listed after 3.27): the Transmutation_Ledger, the `transmuted`, `placed`, `beam` and `analysis` leaves, the beam settings and Demo_Actions, the Bonus_Goal, "Turn iodine into xenon" on the Beam_Target_Scene and "Into the beam". Tasks 3.30–3.44 wait for subatomic-expansion task group 15 (through its checkpoint 16), and 3.44 also for canvas-first-ui task 41 (see Notes). Checkpoint 4.
3. **Phase C — Experiment packages.** The full Package_Validator (media and limits), the Package_Codec, file import and export, Share_Links and the Import_Review. Checkpoint 6.
4. **Phase D — Authoring, deferred.** Recorded in the design (Component 26); no task here.

**Languages.** JavaScript ES modules in `src/` and `scripts/` (tests with `node --test` + `fast-check`, browser tests with web-test-runner + Playwright), and Rust in `wasm-kernel/` for the one Lab_Scene (task 3.14). Page code uses `#` import aliases; worker-scope files use relative imports. Every added or changed JS/CSS file passes `node scripts/spec.js imports` when its task completes. Keep modules within the File_Size_Gate limits (code 150, tests 300, docs 500 lines); a file over its limit during a task is a flag in the task's as-built notes, and each checkpoint decomposes every changed file over its limit after the tests pass and before it commits.

**Page-side, byte-identical kernel (every task).** No task adds a Command type, a Snapshot field, a worker read or a kernel export. The only kernel change is the Lab_Scene of task 3.14, which adds new Start_Hash_Manifest cells through `capture-start.js --check --add-new` and changes no existing cell. Each checkpoint re-proves the Golden_Test, the Start_Hash_Test and the Parity_Gates through `npm run check`.

**Properties.** Each property sub-task implements one design Correctness Property with a single fast-check test of at least 100 runs, tagged `Feature: guided-labs, Property N: <property text>`. Test sub-tasks are marked `*` and may be skipped for a faster path; core implementation sub-tasks are never optional.

**Server.** No task starts or stops the development server on port 6342; the scripts and the Touch_Check use it as found.

## Tasks

- [ ] 1. Phase A: Current experiment and the picker
  - [ ] 1.1 Add the current-entry state module
    - `src/sim/experimentState.js`: the `CurrentEntry` record, `currentEntry`, `onEntryChange`, `noteLoadStart`, `noteLoadDone`, `noteEdit`, `noteClear`, `noteVerdict`, `noteLab`; dispatch `experiment-change` on a document-level target
    - Design Component 2
    - _Requirements: 2.5, 2.6_

  - [ ]* 1.2 Write the property test for the edited marker
    - `src/sim/experimentState.test.js`: random sequences of load, reset, clear and edit events
    - **Property 2: Edited marker tracks edits and loads**
    - **Validates: Requirements 2.5**

  - [ ] 1.3 Wire the loader and edit paths to the state
    - `src/sim/experiments.js`: `noteLoadStart` before the await, `noteLoadDone(epoch)` after `syncSceneState`; `src/sim/presets.js` `clearField` calls `noteClear`; the Place_Tool, Erase_Tool and Edit_Undo paths call `noteEdit`
    - No kernel call; the Commands are unchanged
    - _Requirements: 2.7, 1.7_

  - [ ] 1.4 Build the chip face and anchor
    - `src/sim/experimentChipFace.js`: the pure face and accessible name per state (lab, free scene with products, subatomic, other, edited, cleared, loading); `src/sim/experimentChipAnchor.js`: the pure placement avoiding the Toolbar, Toolbar_Handle, Mode_Chip and Lab_Coach rectangles
    - Design Component 3
    - _Requirements: 2.2, 2.3, 2.4, 2.9, 2.10_

  - [ ]* 1.5 Write the property test for the chip face
    - `src/sim/experimentChipFace.test.js`: generate CurrentEntry records
    - **Property 1: Chip face states the entry and its progress**
    - **Validates: Requirements 2.2, 2.3, 2.4, 2.5, 2.6, 2.8, 2.9**

  - [ ] 1.6 Build the Current_Experiment_Chip element
    - `src/components/molecules/experiment-chip/` (element, template, CSS): always-visible chip over the canvas, 44 px, accessible name, opens the Experiment_Details on tap/click/Enter/Space; `#index.html` adds its mount and drops `#expGuideHud` (Component 3)
    - _Requirements: 2.1, 2.7, 2.8, 31.1, 31.2, 31.6_

  - [ ] 1.7 Build the Experiment_Details panel and retire the HUD
    - `src/components/molecules/experiment-details/`: title, name, formula, ΔH, description, markers, badge, product rows (moved from `experimentHud.js`, which keeps its exports as adapters calling `noteVerdict`), Lab_Goal and step list placeholder, Reset and Change controls; focus return and Escape
    - Keep the `reactionRules.js` announcement (waves, sound, log)
    - _Requirements: 3.1, 3.2, 3.4, 3.5, 3.6, 3.7, 3.8, 31.1, 31.2, 31.3_

  - [ ]* 1.8 Write browser tests for the chip and details
    - `experiment-chip.test.js`, `experiment-details.test.js`: visibility under autohide and hidden panels, loading state within a frame, 44 px, focus return, no `#expGuideHud`, reaction announcement kept
    - _Requirements: 2.1, 2.7, 3.6, 3.8_

  - [ ] 1.9 Add the entry hooks and the Picker_Entry model
    - `src/data/experimentHooks.js`: one hook per Experiment_Catalog id; `src/sim/pickerEntries.js`: `catalogEntries`, `packageEntry`, `allEntries`; a catalog test requiring a hook for every id
    - Design Component 5
    - _Requirements: 5.5, 6.1_

  - [ ] 1.10 Build the picker sections and filters
    - `src/sim/pickerSections.js`: Continue, Featured, categories, the filters and search, reusing `labGallery.js` `fold`, `matchesQuery`, `groupEntries` and the validation rule
    - Design Component 4
    - _Requirements: 4.8, 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 5.8_

  - [ ]* 1.11 Write the property test for picker sections
    - `src/sim/pickerSections.sections.test.js`
    - **Property 3: Picker sections partition the visible entries**
    - **Validates: Requirements 4.8, 5.1, 5.2, 5.3, 5.4, 5.8**

  - [ ]* 1.12 Write the property test for filters and search
    - `src/sim/pickerSections.filter.test.js`: compare against a reference predicate
    - **Property 4: Filters and search are sound and complete**
    - **Validates: Requirements 4.8, 5.5, 5.6, 5.7**

  - [ ] 1.13 Build the card view
    - `src/sim/pickerEntries.js` `cardView`: thumbnail or category tile, title, hook, Complexity_Rating word and segments, up to 3 tags, Difficulty and minutes for a lab, the "estimated" label, the accessible name
    - _Requirements: 6.1, 6.2, 6.3, 9.3_

  - [ ]* 1.14 Write the property test for the card view
    - `src/sim/pickerEntries.card.test.js`
    - **Property 5: Card and chip faces carry the required fields**
    - **Validates: Requirements 6.1, 6.2, 6.3, 9.3**

  - [ ] 1.15 Build the Lab_Picker sheet
    - `src/components/organisms/lab-picker/` (sheet, head, sections, cards, Lab_Details, sheet drag): responsive side/bottom sheet, modal focus, scrim, search, filter chips, lazy thumbnails, carousel, Back; `src/sim/labPickerBind.js` wires the `lab` Toolbar_Item (replaces `labGalleryBind.js`); Change experiment opens it; keeps pause and speed
    - Design Component 4
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 31.1, 31.2, 31.3, 31.4, 31.5_

  - [ ]* 1.16 Write browser tests for the picker sheet
    - `lab-picker.test.js`: side sheet at 1024×768, bottom sheet at 390, modal focus, scrim close, no pause/speed Commands, card opens Lab_Details, Back restores scroll, carousel keys
    - _Requirements: 4.1, 4.4, 4.5, 4.6, 6.5, 6.9_

  - [ ] 1.17 Build the complexity rating and estimate
    - `src/sim/complexityRating.js`: Load_Index, Projected_Load, thresholds and words; `src/sim/complexityEstimate.js`: the estimate from committed coefficients with the measured floor; `src/sim/complexityLookup.js`: the Ratings_File fetch and per-path lookup
    - Design Component 7
    - _Requirements: 8.1, 8.3, 8.4, 9.1, 9.3, 9.4, 9.5_

  - [ ]* 1.18 Write the property test for the rating
    - `src/sim/complexityRating.test.js`: boundary Load_Index values
    - **Property 6: Complexity rating is bounded and monotone**
    - **Validates: Requirements 8.1, 8.3, 8.4, 8.9, 9.1, 9.6**

  - [ ]* 1.19 Write the property test for the estimate floor and block independence
    - `src/sim/complexityEstimate.test.js`
    - **Property 7: Estimate respects measured floors and ignores the package block**
    - **Validates: Requirements 9.4, 9.5**

  - [ ] 1.20 Build the Device_Probe and the slow-device rule
    - `src/sim/deviceSpeed.js`: pure `deviceSpeed`, `predictedLoad`, `slowWarning`; `src/pages/sandbox/sandboxDeviceProbe.js`: the frame-time ring from the render loop and the Renderer_Path from the orbital state; the Lab_Picker shows the Slow_Device_Warning and the plain-glow note
    - Design Component 8
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7_

  - [ ]* 1.21 Write the property test for the device speed rule
    - `src/sim/deviceSpeed.test.js`
    - **Property 8: Slow-device prediction is monotone and gates the warning**
    - **Validates: Requirements 10.2, 10.4, 10.5, 10.8**

  - [ ] 1.22 Build the Thumbnail_Script
    - `scripts/labs/captureThumbs.js`, `thumbPlan.js`, `thumbEncode.js`: capture every catalog entry at its seed, frame and Zoom_Fit with the canvas layers only, encode WebP within the byte limits, write `src/data/thumbs/`, `--only`, print sizes, exit 1 when the page is unreachable
    - Design Component 6; no server start
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [ ]* 1.23 Write the thumbnail coverage test and script-helper tests
    - `scripts/labs/thumbs.test.js` (coverage, signature, dimensions, byte limits with a bad-file fixture); unit tests of the reachability helper and the `--only` plan filter
    - _Requirements: 7.2, 7.5, 7.7_

  - [ ] 1.24 Build the Complexity_Script and fit
    - `scripts/labs/measureComplexity.js`, `complexityFit.js`, `complexityRecord.js`: measure R and F per path in each entry's busiest phase with the perf instruments, NNLS fit of the estimate coefficients, write `src/data/complexityRatings.json`; `--only`, default URL, no server start
    - Design Component 7
    - _Requirements: 8.2, 8.5, 8.6, 8.7_

  - [ ]* 1.25 Write the ratings coverage test and the fit test
    - `scripts/labs/complexity.test.js` (coverage and schema); `scripts/labs/complexityFit.test.js` (non-negative coefficients, recovery of a known model)
    - _Requirements: 8.6, 8.8, 9.2_

  - [ ] 1.26 Run the capture and measurement scripts and commit the data
    - Run `node scripts/labs/captureThumbs.js` and `node scripts/labs/measureComplexity.js` against the served page; commit `src/data/thumbs/` and `src/data/complexityRatings.json`; record the Size_Record and the fit residuals in the design's as-built notes
    - _Requirements: 7.1, 8.2, 8.6_

- [ ] 2. Checkpoint - Phase A: chip, picker, complexity
  - Run `node scripts/test.js node` and `node scripts/test.js browser`; both pass. Run `npm run check`: the Golden_Test, the Start_Hash_Test and the Parity_Gates pass with every pre-feature cell unchanged (Phase A changes no kernel file)
  - Run the Touch_Check (`scripts/labs/touchCheck.js`) at 390/768/1024/1280 on the served page: the chip is always visible and keeps its 8 px gaps, the picker opens as a side sheet in landscape and a bottom sheet in portrait, every control is ≥ 44 px, no surface needs a horizontal scroll; save frames to `.check/labs-2/`
  - Apply the File_Size_Gate to the files changed since the branch point and decompose any over the limit; write the Size_Record of `src/data/thumbs/` and the Ratings_File
  - Replace `#expGuideHud` in the canvas-first-ui checkpoint-37 live-check helper with the chip's id, so the Startup_Loader check still passes
  - Commit and push in logical commits that stage explicit paths, leave other specs' files and the maintainer's changes unstaged, and stop for the maintainer to confirm the open decisions. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 32.1, 32.2, 32.3, 32.4, 32.5, 32.6, 32.7, 32.8_

- [ ] 3. Phase B: Guided labs
  - [ ] 3.1 Add the lab parts of the Package_Schema and the subset checker
    - `src/data/labs/experiment-package.v1.schema.json` (format, schemaVersion, id, meta, scene, layers, lab, file-only media); `src/sim/labSchemaCheck.js`: the subset JSON Schema interpreter with JSON Pointer errors
    - Design Components 22, 23
    - _Requirements: 24.1, 24.2, 24.3, 24.7_

  - [ ] 3.2 Build the Condition_Vocabulary table and semantic checks
    - `src/sim/labCondition.js`: the leaf and combinator definitions, parameter sets, limits, element/nuclide/tool/action key checks, depth and leaf-count checks
    - Design Component 10
    - _Requirements: 12.1, 12.2, 12.11, 12.12_

  - [ ] 3.3 Build the Lab_Observer
    - `src/sim/labObserve.js`, `src/sim/labObserveMolecules.js`: one Lab_Observation from a decoded Snapshot and the page state; union-find molecules named by `classifyCluster`; element from Z or el_idx by the layer flag; bonds, counters, temperature, tool, selection, geiger, action counts; no Sim_Worker read
    - Design Component 11
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_

  - [ ]* 3.4 Write the property test for the observer
    - `src/sim/labObserve.test.js`: compare molecules with `detectMolecules`; element-count invariant
    - **Property 12: Observation molecules match detectMolecules**
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.5, 13.6**

  - [ ] 3.5 Build the Condition_Evaluator
    - `src/sim/labConditionEval.js`: evaluate a Success_Condition from the Step_Baseline and the Lab_Observation; relative and total counts; `near` by minimum image; `all`/`any`; returns a boolean without throwing
    - Design Component 10
    - _Requirements: 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.13_

  - [ ]* 3.6 Write the property test for condition evaluation
    - `src/sim/labConditionEval.test.js`: a reference interpreter over generated conditions, baselines and observations
    - **Property 10: Condition evaluation matches the reference interpreter**
    - **Validates: Requirements 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.13**

  - [ ]* 3.7 Write the property test for the near leaf
    - `src/sim/labConditionEval.near.test.js`: periodic-shift invariance against a brute-force image check
    - **Property 11: The near leaf is invariant under periodic shifts**
    - **Validates: Requirements 12.8**

  - [ ] 3.8 Build the layer-to-Command mapping
    - `src/sim/labLayers.js`: Scene_Ref and Layer_Settings to the fixed Command sequence (loadScene or clear/setBounds/bath/gamma, then config/subatomic/decayScale/crossSectionScale/rangeScale)
    - Design Component 9
    - _Requirements: 11.4, 11.5, 11.6_

  - [ ]* 3.9 Write the property test for the layer mapping
    - `src/sim/labLayers.test.js`
    - **Property 9: Layer settings map to the fixed Command sequence**
    - **Validates: Requirements 1.1, 11.5, 11.6, 11.9**

  - [ ] 3.10 Build the Lab_Engine reducer
    - `src/sim/labEngine.js`: `start`, `onObservation`, `onEpoch`, `stop`; step 1 and baseline, latch and advance with the same observation as the next baseline, done stays done, completion after the last step, epoch discard and restart, stop lifts the gate and saves
    - Design Component 12
    - _Requirements: 14.1, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 11.1, 11.2, 11.3_

  - [ ]* 3.11 Write the property tests for the engine
    - `src/sim/labEngine.latch.test.js` and `src/sim/labEngine.epoch.test.js`
    - **Property 13: The engine latches steps in order**
    - **Validates: Requirements 14.1, 14.3, 14.4, 14.5, 14.11**
    - **Property 14: A new epoch restarts the lab**
    - **Validates: Requirements 14.6, 14.7**

  - [ ] 3.12 Build the Hint_Ladder
    - `src/sim/labHints.js`: `hint`, `tick`, reveal order, Show_Me promotion, the Nudge_Delay
    - Design Component 13
    - _Requirements: 15.4, 15.5, 15.6_

  - [ ]* 3.13 Write the property test for the hint ladder
    - `src/sim/labHints.test.js`
    - **Property 15: The hint ladder reveals hints then promotes Show Me**
    - **Validates: Requirements 15.4, 15.5, 15.6, 15.10**

  - [ ] 3.14 Add the Lab_Scene and its feasibility sweep
    - `scripts/labs/genLabWater.js` writes the `lab_water` `SceneDef` arrays; add the `SceneDef` to `wasm-kernel/src/scenes.rs` (H₂ and O₂ apart, knallgas Spark, `subatomic: false`); `scripts/labs/labWater.test.js` runs the Sim_Worker core sweep over bath, γ and separation on 4 seeds; add the Combustion catalog entry in `src/data/experimentCatalogLabs.js`; run `capture-start.js --check --add-new` to add only the new scene's cells
    - Design Component 20; fallback to `knallgas` if no layout passes, recorded in the as-built notes
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5, 1.4, 1.6_

  - [ ] 3.15 Build the Demo_Action translation and selector
    - `src/sim/labDemo.js`, `src/sim/labDemoSelect.js`: translate each Demo_Action and the newest Snapshot into effects using the Tool and Toolbar Command builders; resolve an Atom_Selector by minimum image; the unmatched-selector error
    - Refactor the Place_Tool, tweezer/Force_Hand and source paths to expose pure Command builders the demo shares, Commands byte-identical (Component 1)
    - _Requirements: 16.1, 16.2, 16.5, 16.6, 16.9_

  - [ ]* 3.16 Write the property test for demo translation
    - `src/sim/labDemo.test.js`: compare with the Tool builders; unmatched-selector error; finite in-bounds Commands
    - **Property 16: Show Me translation is closed over existing Commands**
    - **Validates: Requirements 1.1, 16.2, 16.5, 16.6, 16.9**

  - [ ] 3.17 Build the Tool_Gate faces and highlight target
    - `src/utils/toolbarLab.js`: `RESTRICTABLE`, `labFace` after `radiationFace`; `src/sim/labHighlight.js`: `revealTarget` over the layout (item, collapsed Accordion_Group header, More, Toolbar_Handle)
    - Design Component 15
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.6_

  - [ ]* 3.18 Write the property test for the tool gate
    - `src/utils/toolbarLab.test.js`: apply and lift restrictions; null `labAllow` returns faces unchanged
    - **Property 17: Restrictions apply and lift without residue**
    - **Validates: Requirements 1.7, 17.1, 17.2, 17.3, 17.10**

  - [ ] 3.19 Build the Lab_Progress_Store
    - `src/sim/labProgress.js`: the `ui.labs` record through `uiGet`/`uiSet`, coalesced writes, `pagehide` flush, malformed-entry drop, version fallback, the 64-entry cap, Reset progress
    - Design Component 17
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.5_

  - [ ]* 3.20 Write the property test for progress storage
    - `src/sim/labProgress.test.js`
    - **Property 18: Progress round-trips through storage**
    - **Validates: Requirements 19.1, 19.3, 19.4, 19.6**

  - [ ] 3.21 Build the Lab_Coach, Show_Me runner and ghost
    - `src/components/molecules/lab-coach/`; `src/pages/sandbox/sandboxLab.js`, `sandboxLabEvents.js`, `sandboxLabDemo.js`, `sandboxLabGhost.js`, `sandboxLabHighlight.js`: the coach card and dots, Hint and Show_Me controls, Skip, collapse, the Demo_Runner (stop on input, clear traps, 30 s cap, Reduced_Motion), the ghost pointer, the highlight ring and its MutationObserver
    - Design Components 13, 14, 15
    - _Requirements: 15.1, 15.2, 15.3, 15.7, 15.8, 15.9, 16.3, 16.4, 16.7, 16.8, 17.5, 17.7, 17.8, 17.9, 31.1, 31.2, 31.6_

  - [ ]* 3.22 Write browser tests for the coach and demo
    - `lab-coach.test.js`: hint reveal, Show_Me primary, nudge, step-done announcement, Skip, collapse, markup-as-text; the demo stops within a frame on pointerdown and clears traps
    - **Property 23: Package text is inserted as text**
    - **Validates: Requirements 11.8, 15.9, 25.6**

  - [ ] 3.23 Build the Completion_Moment, summary card and cue
    - `src/components/molecules/lab-summary/`; `src/pages/sandbox/sandboxLabCelebrate.js`; `src/utils/audioLabCue.js`: the ≤ 1.5 s visual, the Celebration_Cue on the `cue` channel, the Lab_Summary card with Next lab/Replay/Keep playing/Pick another, the live-region announcement, Reduced_Motion static badge, the completion progress write
    - Design Component 16
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.7, 18.8_

  - [ ] 3.24 Build the Lab_Boot and Welcome_Back_Card
    - `src/sim/labBootChoice.js`: the pure boot decision; `src/pages/sandbox/sandboxLabBoot.js`: replace both `loadPreset('hf_water')` calls, report the `scene` Boot_Stage for the chosen load, the First_Visit flag; `src/components/molecules/welcome-back/`: the card with Continue/Pick/Free play; the Starter_Lab fetch with the `hf_water` fallback on failure
    - Design Component 18
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7, 20.8_

  - [ ]* 3.25 Write the property test for the boot decision
    - `src/sim/labBootChoice.test.js`
    - **Property 19: Boot chooses exactly one path**
    - **Validates: Requirements 20.9, 20.10**

  - [ ] 3.26 Author the first four Launch_Labs
    - `src/data/labs/make-water.qaslab.json`, `build-water.qaslab.json`, `snap-a-bond.qaslab.json`, `tritium-decay.qaslab.json` in Canonical_Form; `src/data/labs/labList.js` in launch order; capture their Thumbnails and Screenshots (`captureThumbs.js --shots`) and their Ratings_File records (`measureComplexity.js --only`)
    - The two Beam_Labs, "Turn iodine into xenon" and "Into the beam", are authored by tasks 3.43 and 3.44 and appended to `labList.js` there
    - Design Component 19 (labs 1–4)
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.6, 26.3_

  - [ ] 3.27 Build the Lab_Walkthrough_Test and confirm lab values
    - `scripts/labs/walkthrough.test.js`, `walkthroughKit.js`: solve every Built_in_Package by its own Show_Me against the vendored Wasm_Build through `createSimCore` on 4 seeds, each step within 3,600 frames, each lab under 18,000 frames; set the labs' "to confirm" values
    - Design Component 21
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.5, 21.5_

  - [ ] 3.30 Add the beam members to the Package_Schema and the Condition_Vocabulary
    - **Dependency.** This needs subatomic-expansion task group 15, through its checkpoint 16: the Beam_Target_Scene id, the Beam_Control's particle and energy preset keys, the Nuclide_Population mode key, and the scene-beam flag of its catalog entries. Before starting, confirm that group 15 has landed. If it has not, stop and ask the user.
    - `src/data/labs/experiment-package.v1.schema.json`: the `transmuted`, `placed`, `beam` and `analysis` leaves, the `beam` and `analysis` Demo_Actions, the Layer_Settings `beam` and `decayClock: "auto"`, `lab.bonus`, and the `beam` highlight key
    - `src/sim/labCondition.js`: the four leaves' parameter sets and limits (`fromZ`/`toZ` 1–118, `particle`, the mode keys), 15 leaf kinds in all
    - `src/sim/labConditionBeam.js` (new) and `src/sim/labConditionEval.js`: evaluate the four leaves from the Step_Baseline and the Lab_Observation (the ledger slice, the Placed_Atom slice, the Beam_Path distance by minimum image, the beam and analysis state)
    - Design Components 9, 10, 22
    - _Requirements: 11.1, 12.1, 12.2, 12.11, 12.12, 12.14, 12.15, 12.16, 12.17, 35.1, 36.1_

  - [ ] 3.31 Build the Transmutation_Ledger and extend the Lab_Observation
    - **Dependency.** As task 3.30: group 15's Beam_Control page state and Radiation_Analysis mode key.
    - `src/sim/labTransmute.js` (new, pure): `foldDelivery` over the Radiation_Delivery's Decay_Event and Capture_Event rows (page id ≥ 0, `z1 ≠ z0`), `reconcile` from the Snapshot compositions once the ledger is folded through the observation's frame, the epoch reset, and the 10,000 cap with `overflow`
    - `src/sim/labObserve.js`: add the Placed_Atom prefix and positions, the beam state and Beam_Path, the Radiation_Analysis state, and the ledger prefix and length; no Sim_Worker read and no kernel call
    - Design Component 11
    - _Requirements: 13.4, 13.7, 13.8, 13.9, 13.10_

  - [ ]* 3.32 Write the property test for the Transmutation_Ledger
    - `src/sim/labTransmute.test.js`: generated Z histories rendered as Snapshots and delivery rows, with dropped rows, late deliveries and epoch changes
    - **Property 24: The Transmutation_Ledger matches the atoms' Z histories**
    - **Validates: Requirements 13.8, 13.9, 13.10, 13.11**

  - [ ]* 3.33 Extend the condition-evaluation property test to the beam leaves
    - `src/sim/labConditionEval.test.js` (task 3.6): the generators and the reference interpreter cover `transmuted`, `placed`, `beam` and `analysis`, Placed_Atoms of every Z 1–118, Beam_Paths across periodic axes, and ledger prefixes; it stays one test
    - **Property 10: Condition evaluation matches the reference interpreter**
    - **Validates: Requirements 12.14, 12.15, 12.16, 12.17, 13.7, 33.3**

  - [ ] 3.34 Add the Bonus_Goal to the engine and the progress store
    - **Dependency.** As task 3.30, for the schema's `lab.bonus`; the reducer itself uses no group 15 code.
    - `src/sim/labEngineBonus.js` (new) and `src/sim/labEngine.js`: the latch against the Lab_Start_Baseline in `running`, `completing`, `summary` and `bonus`, `tryBonus`, the "Bonus done" effect and the progress write; the step logic unchanged
    - `src/sim/labProgress.js`: the per-lab `bonus` flag, false when absent
    - Design Components 12, 17
    - _Requirements: 36.1, 36.2, 36.3, 36.4, 36.8, 19.1_

  - [ ]* 3.35 Write the property test for the Bonus_Goal
    - `src/sim/labEngine.bonus.test.js`: the same lab with and without its Bonus_Goal over generated observation sequences
    - **Property 25: The Bonus_Goal latches on its own and never changes the steps**
    - **Validates: Requirements 36.1, 36.2, 36.3, 36.4, 36.9**

  - [ ]* 3.36 Extend the progress property test to the bonus flag
    - `src/sim/labProgress.test.js` (task 3.20): the generated states carry `bonus`; it stays one test
    - **Property 18: Progress round-trips through storage**
    - **Validates: Requirements 19.1, 36.8**

  - [ ] 3.37 Add the beam to the layer mapping, the Show_Me translation and the highlights
    - **Dependency.** As task 3.30: the Beam_Control's setter and Command builder. If group 15 does not export them as pure functions, expose them here with the Beam_Command unchanged byte for byte (design Component 1).
    - `src/sim/labLayers.js`: the `"auto"` Decay_Clock as the Decay_Speed_Control's Auto-mode page op, and the beam setting last, as the Beam_Control page op
    - `src/sim/labDemo.js`: the `beam` and `analysis` Demo_Actions through the Beam_Control and Radiation_Analysis paths, the missing-Beam_Control stop; `arm` and `place` keep the Place_Tool builder (`atomPlacer.js::placement` from canvas-first-ui task 41 on)
    - `src/sim/labHighlight.js`: the `beam` key's Reveal_Target (the on/off control, else the Toolbar_Item that opens the Beam_Control, then the usual chain); `labFace` leaves the Beam_Control enabled, which Property 17 already covers through the item list
    - Design Components 9, 14, 15
    - _Requirements: 1.1, 11.5, 16.1, 16.9, 35.2, 35.3, 35.4, 35.5, 35.6, 35.7, 35.8_

  - [ ]* 3.38 Extend the layer-mapping property test to the beam setting
    - `src/sim/labLayers.test.js` (task 3.9): generated Layer_Settings with `beam` and `"auto"`; it stays one test
    - **Property 9: Layer settings map to the fixed Command sequence**
    - **Validates: Requirements 1.1, 11.5, 35.2, 35.3**

  - [ ]* 3.39 Extend the Show_Me translation property test to the beam actions
    - `src/sim/labDemo.test.js` (task 3.16): `beam` and `analysis` actions, compared with the Beam_Control builder; elements outside the Page_Elements compared with the placer; it stays one test
    - **Property 16: Show Me translation is closed over existing Commands**
    - **Validates: Requirements 1.1, 16.9, 35.4, 35.5**

  - [ ] 3.40 Wire the Beam_Labs and the Bonus_Goal into the page
    - **Dependency.** As task 3.30: the Beam_Control, the Radiation_Analysis's Nuclide_Population mode and the Nucleus_View in the served page.
    - `src/pages/sandbox/sandboxLabBeam.js` (new): fold every Radiation_Delivery from `onTrackDelivery` into the ledger before the next poll; read the Beam_Control, Radiation_Analysis and Decay_Speed_Control state; record the Placed_Atom ids from the Place_Tool path
    - `src/pages/sandbox/sandboxLab.js`, `sandboxLabDemo.js`, `sandboxLabHighlight.js`: carry out the beam and Auto-mode ops at load and reset, the `beam` and `analysis` Demo_Actions, and the Beam_Control ring
    - `src/components/molecules/lab-coach/` and `lab-summary/`: the bonus line under the dots, the `bonus` status card, the summary's bonus row with Try the bonus, the "Bonus done" announcement
    - Design Components 11, 13, 14, 15, 16
    - _Requirements: 13.7, 35.2, 35.3, 35.6, 36.3, 36.5, 36.6, 36.7_

  - [ ]* 3.41 Write browser tests for the beam wiring and the bonus
    - `lab-beam.test.js`, `lab-bonus.test.js`: the Beam_Control shows the lab's state after a load and a reset; the ring finds the Beam_Control visible and hidden; a `beam` action with no Beam_Control stops the Show_Me; the bonus line, the summary row, Try the bonus and "Bonus done"
    - _Requirements: 35.2, 35.6, 35.8, 36.5, 36.6, 36.7_

  - [ ] 3.42 Extend the Lab_Walkthrough_Test for the Beam_Labs and the Bonus_Goal
    - **Dependency.** As task 3.30: the Beam_Target_Scene and the Beam_Command in the vendored Wasm_Build and the Sim_Worker core.
    - `scripts/labs/walkthroughBeam.js` (new) and `walkthroughKit.js`: the Placed_Atom ids, a Beam_Control stand-in with its own Command builder, the Radiation_Analysis mode, the ledger folded from each `core.snapshot()` delivery, and the Auto_Clock rule of `decaySpeedState.js` at most once per 60 frames
    - `scripts/labs/walkthrough.test.js`: evaluate a Bonus_Goal on every observation; play its Show_Me when it is not done at the last step; fail naming the lab, the seed and the Bonus_Goal; count its frames toward the 18,000
    - Design Component 21
    - _Requirements: 23.4, 23.6, 23.7, 21.5_

  - [ ] 3.43 Author "Turn iodine into xenon" on the Beam_Target_Scene
    - **Dependency.** As task 3.30 (group 15 through its checkpoint 16). Iodine is a Page_Element, so this lab does not need canvas-first-ui task 41. If the maintainer chose OD27's alternative, author the lab on `neutron_activation` with its four steps instead.
    - `src/data/labs/iodine-xenon.qaslab.json` in Canonical_Form with the six steps of design Component 19 (lab 5); append it fifth to `src/data/labs/labList.js`
    - Run the Lab_Walkthrough_Test to set the "to confirm" values (the Cross_Section_Scale, the fixed Decay_Clock for 5–20 s, the place points) on 4 seeds
    - Add its `thumbPlan.js` entry (Thumbnail after the `beam-on` Show_Me), capture its Thumbnail and Screenshots (`captureThumbs.js --shots --only=iodine-xenon`) and its Ratings_File record (`measureComplexity.js --only=iodine-xenon`)
    - Design Component 19 (lab 5), Component 6
    - _Requirements: 34.1, 34.2, 34.3, 34.4, 34.5, 34.6, 34.7, 34.8, 35.9, 21.1, 21.4, 21.5, 21.6_

  - [ ] 3.44 Author "Into the beam"
    - **Dependency.** This needs subatomic-expansion task group 15 (through its checkpoint 16) and canvas-first-ui task 41, whose 118-element Element_Palette places gold through Z_Placement. Before starting, confirm that both have landed. If either has not, stop and ask the user.
    - `src/data/labs/into-the-beam.qaslab.json` in Canonical_Form with the four steps, the Bonus_Goal "Make mercury-198" and the Lab_Summary of design Component 19 (lab 6); append it sixth to `src/data/labs/labList.js`, so the fifth lab's Next lab opens it
    - Run the Lab_Walkthrough_Test, with the Bonus_Goal, on 4 seeds within 18,000 frames, and set the "to confirm" values (the place point on the beam line, any Cross_Section_Scale)
    - Check the Lab_Summary's Coulomb_Barrier for ¹⁹⁷Au against `proton_barrier_kev` and name a Beam_Control proton preset above it, if group 15 offers one
    - Add its `thumbPlan.js` entry, capture its Thumbnail and Screenshots (`captureThumbs.js --shots --only=into-the-beam`) and its Ratings_File record (`measureComplexity.js --only=into-the-beam`)
    - Design Component 19 (lab 6), Component 6
    - _Requirements: 33.1, 33.2, 33.3, 33.4, 33.5, 33.6, 33.7, 33.8, 33.9, 33.10, 33.11, 35.9, 21.1, 21.2, 21.4, 21.5, 21.6_

  - [ ] 3.28 Wire the Lab_Engine into the page
    - `src/pages/sandbox/sandboxLab.js`: subscribe to the snapshot tick, `experiment-change` and `toolbar-action`; feed the engine one Lab_Observation per poll shared with `reactionRules.js`; carry out its effects (Commands, coach, Tool_Gate, chip, progress); the ≤ 150 ms throttle and the Nudge_Delay clock; fill the Experiment_Details step list, Restart lab, Exit guide and Reset progress
    - _Requirements: 3.3, 3.4, 11.7, 14.2, 14.9, 14.10, 15.7, 17.5_

  - [ ]* 3.29 Write browser tests for the lab run and completion
    - `lab-run.test.js`, `lab-summary.test.js`, `welcome-back.test.js`: a scripted run completes a lab, the Completion_Moment and summary show, Next lab/Replay work, the Welcome_Back_Card paths, the First_Visit flag
    - _Requirements: 18.1, 18.6, 20.3, 20.5, 20.6_

- [ ] 4. Checkpoint - Phase B: guided labs
  - Run `node scripts/test.js node` (including the Lab_Walkthrough_Test over all six Launch_Labs with the Bonus_Goal, and the `lab_water` sweep) and `node scripts/test.js browser`; both pass. Run `npm run check`: the Golden_Test and the Parity_Gates pass; the Start_Hash_Test passes with every pre-feature cell unchanged and only the new `lab_water` cells added by this feature (the Beam_Target_Scene's cells are subatomic-expansion group 15's)
  - Run the Lab_Engine micro-benchmark and confirm ≤ 2 ms per evaluation at 512 atoms, with the ledger fold and reconcile included
  - Run the Touch_Check at 390/768/1024/1280: the Starter_Lab opens on a First_Visit, the Lab_Coach keeps its gaps to the Toolbar, chip and Mode_Chip, Hint, Show_Me and Skip work on touch, the completion shows, and "Into the beam" runs through Show_Me with the Beam_Control ring found at each viewport; save frames to `.check/labs-4/`
  - Apply the File_Size_Gate to the changed files and decompose any over the limit; write the Size_Record of `src/data/labs/` and the new thumbnails
  - Commit and push in logical commits staging explicit paths, leave other specs' files unstaged, and stop for the maintainer. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 32.1, 32.2, 32.3, 32.4, 32.5, 32.6, 32.7, 32.8_

- [ ] 5. Phase C: Experiment packages
  - [ ] 5.1 Complete the Package_Schema media and the full validator
    - Add the data-URL media, the limits and the complexity block to `experiment-package.v1.schema.json`; `src/sim/labPackageCheck.js`, `src/sim/labPackageMedia.js`: the limits (file 1 MiB, JSON 64 KiB, thumbnail 60 KB, screenshot 200 KB, 1280×800, depth 12), the media signature and MIME checks (reject SVG), the build-scene-id check, the beam-scene check (a beam setting, `beam` leaf, `beam` action or Beam_Control highlight only on a scene with a scene beam), the single Bonus_Goal and its unique id, the 5-error cap, totality
    - Design Component 23
    - _Requirements: 24.4, 24.5, 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.7, 25.9, 36.1_

  - [ ]* 5.2 Write the property test for package validation
    - `src/sim/labPackageCheck.test.js`: every single invalid edit rejected with its path, including the beam-scene, Layer_Settings `beam` and Bonus_Goal edits; the schema rejects it too; totality over arbitrary strings
    - **Property 20: Package validation rejects every single invalid edit**
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 12.1, 12.2, 12.11, 12.12, 24.2, 24.3, 25.2, 25.3, 25.8, 25.9, 35.1, 36.1**

  - [ ]* 5.3 Write the schema-agreement and built-in package tests
    - `src/sim/labSchemaCheck.agreement.test.js`: the subset checker agrees with the committed schema on valid and invalid cases, and fails on a schema keyword it does not implement; `src/data/labs/labList.test.js`: every Built_in_Package is present, valid, in Canonical_Form, with its Thumbnail and Ratings_File record
    - _Requirements: 24.5, 26.4, 25.2_

  - [ ] 5.4 Build the Package_Codec
    - `src/sim/labPackageCodec.js`: `serialize` to Canonical_Form (schema key order, two-space indent, final newline) and `parse` (check then deep freeze); rewrite the Built_in_Packages through it so they are canonical
    - Design Component 24
    - _Requirements: 26.1, 26.3, 26.5_

  - [ ]* 5.5 Write the property test for the codec
    - `src/sim/labPackageCodec.test.js`
    - **Property 21: Canonical form round-trips**
    - **Validates: Requirements 26.1, 26.2**

  - [ ] 5.6 Build the Share_Link codec
    - `src/sim/labLink.js`: `#lab=` for a Built_in_Package, `#pkg=` base64url(deflate-raw(Canonical_Form without media)) with the Link_Limit, decode with the 256 KiB inflate cap and `checkPackage`; never throws
    - Design Component 24
    - _Requirements: 28.2, 28.3, 28.4, 28.6_

  - [ ]* 5.7 Write the property test for share links
    - `src/sim/labLink.test.js`
    - **Property 22: Share links round-trip and never throw**
    - **Validates: Requirements 28.3, 28.7, 28.8**

  - [ ] 5.8 Build the Import_Review dialog
    - `src/components/molecules/import-review/`: the package summary, author "not verified", the device-computed rating, Start/Free play/Cancel, modal focus and return, no Command before Start/Free play, the Imported section listing
    - Design Component 25
    - _Requirements: 29.1, 29.2, 29.3, 29.4, 29.5, 25.7_

  - [ ] 5.9 Wire export, import and share into the page
    - `src/pages/sandbox/sandboxLabShare.js`: Export (file with inlined media) and Copy link in the Experiment_Details; Import (file chooser and drop) in the Lab_Picker with the size pre-check; the Lab_Boot handles `#lab=`/`#pkg=` fragments before the First_Visit choice and clears the fragment with `history.replaceState`
    - Design Components 18, 24, 25
    - _Requirements: 27.1, 27.2, 27.3, 27.4, 27.5, 27.6, 28.1, 28.5, 28.6_

  - [ ]* 5.10 Write browser tests for import, export and share
    - `lab-share.test.js`, `import-review.test.js`: Export builds a canonical file, Import of a good and a bad file, the Import_Review sends no Command before Start, a `#lab=` and a `#pkg=` load path, an over-limit link offers Export
    - _Requirements: 27.1, 27.5, 27.6, 28.4, 28.5, 29.2_

  - [ ] 5.11 Record the authoring and inline-scene roadmap
    - Confirm the design's Component 26 captures the Authoring_Flow, the Inline_Scene options with a recommendation, and that the legacy JSON loader is CLI-only and the Wasm_Build loads by id only
    - _Requirements: 30.1, 30.2, 30.3_

- [ ] 6. Checkpoint - Phase C: packages, import, export, share
  - Run `node scripts/test.js node` and `node scripts/test.js browser`; both pass. Run `npm run check`: the Golden_Test, the Start_Hash_Test and the Parity_Gates pass unchanged (Phase C changes no kernel file)
  - Run the Touch_Check at 390/768/1024/1280: Import from a file and from a dropped file, the Import_Review, Export and Copy link, opening a `#lab=` and a `#pkg=` link; save frames to `.check/labs-6/`
  - Apply the File_Size_Gate to the changed files and decompose any over the limit; write the Size_Record
  - Commit and push in logical commits staging explicit paths, leave other specs' files unstaged, and stop for the maintainer. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 32.1, 32.2, 32.3, 32.4, 32.5, 32.6, 32.7, 32.8_

## Notes

- Tasks marked `*` are optional test sub-tasks and can be skipped for a faster path; core implementation sub-tasks are never optional.
- Each task references specific requirement sub-clauses; each property sub-task names its design Correctness Property and the requirements it validates.
- **Page-side guarantee.** Only task 3.14 touches the kernel, adding the `lab_water` `SceneDef`; checkpoints 4 and 6 re-prove the Golden_Test, the Start_Hash_Test (pre-feature cells unchanged, `lab_water` cells new) and the Parity_Gates. Every other task reads Snapshots (and, for the Beam_Labs, Radiation_Deliveries) and sends existing Commands or, through the Beam_Control, the Beam_Command (Requirement 1). The Beam_Target_Scene and the Beam_Command are subatomic-expansion's; no task here changes them.
- **File_Size_Gate.** Code 150 lines (`.js`/`.css`, not tests; `node scripts/spec.js code lines`), tests 300 (`node scripts/spec.js tests`), docs 500 (the clearstack docs check). During a task a file over its limit is a flag in the as-built notes; each checkpoint decomposes every changed file over its limit after the tests pass and before it commits. `node scripts/spec.js imports` runs for every task; no task runs `node scripts/spec.js all`.
- **Scripts and the server.** The Thumbnail_Script, the Complexity_Script and the Touch_Check use the development server on port 6342 as found; no task starts or stops it.
- **Open decisions.** The 28 open decisions (design "Open Decisions": OD1–OD7, OD10–OD30) have recommended defaults built in; checkpoint 2 stops for the maintainer to confirm them, including the beam-lab decisions OD26–OD30, before any Beam_Lab task starts. A change to a confirmed default is a follow-up task, not a rework of a completed one.
- **Cross-spec dependencies (tasks 3.30–3.44).** These tasks need subatomic-expansion task group 15, through its checkpoint 16: the Beam_Target_Scene, the Beam_Control, the frame-stamped Beam_Command with CLI_Harness parity, the Nuclide_Population mode of the Radiation_Analysis and the Nucleus_View. Task 3.44 ("Into the beam") also needs canvas-first-ui task 41, the 118-element Element_Palette routed through Z_Placement. Before starting task 3.30, and again before task 3.44, confirm that these have landed; if they have not, stop and ask the user. Group 15's scene id and names are not final: use them as landed, and record the names used in the design's as-built notes. The rest of Phase B (3.1–3.29) does not wait for them. Tasks 3.34–3.36 (the Bonus_Goal) use no group 15 code and may run earlier if the maintainer asks.
- **Phase D** (authoring and inline scenes) is recorded in design Component 26 with no task; task 5.11 only confirms that record.
- **Property numbering** runs 1–25, matching the design's Correctness Properties. Properties 1–8 are Phase A, 9–20 and 23–25 are Phase B, and 20–22 are Phase C (Property 20 is implemented in Phase C with the full validator, though the lab-only validator exists from Phase B). Tasks 3.33, 3.36, 3.38 and 3.39 extend the single tests of Properties 10, 18, 9 and 16 to the beam members; each property keeps one test.
- **Task order.** Tasks 3.30–3.44 are listed after 3.27, beside the Launch_Lab tasks, and numbered from 3.30 because 3.28 and 3.29 are taken. The graph runs them after 3.29 and before checkpoint 4, so the rest of Phase B never waits on the other specs.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["1.5", "1.6", "1.9"] },
    { "id": 3, "tasks": ["1.7", "1.10", "1.13"] },
    { "id": 4, "tasks": ["1.8", "1.11", "1.12", "1.14", "1.17"] },
    { "id": 5, "tasks": ["1.15", "1.18", "1.19", "1.20"] },
    { "id": 6, "tasks": ["1.16", "1.21", "1.22", "1.24"] },
    { "id": 7, "tasks": ["1.23", "1.25"] },
    { "id": 8, "tasks": ["1.26"] },
    { "id": 9, "tasks": ["2"] },
    { "id": 10, "tasks": ["3.1", "3.3", "3.14"] },
    { "id": 11, "tasks": ["3.2", "3.4", "3.8", "3.19"] },
    { "id": 12, "tasks": ["3.5", "3.9", "3.12", "3.17", "3.20"] },
    { "id": 13, "tasks": ["3.6", "3.7", "3.10", "3.13", "3.18"] },
    { "id": 14, "tasks": ["3.11", "3.15"] },
    { "id": 15, "tasks": ["3.16", "3.21", "3.23", "3.24"] },
    { "id": 16, "tasks": ["3.22", "3.25", "3.26"] },
    { "id": 17, "tasks": ["3.27", "3.28"] },
    { "id": 18, "tasks": ["3.29"] },
    { "id": 19, "tasks": ["3.30", "3.31", "3.34", "3.37"] },
    { "id": 20, "tasks": ["3.32", "3.33", "3.35", "3.36", "3.38", "3.39", "3.40", "3.42"] },
    { "id": 21, "tasks": ["3.41", "3.43"] },
    { "id": 22, "tasks": ["3.44"] },
    { "id": 23, "tasks": ["4"] },
    { "id": 24, "tasks": ["5.1", "5.4"] },
    { "id": 25, "tasks": ["5.2", "5.3", "5.5", "5.6"] },
    { "id": 26, "tasks": ["5.7", "5.8"] },
    { "id": 27, "tasks": ["5.9", "5.11"] },
    { "id": 28, "tasks": ["5.10"] },
    { "id": 29, "tasks": ["6"] }
  ]
}
```
