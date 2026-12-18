# Implementation Plan: Canvas-First UI

## Overview

The work runs in three phases, each ending with a checkpoint that stops for the maintainer:

1. **Phase 1 — shell, interaction, kernel commands** (tasks 1–12): the kernel Trap and Impulse input channels with determinism, parity, and replay tests; the canvas-first shell; the movable autohiding toolbar; three-state floating panels; the Selection model and kernel-owned Trap and Slingshot interaction; the Lab_Gallery; the Developer_Drawer; Lucide icons; accessibility; and the performance harness.
2. **Phase 1 follow-ups** (tasks 19–20, placed after checkpoint 13 and before Phase 2 because 14–18 are already used): the checkpoint 13 feedback (panel-state rework, mouse grab fix, selection regression fix, paused-display freeze, decomposition, commit and push) plus the hands-on-testing round — the Slingshot as a selectable tool with device-dependent defaults (19.5), the Force_Hand 1:1 mover with its damped Trap kernel channel (19.17), the extended trap-and-aim visualization (19.7), composite tool icons (19.18), the fullscreen toggle (19.9), and the toolbar overflow (19.19); closed by checkpoint 20.
3. **Phase 2 — 3D focal slab and orbital splats** (tasks 14–15).
4. **Phase 2 follow-ups — orbital rendering rework** (tasks 21–22, placed after checkpoint 16 and before Phase 3 because 19–20 are used): the checkpoint 16 feedback, replacing the grainy Monte Carlo orbital point clouds with committed fitted-Gaussian splats in two Cloud_Modes (Orbitals default, Density), the atom circles removed while the clouds are on; closed by checkpoint 22.
5. **Phase 2 follow-ups — orbital visual clarity** (tasks 23–24, placed after checkpoint 22 and before Phase 3): the checkpoint 22 feedback — teardrop lobe silhouettes drawn from each lobe's full fitted mixture and shaded as a surface, visible and comparable diffuse clouds, +/− contrast and colour, nucleus markers, labels and a 3D orientation gizmo, and a third Combined Cloud_Mode (density backdrop under the lobe silhouettes) made the default; closed by checkpoint 24.
6. **Phase 2 follow-ups — textbook lobe style** (task 25, placed after checkpoint 24 and before Phase 3, numbered 25 because 19–24 are used): the checkpoint 24 feedback — a Lobe_Style setting the user chooses between, the faithful measured |ψ|² egg lobes (today's default) and the classic textbook teardrop drawn from the angular part times an ⟨r⟩-peaked radial envelope, in Orbitals and Combined modes, with a drawer switch, persistence, both renderers, the Orbital_Gallery variant, and optional tests.
7. **Phase 3 — audio** (task 17): the Audio_Engine, reworked around the checkpoint 24 anti-cacophony design — a master bus with a limiter and a voice budget (17.1), event extraction and aggregation with consonance from Snapshots (17.2), a temperature-coupled ambient bed (17.3), spatial/focus attenuation (17.4), the mixer UI and toolbar toggle wiring (17.5), and a WAV feedback renderer (17.6); closed by checkpoint 18, which stopped for a maintainer listening review.
8. **Phase 3 follow-up — audio tone rework** (task 26, placed after checkpoint 18, numbered 26 because 17–25 are used): the checkpoint 18 listening feedback — keep the bond notes exactly, replace the broadband-noise ambient bed with a tonal Element_Chord pad and the aggregation grain with a tonal strum, pattern each element's voice after its periodic-table position (the Element_Note, superseding Requirement 23.2's pitch source and Requirement 23.9's noise texture), make collision clicks need a Contact_Partner on their own four-voice budget and fix the minimum-image bond midpoint, add a Soft_Start so audio starts off, unmuted, and faded in with no load/reset burst, and give every sound source its own Audio_Mixer channel with meters, a Reset mix, and a migration from the four faders (26.6); closed by the final checkpoint 27, which tidies up the changes, does a tablet touch check, commits, and stops for a maintainer listening review and the larger tablet testing. Task 26 reads Snapshots only and changes no kernel file.
9. **Tablet round 1 follow-ups** (tasks 28–33, placed after checkpoint 27, numbered 28 onward because 1–27 are used): the first hands-on tablet feedback — touch gesture arbitration so interacting, editing, and looking around stop fighting (28.1), a world-anchored adaptive grid and a scale ruler (28.2), periodic-stage clarity and cost with ghost fade/cull, an aspect-ratio-aware Zoom_Fit recomputed on every canvas change, and a zoom-out rubber-band (28.3, 28.4), scene editing on touch with a Place_Tool, an Erase_Tool, and a Mode_Chip in the Build context (30), toolbar labels and discoverability with the Explore/Push-pull/Build Interaction_Contexts, the Explore_Tool, the Tool_Chip on the autohidden handle, and the overflow-close fix (29.1), the header collapsed into a Brand_Button (29.2), clearer floating-panel affordances and a Panels_Menu (29.3), renderer consistency with a Renderer_Readout, a disabled/explanatory cloud toggle, and Canvas_LOD (31), and audio follow-ups remembering the enable and adding a Tool_Channel (32); closed by checkpoint 33 (tablet round 2), which runs the tests, the Golden/parity byte-identical checks, the check-only spec scopes, the perf budgets and ghost-cull measurement, a Playwright touch check, and the commit, then stops for the maintainer's next tablet round. Tasks 28–32 read Snapshots and the existing input channels only and change no kernel file.
10. **Tablet round 2 follow-ups** (tasks 34–35, placed after checkpoint 33): the maintainer's round 2 feedback. Task 34.1 retires the legacy Spawn_Popover and its Periodic_Picker. The Place_Tool with its Element_Palette becomes the only spawn control, the palette alone holds the armed element and charge, and "+ Spawn" moves into the palette as the Centre_Place. Checkpoint 35 runs the tests, the Golden/parity byte-identical checks, the File_Size_Gate on the changed files, and a short live check, then commits. Task 34 changes no kernel file. The round also moves the file-size rule to the checkpoints (Requirement 19.9–19.14; see Notes).
11. **Tablet round 2 follow-up** (tasks 36–37, placed after checkpoint 35): the maintainer's checkpoint 35 feedback.
    - Task 36.1 adds the Startup_Loader. It is inline in `src/index.html`, the only visible content until Page_Ready, and it reports the Boot_Stages. On a failure or timeout it shows a Retry, and it fixes the start-up flash that design §38 traces to the Tailwind runtime and the light-DOM custom elements.
    - Task 36.2 excludes `.check/` from the File_Size_Gate.
    - Checkpoint 37 runs the tests, the Golden/parity byte-identical checks, and the File_Size_Gate, then a throttled live capture with a forced-failure run, then commits.
    - Task 36 changes no kernel file. The Centre_Place of task 34 is confirmed as built.
12. **Tablet round 3** (tasks 38–42, placed after checkpoint 37): the maintainer's round 3 feedback, after subatomic-expansion added the Radiation context, the 118 Element_Display_Records, the Composition_Clouds, and the Subatomic_Layer.
    - Task 38 replaces the flat row and its "more" menu with eight accordion Toolbar_Groups and a Group_Layout, and fills the View and Sound groups: the 2D/3D Projection_Toggle moved from the Developer_Drawer, the Lobe_Style control, the Chamber view (renamed from "Tracks"), Fit_View, and a Mixer_Shortcut.
    - Task 39 diagnoses and fixes the iron orbital flicker, a rendering artefact and not a superposition, and adds the Subatomic_Switch to the Radiation group and the Inspector's Composition_Section.
    - Task 40 adds the Orbital_Colour setting, with Element_Colour, the element's hue at a light and a dark tone, as the default.
    - Task 41 puts all 118 elements in the Element_Palette. The 16 page elements keep `addAtom`, and the other 102 place through subatomic-expansion's Z_Placement (`addAtomZ`) with their Placement_Defaults. Both come from subatomic-expansion tasks 13.3 and 13.7, a dependency of this spec.
    - Checkpoint 42 (Tablet round 3) runs the tests, the Golden/start-hash/parity checks with the new `addAtom` cases, the File_Size_Gate, the perf harness, and a Playwright touch check at 390, 768, 1024, and 1280 px, then commits and stops for the maintainer.
    - This spec edits no Physics_Kernel file in tasks 38–41.

Languages follow the design: Rust in `wasm-kernel/` (tests with `proptest`) and JavaScript ES modules in `src/` and `scripts/` (node tests with `node --test` + `fast-check`, component tests with web-test-runner). Every JS and CSS file added or changed meets the File_Size_Gate at each checkpoint: the check-only `node scripts/spec.js code lines`, `tests`, and `imports` scopes and the docs line check (≤ 150 lines per code file, ≤ 300 per test file, ≤ 500 per document; `#` import aliases; worker-scope files use relative imports; see Notes). No task runs `node scripts/spec.js all`. Tests run through `node scripts/test.js node|browser` and `npm run check`. The development server on `http://localhost:6342` is never started or stopped.

**Parked physics.** The only kernel changes are the Trap and Impulse input channels and the External_Work observable. With no input, every trajectory, the Golden_Test, and the start-of-feature state hashes stay byte-identical. Task 5 proves this before any UI work builds on it. Among the Phase 1 follow-ups only task 19.17 touches the kernel: it adds an optional damping coefficient and target velocity to the Trap channel (`traps.rs`, `commands.rs`, `lib.rs`), which is additive — with no damping input the force, trajectory, Golden_Test, and start-of-feature hashes stay byte-identical, re-proved by task 19.20. The other follow-ups change no kernel file; the paused-frame fix (19.13) and the aim pause (19.5) use the existing pause command path.

**Check-only spec scopes.** Phase 1 follow-up tasks check the file rules through `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports` only. No task runs `node scripts/spec.js all`, which rewrites files across the repository.

Tasks marked with `*` are optional test sub-tasks. Core implementation sub-tasks are never optional.

## Tasks

- [x] 1. Kernel: Trap and Impulse input channels
  - [x] 1.1 Add Trap state and the `traps.rs` module
    - Add `MAX_TRAPS`, `MAX_TRAP_MEMBERS`, `TRAP_STRIDE`, and the `traps`, `trap_members`, `n_traps`, `ext_work` fields to `State` (`types.rs`), all zeroed at `State::new`, scene load, and clear
    - New `wasm-kernel/src/physics/traps.rs`: `set_trap`, `set_group_trap`, `clear_trap`, `apply_traps` (single: capped spring `clamp(-k·(x-target), cap)`; group: capped CoM spring distributed as `m_i·a` for uniform acceleration); accumulate `ext_work` as `F·dx`
    - Call `apply_traps` in `baoab_substeps` before each force call; keep trapped atoms in the B, A, O steps so they jitter and are thermostatted; add `OBS_EXT_WORK` to the kernel Observables and write it in `update_obs`
    - With no active trap, the force accumulators and trajectory are unchanged
    - _Requirements: 6.2, 6.3, 6.4, 6.7, 10.1, 10.3, 12.1, 12.2_

  - [ ]* 1.2 Property test: trap force cap (`wasm-kernel/tests/traps.rs`)
    - **Property 3: Trap force is the capped spring force**
    - **Validates: Requirements 6.2, 7.1, 7.2**

  - [ ]* 1.3 Property test: releasing a trap preserves the atom's state
    - **Property 4: Releasing a Trap preserves the atom's state**
    - **Validates: Requirements 6.4**

  - [ ]* 1.4 Property test: mass-weighted group-trap distribution
    - **Property 5: The molecule Trap distributes force without internal stress**
    - **Validates: Requirements 6.7**

  - [ ]* 1.5 Property test: External_Work neutrality
    - **Property 6: External_Work is zero without input, resets on load, and is hash-neutral**
    - **Validates: Requirements 10.1, 10.3**

  - [ ]* 1.6 Unit tests: set/clear behaviour and emergent outcomes
    - Trapped atom relaxes toward the bath and keeps a non-zero velocity (not pinned); two opposing single traps on a diatomic increase its bond length; an AFM-cap trap pulling an atom past the rupture force emits a break event
    - _Requirements: 6.3, 6.5, 6.6, 7.4_

- [x] 2. Kernel: Wasm exports and snapshot plumbing
  - [x] 2.1 Add `wasm_set_trap`, `wasm_set_group_trap`, `wasm_clear_trap` exports in `lib.rs` (wasm32), resetting traps on `wasm_init`, scene load, and clear
    - _Requirements: 12.1, 12.2_

  - [x] 2.2 Carry External_Work to the browser
    - Grow `OBS_LEN` in `src/sim/simProtocolLayout.js` to include `OBS_EXT_WORK`; read it in the Observables view and expose it through `wasmObs`
    - _Requirements: 10.1, 10.2_

- [x] 3. Kernel: CLI Commands_File trap and impulse replay
  - [x] 3.1 Extend `wasm-kernel/src/bin/qas_sim/commands.rs` with `Trap` (single `slot` and group `slots`) and `Impulse` variants in the `Command` enum, `parse`, and `apply`
    - _Requirements: 12.6_

  - [ ]* 3.2 Unit tests: parse and apply of `trap` (slot and slots) and `impulse`; malformed entries rejected; replace the former "rejects `drag`" assertion with "accepts `trap`/`impulse`, rejects malformed"
    - _Requirements: 12.6_

- [x] 4. Command_Channel: trap handler and page bridge
  - [x] 4.1 Add the `trap` handler to `src/sim/simCoreControlCmds.js` (single by `id`, group by `ids`, mapping ids → slots); confirm `impulse` and the frame-stamped `submit`/`applyDue` path carry both
    - _Requirements: 12.3, 12.4, 12.5_

  - [x] 4.2 Add `wasmSetTrap` (single and group) and `wasmClearTrap` to `src/sim/wasmBridgeCommands.js`; `wasmAddImpulse` already exists
    - _Requirements: 12.3, 12.4_

  - [ ]* 4.3 Node test: `trap` and `impulse` commands map ids → slots and apply at the stamped frame boundary
    - _Requirements: 12.3, 12.5_

- [x] 5. Determinism, parity, and replay
  - [ ]* 5.1 Run the start-of-feature regression and confirm no cell differs (no `allowed_changes` needed, physics unchanged)
    - **Property 1: No-input determinism matches the start of this feature**
    - **Validates: Requirements 13.1, 13.2, 13.3**

  - [x] 5.2 Extend the `scripts/parity/` case generator to emit Trap and Impulse Commands (CLI by slot, worker by id) from one case
    - _Requirements: 13.4, 13.5_

  - [ ]* 5.3 Parity property test: CLI, Wasm, and Worker final state hashes are equal under random trap+impulse command files
    - **Property 2: CLI, Wasm, and Worker agree under trap and impulse commands**
    - **Validates: Requirements 12.5, 13.4, 13.5, 13.6**

  - [ ]* 5.4 Replay test: one recorded session of trap+impulse Commands replays bit-for-bit in the CLI_Harness and the Sim_Worker
    - **Validates: Requirements 13.6**

- [x] 6. Checkpoint - Kernel input channels, parity, and replay
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Shared UI infrastructure
  - [x] 7.1 `src/utils/uiPersist.js`: namespaced local-storage get/set with a safe fallback on absent or corrupt storage
    - _Requirements: 2.6, 3.6_

  - [x] 7.2 Extend `ICON_MAP` in `scripts/build-icons.js` with the Lucide glyphs the toolbar and tools need and regenerate `src/icons.json`
    - _Requirements: 16.1, 16.2_

  - [ ]* 7.3 Node test: every icon name used by the UI resolves in `icons.json`; `uiPersist` round-trips and falls back on corrupt or absent storage
    - _Requirements: 16.2, 2.6, 3.6_

- [x] 8. Interaction logic: selection, tools, gestures
  - [x] 8.1 `src/pages/sandbox/sandboxFieldSelect.js`: pure `nextSelection(current, pick)` implementing the Selection model
    - _Requirements: 5.1, 5.2, 5.3_

  - [ ]* 8.2 Property test: Selection transitions over random molecule graphs and taps
    - **Property 8: The Selection transition follows the model**
    - **Validates: Requirements 5.1, 5.2, 5.3**

  - [x] 8.3 `src/sim/trapTool.js`: Tool registry (Optical_Tweezer default, AFM_Tip) with Force_Caps; `grabAtom`, `grabMolecule` (group trap with the molecule's ids), `releaseTrap`, sending `trap` Commands
    - _Requirements: 4.3, 4.4, 6.1, 6.7, 7.1, 7.2_

  - [x] 8.4 Update `src/pages/sandbox/sandboxFieldUnits.js` with the Finger_Speed_Map and the Speed_Cap clamp
    - _Requirements: 11.2, 11.3_

  - [ ]* 8.5 Property test: gesture-injected velocity clamp and monotonicity
    - **Property 7: Gesture-injected velocity stays within the Speed_Cap**
    - **Validates: Requirements 11.2, 11.3**

  - [x] 8.6 Rewrite `src/pages/sandbox/sandboxFieldPointer.js`: pick atom vs empty space on pointerdown; per-pointer trap map for multitouch; tap-select, drag-trap, long-press-slingshot routing
    - _Requirements: 5.1, 5.2, 5.3, 6.1, 6.5, 6.8, 9.4, 9.5_

  - [x] 8.7 `src/pages/sandbox/sandboxFieldCamera.js`: empty-space pan and pinch-zoom writing view settings only (no Commands)
    - _Requirements: 9.1, 9.2, 9.5, 22.1_

  - [x] 8.8 Update `src/pages/sandbox/sandboxFieldAim.js`: Slingshot sends `impulse`, shows Kick_Energy in kJ/mol, slows and restores the time scale
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 10.2_

  - [ ]* 8.9 Unit tests: pointer routing (atom → trap, empty → camera, long-press → slingshot), slingshot slowmo/impulse/restore, molecule grab sends group ids
    - _Requirements: 6.1, 6.5, 8.5, 9.4, 9.5_

- [x] 9. Canvas-first shell and chrome
  - [x] 9.1 Rework `src/index.html`: canvas as the primary surface, remove the Antigravity Spec button, its modal, and the Gaussian Splat PoC badge; add mount containers for the toolbar, panels, and drawer
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x] 9.2 `app-toolbar` organism: movable, autohiding, reappearing bar rendering the Default_Tools and the active-tool indicator with Icon_Set icons; position and autohide persisted; Reduced_Motion disables the transition; 44 px targets, keyboard operable, accessible names
    - _Requirements: 1.2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 4.1, 4.3, 4.4, 4.5, 16.1, 16.3, 17.1, 17.2, 17.3, 17.5_

  - [x] 9.3 `floating-panel` molecule: three Panel_States with the pure `nextPanelState(s)` helper, drag, and persistence
    - _Requirements: 3.1, 3.3, 3.4, 3.5, 3.6_

  - [ ]* 9.4 Property test: Panel_State cycle
    - **Property 9: Panel_State cycles through its three states**
    - **Validates: Requirements 3.2**

  - [x] 9.5 Move the Inspector, reaction log, and species list into default-view Floating_Panels (molecule and atom shown together) and add the Energy_Readout panel reading External_Work from the Snapshot
    - _Requirements: 5.4, 10.2, 10.4, 15.2_

  - [x] 9.6 `developer-drawer`: mount `physics-controls`, `thermo-plot`, the quark and Morse canvases, and the preset selector; move the `#physicsPanel` mount out of `sandbox-view.js`; default to collapsed
    - _Requirements: 15.1, 15.3, 15.4, 15.5_

  - [ ]* 9.7 Component tests: shell (Antigravity button and badge absent), toolbar move/autohide/persist/keyboard/target-size/reduced-motion, panel states/drag/persist, drawer contents vs default keep-set, tool selection, audio off by default
    - _Requirements: 1.1, 1.3, 1.4, 2.1, 2.2, 2.3, 2.6, 3.1, 3.3, 3.5, 4.1, 4.2, 15.1, 15.2, 17.1, 17.2, 17.3, 17.4, 17.5_

- [x] 10. Lab_Gallery
  - [x] 10.1 Add the display-only `layman` and `category` fields to the entries in `src/data/experimentCatalog*.js`
    - _Requirements: 14.1, 14.2_

  - [x] 10.2 `src/sim/labGallery*.js` plus a component: a full-canvas, category-grouped card gallery (Layman_Title, formula, `app-icon`) with search and tag filters; selecting a card loads the scene by id; replace the dropdown Lab drawer opener
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5_

  - [ ]* 10.3 Component tests: category grouping, Layman_Title plus formula, search and tag filter, select loads the scene, every catalog id listed
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5_

- [x] 11. Wire Phase 1 together
  - [x] 11.1 Update `src/pages/sandbox/sandbox-view.js` and `sandboxEvents*.js` to mount the toolbar, panels, drawer, and gallery, bind the new pointer and camera handlers, retire the UI's position-pin drag path, and feed the Energy_Readout from Snapshots
    - _Requirements: 1.1, 1.2, 1.5, 6.8, 10.2, 10.4, 15.4_

  - [ ]* 11.2 Browser smoke test: boot the sandbox, grab an atom (a `trap` Command is sent), fire a Slingshot (an `impulse` Command is sent), open the Lab_Gallery and the Developer_Drawer, and assert no console errors
    - _Requirements: 1.1, 6.1, 8.5, 14.4, 15.4_

- [x] 12. Performance harness and budgets
  - [x] 12.1 Extend `scripts/perf/simFps.js` to report render frames per second for the ~200- and ~400-atom reference scenes, the simulation isolation under a slowed renderer, and the interaction latency, each against its Performance_Budget, and record the Reference_Device
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6_

- [x] 13. Checkpoint - Canvas-first shell, interaction, gallery, drawer, and budgets
  - Ensure all tests pass, ask the user if questions arise.

- [x] 19. Phase 1 follow-ups (checkpoint 13 feedback)
  - [x] 19.1 Panel state model rework
    - Change the Panel_States to `bar` → `window` → `docked` → `bar` in `src/utils/panelState.js`: `PANEL_STATES`, `DEFAULT_PANEL_STATE` (`bar`), `nextPanelState`, and a `migratePanelState` that maps `collapsed → bar` and `tall → window` and is idempotent; migrate on read in `loadPanel` and persist dock side and window height in the `ui.panel.<id>` record
    - `bar` is the minimum (Panel_Header only, the old icon-only `collapsed` removed); `window` fits content up to 40 % of the panel layer height (drop `--fp-tall-height`); `docked` pins to the nearer left or right edge full-height below the Toolbar; make the whole Panel_Header the drag handle except its buttons; add an optional window resize grip if cheap
    - Rework `floating-panel.js`, `floatingPanelDrag.js`, `floatingPanelSlot.js`, and `floating-panel.css` for the new states and header drag; smaller default panel heights; update `src/index.html` default panel states if needed
    - Add a Hide_All_Toggle: pure `hideAllPanels`/`showAllPanels` helpers in `src/pages/sandbox/sandboxPanels.js`, a Toolbar `panels` toggle (`eye`/`eye-off`) in `src/utils/toolbarItems.js` and `src/utils/uiIcons.js`, and an `H`-key binding that ignores text fields; closes and reopens the Developer_Drawer
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16_

  - [ ]* 19.2 Update `nextPanelState`, migration, and panel tests
    - **Property 9: Panel_State cycles through its three states**
    - **Property 11: Panel record round trip and migration idempotence**
    - **Property 12: Hide-all then show-all restores every panel**
    - Update `src/utils/panelState.test.js`, `floating-panel.test.js`, `default-panels.test.js`, `default-panels-fit.test.js`, and add `sandboxPanels.test.js`; remove the retired `collapsed`/`tall` assertions
    - **Validates: Requirements 3.1, 3.2, 3.6, 3.13, 3.14, 3.15**

  - [x] 19.3 Diagnose and fix grab tools having little or no effect with a mouse on desktop
    - Reproduce the mouse-vs-touch gap and find the cause among: mouse `pointermove` not reaching the router (pointer capture lost, a `pointer-events: auto` overlay in `#panelLayer`/`#drawerMount`/`#toolbarMount`, or the Toolbar autohide reveal zone), the trap target transform (`pointerToWorld` through `lastView().xf`), `k`/`cap` too weak for mouse drag speed, pointer capture, or `preventDefault` ordering; record the finding in the task notes and the design Force_Cap table if a cap changes (keep the tweezer in the piconewton range, Req 7.1)
    - Make the canvas, panel, and Toolbar pointer handling use the Pointer_Events_API uniformly in `sandboxFieldPointer.js` and the router/binding: set `touch-action: none` on `#simCanvas`, no `mouse*`/`touch*` listeners, and no branch on `pointerType` except the mouse secondary-button Slingshot
    - _Finding:_ the input path has no mouse-only defect. In headless Chromium (1024×768, 768×1024, 1440×900 at 2×) the same drag by mouse and by touch gets the same pointer events and capture, posts the same `trap` Commands (same count, last target equal to `pointerToWorld` of the pointer), and moves the molecule the same at the same pace; no overlay or Toolbar reveal zone takes the moves, and a Toolbar click selects the pointer's Tool (`.check/cfui-19.3/diagnose*.out`, `live.out`). Hypotheses 1, 2, and 4 are ruled out. Hypothesis 3 holds in a refined form: a Trap moves the trapped atom or molecule at most at the capped drift speed F_cap/(m·γ), which does not depend on k. For one water at γ = 0.05 fs⁻¹ and 1× (90 fs per wall second) that is 3 pm/s for the tweezer, well inside the ~65 pm thermal wander over 4 s, and 150 pm/s for the AFM_Tip (`tune.out`). A quick drag (400 pm in 0.4 s, released at once) moves the water ~32 pm with the AFM_Tip and under 1 pm with the tweezer; held for 3–4 s, the AFM_Tip arrives. Mouse drags are shorter and faster than finger drags, so the gap is gesture duration, not input type. No Force_Cap changed (design "Force_Cap values"). The code change is `touch-action: none` set on `#simCanvas` by the binding; the regression test is `sandboxFieldPointerType.test.js`. Also seen: a press that reaches the 8 px drag threshold after the 500 ms long-press time (a still mouse, or a main-thread stall) becomes a Slingshot aim instead of a Trap (`live-longpress.out`), which task 19.5's Long_Press_Slop must keep in mind
    - _Requirements: 6.1, 6.2, 6.5, 6.8, 6.9, 6.10, 7.1_

  - [ ]* 19.4 Regression test: pointer-type invariance of grab
    - **Property 13: Pointer input type does not change the Commands**
    - Replay a recorded drag path as mouse, pen, and touch through the binding and assert identical Trap Commands; assert the binding registers only `pointer*`/`wheel`/`contextmenu`
    - **Validates: Requirements 6.9, 6.10**

  - [x] 19.5 Slingshot as a selectable tool and device-dependent default
    - Make the Slingshot a selectable Tool (`ui.tool = 'slingshot'`, `kind: 'tool'` in `toolbarItems.js`, replacing the hint): while it is active a drag on an atom aims at once; add a mouse secondary-button drag to aim under any Tool and suppress the canvas `contextmenu`; fix the long press for mouse and touch with a `Long_Press_Slop` in `sandboxFieldGesture.js`
    - Add a device-dependent default Tool: a pure `deviceDefaultTool(matchMediaFn)` (new `src/pages/sandbox/sandboxFieldTool.js`) returning `slingshot` when `matchMedia('(pointer: fine)')` matches (desktop) and `hand` otherwise (touch/tablet); seed the active Tool from it at boot only when no `ui.tool` is persisted, a persisted Tool overriding it; keep selection device-level, not a per-event `pointerType` branch, so the router stays uniform under the Pointer_Events_API
    - Fix the task 19.3 accident: a still press that crosses the 8 px drag threshold after the 500 ms long-press time must resolve to a Trap, not become a Slingshot aim; once a press has resolved to a Trap it is never promoted to an aim
    - Change `sandboxFieldAimTime.js` from slowing to pausing (the aim pause stays): `pauseForAim` saves `{ paused, speed, timeScale }` once and sends `wasmSetPaused(true)`; `restoreAfterAim` sends the saved speed then the saved paused flag; in `sandboxFieldAim.js` send the `impulse` Commands before restoring on release
    - Update `sandboxFieldRoute.js`/`sandboxFieldPointer.js` entry rules and the Req 8 and Req 28 design notes
    - _Requirements: 4.4, 8.1, 8.2, 8.3, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 28.1, 28.2, 28.3, 28.4, 28.5, 28.6, 28.7_

  - [ ]* 19.6 Tests: Slingshot entry, device default, and aim-pause round trip
    - **Property 16: The aim pause restores the prior run state**
    - **Property 18: The device default follows the primary pointer**
    - Router tests for Slingshot-active drag-to-aim, Force_Hand-active drag-to-trap, secondary-button aim, and long press within/beyond the slop; a regression that a still press crossing the drag threshold after the long-press time resolves to a Trap, not an aim; `sandboxFieldTool.test.js` for `deviceDefaultTool` over fake `matchMedia` and persisted `ui.tool`; `sandboxFieldAimTime.test.js` for pause/restore with impulse-before-restore ordering
    - **Validates: Requirements 8.2, 8.6, 8.7, 8.8, 8.9, 8.10, 28.1, 28.2, 28.3, 28.4, 28.6**

  - [x] 19.7 Trap and aim visualization for every grab tool and the Slingshot
    - Add `heldTraps()` to `trapTool.js` returning `{ trapId, toolId, ids, k, cap, target, workAtGrab }` (carrying `c` and the target velocity for the Force_Hand); add a view-only `src/sim/rendererTrap.js` pass drawing, per held Trap, a Tether from the trapped atom or the molecule's mass-weighted centre of mass to the target, through the drawn view's transform so it shows in the 2D and 3D views; call it from `renderer.js` after atoms and before the aim arrow
    - Cover every grab Tool (Optical_Tweezer, AFM_Tip, Force_Hand) and the Slingshot aim; colour by Tool, thickness and glow by `|F|/cap` (max at the cap), the force computed with the kernel's damped formula; add a force-field hint (an animated field ring or lines scaled by `|F|/cap`) around the grab point via a pure `fieldHintStyle(f, toolId)`; give the Force_Hand a distinct "impossible force" style
    - A small readout of the current force (pN below 1 nN, nN at or above) and the work added (ΔW in kJ/mol, counting damping work) via pure `tetherStyle`/`formatTrapReadout`; keep the Tether, hint, and readouts legible at the 768 px tablet and 1024 px desktop sizes; send no Command
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.7, 24.8, 24.9, 24.10, 24.11, 24.12_

  - [ ]* 19.8 Property test: Tether and field-hint model
    - **Property 14: Tether geometry, colour, and force scaling**
    - Cover the anchor (atom vs mass-weighted CoM), the `|F|/cap` fraction in [0, 1] with the damped force, the non-decreasing width, glow, and `fieldHintStyle` scale maxing at the cap, and the Tool-only colour including the distinct Force_Hand "impossible force" style; plus a `formatTrapReadout` unit test for the pN/nN split and ΔW
    - **Validates: Requirements 24.1, 24.2, 24.3, 24.4, 24.10, 24.11**

  - [x] 19.9 Fullscreen toggle on the toolbar
    - Add a pure `fullscreenApi(doc)` wrapper over the Fullscreen API with the WebKit-prefixed fallback for iPadOS Safari; add a Toolbar `fullscreen` toggle in `toolbarItems.js`/`uiIcons.js` (`maximize`/`minimize`), hidden when unsupported, keyboard accessible, targeting `document.documentElement`
    - Mirror the state on `fullscreenchange`/`webkitfullscreenchange` and resize the canvas within one animation frame via the existing `resizeCanvases`; update the icon and accessible name; add the Lucide glyphs to `scripts/build-icons.js` and regenerate `src/icons.json`
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.7, 25.8, 25.9_

  - [ ]* 19.10 Tests: fullscreen API wrapper and toolbar face
    - Unit test `fullscreenApi` over a fake document with the standard API, only the prefixed API, and neither; toolbar test for the icon and accessible-name swap on change and keyboard activation
    - _Requirements: 25.1, 25.2, 25.5, 25.6, 25.7, 25.8_

  - [x] 19.11 Fix the selection regression
    - Diagnose why a tap selects but neither the canvas highlight nor the Inspector shows it (the 9.5 `updateInspectorUI` change, the selection highlight renderer reading old fields in `rendererOverlay.js`/`sandboxEventsField.js`, or the 11.1 transform change in pick/highlight); record the cause
    - Restore the highlight for molecule-plus-marked-atom and single-atom selections through the drawn view's transform, and the Inspector update within one frame
    - _Finding:_ the pointer path and the Inspector are not the cause. Driven headlessly (1024×768 mouse, 768×1024 touch; Slingshot, Force_Hand, Optical_Tweezer, AFM_Tip), a tap stays a press until release and reaches `nextSelection` under every Tool, and `selection.set` re-renders the Inspector in the same task as the `pointerup`. Three causes were found. (1) The single-atom ring was drawn inside `drawAtom` with a radius built from `atom.electrons`, which Sim_Worker snapshot atoms do not carry (`wasmBridgeEntities.js`), so the radius was NaN and `arc` drew nothing (Req 5.8). (2) Nothing marked the marked atom of a molecule Selection (Req 5.7). (3) `wasmLoadScene` preselected the first non-Ar atom, so every scene opened with a single-atom Selection the user never made, and a tap on that atom left the Selection unchanged: no hull, no visible ring, the same Inspector text. The hull itself was correct, drawn at the view atoms' screen points. Fix: a new selection pass `src/sim/rendererSelection.js` (after the atom pass) draws the hull, a solid ring on the marked atom, and a dashed ring around a single atom, centred on the drawn view atom (`_sx`/`_sy` through `view.xf`, plus `drawAtom`'s parallax) with finite radii, and records the frame in `lastDrawnSelection()`; the ring left `drawAtom`; a scene load now empties the Selection. Tests: `src/sim/rendererSelection.test.js` (2D and 3D, zoom and pan) and `src/components/molecules/floating-panel/selection-tap.test.js` (real Wasm, Playwright taps under the Slingshot and the Force_Hand). Live check: `.check/cfui-19.11/live.mjs`, 108 checks pass
    - _Requirements: 5.1, 5.2, 5.4, 5.7, 5.8, 5.9_

  - [ ]* 19.12 Browser test: tap selects, highlights, and updates the Inspector
    - Tap an atom and assert the molecule Selection with the atom marked, the highlight pass ran for those ids, and the Inspector shows the molecule and the marked atom; a second tap narrows to the atom
    - _Requirements: 5.7, 5.8, 5.9_

  - [x] 19.13 Paused display freeze
    - Diagnose whether the kernel still steps while paused (the worker loop or pause command path in `simCore.js`/`simWorkerLoop.js`/`simCoreControlCmds.js`) or the renderer adds jitter or samples noise (the `_tempEma`/`_posEma` smoothing in `rendererLabels.js` stepping per render frame, cluster-key churn, or transition interpolation)
    - Make paused displays static: no frame advance while paused, the published frame constant, and every per-atom and per-molecule readout a function of the newest Snapshot frame only; smoothing advances once per new Snapshot frame; a step advances exactly one frame
    - _Requirements: 26.1, 26.2, 26.3, 26.4_

  - [ ]* 19.14 Test: paused readouts are constant across render frames
    - **Property 15: Paused readouts are constant across render frames**
    - Pause, record the frame and every readout, draw N ≥ 30 render frames, assert all unchanged; a step changes the frame by exactly 1
    - **Validates: Requirements 26.1, 26.2, 26.3**

  - [x] 19.15 Decompose every file over 150 lines after formatting
    - Re-run `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports` for the files this feature added or changed, and split those over the limit into sibling modules that re-export their public names, keeping behaviour and exports stable: at least `src/pages/sandbox/sandbox-view.js`, `src/pages/sandbox/sandboxFieldAimEnergy.js`, `src/sim/trapTool.js`, `scripts/parity/caseLegs.js`, and `scripts/perf/perfBudgets.js`, plus anything tasks 19.1–19.13 pushed over; worker-scope files keep relative imports
    - Never run `node scripts/spec.js all` from this task; report the 12 pre-existing over-limit files under `scripts/` that this feature does not touch rather than splitting them
    - _Requirements: 19.1, 19.4, 19.5, 19.6_

  - [x] 19.16 Commit and push Phase 1 and the follow-ups
    - Commit Phase 1 and the follow-ups (including 19.17–19.22) to `physics-platform-buildout` in logical commits that stage explicit paths (no `git add -A`), and push without force
    - Leave the maintainer's own `src/components/atoms/app-button/*` changes uncommitted unless the formatter touched them, and report any such change
    - _Requirements: 19.7, 19.8_

  - [x] 19.17 Force_Hand: damped Trap kernel channel and the Force_Hand tool
    - Kernel (runs with UI-only tasks only, never another kernel task): extend the Trap row and `capped_spring` in `wasm-kernel/src/physics/traps.rs` with an optional damping coefficient `c` and target velocity `(vtx, vty)`, so the force is `clamp(−k·(x − target) − c·(v − v_target), cap)` (single: atom velocity; group: centre-of-mass velocity); keep External_Work as `F·dx` with the full damped force; add the optional `c`/`vtx`/`vty` to the `wasm_set_trap`/`wasm_set_group_trap` exports in `lib.rs` and to the `Trap` variant in `wasm-kernel/src/bin/qas_sim/commands.rs`, all defaulting to zero so an old call or Commands_File is byte-identical (Req 12.7)
    - Worker and bridge: forward optional `c`/`vx`/`vy` through the `trap` handler in `src/sim/simCoreControlCmds.js` and `wasmSetTrap` in `src/sim/wasmBridgeTrap.js`, absent fields passing as zero
    - UI tool: add `hand` to `TOOLS` in `src/sim/trapTool.js` (name `Force_Hand`, stiff `k` with `ω·DT ≲ 0.1` for H via `ω = √(k/m)`, near-critical `c ≈ 2·√(k·m)`, large `cap` of tens of nN), pass `c` and the pointer-velocity target in `grab`/`moveTrap`, use the group trap for a molecule Selection; add a `hand` `tool` item in `src/utils/toolbarItems.js` and its icon key in `src/utils/uiIcons.js`
    - _Requirements: 12.7, 27.1, 27.2, 27.3, 27.4, 27.5, 27.6, 27.7, 27.8_

  - [ ]* 19.20 Tests: damped Trap, determinism, and parity
    - **Property 17: The damped Trap is additive and accounts its work**
    - **Property 1: No-input determinism matches the start of this feature**
    - **Property 2: CLI, Wasm, and Worker agree under trap and impulse commands**
    - `wasm-kernel/tests/traps.rs` proptest over Δx, Δv, k, c, cap for the capped damped force and its `∫F·dx` work, and that `c = 0` with no target velocity matches the undamped trap bit-for-bit; extend the `scripts/parity/` case generator to emit damped traps and re-run the CLI/Wasm/Worker parity and a damped-trap replay; re-run the start-of-feature regression to confirm a no-damping run is unchanged; a router test that a Force_Hand grab sends a `trap` with `c` and a target velocity
    - **Validates: Requirements 12.7, 13.1, 13.4, 13.6, 27.4, 27.8**

  - [x] 19.18 Composite tool icons
    - Add a `COMPOSITE_ICONS` map to `scripts/build-icons.js` that composes small custom SVGs from Lucide glyphs in one 24×24 viewBox (e.g. a hand plus a spring or field lines for the Force_Hand, a beam or laser for the Optical_Tweezer, a cantilever tip for the AFM_Tip, a slingshot or target-with-arrow for the Slingshot), written into `src/icons.json` alongside the extracted glyphs and referenced by their `UI_ICONS` keys in `src/utils/uiIcons.js`
    - Keep Lucide's stroke style (24×24, `stroke-width: 2`, round caps and joins, no fill); add a composite-icon attribution note to `THIRD_PARTY_NOTICES.md` under the existing Lucide ISC entry listing each composite and the glyphs it is built from
    - _Requirements: 16.4, 16.5, 16.6_

  - [ ]* 19.21 Node test: composite icons generate and resolve
    - Assert every `COMPOSITE_ICONS` name is generated into `src/icons.json` and resolves to non-empty SVG, and that every `UI_ICONS` name still resolves
    - _Requirements: 16.6_

  - [x] 19.19 Toolbar overflow so the bar never wraps at 768 px
    - In the `app-toolbar` component layout (`appToolbarSlot.js`, `app-toolbar.js`, a new `appToolbarOverflow.js`, `app-toolbar.css`), measure the row against the mount width and move the controls that do not fit into a Toolbar_Overflow — a trailing `ellipsis` "more" button opening a popover, or a collapsible tool group — keeping the grab Tools and pause/step on the row and overflowing the least-used controls first
    - Keep the bar one row within the canvas width and off the Floating_Panels at 768 px (task 19.1 measured 742 px; the Slingshot Tool and Fullscreen_Toggle push past the row) and reachable on a phone; keep the overflow control and items at 44 px targets, keyboard operable, with accessible names; keep the change out of `toolbarItems.js`/`uiIcons.js` so it stays file-disjoint from 19.5, 19.9, and 19.17
    - _Requirements: 2.1, 29.1, 29.2, 29.3, 29.4, 29.5_

  - [ ]* 19.22 Component test: toolbar overflow at 768 px
    - At a 768 px mount, assert the bar is one row within the mount and off the panels, the overflowed controls are reachable through the Toolbar_Overflow, and the overflow control and items keep the 44 px target, keyboard operation, and accessible name
    - _Requirements: 29.3, 29.4, 29.5_

