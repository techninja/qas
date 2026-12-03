# Design Document: Canvas-First UI

## Overview

This design turns the sandbox page into a canvas-first environment and adds two deterministic input channels to the kernel so that all interaction flows through the single source of truth. It reuses the architecture already in the repository:

- The Sim_Worker owns the Wasm_Build and steps it on its own loop (`src/sim/simWorker.js`, `src/sim/simCore*.js`, `src/sim/simWorkerLoop.js`). The page mirrors Snapshots and renders them (`src/pages/sandbox/sandbox-view.js`, `src/sim/renderer.js`).
- The Command_Channel already carries frame-stamped commands (`src/sim/simCoreControlCmds.js`, `src/sim/simProtocol*.js`), the CLI_Harness already replays a `--commands` file (`wasm-kernel/src/bin/qas_sim/commands.rs`), and the Parity_Harness already compares the CLI, raw Wasm, and Sim_Worker legs (`scripts/parity/caseLegs.js`).
- The renderer already projects a 2D orthographic and a 3D perspective view with a locality radius and inverse mapping for picking and drag (`src/sim/renderView.js`, `src/sim/renderPick.js`).

The work is therefore mostly a front-end reorganization plus a focused kernel addition. The kernel change is strictly additive: a fixed-capacity set of Traps (external spring forces) and the already-present Impulse, both applied only when input is present. With no input the force accumulators are untouched, so every trajectory, the Golden_Test output, and the start-of-feature hashes stay byte-identical.

### Findings from the code that shape the design

- **The current drag is a position pin, not a force.** `wasm_set_drag` teleports the atom to the target, zeroes its velocity, and the integrator excludes `drag_slot` from the B, A, and O steps (`integrator.rs`), with further special cases in `align.rs` and `ignition.rs`. The decided interaction model needs a *spring force* on an atom that stays inside the thermostatted integrator, so the Trap is a new mechanism rather than a reuse of `drag_slot`. The legacy `drag` command and `drag_slot` stay in the kernel for backward compatibility but are not used by the new interaction path.
- **Impulse already exists.** `wasm_add_impulse(slot, dvx, dvy)` and the worker `impulse` command (`simCoreControlCmds.js`) already add a velocity impulse by atom id. The Slingshot reuses this unchanged; the only addition is that the Impulse is now also carried by the Commands_File for replay.
- **The `--commands` parser rejects interaction commands.** `commands.rs` parses `bath`, `gamma`, `config`, `spark` only and has a test asserting `drag` is rejected. The replay requirement needs `trap` and `impulse` added to the parser, the `Command` enum, and `apply`.
- **Snapshots carry atom ids, not slots.** The worker maps ids ↔ slots (`simCore.js`), so Trap and Impulse commands address atoms by id exactly like `addAtom`, `drag`, and `impulse` do today. No slot bookkeeping reaches the main thread.
- **Observables have spare capacity.** The kernel `OBS_LEN` is 11 and the browser reads the first 9 (`simProtocolLayout.js` `OBS_LEN = 9`). External_Work is added as a new observable the browser reads, so it rides the existing Snapshot path without a protocol redesign. The state hash is over positions, velocities, and element ids only (`simCoreReads.js`), so a new observable cannot change it.
- **Files are capped at 150 lines.** The sandbox page is already split into `sandboxField*.js` modules and the controls into `physicsControls*.js`. New surfaces (Toolbar, Floating_Panel, Lab_Gallery, Developer_Drawer, Splat_Renderer, Audio_Engine) follow the same split discipline.
- **Icons already have a Lucide pipeline.** `scripts/build-icons.js` extracts a fixed `ICON_MAP` of Lucide glyphs into `src/icons.json`, read by the `app-icon` atom. Icon unification extends `ICON_MAP` and swaps emoji for `app-icon`.

### Research findings

- **Covalent bond rupture force.** Single-molecule force spectroscopy measures covalent bond rupture on the order of nanonewtons: Grandbois et al. reported a silicon–carbon bond rupture force of about 2.0 ± 0.3 nN ("How Strong Is a Covalent Bond?", Science 283, 1727–1730, 1999, https://doi.org/10.1126/science.283.5408.1727). Optical tweezers operate on the order of piconewtons, three orders of magnitude weaker, and cannot rupture covalent bonds. This sets the two Force_Caps: the Optical_Tweezer in the piconewton range and the AFM_Tip in the 1–4 nN range. Content was rephrased for compliance with licensing restrictions.
- **Force-unit conversion.** The kernel force unit is kJ/mol/pm. Converting through the Avogadro constant, 1 kJ/mol/pm ≈ 1.66 nN of force on a single atom (1000 J/mol ÷ 1 pm ÷ N_A). So the AFM_Tip cap of 1–4 nN is about 0.6–2.4 kJ/mol/pm, and an Optical_Tweezer cap of ~60 pN is about 0.036 kJ/mol/pm. The kernel's existing per-pair force clamp `F_MAX` is 150 kJ/mol/pm (~250 nN), well above both caps, so the Trap force stays inside the regime the integrator already handles.
- **Time scale.** The integrator uses `DT = 0.25` fs with `N_SUB = 6` substeps, so one frame advances 1.5 fs of simulated time. At the 60 steps/s base rate, one wall second is 60 frames = 90 fs of simulated time, so simulated time runs about 1.1 × 10¹³ times slower than wall time (the maintainer's "about 10¹²×" order of magnitude). The Finger_Speed_Map and Speed_Cap are derived from this ratio (Data Models).
- **WebGPU availability.** WebGPU is feature-detected through `navigator.gpu`. Tablet browsers without it fall back to the Canvas_Renderer, so the Splat_Renderer is a progressive enhancement, not a requirement for the app to run.

### Design decisions

- **Trap as a kernel force, capped and preallocated.** Traps are a fixed-capacity array in `State`, applied as an external force in the force accumulation. Empty by default, so no-input runs are unchanged. The cap is enforced in the kernel, not the UI, so the CLI replay and the browser agree.
- **Interaction stays on the main thread only for intent; the kernel owns motion.** The pointer code decides *what* (trap this atom, kick that molecule) and sends Commands; the kernel decides *where* atoms go. This keeps Requirement 6.8 and 12.4 (no main-thread position edits) and makes every session replayable.
- **Reuse the existing view, picking, and command plumbing.** The Selection rewrite, Trap, and Slingshot build on `renderView.js`, `renderPick.js`, `sandboxFieldPointer.js`, and `simCoreControlCmds.js` rather than new subsystems.
- **Display-only catalog additions.** The Lab_Gallery needs a `layman` title and a `category` per experiment. These are display metadata added to `src/data/experimentCatalog*.js`, which the repository already treats as non-physics.
- **Phase 2 and 3 are additive renderers and an audio reader.** The Splat_Renderer and Audio_Engine consume Snapshots and never touch the kernel, so they cannot affect determinism or parity.

### Phase 1 follow-ups (checkpoint 13 feedback, 2026-12-01)

The maintainer tested Phase 1 in desktop browsers and on a tablet. Zoom works well, tablet performance is good, and the windowing and Toolbar are much closer to the goal but not finished. The stated goal for the panels is to show, hide, and move things out of the way to watch reactions.

**Accepted as-is for now.** The trap-drawn latency tail (checkpoint 13 harness: median 2 frames, max 3 frames, against the ≤ 1 frame budget of Requirement 18.5; see Performance budgets); the busy Lab_Gallery (to be simplified later); and the prettier and eslint formatting output. **Rule:** a file that formatting pushes past 150 lines still holds too much and is decomposed (Requirement 19.5).

**Findings from the code at checkpoint 13** (they shape tasks 19.1–19.8; 19.2, 19.3, 19.6, and 19.7 confirm the cause before fixing):

- **Panels.** `src/utils/panelState.js` defines `PANEL_STATES = ['collapsed', 'bar', 'tall']`, `nextPanelState`, `loadPanel`, and `savePanel`. `floating-panel.js` starts a drag only from the handle button (`[data-fp-handle]`); `tall` is `min(var(--fp-tall-height, 36rem), 100%)` high, which is about 75 % of a 768 px viewport; `bar` shows the `[data-fp-summary]` row below the header. The Developer_Drawer is its own organism with an open/closed state (`ui.drawer`), not a Floating_Panel.
- **Pointer.** `sandboxFieldPointer.js` binds `pointerdown`/`pointermove`/`pointerup`/`pointercancel`/`lostpointercapture` on `#simCanvas`, calls `preventDefault` on `pointerdown`, captures the pointer, and routes through `sandboxFieldRoute.js`. The canvas buffer is not scaled by `devicePixelRatio`, so canvas px equal CSS px. `DRAG_THRESHOLD_PX = 8` doubles as the long-press tolerance: any move past 8 px during the 500 ms long-press time starts a Trap instead. The tweezer is `k = 0.0004`, `cap = 0.03`; the AFM_Tip is `k = 0.05`, `cap = 1.5` (`trapTool.js`). `#panelLayer`, `#drawerMount`, and `#toolbarMount` are full-bounds layers with `pointer-events: none` whose children opt back in, and the Toolbar autohide reveal zone (`appToolbarHide.js`, `inRevealZone`) watches pointer input near the top edge.
- **Slingshot.** The Toolbar `slingshot` item is a `hint` ("Hold to aim"), not a selectable Tool, so a long press is the only way in. `sandboxFieldAimTime.js` slows the worker to `AIM_TIME_SCALE = 0.08` through `wasmSetSpeed` and restores the saved speed.
- **Selection and Inspector.** The pointer `selection.set` writes `SimState.selectedMoleculeIds`/`selectedAtomId` and calls `updateInspectorUI`; the highlight is `drawMoleculeSelection` (`rendererOverlay.js`), refreshed through `refreshMoleculeSelection` (`sandboxEventsField.js`). Task 9.5 moved the Inspector into a Floating_Panel, and task 11.1 changed picking and drawing to the drawn view's transform (`renderTransform.js`).
- **Pause and labels.** The toolbar pause calls `wasmSetPaused`. `rendererLabels.js` keeps an exponential moving average of each cluster's kinetic temperature (`_tempEma`) and label position (`_posEma`), keyed by the sorted atom ids and updated every render frame.
- **File sizes.** `node scripts/spec.js code lines` reports 17 files over 150 lines. Five are this feature's: `src/pages/sandbox/sandbox-view.js` (152), `src/pages/sandbox/sandboxFieldAimEnergy.js` (161), `src/sim/trapTool.js` (164), `scripts/parity/caseLegs.js` (169; 164 at the start of this feature), and `scripts/perf/perfBudgets.js` (187). The other 12 were over the limit before this feature and are untouched by it: `scripts/diag/eeqbc-dataset.js`, `scripts/golden/capture-start.js`, and ten files under `scripts/validate/`. `node scripts/spec.js tests` reports one file that was already over the limit, `scripts/validate/fidelity.test.js` (405 > 300). `node scripts/spec.js imports` is clean.

**Decisions.**

- **Panel model (19.1).** The Panel_States become `bar` → `window` → `docked` → `bar`. `bar` is the minimum (Panel_Header only); the icon-only `collapsed` state is retired. `window` fits its content up to 40 % of the panel layer height. `docked` pins to the nearer left or right edge at the full height below the Toolbar. The whole Panel_Header except its buttons drags. Persisted records migrate `collapsed → bar` and `tall → window`. A Hide_All_Toggle on the Toolbar and the `H` key hides and restores every panel and the Developer_Drawer.
- **Uniform pointer input (19.2).** Every canvas, panel, and Toolbar gesture uses the Pointer_Events_API only: no `mouse*` or `touch*` listeners, and no branch on `pointerType` except the mouse secondary-button Slingshot (19.3). Thresholds are in CSS px. The fix follows the diagnosis; the regression test drives the same path as mouse, pen, and touch and asserts the same Commands.
- **Slingshot (19.3).** The Slingshot becomes a selectable Tool on the Toolbar, replacing the hint: while the Slingshot is active, a drag on an atom aims at once. A secondary-button mouse drag aims under any Tool, with the canvas context menu suppressed. The long press stays for every Tool, with a Long_Press_Slop the diagnosis sets. Shift+drag is not used because Shift+click already spawns the armed element. **Maintainer decision:** the sim pauses during the aim for accurate aiming, and release or cancel restores the previous run state and speed.
- **Trap visualization (19.4).** A view-only Tether pass draws, per held Trap, a line from the trapped atom or the molecule's centre of mass to the target, coloured by Tool and scaled in thickness and glow by |F| / cap, with a small force and work readout. The pass computes the force with the kernel formula from Snapshot positions and the held Trap's k, cap, and target, so it calls no kernel function and sends no Command.
- **Fullscreen (19.5).** A Toolbar Fullscreen_Toggle uses the Fullscreen API with the `webkit`-prefixed fallback for iPadOS Safari. The toggle is hidden when neither API exists, shows Lucide `maximize`/`minimize`, and resizes the canvas on `fullscreenchange`/`webkitfullscreenchange`.
- **Selection regression (19.6).** The task diagnoses why a tap selects but neither the highlight nor the Inspector shows the Selection, then restores both. A browser test taps an atom and checks both.
- **Paused freeze (19.7).** While paused the worker advances no frame, and every readout is a function of the last Snapshot only, so repeated render frames draw identical values. Smoothing state advances once per new Snapshot frame, not once per render frame.
- **Decomposition (19.8).** Every file this feature added or changed that is over 150 lines after formatting is split, with exports and behaviour unchanged, checked only through `node scripts/spec.js code lines`, `tests`, and `imports`. No task runs `node scripts/spec.js all`. The 12 untouched files that were already over the limit stay as they are and are reported (see Open questions).
- **Commit (19.9).** Logical commits to `physics-platform-buildout`, staging explicit paths, with no force push. The maintainer's own `src/components/atoms/app-button/*` changes stay uncommitted unless the formatter touched them, and the report says so if it did.

**Open questions for the maintainer.** (a) Whether the 12 files under `scripts/` that were over the line limit before this feature should be decomposed in a later task; this design leaves them out of 19.8 because this feature does not touch them. (b) Whether the Hide_All_Toggle state should survive a reload; this design keeps it for the session only, so a reload always shows the panels.

### Phase 1 follow-ups (hands-on testing, 2026-12-01)

A second round of hands-on testing produced a sharper diagnosis and five more follow-ups (tasks 19.5 revised, 19.7 extended, and 19.17–19.19 with their tests). The starting point is the task 19.3 finding, confirmed in the Force_Cap table: a Trap past `cap / k` from its target pulls with the constant force `cap`, so the trapped atom or molecule drifts at `cap / (m·γ)`, independent of `k`. For one water at γ = 0.05 fs⁻¹ and 1×, that is about 3 pm/s for the 50 pN Optical_Tweezer and 150 pm/s for the 2.5 nN AFM_Tip; the tweezer's pull is real but far below the ~65 pm thermal wander, so it looks like nothing happens, and the AFM_Tip spring lags a quick pointer because it only reaches the target when held. Both tools stay physically honest; the fix is a new unphysical tool, clearer visualization, and device-matched defaults.

**Decisions.**

- **Force_Hand (task 19.17).** A new Tool that moves the grabbed atom, or the selected molecule's centre of mass (through the existing group trap), nearly 1:1 with the pointer. It is a stiff, near-critically-damped Trap with a large Force_Cap (tens of nN or more), so it rips bonds apart. It is labelled a sandbox force, not an instrument (Req 27.1). The kernel Trap gains an optional damping coefficient `c` and target velocity `(vtx, vty)`; the capped force becomes `F = clamp(−k·(x − target) − c·(v − v_target), cap)`. This extends the Trap input channel and is not a physics change: with `c = 0` and no target velocity the force is the undamped capped spring exactly as before, so no-damping runs stay byte-identical (Req 12.7, re-proved by task 19.20). External_Work still accumulates `F·dx`, now including the damping contribution (Req 27.8).
- **Stability of the stiff spring (task 19.17).** The spring constant `k` must respect the integrator timestep. With `ω = √(k/m)`, the Force_Hand picks `k` so `ω·DT` stays well below the BAOAB stability limit for the lightest atom (hydrogen, 1 u). As a calibration anchor, `k = 1 kJ/mol/(u·pm²)` gives `ω = 1 fs⁻¹`, and with `DT = 0.25 fs` that is `ω·DT = 0.25`; the Force_Hand keeps `ω·DT ≲ 0.1` for H (Req 27.6). The damping `c` is set near critical, `c ≈ 2·√(k·m)` for a representative mass, so the atom settles on the target without ringing (Req 27.7).
- **Device-default Tool (task 19.5 revision).** The Device_Default_Tool is read once from the Primary_Pointer: `matchMedia('(pointer: fine)')` (a desktop mouse or stylus) defaults to the Slingshot, a coarse primary pointer (touch/tablet) defaults to the Force_Hand. A persisted `ui.tool` overrides the default (Req 28.6). This is a device-level default, not a per-event `pointerType` branch; event handling stays uniform under the Pointer_Events_API (Req 28.7). On a fine pointer a click-and-drag on an atom aims the Slingshot; on a coarse pointer a touch-and-drag moves 1:1 and a long press still enters the Slingshot (Req 28.5). The task 19.3 accident — a still press that crosses the 8 px drag threshold after the 500 ms long-press time becomes a Slingshot aim by mistake — is fixed by gating the long press under the grab Tools to a coarse Primary_Pointer (maintainer decision, task 19.5), by the Long_Press_Slop, and by not promoting a press to an aim once it has already resolved to a Trap (§19).
- **Extended grab visualization (task 19.7).** The Tether pass covers every grab Tool (Optical_Tweezer, AFM_Tip, Force_Hand) and the Slingshot aim. Besides the Tether (coloured per Tool, thickness and glow by `|F| / cap`) it draws a force-field hint around the grab point (an animated field ring or lines scaled by `|F| / cap`) and a force (pN/nN) and work (ΔW) readout. The Force_Hand uses a distinct "impossible force" style (Req 24.11). All of it is view-only and legible at the tablet and desktop reference sizes (Req 24.12).
- **Composite tool icons (task 19.18).** Where one Lucide glyph does not read as the tool, `scripts/build-icons.js` composes a small custom SVG from two Lucide glyphs (for example a hand plus a spring or field lines for the Force_Hand, a beam or laser for the Optical_Tweezer, a cantilever tip for the AFM_Tip, a slingshot or target-with-arrow for the Slingshot), written alongside the extracted glyphs into `src/icons.json`. The composites keep Lucide's 24×24 stroke style (`stroke-width: 2`, round caps and joins) and are attributed under Lucide's ISC licence in `THIRD_PARTY_NOTICES.md` (Req 16.4–16.6).
- **Toolbar overflow (task 19.19).** Task 19.1 measured the Toolbar at 742 px on a 768 px viewport; adding the Slingshot Tool and the Fullscreen_Toggle pushes it past the row. A Toolbar_Overflow (a "more" menu or a collapsible tool group) holds the controls that do not fit, so the Toolbar never wraps onto the panels at 768 px and degrades gracefully on a phone (Req 29). The overflow lives in the `app-toolbar` component's layout, not in the item list, so it stays file-disjoint from the Slingshot and Fullscreen item changes.

## Architecture

```mermaid
flowchart LR
  subgraph Main[Main thread — Sandbox_UI]
    TB[Toolbar + Floating_Panels]
    TOOLS[Tools: Optical_Tweezer / AFM_Tip / Slingshot / Camera]
    SEL[Selection model]
    LAB[Lab_Gallery]
    DRW[Developer_Drawer]
    REND[Canvas_Renderer / Splat_Renderer]
    AUD[Audio_Engine]
  end
  subgraph Worker[Sim_Worker]
    CORE[simCore + Command queue]
    WASM[Wasm_Build Physics_Kernel\nTraps + Impulses]
  end
  CLI[CLI_Harness qas_sim\n--commands replay]
  PAR[Parity_Harness]

  TOOLS -->|Trap_Command / Impulse_Command| CORE
  SEL --> TOOLS
  LAB -->|loadScene| CORE
  DRW -->|config / sliders| CORE
  CORE --> WASM
  WASM -->|Snapshot triple buffer| REND
  WASM --> AUD
  WASM -. same source .- CLI
  CLI --- PAR
  CORE --- PAR
```

Three loops, as today: the interaction loop (pointer events → Commands) on the main thread, the simulation loop in the Sim_Worker, and the render loop (`requestAnimationFrame` → mirror Snapshot → draw). The render loop never blocks the simulation loop; a slow frame drops Snapshots.

### Phase gating

- **Phase 1** touches: `wasm-kernel/` (Traps, Impulse replay, External_Work), `src/sim/simCore*Cmds.js` and `simProtocol*.js` (new commands, observable), `src/pages/sandbox/` (pointer, selection, gestures), new `src/components/` surfaces (Toolbar, Floating_Panel, Lab_Gallery, Developer_Drawer), `src/index.html` (shell), `scripts/parity/` and `wasm-kernel/tests/` (parity, replay), `scripts/perf/` (budgets), `scripts/build-icons.js` and `src/icons.json` (Lucide).
- **Phase 1 follow-ups** (tasks 19–20) touch: `src/utils/panelState.js` and `src/components/molecules/floating-panel/` (panel model, Hide_All_Toggle state), `src/pages/sandbox/sandboxField*.js` and `src/sim/trapTool.js` (pointer, Slingshot), a new Tether pass beside `src/sim/renderer*.js`, `src/utils/toolbarItems.js`, `src/utils/uiIcons.js`, `scripts/build-icons.js`, and `src/components/organisms/app-toolbar/` (Slingshot Tool, Hide_All_Toggle, Fullscreen_Toggle), the selection and Inspector path (`rendererOverlay.js`, `src/sim/ui.js`, `src/sim/inspector*.js`), the pause path (`src/sim/simCore*.js`, `src/sim/simWorkerLoop.js`) and `src/sim/rendererLabels.js`, and the files split by 19.8. No kernel file changes.
- **Phase 2** adds: Focal_Slab in `renderView.js`/`renderPick.js`, a WebGPU `src/sim/splat/` renderer with a Canvas fallback, and zoom/locality controls.
- **Phase 3** adds: the core Audio_Engine in `src/utils/audioSynth*.js`.

### Frame pipeline (kernel, with Traps)

`step_frame_inner` is unchanged except that the force accumulation now also adds the Trap forces, and the External_Work accumulator is updated for trapped atoms and on Impulse application:

1. rebuild cell list (unchanged)
2. `baoab_substeps`: before each force call, add each active Trap's capped spring force to its atom's force accumulator; the trapped atom is **not** excluded from the B, A, O steps (it jitters and is thermostatted); accumulate External_Work as F_trap · dx over the substep
3. alignment, boundary, plasma break, bond list, cooldowns, observables (unchanged), with External_Work written into the Observables

With the Trap array empty, step 2 adds nothing and the pipeline is byte-identical to the current one.

## Components and Interfaces

### 1. Kernel Traps (`wasm-kernel/src/physics/`)

New state, in `types.rs` `State`, preallocated (no step-loop allocation, Req 6.1 of the parked-physics rules):

```rust
pub const MAX_TRAPS: usize = 16;         // ≥ realistic multitouch
pub const MAX_TRAP_MEMBERS: usize = 64;  // largest molecule a group trap moves
pub const TRAP_STRIDE: usize = 15;       // kind, k, cap, tx, ty, active, arg0, arg1,
                                         // px, py, fx, fy (work), c, vtx, vty (task 19.17)
pub traps: Vec<f64>,                     // MAX_TRAPS * TRAP_STRIDE, zeroed
pub trap_members: Vec<u32>,              // MAX_TRAPS * MAX_TRAP_MEMBERS, group member slots
pub n_traps: usize,
pub ext_work: f64,                       // External_Work, kJ/mol
```

A trap is one of two kinds. A **single trap** (`kind = 0`, `arg0 = slot`) pulls one atom. A **group trap** (`kind = 1`, `arg0 = member_start` into `trap_members`, `arg1 = member_count`) pulls a whole molecule rigidly. New functions in a new `traps.rs` module (kept small), called from `integrator.rs`:

- `set_trap(st, trap_id, slot, k, cap, tx, ty)` — write a single-trap row; mark active.
- `set_group_trap(st, trap_id, member_slots, k, cap, tx, ty)` — copy the member slots into `trap_members`, write a group-trap row.
- `set_trap_damped` / `set_group_trap_damped(…, damp: Damping { c, vtx, vty })` (task 19.17) — the same with the damping columns; `set_trap`/`set_group_trap` are these with `Damping::NONE`. A negative or non-finite `c`, or a non-finite target velocity, is rejected and changes nothing.
- `clear_trap(st, trap_id)` — mark the row inactive; the atom keeps its velocity (no zeroing, no teleport).
- `apply_traps(st)` — for each active trap:
  - single: `f = clamp(-k * (x_atom - target) - c * (v_atom - v_target), cap)`, add to the atom's force accumulator, add `f · dx` to `st.ext_work`;
  - group: compute the members' centre of mass `x_com`, its velocity `v_com`, and total mass `M`, form `F = clamp(-k * (x_com - target) - c * (v_com - v_target), cap)`, the uniform acceleration `a = F / M`, add `m_i * a` to each member's force accumulator, and add `F · dx_com` to `st.ext_work`. Because every member gets the same acceleration, the net internal force is zero and the molecule translates rigidly without stressing its bonds (Property 5).
  - The damping coefficient `c` and target velocity `(v_target)` default to zero/absent (task 19.17). With `c = 0` and no target velocity this is the undamped capped spring, so a no-damping run is byte-identical to the pre-19.17 kernel (Req 12.7). The Force_Hand sets a stiff `k`, a near-critical `c`, and a large `cap` to move atoms 1:1; External_Work counts `F · dx` including the damping contribution (Req 27.8).

Wasm exports in `lib.rs` (wasm32 only), mirrored by the CLI:

- `wasm_set_trap(trap_id: u32, slot: i32, k: f64, cap: f64, tx: f64, ty: f64, c: Option<f64>, vtx: Option<f64>, vty: Option<f64>)` (slot < 0 clears)
- `wasm_set_group_trap(trap_id: u32, member_slots: &[u32], k: f64, cap: f64, tx: f64, ty: f64, c: Option<f64>, vtx: Option<f64>, vty: Option<f64>)`
- The trailing damping arguments are `Option<f64>` (task 19.17): wasm-bindgen passes an omitted, `undefined`, or `null` JS argument as `None`, which the export reads as 0, so a six-argument call from older JS is the undamped trap. A plain `f64` would turn an omitted argument into NaN, which the kernel rejects.
- `wasm_clear_trap(trap_id: u32)`
- `wasm_init`, scene load, and clear reset `traps`, `trap_members`, `n_traps`, and `ext_work` to zero.

`obs_ptr` gains `OBS_EXT_WORK`; `OBS_LEN` in the kernel grows accordingly and the browser `OBS_LEN` in `simProtocolLayout.js` grows from 9 to include it.

### 2. Command_Channel: trap and impulse (`src/sim/simCoreControlCmds.js`)

Add handlers alongside `drag` and `impulse`:

```js
trap(c, cmd) {
  if (cmd.ids) {                                  // group trap: map ids → slots
    const slots = cmd.ids.map((id) => c.slotOf(id)).filter((s) => s !== undefined);
    c.wasm.wasm_set_group_trap(cmd.trapId >>> 0, Uint32Array.from(slots),
                               cmd.k, cmd.cap, cmd.x ?? 0, cmd.y ?? 0);
    return slots.length > 0;
  }
  const slot = cmd.id < 0 ? -1 : (c.slotOf(cmd.id) ?? -1);
  c.wasm.wasm_set_trap(cmd.trapId >>> 0, slot, cmd.k, cmd.cap, cmd.x ?? 0, cmd.y ?? 0);
  return slot >= 0;
}
```

`impulse` already exists. Both are frame-stampable through the existing `submit`/`applyDue` path in `simCore.js`, so a `trap`/`impulse` with `atFrame: f` is applied at the same frame boundary as the CLI (Req 12.5).

### 3. CLI Commands_File (`wasm-kernel/src/bin/qas_sim/commands.rs`)

Extend the `Command` enum and `parse`/`apply` with:

- `Trap { trap_id: u32, slot: usize, k: f64, cap: f64, tx: f64, ty: f64, c: f64, vtx: f64, vty: f64 }` → `set_trap_damped` (and `GroupTrap` with `slots`); the JSON fields `c`, `vtx`, `vty` are optional and default to 0 (task 19.17)
- `Impulse { slot: usize, dvx: f64, dvy: f64 }` → `add_impulse`

The Commands_File addresses atoms by **slot** in the CLI (as `--commands` does for a loaded scene). The browser leg addresses by **id**; `caseLegs.js` already translates the worker messages, so the parity case generator emits both forms from one case. The existing "rejects `drag`" test is updated to assert `trap` and `impulse` now parse and that malformed entries still fail.

### 4. Pointer, gestures, and Selection (`src/pages/sandbox/sandboxField*.js`)

- **`sandboxFieldPointer.js`** rewrite: on `pointerdown`, `pickAtom` decides atom vs empty space. Atom → begin a Trap after the drag threshold, or a Slingshot after the long-press timer, or a tap-select if released without moving. Empty space → a Camera gesture. A per-pointer map `pointerId → { trapId, atomId }` supports multitouch; each pointer owns one trap id.
- **`sandboxFieldSelect.js`** (new, ≤150 lines): the pure Selection transition `nextSelection(current, pick)` implementing Requirement 5, extracted so it is unit- and property-testable without the DOM.
- **`sandboxFieldAim.js`** keeps the Slingshot aim and fire, now sending `impulse` through the trap-aware path and reading the Speed_Cap.
- **`sandboxFieldCamera.js`** (new): pan, pinch-zoom, and (Phase 2) focal-depth from empty-space gestures, writing `SimState.view`/`Camera` only (no Commands).

**Phase 1 follow-ups (tasks 19.2, 19.3; Req 6.9, 6.10, 8.1, 8.2, 8.6–8.10).**

- **One input model.** The canvas binding listens only to Pointer_Events_API events (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`, `lostpointercapture`) and to `wheel`, with `touch-action: none` on `#simCanvas` so the browser does not take touch or pen drags. It captures the pointer on `pointerdown` and reads `button`/`buttons` only to tell the primary button from the mouse secondary button. The router receives `{ pointerId, p, button }` and never branches on `pointerType`, so the same path from a mouse, a pen, or a touch produces the same router calls and Commands (Property 13). Gesture thresholds are in CSS px.
- **Grab diagnosis (19.2).** Hypotheses to confirm in order, each with a failing test before the fix: (1) mouse `pointermove` events stop reaching the router, for example because pointer capture is lost or a `pointer-events: auto` element in `#panelLayer`, `#drawerMount`, or `#toolbarMount`, or the Toolbar reveal zone, takes the events; (2) the Trap target transform (`pointerToWorld` through `lastView().xf`) differs for mouse events, for example through the depth plane or a stale view; (3) the tweezer `k`/`cap` is too weak for the speed of a mouse drag, so the target outruns the atom (a mouse moves faster than a finger, and with `cap / k = 75 pm` the force saturates almost at once); (4) `preventDefault` or capture ordering differs for mouse. The fix changes only the cause found. A Force_Cap change must keep Requirement 7.1 (tweezer cannot rupture a covalent bond) and is recorded in Force_Cap values.
- **Grab diagnosis result (task 19.3).** Hypotheses (1), (2), and (4) are ruled out: driven headlessly, the same drag by mouse and by touch reaches the router with capture held, posts the same `trap` Commands with targets at `pointerToWorld` of the pointer, and moves the molecule the same at the same pace. Hypothesis (3) holds in a refined form. A Trap past `cap / k` from its target pulls with the constant force `cap`, so the trapped atom or molecule moves at most at the drift speed `cap / (m·γ)`, whatever `k` is. For one water at γ = 0.05 fs⁻¹ and 1×, that is about 3 pm per wall second for the tweezer and 150 pm per wall second for the AFM_Tip. A typical mouse drag crosses 400 pm in under half a second and is released at once, so the AFM_Tip moves the water about 30 pm and the tweezer under 1 pm. A slower finger drag held at the end lets the AFM_Tip arrive. The gap is gesture duration, not input type, so no input code changed except setting `touch-action: none` on `#simCanvas` in the binding. The tweezer's pull is real but smaller than the thermal wander, so it looks like nothing happens. The Tether (Trap visualization) makes the pull visible.
- **Slingshot entry (19.3, implemented in task 19.5).** The Slingshot is a selectable Tool (`ui.tool = 'slingshot'`, Toolbar `kind: 'tool'`, replacing the `hint`). Each press on an atom gets an intent at `pointerdown` (`sandboxFieldGesture.js`): `aim` while the Slingshot is the active Tool or for the secondary button (`button === 2`, a mouse right button or a pen barrel button) under any Tool, else `grab`. An `aim` press enters aim mode as soon as it passes the 8 px drag threshold (Req 8.7, 8.8), with the pull-back counted from the down point; no Trap is made. The canvas `contextmenu` event is suppressed. A long press (500 ms) enters aim mode for an `aim` press, and for a `grab` press only where the Primary_Pointer is coarse (Req 8.1, 28.5; maintainer decision in task 19.5, see §19). While such a long press is pending, a `grab` press stays a press within the Long_Press_Slop and becomes a Trap only past it (Req 8.9). `LONG_PRESS_SLOP_PX = 12`: task 19.3 found the 8 px drag threshold doubling as the long-press tolerance, so any wobble past 8 px during the 500 ms dropped the long press and started a Trap; 12 px is 1.5 × the drag threshold. A press that has resolved, to a Trap or an aim, never changes again. While another pointer aims, a press that would aim stays a press, sets no Trap, and is no tap. Empty-space gestures stay Camera gestures under every Tool (Req 9.5); the router reads `button`, never `pointerType`.
- **Aim pause (19.3, implemented in task 19.5).** `sandboxFieldAimTime.js` changes from slowing to pausing; `SimState.timeScale` is saved and restored but not changed while paused, and the aim overlay reads "paused while aiming". An `impulse` sent while paused is applied by the worker at once at the current frame boundary (`simCore.submit`), so it acts in the first frame stepped after the resume, the same state as the impulse stamped `atFrame` with that frame (`sandboxFieldAimTime.test.js`). `pauseForAim()` saves `{ paused, speed, timeScale }` once per aim and sends `wasmSetPaused(true)`. `restoreAfterAim()` restores the saved run state and speed exactly, `max` (Infinity) included: it sends the saved speed, then `wasmSetPaused(saved.paused)`. On release, `aimRelease` sends the `impulse` Commands first and then restores, so the kick applies at the first frame that runs (Req 8.10). If the user had paused before the aim, the sim stays paused after release, and the kick applies when the user resumes or steps (Property 16). Because the aim freezes the frame, the aim CoM and the Kick_Energy references stay fixed while the user aims, which is the accuracy the maintainer asked for.

### 5. Trap tools and mass-weighted molecule drag (`src/sim/trapTool.js`, new)

- A Tool registry with the active Tool and its Force_Cap, spring constant, and (for the Force_Hand) damping coefficient: Optical_Tweezer, AFM_Tip, and Force_Hand (task 19.17). The Slingshot is a Tool too but aims an Impulse rather than holding a Trap. The active Tool on first load is the Device_Default_Tool (§18), overridden by a persisted `ui.tool`.
- `grabAtom(pointerId, atomId, targetPm)` sends a single `trap` Command with the Tool's `k` and `cap`.
- `grabMolecule(pointerId, ids, targetPm)` sends a group `trap` Command carrying the molecule's atom ids; the kernel applies the capped centre-of-mass spring and distributes it mass-weighted so every atom gets the same acceleration and the molecule translates rigidly without stressing its bonds (Property 5). A molecule larger than `MAX_TRAP_MEMBERS` is trapped by its first `MAX_TRAP_MEMBERS` atoms.
- Two-finger molecule splitting uses two independent single Traps on two atoms of the molecule (Req 6.6), not the group trap.
- `releaseTrap(pointerId)` sends a clearing `trap` Command.

### 6. Toolbar and Floating_Panels (`src/components/`)

- `app-toolbar` (organism): a movable bar that renders the active Tool and the Default_Tools, autohides after an idle interval, reappears on pointer input, and persists its position and autohide flag in local storage. Reduced_Motion disables the transition.
- `floating-panel` (molecule): a draggable wrapper with the three Panel_States and a pure state helper `nextPanelState(s)` (`bar → window → docked → bar` since task 19.1; tasks 9.3–9.5 built `collapsed → bar → tall → collapsed`), position and state persisted. The Inspector, reaction log, species list, and Energy_Readout are Floating_Panels. The Developer_Drawer is its own organism with an open/closed state (§8) and has no Panel_State.
- Shared persistence helper `src/utils/uiPersist.js` (get/set a namespaced local-storage record), used by the toolbar and panels.

**Panel model rework (task 19.1; Req 3).**

```mermaid
stateDiagram-v2
  [*] --> bar : first load or migrated "collapsed"
  bar --> window : state button
  window --> docked : state button (dock side = nearer edge)
  docked --> bar : state button
  docked --> window : drag Panel_Header past threshold
  [*] --> window : migrated "tall"
```

- **`bar`** (minimum): the Panel_Header only, about 44 px high. The Panel_Header holds the title, the panel's `[data-fp-summary]` text truncated to one line where the panel provides one (for example the Energy_Readout's External_Work), and the buttons. The body is hidden.
- **`window`**: a small floating window. The height fits the content up to `--fp-window-max`, which is 40 % of the panel layer height (`max-height: 40%` against `#panelLayer`). That replaces the 36 rem `tall` height, which was about 75 % of a 768 px viewport. A resize grip at the bottom edge sets a persisted height `h` within the layer bounds if the implementation costs little (Req 3.12 is optional); without the grip the window is content-fit only. Overflow scrolls inside the body (Req 3.4).
- **`docked`**: pinned to the left or right edge (`dock: 'left' | 'right'`, chosen when docking as the half of the layer holding the panel's centre, Req 3.9), from the bottom of the Toolbar to the layer bottom (Req 3.8). The Toolbar height is read from `#toolbarMount`'s bar box; a Toolbar moved away from the top leaves the docked panel the full layer height. Several panels docked on one side stack in their DOM order and share the height equally. Dragging a docked panel's Panel_Header past the drag threshold changes the panel to `window` at the pointer, keeping the grab offset (Req 3.10).
- **Header drag.** The `pointerdown` handler sits on the whole Panel_Header and returns early when `event.target.closest('button, a, input, select, [data-fp-nodrag]')` is inside the Panel_Header (Req 3.11), so buttons click normally. The handle button stays as the keyboard target for arrow-key nudges and its accessible name. All panel dragging uses the Pointer_Events_API with pointer capture.
- **Default heights and states.** The default-view panels start in `bar` on first load, as they do today. A panel opened to `window` is at most 40 % of the layer height, which is smaller than the former `tall` height. The `--fp-tall-height` override is removed, and no default-view panel sets a height of its own.
- **Hide_All_Toggle (Req 3.14–3.16).** A pure helper `hideAllPanels(records, drawerOpen)` returns `{ hidden: true, saved }`, and `showAllPanels(saved)` returns the saved records and the drawer's open state. The page applies the result by setting `hidden` on each `<floating-panel>` and closing or reopening the Developer_Drawer. The Panel_States and positions are untouched while hidden, so showing restores them exactly (Property 12). The toggle is a Toolbar `toggle` item (`key: 'panels'`, icons `eye`/`eye-off`, `aria-pressed` while hidden) plus the `H` key on `document`, ignored while focus is in an `input`, `textarea`, `select`, or `[contenteditable]` element or when a modifier key is held. Shift+H stays free; the existing Shift+B, Shift+D, and Shift+P debug keys are unaffected. The hidden flag lives for the session only.
- **Migration (Req 3.13).** `loadPanel` maps a stored `state` through `migratePanelState`: `collapsed → bar`, `tall → window`, a current state to itself, and anything else to the panel's default. The next `savePanel` writes the migrated record. `nextPanelState` normalizes its input the same way before advancing (Property 9, Property 11).
- **Tests to update.** `src/utils/panelState.test.js` (cycle, migration, and clamp), `floating-panel.test.js`, `default-panels.test.js`, and `default-panels-fit.test.js` change from the old states to the new ones, and the old `collapsed` icon-only assertions are removed.

### 7. Lab_Gallery (`src/sim/labGallery*.js` + `src/components/`)

A full-canvas overlay that replaces `experimentLibrary*.js`'s dropdown drawer. Reads `EXPERIMENT_CATALOG`, groups by the new `category` field, shows each card's `layman` title, formula, and `app-icon`. Keeps the existing search and tag filter. Selecting a card calls `loadClassicExperiment(id)`.

### 8. Developer_Drawer (`src/components/.../developer-drawer`)

A drawer organism (as built in task 9.6: closed by default, open state persisted as `ui.drawer`) that mounts the existing `physics-controls`, `thermo-plot`, the quark/Morse canvases, and the preset selector. The current `#physicsPanel` mount in `sandbox-view.js` moves into this drawer. The Inspector, reaction log, and species list stay in the default view as their own Floating_Panels. The Hide_All_Toggle closes an open drawer and reopens it on show (Req 3.14, 3.15).

### 9. Icon unification (`scripts/build-icons.js`, `src/icons.json`)

Extend `ICON_MAP` with the Lucide names the new Toolbar and tools need (for example `move`, `crosshair`, `magnet`, `flame`, `thermometer`, `volume-2`, `volume-x`, `play`, `pause`, `rotate-ccw`, `trash-2`, `atom`, `sliders`, `layers`). `npm run postinstall` regenerates `src/icons.json`. Templates render `<app-icon name="…">` in place of emoji.

### 10. Focal_Slab and Camera (Phase 2, `src/sim/renderView.js`, `renderPick.js`, `sandboxFieldCamera.js`)

`SimState.view` gains `slabDepth` and `slabThickness`. `buildView` already projects depth; add a per-atom in-slab test, a blur/dim factor by `|z − slabDepth|`, and a flag used by `pickAtom` so only in-slab atoms are pickable (Req 20.3). The 2D orthographic mode is a thin slab with the camera straight on, as today's `mode: 'ortho'`.

**Focal-depth gesture (task 14.2; Req 9.3, 20.4, 22.1).** Depth z runs from the back face −D/2 to the front face +D/2, with +z toward the viewer. On every control, down is deeper. The 2D view keeps the Phase 1 gestures unchanged. The depth gestures exist only in the 3D view of a box with depth (`focalSlab(…).active`). The math is pure, in `src/sim/focalDepth.js`; the camera state is in `sandboxFieldCamera.js` (pan and zoom math split to `sandboxFieldCameraMath.js`).

| Input | 2D view | 3D view |
| --- | --- | --- |
| one-pointer drag on empty space | pan | pan |
| two-pointer pinch | zoom about the midpoint, panning with it | the same |
| two-pointer parallel vertical drag | pan (part of the pinch) | moves the focal depth; a drag down goes deeper, and a drag the canvas height crosses the box |
| wheel | zoom about the cursor | zoom about the cursor |
| Shift+wheel or Alt+wheel | zoom about the cursor | moves the focal depth; a scroll down goes deeper, and 2000 px of scroll (20 steps) crosses the box |
| Ctrl+wheel (trackpad pinch), Meta+wheel | zoom | zoom |
| focal-depth gauge | hidden | press or drag the track; scroll over it; arrow keys (5 % of D), Page Up/Down (20 %), Home/End (front/back face); + and − change the thickness by ×1.25 |

- **Two-pointer discrimination** (`twoFingerKind`). In 3D a two-finger touch waits until one finger has moved `TWO_FINGER_DECIDE_PX` = 10 CSS px. Each finger reports its own `pointermove`, so while the other finger has not moved yet, the touch waits up to 30 px. The kind is then fixed for the rest of the gesture. It is `depth` when both fingers move the same vertical way, the midpoint moves at least twice as far vertically as horizontally, and the spread changes by less than `SPREAD_RATIO` = 0.75 of that vertical move. Anything else is the pinch, caught up from where the fingers went down. Adding or lifting a finger re-bases the gesture as in Phase 1.
- **Why Shift or Alt.** Shift+click spawns and Shift+drag is unused (§4), but Shift+wheel is free. Ctrl+wheel is the platform's trackpad pinch, so it stays a zoom. Chromium delivers Shift+wheel as `deltaX` on some platforms, so the larger axis is read.
- **Zoom and pan on the focal plane.** In 3D, pan and zoom hold the world point on the Focal_Slab plane under the pointer. `cameraFrame` multiplies the base px per pm by the slab plane's perspective scale in the last drawn view, so the sharp atoms stay put (Req 22.1). In 2D, and with the slab at the view focus depth, that scale is 1 and the Phase 1 math is unchanged.
- **Focal-depth gauge** (`src/components/molecules/focal-depth-gauge/`). `sandboxDepthGauge.js` mounts it in `#canvasContainer` from `bindEvents`. It is a 52 px wide strip at the left edge, vertically centred, rendered only in the 3D view. Top to bottom: the `focal-depth` Icon_Set glyph, a + button, a vertical slider track (`role="slider"`, top = front face) showing the slab band and the focal line, a − button, and the thickness readout. Every control is at least 44 × 44 CSS px. Input uses Pointer Events with capture only. The fade-in is dropped under prefers-reduced-motion. The gauge polls the view settings once per animation frame and re-renders only on a change.
- **View-only.** The gestures and the gauge write `slabDepth` and `slabThickness` into `SimState.view` through the clamping `setSlabDepth`/`setSlabThickness`, and send no Command (Property 10). `persistView` saves them on the slow tick (`ui.view`).

**Locality region (task 14.2; Req 22.2).** While `locality < 1`, the Canvas_Renderer draws only the atoms within locality × half the box diagonal (at least 50 pm) of the Camera focus (`src/sim/renderLocality.js`). The Camera focus is the world point drawn at the canvas centre on the focal plane: the view anchor (the selected atom or the box centre) moved by the Camera pan, at the Focal_Slab depth in 3D and the anchor's depth in 2D. A pan or a zoom about the cursor therefore carries the region with the view, and in 3D the region follows the focal plane. Atoms are wrapped to their minimum image about that centre. `buildView` exposes it as `view.center`, which the locality circle (`rendererFrame.js`) and the Tether pass (`rendererTrap.js`) use. With the locality at 1 there is no region, as before, and at pan 0 in 2D the region is the Phase 1 one. The radius stays a fraction of the box, not of the visible area; off-canvas atoms are already skipped in the locality and 3D views. The Splat_Renderer still culls about `view.xf.focus` (`splatScene.js`); to match, it should use `view.center`.

### 11. Splat_Renderer (Phase 2, `src/sim/splat/`)

- `splatRenderer.js` detects `navigator.gpu`; on success it initializes a WGSL instanced-Gaussian pipeline, on failure it returns the Canvas_Renderer.
- Per atom it builds an illustrative valence density from the element's quantum numbers (s/p lobe shapes), sizes and colours the cloud by the Snapshot partial charge, and blends bonded atoms' densities across the bond.
- Reads only Snapshot fields; a visible "illustrative orbitals (classical kernel)" label is shown (Req 21.5).

**Refinement (task 15.1).** API: `await createSplatRenderer(canvas, opts)` → `{ supported, kind: 'webgpu'|'canvas', reason, adapter, draw(snapshot, view), resize, destroy, lost }`, where `snapshot` is a decoded Snapshot and `view` the `buildView` result (only `view.xf`, `view.radius`, and `view.slab` are read). `supported` is true only when there is an adapter, a device, both pipelines, and a successful clear of a scratch canvas. Headless SwiftShader on macOS fails that last check, and the renderer falls back with the reason. A lost device stops drawing and calls `opts.onLost`; the runtime switch is task 15.2.

- **Templates** (`slaterRules.js`, `orbitalSampling.js`, `splatTemplates.js`): for each element and integer charge state, N points (default 1024) sampled from the valence shell. The shell is the highest-n subshells plus an open (n−1)d. Z_eff and n* come from Slater's rules (Slater, Phys. Rev. 36, 57, 1930). The radial part is the nodeless Slater orbital r^(n*−1)e^(−ζr), sampled as a Gamma variate. The angular part is |Y|² of the real s, p, d harmonics, and orbitals fill by Hund's rule with p_z first and paired last. A bonded atom's frame puts z on its first bond and x toward its second bond; an unbonded atom is drawn spherically averaged. Sampling is seeded by the template key, so templates are deterministic.
- **Charge** (`splatCharge.js`): q = `ATOM_F.Q` is split between the states ⌊q⌋ and ⌊q⌋+1. Each state draws its own shell, so Na⁺ is the compact 2s²2p⁶ shell. Anions stop at the next noble gas. The electron-weighted ⟨r⟩ never grows as q rises. The colour moves 0.6·min(1,|q|) toward blue (q < 0) or red (q > 0).
- **Bonds** (`splatBondTemplate.js`): each bond draws the LCAO overlap density 2φ_Aφ_B/(1+S), sampled in prolate spheroidal coordinates. S is the 1s overlap formula of Mulliken et al. (J. Chem. Phys. 17, 1248, 1949), giving 0.86 shared electrons for H₂. Each atom gives up S/(1+S) of its own cloud, scaled by the covalency 1 − (Δq/2)². This conserves the drawn electrons.
- **Draw** (`splatGpu*.js`, `splatShaders.js`): one instanced draw of 6 vertices per point, one instance per charge state and per bond. Each point is a round, windowed Gaussian. The points add into an rgba16float column-density target, and a full-screen pass applies the tone map 1 − e^(−D^0.7). The level of detail draws a prefix of the shuffled points sized to the cloud's area on screen. Outside the Focal_Slab (`renderSlab.js` `slabFactor`), the weight is multiplied by 1 − dim and σ by 1 + 1.5·blur.
- **Canvas fallback** (`splatCanvas.js`, `splatSprite.js`): the same instances, drawn as cached sprites projected along the frame axis nearest the view axis. They are added with `lighter` compositing into a half-resolution buffer.
- **Label**: `<orbital-label>` (src/components/atoms) shows "Electron clouds: illustrative (classical kernel)" at the bottom right, above the sim-hud.
- **Dev overlay**: `splatDev.js` `mountSplatDev()` was used for live checks until task 15.2 wired the renderer into the page. It stays as a console tool; it stacks its own canvas over #simCanvas and turns the page's canvas glow off while mounted.

**Renderer selection (task 15.2; Req 21.2, 21.6, 21.7).**

- **Choice** (`src/sim/splat/splatChoice.js`, pure): `chooseRenderer({ gpuSupported, atomCount, userToggle })` returns `'webgpu'` when WebGPU is usable (`createSplatRenderer` reported `supported` and the device is not lost), else `'splat-canvas'` up to `CANVAS_SPLAT_MAX_ATOMS` = 64 atoms, else `'canvas'` (the Canvas_Renderer's own glow). With the toggle off it returns `'canvas'` with no clouds. `atomCount` is `SimState.atoms.length`, and the choice is made again every frame, so a scene load or a spawn past the threshold switches at the next frame.
- **Threshold, measured** (`.check/cfui-15.2/`, Reference_Device, default headless Chromium with no WebGPU adapter). Per frame, the splat Canvas fallback adds this much main-thread time over the Canvas_Renderer alone: up to 4.5 ms at 64 atoms or fewer (water_cluster 4.2 ms), 3.5–8.6 ms at 128 atoms, and 3.0–7.4 ms at 192 (knallgas_3d 7.0 ms). With the fallback on knallgas_3d, the render rate still passes (57–58 fps). The Trap Command latency, however, rises to 16.6–16.9 ms against the 16.7 ms budget; with the clouds off under the same load it is 6.4 ms. The 128-atom h2_cl2 gives the same 16.6 ms, and the 384-atom water_liquid drops from 27–31 fps to 21–22 fps. With water_cluster as the light scene, every Req 18 budget holds. Without WebGPU, the two reference scenes therefore draw the Canvas_Renderer glow, and the perf harness's default run measures the same path as before. With WebGPU (Metal), the splats draw both reference scenes at 60 fps.
- **Composition.** The splat layer replaces only the atom body. The clouds draw on their own canvas just behind #simCanvas (`sandboxOrbitalsCanvas.js`). That canvas is the same size as #simCanvas, has `z-index: -1` inside the isolated #appShell (over the page background and under #simCanvas), and takes no pointer events. The Canvas_Renderer still draws the grid, bonds, atom cores with their symbols, mass and charge, the molecule labels, the Selection, Tethers and the aim overlay on top, so they stay crisp and testable on #simCanvas, and `pickAtom` and every gesture still run on #simCanvas. While a splat renderer draws the clouds (`splatClouds()`), the Canvas_Renderer skips the atom and bond glow and the |Ψ|² dots, and draws the core fill at 0.3 opacity, so the cloud shows through the core. No pixels are read back. Each frame (`sandboxOrbitals.js` `frame()`) chooses the renderer, takes the newest Snapshot, draws the Canvas_Renderer (which builds the view), and then draws the clouds of that Snapshot under that view. PBC ghost tiles get cores without clouds, as in task 15.1.
- **Render toggles** (Developer_Drawer #renderToggles). "Gaussian Splats" (`SimState.showGaussian`) turns the orbital clouds on and off. On, the page draws the WebGPU splats where WebGPU works, else the splat Canvas fallback up to 64 atoms, else the canvas glow. Off, it draws no clouds and no glow. "|Ψ|² Cloud Dots" (`SimState.showMonteCarlo`) stays a Canvas_Renderer-only option. It draws dots only on atoms that carry `electrons`, which means atoms added on this page, because Snapshot atoms carry none. It is hidden while splats draw the clouds. Both labels carry a `title` that says this.
- **Device loss.** The page creates one renderer at boot. Its `onLost` callback, and as a backstop a non-empty `lost()` reason, drops the WebGPU renderer and its canvas and logs one warning ("[qas] orbital clouds: <reason>; switched to the Canvas renderer"). The next frame draws on the Canvas path without a reload. The splat Canvas fallback is built on a fresh canvas, because a WebGPU canvas cannot take a 2D context, and it draws from the following frame. `createSplatRenderer` logs the loss itself only when the caller passes no `onLost`, and its `quiet` option drops the fallback log. A real GPU-process crash (CDP `Browser.crashGpuProcess`, headless Metal) switched at the first frame after the loss message and kept 60 fps.
- **Label.** The `<orbital-label>` is mounted while the chosen renderer draws clouds (`'webgpu'` or `'splat-canvas'`) and removed otherwise. The renderers are created with `label: false`.
- **Resize.** `watchResize(redraw)` (`sandboxCanvas.js`) calls the page frame after `resizeCanvases()`. The cloud canvas matches #simCanvas's size inside `frame()` and is redrawn in the same ResizeObserver callback.
- **HUD mounts.** `sandboxCanvas.js` `mountHud()` remains the place for HUDs over the canvas (the sim-hud). The cloud canvas sits before #simCanvas and never covers a HUD.
- **Locality centre (fixed at checkpoint 16).** `splatScene.js` wraps and culls the clouds about `view.center ?? view.xf.focus`, the same centre the Canvas_Renderer's `cullAtoms` uses (task 14.2), so with locality < 1 and a pan the clouds are drawn at the same periodic image and inside the same region as their cores. Before the fix it used `view.xf.focus`, the unpanned anchor. `splatScene.test.js` covers a panned region, the wrap across a box face, the 3D region at the Focal_Slab depth, and the fallback to `xf.focus` when a view has no `center`.

### 12. Audio_Engine (Phase 3, `src/utils/audioSynth*.js`)

Extends the existing `audioSynth.js`. Off by default. A per-species synth voice with pitch from the vibrational frequency scaled into the audible band (heavier isotopes lower), bond form/break notes (pitch by bond type, loudness by energy) driven by Snapshot bond events, and collision clicks from Snapshot velocity changes. A master mute and volume. Reads Snapshots only.

### 13. Trap visualization (Phase 1 follow-up, task 19.4; Req 24)

- **Data.** `createTrapTool` gains a read-only `heldTraps()` that returns, per held Trap, `{ trapId, toolId, ids, k, cap, target, workAtGrab }`. `workAtGrab` is the External_Work from the Snapshot at the grab. The Tether pass reads this list and the mirrored Snapshot atoms; it sends nothing and changes no state (Req 24.8).
- **Geometry.** A single Trap's anchor is the trapped atom's Snapshot position. A group Trap's anchor is the mass-weighted centre of mass of the same member list the kernel uses (the first `MAX_TRAP_MEMBERS` ids). The force is `F = clamp(−k·(x_anchor − target), cap)`, the kernel formula of Property 3, computed on the main thread from Snapshot data. The fraction is `f = |F| / cap`, in [0, 1]. Anchor and target are projected with the drawn view's transform (`lastView().xf`, at the anchor's depth), so the Tether draws in the `ortho` and `persp` views alike (Req 24.7).
- **Style** (pure `tetherStyle(f, toolId)` in its own module, Property 14). The colour depends on the Tool only: Optical_Tweezer Tailwind `cyan-400` (`#22d3ee`) and AFM_Tip Tailwind `amber-500` (`#f59e0b`). Width is `1.5 + 4.5·f` px and glow (`shadowBlur`) is `12·f` px, both non-decreasing in f and at their maximum at the Force_Cap (Req 24.4). A dashed line marks a Trap whose anchor atom is missing from the Snapshot, which happens for one frame after a clear.
- **Readout** (Req 24.5, 24.6). Beside the target, a small label in the theme's mono font: the force as `|F| × 1660.54 pN` shown in pN below 1000 pN and in nN with two significant figures at or above 1 nN (1 kJ/mol/pm ≈ 1.66 nN), and the work added as `ΔW = W_now − workAtGrab` in kJ/mol with one decimal. `ΔW` counts every Trap and Impulse active during the grab because External_Work is one total. A pure `formatTrapReadout(F, ΔW)` sits in the same module as `tetherStyle`.
- **Placement.** A new `src/sim/rendererTrap.js` pass, called from `renderer.js` after the atoms and before the aim arrow, so the Tether sits on top of atoms and under the aim overlay.

### 14. Fullscreen_Toggle (Phase 1 follow-up, task 19.5; Req 25)

- A pure `fullscreenApi(doc)` returns `{ supported, isActive(), request(el), exit(), changeEvents }`. It uses the standard API (`requestFullscreen`, `exitFullscreen`, `fullscreenElement`, `fullscreenchange`) when `doc.fullscreenEnabled` is true, and otherwise the WebKit-prefixed API (`webkitRequestFullscreen`, `webkitExitFullscreen`, `webkitFullscreenElement`, `webkitfullscreenchange`) that iPadOS Safari exposes. With neither, `supported` is false.
- A Toolbar `toggle` item `fullscreen` with icon keys `fullscreen-enter → maximize` and `fullscreen-exit → minimize` (new `UI_ICONS` and `ICON_MAP` entries) and accessible names "Enter fullscreen" and "Exit fullscreen" (Req 25.5, 25.6). The Toolbar does not render the item when `supported` is false (Req 25.2). As a Toolbar button it gets the 44 px target, roving focus, and Enter/Space activation of Requirement 17 (Req 25.7).
- The request targets `document.documentElement`, so the Toolbar, panels, and drawer stay visible in fullscreen. A rejected request promise (or a prefixed call that throws) leaves the toggle in its not-fullscreen face and warns (Req 25.9).
- On every change event the page mirrors `isActive()` into the toolbar and calls the existing `resizeCanvases()` within one animation frame (Req 25.8, 1.6). The Escape key and browser controls fire the same events.

### 15. Paused display freeze (Phase 1 follow-up, task 19.7; Req 26)

- **Worker.** While paused, the worker loop runs no `wasm_step` and publishes no new frame; `step` advances exactly one frame and publishes it (Req 26.1, 26.3). The task first measures whether the published frame changes while paused. If the frame advances, the bug is in the worker loop or the pause command path (`simCore.js`, `simWorkerLoop.js`, `simCoreControlCmds.js`).
- **Readouts.** If the frame is constant, the fluctuation comes from the main thread. Candidates are the `_tempEma`/`_posEma` smoothing in `rendererLabels.js` stepping once per render frame, `moleculeDetector` cluster keys changing between frames, interpolation in `rendererTransition.js`, or any `Math.random` or time-based jitter in a readout. The rule after the fix is that every per-atom and per-molecule readout is a function of the newest Snapshot's frame and contents only. Smoothing state advances once per new Snapshot frame, so repeated render frames of one Snapshot draw identical text (Property 15). Camera moves change label positions on screen only (Req 26.4).
- **Test.** A browser or node test pauses, records the frame number and every readout (canvas label text through the label model, Inspector text, Energy_Readout), draws N ≥ 30 render frames, and asserts that all are unchanged. A step then changes the frame by exactly 1.

### 16. Selection highlight and Inspector restore (Phase 1 follow-up, task 19.6; Req 5.4, 5.7–5.9)

- **Diagnosis**, each hypothesis checked with a failing test: (1) the 9.5 change made `updateInspectorUI` read only state that the pointer path no longer sets, or the Inspector Floating_Panel's body is not re-rendered while in `bar`; (2) the highlight (`drawMoleculeSelection`, `refreshMoleculeSelection`) reads fields the Selection no longer writes, for example a former `selectedMolecule` object instead of `selectedMoleculeIds`/`selectedAtomId`; (3) the 11.1 transform change left the highlight drawing in the old projection or with the world atoms instead of the view atoms that `renderSimulation` swaps in.
- **Diagnosis result (task 19.11).** Hypotheses (1)–(3) are ruled out, and so is a Tool swallowing the tap. Driven headlessly by mouse at 1024×768 and by touch at 768×1024 under the Slingshot, Force_Hand, Optical_Tweezer, and AFM_Tip, a tap stays a press until release (a long-press timer runs but never fires on a quick release), reaches `nextSelection`, and `selection.set` re-renders the Inspector in the same task as the `pointerup`. The hull was drawn at the view atoms' screen points. Three causes were found. (a) The single-atom ring was drawn inside `drawAtom` with a radius built from `atom.electrons`. Sim_Worker snapshot atoms carry no `electrons` (`wasmBridgeEntities.js`, on purpose), so the radius was NaN and `arc` drew nothing; only atoms spawned on the page showed it (Req 5.8). (b) Nothing marked the marked atom of a molecule Selection, since the ring skipped atoms inside `selectedMoleculeIds` (Req 5.7). (c) `wasmLoadScene` preselected the first non-Ar atom, so each scene opened with a single-atom Selection the user never made, invisible because of (a). A tap on that atom left the Selection unchanged (narrowing a single atom is a no-op, Property 8), so it showed no hull, no ring, and the same Inspector text.
- **Restore.** A molecule Selection draws the hull outline around the molecule plus a ring on the marked atom. A single-atom Selection draws a ring on that atom. Both draw in the view's transform, so they follow Camera zoom and pan. The Inspector updates on the same Selection change, within one frame (Req 5.9, 18.5). Implemented in task 19.11 as a selection pass, `src/sim/rendererSelection.js`, drawn after the atom pass so no later atom's glow covers it. It draws the hull (`drawMoleculeSelection`, which now returns its circles), a solid `#22d3ee` ring 4 px inside the marked atom's hull circle, or a dashed ring at the hull radius (`hullRadius`) around a single atom. Each ring is centred on the drawn view atom (`_sx`, `_sy`, computed through `view.xf`) plus `drawAtom`'s `parallax(z)`. `lastDrawnSelection()` records what the frame drew (kind, ids, hull circles, rings) for tests. The ring is removed from `drawAtom`. A scene load empties the Selection, so the Inspector opens on its "Tap an atom to inspect it" hint.
- **Browser test.** Boot the sandbox, tap an atom (pointer events at its drawn centre), and assert: `SimState` holds the molecule Selection with the atom marked; the highlight pass ran for those ids (a spy on the overlay, or a pixel probe at the atom ring); and the Inspector shows the molecule formula and the marked atom's element. A second tap narrows to the atom and checks the single-atom highlight and Inspector. Task 19.11 adds `selection-tap.test.js` (`src/components/molecules/floating-panel/`). It loads mol_h2o in the real kernel, draws with `renderSimulation`, and taps the O with Playwright mouse presses under the Slingshot and the Force_Hand. It reads the highlight from `lastDrawnSelection()` and the Inspector text from the shipped markup before any frame is drawn. A tap on empty space then clears both. `rendererSelection.test.js` checks the ring geometry against `worldToScreen(view.xf, …)` in 2D and 3D with zoom and pan.

### 17. File decomposition (Phase 1 follow-up, task 19.8; Req 19.1, 19.5, 19.6)

- **Scope.** Every JS and CSS file this feature added or changed, including the files tasks 19.1–19.7 add or change, that `node scripts/spec.js code lines` reports over 150 lines, and every test file over 300 lines that `node scripts/spec.js tests` reports. At checkpoint 13 that is `sandbox-view.js`, `sandboxFieldAimEnergy.js`, `trapTool.js`, `scripts/parity/caseLegs.js`, and `scripts/perf/perfBudgets.js`. The task re-runs the scopes after 19.1–19.7 and adds whatever else they report among this feature's files.
- **Method.** Split by responsibility into sibling modules under the same directory (for example `trapTool.js` → the Tool registry, the held-trap map, and `heldTraps()`; `perfBudgets.js` → the budget table and the pass rules; `caseLegs.js` → one module per leg). The original module re-exports its public names, so imports and behaviour are unchanged. Worker-scope files keep relative imports.
- **Checks.** Only `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports`, which do not write files. `node scripts/spec.js all` is never run from a task, because it runs the formatter and lint fixes across the repository. The 12 files under `scripts/` that were already over the limit and are untouched by this feature are listed in the task report, not split.

### 18. Force_Hand and the damped Trap channel (Phase 1 follow-up, task 19.17; Req 12.7, 27)

- **Kernel (`wasm-kernel/src/physics/traps.rs`, `commands.rs`, `lib.rs`).** The Trap row gains a damping coefficient `c` and a target velocity `(vtx, vty)`, and `capped_spring` becomes a capped `−k·d − c·(v − v_target)` evaluated against the same `cap`. A single trap reads the atom velocity; a group trap reads the centre-of-mass velocity `v_com = Σ m_i v_i / M`. The row stays additive: a trap written with `c = 0` and no target velocity evaluates to the existing undamped capped spring bit-for-bit, so every no-damping trajectory, the Golden_Test, and the start-of-feature hashes are unchanged (Req 12.7). External_Work keeps its trapezoid `½(F_prev + F)·Δx` form, with `F` now the full damped capped force, so it counts the damping work (Req 27.8). The Wasm exports (`wasm_set_trap`, `wasm_set_group_trap`) and the CLI `commands.rs` `Trap` variant gain optional `c`, `vtx`, `vty` fields defaulting to zero, so an old Commands_File still parses and replays identically.
- **Stability.** The Force_Hand picks `k` from `ω = √(k/m)` with `ω·DT` well below the BAOAB stability limit for a 1 u atom; `k = 1 kJ/mol/(u·pm²)` gives `ω = 1 fs⁻¹` (`ω·DT = 0.25` at `DT = 0.25 fs`), and the Force_Hand stays at `ω·DT ≲ 0.1` for H (Req 27.6). `c ≈ 2·√(k·m)` is near critical (Req 27.7). The `cap` is tens of nN or more (Req 27.5).
- **Values (task 19.17).** `k = 0.16` kJ/mol/pm²: `ω = √(0.16/1.008) = 0.398 fs⁻¹` for ¹H at the integrator mass 1.008 u, `ω·DT = 0.0996` at the kernel's substep `DT = 0.25 fs` (frame 6 × 0.25 = 1.5 fs). `c = 2ζ·√(k·M)` with `ζ = 1`, computed by the UI at each grab from the trapped mass M (the atom, or the molecule's total for a group trap; each atom counted as `max(m, 1)` u, the integrator's mass): 0.80 u/fs for ¹H, 3.2 for O, 3.4 for water. `cap = 30` kJ/mol/pm ≈ 50 nN, so the force reaches the cap 190 pm from the target. The undamped explicit-velocity term is stable at `c·DT/m = 2ω·DT = 0.2`.
- **Pointer velocity (`src/sim/trapToolHand.js`).** The target velocity is the displacement of the last 50 ms of pointer samples (world pm, through the drawn view's transform) over their duration (at least 16 ms, so coalesced events do not spike), mapped wall → simulated time by `fingerSpeedToPmFs` at `SimState.timeScale` and clamped to the Speed_Cap (Property 7). The target itself does not move between Commands. A pointer that stops sends no more moves, so 40 ms after its last move the Trap is re-sent with zero target velocity; a stale `v_target` would hold the atom `c·v/k = 2v/ω` past a still pointer.
- **Measured (`wasm-kernel/tests/trap_damped.rs`).** Targets sent once per frame along a zigzag. With γ = 0, ¹H stays within 0.3 pm of the pointer path half a frame back (the per-frame sample-and-hold) at the Speed_Cap. At 298 K and γ = 0.05 fs⁻¹ the spring also carries the Langevin drag `m·γ·v`, a steady lag `m·γ·v/k`: ¹H is within 5 pm at 10 pm/fs and 19 pm at 62 pm/fs, O within 53 pm at 10 pm/fs. A body whose drag `m·γ·v` exceeds the cap (O at the Speed_Cap, Xe at 10 pm/fs) falls behind and moves at most at `v_target + cap/c`; the state stays finite and bounded. Dragging one H of `mol_h2o` at the Speed_Cap breaks the O–H bond (1495 pm apart after 120 frames, 2 → 1 bonds). External_Work matches the trapezoid of the full damped force exactly and the kinetic-energy change within 2 % of the gross work (the trapezoid of a velocity-dependent force is O(DT²)).
- **Speed_Cap.** The target velocity is clamped; the target position follows the pointer. A pointer faster than the Speed_Cap still moves the target with it, so a flick can drive an atom past the Speed_Cap, up to about `v_target + cap/c` (124 pm/fs for ¹H).
- **Worker handler (`src/sim/simCoreControlCmds.js`).** The `trap` handler forwards the optional `c`, `vx`, `vy` fields to `wasm_set_trap` / `wasm_set_group_trap`; absent fields pass as zero, so existing callers are unchanged.
- **Bridge (`src/sim/wasmBridgeTrap.js`).** `wasmSetTrap` gains optional `c`, `vtxPm`, `vtyPm` arguments (validated finite, `c ≥ 0`) carried on the `trap` message. Omitting them sends the undamped trap as today.
- **UI tool (`src/sim/trapTool.js`, `src/utils/toolbarItems.js`, `src/utils/uiIcons.js`).** `TOOLS` gains `hand` (name `Force_Hand`, stiff `k`, near-critical `c`, large `cap`). `grab`/`moveTrap` pass `c` and a pointer-velocity target so the kernel damps toward the pointer. The Toolbar adds a `hand` `tool` item. The Force_Hand uses the group trap for a molecule Selection, exactly like the other grab Tools.

### 19. Device-default Tool selection (Phase 1 follow-up, task 19.5 revision; Req 4.4, 28)

- A pure `deviceDefaultTool(matchMediaFn)` (`src/pages/sandbox/sandboxFieldTool.js`) returns `'slingshot'` when `matchMedia('(pointer: fine)')` matches and `'hand'` otherwise. `pointerProfile(matchMediaFn)` gives `{ fine, tool, longPressAim: !fine }` from the same single reading; `sandboxFieldPointer.js` reads it once at boot (`devicePointer()`) and uses it for both the Trap tool's fallback and the router's long-press rule. The device Tool is used only when `ui.tool` is absent; a persisted `ui.tool` that is a Tool id always wins (`restoreToolId`, `trapToolRegistry.js`; Req 28.6), and an unknown stored value warns and falls back to the device Tool. The device Tool is not written to storage. It is not consulted again per event.
- **Slingshot as a Tool.** The Slingshot is a selectable Tool (`ui.tool = 'slingshot'`, Toolbar `kind: 'tool'`), so while it is active a drag on an atom aims at once (Req 28.3, 8.7). It holds no Trap: `toolOf('slingshot')` is null, `toolDef('slingshot')` is its registry entry, and a grab under it is refused with a warning. A secondary-button drag aims under any Tool (Req 8.8). A long press aims under the Slingshot on every device, and under the grab Tools, the coarse-pointer default Force_Hand included, only where the Primary_Pointer is coarse (Req 28.5).
- **Force_Hand.** `hand` is a known Tool id (`TOOLS.hand`, name `Force_Hand`). Task 19.5 had it borrow the AFM_Tip's `k = 0.05` and `cap = 1.5` with no Toolbar button; task 19.17 gives it its own stiff damped Trap (§18) and a Toolbar `tool` button (Lucide `hand` glyph until the composite icons, task 19.18) whose accessible name and tooltip read "Force hand: a sandbox force, not a real instrument; drags atoms 1:1 and tears bonds" (Req 27.1). The status label reads "Force hand"; a longer label wrapped the full 1024 px bar to a second row.
- **Long-press accident fix (maintainer decision, task 19.5).** Task 19.3 saw a press that crosses the 8 px threshold after the 500 ms long-press time (a still mouse, or a main-thread stall) turn into a Slingshot aim by mistake, launching the atom backward. Requirements 8.1 and 8.9 as first written (a long press aims under every Tool on every device) and the task text (a still press held past 500 ms and then dragged is a Trap) cannot both hold, so the maintainer chose to gate the long press by device: under the grab Tools a long press aims only where the Primary_Pointer is coarse. On a fine pointer a `grab` press has no long-press timer at all, so a press held still for any time and then dragged past 8 px is a Trap, and a slow click is still a tap; the fine-pointer ways to aim are the Slingshot Tool and the secondary-button drag. On a coarse pointer the Long_Press_Slop (12 px) keeps a fingertip's jitter from cancelling the hold, a press past it before 500 ms resolves to a Trap, and a press that has resolved to a Trap is never promoted to an aim. A main-thread stall on a coarse pointer can still let the timer fire before a slow drag's moves arrive; correcting that from event timestamps is left out (not needed for the fine-pointer case).
- This is a device-level rule, not a `pointerType` branch; the router stays uniform (Req 28.7), so Property 13 (pointer-type invariance) still holds for a fixed active Tool and device.

### 20. Extended grab and aim visualization (Phase 1 follow-up, task 19.7 extension; Req 24.9–24.12)

- The Tether pass (§13) covers every grab Tool and the Slingshot aim. `heldTraps()` already returns `{ trapId, toolId, ids, k, cap, target, workAtGrab }`; it carries `c` and the target velocity for the Force_Hand so the drawn force matches the kernel's damped formula.
- **Force-field hint.** Around each grab anchor the pass draws a force-field hint — a ring or short field lines whose radius/length and opacity scale with `|F| / cap` — so the pull is visible even when the atom barely moves (the Optical_Tweezer case). A pure `fieldHintStyle(f, toolId)` sits beside `tetherStyle`.
- **Force_Hand style.** The Force_Hand Tether and field hint use a distinct "impossible force" style (a bolder, differently coloured, dashed or glowing treatment) so it reads as unphysical, unlike the tweezer and AFM styles (Req 24.11).
- **Readouts and viewports.** The force (pN below 1 nN, nN above) and the work added (ΔW in kJ/mol) are drawn by the existing `formatTrapReadout`; the Slingshot aim shows its live Kick_Energy through the Energy_Readout. Styles use CSS-px line widths and a minimum label size so the Tether, hint, and readouts stay legible at the 768 px tablet and 1024 px desktop reference sizes (Req 24.12). All of it is view-only and sends no Command (Req 24.8).

### 21. Composite tool icons (Phase 1 follow-up, task 19.18; Req 16.4–16.6)

- `scripts/build-icons.js` gains a `COMPOSITE_ICONS` map: each entry names two or more Lucide glyphs and the transform (translate/scale) that places them in one 24×24 viewBox. For glyphs Lucide does not ship whole (a slingshot, a spring, field lines, a cantilever), the build composes them: for example a hand plus a spring/field-lines for the Force_Hand, a beam/laser for the Optical_Tweezer, a cantilever tip (a line plus a triangle) for the AFM_Tip, and a target-with-arrow for the Slingshot. The composed inner SVG is written into `src/icons.json` alongside the single-glyph entries, so `app-icon` renders it unchanged.
- The composites keep Lucide's stroke style (24×24 viewBox, `stroke-width: 2`, round caps and joins, no fill), which `app-icon` already applies on the wrapping `<svg>`.
- **Licence.** The composites are derivative of Lucide (ISC). `THIRD_PARTY_NOTICES.md` gains a note listing the composite names and the Lucide glyphs each is built from, under the existing Lucide ISC attribution.
- **Test.** A node test (`scripts/build-icons.test.js` or `src/utils/uiIcons.test.js`) asserts every `COMPOSITE_ICONS` name is generated into `src/icons.json` and resolves to non-empty SVG, and that every `UI_ICONS` name still resolves (Req 16.6).

### 22. Toolbar overflow (Phase 1 follow-up, task 19.19; Req 29)

- Stopgap until this task (task 19.17, removed by task 19.19): the Force_Hand button makes the narrow bar 794 px (the handle and 17 buttons of 44 px, plus the border), past the 760 px it may take at 768 px, so below 60rem the button row scrolls sideways (`overflow-x: auto`, no scrollbar; a swipe on the bar) instead of wrapping, and the toolbar's `focusin` handler scrolls a focused button into view (`scrollIntoView` nearest; Chromium's `focus()` alone does not scroll a partly visible button). The overflow replaces both.
- The `app-toolbar` component measures its row against the mount width and moves the controls that do not fit into a Toolbar_Overflow — a trailing "more" button (`ellipsis`) that opens a popover listing the overflowed controls, or a collapsible secondary group. Task 19.1 measured 742 px at 768 px; the Slingshot Tool and the Fullscreen_Toggle push past the row, so the overflow keeps the bar within the canvas width and off the Floating_Panels at 768 px (Req 29.3) and keeps every control reachable on a phone (Req 29.4).
- The priority order keeps the grab Tools and pause/step on the row and overflows the least-used controls first. The overflow button and its items keep the 44 px targets, roving focus, and accessible names of Requirement 17 (Req 29.5).
- The overflow lives in the layout modules (`appToolbarSlot.js`, `app-toolbar.js`, a new `appToolbarOverflow.js`, `app-toolbar.css`), not in `toolbarItems.js` or `uiIcons.js`, so task 19.19 stays file-disjoint from the Slingshot (19.5), Force_Hand (19.17), and Fullscreen (19.9) item edits.
- **Built (task 19.19).** `fitOverflow` measures the bar without its buttons (border, padding, handle, status) and the button, gap, and group-margin sizes, and `overflowKeys` (pure) moves the fewest controls so the rest plus the more button fit the mount width less 4 px a side. Overflow order, first out first: autohide, developer, panels, fullscreen, audio, clear, reset, spark, cold, hot, spawn, lab, step; the Tools and pause never move, and an unranked new control moves first. It refits on every render (a Tool's status label changes the wide bar) and on mount resizes (ResizeObserver). The button element itself moves between its row slot and the popover (`moveBefore` where available), so the Lab_Gallery binding and focus survive. The popover is absolutely positioned under the bar's right end, so the bar keeps its one-row height; it lists each control with its label, is one more roving stop (arrow keys, Home, End), opens from the keyboard onto its stop, closes on the more button, Escape (focus back on the more button), or an outside press, and holds autohide like the spawn popover. Measured live: 1024 px, no overflow (927–969 px bar); 768 px, a 752 px bar with developer and autohide in the overflow; 390 px, a 356 px bar (the Tools, pause, step, more) with the other 11 in the overflow. The more glyph is Lucide `ellipsis` inline in `appToolbarTemplate.js` until the Icon_Set gains a key for it.

## Data Models

### Kernel buffers (new, preallocated)

| Field | Type | Meaning |
|---|---|---|
| `traps` | `Vec<f64>` length `MAX_TRAPS*TRAP_STRIDE` | rows `[kind, k, cap, tx, ty, active, arg0, arg1, px, py, fx, fy, c, vtx, vty]` |
| `trap_members` | `Vec<u32>` length `MAX_TRAPS*MAX_TRAP_MEMBERS` | group-trap member slots |
| `n_traps` | `usize` | highest active trap id + 1 (for iteration) |
| `ext_work` | `f64` | External_Work in kJ/mol since last load |

`MAX_TRAPS = 16`, `MAX_TRAP_MEMBERS = 64`, `TRAP_STRIDE = 15`. For a single trap `arg0 = slot`; for a group trap `arg0 = member_start`, `arg1 = member_count`. `px, py, fx, fy` are the External_Work bookkeeping (previous application point and force); `c, vtx, vty` the damping (task 19.17, zero for an undamped trap). All zeroed at `State::new`, scene load, and clear.

### Force_Cap values

| Tool | Force range | Kernel cap (kJ/mol/pm) | Source |
|---|---|---|---|
| Optical_Tweezer | ~1–60 pN | ≈ 0.01–0.04 | optical-tweezer regime; cannot break covalent bonds or drag against thermal motion |
| AFM_Tip | ~1–4 nN | ≈ 0.6–2.4 | Grandbois et al., Science 283, 1727 (1999) |
| Force_Hand (task 19.17) | ≈ 50 nN | 30 | unphysical sandbox mover (Req 27): `k = 0.16` kJ/mol/pm², `c = 2·√(k·M)` per grab for the trapped mass M, cap 30 to rip bonds and move 1:1 |

The Force_Hand is a sandbox tool, not an instrument, so its cap has no physical source; it is set large enough to rupture bonds and drag molecules. Its spring `k` is bounded by stability (`ω·DT ≲ 0.1` for H, §18), not by a force range, and its damping `c = 2·√(k·M)` is critical for the trapped mass.

Conversion: 1 kJ/mol/pm ≈ 1.66 nN. The design uses a single representative cap per tool (Optical ≈ 0.03, AFM ≈ 1.5 kJ/mol/pm); exact values are set in the Tool registry and may be tuned without changing the interface. If task 19.2 finds the tweezer too weak for mouse drag speed and retunes `k` or `cap`, the new values are recorded in this table. The tweezer cap stays in the piconewton range (Req 7.1).

Task 19.3 changed no value. Measured on one water (`mol_h2o`, γ = 0.05 fs⁻¹, 298 K, 1×, group Trap, target 400 pm away), the pull after 0.4 s / 1 s / 4 s of wall time is:

| Trap | Pull (pm) | RMS distance when held on target (pm) |
|---|---|---|
| no Trap (thermal wander) | — | 65 |
| tweezer, k 0.0004, cap 0.03 (50 pN) | 0.6 / 2.3 / 11 | 63 |
| tweezer, k 0.01, cap 0.03 | 0.6 / 2.3 / 11 | 61 |
| tweezer, cap 0.036 (60 pN, top of the range) | 0.8 / 2.8 / 13 | 61 |
| AFM_Tip, k 0.05, cap 1.5 (2.5 nN) | 32 / 117 / 345 | 10 |
| AFM_Tip, cap 2.4 (4 nN, top of the range) | 51 / 187 / 344 | 8 |

A stiffer tweezer `k` changes neither the pull nor the hold, because the pull is capped and `cap / k` is already below the thermal wander. No tweezer value inside the piconewton range moves a molecule visibly at 1×. A visible tweezer would need a cap of hundreds of pN (0.3 kJ/mol/pm ≈ 500 pN pulls 23 pm in 1 s), which is a change to Requirement 7.1 for the maintainer to decide.

### Observables extension

`OBS_EXT_WORK` is appended to the kernel Observables and read by the browser (`simProtocolLayout.js` `OBS_LEN` grows to include it). It is excluded from the state hash (the hash covers positions, velocities, and element ids only), so it cannot change determinism or parity.

### Trap_Command and Impulse_Command (Command_Channel)

```text
trap (single): { type:'trap', id, trapId, k, cap, x, y, c?, vx?, vy?, atFrame? }        // id<0 clears trapId
trap (group):  { type:'trap', ids:[...], trapId, k, cap, x, y, c?, vx?, vy?, atFrame? }  // whole molecule
impulse:       { type:'impulse', id, dvx, dvy, atFrame? }                                // existing shape
```

The damping `c` and target velocity `vx`, `vy` (task 19.17) are optional and default to zero; omitting them is the undamped capped spring, byte-identical to the pre-19.17 trap (Req 12.7). The Force_Hand sets all three. Commands_File (CLI) entries mirror these by slot (`slot` for a single trap, `slots` for a group), with the same optional `c`, `vtx`, `vty`:

```json
[{"atFrame": 12, "type": "trap", "trapId": 0, "slot": 3, "k": 0.5, "cap": 1.5, "tx": 1200, "ty": 800},
 {"atFrame": 20, "type": "trap", "trapId": 1, "slot": 5, "k": 50, "cap": 20, "tx": 900, "ty": 600, "c": 2.0, "vtx": 0, "vty": 0},
 {"atFrame": 40, "type": "trap", "trapId": 0, "slot": -1, "k": 0, "cap": 0, "tx": 0, "ty": 0},
 {"atFrame": 50, "type": "impulse", "slot": 3, "dvx": 10, "dvy": 0}]
```

### Finger_Speed_Map and Speed_Cap

- Time_Scale: one frame = `N_SUB * DT` = 1.5 fs; at 60 steps/s, 1 wall-second = 90 fs simulated (≈ 1.1 × 10¹³× slower).
- Pointer speed `v_screen` (px/s) → simulation velocity `v_sim` (pm/fs): `v_sim = v_screen / pxPerPm * (framePerWallSecond frames) ... ` is **not** applied directly to atoms. Instead:
  - **Grab** sets a Trap target at the pointer position; the atom's resulting speed is bounded by the Optical_Tweezer Force_Cap, so a fast swipe cannot inject plasma-level energy (the piconewton cap limits acceleration).
  - **Slingshot** maps the pull-back fraction to a launch speed on the existing log scale (`sandboxFieldAim.js`), capped at the Speed_Cap.
- Speed_Cap: `SimState.launchMaxSpeedPmFs` (default 62 pm/fs; ≈ 20 eV for ¹H, higher for heavier atoms). The design documents that casual grabs are bounded by the force cap and only the deliberate full-draw Slingshot reaches the Speed_Cap.

### UI state (persisted in local storage via `uiPersist.js`)

| Key | Shape | Meaning |
|---|---|---|
| `ui.toolbar` | `{ x, y, autohide }` | Toolbar position and autohide flag |
| `ui.panel.<id>` | `{ x, y, state, dock?, h? }` | each Floating_Panel's position, Panel_State (`bar`, `window`, or `docked`), dock side (`left` or `right`, set while `docked`), and window height in CSS px (only with the optional resize grip) |
| `ui.tool` | `string` | last active Tool: `tweezer`, `afm`, `hand` (task 19.17), or `slingshot` (task 19.3). Absent on first load, when the active Tool is the Device_Default_Tool (§19): `slingshot` for a fine Primary_Pointer, `hand` for a coarse one. A set value overrides the device default (Req 28.6). |
| `ui.view` | `{ mode, locality, zoom, panX, panY, slabDepth, slabThickness }` | Camera/view, written on the slow tick when changed (so the camera gestures, the wheel, the focal-depth gauge, and the drawer's view controls are all saved); the slab is clamped to each scene's box when drawn |

The Hide_All_Toggle state is kept in memory for the session and is not persisted, so a reload always shows the panels.

**`ui.panel.<id>` migration (task 19.1, Req 3.13).** Records written before task 19.1 hold `state: 'collapsed' | 'bar' | 'tall'`.

| Stored `state` | Restored as | Position | Notes |
|---|---|---|---|
| `collapsed` | `bar` | kept | `bar` is the new minimum |
| `bar` | `bar` | kept | the old summary row now shows inside the Panel_Header |
| `tall` | `window` | kept | content-fit, at most 40 % of the layer height |
| `window`, `docked` | unchanged | kept | `dock` kept; a missing `dock` is derived from the position |
| anything else | the panel's default | kept if finite, else default | as today's corrupt-record fallback |

Migration happens on read (`loadPanel`), and the next save writes the migrated record. Applying the migration to an already migrated record changes nothing (Property 11).

### Tether model (task 19.4)

| Field | Source | Meaning |
|---|---|---|
| `anchor` | Snapshot atom position (single) or mass-weighted CoM of the member ids (group) | where the Tether starts, pm |
| `target` | held Trap | where the Tether ends, pm |
| `F` | `clamp(−k·(anchor − target) − c·(v − v_target), cap)` | Trap force, kJ/mol/pm (× 1660.54 for pN); `c`/`v_target` are 0 for the tweezer and AFM, non-zero for the Force_Hand |
| `f` | `|F| / cap`, in [0, 1] | drives width `1.5 + 4.5·f` px, glow `12·f` px, and the force-field hint radius/opacity (task 19.7) |
| `colour` | Tool | tweezer `#22d3ee`, AFM `#f59e0b`, Force_Hand a distinct "impossible force" style (task 19.7, Req 24.11) |
| `ΔW` | `W_ext(now) − W_ext(at grab)` | work added since the grab, kJ/mol (counts the damping work for the Force_Hand) |

The force-field hint uses a pure `fieldHintStyle(f, toolId)` beside `tetherStyle`; the Slingshot aim reuses the Energy_Readout for its live Kick_Energy rather than a Tether.

### Aim pause state (task 19.3)

`sandboxFieldAimTime.js` keeps `saved: { paused: boolean, speed: number, timeScale: number } | null`. The state is set once at aim start and cleared by the restore. While `saved` is set, the worker is paused. Release or cancel sends the saved speed and the saved paused flag, in that order, after any `impulse` Commands.

### Experiment_Catalog additions (display only)

Each entry in `src/data/experimentCatalog*.js` gains:

| Field | Type | Meaning |
|---|---|---|
| `layman` | `string?` | Layman_Title; falls back to `name` when absent |
| `category` | `string` | Lab_Gallery group (for example `Combustion`, `Acids & bases`, `Dissolving`, `Gases`, `Reference`) |

These are presentation fields only and do not reach the Scene_Catalog or the Physics_Kernel.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Most of this feature is UI structure, rendering, and audio, which are validated by example and integration tests (see Testing Strategy). The properties below cover the parts with input-varying logic: the kernel input channels, the determinism and parity guarantees, and the pure state machines in the interaction layer.

### Property 1: No-input determinism matches the start of this feature

*For all* Scene_Catalog scenes, presets, seeds, and frame counts, running the Physics_Kernel with no Trap, Impulse, or Slingshot input produces the same final state hash and standard output as the Physics_Kernel at the start of this feature.

**Validates: Requirements 13.1, 13.2, 13.3**

### Property 2: CLI, Wasm, and Worker agree under trap and impulse commands

*For all* scenes, seeds, presets, frame counts, and Commands_Files of Trap and Impulse Commands, the final state hash from the Wasm_Build and from the Sim_Worker is bitwise equal to the final state hash from the CLI_Harness for the same inputs, and a Command stamped at frame f is applied at frame f on every path.

**Validates: Requirements 12.5, 13.4, 13.5, 13.6**

### Property 3: Trap force is the capped spring force

*For any* atom position, target position, spring constant k ≥ 0, and Force_Cap c ≥ 0, the Trap force applied by the Physics_Kernel has magnitude at most c, points along −(x_atom − x_target), and equals −k·(x_atom − x_target) whenever that magnitude is at most c.

**Validates: Requirements 6.2, 7.1, 7.2**

### Property 4: Releasing a Trap preserves the atom's state

*For any* trapped atom, clearing the Trap leaves that atom's position and velocity unchanged at the instant of release (no teleport and no velocity reset).

**Validates: Requirements 6.4**

### Property 5: The molecule Trap distributes force without internal stress

*For any* molecule mass distribution and target, the per-atom forces of a mass-weighted molecule Trap sum to the intended centre-of-mass force and give every atom the same acceleration, so the net internal force on the molecule is zero.

**Validates: Requirements 6.7**

### Property 6: External_Work is zero without input, resets on load, and is hash-neutral

*For any* scene, seed, and frame count, a run with no Trap or Impulse input keeps External_Work at zero, a scene load or clear resets External_Work to zero, and the presence of External_Work in the Observables does not change the state hash.

**Validates: Requirements 10.1, 10.3**

### Property 7: Gesture-injected velocity stays within the Speed_Cap

*For any* pointer speed, the atom velocity injected by a gesture is at most the Speed_Cap, and the Finger_Speed_Map is non-decreasing in pointer speed up to the Speed_Cap.

**Validates: Requirements 11.2, 11.3**

### Property 8: The Selection transition follows the model

*For any* current Selection and tap target, the next Selection follows the rules: a tap on an atom not in the current Selection selects that atom's molecule with the atom marked; a tap on an atom already in the selected molecule narrows the Selection to that atom; a tap on empty space yields the empty Selection, and repeating an empty tap leaves the Selection empty.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 9: Panel_State cycles through its three states

*For any* starting Panel_State, advancing the state follows the order bar → window → docked → bar, so three advances return to the starting state and every advance yields a valid Panel_State.

**Validates: Requirements 3.1, 3.2**

### Property 10: Zoom and locality are view-only

*For any* zoom or locality change, the simulation state (atoms and bonds) and the stream of Commands sent to the Sim_Worker are unchanged; only the Camera and view settings change.

**Validates: Requirements 22.3**

### Property 11: Panel record round trip and migration idempotence

*For any* persisted panel record, saving then loading returns the same state, position, dock side, and window height; a retired `collapsed` record loads as `bar` and a retired `tall` record loads as `window` with the stored position kept; and migrating an already-migrated record changes nothing.

**Validates: Requirements 3.6, 3.13**

### Property 12: Hide-all then show-all restores every panel

*For any* set of Floating_Panel records and any Developer_Drawer open state, hiding all panels and then showing them restores every panel's Panel_State and position and the drawer's open state unchanged.

**Validates: Requirements 3.14, 3.15**

### Property 13: Pointer input type does not change the Commands

*For any* sequence of pointer positions forming a press, drag, long press, or tap, replaying the sequence as mouse, pen, or touch through the canvas binding produces the same sequence of Trap and Impulse Commands.

**Validates: Requirements 6.9, 6.10, 8.9**

### Property 14: Tether geometry, colour, and force scaling

*For any* trapped atom or molecule and Trap target, the Tether anchor is the trapped atom's position or the molecule's mass-weighted centre of mass, the drawn force fraction `|F| / cap` lies in [0, 1], the Tether width and glow are non-decreasing in that fraction and reach their maximum at the Force_Cap, and the Tether colour depends only on the Tool.

**Validates: Requirements 24.1, 24.2, 24.3, 24.4**

### Property 15: Paused readouts are constant across render frames

*For any* paused Snapshot, rendering it any number of times yields the same frame number and the same per-atom and per-molecule readouts, including the temperature labels.

**Validates: Requirements 26.1, 26.2**

### Property 16: The aim pause restores the prior run state

*For any* run state and simulation speed before an aim, including the paused state and the max speed, entering aim mode pauses the simulation, and releasing or cancelling restores that run state and speed exactly; on release the Impulse Commands are sent before the run state is restored.

**Validates: Requirements 8.2, 8.6, 8.10**

### Property 17: The damped Trap is additive and accounts its work

*For any* atom (or molecule) state, spring constant k ≥ 0, damping c ≥ 0, target, and target velocity, the Trap force has magnitude at most the Force_Cap and equals `−k·(x − target) − c·(v − v_target)` below the cap; a Trap with c = 0 and no target velocity produces the same force, trajectory, and state hash as the undamped Trap; and the External_Work increment over a step equals the trapezoid estimate of ∫F·dx with the full damped force F.

**Validates: Requirements 12.7, 27.4, 27.8**

### Property 18: The device default follows the primary pointer

*For any* `matchMedia` result, `deviceDefaultTool` returns `slingshot` when the primary pointer is fine and `hand` when it is coarse; and for any persisted `ui.tool` value the resolved active Tool is the persisted value, so the device default is used only when no Tool is persisted.

**Validates: Requirements 28.1, 28.2, 28.6**

## Error Handling

- **Unknown or out-of-range trap id.** `set_trap`/`clear_trap` with a trap id at or above `MAX_TRAPS`, or a slot that is inactive, is a no-op in the kernel; the force accumulation is unchanged and no allocation occurs. The UI never issues more trap ids than `MAX_TRAPS` because it maps at most one trap per active pointer.
- **Trap on a removed atom.** If a trapped atom is removed (clear or scene reload) while a pointer is down, the worker's `slotOf` returns undefined and the `trap` handler clears the row; the UI drops the pointer→trap mapping on `pointercancel`.
- **Malformed Commands_File entry.** `commands.rs` rejects a `trap` or `impulse` entry with a missing or non-finite field, naming the entry index, exactly as it does for existing commands; the run exits non-zero before stepping.
- **WebGPU unavailable or lost.** The Splat_Renderer feature-detects `navigator.gpu` and falls back to the Canvas_Renderer; a lost GPU context falls back at runtime without stopping the simulation.
- **Local-storage unavailable or corrupt.** `uiPersist.js` wraps reads and writes; a parse failure or a disabled storage falls back to defaults (top-docked toolbar, panels in `bar`) and warns, never throwing (no silent empty catch, per the conventions). A retired `collapsed` or `tall` state is migrated, not treated as corrupt (Req 3.13).
- **Audio context blocked.** The Audio_Engine stays off by default and only creates or resumes the audio context on an explicit user enable gesture; a blocked context leaves audio off and warns.
- **Slow render.** A render frame slower than the Snapshot interval drops Snapshots (triple buffer) and never blocks the Sim_Worker; this is a designed path, not an error.
- **Fullscreen request rejected.** A rejected `requestFullscreen` promise, or a prefixed call that throws, leaves the view and the Fullscreen_Toggle unchanged and warns (Req 25.9). A browser with neither the standard nor the WebKit-prefixed API hides the toggle (Req 25.2).
- **Trap anchor missing from a Snapshot.** For the one frame after a clear, or if a trapped atom is removed, the Tether's anchor atom may be absent from the Snapshot. The Tether pass skips a Trap whose anchor is missing, or draws it dashed to its last known anchor, and never throws; the force readout is hidden for that frame.
- **Impulse sent while paused after an aim.** When the user had paused before an aim, the release sends the `impulse` Commands and leaves the sim paused; the kernel applies the Impulse at the next frame the user runs or steps, so no kick is lost and none applies while paused (Req 8.10, 26.1).
- **Force_Hand on the lightest atom.** The Force_Hand spring is bounded by `ω·DT ≲ 0.1` for a 1 u atom (§18), so even grabbing a hydrogen cannot destabilise the integrator; the capped force and the `C_LIGHT` velocity clamp already in the B step bound the resulting speed. A damping `c` or target velocity that arrives non-finite is rejected by the bridge and the kernel exactly as a non-finite `k`/`cap` is, changing nothing.
- **`matchMedia` unavailable.** When `matchMedia` is absent or throws (old or headless environments), `deviceDefaultTool` falls back to the fine-pointer default (Slingshot) and warns; a persisted `ui.tool` still overrides it, so the fallback only affects a first load with no stored Tool.
- **Toolbar overflow when nothing fits.** If the mount is too narrow for even the priority controls, the Toolbar keeps the grab Tools and pause on the row and places the rest in the Toolbar_Overflow; the overflow button itself always fits, so no control becomes unreachable (Req 29.4).

## Testing Strategy

### Libraries and placement

- **Rust** (`wasm-kernel/tests/`): `proptest` for the kernel properties, plain `#[test]` for examples and parser cases, run through `npm run check` (cli, rust-test, golden, start-hash, parity stages).
- **JavaScript logic** (`src/**` and `scripts/**`, `*.test.js`): `node --test` with `fast-check` for the pure-function properties (Selection, Panel_State, Finger_Speed_Map, view-only invariance), run through `node scripts/test.js node`.
- **Components** (`src/components/**/*.test.js`): web-test-runner for the Toolbar, Floating_Panel, Lab_Gallery, Developer_Drawer, Inspector, and accessibility checks, run through `node scripts/test.js browser`.
- **Parity and replay** (`scripts/parity/`): extend the existing case generator with Trap and Impulse Commands; a dedicated replay test compares one recorded session across the CLI_Harness, Wasm_Build, and Sim_Worker.
- **Performance** (`scripts/perf/simFps.js`): extend to report render fps for the ~200 and ~400 atom reference scenes, simulation isolation under a slowed renderer, and interaction latency against the Performance_Budgets.

### Property-based tests (minimum 100 iterations each; tag format `Feature: canvas-first-ui, Property {n}: {text}`)

| Property | Where | Form |
|---|---|---|
| 1 No-input determinism | `wasm-kernel/tests/start_hashes.rs` (reused) | replay every recorded cell; no cell differs |
| 2 CLI/Wasm/Worker parity | `scripts/parity/` + a new parity test | model-based: hashes equal for random trap+impulse command files |
| 3 Trap force cap | `wasm-kernel/tests/traps.rs` | proptest over Δx, k, cap |
| 4 Release preserves state | `wasm-kernel/tests/traps.rs` | proptest: trap, step, clear; (x,v) unchanged by clear |
| 5 Molecule-trap distribution | `wasm-kernel/tests/traps.rs` | proptest over random masses |
| 6 External_Work neutrality | `wasm-kernel/tests/traps.rs` | proptest: ext_work 0 without input, hash unchanged, reset on load |
| 7 Finger_Speed clamp | `src/pages/sandbox/sandboxFieldUnits.test.js` | fast-check over pointer speeds |
| 8 Selection transition | `src/pages/sandbox/sandboxFieldSelect.test.js` | fast-check over molecule graphs and taps |
| 9 Panel_State cycle | `src/utils/panelState.test.js` | fast-check over states (`bar → window → docked → bar`) |
| 10 View-only invariance | `src/sim/renderView.test.js` | fast-check over zoom/locality changes |
| 11 Panel record round trip + migration | `src/utils/panelState.test.js` | fast-check over records incl. retired `collapsed`/`tall`; idempotent migration |
| 12 Hide-all round trip | `src/pages/sandbox/sandboxPanels.test.js` (pure helpers) | fast-check over panel-record sets and drawer flag |
| 13 Pointer-type invariance | `src/pages/sandbox/sandboxFieldRoute.test.js` or a binding test | fast-check over paths × {mouse, pen, touch}; equal Command sequences |
| 14 Tether model | `src/sim/rendererTrap.test.js` (pure `tetherStyle`/anchor) | fast-check over masses, Δx, k, cap, tool |
| 15 Paused readouts constant | `src/sim/rendererLabels.test.js` + a browser freeze test | fast-check / repeat N renders of one Snapshot |
| 16 Aim pause round trip | `src/pages/sandbox/sandboxFieldAimTime.test.js` | fast-check over prior run state and speed with a recorder |
| 17 Damped Trap additive + work | `wasm-kernel/tests/traps.rs` | proptest over Δx, Δv, k, c, cap; c = 0 matches undamped; work = ∫F·dx |
| 18 Device default from pointer | `src/pages/sandbox/sandboxFieldTool.test.js` (pure `deviceDefaultTool`) | fast-check over matchMedia results and persisted `ui.tool` |

Each kernel property test is a single property-based test at ≥ 100 iterations, using the `proptest`/`fast-check` library already in the project; none is implemented by hand.

### Example and unit tests

- Kernel: `set_trap`/`clear_trap` behaviour, the thermostatted-trap relaxation, the two-trap bond stretch, the AFM rupture event, and `commands.rs` parse/reject of `trap` and `impulse`.
- UI logic: pointer routing (atom → trap, empty → camera, long-press → slingshot), slingshot impulse/restore, Energy_Readout from a seeded Snapshot, tool selection.
- Components: canvas-first shell (Antigravity button and badge gone), toolbar move/autohide/persist, panel states/drag/persist, Lab_Gallery grouping/search/select/completeness, Developer_Drawer contents vs default-view keep set, icon resolution from `icons.json`, accessibility (44 px targets, keyboard, reduced motion, accessible names), audio-off default.

### Phase 1 follow-up tests (tasks 19.1–19.22)

- **Panel model (19.1).** `panelState.test.js` for the new cycle (Property 9), the round trip and migration (Property 11), and the clamp. Component tests for the `bar`/`window`/`docked` layout (3.3, 3.4, 3.7, 3.8), docking to the nearer edge (3.9), the drag-out-of-dock (3.10), the whole-header drag with buttons excluded (3.5, 3.11), and the retired-state migration on mount (3.13). `sandboxPanels.test.js` for the Hide_All round trip (Property 12) and the `H`-key binding ignoring text fields (3.16).
- **Pointer uniformity (19.2).** A regression test that replays one recorded drag path as mouse, pen, and touch through the canvas binding and asserts identical Trap Commands (Property 13), plus a listener check that the binding registers only `pointer*`/`wheel`/`contextmenu` (6.9). The diagnosis is recorded in the task notes and the Force_Cap table if a cap changes.
- **Slingshot (19.3).** Router tests for Slingshot-active drag-to-aim (8.7), secondary-button aim (8.8), long press within and beyond the slop (8.9), and `sandboxFieldAimTime.test.js` for the pause/restore round trip with impulse-before-restore ordering (Property 16; 8.2, 8.6, 8.10).
- **Trap visualization (19.4).** `rendererTrap.test.js` for `tetherStyle` and the anchor/force computation (Property 14) and `formatTrapReadout` (pN/nN split and ΔW); a browser test that a held Trap draws a Tether in both views (24.1, 24.2, 24.7).
- **Fullscreen (19.5).** A `fullscreenApi` unit test over a fake document exposing the standard API, only the prefixed API, and neither (25.1, 25.2); a toolbar test for the icon and accessible-name swap on change (25.5, 25.6, 25.8) and keyboard activation (25.7).
- **Selection restore (19.6).** The browser tap test (highlight + Inspector for molecule-plus-marked-atom and single-atom selections, 5.7–5.9).
- **Paused freeze (19.7).** A test that the published frame and every readout are unchanged across N ≥ 30 render frames while paused and that a step advances the frame by exactly 1 (Property 15; 26.1–26.3).
- **Decomposition (19.8).** An export-stability check that each split module's original path still exports its public names; the line and import scopes are the gate, not a test file.
- **Force_Hand and the damped Trap (19.17, 19.20).** A `traps.rs` proptest for the damped capped force and its work accounting, and for c = 0 matching the undamped trap (Property 17; 12.7, 27.4, 27.8); the parity case generator extended to emit damped traps, re-running the CLI/Wasm/Worker parity (Property 2) and a replay over a damped-trap session (13.6); and the start-of-feature regression re-run to confirm a no-damping run stays byte-identical (Property 1; 13.1–13.3). A router test that the Force_Hand grab sends a `trap` with `c` and a target velocity.
- **Device default (19.5 revision).** A unit/property test of `deviceDefaultTool` over fake `matchMedia` results and persisted `ui.tool` (Property 18; 28.1, 28.2, 28.6); a router test that a Slingshot-active drag aims and a Force_Hand-active drag traps (28.3, 28.4); and a regression that a still press crossing the drag threshold after the long-press time resolves to a Trap, not a Slingshot aim (the task 19.3 accident).
- **Extended visualization (19.7).** `rendererTrap.test.js` extended for `fieldHintStyle` and the Force_Hand "impossible force" style and for the damped-force computation, plus a browser check that a Force_Hand grab and a tweezer grab each draw a Tether, a field hint, and the readouts in both views (24.9–24.12).
- **Composite icons (19.18, 19.21).** A node test that every `COMPOSITE_ICONS` name is generated into `src/icons.json` and resolves to non-empty SVG and that every `UI_ICONS` name still resolves (Req 16.6).
- **Toolbar overflow (19.19, 19.22).** A component test at 768 px that the bar stays one row within the mount and off the panels, the overflowed controls are reachable through the Toolbar_Overflow, and the overflow control and items keep the 44 px target, keyboard operation, and accessible name (Req 29).

### Performance budgets (Requirement 18)

**Reference_Device.** Playwright Chromium, headless, with a 1024 × 768 CSS px viewport (tablet landscape) at device scale factor 1, on the served sandbox page (`http://localhost:6342/sandbox`, cross-origin isolated, so snapshots use the SharedArrayBuffer triple buffer). Every result records the host machine model, OS, CPU, memory, browser version, the page's WebGL renderer (GPU), and the canvas size.

**Reference scenes.** No catalog scene has exactly 200 or 400 atoms. The nearest are `knallgas_3d` (192 atoms; also `water_vapor` and `nh3_hcl`) and `water_liquid` (384 atoms; also `neutralization_3d` and `caf2_precipitate`). `water_liquid` is the heavy scene because it is a dense bonded liquid, the most bonds to draw at that size.

| Budget | Req | Scene | Measured | Target | Pass rule |
|---|---|---|---|---|---|
| Render fps, ~200 atoms | 18.2 | `knallgas_3d` | drawn frames per second over 5 s at 1× sim speed | ≥ 60 fps | ≥ 57 fps (5 % for vsync and timer jitter) |
| Render fps, ~400 atoms | 18.3 | `water_liquid` | as above | ≥ 30 fps | ≥ 28.5 fps |
| Sim isolation | 18.4 | `knallgas_3d`, 1× and max speed | Sim_Worker steps/s (snapshot frame counter) over 5 s, without and with a 50 ms busy-wait in every render callback | unchanged | \|Δ\| ≤ 5 %, and the slowed render fps at most half the normal one (otherwise void) |
| Selection latency | 18.5 | `knallgas_3d` | tap an atom: frames from the handled pointerup to the first drawn frame with the Selection | ≤ 1 frame | median of 10 trials |
| Trap Command latency | 18.5 | `knallgas_3d` | ms from the timestamp of the pointermove that starts the drag to the posted `trap` Command | ≤ 16.7 ms (one frame) | median of 10 trials |
| Trap drawn latency | 18.5 | `knallgas_3d` | frames from that handled pointermove to the first drawn frame whose snapshot has the Trap applied (`cmdSeq`) | ≤ 1 frame (**tail accepted**) | median of 10 trials |

**Trap drawn latency tail (accepted at checkpoint 13).** The harness measured a median of 2 frames and a max of 3 frames against the ≤ 1 frame target, so this one budget row fails. The maintainer accepted the tail as-is for Phase 1 (checkpoint 13 feedback), because a Command is posted within 1.7 ms (the Trap Command latency row passes) and the extra frames are the worker's apply-at-frame-boundary plus the Snapshot round trip, not a main-thread stall. The checkpoint 20 verification treats this row as a known, accepted failure: the perf harness still runs and reports it, and it does not block the checkpoint.
| Slingshot latency | 18.5 | `knallgas_3d` | frames from the long-press aim start to the first drawn frame showing the aim | ≤ 1 frame | median of 10 trials |

A frame count of 1 means the first frame that begins after the page handles the event shows the effect; the frame already under way when the event is handled counts only if it shows it. Each latency row also reports the end-to-end ms from the event's own timestamp. The harness (`node scripts/perf/simFps.js`, Requirement 18.6) prints the Reference_Device and this table, writes a JSON result to `.check/perf/`, and exits non-zero when a budget fails. At checkpoint 20 the only expected failure is the accepted trap-drawn latency tail above; any other failing row blocks the checkpoint.

### Integration and smoke tests

- `npm run check` runs the cargo tests, the Golden_Test and Start_Hash_Test (Property 1), `capture-start --check`, and the CLI/Wasm/Worker parity and replay gates (Property 2), now including damped-trap command files (task 19.17). Because the damped Trap is additive, the no-input Golden and start-hash results are unchanged; task 19.20 re-proves this after the kernel change.
- The performance harness reports the render fps, isolation, and latency budgets on the Reference_Device (Phase 1) and the Splat_Renderer budgets with fallback (Phase 2).
- The check-only spec scopes `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports` enforce the 150-line code limit, the 300-line test limit, and the import-alias rules without rewriting files; a review item confirms no code starts or stops the server on port 6342. `node scripts/spec.js all` is not run from a task because it formats and lint-fixes across the repository (Req 19.6).
- A live Playwright pass at 1024 × 768 and 768 × 1024 drives the served sandbox, exercises the reworked panels, pointer grab with each Tool (Optical_Tweezer, AFM_Tip, Force_Hand), the device-default Tool, the Slingshot, the extended trap visualization, the composite tool icons, the Toolbar_Overflow, fullscreen, selection, and paused freeze, and captures screenshots for the maintainer (checkpoint 20).

### Why some criteria have no property

DOM structure, toolbar and panel interaction, icon rendering, accessibility, the Lab_Gallery and Developer_Drawer layout, the fullscreen toggle, the trap-visualization drawing (its style and anchor math do have Property 14), the selection-highlight drawing, WebGPU splat rendering, the focal-slab visuals, and the audio synthesis are either fixed-structure or side-effecting and do not have a meaningful "for all inputs" statement; they are covered by example, component, and integration tests.