- [x] 20. Checkpoint - Phase 1 follow-ups
  - Ensure all of the following pass, then stop for the maintainer: node and browser tests (`node scripts/test.js node|browser`); the kernel guards after the task 19.17 damping change — cargo tests, `capture-start --check`, parity including damped-trap command files, and the trap+impulse replay; the no-input Golden_Test and start-of-feature hashes still byte-identical (the damped Trap is additive); gates 15/15; the perf harness (the trap-drawn latency tail is accepted per the maintainer, so that one row may fail); the spec.js check-only scopes (`code lines`, `tests`, `imports`) clean for changed files; and a live Playwright pass at 1024×768 and 768×1024 with screenshots exercising each grab Tool (including the Force_Hand), the device-default Tool, the extended trap visualization, the composite icons, and the Toolbar_Overflow.
  - Ask the user if questions arise.

- [x] 14. Focal-slab 3D view and zoom
  - [x] 14.1 Add `slabDepth` and `slabThickness` to `SimState.view`; in `renderView.js` add the in-slab test and the blur/dim factor by depth distance; gate `pickAtom` to in-slab atoms; keep the 2D orthographic mode as a thin slab
    - _Requirements: 20.1, 20.2, 20.3, 20.5, 20.6_

  - [x] 14.2 Extend `sandboxFieldCamera.js` with the focal-depth gesture (scroll, drag, pinch) moving the slab, zoom about the gesture focus, and the locality region
    - _Requirements: 9.3, 20.4, 22.1, 22.2_

  - [ ]* 14.3 Property test: zoom and locality are view-only
    - **Property 10: Zoom and locality are view-only**
    - **Validates: Requirements 22.3**

  - [ ]* 14.4 Component and unit tests: in-slab atoms sharp and pickable, out-of-slab blurred, dimmed, and not pickable; slab moves on the gesture; Selection and scene kept across a mode switch
    - _Requirements: 20.2, 20.3, 20.4, 20.6_

- [x] 15. WebGPU orbital Splat_Renderer
  - [x] 15.1 `src/sim/splat/`: feature-detect `navigator.gpu`; a WGSL instanced-Gaussian pipeline drawing illustrative valence densities from quantum numbers, partial-charge-driven size and colour, bonded-density blending, and the illustrative label; Canvas_Renderer fallback
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6_

  - [x] 15.2 Select the renderer in `sandbox-view.js` (Splat when WebGPU is present, Canvas otherwise), with a runtime fallback on context loss
    - _Requirements: 21.2, 21.6_

  - [ ]* 15.3 Tests: Canvas fallback when `navigator.gpu` is absent, partial-charge → size and colour mapping, label present, and the render-fps budget met or fallen back
    - _Requirements: 21.2, 21.3, 21.5, 21.7_

- [x] 16. Checkpoint - 3D focal slab and orbital splats
  - Ensure all tests pass, ask the user if questions arise.

- [x] 21. Phase 2 follow-ups (orbital rendering rework)
  - [x] 21.1 Offline Gaussian fitting of orbital densities
    - Add a build-time `scripts/orbitals/fitOrbitals.js` that writes the generated, committed `src/sim/splat/orbitalFits.js`; for each Element_Table element and each occupied valence orbital (s, p_x/p_y/p_z, the d set where occupied) and each hybrid (sp, sp², sp³), fit |ψ|² with 4–16 anisotropic 3D Gaussians {weight, mean, covariance} by least squares or EM on a dense grid or sample set, from the Slater radial functions and real harmonics already in `src/sim/splat/slaterRules.js` and `src/sim/splat/orbitalSampling.js`
    - Record each orbital's normalised fit error (L2 or KL) and keep it at or below the Orbital_Fit_Bound (fail the build otherwise); also fit each element's spherically averaged total valence density as a few concentric isotropic Gaussians for Density mode (core shown faintly or omitted); make the fits deterministic and commit the module
    - _Requirements: 30.1, 30.2, 30.3, 30.4, 30.5_

  - [x] 21.2 True 3D Gaussian splatting renderer
    - Rework `src/sim/splat/` to draw anisotropic 3D Gaussians projected to exact 2D ellipses (the 3DGS projection Σ' = J·W·Σ·Wᵀ·Jᵀ) with back-to-front or weighted order-independent compositing, replacing the Monte Carlo point clouds; per atom transform its fitted Gaussians by the atom's orientation frame (`atomFrame`)
    - Keep the partial-charge-driven size and colour (`splatCharge.js`), the slab defocus (`slabFactor`), the locality culling about `view.center` (`splatScene.js`), the illustrative label, the Canvas fallback (2D ellipse gradients for small scenes) and the device-loss fallback (`splatChoice.js`, `sandboxOrbitals.js`); hold the perf budgets (60 fps at ~200 atoms on WebGPU; a measured atom-count threshold for the Canvas fallback)
    - _Requirements: 30.7, 30.8, 30.9, 30.10, 30.11, 30.12, 30.13_

  - [x] 21.3 Orbitals mode (the default)
    - Draw the textbook valence orbitals as lobes from the fitted Gaussians with the phase in two colours (+/−); for bonded atoms draw hybrid orbitals chosen from the bond-order graph and coordination — sp³ for O in H₂O (two bonding and two lone-pair lobes oriented by the bond vectors and the VSEPR geometry), sp³ for N in NH₃ and C in CH₄, sp² and sp for multiple bonds where the bond order marks them
    - Draw unbonded atoms' valence orbitals in a fixed lab frame (spherical average for a closed shell); show a bond's σ overlap as the meeting of the hybrid lobes with no bond sticks in the cloud layer; show the label "Orbitals: illustrative (classical kernel)"; make Orbitals the default Cloud_Mode
    - _Requirements: 30.14, 30.15, 30.16, 30.17, 30.18, 30.19_

  - [x] 21.4 Density mode
    - Draw smooth, near-spherical atomic densities from the fitted total valence density, summed as a promolecule so bonded atoms merge into shared density, with an optional mild bond-region enhancement proportional to bond order; keep it smooth with no visible graininess; show the label "Electron density: illustrative (classical kernel)"
    - _Requirements: 30.20, 30.21, 30.22, 30.23_

  - [x] 21.5 Cloud_Mode switch and atom drawing
    - Add a Density / Orbitals switch persisted in `ui.view` as `cloudMode` (default `orbitals`) in `sandboxViewPersist.js`, exposed where the render toggles live (Developer_Drawer `#renderToggles`), plus a compact toolbar or overflow control if it fits the Toolbar rules
    - While the clouds are drawn, stop the Canvas_Renderer drawing atom circles and outlines in `rendererAtoms.js` (keep symbols and labels where legible, or reduce them) except a thin outline on the selected atom and the marked atom of a molecule selection (from `rendererSelection.js`); keep the Selection, Tether, aim, and overlays on top
    - _Requirements: 30.24, 30.25, 30.26_

  - [x] 21.6 Visual review harness
    - Add a check-friendly `scripts/diag/orbitalGallery.js` (Playwright plus the WebGPU flags) that renders a contact sheet of single atoms (H, C, N, O, F, Na, Cl, Ar) and molecules (H₂, H₂O, NH₃, CH₄, HF, NaCl, O₂, N₂) in both Cloud_Modes at two zooms, written to `.check/` for maintainer review
    - _Requirements: 30.27_

  - [ ]* 21.7 Node test: orbital fits
    - **Property 19: Orbital fits are normalised, bounded, and symmetric**
    - `src/sim/splat/orbitalFits.test.js`: the Orbital_Fit_Bound, the normalisation of each mixture to its electron count, and the symmetry of the p and hybrid lobe fits over every Element_Table element and orbital/hybrid
    - **Validates: Requirements 30.2, 30.3, 30.6**

  - [ ]* 21.8 Node test: 3D projection and promolecule density sum
    - **Property 20: Density mode is the promolecule sum of atomic densities**
    - Test the Σ' = J·W·Σ·Wᵀ·Jᵀ projection (a known covariance projects to the expected 2D ellipse) and the order-independent promolecule sum; a unit check that the Canvas fallback resolves when `navigator.gpu` is absent
    - **Validates: Requirements 30.7, 30.20, 30.21**

  - [ ]* 21.9 Component/browser test: modes, switch, and atom drawing
    - Orbitals is the default; H₂O/NH₃/CH₄ draw sp³ hybrid lobes and O₂/N₂ sp²/sp lobes; the phase shows in two colours; the mode labels read as specified; `cloudMode` persists in `ui.view`; while clouds draw the Canvas_Renderer draws no atom circles except a thin outline on the selected and marked atoms, with the Selection, Tether, and aim overlays on top
    - **Validates: Requirements 30.14, 30.15, 30.16, 30.19, 30.22, 30.23, 30.24, 30.25, 30.26**

  - [ ]* 21.10 Perf test: WebGPU render rate and Canvas-fallback threshold
    - Extend the perf harness to report the Splat_Renderer render fps at ~200 atoms on WebGPU (≥ 60 fps) and the measured Canvas-fallback atom-count threshold
    - **Validates: Requirements 30.12, 30.13**

- [x] 22. Checkpoint - Orbital rendering rework
  - Ensure all of the following pass, then stop for the maintainer: node and browser tests (`node scripts/test.js node|browser`); the check-only spec.js scopes (`code lines`, `tests`, `imports`) clean for the changed files; the perf harness in both the default and the WebGPU runs; the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity still byte-identical (no kernel change is expected); and a live Playwright pass with screenshots including the Orbital_Gallery review contact sheet; then commit and push the rework to `physics-platform-buildout` in logical commits that stage explicit paths, without force.
  - Ask the user if questions arise.

- [x] 23. Orbital visual clarity (checkpoint 22 feedback)
  - [x] 23.1 Teardrop lobe silhouettes (isosurface-like)
    - Draw each Orbitals_Mode lobe from its full fitted multi-Gaussian mixture instead of the one moment-matched Gaussian (`splatLobes.js`, `splatLobeMerge.js`): one screen-space quad per lobe whose fragment sums that lobe's projected Gaussians (the `splatProject.js` Σ' = J·Σ·Jᵀ projection and the task 21.2 column-density amplitude), normalised by the lobe's + peak and thresholded at `LOBE_STYLE.iso`
    - Shade the lobe as a surface — a fake normal from the column-density gradient (`fwidth` or the analytic derivative), a soft key light, and the rim — keeping the phase colours, so it reads as 3D with a clear orientation (`splatLobeShaders.js`, `splatGpuLobes.js`, `splatLobeStyle.js`); give the Canvas fallback a precomputed per-lobe-type silhouette sprite or polygon rendered from the fit, then rotated and scaled (`splatCanvasLobes.js`, `splatSurface.js`)
    - Keep the perf budgets and re-measure the 64-atom `CANVAS_SPLAT_MAX_ATOMS` fallback threshold; record the new value
    - _Requirements: 31.1, 31.2, 31.3, 31.4, 31.5, 31.6_

  - [x] 23.2 Visible, comparable diffuse clouds
    - Replace the global tone map with a per-atom display mapping (`splatShaders.js`, `splatGradient.js`, `splatDensity.js`): draw each atom's (or orbital's) silhouette at the iso level of its own normalised column so the extent stays legible regardless of absolute peak, encoding the absolute density in brightness or saturation (a log or asinh mapping with an exposure floor), and keep the silhouette radius on the atom's fitted valence extent so Na's 3s reads larger than F's at the same zoom
    - Add an optional per-atom Size_Reference (a faint ring at ⟨r⟩ or r_max, `slaterRules.js` `peakRadius`), off by default, in a Canvas_Renderer overlay; add the mapping line to the illustrative label tooltip
    - _Requirements: 31.7, 31.8, 31.9, 31.10, 31.11_

  - [x] 23.3 Contrast and colour for attention
    - Keep the Okabe–Ito +/− palette (`splatCharge.js` `phaseColour`) and add a luminance separation between the phases; where + and − overlap, keep a second cue on the − phase (a distinct outline, optionally hatched) rather than a mixed tint, on both the WebGPU rim and the Canvas iso stroke (`splatLobeShaders.js`, `splatCanvasLobes.js`, `splatLobeStyle.js`)
    - Size the rim and the edge colour so each lobe edge holds ≥ 3:1 luminance contrast against the `#050811` background; add a unit check of the computed ratio
    - _Requirements: 31.12, 31.13, 31.14_

  - [x] 23.4 Nucleus markers, labels, and orientation
    - Draw a crisp Nucleus_Marker (a dot or crosshair with the `TEXT_OUTLINE` casing) at each nucleus on top of the clouds (`rendererAtoms.js`, `rendererAtomPass.js`); keep each element label legible at every zoom with a leader line where a label would overlap a cloud (`rendererAtomLabels.js`)
    - Add optional per-lobe labels for the selected atom at close zoom in Orbitals and Combined mode ("lone pair", "σ O–H", "π") from the `splatHybrid.js` roles, toggled with Molecule Names or a new #renderToggles toggle; add a 3D Orientation_Gizmo (x/y/z axes) in a corner of the `persp` view; hint the selected atom's lobe principal axis or nodal plane (`splatHybridFrame.js` `lobeDirections`)
    - _Requirements: 31.15, 31.16, 31.17, 31.18, 31.19_

  - [x] 23.5 Combined Cloud_Mode and the default
    - Add a third Cloud_Mode `combined` that draws the Density_Mode promolecule as a reduced-opacity translucent backdrop with the Orbitals_Mode teardrop lobe silhouettes (outlined) on top, composing the existing density and lobe passes in order on both paths; grow `CLOUD_MODES` to `['density', 'orbitals', 'combined']` and set `DEFAULT_CLOUD_MODE` to `'combined'` (updating Req 30.14), restoring any other stored value to the default (`splatCloudMode.js`, `sandboxViewPersist.js`)
    - Add a third "Combined" drawer radio (`#cloudModeSwitch`, `src/index.html`); make the Toolbar `clouds` action a 3-way `cycleCloudMode` (Combined → Orbitals → Density) with a `clouds-combined` face (Lucide `layers`) and its accessible name (`toolbarItems.js`, `sandboxCloudMode.js`), re-measuring the Toolbar fit; add the `combined` label text to `orbital-label` (`LABEL_TEXTS`, `labelMode`)
    - _Requirements: 31.20, 31.21, 31.22, 31.23, 31.24, 31.25, 31.26_

  - [x] 23.6 Update the Orbital_Gallery and regenerate the sheets
    - Grow `scripts/diag/orbitalGallerySubjects.js` `MODES` to the three Cloud_Modes so the sheet renders Orbitals, Density, and Combined; add a single-zoom size-comparison row of H, C, N, O, F, Na, Cl, Ar (`orbitalGalleryLayout.js`, `orbitalGallery.js`); regenerate the contact sheets into `.check/` for the checkpoint 24 review
    - _Requirements: 31.27, 31.28_

  - [ ]* 23.7 Property tests: Cloud_Mode cycle and persistence
    - **Property 21: Cloud_Mode cycles through its three states** (`src/sim/splat/splatCloudMode.test.js`)
    - **Property 22: Cloud_Mode persists and falls back to the default** (`src/pages/sandbox/sandboxViewPersist.test.js`)
    - **Validates: Requirements 31.21, 31.22, 31.23, 31.25**

  - [ ]* 23.8 Property tests: combined backdrop and diffuse comparability
    - **Property 23: Combined_Mode backdrop is the promolecule density** (`src/sim/splat/splatDensity.test.js`)
    - **Property 24: Diffuse clouds stay comparable at one zoom** (`src/sim/splat/splatLobes.test.js`)
    - **Validates: Requirements 31.7, 31.8, 31.20**

  - [ ]* 23.9 Component/browser test: teardrops, contrast, labels, orientation
    - A lobe draws a shaded teardrop silhouette (not a filled ellipse) with its phase colours; the − phase keeps a distinct outline where it overlaps a + region and each lobe edge holds ≥ 3:1 contrast against the background; a Nucleus_Marker draws at each nucleus and element labels stay legible with leader lines; per-lobe labels and the selected-atom axis hint draw for the selected atom at close zoom; the Orientation_Gizmo draws in the 3D view; the Canvas fallback draws per-lobe-type silhouettes
    - _Requirements: 31.1, 31.3, 31.4, 31.5, 31.12, 31.13, 31.14, 31.15, 31.16, 31.17, 31.18, 31.19, 31.24, 31.26_

  - [ ]* 23.10 Perf test: WebGPU teardrop rate and the re-measured threshold
    - Extend the perf harness to report the Splat_Renderer render fps at ~200 and ~400 atoms on WebGPU with the teardrop lobes and the re-measured Canvas-fallback atom-count threshold
    - _Requirements: 31.6_

- [x] 24. Checkpoint - Orbital visual clarity
  - Ensure all of the following pass, then stop for the maintainer: node and browser tests (`node scripts/test.js node|browser`); the check-only spec.js scopes (`code lines`, `tests`, `imports`) clean for the changed files; the perf harness in both the default and the WebGPU runs; the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity still byte-identical (no kernel change is expected); and a live Playwright pass with screenshots including the regenerated Orbital_Gallery (the three Cloud_Modes and the size-comparison row); then commit and push to `physics-platform-buildout` in logical commits that stage explicit paths, without force.
  - Ask the user if questions arise.

- [x] 25. Textbook lobe style (checkpoint 24 feedback)
  - [x] 25.1 Lobe_Style setting and the textbook lobe renderer
    - Add a `LobeStyle` of `faithful` (today's full-mixture egg lobes, task 23.1, the default) and `textbook` to `src/sim/splat/splatLobeStyle.js`, with a pure `lobeStyleOf(value)` that sanitises an unknown value back to `faithful` (beside `cloudModeOf`); the choice applies in Orbitals_Mode and Combined_Mode and leaves Density_Mode unchanged
    - Draw the textbook lobe from the orbital's angular part |Y(θ,φ)|² (the hybrid's angular combination `(Y_s + √n·Y_pz)/√(n+1)` for a hybrid, as `scripts/orbitals/targets.js` defines) times a smooth radial envelope peaked at the orbital's valence mean radius ⟨r⟩ (`slaterRules.js` `meanRadius`), so the lobe is cusped toward the nucleus and bulbous away while its extent still matches the element; pick one of two routes and record it in the task notes: a second committed fit set from the same `scripts/orbitals/` Gaussian-fitting pipeline (an `orbitalShapesTextbook*.js` / `TEXTBOOK_SHAPES` module, at or below the Orbital_Fit_Bound, reusing the task 23.1 lobe draw and Canvas polygon path), or an analytic polar-shape silhouette `r(θ) = |A(θ)|^(2m)·E(r)` drawn without a fit
    - Draw both styles on the WebGPU path (`splatLobeShaders.js`, `splatGpuLobes.js`) and the Canvas fallback (`splatCanvasLobes.js`, `splatSurface.js`); keep the task 23 shading, phase colours, contrast and labels
    - Add the Lobe_Style switch (a two-option radio or toggle) next to the Cloud_Mode radios `#cloudModeSwitch` in the Developer_Drawer (`src/index.html`); persist it in the `ui.view` record as `lobeStyle` (`sandboxViewPersist.js` `VIEW_DEFAULTS` `lobeStyle: 'faithful'`, `viewRecord` via `lobeStyleOf`)
    - Show the textbook label "Orbitals (textbook shape): illustrative" (and the combined-mode variant) through `LABEL_TEXTS`/`labelMode` in `orbital-label.js`/`splatLabel.js`
    - Add the Lobe_Style variant to `scripts/diag/orbitalGallery*.js` so the faithful and textbook shapes render side by side into `.check/`; re-run the perf harness to confirm the budgets and the `CANVAS_SPLAT_MAX_ATOMS` threshold hold, falling back to the Canvas_Renderer as before
    - Task note (route chosen): the second committed fit set (`scripts/orbitals/fitTextbook.js` → `src/sim/splat/orbitalTextbookFits.js`, `orbitalShapesTextbook*.js`), with the target |Y|⁴·E(r) (m = 2, the maintainer's choice; |Y|² cannot meet both the Orbital_Fit_Bound and the cusp), E(r) = e^(−λr)·r²/(r² + ε²) in units of ⟨r⟩ with r²E peaking at ⟨r⟩; details in design §25 "Built (task 25.1)"
    - _Requirements: 32.1, 32.2, 32.3, 32.4, 32.5, 32.7, 32.8, 32.9, 32.10, 32.11, 32.13, 32.14, 32.15_

  - [ ]* 25.2 Tests: fit error, teardrop asymmetry, and persistence
    - **Property 25: Lobe_Style persists and falls back to the default** (`src/pages/sandbox/sandboxViewPersist.test.js`)
    - **Property 26: The textbook lobe is cusped toward the nucleus** (`src/sim/splat/splatLobeStyle.test.js`): the side-on silhouette width at 75 % of the length from the nucleus over the width at 25 % is above 1 for `textbook` and below 1 for `faithful`, over the sp, sp², sp³ and p lobes of C, N and O; where the second-fit-set route is used, each textbook fit's error is at or below the Orbital_Fit_Bound
    - **Validates: Requirements 32.3, 32.6, 32.7, 32.11, 32.12**

- [x] 17. Audio_Engine (anti-cacophony rework, checkpoint 24 feedback)
  - [x] 17.1 Audio_Engine core: master bus, limiter, and voice budget
    - Rework `src/utils/audioSynth*.js` into an Audio_Engine that reads Snapshots only (no Physics_Kernel call on the main thread), off by default, split into sibling modules under the 150-line rule (`audioEngine.js`, `audioBus.js`, `audioVoices.js`), `audioSynth.js` re-exporting the public names so `bondManager.js`, `reactionRules.js`, and `reactions.js` keep working
    - Build the signal graph lazily on the first enable gesture: per-event voices and the ambient/reaction voices into submix gains, a master gain and mute, and a `DynamicsCompressorNode` set as a limiter so the peak output never exceeds the limiter ceiling for any input
    - Add the Voice_Budget (at most 8 concurrent event voices) with priority stealing by event energy and proximity to the Camera focus or the Selection, and the sub-linear events-submix loudness law `eventGain(N) = base/√N`
    - _Requirements: 23.1, 23.5, 23.10, 23.13, 23.14_

  - [x] 17.2 Event extraction, aggregation, and consonance from Snapshots
    - `audioEvents.js`: each frame read the Snapshot bond-event records (`EVENT_STRIDE`) and derive collision events from per-atom velocity changes; bin events per frame and per spatial region (Event_Aggregation) and, at or above the rate threshold, play one textured voice per bin instead of one voice per event; keep the formed/broken counters exact
    - `audioScale.js`: a per-species voice with the vibrational-frequency-to-audible pitch (heavier isotope lower), bond form/break notes (pitch by bond type and vibrational frequency, loudness by energy), and collision clicks (loudness by impact speed), every event pitch quantised to the chosen Consonance_Scale through a pure, idempotent, monotone `quantise(freq, scale, key)`
    - `audioEvents.js` reaction cue: a distinct, rate-limited cue on a net exothermic burst (a downward Snapshot potential-energy spike or a cluster of exothermic bond-formation events)
    - _Requirements: 23.2, 23.3, 23.4, 23.6, 23.8, 23.9, 23.11, 23.12, 23.18_

  - [x] 17.3 Temperature-coupled ambient bed
    - `audioAmbience.js`: an Ambient_Bed voice (filtered noise or a granular texture) whose density and brightness rise with the newest Snapshot's bath or kinetic temperature (`OBS_T`); the master or ambient level follows Temperature_Coupling, a perceptual curve `level(T) = clamp(a·log(1 + T/T0), 0, cap)` — silent at 0 K, non-decreasing in T, and capped — with a mixer toggle to switch the coupling off
    - _Requirements: 23.15, 23.16_

  - [x] 17.4 Spatial and focus attenuation
    - `audioPan.js`: pan each event voice by its screen x (a `StereoPannerNode`) and attenuate it by distance from the Camera focus, by the Focal_Slab, and by the locality region (an out-of-region event muted), reading the same `view` transform as the renderer; give the selected molecule's events a small loudness emphasis; send no Command
    - _Requirements: 23.17_

  - [x] 17.5 Mixer UI and toolbar toggle wiring
    - Confirm the Toolbar Audio toggle (`sandboxEventsControls.js` `toggleAudio`) is the master enable, off by default (Req 17.4); add an `audio-mixer` component (a Developer_Drawer section or a Floating_Panel) with master, ambience, events, and collisions faders, a master mute, the Consonance_Scale choice, the Temperature_Coupling on/off, and a Calm_Preset; persist the mixer state in a `ui.audio` record but keep the master enable off on every load; leave audio off and unchanged while Reduced_Motion is active; keep the design's layers-built-vs-deferred note current
    - _Requirements: 4.1, 17.4, 23.1, 23.5, 23.7, 23.12, 23.19_

  - [x] 17.6 WAV feedback renderer for the maintainer
    - `scripts/diag/audioClips.js`: drive the Audio_Engine from recorded Snapshot sequences through an `OfflineAudioContext` and write short WAV clips for knallgas ignition, `water_liquid` ambience, and a Force_Hand bond break into `.check/` for the maintainer to listen to and give feedback; a diagnostic, not an assertion test
    - _Requirements: 23.7_

  - [ ]* 17.7 Tests: aggregation, voice budget, quantisation, and temperature mapping
    - **Property 27: Event aggregation stays within the voice budget** (`src/utils/audioEvents.test.js`)
    - **Property 28: Event pitches land on the consonance scale** (`src/utils/audioScale.test.js`)
    - **Property 30: Temperature coupling is monotone and capped** (`src/utils/audioAmbience.test.js`)
    - Plus unit checks that `pitch(species)` gives a heavier isotope a lower pitch, bond and collision events map to notes, mute silences output, and audio is off by default
    - **Validates: Requirements 23.2, 23.3, 23.4, 23.8, 23.9, 23.10, 23.11, 23.16**

  - [ ]* 17.8 OfflineAudioContext render tests: loudness and the limiter ceiling
    - **Property 29: Event loudness grows sub-linearly in event count** (`src/utils/audioBus.test.js`)
    - Render a dense knallgas burst and assert the peak level stays under the limiter ceiling and the RMS loudness grows sub-linearly with the event rate
    - **Validates: Requirements 23.13, 23.14**

- [x] 18. Final checkpoint - Audio and a maintainer listening review
  - Ensure all node and browser tests pass; the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical (no kernel change in task 17 or 25); the check-only spec.js scopes (`code lines`, `tests`, `imports`) are clean for the changed files; and the perf harness still meets its budgets (the accepted Trap-drawn tail aside)
  - Render the WAV feedback clips (task 17.6) and the Orbital_Gallery Lobe_Style variant (task 25.1) into `.check/`, then stop for the maintainer to listen to the audio and review the textbook lobe shape. Ask the user if questions arise.

- [x] 26. Audio tone rework (checkpoint 18 feedback)
  - [x] 26.1 Element_Note and Isotope_Step mapping
    - Add `src/utils/audioElement.js`: `elementPosition(Z)` → `{ period, group, block }` by the standard filling order (covering the kernel Element_Table and the periodic-table-tour elements), and `elementNote(el, mass, scale, key)` = `quantise` of the chromatic target `REG(period) + COL(column)` with `REG(period) = −5·(period − 1)` and the `COL` table (group 1 −12 … noble gas 0, so the noble gas sits on that period's register home), then the Isotope_Step (one Consonance_Scale degree down per rank up the element's ascending isotope list) and the block → timbre lookup (s = sine, p = low-passed triangle, d = soft FM bell, f = softer bell); a d- or f-block element maps to the nearest main-group (mid) column
    - Re-pitch the per-species voice in `src/utils/audioSpecies.js` from `speciesPitch` to `elementNote`, superseding Requirement 23.2's reference-spring pitch while keeping the heavier-isotope-lower behaviour; leave the bond notes (`audioNotes.js`, `audioPitch.js`) untouched (Req 33.1)
    - Sibling modules under the 150-line rule; `audioEngine.js` must not grow
    - _Requirements: 33.1, 33.10, 33.11, 33.12, 33.13, 33.14, 33.15, 33.16_

  - [x] 26.2 Tonal Element_Chord pad replacing the noise bed, with ducking
    - Add `src/utils/audioChord.js` and `src/utils/audioChordBed.js`: build the Element_Chord from the ≤ 4 most abundant elements (`speciesCensus`), each note an `elementNote` oscillator in its block timbre on the ambience submix
    - Revise `src/utils/audioAmbience.js` so the Ambient_Bed is the tonal pad: temperature drives the pad brightness (a low-pass cutoff over the chord) and movement (a slow arpeggio/tremolo) through the unchanged Temperature_Coupling curve, and drives no noise density; duck the pad by `CHORD_DUCK` while event voices sound; fade on pause and disable; keep it deterministic for an offline render
    - Retire the default filtered-noise bed (`audioAmbienceBed.js` / `audioGrain.js` noise) so the default graph builds no broadband-noise source; a noise texture may remain only as a non-default Audio_Mixer option
    - _Requirements: 33.2, 33.3, 33.4, 33.5, 33.6, 33.7_

  - [x] 26.3 Tonal aggregation strum and the threshold retune
    - Add `src/utils/audioStrum.js`: a short roll of three to five quantised Consonance_Scale notes from the bin's elements' Element_Notes, replacing the `textureGrain` noise voice in `audioNotes.js` / `audioEventsBin.js`
    - Lower `AGG_RATE` (from 180 ev/s toward ≈ 60) and add a budget-pressure rule that promotes the densest bins to strums first when a frame's note plays would exceed the note budget, so the eight note voices are freed within well under a second; read the final threshold back from the re-rendered knallgas `clips.json`
    - _Requirements: 33.8, 33.9_

  - [x] 26.4 Contact_Partner clicks, the separate click budget, the crisper click, and the minimum-image midpoint
    - Revise `src/utils/audioEventsHit.js`: a collision click needs two bonded-atom fragments within the Contact_Partner contact distance (from the van der Waals `sigma` radii) whose centre-of-mass velocities change with opposing impulses between two Snapshots (each Δv ≥ `COLLISION_DV`, opposite along the separation axis); a lone thermostat kick or a lone Trap pull makes no click
    - Give the click a crisper short-transient timbre in `audioNotes.js`; split the voice pool in `audioVoices.js` / `audioEngine.js` into an 8-voice note budget and a separate 4-voice collision budget with no cross-bus stealing
    - Fix the bond-event midpoint in `audioEvents.js` to the minimum-image midpoint (`renderCull.js` `mic`)
    - Sibling modules under the 150-line rule; `audioEngine.js` must not grow
    - _Requirements: 33.17, 33.18, 33.19, 33.20, 33.21_

  - [x] 26.5 Soft_Start
    - Revise `src/utils/audioEngine.js`, `src/utils/audioSynth.js`, and `src/pages/sandbox/sandboxEventsControls.js`: a ≈ 1.5 s master fade-in from silence on enable (a one-shot ramp distinct from the `GAIN_SMOOTH` glide); restate that audio is off and unmuted on every load (neither the enable nor the mute is persisted); play no sound on a scene load or reset or from the first Snapshot after an enable (reset the Snapshot reader, suppress the first post-reset frame's bond events and collisions, and hold the reaction-cue gate through the Soft_Start window); the Toolbar Audio toggle shows its off face on load
    - `audioEngine.js` must not grow past 150 lines; put the Soft_Start ramp helper in a sibling if needed
    - _Requirements: 33.22, 33.23, 33.24, 33.25, 33.26_

  - [x] 26.6 Per-source Audio_Mixer channels
    - Add `src/utils/audioChannels.js`: the Mixer_Channel set (pad, formed, broken, clicks, strum, cue, noise; the per-species voices are folded into the pad at 26.2, so there is no species channel) with each channel's default level, Calm cap, headroom ceiling (≈ +6 dB above its default, at least 1.0), and submix (pad/noise → ambience; formed/broken/strum/cue → events; clicks → collisions), plus the four-fader → per-channel migration (master→master, ambience→pad, events→formed, broken and strum, collisions→clicks, cue→its default), idempotent; the noise channel drives `reader.setNoise` (`audioAmbience.js`, default 0)
    - Revise `src/utils/audioBus.js` and the source routing so each source feeds its own channel gain before its submix (channel gain → submix → master × Temperature_Coupling → limiter), add a per-channel mute and an AnalyserNode tapped off each channel gain, and apply a level or mute change within a frame with no graph rebuild; the noise channel defaults to 0 so the default graph builds no broadband-noise source
    - Revise `src/utils/audioMixer.js` for the per-channel Calm caps (never raising a channel) and a Reset mix control that restores every channel and the master to its default; revise `src/utils/audioPrefs.js` to store the per-channel levels in `ui.audio` and migrate the old four-fader record, keeping the master enable, master mute, and per-channel mutes unpersisted
    - Revise `src/components/molecules/audio-mixer/*` to show a fader, a mute, and an RMS activity meter per channel, the meter refreshed at most once per render frame and only while the drawer section is open; every control a 44-by-44 CSS px target with keyboard operation and an accessible name, usable on a tablet in portrait and landscape at the 1024×768 and 768×1024 reference viewports
    - Sibling modules under the 150-line rule; `audioEngine.js` must not grow past 150 lines
    - _Requirements: 33.29, 33.30, 33.31, 33.32, 33.33, 33.34, 33.35, 33.36, 33.37, 33.38, 33.39, 33.40, 33.41_

  - [x] 26.7 Clip re-render and the periodic-table tour
    - Add `scripts/diag/audioClipsTour.js` and a `periodic-table-tour` entry in `scripts/diag/audioClipsScenes.js` `CLIPS` that drives `elementNote` directly (no simulation) to play H, He, Li, C, N, O, F, Ne, Na, Mg, Al, Si, P, S, Cl, Ar in order, one note each (≈ 0.4 s apart), written as `periodic-table-tour.wav`
    - Re-render the knallgas-ignition, water-liquid-ambience, and Force_Hand bond-break clips and their Calm variants through `scripts/diag/audioClips.js --calm` into `.check/audio-clips/`, now through the per-channel graph at the default channel levels; a diagnostic, not an assertion test
    - Print each Mixer_Channel's RMS (dBFS) in the clip summary so the noise sources can be compared by number
    - _Requirements: 33.27, 33.28_

  - [ ]* 26.8 Property and unit tests for the tone rework
    - **Property 31: The Element_Note is ordered by period and group** (`src/utils/audioElement.test.js`)
    - **Property 32: The Isotope_Step keeps a heavier isotope lower** (`src/utils/audioElement.test.js`)
    - **Property 33: The Element_Chord is the abundance-weighted top elements and is deterministic** (`src/utils/audioChord.test.js` plus an OfflineAudioContext render of the same sequence twice)
    - **Property 34: A collision click requires a Contact_Partner** (`src/utils/audioEventsHit.test.js`)
    - **Property 35: The bond-event position is the minimum-image midpoint** (`src/utils/audioEvents.test.js`)
    - **Property 36: The note and collision voice budgets are disjoint** (`src/utils/audioVoices.test.js`)
    - **Property 37: A muted or zero Mixer_Channel is silent and the Calm_Preset never raises a channel** (`src/utils/audioChannels.test.js` plus an OfflineAudioContext render that a muted channel's source does not reach the output)
    - **Property 38: The four-fader migration preserves the effective default mix** (`src/utils/audioPrefs.test.js`)
    - Plus example checks: bond notes unchanged, block → timbre and the d/f mapping, the pad ducks and fades and brightens with temperature with no noise source, the crisper click envelope, the Soft_Start fade-in and no load/reset burst, audio off and unmuted on load with the Toolbar off face, a level or mute change within a frame with no graph rebuild, the Reset mix restoring the defaults, the activity meters refreshing only while the drawer section is open, and each channel row keeping its 44 px target, keyboard operation, and accessible name at the tablet reference viewports
    - **Validates: Requirements 33.1, 33.2, 33.3, 33.4, 33.5, 33.6, 33.7, 33.8, 33.13, 33.14, 33.15, 33.17, 33.18, 33.19, 33.20, 33.21, 33.22, 33.23, 33.24, 33.25, 33.26, 33.31, 33.32, 33.33, 33.34, 33.35, 33.36, 33.37, 33.38, 33.39, 33.40, 33.41**

- [x] 27. Checkpoint - Audio tone rework, tidy-up, and ready for tablet testing
  - Ensure all node and browser tests pass; the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical (no kernel change in task 26); the check-only spec.js scopes (`code lines`, `tests`, `imports`) are clean for the changed files (every changed JS file ≤ 150 lines after formatting, `audioEngine.js` not grown past 150); and the perf harness still meets its budgets (the accepted Trap-drawn tail aside)
  - Render the three WAV clips and their Calm variants and the periodic-table-tour clip (task 26.7) into `.check/audio-clips/`
  - Tidy up the changes since `2a422d0`: no stray debug code or console logging, no dead modules left from the retired noise bed (delete `audioAmbienceBed.js`, `audioGrain.js`, and their tests if nothing imports them), the design's built-vs-deferred table current, and the spec's task statuses consistent
  - Run a quick touch check of the Toolbar Audio toggle and the Audio_Mixer section at the tablet reference viewport (1024×768 and 768×1024) through the existing Playwright setup
  - Commit and push to `physics-platform-buildout` in logical commits that stage explicit paths, without force
  - Stop for the maintainer to listen to the reworked tone and the per-source mix and to begin the larger tablet testing. Ask the user if questions arise.

- [x] 28. Gestures and camera (tablet round 1 feedback, items 1–3)
  - [x] 28.1 Touch gesture arbitration
    - Add `src/pages/sandbox/sandboxFieldArbiter.js` (pure): `classifyGesture({ pointerCount, firstDownAt, firstHeldAtom, now })` → `'tool'`/`'pan'`/`'camera'` and `withinWindow(firstDownAt, now)`; two or more pointers are the Camera (except the deliberate two-atom split, where the first finger held an atom past the window and the second lands on an atom); a second pointer within the Gesture_Window releases the first pointer's Trap with no Impulse and makes the gesture the Camera; three or more fingers are the Camera
    - Add `GESTURE_WINDOW_MS` (default 200 ms, band 150–250) to `src/pages/sandbox/sandboxFieldGesture.js`; revise `src/pages/sandbox/sandboxFieldRoute.js` to record the first pointer's down time and held-atom state, consult the arbiter on a second/third pointer-down, release a within-window Trap with the existing clearing `trap` Command (no Impulse), and promote to the Camera; send no Command for a camera gesture; keep the empty-space and single-atom paths and the desktop mouse interactions of Req 6, 8, 9 unchanged; never branch on `pointerType` (Req 28.7)
    - Sibling modules under the 150-line rule
    - _Requirements: 34.1, 34.2, 34.3, 34.4, 34.5, 34.6, 34.7, 34.8, 34.9_

  - [x] 28.2 Adaptive grid and scale ruler
    - Add `src/sim/renderGrid.js` (pure): the 1-2-5 `gridLevels(worldPerPx, band)` with a cross-fade weight and `gridLines(view, level)` projecting world-pm lines through `view.project`, major every fifth minor line; add `src/sim/renderScaleBar.js` (pure + a small draw): `scaleBarSpan(worldPerPx, maxPx)`, `scaleBarLabel(pm)` in pm/Å/nm, and the corner draw
    - Revise `src/sim/rendererFrame.js` and `src/sim/renderer.js` so `drawScene` draws the Adaptive_Grid and the Scale_Bar through `view` in both the 2D and the 3D view (at the Focal_Slab depth in 3D), replacing the fixed 48-px `drawGrid` step loop; move the dashed box-boundary rect out to the §29 box-boundary pass; grid and scale bar are view-only and send no Command
    - Readable_Band default 40–120 CSS px; unit thresholds pm < 100, Å 100–1000, nm > 1000
    - Sibling modules under the 150-line rule
    - _Requirements: 35.1, 35.2, 35.3, 35.4, 35.5, 35.6, 35.7, 35.8_

  - [x] 28.3 Periodic stage clarity: box boundary and ghost fade/cull
    - Add `src/sim/renderGhost.js` (pure): `ghostAlpha(distOutsidePx, marginPx)` (a smooth fall from the base 0.28 at the box edge to 0 at the Ghost_Margin) and `ghostVisible(tileRect, canvasRect, marginPx)`; import `GHOST_MARGIN_FRAC` (0.12) from `src/sim/renderFit.js` (task 28.4, which runs first) so the ghost fade and the Zoom_Fit share one margin
    - Add a `drawBoxBoundary` pass to `src/sim/rendererFrame.js` (a clear dashed box outline in both views); revise `src/sim/rendererAtomPass.js` so the eight-tile ghost loop consults `ghostVisible` to skip off-margin tiles and `ghostAlpha` to fade the drawn ones, and `src/sim/rendererBonds.js` so the wrap-edge ghost bonds fade by the same alpha; keep ghosts unpickable (picking already reads primary atoms only)
    - Sibling modules under the 150-line rule
    - _Requirements: 36.1, 36.2, 36.3, 36.4, 36.7, 36.9, 41.7_

  - [x] 28.4 Aspect-ratio-aware Zoom_Fit, refit on every canvas change, zoom-out rubber-band, and soft pan limits
    - Add `src/sim/renderFit.js` (pure): `GHOST_MARGIN_FRAC` = 0.12; `fitRect(canvas, docked)` (the canvas minus the columns of the shown docked Floating_Panels; the whole canvas when none is docked or the columns would leave under `FIT_MIN_FRAC` = 0.4 of its width); `footprintScale(box, persp)` (`perspScale(D / 2, 0, camDistOf(box))` in 3D, 1 in 2D); `fitScale(box, marginFrac, rect, persp)` = `min(w / W, h / H) / ((1 + 2·m) · footprintScale)`, the limiting axis from both aspect ratios; and `refitCamera(cam, oldScale, newScale)` (zoom ≤ 1 → the fitted `{ zoom: 1, panX: 0, panY: 0 }`; otherwise keep the drawn scale and the pan, or the fitted camera if that scale is at or beyond the new fit; an unchanged scale changes nothing)
    - Add `src/pages/sandbox/sandboxFieldCameraLimit.js` (pure): `resistZoom`/`settleZoom` about zoom 1, the Zoom_Fit (`ZOOM_MIN` stays the hard floor), and `panBounds`/`clampPan`/`resistPan`/`settlePan` (per axis, on the projected box-plus-margin footprint: the Fit_Rect stays inside the footprint where the footprint is wider, and the pan is 0 where it is narrower, so part of the box always stays in the Fit_Rect)
    - Add `src/pages/sandbox/sandboxFieldFit.js`: `refit()` reads the canvas size and the docked panels' rects, writes `SimState.pxPerPm` (the fit scale) and `SimState.fitRect`, and applies `refitCamera` to the view settings before the redraw; `fitView()` sets zoom 1 and pan 0. Call `refit()` from the `#canvasContainer` ResizeObserver in `src/pages/sandbox/sandboxCanvas.js` `watchResize` (window resize, orientation change, fullscreen, header collapse), from a MutationObserver on the `#panelLayer` panels' reflected `state`/`dock`/`hidden` attributes (dock, undock, close), and after the 2D/3D switch in `src/components/molecules/physics-controls/physicsControlsHandlers.js`
    - Revise `src/sim/renderTransform.js` `viewTransform` so the projection centre is the Fit_Rect centre (default: the canvas centre, keeping today's output with no docked panel), and use the same centre in `src/sim/renderView.js` `buildView` (`offX`/`offY`), `src/pages/sandbox/sandboxFieldPointerGeom.js`, and `src/pages/sandbox/sandboxFieldCamera.js` `cameraFrame`
    - Revise `src/sim/experimentSync.js` `syncSceneState` to set the base scale through `fitScale` (replacing the 0.92 fill) and, on a Lab_Gallery load or a reset (flagged by the caller), zoom 1 and pan 0; revise `src/pages/sandbox/sandboxViewPersist.js` so a restored zoom is clamped to at least 1 and a restored pan to the soft pan limit (no record: the defaults, which are the Zoom_Fit centred)
    - Revise `src/pages/sandbox/sandboxFieldCamera.js` so `cameraUpdate`/`cameraWheel` resist the zoom-out and pan past the bounds while the gesture runs, `cameraEnd` settles them on release, and a refit during a gesture re-bases it; view-only, no Command
    - Sibling modules under the 150-line rule
    - _Requirements: 36.5, 36.6, 36.8, 36.10, 36.11, 36.12, 36.13, 36.14, 36.15, 36.16_

  - [ ]* 28.5 Property and example tests for gestures and camera
    - **Property 39: Touch gesture arbitration follows the pointer count and the Gesture_Window** (`src/pages/sandbox/sandboxFieldArbiter.test.js`)
    - **Property 40: The adaptive grid is world-anchored and stays in the readable band** (`src/sim/renderGrid.test.js`)
    - **Property 41: The scale bar label is the world length of the bar** (`src/sim/renderScaleBar.test.js`)
    - **Property 42: Periodic ghosts fade with distance and vanish beyond the margin** (`src/sim/renderGhost.test.js`)
    - **Property 43: The zoom-out and pan rubber-bands settle to their bounds** (`src/pages/sandbox/sandboxFieldCameraLimit.test.js`, including the pan limit keeping part of the box in the Fit_Rect)
    - **Property 50: The Zoom_Fit frames the whole box, centred, and meets the Fit_Rect on the limiting axis** (`src/sim/renderFit.test.js`)
    - **Property 51: A refit re-frames a fitted view and keeps a zoomed-in one** (`src/sim/renderFit.test.js`)
    - Plus example checks: a quick two-finger touch over an atom posts no `trap` then a camera gesture, a mouse drag on an atom still traps (desktop unchanged), the grid and scale bar draw in both views and send no Command, the box boundary draws and a pick never hits a Periodic_Ghost, and a zoom-out springs back; a wide box on a portrait canvas shows whole with the margin on every side; a Lab_Gallery load and a reset frame at zoom 1 and pan 0; a stored zoom of 0.5 restores as 1; resizing `#canvasContainer`, docking a panel, and switching 2D/3D each refit before the next drawn frame; re-run the `pointerType`-invariance regression (Property 13)
    - **Validates: Requirements 34.1, 34.4, 34.5, 34.7, 35.1, 35.2, 35.4, 35.5, 35.6, 35.7, 36.2, 36.3, 36.4, 36.5, 36.6, 36.7, 36.8, 36.10, 36.11, 36.12, 36.13, 36.14, 36.15, 36.16**

- [x] 29. Shell: toolbar labels, header, and panel affordances (tablet round 1 feedback, items 5–7)
  - [x] 29.1 Toolbar labels, long-press tooltips, Interaction_Contexts, the Explore_Tool, the handle and Tool_Chip, and the overflow-close fix
    - Add `src/components/organisms/app-toolbar/appToolbarLabels.js`: `labelsShown(profile, stored)` (on by default on a coarse Primary_Pointer, off on fine, overridden by a persisted `ui.toolbar.labels`); render the item `label` text under each `app-icon` when shown
    - Add a long-press tooltip (a small `appToolbarTip.js`): a 500 ms press shows the button's tooltip and suppresses the release activation; a tap activates; list the label beside each icon in the `more` menu (`appToolbarButtons.js`); add a persistent Toolbar_Handle while autohidden (`appToolbarHide.js`, `app-toolbar.css`)
    - Fix `src/components/organisms/app-toolbar/appToolbarActions.js` `activate` so choosing any item kind from the overflow closes the `more` menu and refocuses the more button (not only `popover` items); persist the labels flag in `ui.toolbar`
    - Add `src/utils/toolbarContexts.js` (pure; `src/utils/toolbarItems.js` is at its 150-line limit): `CONTEXTS` in order Explore (`explore`, `fit`), Push/pull (`tweezer`, `afm`, `hand`, `slingshot`), and Build (`place`, `erase`, `undo`; these render nothing until task 30 adds them), each with its label and tint (defaults `#60a5fa`, `#fb923c`, `#34d399`), and `contextOf(key)`; revise `src/components/organisms/app-toolbar/appToolbarTemplate.js` and `app-toolbar.css` to draw each context as a `role="group"` named by its label, with a separator, its tint, and its caption while the Toolbar_Labels show; the non-Tool controls follow in their existing `sep` groups, and `src/components/organisms/app-toolbar/appToolbarOverflow.js` moves them out first and keeps each context group whole
    - Add the Explore_Tool: an `explore` Tool with no Trap in `src/sim/trapToolRegistry.js` and its toolbar item; a router path (`src/pages/sandbox/sandboxFieldExplore.js` + `src/pages/sandbox/sandboxFieldRoute.js`) where a tap on an atom runs the existing tap-select and a one-pointer drag pans the Camera wherever it starts, sending no Command (refining Req 9.4 for this Tool only), while two or more pointers stay the Camera through the task 28.1 arbiter; add the `fit` Fit_View action calling `fitView()` (`src/pages/sandbox/sandboxFieldFit.js`, task 28.4); add the explore and fit Lucide glyphs to `scripts/build-icons.js` `ICON_MAP` and `src/utils/uiIcons.js`
    - Add `src/components/organisms/app-toolbar/appToolbarChip.js`: the pure `toolChipFace(view)` (the active Tool's icon and its context tint, the ToolbarView `element` when the Tool is `place`, and an accessible name naming the Tool, its context, and the tap action) and the Tool_Chip on the Toolbar_Handle (`appToolbarHide.js`); a chip tap fires the `toolbar-action` `default-tool`, which `src/pages/sandbox/sandboxEventsToolbar.js` maps to `deviceDefaultTool` (`src/pages/sandbox/sandboxFieldTool.js`) or, when the active Tool already is the default, to revealing the Toolbar; a tap on the handle outside the chip reveals the Toolbar
    - Keep the 44 px targets, keyboard operation, and accessible names of Req 17 (the Tool_Chip and the handle grip are separate 44 px targets, and the tint is never the only cue); sibling modules under the 150-line rule; `app-toolbar.js` and `toolbarItems.js` must not grow past 150 lines
    - _Requirements: 37.13, 38.1, 38.2, 38.3, 38.4, 38.5, 38.6, 38.7, 38.8, 38.9, 38.10, 38.11, 38.12, 38.13, 38.14, 38.15, 38.17, 38.18, 38.19_

  - [x] 29.2 Collapse the header into a Brand_Button and About_Sheet
    - Revise `src/index.html` and `src/pages/sandbox/sandbox-view.js`: hide `#appHeader` in the sandbox and give `#appShell` the full viewport height; add a `brand` item at the start of `src/utils/toolbarItems.js` and a `src/components/organisms/app-toolbar/appToolbarBrand.js` Brand_Button that opens the About_Sheet
    - Add an About_Sheet (a `floating-panel` or a small sheet) holding the branding, subtitle, and the pH / bond ΣE / last ΔH readouts moved from the header, keeping the `#readoutPh`/`#readoutEnergy`/`#readoutDeltaH` ids so `src/sim/uiReadouts.js` keeps writing them; record the auto-hide alternative in the design (done)
    - Brand_Button keeps the 44 px target, keyboard, and accessible name; sibling modules under the 150-line rule
    - _Requirements: 39.1, 39.2, 39.3, 39.4, 39.5, 39.6_

  - [x] 29.3 Floating panel grip, direct-transition buttons, closed-state persistence, and the Panels_Menu
    - Revise `src/components/molecules/floating-panel/floatingPanelTemplate.js` and `floating-panel.css` to draw a Panel_Grip on the move handle; add `src/components/molecules/floating-panel/floatingPanelButtons.js` with explicit collapse-to-`bar`, float-to-`window`, dock-to-`docked`, and close buttons calling `setState`/`close` directly
    - Add a `closed` flag to the panel record in `src/utils/panelState.js` (`loadPanel`/`savePanel`) and `floating-panel.js` so close hides the panel and persists `closed`; add a Panels_Menu (a Toolbar item or a More entry, `src/pages/sandbox/sandboxPanels.js`) that reopens a closed panel to a shown `window` state
    - Keep the Hide_All_Toggle, the `H` key (Req 3.14–3.16), and the Toolbar hide mode working; keep the 44 px targets, keyboard, and accessible names; sibling modules under the 150-line rule
    - _Requirements: 40.1, 40.2, 40.3, 40.4, 40.5, 40.6, 40.7_

  - [ ]* 29.4 Property and component tests for the shell
    - **Property 46: Closed-panel state persists and direct transitions set the named state** (`src/utils/panelState.test.js`)
    - **Property 52: The Tool_Chip shows the active Tool and its context and returns to the device default** (`src/components/organisms/app-toolbar/appToolbarChip.test.js`)
    - Plus component/example checks: `labelsShown` over coarse/fine profiles and the stored flag; labels render under the icons on a coarse toolbar and not a fine one; a long-press shows a tooltip without activating and a tap activates; the `more` menu lists labels; the Toolbar_Handle reveals an autohidden bar on a tap outside the Tool_Chip; choosing any item kind from the overflow closes the menu; the Explore, Push/pull, and Build groups render in order as named groups with their tints and, while labels show, their captions; the Tool_Chip shows on the autohidden handle and a chip tap returns to the default Tool; Fit_View frames at the fit; with the Explore_Tool active a tap on an atom selects and a drag that starts on an atom pans, each sending no Command, and a two-finger pinch is the Camera; the sandbox header is collapsed, the Brand_Button opens the About_Sheet, the canvas takes the full height, and the readouts keep their ids; the Panel_Grip renders, each direct-transition button sets its state or closes, a closed panel stays hidden on reload, the Panels_Menu reopens it, and `H` still hides all; the 44 px / keyboard / name checks for the new controls
    - **Validates: Requirements 37.13, 38.1, 38.2, 38.3, 38.4, 38.5, 38.6, 38.7, 38.8, 38.9, 38.10, 38.11, 38.12, 38.13, 38.14, 38.15, 38.17, 38.18, 38.19, 39.1, 39.2, 39.3, 39.4, 39.5, 40.1, 40.2, 40.3, 40.4, 40.5, 40.6, 40.7**

- [x] 30. Scene editing on touch: Add and Erase tools (tablet round 1 feedback, item 4)
  - [x] 30.1 Place_Tool and Element_Palette
    - Register a `place` Tool (no Trap) in `src/sim/trapToolRegistry.js` and its toolbar item in `src/utils/toolbarItems.js`; add `src/sim/sceneEditMru.js` (pure): `pushRecent(list, sym)` and `paletteOrder(recent, all)` (recent first, deduped, then the Element_Table order), persisted in `ui.palette`
    - Add the Element_Palette popover (reuse the Toolbar popover slot or a small component) listing the Element_Table in `paletteOrder`; add a placement path (`src/pages/sandbox/sandboxFieldPlace.js` + `sandboxFieldRoute.js`) so a Place_Tool empty-space tap calls `spawnAt(sym, p.x, p.y, charge)` at the tapped point (the Focal_Slab depth in 3D) through the existing addAtom channel, with the scene's spawn velocity; keep Shift+click placement on a fine pointer; record Molecule_Stamps as deferred
    - Put the `place` item in the Build context (`src/utils/toolbarContexts.js`); start the palette on the first `paletteOrder` element and pass the chosen element to the Toolbar as the ToolbarView `element`, so the Tool_Chip shows it while the bar is autohidden
    - Add `src/utils/modeChip.js` (pure): `modeChipFace(tool, element)` → "Placing" plus the element symbol for `place`, hidden for every non-editing Tool, whatever the autohide state; add `src/pages/sandbox/sandboxModeChip.js`: a `role="status"` chip over the canvas at the edge the Toolbar docks to, beside the Toolbar_Handle and clear of the Scale_Bar corner, with `pointer-events: none` so taps reach the active Tool, re-rendered when the Tool or the element changes; confirm a two-finger gesture with the Place_Tool active is the Camera and sends no `addAtom`
    - Sibling modules under the 150-line rule
    - _Requirements: 37.1, 37.2, 37.3, 37.7, 37.8, 37.10, 37.11, 37.12, 37.13, 37.14, 37.15, 38.11, 38.16_

  - [x] 30.2 Erase_Tool with atom/molecule second-tap and Edit_Undo
    - Register an `erase` Tool in `src/sim/trapToolRegistry.js` and its toolbar item; add `src/pages/sandbox/sandboxFieldErase.js` (pure): `eraseTarget(prev, hitAtomId, moleculeOf, now)` — first tap an atom, a second tap within the Erase_Window (`ERASE_WINDOW_MS` = 500) on the same molecule the whole molecule; the router applies it through `removeAtom(id)` per the existing removeAtom channel
    - Add `src/sim/sceneEditUndo.js`: a one-level Edit_Undo of the last add (remove the added id) or erase (re-add the atom(s) from the pre-erase Snapshot through `createAtom`); if re-add cannot reproduce the atom id deterministically for parity, defer Edit_Undo and record the reason in the design (done)
    - Put the `erase` item and, where built, the Edit_Undo `undo` action in the Build context (`src/utils/toolbarContexts.js`); extend `src/utils/modeChip.js` `modeChipFace` with the "Erasing" face (warning red `#f87171`) so `src/pages/sandbox/sandboxModeChip.js` shows it while the Erase_Tool is active; confirm a two-finger gesture with the Erase_Tool active is the Camera and sends no `removeAtom`
    - Sibling modules under the 150-line rule
    - _Requirements: 37.4, 37.5, 37.6, 37.9, 37.10, 37.11, 37.12, 37.13, 38.11_

  - [ ]* 30.3 Property and example tests for scene editing
    - **Property 44: The erase target narrows atom then molecule, in reverse of the Selection** (`src/pages/sandbox/sandboxFieldErase.test.js`)
    - **Property 45: The Element_Palette orders the most recently placed first without duplicates** (`src/sim/sceneEditMru.test.js`)
    - **Property 53: The Mode_Chip is shown exactly while an editing Tool is active** (`src/utils/modeChip.test.js`)
    - Plus example checks: a Place_Tool empty-space tap sends one `addAtom` at the tapped world point (at the slab depth in 3D), an Erase_Tool tap sends `removeAtom`, Shift+click still places on a fine pointer, and Edit_Undo of the last add removes the added id and of the last erase re-adds the atom (or, where deferred, the deferral is recorded); a two-finger pinch with the Place_Tool or the Erase_Tool active sends no `addAtom` or `removeAtom` and moves the Camera; the Mode_Chip shows while the Toolbar is autohidden, is a `role="status"` element, and a tap at its position still places; the Place, Erase, and Undo items draw in the Build group; the Tool_Chip shows the chosen element with the Place_Tool active
    - **Validates: Requirements 37.2, 37.3, 37.5, 37.6, 37.8, 37.9, 37.11, 37.12, 37.13, 37.14, 37.15, 38.11, 38.16**

- [x] 31. Renderer consistency: readout, toggle state, and Canvas_LOD (tablet round 1 feedback, item 8)
  - [x] 31.1 Renderer_Readout and the fallback console note
    - Add a Renderer_Readout section to the Developer_Drawer (`src/index.html`, a small component or drawer block) reading `pageOrbitals()?.state()` (`src/pages/sandbox/sandboxOrbitals.js`): WebGPU available / lost / absent (from the adapter, the loss reason, and whether `navigator.gpu` exists), the renderer kind drawn, and the atom count against `CANVAS_SPLAT_MAX_ATOMS` and the WebGPU path
    - Add a console note when the renderer first falls to the plain glow because the atom count is over the threshold without WebGPU (the device-loss note already logs); refresh the readout at most once per render frame while the drawer section is open
    - Sibling modules under the 150-line rule
    - _Requirements: 41.1, 41.6_

  - [x] 31.2 Disabled / explanatory Cloud_Mode toggle
    - Surface a `canDrawClouds` flag from the orbital layer (`src/pages/sandbox/sandboxOrbitals.js`); revise `src/utils/toolbarItems.js` `toolbarFace` for `clouds` and the "Gaussian Splats" render toggle so that when the active renderer cannot draw clouds they show a disabled or explanatory face with a reason, and stay active while clouds can draw
    - Sibling modules under the 150-line rule
    - _Requirements: 41.2, 41.3_

  - [x] 31.3 Canvas_LOD: nearest-N clouds plus glow for the rest
    - Add `src/sim/splat/splatLod.js` (pure): `nearestForClouds(atoms, focus, selection, max)` partitioning the `max` (= `CANVAS_SPLAT_MAX_ATOMS`) atoms nearest the Selection then the Camera focus into the cloud set and the rest into the glow set (disjoint, covering, cloud set ≤ max)
    - Wire it into `src/sim/splat/splatChoice.js` / `src/pages/sandbox/sandboxOrbitals.js` / `src/sim/splat/splatCanvas.js` so that above the threshold on the splat-canvas path the cloud set draws clouds and the Canvas_Renderer draws the plain glow for the rest, used only when the measured per-frame budget holds (measure on knallgas_3d against the Req 18 budgets); otherwise keep the plain glow and the §31.2 explanatory toggle; the §28.3 ghost fade and cull apply on both paths
    - Sibling modules under the 150-line rule
    - _Requirements: 41.4, 41.5, 41.7_

  - [ ]* 31.4 Property and example tests for renderer consistency
    - **Property 47: Canvas_LOD draws clouds for the nearest atoms and glow for the rest** (`src/sim/splat/splatLod.test.js`)
    - Plus example/component checks: the Renderer_Readout over injected states (available / lost / absent, the kind, the counts); the Cloud_Mode toggle disabled with a reason on the plain-glow path and active otherwise; and the Canvas_LOD on/off selection against a budget flag; the perf harness re-measures the Canvas_LOD cost on knallgas_3d
    - **Validates: Requirements 41.1, 41.2, 41.3, 41.4, 41.5**

- [x] 32. Audio follow-ups: remembered enable and the Tool_Channel (tablet round 1 feedback, item 9)
  - [x] 32.1 Audio_Arm: remember the enable preference
    - Add an `arm` boolean to `ui.audio` in `src/utils/audioPrefs.js` (default off; `sanitizeAudioPrefs` keeps it, migration leaves older records off); revise `src/pages/sandbox/sandboxEventsControls.js` and `src/utils/audioSynth.js` so enabling sets `arm` and disabling clears it, and on a load with `arm` true the page registers a one-shot first-gesture listener (pointerdown/pointerup/keydown) that calls `initAudioIfNeeded()` with the Soft_Start and then removes itself, creating no AudioContext before the gesture
    - Keep the live master enable and the master mute unpersisted (Req 42.6, justified in the design); the Toolbar Audio toggle shows the armed/sounding state on load (`src/pages/sandbox/sandboxEventsToolbar.js`)
    - `audioEngine.js` / `audioSynth.js` must not grow past 150 lines; sibling helper if needed
    - _Requirements: 42.1, 42.2, 42.3, 42.4, 42.5, 42.6, 42.7_

  - [x] 32.2 Tool_Channel and interaction sounds
    - Add a `tool` Mixer_Channel (events submix, default 0.5, Calm cap `CALM_SCALE`, +6 dB top) to `src/utils/audioChannels.js` (`CHANNELS`, `CHANNEL_NAMES`, `MIX_DEFAULTS`, `CALM_CAPS`), leaving it at its default when migrated from an older record (extending the Req 33.39 migration); add the Tool_Channel fader, mute, and meter row to `src/components/molecules/audio-mixer/*`
    - Add `src/utils/audioTool.js` (reads Snapshots and UI events only, no Command): `grabTick`/`releaseTick` soft ticks, `tetherHum(f)` a quiet sine whose pitch rises with the Trap force fraction |F|/cap, `launchSwoop(energy)` on a Slingshot release, and `placeBlip(el)`/`eraseBlip(el)` pitched from `elementNote` (`audioElement.js`), all played on the `tool` channel; fire the grab/release/launch hooks from the Tool and Slingshot paths (`trapTool.js`, `sandboxFieldAim.js`), the place/erase hooks from task 30, and read the held Trap each frame for the tether hum
    - `audioEngine.js` must not grow past 150 lines; sibling modules under the 150-line rule
    - _Requirements: 42.8, 42.9, 42.10, 42.11, 42.12, 42.13, 42.14_

  - [ ]* 32.3 Property and example tests for the audio follow-ups
    - **Property 48: Audio arm persists and starts audio on the first gesture** (`src/utils/audioPrefs.test.js` for the persistence half; `src/utils/audioSynth.test.js` / `audioEngine.test.js` for the first-gesture start with no AudioContext before the gesture)
    - **Property 49: The Tool_Channel obeys the silence and Calm rules and the tether hum tracks the force** (`src/utils/audioChannels.test.js` plus an OfflineAudioContext render that a muted Tool_Channel source does not reach the output; `src/utils/audioTool.test.js` for the tether hum pitch non-decreasing in |F|/cap)
    - Plus example checks: the four-fader migration leaves `tool` at its default; the Toolbar Audio toggle shows the armed state on load; and the mixer's Tool_Channel row has a fader, mute, and meter at the 1024×768 and 768×1024 reference viewports
    - **Validates: Requirements 42.1, 42.2, 42.3, 42.4, 42.5, 42.6, 42.7, 42.8, 42.10, 42.12, 42.14**

- [x] 33. Checkpoint - Tablet round 2
  - Ensure all node and browser tests pass; the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical (no kernel change in tasks 28–32); the check-only spec.js scopes (`code lines`, `tests`, `imports`) are clean for the changed files (every changed JS file ≤ 150 lines after formatting; `audioEngine.js` and `app-toolbar.js` not grown past 150)
  - Confirm the perf budgets hold (the accepted Trap-drawn tail aside) and measure the ghost-tile culling (that off-margin tiles are not drawn) and the Canvas_LOD cost on knallgas_3d
  - Run a Playwright touch check at 1024×768 and 768×1024 (and a Pixel-Tablet-like 1600×2560 at DPR 2 if useful) for two-finger camera over atoms, Add/Erase, toolbar labels and long-press tooltips, panel close/reopen, the remembered audio pref, the framing across a landscape-to-portrait rotation and a panel dock (the whole box with a margin on every side), the Interaction_Context groups, the Tool_Chip on the autohidden handle, and the Mode_Chip; capture screenshots into `.check/`
  - Commit and push to `physics-platform-buildout` in logical commits that stage explicit paths, without force
  - Stop for the maintainer's next tablet round. Ask the user if questions arise.

- [x] 34. Retire the legacy Spawn popover and periodic picker (tablet round 2 feedback)
  - [x] 34.1 Retire the Spawn popover and periodic picker
    - Toolbar item: remove the `spawn` item from `src/utils/toolbarItems.js`, its Toolbar_Label from `src/utils/toolbarText.js`, and `spawn: 'atom-plus'` from `src/utils/uiIcons.js`. Remove the `'atom-plus'` composite from `scripts/iconComposites.js` and its row from `THIRD_PARTY_NOTICES.md`. Rebuild `src/icons.json` with `node scripts/build-icons.js`. Remove `spawn` from `OVERFLOW_ORDER` in `src/components/organisms/app-toolbar/appToolbarOverflowKeys.js`, keeping the rest of the order; Lab stays first in its own `sep` group
    - Popover container: remove `.tb-pop`/`[data-tb-pop]` from `appToolbarTemplate.js` and `POPOVER_ID` from `appToolbarButtons.js` (and its re-export). Change `adopt` in `appToolbarSlot.js` to wait for the About_Sheet body, the Panels_Menu, and the Element_Palette only, and to drop any other content child with one console warning naming its key. Remove the `.tb-pop` rules from `app-toolbar.css` and `app-toolbar-items.css`. Keep the `popover` kind and the `appToolbarActions.js` popover rules for `brand` and `panes`
    - Page: remove the `#spawnPopover` block from `src/index.html`, and its description from the comment above `<app-toolbar>`
    - Picker: delete `src/sim/elementPicker.js` and `src/sim/elementPickerGrid.js`. Move `spawnAtWorld` unchanged into a new `src/sim/atomSpawn.js` and import it from there in `src/pages/sandbox/sandboxFieldPointer.js`. Drop the px wrapper `spawnAt`
    - Bindings: in `src/pages/sandbox/sandboxEventsField.js`, remove `bindSpawn` (the select fill, "+ Spawn", "Browse Table") and the picker import. In `src/pages/sandbox/sandboxEventsSpawn.js`, remove the dead `.spawn-btn` loop and the "+H⁺" and "+OH⁻" handlers, keeping the drawer catalog's `.spawn-mol-btn` binding and `clearAll`
    - Palette state: in `src/pages/sandbox/sandboxPalette.js`, remove `select()` and the select mirror in `changed` and `bindPalette`, so the palette alone holds the armed element and charge. Shift+click (`sandboxFieldPointer.js`) already places with `armed()`, so confirm it still does on a fine pointer
    - Centre_Place: add `src/utils/centrePlace.js` (pure) with `centrePlacePoint(rect, isFree, step)`: the Fit_Rect centre, then rings of radius k·step with 6k points from angle 0 counter-clockwise, skipping points outside the Fit_Rect, returning the first free point or null. Expose the page placer as `pagePlacer()` from `sandboxFieldPointer.js`, the `pointerTrapTool()` pattern. In `src/pages/sandbox/sandboxPaletteView.js`, add the 44 px "Place at centre" button after the Charge row, named "Place O at the centre of the view" with the armed symbol, plus a polite `role="status"` line. Bind the button in `sandboxPalette.js` or a sibling: the Fit_Rect (`fitRect`, `renderFit.js`), an `isFree` test from `pickAtom` and `pickRadiusPx()` plus the points placed since the last drawn frame, then `pagePlacer()` at the chosen point. The palette stays open with focus on the button. With no Free_Point, place nothing and show "No free spot in view: zoom out or erase some atoms"
    - Hint: on a fine Primary_Pointer, the palette hint reads "Pick an element, then tap empty space, or Shift+click anywhere"
    - Comments that describe the retired controls: update them in `app-toolbar.js`, `appToolbarSlot.js`, `appToolbarTemplate.js`, `appToolbarActions.js`, `sandboxEventsToolbar.js`, `sandboxEvents.js` (`bindPalette` no longer waits for the select), `src/utils/toolbarContexts.js`, `sandboxFieldPlace.js`, `src/data/elementsDisplay.js`, and the `README.md` file tree
    - Tests that name the retired item or popover: in `app-toolbar.test.js`, `app-toolbar-keys.test.js`, `app-toolbar-overflow.test.js`, and `app-toolbar-tip.test.js`, retarget the `spawn` popover cases to the About_Sheet (`brand`), keeping what each covers (Escape returns focus, an outside press closes, Tab reaches the content, an overflowed popover item opens its own popover and closes More). Drop `spawn` from `OWN` in `app-toolbar-bind.test.js`. Drop the select-mirror case from `app-toolbar-place.test.js`. Fix the comment in `app-toolbar-hide.test.js`. Use `place` for the Default_Tools list and `brand` for `face('spawn')` in `src/utils/toolbarState.test.js`. Use `panes` instead of `popover: 'spawn'` in `src/utils/toolbarItems.test.js`. Update the overflow row expectations to the re-measured rows
    - Confirm the pH readout follows a placed H at q = +1 (it refreshes with the Inspector). Re-measure the row and More layouts at 390, 768, 1024, and 1280 px, and record them, the Centre_Place decisions, and any deviation as "As built (task 34.1)" in design §36
    - Per the File_Size_Gate timing (Req 19.10), a changed file over its limit (for example `sandboxFieldPointer.js` at 148 lines) is a flag in the task report, not a blocker; checkpoint 35 decomposes it
    - _Requirements: 19.10, 43.1, 43.2, 43.3, 43.4, 43.5, 43.6, 43.7, 43.8, 43.9, 43.10, 43.11, 43.12, 43.13, 43.14, 43.15, 43.16, 43.17, 43.18_

  - [ ]* 34.2 Property and example tests for the retirement
    - **Property 54: The Centre_Place point is the nearest Free_Point inside the Fit_Rect** (`src/utils/centrePlace.test.js`)
    - **Property 55: The Element_Palette holds the one armed element and charge every placement uses** (`src/pages/sandbox/sandboxPalette.test.js`)
    - Plus example checks:
      - The Toolbar has no `spawn` item on the row or in More at 390 px, and `OVERFLOW_ORDER` is the old order without `spawn`, every key naming an item.
      - Lab leads the first `sep` group after the contexts, and the Default_Tools list holds `place`.
      - The page boots with no `#spawnPopover`, `[data-tb-pop]`, or `#elementPickerOverlay`, and with no error; `adopt` drops an unknown popover child with one warning.
      - A fine-pointer Shift+click places the armed element and charge at the cursor.
      - The palette shows 16 element toggles and 3 charges, and names Shift+click on a fine pointer only.
      - The Centre_Place button is 44 × 44, keyboard-reachable, and named with the armed symbol. One activation sends one `addAtom` near the Fit_Rect centre at the slab depth, notifies `onAtomPlaced` once, and keeps the palette open; a full view sends nothing and fills the status line.
      - The drawer catalog's OH⁻ +Spawn adds O at q −1 and H.
      - The icon tests pass on the rebuilt `src/icons.json`.
    - **Validates: Requirements 43.1, 43.2, 43.3, 43.4, 43.5, 43.6, 43.7, 43.8, 43.9, 43.10, 43.11, 43.12, 43.14, 43.15, 43.16**

- [x] 35. Checkpoint - Tablet round 2: legacy Spawn retired
  - Ensure all node and browser tests pass (`node scripts/test.js node`, `node scripts/test.js browser`). The Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical through `npm run check`, because task 34 changes no kernel file
  - After the tests pass, run the File_Size_Gate over the files changed since checkpoint 33 (`git diff --name-only` against its commit, plus uncommitted changes): `node scripts/spec.js code lines`, `node scripts/spec.js tests`, `node scripts/spec.js imports`, and the docs line check, `node --input-type=module -e "import { check } from '@techninja/clearstack/lib/check.js'; await check(process.cwd(), 'docs');"` (not `node scripts/spec.js docs`, which runs the docs tool). Decompose each changed file over its limit (code 150, tests 300, docs 500) with the design §17 method and re-run the tests before committing. List the pre-existing violations in untouched files and leave them (Req 19.11–19.13)
  - Search `src/`, `scripts/`, `README.md`, and `THIRD_PARTY_NOTICES.md` for the retired ids and modules (`spawnPopover`, `spawnElementSelect`, `spawnChargeSelect`, `btnSpawnSelected`, `btnOpenPicker`, `btnSpawnProton`, `btnSpawnHydroxide`, `elementPicker`, `data-tb-pop`, `POPOVER_ID`, `atom-plus`) and find none (Req 43.17)
  - Run a quick Playwright check on the served sandbox at 1024×768 with touch and at 1280×800 with a mouse. Check that a Place_Tool tap and the Centre_Place still place, that a Shift+click on the desktop places the armed element at the cursor, and that no Spawn control remains on the row, in More, or in the page. Save screenshots into `.check/`
  - Commit and push to `physics-platform-buildout` in logical commits (for example the retirement, the Centre_Place, and the tests and spec) that stage explicit paths, without force. Leave the maintainer's `src/components/atoms/app-button/` changes and other specs' files unstaged (Req 19.8)
  - Stop for the maintainer. Ask the user if questions arise.
  - _Requirements: 19.11, 19.12, 19.13, 19.14, 43.17, 43.18_

- [x] 36. Startup loader and File_Size_Gate scope (tablet round 2 follow-up)
  - [x] 36.1 Add the Startup_Loader and fix the start-up flash
    - Page (`src/index.html`):
      - Replace the one-line style at line 8 with the inline `<style id="bootCss">`. It holds the loader layout with a system font stack, the atom animation and its `prefers-reduced-motion` rule, the hide rule `html:not([data-ready]) body > :not(#startupLoader, #liveReloadPill) { visibility: hidden }`, the fade, and the 60 s CSS reveal of the static reload link.
      - Add `#startupLoader` as the first child of `<body>`: the inline SVG atom, the title, the `role="status"` stage line, the six-stage `<ol>` with `styles` in progress, a hidden `role="alert"` block with the Retry button, and the "Still starting? Reload the page" link (`href=""`).
      - Move `tokens.css`, `components.css`, the fonts preconnects and stylesheet, and the Tailwind `<script>` from `<head>` to just after the loader, in their current order. Keep the importmap in `<head>`.
      - Add `aria-busy="true"` to `#appShell` and `id="appScript"` to the `sandbox-view.js` script, with `<script type="module" src="/pages/sandbox/sandboxBoot.js">` before it.
    - Model: add `src/utils/bootStages.js` (pure). `createBoot(stages, { timeoutMs })` returns `done`, `fail`, `tick`, and `state`, with the rules of design §38:
      - `done` may arrive in any order;
      - `frame` counts only after the other five stages are done;
      - the first failure is terminal;
      - `ready` turns true once;
      - the Stage_Timeout (45 s) runs on the current stage.
    - Controller: add `src/pages/sandbox/sandboxBoot.js`, plus siblings such as `sandboxBootStyles.js` for the styles probe and the 3 s font cap where needed. It:
      - renders the state into the loader and runs `tick` each second;
      - listens for `error` on `#appScript`, and checks the stylesheet `error` events, `window.tailwind`, and the `.sr-only` probe;
      - sets `<html data-ready>` and `aria-busy="false"` once, then fades the loader, or hides it at once under Reduced_Motion;
      - on a failure, shows the stage-named message with focus on Retry (`location.reload()`) and logs `[qas] boot failed:`;
      - adds the `qas:boot:<key>` and `qas:ready` performance marks and logs the one boot-timing line;
      - removes the static reload link as soon as it runs.
    - Reporters:
      - `src/pages/sandbox/sandbox-view.js` reports `app` after its binding block, and `scene` after the boot load on both paths (`rehydrateWasm`, or the second `loadPreset`). It reports `frame` from `loop()` after `renderFrame()`, once the orbital layer's `ready()` settles or 2 s pass. It passes `{ onStage, onFail }` to `initWasm`.
      - `src/sim/wasmBridge.js` takes the hooks and reports `kernel` failed from its catch.
      - `src/sim/simClientPort.js` forwards the Worker's `error` and `messageerror`. `src/sim/simClient.js` rejects `ready` on them. `src/sim/simClientInbox.js` handles `booting`.
      - `src/sim/simWorker.js` posts `{ type: 'booting' }` in its browser branch before `await kernel.default()`. Leave the node branch unchanged.
      - `loadPreset` in `src/sim/presets.js` returns its load promise.
    - Wait helpers: add `document.documentElement.hasAttribute('data-ready')` to `waitReady` in `scripts/perf/perfProbe.js` and to the sandbox wait in `scripts/diag/orbitalGalleryPage.js`. Make `shellFrame` in `src/components/organisms/app-toolbar/app-toolbar-brand.test.js` mark its iframe's `<html data-ready>`. Leave the `.check/` scratch scripts.
    - Measure time to loader-visible and time to first frame from the marks. Do this at 1024×768 with touch and 1280×800 with a mouse, both unthrottled and under the checkpoint 37 profile.
    - Record the measurements, the stage times, the files, and any deviation as "As built (task 36.1)" in design §38. Add the new modules to the `README.md` file tree.
    - Per the File_Size_Gate timing (Req 19.10), a changed file over its limit is a flag in the task report, not a blocker; checkpoint 37 decomposes it. Likely candidates: `perfProbe.js` (148 lines before the change), `orbitalGalleryPage.js` (146), and `wasmBridge.js` (130).
    - _Requirements: 19.10, 44.1, 44.2, 44.3, 44.4, 44.5, 44.6, 44.7, 44.8, 44.9, 44.10, 44.11, 44.12, 44.13, 44.14, 44.15, 44.16, 44.17, 44.18, 44.19, 44.20, 44.21, 44.22, 44.23, 44.24, 44.25, 44.26_

  - [x] 36.2 Exclude `.check/` from the spec checks
    - Before the change, run `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports`, plus the docs line check: `node --input-type=module -e "import { check } from '@techninja/clearstack/lib/check.js'; await check(process.cwd(), 'docs');"`. Record each violation count (on 2026-12-11: code 15, tests 1, imports clean over 428 files, docs 9)
    - Add `.check` (no trailing slash) to `SPEC_IGNORE_DIRS` on line 8 of the tracked `.env`, keeping the existing entries. Leave `.env.local`, `SPEC_DOCS_IGNORE`, and `clearstack.spec.js` unchanged; `loadConfig` merges the lists
    - Re-run the four checks. Record in design §37 the after counts (expected code 12, tests 1, imports clean, docs 3) and the files that dropped out
    - Confirm that no git-ignored folder missing from `SPEC_IGNORE_DIRS` holds `.js`, `.css`, or `.md` files (on 2026-12-11 `wasm-kernel/target-t540` and `target-t540b` held none), and add any that does
    - _Requirements: 19.15, 19.16, 19.17, 19.18_

  - [ ]* 36.3 Property and example tests for the startup loader
    - **Property 56: The Boot_Stages advance in order and Page_Ready is set exactly once after the first frame** (`src/utils/bootStages.test.js`)
    - Plus example checks:
      - `src/index.html`, node, static:
        - `#bootCss` comes before every `<link rel="stylesheet">` and `<script>`, and `<head>` holds no external stylesheet or script.
        - `#startupLoader` is the first element of `<body>`, with its group name, the `role="status"` line, six stages with `styles` in progress, the Retry button, and the static reload link.
        - The hide rule excludes only `#startupLoader` and `#liveReloadPill`, and `#appShell` starts with `aria-busy="true"`.
      - The controller on a fixture loader, in the browser:
        - Each `done` updates the list and the stage line.
        - Page_Ready sets `data-ready` once and `aria-busy="false"`. The loader then takes no pointer input and is hidden after the fade, or at once under a Reduced_Motion stub.
        - A failure shows the alert with the stage label, focuses Retry, and logs once. Retry calls `reload` on an injected location.
        - A fake clock past 45 s fails the current stage as timed out.
        - One mark per stage plus `qas:ready` is added.
      - The loader fits 390 × 844, 768 × 1024, 1024 × 768, and 1280 × 800 with no scroll, and Retry is at least 44 × 44.
      - The Sim_Worker client: a Worker `error` before `ready` rejects `ready` and reports `kernel` failed, and `booting` reports `worker`. The node-branch worker posts no `booting`.
      - The Live_Reload_Pill shown while the loader is up is the element at its own centre, and `liveReload.test.js` passes unchanged.
    - **Validates: Requirements 44.2, 44.3, 44.4, 44.5, 44.6, 44.8, 44.9, 44.10, 44.11, 44.12, 44.13, 44.14, 44.15, 44.16, 44.17, 44.18, 44.19, 44.20, 44.21, 44.22, 44.23**

- [x] 37. Checkpoint - Tablet round 2 follow-up: startup loader and gate scope
  - Ensure all node and browser tests pass (`node scripts/test.js node`, `node scripts/test.js browser`). The Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical through `npm run check`: task 36 changes no Physics_Kernel file, and the worker posts `booting` only in its browser branch
  - After the tests pass, run the File_Size_Gate over the files changed since checkpoint 35 (`git diff --name-only` against its commit, plus uncommitted changes). The gate now runs without `.check/` and covers `node scripts/spec.js code lines`, `tests`, and `imports`, plus the docs line check through `check(process.cwd(), 'docs')`
    - Decompose each changed file over its limit with the design §17 method, and re-run the tests before committing
    - List the pre-existing violations in untouched files and leave them (Req 19.11–19.13). On 2026-12-11 these were 12 code files under `scripts/`, `scripts/validate/fidelity.test.js`, `UPGRADE_TODO.md`, `docs/physics-engine.md`, and `docs/physics-gaps.md`
  - Run a live Playwright check on the served sandbox at 1024×768 with touch and at 1280×800 with a mouse, each unthrottled and throttled
    - Throttle through a CDP session: `Network.emulateNetworkConditions` with Chrome DevTools' 3G values (562.5 ms latency, 180 000 B/s down, 84 375 B/s up) and `Emulation.setCPUThrottlingRate` at rate 4
    - Capture frames about every 50 ms from navigation until 1 s after Page_Ready (`Page.startScreencast`, or a `page.screenshot` loop) into `.check/cfui-37/`
    - An init script records on every animation frame until Page_Ready whether any of these is visible: the page heading, `#aboutSheet`, the Developer_Drawer sections, the Floating_Panel content, `#expGuideHud`, `#speedBadge`, or `#tensionHud`. The trace must show none, and the frames must show only the loader, then the styled shell, with no legacy or unstyled content
    - Record the stage marks and the time to first frame in design §38
  - Run the forced-failure cases. First abort one app module with `page.route`. Then abort the Wasm fetch with `context.route('**/*.wasm')`; if the worker's fetch is not intercepted, record that and force a timeout with `page.clock` instead
    - Each run must show the stage-named message and a focused Retry, never a blank or half-drawn page
    - Lift the route, press Retry, and check that the page reaches Page_Ready
    - Also check the Live_Reload_Pill above the loader, a `?live=off` load, and a Reduced_Motion load (no fade, a static figure)
  - Commit and push to `physics-platform-buildout` in logical commits that stage explicit paths, without force: for example the gate scope (`.env`), the Startup_Loader and its reporters, the tests, and the spec. Leave the maintainer's `src/components/atoms/app-button/` changes and other specs' files unstaged (Req 19.8)
  - Stop for the maintainer. Ask the user if questions arise.
  - _Requirements: 19.11, 19.12, 19.13, 19.14, 19.15, 19.16, 44.1, 44.2, 44.16, 44.20, 44.21, 44.22, 44.24, 44.26_

- [ ] 38. Accordion toolbar groups and the View group (tablet round 3, items 1, 2, and 7)
  - [ ] 38.1 Build the group model and the Group_Layout
    - Add `src/utils/toolbarGroups.js` (pure) with the design §39 table:
      - `GROUPS`, the eight Toolbar_Groups with key, label, tint, icon, and members. The Tool_Groups are built from `CONTEXTS`.
      - `EXPAND_ORDER`, `FOLD_ORDER`, and `PINNED` (`pause`, `step`).
      - `groupOf(key)`, and `groupFace(group, view)`: the icon (the active Tool's icon in a Tool_Group holding it), tint, Toolbar_Label, `expanded`, and accessible name.
    - Add `src/utils/toolbarGroupLayout.js` (pure), replacing the model of `appToolbarOverflowKeys.js`:
      - `rowWidth(entries, m)` over per-key widths;
      - `groupLayout(groups, m, mode)`, which collapses, folds by the Fold_Order (the Menu_Group forms once two groups fold), expands a prefix of the Expand_Order while the row fits, and places the open tray inline or below;
      - `tabStops(focusKey, layout, openGroup)`;
      - `trayStep(state, event)`, the open/close reducer of the §39 state diagram.
    - In `src/utils/toolbarContexts.js`, take `fit` out of the Explore context and `chamber` out of the Radiation context. `toolbarGroups.js` puts both in View. Check that `contextOf('fit')` returning null leaves the Tool_Chip unchanged.
      - The Radiation context is `source geiger chamber analysis` since subatomic-expansion task 13.17 landed (`ANALYSIS_ITEM` in `toolbarRadiation.js`). After this change it is `source geiger analysis`, and task 39.3 adds `subatomic` first. `analysis` keeps the enabled face `radiationFace` gives it while the layer is off.
    - In `src/utils/toolbarState.js`, add `groupMode` (`'auto'` or `'compact'`) to `loadToolbar` and `saveToolbar`. It is written only once set, and a missing or unknown value restores `'auto'` with the rest of the record kept.
    - In `src/utils/toolbarText.js`, add the group labels (App, Explore, Push/pull, Build, Radiation, Scene, View, Sound) and change `more` to "Menu"
    - _Requirements: 45.1, 45.2, 45.3, 45.4, 45.5, 45.6, 45.7, 45.10, 45.15, 45.16, 45.18, 45.19, 45.20, 45.21, 45.23, 45.24, 45.25, 45.33_

  - [ ] 38.2 Render the groups in `<app-toolbar>` and retire the "more" menu
    - This replaces the overflow that, since subatomic-expansion task 13.17 ranked `analysis` first of the context controls in `OVERFLOW_ORDER`, puts Step in "more" at 768 px, Audio at 1280 px, and the Developer_Drawer button at 1440 px (its checkpoint 14, finding 6). Pause and Step become Pinned_Controls at every width.
    - Replace `appToolbarOverflow.js` and `appToolbarOverflowKeys.js` with `appToolbarGroups.js`:
      - `measureRow` reads per-key widths, including Toolbar_Labels wider than 44 px, after `document.fonts.ready`;
      - `fitGroups` sets `host.layout`;
      - `watchGroups` refits on mount resizes.
    - Add the host fields `layout`, `openGroup`, and `groupMode`. Remove `overflow`, `MORE_KEY`, and `#toolbarMore`.
    - `appToolbarTemplate.js` and `appToolbarButtons.js` draw the Group_Buttons (disclosure buttons with `aria-expanded` and `aria-controls`), the inline tray slot, the tray below the bar, and the Menu_Group tray with one labelled section per folded group.
    - Replace `appToolbarSlot.js::placeOverflow` with `placeGroups`, moving each button element as today so that bindings and focus survive.
    - `appToolbarActions.js` handles:
      - a tap on a Group_Button (open, switch, or close);
      - a member choice (run, then close);
      - a member that opens a popover (close the tray, open the popover);
      - an outside press through the existing capturing `pointerdown` handler;
      - Escape, which returns focus to the Group_Button;
      - Enter, Space, and ArrowDown on a Group_Button, which focus the active or the first member;
      - arrow keys, Home, and End in the tray, with the row and the open tray as two roving stops.
    - `appToolbarTip.js` gives Group_Buttons their long-press tooltip, which names the members and leaves the group closed.
    - Add `app-toolbar-groups.css` with a 120 ms fade-and-slide, and none under `prefers-reduced-motion`.
    - The App group leads the row with the brand glyph, and its About member opens the About_Sheet as the Brand_Button did. The Tool_Chip and the Mode_Chip stay unchanged.
    - `src/pages/sandbox/sandboxRadiationAnalysis.js::focusToggle` and `sandboxPanelsMenu.js::focusMenuItem` focus the closing toggle "or the more button holding it". Make them focus the Group_Button of the group holding the toggle, or the Menu_Group when that group is folded.
    - Migrate the toolbar tests as the design §39 table lists:
      - `app-toolbar-overflow.test.js` becomes `app-toolbar-groups.test.js`;
      - update `-compact`, `-keys`, `-fullscreen`, `-bind`, `-panes`, `-place`, `-radiation`, `-chamber`, `-rays`, `app-toolbar.test.js`, `appToolbarLabels.test.js`, and the `src/utils/toolbar*.test.js` files to reach each control through its group;
      - update `-audio`, `-brand`, `-clouds`, `-hide`, `-move`, and `-tip` too, which reach controls through "more" since subatomic-expansion's group 13.
    - Measure the Group_Layout on the served page at 390 × 844, 768 × 1024, 800 × 1280 (the Pixel Tablet in portrait), 1024 × 768, and 1280 × 800 with touch, and at 1280 × 800 with a mouse. Record it, what replaced `OVERFLOW_ORDER`, and any deviation as "As built (task 38.2)" in design §39.
    - Per the File_Size_Gate timing (Req 19.10), a changed file over its limit is a flag in the task report, not a blocker. Likely candidates: `app-toolbar.js` and `appToolbarActions.js` (150 lines each), and `appToolbarTemplate.js` (149).
    - _Requirements: 19.10, 45.4, 45.5, 45.6, 45.7, 45.8, 45.9, 45.10, 45.11, 45.12, 45.13, 45.14, 45.15, 45.16, 45.17, 45.18, 45.19, 45.20, 45.21, 45.22, 45.23, 45.26, 45.27, 45.28, 45.29, 45.30, 45.31, 45.32, 45.33, 45.34, 52.4_

  - [ ] 38.3 Add the View and Sound group controls and rename the Chamber view
    - Add `src/utils/toolbarView.js` with the `projection` and `lobeStyle` items and faces, and `src/utils/toolbarSound.js` with `mixer`. Add the App group's `groupMode` toggle. Spread the new items from `toolbarItems.js`.
    - Add `UI_ICONS` keys for the Lucide icons `square`, `box`, `egg`, `droplet`, `sliders-horizontal`, `unfold-horizontal`, and `eye`, then rebuild `src/icons.json` with `node scripts/build-icons.js`. Only `egg`, `droplet`, and `unfold-horizontal` are new glyphs for `scripts/build-icons.js`; the others are already extracted (design §40). Add `palette` and `contrast` in task 40.1 with their control.
    - Add `src/pages/sandbox/sandboxProjection.js` with `setProjection(mode)`: the body of `physicsControlsHandlers.js::onViewMode` (set `SimState.view.mode`, then `refit()`) plus a `VIEW_EVENT`.
      - Bind the `projection` toolbar action in `sandboxEventsToolbar.js`.
      - Remove the 2D/3D select and `onViewMode` from `physics-controls`, keeping the locality range under the label "Locality", and update its tests.
    - Cycle the Lobe_Style from the toolbar through `sandboxLobeStyle.js`'s setter. The toolbar control and the drawer radios re-render on `VIEW_EVENT`, and both take the `cloudsWhy` disabled face.
    - Chamber view, in `toolbarRadiation.js` and `toolbarText.js`:
      - the name "Chamber view: hides the atoms and shows only the particle tracks. Needs the subatomic layer; the atoms keep moving while hidden";
      - the Toolbar_Label "Chamber", with the button widening to fit.
      - Head the legend in `src/sim/rendererTracksLegend.js` with "Chamber view · atoms hidden".
    - The `mixer` action opens the Developer_Drawer, opens `details[data-dd-section="audio"]`, scrolls it into view, and focuses its summary
    - Record the items, the icons, and any deviation as "As built (task 38.3)" in design §40
    - _Requirements: 46.1, 46.2, 46.3, 46.4, 46.5, 46.6, 46.9, 46.10, 46.11, 46.12, 52.1, 52.2, 52.3, 52.4, 52.5, 52.6_

  - [ ]* 38.4 Property and example tests for the groups and the View group
    - **Property 57: The toolbar row never wraps, every control is two taps away, and at most one group is open** (`src/utils/toolbarGroupLayout.test.js`)
    - **Property 62: The round 3 toolbar and view settings persist and fall back to their defaults** (the `groupMode` half, in `src/utils/toolbarState.test.js`)
    - Plus example checks:
      - The row order with the brand glyph on App; every `TOOLBAR_ITEMS` key in exactly one group or pinned; each tint ≥ 3:1 against the bar; `groupFace` for each group and for every Tool id as the active Tool.
      - In the browser: open, switch, close, member choice, popover member, outside press, Escape with focus, long press, Enter/Space/ArrowDown and the tray arrows, `aria-expanded` and `aria-controls`, 44 px targets, Reduced_Motion, no tray after a reload, and the Tool_Chip unchanged.
      - The Projection_Toggle keeps the Selection and the scene, refits, persists `mode`, and shows 2D or 3D. The drawer has no 2D/3D select. The Lobe_Style control and the radios stay in sync. No View control posts a Command. The Mixer_Shortcut lands on the mixer.
      - The Chamber view name, label, widened button, legend heading, persistence, and disabled face.
    - **Validates: Requirements 45.1, 45.2, 45.3, 45.5, 45.7, 45.8, 45.9, 45.10, 45.11, 45.12, 45.13, 45.14, 45.15, 45.16, 45.17, 45.18, 45.19, 45.20, 45.21, 45.22, 45.23, 45.24, 45.25, 45.27, 45.28, 45.29, 45.30, 45.31, 45.32, 46.1, 46.2, 46.3, 46.4, 46.5, 46.6, 46.9, 46.10, 46.11, 52.1, 52.2, 52.3, 52.4, 52.5**

- [ ] 39. Iron orbital flicker and the Subatomic_Switch (tablet round 3, items 5 and 6)
  - [ ] 39.1 Diagnose the iron orbital flicker
    - Add a view-only debug read to the orbital layer, `pageOrbitals().debugAtom(id)`. It returns the atom's partial charge, its drawn charge states and weights, its lobe keys, its frame and bonds, its Canvas_LOD membership, its d-shell fit lookups, and its lobe instance order.
    - Write `.check/cfui-39/flicker.mjs`, a Playwright script on the served sandbox. It places Fe in `knallgas_3d` and `water_liquid` and records 600 frames on the WebGPU path and the Canvas path (`navigator.gpu` hidden): the trace, plus a hash of a 64 × 64 crop around the atom.
    - Mark the flicker frames, the crop changes while the atom moved under 1 px, and correlate them with the six candidates of design §43, using O and C placed the same way as controls.
    - Record the cause, a trace excerpt, and the controls as "As built (task 39.1)" in design §43, confirming that the flicker is a rendering artefact and not a superposition.
    - _Requirements: 50.1, 50.2_

  - [ ] 39.2 Fix the flicker in the renderer
    - Add `src/sim/splat/splatChargeDisplay.js` (pure) with `stepDisplay(prev, q, dt)`, by design §43:
      - the smoothed charge with τ = 0.25 s;
      - the held pair with h = 0.1 e;
      - state hysteresis, entering at 0.08 and leaving below 0.02;
      - the first frame equal to `chargeStates`;
      - a reset on a composition change or a new epoch;
      - nothing changed while paused.
    - Use it in `splatMixtures.js::buildAtomMixture`, and have `cloudRadius` and the illustrative marker read the same drawn states.
    - Sort lobe instances by depth, then atom id, then lobe index. Add the holds the diagnosis calls for: a Canvas_LOD membership margin of 10 %, a hysteresis on the depth tie, and a 0.25 s hold on the atom frame and hybrid set after a bond change.
    - Re-run `.check/cfui-39/flicker.mjs`, and check that no Drawn_Configuration the atom has left returns within 0.25 s, on both paths and in both scenes. Re-run the perf harness.
    - Record the values chosen, the verification, and the perf numbers as "As built (task 39.2)" in design §43
    - _Requirements: 50.3, 50.4, 50.5, 50.6, 50.7, 50.8, 50.9_

  - [ ] 39.3 Add the Subatomic_Switch to the Radiation group and the Composition_Section
    - In `toolbarRadiation.js`, add the `subatomic` toggle first in the Radiation context, so that `CONTEXTS.radiation.items` in `toolbarContexts.js` reads `subatomic source geiger analysis` after task 38.1. Give it the Lucide `atom` icon (already extracted for `clouds-orbitals`), the Toolbar_Label "Subatomic", and the name of design §44.
      - It is pressed from the ToolbarView's `subatomicOn`. `radiationFace` leaves it enabled while `radiationWhy` is set, as it leaves `analysis`.
    - `sandboxFieldRadiationGate.js` mirrors `subatomicOn()` into the toolbar and gives the new reason, "This scene has the subatomic layer off: turn on Subatomic, first in this group".
    - Add `src/sim/inspectorCompSwitch.js`, the Composition_Section's switch `#inspCompLayer`: "Subatomic layer: off" or "on for this scene", with a 44 px "Turn on for this scene" or "Turn off" button. The name `src/sim/inspectorCompLayer.js` is taken by subatomic-expansion task 13.7's pure layer-off note module.
      - Mount it once in the composition header's span after `#inspStabilityTag`, the hook that task 13.7 left (its OD20). `inspectorCompPanel.js` already writes the decay-off note into `#inspStability` and sets `data-decay="off"`, so the note sits beside the switch, and no separate note slot is needed.
      - The Decay_Speed_Control that `inspectorCompDecaySpeed.js` mounts before `#inspCompWhy` shows below it once the layer is on.
    - `inspectorComp.js::LAYER_OFF_WHY` gets the new text of design §44. `inspectorCompLayer.js::DECAY_OFF_WHY` names this switch in place of the drawer's: "Turn it on with Turn on for this scene, beside this line". Update `inspectorComp.test.js` and `inspectorCompNoDecay.test.js`, and note the text change for subatomic-expansion.
    - `sandboxSubatomicToggle.js` binds all three switches (the toolbar toggle, the Inspector button, and the drawer box `#chkSubatomic`, which task 43.1 later moves into the Scene_Panel) to `wasmSetSubatomic` and `subatomicOn`, with the no-worker message
    - Record the deviation from subatomic task 3.13's decision against a toolbar switch and any other deviation as "As built (task 39.3)" in design §44
    - _Requirements: 51.1, 51.2, 51.3, 51.4, 51.5, 51.6, 51.7, 51.8, 51.9, 51.10, 51.11_

  - [ ]* 39.4 Property and example tests for the flicker fix and the Subatomic_Switch
    - **Property 61: The drawn charge states do not flicker under partial-charge jitter** (`src/sim/splat/splatChargeDisplay.test.js`)
    - Plus example checks:
      - The lobe instance order is the same for one scene given in two atom orders.
      - Each hold that task 39.2 adds keeps its part steady under jitter.
      - In the browser: the Composition_Section row and button; the Radiation toggle first and pressed while the layer is on; one `subatomic` Command per activation; the requested state on all three switches until a Snapshot confirms it; a reset updating all three; the reasons naming the nearest switch; the names stating the effect; the no-worker message; 44 px targets; the switch mounted after `#inspStabilityTag`, with the decay-off note beside it on `#inspStability` (`data-decay="off"`) for a radioactive atom with the layer off, and `DECAY_OFF_WHY` naming the Inspector's switch.
    - **Validates: Requirements 50.3, 50.4, 50.5, 50.6, 50.7, 51.1, 51.2, 51.3, 51.4, 51.5, 51.6, 51.7, 51.8, 51.9, 51.10, 51.11**

- [ ] 40. Element-coloured orbitals (tablet round 3, item 3)
  - [ ] 40.1 Add the element tones and the Orbital_Colour setting
    - Add `src/sim/splat/splatElementTone.js` (pure), following design §41:
      - OKLab and OKLCH conversions;
      - the neutral threshold C < 0.03;
      - the Light_Tone at L = 0.86 and the Dark_Tone at L = 0.62, with the chroma reduced by a 24-step bisection into sRGB;
      - the partial-charge tint through `cloudColour` with `matchLuminance` targets;
      - a cache per Z.
    - Add `src/sim/splat/splatOrbitalColour.js` with `ORBITAL_COLOURS`, `DEFAULT_ORBITAL_COLOUR` (`'element'`), and `orbitalColourOf`. Persist `SimState.view.orbitalColour` in `sandboxViewPersist.js`.
    - Add the `#orbitalColourSwitch` radios after `#lobeStyleSwitch` in `src/index.html`, bound by a new `sandboxOrbitalColour.js`. Add the View group's `orbitalColour` control to `toolbarView.js`, with the Lucide `palette` and `contrast` icons, synced through `VIEW_EVENT` and disabled with `cloudsWhy`.
    - Run the tone checks over Z 1–118 and write the 118-row table of tones and contrasts into design §41 as "As built (task 40.1)"
    - _Requirements: 46.7, 46.8, 46.9, 46.10, 47.1, 47.2, 47.4, 47.5, 47.7, 47.8, 47.9, 47.13, 47.14, 47.15, 47.19_

  - [ ] 40.2 Draw the element tones on the WebGPU path and the Canvas fallback
    - Before changing the renderer, capture Phase_Colour Orbital_Gallery frames into `.check/cfui-40/before/`
    - `splatInstances.js` picks each atom's colour pair by the Orbital_Colour
    - In `splatLobeTone.js`, decide the phase owner by a per-instance phase sign carried in the lobe instance (`splatGpuLobes.js`), not by comparing with constant colours
    - In the Canvas lobe paths (`splatCanvasLobePaint.js`, `splatCanvasLobes.js`), take the pair and decide the owner by sign
    - Keep the − inner rim and leave the Combined_Mode backdrop and Density_Mode unchanged
    - Add the Orbital_Colour line to the `splatLabel.js` tooltip
    - Capture the Phase_Colour frames again and confirm they are identical to the earlier capture. Re-run the perf harness on `knallgas_3d` and `water_liquid` in both settings
    - Record the renderer changes, the pixel comparison, and the perf numbers as "As built (task 40.2)" in design §41
    - _Requirements: 47.3, 47.6, 47.10, 47.11, 47.12, 47.16, 47.17_

  - [ ] 40.3 Extend the Orbital_Gallery to both Orbital_Colour values
    - In `scripts/diag/orbitalGallery*.js`, render each Cloud_Mode sheet in Element_Colour beside Phase_Colour, and add a row of Fe, Cu, Xe, Au, and U beside H, C, N, O, and Na at one zoom, into `.check/cfui-40/gallery/` for the checkpoint 42 review
    - _Requirements: 47.18_

  - [ ]* 40.4 Property and example tests for the element colours
    - **Property 58: Element tones keep the element's hue in every Cloud_Mode and separate the phases by luminance** (`src/sim/splat/splatElementTone.test.js`)
    - **Property 62: The round 3 toolbar and view settings persist and fall back to their defaults** (the `orbitalColour` half, in `src/pages/sandbox/sandboxViewPersist.test.js`)
    - Plus example checks:
      - The Combined_Mode backdrop check: the Dark_Tone edge is ≥ 1.5:1 against the backdrop at its peak opacity.
      - The `splatLobeTone.test.js` CPU emulation with element tones: the − phase owns its lobes by sign.
      - Both values draw on the WebGPU path and the Canvas fallback.
      - Phase_Colour and Density_Mode frames are unchanged.
      - The tooltip text, and the radios and the toolbar control in sync.
    - **Validates: Requirements 46.7, 46.8, 47.1, 47.2, 47.3, 47.4, 47.5, 47.6, 47.7, 47.8, 47.9, 47.10, 47.11, 47.12, 47.13, 47.14, 47.15, 47.16**

- [ ] 41. All 118 elements in the Element_Palette (tablet round 3, item 4)
  - [ ] 41.1 Route the palette's placements through Z_Placement
    - **Dependency (landed).** subatomic-expansion tasks 13.3 and 13.7 landed at its checkpoint 14 (`01fd829`). They provide:
      - Z_Placement: `wasm_add_atom_z` in the vendored Wasm, the Sim_Worker `addAtomZ` Command (`simCoreAddAtomZ.js`, with the refusal codes in `Z_PLACEMENT_RESULTS`), `simClient.addAtomZ`, and the Commands_File `addAtom` entry;
      - `wasmAddAtomZ` in `src/sim/wasmBridgeAddAtomZ.js`, re-exported by `wasmBridgeCommands.js`, which registers the pending page atom and resolves `{ slot, code }`;
      - the Placement_Defaults: `PLACE` and `placeOf(z)` (`{ n, a, reason }`) in `src/data/elementsAll.js`, and `placementNeutrons(z)` and `placementWhy(z)` in `src/data/elementPlacement.js`.

      Before starting, confirm that the vendored Wasm_Build exports `wasm_add_atom_z`. If it does not, stop and ask the user.
    - Add `src/sim/atomPlacer.js` (pure), following design §42:
      - `placement(sym, at, v, charge)` gives today's `addAtom` with `defaultMass` for the 16 `EL_SYMBOLS` elements. For every other symbol it gives `addAtomZ` with `protons`, the charge, and `neutrons` = `placementNeutrons(Z)`, which is −1 (Natural_Mode) for the `abundant` rule.
      - `reAdd(record)` gives the Edit_Undo re-add.
    - In `src/sim/atomManager.js::createAtomPm`, send the routed Command (`wasmAddAtomZ` already registers the pending page atom) and read `recordOf(sym)` for the provisional page atom. On a refusal, remove that atom and pass the code to the palette, which shows the §42 text in its status line.
    - In `src/pages/sandbox/sandboxEdit.js`, the Edit_Undo record of a Z_Placement atom stores `protons` and `neutrons` from its mirrored composition
    - Show the not-yet-placeable state while the channel is missing (design Error Handling). The 16 page elements keep placing through `addAtom`.
    - Check through the worker that a session with palette placements replays on the CLI from the worker's `addAtomZ` log with an equal state hash. Confirm that `capture-start.js --check` and the Golden_Test are unchanged.
    - Record the interface as used, and any deviation from design §42, as "As built (task 41.1)"
    - _Requirements: 49.1, 49.2, 49.3, 49.4, 49.5, 49.6, 49.7, 49.8, 49.9, 49.10, 49.11_

  - [ ] 41.2 Build the Periodic_Grid, the Magnified_Row, and the Element_Detail_Line
    - Add `src/sim/periodicLayout.js` (pure): `cellOf(Z)` (periods, groups, and the two f-block rows with their placeholders), `gridMetrics(width)`, the arrow-key neighbour moves, and the Magnified_Row for a cell.
    - Draw the palette in `sandboxPaletteView.js` and new siblings (for example `sandboxPaletteGrid.js`, `sandboxPaletteMagnify.js`, and `sandboxPaletteDetail.js`):
      - the recent row;
      - the Periodic_Grid, direct at ≥ 44 px cells and an overview with the Magnified_Row below;
      - each cell's symbol, atomic number, and Density_Mode colour;
      - a dashed border on each Inert_Stand_In and a Half_Life_Badge on each radioactive Placement_Default;
      - accessible names with the support state and the half-life;
      - the Element_Detail_Line with the Illustrative_Marker and the `placementWhy(Z)` tooltip;
      - one roving stop for the grid, moved in two dimensions;
      - the CSS in `app-toolbar-palette*.css`.
    - Take the half-lives from `src/data/nuclides.js`, or else from `src/sim/nuclideFull.js` (`loadFullTier`, `fullTierEntry`), loaded on the palette's first open, with the loading and unavailable states of design §42
    - In `sandboxPalette.js`, `chooseElement` accepts the 118 symbols. `sceneEditMru.js::loadRecent` takes the 118. `sandboxPaletteView.js` and `sandboxPaletteCentre.js` read `recordOf(sym)` in place of `ELEMENTS[sym]`.
    - In `src/sim/inspectorComp.js`, `UNSUPPORTED_TEXT` becomes "inert stand-in (illustrative)". Update the composition tests that name the old text, and note the change for subatomic-expansion.
    - Measure the palette at 390 × 844, 768 × 1024, 800 × 1280, 1024 × 768, and 1280 × 800. Record the cell sizes, the modes, and any deviation as "As built (task 41.2)" in design §42.
    - _Requirements: 48.1, 48.2, 48.3, 48.4, 48.5, 48.6, 48.7, 48.8, 48.9, 48.10, 48.11, 48.12, 48.13, 48.14, 48.15, 48.16, 48.17, 48.18, 48.19_

  - [ ]* 41.3 Property and example tests for the palette and the placement routing
    - **Property 59: The Periodic_Grid places each element once and reaches it in two taps** (`src/sim/periodicLayout.test.js`)
    - **Property 60: The placer routes every element to its channel with its Placement_Default** (`src/sim/atomPlacer.test.js`)
    - Plus example checks:
      - Property 45 re-run over the 118 symbols.
      - An exhaustive pass over the 118 elements for the inert mark, the Half_Life_Badge, and `PLACE`.
      - In the browser: one tap arms at 1024 × 768; a press and a tap arm through the Magnified_Row at 390 × 844 and 768 × 1024; the Element_Detail_Line for Fe, U, and Og (²⁹⁴Og, t½ 0.7 ms); arrow keys across the grid and the f-block rows; the Charge row, the Centre_Place, and Shift+click; the Tool_Chip and the Mode_Chip showing "Xe"; the palette fitting the four viewports; the Inspector label.
      - Through the worker: a placed ²⁹⁴Og is one `addAtomZ` with `neutrons` 176 and draws, labels, and voices as Og; a refusal's text with no page atom; the not-yet-placeable state without the channel.
    - **Validates: Requirements 48.1, 48.2, 48.4, 48.5, 48.6, 48.7, 48.8, 48.9, 48.10, 48.11, 48.12, 48.13, 48.14, 48.15, 48.16, 48.17, 48.18, 49.1, 49.2, 49.3, 49.4, 49.5, 49.6, 49.7**

- [ ] 43. Scene_Panel (tablet round 3 additions, item 2)
  - [ ] 43.1 Declare the Scene_Panel and move the scene controls out of the Developer_Drawer
    - `src/utils/panelState.js::loadPanel`: apply the declared `closed` default only when no record is stored. A stored record without `closed` stays open, because `savePanel` writes `closed` only while it is set (design §46). Update the `floating-panel.js` doc comment.
    - `src/index.html`: add `<floating-panel id="panelScene" panel-id="scene" label="Scene" icon="scene-panel" closable closed state="window" x="8" y="66" style="--fp-width: 22rem" reopen-hint="the Scene readout or the toolbar's Scene group">` after `#panelEnergy`, with the `#sceneSummary` summary line and the detail sections in the design §46 order.
    - Move into it, with their ids, so that `sandboxEventsControls.js`, `sandboxFieldSliders.js`, `experimentSync.js`, `uiReadouts.js`, and `sandboxSubatomicToggle.js` stay bound:
      - from the drawer's "Bath & forces" section, the Thermal Bath row (`#sliderTemp`, `#labelTemp`), the `.temp-jump-btn` presets, the thermal domain row (`#thermalDomainBadge`, `#thermalDomainDesc`, `#thermalDomainWiki`), and the Friction γ row (`#sliderGamma`, `#labelGamma`);
      - from the "Quark & nucleon view" section, the `#chkSubatomic` label.
    - Add the empty `#sceneFacts` (`<dl>`), `#chkThermostat`, `#sceneSpeed`, and `#sceneDecaySpeed`, and the 44 px `#btnSceneReset`.
    - Drawer: "Bath & forces" keeps Bond Force, Launch Max, and Tunnel H⁺ under the summary "Forces & launch". That section and the Quark & nucleon section each get the design §46 pointer: a line naming what moved and a 44 px `data-open-scene-panel` button.
    - `src/components/molecules/physics-controls/`: remove the Sim speed row with its rates, the Bath T row, and the Friction γ row, with the handlers and actions only they used. Keep Preset, Locality, Volume, Plane alignment, and Step. Move `SPEEDS` and `speedLabel` from `physicsControlsRun.js` to a new `src/sim/simSpeed.js`. Update `physics-controls.test.js`, `preset-selector.test.js`, and `default-panels.test.js`.
    - Add the `scene-panel` key (Lucide `sliders-vertical`) to `src/utils/uiIcons.js`, and rebuild `src/icons.json` with `node scripts/build-icons.js`.
    - Record the moved ids and any deviation as "As built (task 43.1)" in design §46.
    - _Requirements: 54.1, 54.2, 54.3, 54.8, 54.9, 54.16, 54.22, 54.23, 54.24, 54.26_

  - [ ] 43.2 Fill the Scene_Panel and add its openers
    - Add `src/sim/sceneFacts.js` (pure) for the Scene_Facts rows of design §46, and export `loadedSceneSeed()` from `src/sim/experiments.js` beside `loadedSceneId()`.
    - The bath label keeps today's `updateThermalBathUI` here. Task 45.2 points it at the kernel's mirrored bath, because that needs subatomic-expansion task 15.23 (design §45, "Bath from the kernel"). No `sceneBath.js` page model is built.
    - In `src/sim/simSpeed.js`, add the Speed_Ceiling: `ceiling()`, `setCeiling(m)`, which sends `wasmSetSpeed(m)` (task 44.2 puts the governor behind it), and a `SPEED_EVENT`.
    - Add `src/pages/sandbox/sandboxScenePanel.js`:
      - the facts, rendered on `preset-loaded` and every 250 ms while the panel shows;
      - the Thermostat switch: off keeps `SimState.gamma` and sends `wasmSetGamma(0)`; on sends the kept γ, or 0.05 fs⁻¹; re-synced on `preset-loaded` and on `#sliderGamma` input;
      - the Speed_Ceiling choice in `#sceneSpeed` (two rows of four 44 px radios) and the time-scale line from `SimState.simStepsPerSec`;
      - `mountDecaySpeed(#sceneDecaySpeed)` from `src/sim/decaySpeedControl.js`;
      - `#btnSceneReset` → `resetExperiment()`;
      - the `bar` summary;
      - `openScenePanel()` (`reopenPanel` as a `window` when closed, `releasePanel`, focus on the Panel_Header) and `closeScenePanel()`, with the drawer pointers closing the drawer and then opening the panel.
    - Toolbar: add `src/utils/toolbarScene.js` with `SCENE_PANEL_ITEM` (`scenePanel`, a toggle with the `scene-panel` icon, the Toolbar_Label "Panel", and the name of design §46), spread it from `toolbarItems.js`, and put it first in the Scene group in `toolbarGroups.js`. Add its text to `toolbarText.js`, mirror the ToolbarView's `scenePanelOpen` from `sandboxScenePanel.js`, and bind the action in `sandboxEventsToolbar.js`.
    - Measure the Group_Layout at 1024 × 768 and 1280 × 800 with the 7-member Scene group, and record it in design §39 and §46.
    - Record the panel's layout, the measured widths, and any deviation as "As built (task 43.2)" in design §46
    - _Requirements: 54.4, 54.5, 54.6, 54.7, 54.10, 54.11, 54.12, 54.13, 54.14, 54.15, 54.17, 54.18, 54.19, 54.20, 54.21, 54.25_

  - [ ]* 43.3 Property and example tests for the Scene_Panel
    - **Property 70: The scene settings and the Scene_Panel's record persist and fall back to their defaults** (the panel half, in `src/utils/panelState.test.js`)
    - Plus example checks:
      - `sceneFacts` for `knallgas_3d`, `hf_water`, `water_sphere` with its `k_iso`, a depth-0 scene, and a seeded load. The bath label's checks are in task 45.3.
      - In the browser: the panel starts closed, opens from the Scene group and the readout's opener as a `window` with focus on its header, comes out of a Hide_All alone, and reopens after a reload in its last state; the moved ids still send `bath` and `gamma`, and Heat, Cool, and a scene load still update them; the Thermostat switch sends 0 and then the kept γ; a ceiling choice sends one `speed`; the time-scale line; the Decay_Speed_Control only with the layer on and in step with the Inspector's; `#chkSubatomic` from the panel; Reset; the bar summary; a recorder seeing only `bath`, `gamma`, `speed`, `subatomic`, `decayScale`, and the scene load; the drawer pointers, and no speed, bath, γ, or subatomic control left in the drawer; 44 px targets and keyboard operation.
    - **Validates: Requirements 54.1, 54.2, 54.3, 54.4, 54.5, 54.6, 54.7, 54.8, 54.9, 54.10, 54.11, 54.13, 54.14, 54.15, 54.16, 54.17, 54.18, 54.19, 54.20, 54.21, 54.22, 54.23, 54.24, 54.25**

- [ ] 44. Auto_Speed governor (tablet round 3 additions, item 3)
  - [ ] 44.1 Build the governor and the Display_Rate estimate
    - Add `src/sim/autoSpeed.js` (pure), following design §47:
      - `SPEED_LADDER` (0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, max) and `THRESHOLDS` (the §47 table);
      - `initialGovernor({ ceiling, at })`, which starts at the ceiling;
      - `governStep(state, window)` → `{ state, send, reason }`, with the frozen, warm-up, and stale-window rules, the down and up dwell counts, the one-level lowering and the jump from max, the Failed_Levels, the no-effect check and the Render_Bound latch, the raise, and the 1.5 s spacing;
      - `setGovernorCeiling(state, ceiling)`, which clamps at once, and `governorReset(state)`.
    - Add `src/sim/displayRate.js` (pure): `displayRateStep(state, intervals)` with the median rule, the snap to `STANDARD_RATES` within 4 %, the session maximum, the 60 Hz floor, and `restartDisplayRate`.
    - _Requirements: 55.5, 55.6, 55.8, 55.10, 55.11, 55.12, 55.13, 55.14, 55.15, 55.16, 55.17, 55.18, 55.19, 55.20, 55.22, 55.23, 55.24, 56.1_

  - [ ] 44.2 Wire Auto_Speed into the page and the Scene_Panel
    - `src/sim/wasmBridgeStatus.js::noteRenderFrame`: keep the frame intervals of the current 500 ms window in a fixed `Float64Array` ring, and call a window hook when the window closes. Allocate nothing per frame.
    - Add `src/utils/sceneState.js` with `loadSceneUi` and `saveSceneUi` for the `ui.scene` record `{ auto, readout }` of design Data Models: `auto` defaults to `true`, and each field is written only once set.
    - In `src/sim/simSpeed.js`, add `auto()`, `setAuto(on)`, `governed()`, and `reason()`. With Auto_Speed off, `setCeiling` sends the ceiling as before. With it on, the governor owns the speed. Turning it off sends the ceiling.
    - Add `src/pages/sandbox/sandboxAutoSpeed.js`:
      - on each window, build the Governor_Window (R from `bridge.rates.renderFps`, D from `displayRate.js`, S from `SimState.simStepsPerSec`, the new-Snapshot flag from the Snapshot `seq`, and the frozen flag from `SimState.paused`, `isAimPaused()`, and `document.visibilityState`), call `governStep`, and send `wasmSetSpeed` when `send` is set;
      - raise Governor_Resets on `preset-loaded` and a client epoch change, `SPEED_EVENT`, the Auto_Speed switch, `VIEW_EVENT`, a renderer-kind change (`splatStatus`), a canvas resize, and an atom count 10 % away from the count at the last reset;
      - restart the Display_Rate on a resize and on `visibilitychange` to visible;
      - keep a log of its sends with their times and reasons for the perf harness.
    - In the Scene_Panel's `#sceneSpeed`, add the `#chkAutoSpeed` switch with the design §47 name, and the governed-speed line with its reason.
    - `sandboxFieldAimTime.js` and the Finger_Speed_Map stay unchanged (design §47).
    - Record the wiring and any deviation as "As built (task 44.2)" in design §47
    - _Requirements: 55.1, 55.2, 55.3, 55.4, 55.7, 55.9, 55.21, 55.25, 55.26, 55.27, 56.3, 56.5, 56.6, 56.7, 56.8_

  - [ ] 44.3 Measure Auto_Speed in the performance harness
    - In `scripts/perf/simFps.js`, seed `ui.scene` with `{ auto: false }` before loading the page for the existing rows, so that the Sim isolation row runs with Auto_Speed off.
    - Add `scripts/perf/perfAutoSpeed.js` and its two rows in `scripts/perf/perfBudgets.js`, as the design's Performance budgets table gives them: "Auto_Speed quiet" (`knallgas_3d`, 1× ceiling, 20 s, no change) and "Auto_Speed render-bound" (`knallgas_3d`, max ceiling, the 50 ms busy-wait, at most 2 changes, ending at max). Read the sends from `sandboxAutoSpeed.js`'s log.
    - Confirm that `node scripts/capture-start.js --check` and the Golden_Test are unchanged, since no Physics_Kernel file changed.
    - Record the measured rows, any changed threshold with its reason, and the timestep reasoning as "As built (task 44.3)" in design §47
    - _Requirements: 55.28, 56.2, 56.4, 56.9, 56.10, 56.11_

  - [ ]* 44.4 Property and example tests for Auto_Speed
    - **Property 65: Auto_Speed stays on the ladder within its bounds, holds in the band, and spaces its Commands** (`src/sim/autoSpeed.test.js`)
    - **Property 66: Auto_Speed responds monotonically to sustained load** (`src/sim/autoSpeedResponse.test.js`)
    - **Property 67: Auto_Speed settles under a stationary load** (`src/sim/autoSpeedSettle.test.js`)
    - **Property 68: The Display_Rate estimate is the display's refresh rate** (`src/sim/displayRate.test.js`)
    - **Property 69: The Sim_Speed never changes the physics** (`src/sim/simWorkerSpeed.test.js`, on the vendored Wasm_Build through `createLoop` with a fake clock)
    - **Property 70: The scene settings and the Scene_Panel's record persist and fall back to their defaults** (the `auto` half, in `src/utils/sceneState.test.js`)
    - Plus example checks:
      - From max, one jump to the ladder level at or below 0.9 × S / 60; a ceiling below the Governed_Speed clamps it at once; turning Auto_Speed off sends the ceiling; a window with no new Snapshot counts nothing; the reason texts.
      - The Finger_Speed_Map gives the same velocity at two Governed_Speeds; an aim freezes the governor and its release warms it up.
      - In the browser: the switch, its name, and its persistence; the governed line; a stubbed Render_Lag lowering the speed, which the next Snapshot then shows.
      - Through the worker: a session recorded with Auto_Speed on replays on the CLI from the worker's log with the same final state hash.
    - **Validates: Requirements 55.1, 55.2, 55.3, 55.5, 55.6, 55.7, 55.8, 55.10, 55.11, 55.12, 55.13, 55.14, 55.15, 55.16, 55.17, 55.18, 55.19, 55.21, 55.22, 55.24, 55.25, 55.26, 55.27, 56.1, 56.3, 56.5, 56.6**

- [ ] 45. Scene_Readout beside the Scale_Bar (tablet round 3 additions, item 1)
  - [ ] 45.1 Build the readout's face and its slot
    - **Dependency (subatomic-expansion task 15.23, the Bath_Read).** The maintainer decided (2026-12-17) that the readout shows the kernel's actual bath target, not a page model of the scene's thermal pulse (design §45, "Bath from the kernel"). subatomic-expansion task 15.23 provides it (its Requirement 63, design Component 33):
      - `wasm_get_bath_temp() -> f64` in the vendored Wasm_Build, returning `State.bath_temp` in K;
      - the Snapshot header field `H.BATH_T` (index 24, `HEADER_LEN` 25, `VERSION` 3) in `src/sim/simProtocolLayout.js`, decoded as `snap.bathTemp` (NaN for a version-1 or version-2 Snapshot);
      - the mirror `SimState.kernelBathTemp` (K, default NaN), written by `src/sim/wasmBridgeMirror.js::mirrorScalars`.

      Before starting, confirm that task 15.23 has landed: the vendored Wasm_Build exports `wasm_get_bath_temp`, `simProtocolLayout.js` has `H.BATH_T` with `VERSION` 3, and `SimState.kernelBathTemp` is mirrored. If it has not landed, stop and ask the user.
    - Add `src/sim/sceneReadout.js` (pure) with `readoutFace(input)` of design §45: the collapsed and expanded lines, the units (fs/s below 1000, ps/s from 1000), "paused", the Auto face, the per-frame value only while R > 0, and the accessible name in words. The bath input `bathK` is the kernel's mirrored value; a non-finite `bathK` gives "Bath –", and the face has no pulse marker.
    - Export `scaleBarSlot(persp, w, h)` from `src/sim/renderScaleBar.js`: the bar's box at its widest, 134 × 35 px.
    - Export the legend box from `src/sim/rendererTracksLegend.js` for the layout.
    - Add `src/sim/sceneReadoutLayout.js` (pure) with `readoutSlots(persp, w, h)` (Beside and Above) and `readoutSlot({ w, h, persp, mode, sizes, obstacles })`, trying the persisted state, then collapsed, then the 44 px chip, each Beside and then Above, 8 px inside the canvas and clear of every obstacle grown by 4 px.
    - _Requirements: 53.1, 53.2, 53.3, 53.4, 53.5, 53.6, 53.7, 53.8, 53.9, 53.14, 53.15, 53.16, 53.20, 53.24_

  - [ ] 45.2 Add `<scene-readout>` beside the Scale_Bar
    - Add `src/components/molecules/scene-readout/` (`index.js`, `scene-readout.js`, `sceneReadoutTemplate.js`, `scene-readout.css`): a `role="group"` named "Scene readout" with the face button and the 44 px expand toggle (`aria-expanded`), refreshed every 250 ms from `SimState` (the bath from `SimState.kernelBathTemp`), `bridge.rates`, `bridge.obs`, and `simSpeed.js`, and sending nothing.
    - Point the Scene_Panel's bath label at the kernel's bath (design §45 "Bath from the kernel", §46 "Bath label"): `src/sim/uiReadouts.js::updateThermalBathUI` writes `#labelTemp` and the thermal domain line from `SimState.kernelBathTemp` when it is finite, else from `SimState.targetBathTemp`. A slider move shows the slider's value at once. A Snapshot hook (`snapshotTick.js`) re-runs it when the mirrored value changes. `#sliderTemp`, Heat, and Cool keep using `SimState.targetBathTemp`.
    - Remove the `thermal` branch of `src/sim/experimentSync.js::syncSceneState`, which moves `SimState.targetBathTemp` and `#sliderTemp` to the ignition's temperature without sending a `bath` Command, so peroxide_decomp loads at 220 K on the slider and the label.
    - Mount it in `src/pages/sandbox/sandboxCanvas.js::mountHud` after `<sim-hud>`.
    - Lay it out with `readoutSlot`, with the obstacles of design §45 read from the page: `gizmoBox` in 3D, the Scale_Bar's widest box, and the rects of `<sim-hud>`, the Toolbar's bar or Toolbar_Handle, `#modeChip`, and `focal-depth-gauge`, plus the chamber legend's box while the Cloud_Chamber_View is in effect. Lay it out again on a resize, `VIEW_EVENT`, the Toolbar's move, hide, and show, `palettechange` and a Tool change, a Cloud_Chamber_View toggle, and `document.fonts.ready`.
    - The face calls `openScenePanel()`. The expand toggle switches the state and persists it as `ui.scene.readout` through `sceneState.js`.
    - Remove `#speedBadge` from `src/index.html` and its loop code (`_badge`) from `src/pages/sandbox/sandbox-view.js`.
    - Measure the readout on the served page at 390 × 844, 768 × 1024, 800 × 1280, 1024 × 768, and 1280 × 800 with touch and at 1280 × 800 with a mouse, in 2D and 3D, collapsed and expanded, and with the Chamber view on. Record the boxes and any deviation as "As built (task 45.2)" in design §45.
    - Edit no file under `wasm-kernel/` and none of the protocol or mirror files that subatomic-expansion task 15.23 owns (`simProtocolLayout.js`, `simProtocolDecode.js`, `simCoreSnapshot.js`, `wasmBridgeMirror.js`). Record any gap in the interface as a question for the user instead.
    - _Requirements: 53.10, 53.11, 53.12, 53.13, 53.14, 53.17, 53.18, 53.19, 53.20, 53.21, 53.22, 53.23, 53.25, 54.27_

  - [ ]* 45.3 Property and example tests for the Scene_Readout
    - **Property 63: The Scene_Readout's face shows the values it is given** (`src/sim/sceneReadout.test.js`)
    - **Property 64: The Scene_Readout takes a free slot inside the canvas** (`src/sim/sceneReadoutLayout.test.js`)
    - **Property 70: The scene settings and the Scene_Panel's record persist and fall back to their defaults** (the `readout` half, in `src/utils/sceneState.test.js`)
    - Plus example checks, in the browser: the readout beside the Scale_Bar in 2D and 3D at the four viewports, clear of the gizmo, the Rate_HUD, the Toolbar and Toolbar_Handle, the Mode_Chip, and the chamber legend; a new place after a resize, a 2D/3D switch, a Toolbar dragged to the bottom-left, the Place_Tool's Mode_Chip, and the Chamber view; the expand toggle and its persistence; a tap opening the Scene_Panel; "paused" while paused; no Command posted; 44 px targets and the name in words; no `#speedBadge`.
    - Plus the bath from the kernel:
      - With a stubbed mirror: `SimState.kernelBathTemp` 3000 while `SimState.bathTemp` is 1500 shows "Bath 3000 K" at the next refresh. NaN shows "Bath –". A mirrored Snapshot with a new bath updates `#labelTemp` and the domain line. A slider move shows its value at once, and the next Snapshot keeps it.
      - Through the worker on the vendored Wasm_Build: methane_burn_3d after its pulse fires shows "Bath 3000 K". peroxide_decomp shows "Bath 220 K", with `#labelTemp` and `#sliderTemp` at 220 K, not 450 K.
    - **Validates: Requirements 53.1, 53.2, 53.3, 53.4, 53.5, 53.6, 53.7, 53.8, 53.9, 53.10, 53.11, 53.12, 53.13, 53.14, 53.15, 53.16, 53.17, 53.19, 53.20, 53.21, 53.23, 53.24, 53.25, 54.27**

- [ ] 42. Checkpoint - Tablet round 3
  - Ensure all node and browser tests pass (`node scripts/test.js node`, `node scripts/test.js browser`)
  - Run `npm run check`. The Golden_Test, the start-of-feature hashes, and the existing CLI/Wasm/Worker parity cells stay byte-identical, because tasks 38–41 and 43–45 edit no Physics_Kernel file and the 16 page elements keep the existing `addAtom` path, and because subatomic-expansion's Bath_Read (its task 15.23) only reads `bath_temp` (its Requirement 63.11). subatomic-expansion's Z_Placement parity cases, from its task 13.3, pass too. A session with palette placements of other elements replays on the CLI from the worker's `addAtomZ` log with an equal state hash, and so does a session recorded with Auto_Speed on.
  - After the tests pass, run the File_Size_Gate over the files changed since checkpoint 37 (`git diff --name-only` against its commit, plus uncommitted changes): `node scripts/spec.js code lines`, `node scripts/spec.js tests`, `node scripts/spec.js imports`, and the docs line check through `check(process.cwd(), 'docs')`.
    - Decompose each changed file over its limit (code 150, tests 300, docs 500) with the design §17 method, and re-run the tests before committing.
    - List the pre-existing violations in untouched files and leave them (Req 19.11–19.13).
  - Run the perf harness (`node scripts/perf/simFps.js`): every budget holds in both Orbital_Colour settings on `knallgas_3d` and `water_liquid`, apart from the accepted Trap-drawn tail. The Sim isolation row runs with Auto_Speed off, and the two Auto_Speed rows of task 44.3 pass.
  - Confirm that this spec's tasks 38–41 and 43–45 changed no file under `wasm-kernel/` (Req 56.2). subatomic-expansion work can land between checkpoints 37 and 42, for example its task 15.23 (the Bath_Read in `wasm-kernel/src/lib.rs` and `wasm-kernel/tests/ignition.rs`, with the rebuilt `src/vendor/wasm-kernel/`). So `git diff --name-only` against checkpoint 37's commit, plus uncommitted changes, may list `wasm-kernel/` files. Every listed `wasm-kernel/` file must come from a subatomic-expansion commit or from that spec's task in progress, and none from a task of this spec. Stage no `wasm-kernel/` file and no `src/vendor/wasm-kernel/` file in this checkpoint's commits.
  - Run the Playwright touch check of design "Tablet round 3 tests" on the served sandbox at 390 × 844, 768 × 1024, 1024 × 768, and 1280 × 800 with touch, plus 1280 × 800 with a mouse. It covers:
    - the Group_Layout at each width against design §39, with no wrap and every control reached in at most two taps;
    - the tray open, switch, choose, outside-press, and Escape rules;
    - the Tool_Chip while autohidden;
    - the Projection_Toggle;
    - Element_Colour and Phase_Colour on `water_liquid` with an iron atom;
    - placing Xe, U, and Og from the Periodic_Grid, through the Magnified_Row at 390 and 768 px;
    - the iron flicker verification;
    - the Subatomic_Switch from the Radiation group and from the Inspector;
    - the Chamber view and its legend;
    - the Scene_Readout in 2D and 3D, collapsed and expanded, with and without the Chamber view, clear of every Readout_Obstacle, against design §45;
    - the kernel's bath in the Scene_Readout and `#labelTemp`: 3000 K during methane_burn_3d's thermal pulse, and 220 K after peroxide_decomp loads;
    - the Scene_Panel from the readout and from the Scene group, with a bath, Thermostat, and Speed_Ceiling change;
    - Auto_Speed on `water_liquid` at the max ceiling, recording the Governed_Speed, its reason, and the render rate for 30 s.
    - Save screenshots into `.check/cfui-42/`.
  - Commit and push to `physics-platform-buildout` in logical commits that stage explicit paths, without force: for example the toolbar groups, the View group, the flicker fix, the Subatomic_Switch, the element colours, the palette and its placement routing, the Scene_Panel, Auto_Speed, the Scene_Readout, the tests, and the spec. Leave the maintainer's `src/components/atoms/app-button/` changes and other specs' files unstaged (Req 19.8).
  - Stop for the maintainer's next tablet round. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 19.7, 19.8, 19.11, 19.12, 19.13, 19.14, 45.22, 45.23, 47.17, 49.9, 49.10, 50.8, 50.9, 53.14, 53.25, 54.21, 56.2, 56.4, 56.5, 56.9, 56.10_

## Notes

- Tasks marked with `*` are optional test sub-tasks and can be skipped for a faster path; core implementation sub-tasks are never optional.
- Each task references specific requirement sub-clauses for traceability; property tests reference their design property.
- The phase checkpoints (6, 13, 16), the Phase 1 follow-up checkpoint (20), the Phase 2 follow-up checkpoints (22 and 24), checkpoint 18, checkpoint 27, and the tablet-round-2 checkpoint (33) stop for the maintainer. Checkpoint 18 stopped for a maintainer listening review of the audio and the textbook lobe shape; checkpoint 27 tidied up, did a tablet touch check, committed, and stopped for a listening review of the reworked audio tone and the per-source mix; checkpoint 33 closes the first hands-on tablet round and stops for the maintainer's next tablet round; checkpoint 35 closes the tablet round 2 retirement of the legacy Spawn and stops for the maintainer; checkpoint 37 closes the tablet round 2 follow-up (the Startup_Loader and the gate scope) and stops for the maintainer; checkpoint 42 closes tablet round 3 and stops for the maintainer's next tablet round.
- Tasks 38–42 are tablet round 3 (the maintainer's feedback after subatomic-expansion's Radiation context, Element_Display_Records, Composition_Clouds, and Subatomic_Layer), numbered 38 onward because 1–37 are used. They run after checkpoint 37. No completed task, requirement, or property number changed; Requirements 45–52 and Properties 57–62 are new.
  - *What each group does.* Task 38: the accordion Toolbar_Groups and the Group_Layout in place of `OVERFLOW_ORDER` and the "more" menu, the View and Sound groups, the Projection_Toggle moved out of the drawer, and the Chamber view name (design §39, §40). Task 39: the iron flicker diagnosis and fix, and the Subatomic_Switch (§43, §44). Task 40: the Orbital_Colour, with Element_Colour as the default (§41). Task 41: all 118 elements in the Element_Palette, placed through Z_Placement (§42). Each group ends with one optional `*` test sub-task.
  - *Cross-spec dependencies.* subatomic-expansion's post-checkpoint-4 revision builds what this round uses, and its tasks.md and design (Component 23, D26, OD20, OD22) record the coordination. Its group 13 landed at its checkpoint 14 (`01fd829`, 2026-12-17), and tasks 38.1, 38.2, 38.3, 39.3, 39.4, 41.1, 41.2, and 41.3 were amended to match (design "Tablet round 3 additions").
    - Task 41.1 uses its task 13.3, Z_Placement: `wasm_add_atom_z`, the Sim_Worker `addAtomZ`, `wasmAddAtomZ` (`src/sim/wasmBridgeAddAtomZ.js`), the Commands_File `addAtom` entry, and the parity cases.
    - Task 41.1 also uses its task 13.7, the Placement_Defaults: `PLACE` and `placeOf` in `src/data/elementsAll.js`, and `placementNeutrons` and `placementWhy` in `src/data/elementPlacement.js`, which give ²⁹⁴Og.
    - Task 41.1 confirms that the vendored Wasm_Build exports `wasm_add_atom_z` before it starts, and otherwise stops and asks.
    - Its task 13.17 added an `analysis` toggle to the Radiation context, which the Radiation group takes from `CONTEXTS`. Since then the "more" menu puts Step there at 768 px, which task 38.2 replaces.
    - Its task 13.7 writes the decay-off note on `#inspStability` with `data-decay="off"`, and task 39.3 mounts the Composition_Section's switch after `#inspStabilityTag`, beside the note, as `src/sim/inspectorCompSwitch.js`.
    - Tasks 38, 39, and 40 need nothing more from subatomic-expansion's group 13.
  - *Execution order.* The groups run in numeric order. The flicker diagnosis (39.1) and its fix (39.2) come before the element colours of task 40, so that the renderer changes of 40.2 do not mask the flicker's cause and the colours build on the fixed lobe order. The palette group (41) follows. The additions (43–45) then run before checkpoint 42. Every task writes its as-built note into design.md, so each wave holds one task.
  - *Kernel.* Tasks 38–41 and 43–45 edit no Physics_Kernel file and add no input channel. The 16 page elements keep `addAtom`, so checkpoint 42 re-runs the Golden_Test, the start-of-feature hashes, and the existing parity cells to confirm they stay byte-identical.
  - *Process.* The line limits (code 150, tests 300, docs 500) are the File_Size_Gate of checkpoint 42, not a blocker for any task (Req 19.10–19.14). Files the round will likely push past a limit: `toolbarItems.js`, `app-toolbar.js`, `appToolbarActions.js`, and `scripts/perf/simFps.js` (150 lines each), `appToolbarTemplate.js` and `uiIcons.js` (149), `panelState.js` (147), `sandboxEventsToolbar.js` (146), and `perfBudgets.js` (137). `inspectorCompPanel.js` is at 128 since subatomic-expansion's checkpoint 14.
  - *Defaults to confirm.* These are recorded with their alternatives in the design Overview ("Tablet round 3") and in §39–§44:
    - the group membership, with Fit_View and the Toolbar_Labels setting in View and the brand glyph on the App group;
    - the Setting_Group tints;
    - the Expand_Order and the Fold_Order;
    - inline trays when the row has room, closing after every member choice;
    - outside presses that still reach the canvas;
    - Element_Colour by default, from the Density_Mode colour rather than Jmol CPK for the 16 page elements;
    - the tone lightnesses 0.86 and 0.62 and the neutral threshold 0.03;
    - the Magnified_Row below 44 px cells;
    - RECENT_MAX kept at 4;
    - the Placement_Default of subatomic-expansion (²⁹⁴Og, as in the brief's example, rather than the ²⁹⁵Og of the natural-nuclide rule the brief names), with the 16 page elements on `addAtom` (its OD22);
    - the flicker filter values;
    - the Subatomic_Switch in the Radiation group, not View, with the drawer box kept until task 43.1 moves it to the Scene_Panel.
- Tasks 43–45 are the tablet round 3 additions (2026-12-17), numbered 43 onward because 1–42 are used. They run after task 41 and before checkpoint 42, so the checkpoint covers them. No completed task, requirement, or property number changed; Requirements 53–56 and Properties 63–70 are new.
  - *What each group does.* Task 43: the Scene_Panel, with the bath, Thermostat, sim speed, Decay_Speed_Control, and subatomic controls moved out of the Developer_Drawer, the Scene_Facts, Reset scene, and the Scene group's opener (design §46). Task 44: the Auto_Speed governor, the Display_Rate, and their perf rows (§47). Task 45: the Scene_Readout beside the Scale_Bar (§45). Each group ends with one optional `*` test sub-task.
  - *Order.* The Scene_Panel comes first, so the readout's tap and the Auto_Speed switch have a home. Auto_Speed comes before the readout, so the readout shows the Governed_Speed from its first build. Task 43 runs after task 38, which builds the Scene group it joins, and after task 39.3, which binds the `#chkSubatomic` box it moves.
  - *Kernel.* No Physics_Kernel file and no Command type. Auto_Speed sends only the existing `speed` Command and never changes the 0.25 fs timestep, so every Kernel_Frame is unchanged (Property 69). Checkpoint 42 re-runs the Golden_Test, the start-of-feature hashes, parity, and the CLI replay of an Auto_Speed session.
  - *Bath from the kernel (maintainer decision, 2026-12-17).* The Scene_Readout and the Scene_Panel's `#labelTemp` show the kernel's bath target from the Snapshot mirror `SimState.kernelBathTemp`, in place of the page model of the scene's thermal pulse (`sceneBath.js`), which is not built (Requirements 53.2, 53.23–53.25, 54.27; design §45).
    - *Dependency.* subatomic-expansion task 15.23 adds the read-only export `wasm_get_bath_temp()`, the Snapshot header field `H.BATH_T` (index 24, layout version 3), the decoded `snap.bathTemp`, and the mirror `SimState.kernelBathTemp`, all in K and NaN when absent (its Requirement 63, design Component 33). That spec's graph runs 15.23 first in its group 15. Task 45.1 confirms that 15.23 has landed before task 45 starts, and otherwise stops and asks. Tasks 43 and 44 do not need it.
    - *Kernel check.* The export is a subatomic-expansion change. Checkpoint 42 checks that no task of this spec changed a `wasm-kernel/` file, and lets the `wasm-kernel/` files of subatomic-expansion's commits or work in progress appear in the diff against checkpoint 37.
  - *Changed earlier requirements.* Requirement 54 moves the bath, thermostat, sim speed, and subatomic controls out of the Developer_Drawer (changing 15.1 and 51.6). Requirement 56 refines 18.4: the isolation row runs with Auto_Speed off.
  - *subatomic-expansion's group 15.* Written in parallel, it adds Emitter_Markers, a Beam_Control, a Nuclide_Population mode, and a Nucleus_View. The Radiation group has 4 members and expands inline at 1024 px with no room to spare, so a fifth member costs one tap at 1024 px. The design overview recommends the source palette for the Beam_Control, a Radiation_Analysis mode for the Nuclide_Population mode, and a `<details>` in the Composition_Section body for the Nucleus_View, and asks group 15 to register any bottom-left canvas legend as a Readout_Obstacle.
  - *Defaults to confirm.* These are recorded with their alternatives in the design Overview ("Tablet round 3 additions") and in §45–§47:
    - the readout's collapsed face with the simulated time per second, the per-frame value in the expanded face, and collapsed on a first load (the bath source is decided: the kernel's value, above);
    - a Floating_Panel for the controls, with the Scene_Readout as the fixed fixture, declared closed in `src/index.html` so that the moved controls keep their ids;
    - a Thermostat switch that sends γ = 0 and restores the kept γ;
    - the moved controls leaving the drawer, which points to the panel;
    - the Scene_Panel opener first in the Scene group, which may stop the Scene group expanding at 1280 px;
    - Auto_Speed on by default;
    - the thresholds (0.85 and 0.95 of the Display_Rate, 0.90 and 0.97 of the asked-for steps), the dwell counts (3 down, 10 up, a 2-window warm-up), the 10 s probe window, the 3 % no-effect margin, the √2 Speed_Ladder, and the 0.25× floor;
    - the Finger_Speed_Map left at the 1× rate.
- `tasks.meta.json` holds only the execution history and the property test results. The Task Dependency Graph below is the one execution graph.
- Tasks 36–37 are the tablet round 2 follow-up (checkpoint 35 feedback, 2026-12-11), numbered 36 onward because 1–35 are used. They run after checkpoint 35.
  - Task 36.1 adds the Startup_Loader (Requirement 44, design §38). The design traces the flash the maintainer saw to two causes. The vendored Tailwind Play CDN runtime builds its CSS asynchronously after the body is parsed. The light-DOM `floating-panel`, `app-toolbar`, and `developer-drawer` show their children in place until about 427 unbundled modules have loaded. Together they show the page heading, the HUDs, the drawer sections, and the About_Sheet's old header content.
  - The boot also had no failure path: `client.ready` never rejects, so a failed Wasm fetch left an empty canvas.
  - Task 36.2 excludes `.check/` from the File_Size_Gate (Requirement 19.15–19.18, design §37).
  - Task 36 changes no Physics_Kernel file, so checkpoint 37 re-runs the Golden_Test, the start-of-feature hashes, and parity to confirm they stay byte-identical. The worker's one new message, `booting`, is posted only in its browser branch.
  - **Defaults to confirm:**
    - Keep the Tailwind runtime behind the loader. The alternative is a precompiled stylesheet.
    - A 45 s Stage_Timeout.
    - A 3 s font cap.
    - Up to 2 s for the orbital layer before the first frame counts.
    - Retry reloads the page.
  - Playwright scripts: the existing ones wait on their own signals and may switch to Page_Ready (`html[data-ready]`). The two committed helpers add it in 36.1.
- Tasks 34–35 are the tablet round 2 follow-ups, numbered 34 onward because 1–33 are used, and they run after checkpoint 33. Task 34.1 retires the legacy Spawn_Popover and Periodic_Picker (Requirement 43, design §36). Each retired control is mapped in the §36 table: the selects are the Element_Palette's rows, "+ Spawn" becomes the palette's Centre_Place, "+H⁺" is the palette's H at q = +1, "+OH⁻" is the Developer_Drawer catalog's OH⁻, and the picker's search, periodic layout, and greyed elements are dropped with reasons. Task 34 changes no kernel file, so checkpoint 35 re-runs the Golden_Test, the start-of-feature hashes, and parity to confirm they stay byte-identical. The round brief said Shift+click reads the Spawn selects (`spawnArmed`). Task 30.1 had already removed `spawnArmed`, and Shift+click reads the palette's `armed()`, so only the select mirror is removed. **Defaults to confirm:** the Centre_Place exists (alternative: drop "+ Spawn" outright) and uses the nearest Free_Point (alternative: the old random jitter). **Confirmed on 2026-12-11:** the maintainer keeps both as built ("That's fine, most of my testing will be on touch devices for this phase").
- **File_Size_Gate timing (tablet round 2, Requirement 19.9–19.14, design §37).** This note amends how the file rules below and in tasks 19–33 apply; the completed tasks' text is not rewritten.
  - The `spec.js` line limits are a complexity gate. Each checkpoint runs it over the files changed since the previous checkpoint, after the feature's node and browser tests pass. Each changed file over its limit is decomposed (the §17 method) and the tests are re-run before the checkpoint commits.
  - During a task, a file over its limit is a flag in the task report (the file and its line count), not a blocker. The "sibling modules under the 150-line rule" and "must not grow past 150 lines" lines in tasks 19–32 now read this way.
  - What the checks enforce (measured 2026-12-08): `node scripts/spec.js code lines` limits `.js` and `.css` code files to 150 lines and skips test files; `node scripts/spec.js tests` limits test files to 300 lines; the docs line check limits `.md` files outside `.kiro/` to 500 lines.
  - The docs check runs through `check(ROOT, 'docs')`. `node scripts/spec.js docs` does not run it, because `scripts/spec.js` sends a first argument of `docs` to the clearstack docs tool.
  - Violations in files the round did not touch are listed and left alone. On 2026-12-08 these were 15 code files (`scripts/` and `.check/`), 1 test file (`scripts/validate/fidelity.test.js`), and 9 documents (`.check/`, `UPGRADE_TODO.md`, `docs/physics-engine.md`, `docs/physics-gaps.md`).
  - **Scope (tablet round 2 follow-up, Requirement 19.15–19.18).** The gate covers only code, tests, and docs in the codebase. Task 36.2 adds `.check` to `SPEC_IGNORE_DIRS` in `.env`, which feeds all four checks; clearstack does not read `.gitignore`. Measured on 2026-12-11 by adding `.check` through the environment, the violations go from 25 to 16: code 15 → 12, tests 1 → 1, docs 9 → 3, and imports clean. The 16 left are all outside `src/`.
- Tasks 28–33 are the tablet round 1 follow-ups (first hands-on tablet feedback), numbered 28 onward because 1–27 are used, and they run after checkpoint 27. They add no physics and change no kernel file: the gestures, grid, ghosts, scene editing, shell, renderer consistency, and audio all read Snapshots and the existing addAtom/removeAtom/Trap/Impulse Commands, so checkpoint 33 re-runs the Golden_Test, the start-of-feature hashes, and parity to confirm they stay byte-identical. The groups read: group 28 covers gesture arbitration and camera (items 1–3), group 29 the shell (items 5–7), group 30 scene editing (item 4), group 31 renderer consistency (item 8), and group 32 the audio follow-ups (item 9); each group ends with one optional `*` test sub-task for its properties, like 26.8. The physics roadmap (radiation, photon and X-ray emission, electrons) is parked for a separate maintainer discussion and is out of scope for this round.
- The tablet round 1 plan review (2026-12-06) approved the plan and amended tasks 28.3, 28.4, 28.5, 29.1, 29.4, 30.1, 30.2, 30.3, and 33 in place; no task was added, removed, or renumbered, so the Task Dependency Graph is unchanged. Task 28.4 now owns the aspect-ratio-aware Zoom_Fit (`src/sim/renderFit.js`, zoom 1 = the Zoom_Fit, refit on every resize, orientation, fullscreen, header, dock, and 2D/3D change) and already runs before 28.3 (wave 62 before 63), so 28.3 imports `GHOST_MARGIN_FRAC` from it. The small-cluster framing first planned for 28.4 is dropped because no such framing exists in the code. Task 29.1 adds the Interaction_Contexts, the Explore_Tool, Fit_View, and the Tool_Chip before task 30 fills the Build context and adds the Mode_Chip.
- Exploding erase: once the planned physics-expansion spec models nuclei (protons/neutrons/quarks), an Erase_Tool variant may release the atom's binding energy as an explosion that affects its neighbours; deferred to that spec.
- Defaults written in for the maintainer to confirm at review: the Gesture_Window (200 ms, band 150–250), the Readable_Band (40–120 px) and the Ghost_Margin (12 %), the header placement (collapsed into the Brand_Button vs auto-hide), the toolbar-label default (on for coarse pointers), the erase second-tap window (500 ms) and the Edit_Undo scope, the Canvas_LOD clouds (on when the budget holds vs plain glow only), the master-mute persistence (kept unpersisted, with `arm` persisted instead), and the Tool_Channel default level and sounds. The plan review adds: the Fit_Rect excluding docked panel columns (whole canvas below 40 % of its width), a refit keeping a zoomed-in view's drawn scale rather than its zoom factor, the context tints (Explore `#60a5fa`, Push/pull `#fb923c`, Build `#34d399`) with group captions following the Toolbar_Labels setting, and the Mode_Chip placement with a red Erasing face. Each is recorded in the design with its alternative.
- Task 26 is the Phase 3 follow-up (audio tone rework, checkpoint 18 feedback), numbered 26 because 17–25 are used; it runs after checkpoint 18. It keeps the bond notes (Req 33.1), replaces the broadband-noise bed with the tonal Element_Chord pad (26.2) and the aggregation grain with a tonal strum (26.3), patterns each element's voice after its periodic-table position via the Element_Note (26.1, superseding Requirement 23.2's pitch source and Requirement 23.9's noise texture), makes collision clicks need a Contact_Partner on a separate 4-voice budget and fixes the minimum-image bond midpoint (26.4), adds a Soft_Start (26.5), gives every sound source its own Audio_Mixer channel with meters, a Reset mix, and a four-fader migration (26.6), and re-renders the feedback clips with per-channel RMS (26.7). It reads Snapshots only and changes no kernel file, so the final checkpoint 27 re-runs the Golden_Test, the start-of-feature hashes, and parity to confirm they stay byte-identical. New sibling modules go under `src/utils/`; every changed JS file stays ≤ 150 lines and `audioEngine.js` must not grow past its 150-line limit.
- Tasks 21–22 are the Phase 2 follow-ups (orbital rendering rework, checkpoint 16 feedback). They are numbered 21–22 because 19–20 are used by the Phase 1 follow-ups, and they run after checkpoint 16 and before task 17. Task 21 changes only the renderer and its committed fit data (no kernel file), so checkpoint 22 re-runs the Golden_Test, the start-of-feature hashes, and parity to confirm they stay byte-identical.
- Tasks 23–24 are the second Phase 2 follow-up (orbital visual clarity, checkpoint 22 feedback). They run after checkpoint 22 and before task 17. Task 23 changes only the renderer, the Cloud_Mode data, and the review harness (no kernel file), so checkpoint 24 re-runs the Golden_Test, the start-of-feature hashes, and parity to confirm they stay byte-identical. The default Cloud_Mode becomes Combined_Mode (task 23.5), which changes Requirement 30.14; the two zooms and both renderer paths of the Orbital_Gallery are kept and extended with the third Cloud_Mode and a size-comparison row.
- Task 25 is the third Phase 2 follow-up (textbook lobe style, checkpoint 24 feedback). It is numbered 25 because 19–24 are used, and it runs after checkpoint 24 and before task 17. It adds the Faithful_Lobe (default) / Textbook_Lobe choice (Requirement 32); it changes only the renderer, a committed textbook fit set or an analytic silhouette, the `ui.view` `lobeStyle`, the drawer switch, and the review harness (no kernel file). The faithful shape stays the default per the maintainer's checkpoint 22 decision (the §24 egg-vs-teardrop finding); the textbook shape is the classic teardrop drawn from the angular part.
- Task 17 is Phase 3 audio, reworked around the checkpoint 24 anti-cacophony design. Existing IDs 17.1–17.3 are reused with revised text (17.1 the engine core with the master bus, limiter and voice budget; 17.2 event extraction, aggregation and consonance; 17.3 the temperature-coupled ambient bed) and 17.4–17.8 are appended (spatial/focus attenuation, the mixer UI and toggle wiring, the WAV feedback renderer, and the optional tests). Task 17 reads Snapshots only and changes no kernel file, so the final checkpoint 18 re-runs the Golden_Test, the start-of-feature hashes, and parity to confirm they stay byte-identical. The master enable stays off on every load (Req 17.4, 23.1).
- Tasks 19–20 are the Phase 1 follow-ups. They are numbered 19–20 because 14–18 are already used by Phase 2 and Phase 3, and they run after checkpoint 13 and before task 14. Sub-tasks 19.1–19.16 are the checkpoint 13 feedback; 19.5 (revised) and 19.7 (extended) plus 19.17–19.22 are the hands-on-testing round (Force_Hand, device-default Tool, extended visualization, composite icons, toolbar overflow). Sub-tasks are listed in numeric order; the Task Dependency Graph sets the execution order, so the commit (19.16) runs after 19.17–19.22.
- Phase 1 follow-up tasks check the file rules through the check-only scopes `node scripts/spec.js code lines`, `tests`, and `imports` only; no task runs `node scripts/spec.js all`, which rewrites files repo-wide. From tablet round 2 the checkpoints run these scopes, plus the docs line check, as the File_Size_Gate after the tests pass (see the File_Size_Gate timing note above).
- Task 5 proves the parked-physics guarantee (Golden_Test, start-of-feature hashes, and CLI/Wasm/Worker parity) before any UI builds on the new input channels; task 19.20 re-proves it after task 19.17 adds the additive damping term to the Trap channel.
- The trap-drawn interaction-latency tail is accepted as-is per the maintainer (checkpoint 13 feedback); the perf harness still runs and reports it at checkpoint 20.
- No task starts or stops the development server on `http://localhost:6342`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "1.5", "1.6", "2.1", "2.2", "3.1"] },
    { "id": 2, "tasks": ["3.2", "4.1", "4.2"] },
    { "id": 3, "tasks": ["4.3", "5.1", "5.2"] },
    { "id": 4, "tasks": ["5.3", "5.4"] },
    { "id": 5, "tasks": ["6"] },
    { "id": 6, "tasks": ["7.1", "7.2", "8.1", "8.4", "9.1", "10.1"] },
    { "id": 7, "tasks": ["7.3", "8.2", "8.5", "8.3", "8.7", "9.3", "10.2"] },
    { "id": 8, "tasks": ["8.6", "8.8", "9.2", "9.4", "9.5", "10.3"] },
    { "id": 9, "tasks": ["8.9", "9.6"] },
    { "id": 10, "tasks": ["9.7", "11.1"] },
    { "id": 11, "tasks": ["11.2", "12.1"] },
    { "id": 12, "tasks": ["13"] },
    { "id": 13, "tasks": ["19.1"] },
    { "id": 14, "tasks": ["19.2", "19.3", "19.13"] },
    { "id": 15, "tasks": ["19.5"] },
    { "id": 16, "tasks": ["19.4", "19.6"] },
    { "id": 17, "tasks": ["19.17"] },
    { "id": 18, "tasks": ["19.7", "19.20"] },
    { "id": 19, "tasks": ["19.8", "19.18"] },
    { "id": 20, "tasks": ["19.9", "19.19"] },
    { "id": 21, "tasks": ["19.10", "19.11"] },
    { "id": 22, "tasks": ["19.21", "19.22"] },
    { "id": 23, "tasks": ["19.12", "19.14"] },
    { "id": 24, "tasks": ["19.15"] },
    { "id": 25, "tasks": ["19.16"] },
    { "id": 26, "tasks": ["20"] },
    { "id": 27, "tasks": ["14.1", "15.1"] },
    { "id": 28, "tasks": ["14.2", "14.3", "14.4", "15.2"] },
    { "id": 29, "tasks": ["15.3"] },
    { "id": 30, "tasks": ["16"] },
    { "id": 31, "tasks": ["21.1"] },
    { "id": 32, "tasks": ["21.2", "21.7"] },
    { "id": 33, "tasks": ["21.3"] },
    { "id": 34, "tasks": ["21.4"] },
    { "id": 35, "tasks": ["21.5", "21.8"] },
    { "id": 36, "tasks": ["21.6", "21.9", "21.10"] },
    { "id": 37, "tasks": ["22"] },
    { "id": 38, "tasks": ["23.1"] },
    { "id": 39, "tasks": ["23.2"] },
    { "id": 40, "tasks": ["23.3"] },
    { "id": 41, "tasks": ["23.4"] },
    { "id": 42, "tasks": ["23.5"] },
    { "id": 43, "tasks": ["23.6", "23.7", "23.8", "23.9", "23.10"] },
    { "id": 44, "tasks": ["24"] },
    { "id": 45, "tasks": ["25.1"] },
    { "id": 46, "tasks": ["25.2"] },
    { "id": 47, "tasks": ["17.1"] },
    { "id": 48, "tasks": ["17.2"] },
    { "id": 49, "tasks": ["17.3"] },
    { "id": 50, "tasks": ["17.4"] },
    { "id": 51, "tasks": ["17.5", "17.6"] },
    { "id": 52, "tasks": ["17.7", "17.8"] },
    { "id": 53, "tasks": ["18"] },
    { "id": 54, "tasks": ["26.1"] },
    { "id": 55, "tasks": ["26.2", "26.4"] },
    { "id": 56, "tasks": ["26.3", "26.5"] },
    { "id": 57, "tasks": ["26.6"] },
    { "id": 58, "tasks": ["26.7"] },
    { "id": 59, "tasks": ["26.8"] },
    { "id": 60, "tasks": ["27"] },
    { "id": 61, "tasks": ["28.1"] },
    { "id": 62, "tasks": ["28.2", "28.4"] },
    { "id": 63, "tasks": ["28.3"] },
    { "id": 64, "tasks": ["28.5"] },
    { "id": 65, "tasks": ["29.1"] },
    { "id": 66, "tasks": ["29.2"] },
    { "id": 67, "tasks": ["29.3"] },
    { "id": 68, "tasks": ["29.4"] },
    { "id": 69, "tasks": ["30.1"] },
    { "id": 70, "tasks": ["30.2"] },
    { "id": 71, "tasks": ["30.3"] },
    { "id": 72, "tasks": ["31.1"] },
    { "id": 73, "tasks": ["31.2"] },
    { "id": 74, "tasks": ["31.3"] },
    { "id": 75, "tasks": ["31.4"] },
    { "id": 76, "tasks": ["32.1"] },
    { "id": 77, "tasks": ["32.2"] },
    { "id": 78, "tasks": ["32.3"] },
    { "id": 79, "tasks": ["33"] },
    { "id": 80, "tasks": ["34.1"] },
    { "id": 81, "tasks": ["34.2"] },
    { "id": 82, "tasks": ["35"] },
    { "id": 83, "tasks": ["36.2"] },
    { "id": 84, "tasks": ["36.1"] },
    { "id": 85, "tasks": ["36.3"] },
    { "id": 86, "tasks": ["37"] },
    { "id": 87, "tasks": ["38.1"] },
    { "id": 88, "tasks": ["38.2"] },
    { "id": 89, "tasks": ["38.3"] },
    { "id": 90, "tasks": ["38.4"] },
    { "id": 91, "tasks": ["39.1"] },
    { "id": 92, "tasks": ["39.2"] },
    { "id": 93, "tasks": ["39.3"] },
    { "id": 94, "tasks": ["39.4"] },
    { "id": 95, "tasks": ["40.1"] },
    { "id": 96, "tasks": ["40.2"] },
    { "id": 97, "tasks": ["40.3"] },
    { "id": 98, "tasks": ["40.4"] },
    { "id": 99, "tasks": ["41.1"] },
    { "id": 100, "tasks": ["41.2"] },
    { "id": 101, "tasks": ["41.3"] },
    { "id": 102, "tasks": ["43.1"] },
    { "id": 103, "tasks": ["43.2"] },
    { "id": 104, "tasks": ["43.3"] },
    { "id": 105, "tasks": ["44.1"] },
    { "id": 106, "tasks": ["44.2"] },
    { "id": 107, "tasks": ["44.3"] },
    { "id": 108, "tasks": ["44.4"] },
    { "id": 109, "tasks": ["45.1"] },
    { "id": 110, "tasks": ["45.2"] },
    { "id": 111, "tasks": ["45.3"] },
    { "id": 112, "tasks": ["42"] }
  ]
}
```
