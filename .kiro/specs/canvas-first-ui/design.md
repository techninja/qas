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

### Phase 2 follow-ups (checkpoint 16 feedback, 2026-12-02)

At checkpoint 16 the maintainer reviewed the orbital clouds and said they look messier than an atom's electron cloud should, and asked whether they are based on the wave function.

**Diagnosis.** The clouds *are* based on the wave function. Each template (`splatTemplates.js`, `slaterRules.js`, `orbitalSampling.js`) samples a Slater-type radial density `r^(n*−1)e^(−ζr)` times the real s/p/d harmonics `|Y|²`, with the subshells filled by Hund's rule. Three things make them read as messy rather than as a clean cloud:

1. **Grainy sampling.** Each template is about 1024 Monte Carlo points drawn as small isotropic Gaussians (`DEFAULT_POINTS = 1024`, `splatSigma`). That is a stochastic sample of the density, not the density itself, so the cloud has visible speckle and the level-of-detail prefix makes it worse when it draws fewer points.
2. **Lopsided partial subshells.** Hund's-rule partial p subshells, oriented with p_z on the first bond (`occupancy`, `atomFrame`), give lopsided shapes for open shells — F 2p⁵ and O 2p⁴ in particular — so a lone atom looks asymmetric.
3. **Atom circles on top.** The 2D Canvas_Renderer still draws the atom core circle over the cloud (`rendererAtoms.js`, `CORE_OVER_CLOUD = 0.3`), which fights the cloud visually.

**Physics note.** A *free* atom's total electron density is essentially spherical: Unsöld's theorem makes a closed subshell's density spherically symmetric, and averaging over the degenerate ground-state sublevels makes an open subshell's total spherical too. The textbook lobes are individual orbitals, not the total density. So the clouds have two honest readings — the per-orbital lobes (Orbitals) and the spherical total density (Density) — and the renderer should offer both rather than show a noisy half-way sample of the orbital densities with the atom circle over it.

**Maintainer decision (2026-12-02).** Offer both display modes, drawn as fitted Gaussian splats rather than Monte Carlo point clouds:

- **Orbitals** (the default) draws the textbook valence and hybrid orbitals as lobes, with phase in two colours.
- **Density** draws the smooth, near-spherical summed valence density (the promolecule).
- The 2D atom circles are removed while the clouds are on; only a thin outline stays on the selected atom (and the marked atom of a molecule selection); the symbols and labels stay legible.

This is Requirement 30 and is built by task group 21 (see Components and Interfaces §23). It is a renderer-and-data change only: no kernel file changes, so the Golden_Test, the start-of-feature hashes, and the CLI/Wasm/Worker parity are unchanged, which checkpoint 22 re-runs to confirm.

### Phase 2 follow-ups (checkpoint 22 feedback, 2026-12-03)

At checkpoint 22 the maintainer accepted the fitted-Gaussian rework and asked for five visual changes:

1. **Teardrops, not bubbles.** The Orbitals_Mode lobes read as overlapping rimmed ellipses, because each lobe is drawn as one moment-matched Gaussian normalised to its own peak and combined by a per-pixel max (§23 "Built (task 21.5, Orbitals_Mode lobes)"). The fits (task 21.1) carry 4–16 anisotropic Gaussians per lobe, so the true teardrop shape is available but discarded. Draw each lobe from its full fitted mixture and shade it like a surface.
2. **Visible, comparable diffuse clouds.** Sodium's 3s cloud is physically the largest here (valence ⟨r⟩ ≈ 253 pm against fluorine's ≈ 51) but nearly invisible, because the global tone map fades its low peak density away. Keep each atom's extent legible regardless of absolute density, and keep sizes comparable at one zoom.
3. **Contrast and colour.** Keep the + and − phases distinguishable where they overlap, with no muddy mixed tint, and hold lobe-edge contrast against the dark background.
4. **Positions, labels, orientation.** Nucleus markers, legible element labels, optional per-lobe labels at close zoom, a 3D orientation gizmo, and a selected-atom lobe-axis hint.
5. **Combined visualization.** The maintainer leaned toward a combined vis.

**Decision (2026-12-03).** Add a third Cloud_Mode, Combined_Mode (the Density backdrop under the orbital lobe silhouettes), and make it the default. This is Requirement 31, built by task group 23 (Components and Interfaces §24); it changes Requirement 30.14 (the default Cloud_Mode) and extends the Orbital_Gallery (Req 30.27 → task 23.6). It is a renderer-and-data change only: no kernel file changes, so the Golden_Test, the start-of-feature hashes, and the CLI/Wasm/Worker parity stay byte-identical, which checkpoint 24 re-runs to confirm.

### Phase 2 follow-ups (checkpoint 24 feedback, 2026-12-04)

At checkpoint 24 the maintainer accepted the orbital visual clarity work: the Density colour look and the atoms drawn at true size are right. Two decisions came out of the review.

1. **A textbook lobe style the user can choose.** The checkpoint 22 round found that thresholding the true |ψ|² fit gives an egg blunt toward the nucleus, not the cusped teardrop textbooks draw (the §24 task 23.1 "Built" finding: Slater's 2s and 2p share the radial part r·e^(−ζr), so the s share widens a hybrid lobe about the nucleus; the textbook teardrop is the polar plot of the angular part ½ + (3/2) cos θ, not a density). The maintainer chose the faithful shape as the default then and now asks for the textbook shape as a selectable alternative. So the Faithful_Lobe style stays the default and a Textbook_Lobe style draws each lobe from its angular part |Y(θ,φ)|² (the hybrid's angular combination for a hybrid) times a smooth radial envelope peaked at the orbital's ⟨r⟩, so the lobe is cusped toward the nucleus and bulbous away while its size still matches the element. This is Requirement 32, built by task group 25 (Components and Interfaces §25). It is a renderer-and-data change only; no kernel file changes.

   A side-on silhouette check confirms the two styles invert the asymmetry (the width at 75 % of the length from the nucleus over the width at 25 %, measured on the column at the iso level): the faithful egg is ≈ 0.89 (wider toward the nucleus, §24 task 23.1 table), while the textbook angular envelope |A(θ)|^(2m) × a monotone or mildly peaked radial envelope is ≈ 1.1–1.3 (wider away from the nucleus), the textbook direction. The test in task 25.2 asserts the textbook ratio is above 1 and the faithful ratio below it.

2. **Audio without a cacophony.** The maintainer turned to Phase 3 audio with one worry — making sound without a cacophony — and a guess that the overall volume should scale with the total temperature, inviting other ideas. The design answer (Components and Interfaces §12, revised; Requirement 23, revised and extended) is an anti-cacophony chain that keeps the parked-physics rule (audio reads Snapshots only, off by default, a clear master control): Event_Aggregation and a Voice_Budget so collisions become a texture rather than a hail of clicks; pitch quantisation to a Consonance_Scale so simultaneous notes harmonise; a Master_Bus limiter with sub-linear (√N or log N) loudness so density does not pile up; a temperature-driven Ambient_Bed and a Temperature_Coupling of the master or ambient level on a log curve, quiet near 0 K and capped (the maintainer's temperature idea); spatial panning and focus attenuation so out-of-focus events are quieter; a rate-limited reaction cue; and a minimal Audio_Mixer. The mixer and panning the earlier spec deferred are brought in now in minimal form, because they are what prevents the cacophony. A WAV feedback renderer writes short clips of representative scenes to `.check/` so the maintainer can listen and give feedback.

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
- **Phase 2 follow-ups** (tasks 21–22) touch: a new build-time `scripts/orbitals/fitOrbitals.js` and its generated `src/sim/splat/orbitalFits.js`; the `src/sim/splat/` renderer (the projection, compositing, and the two Cloud_Modes, replacing the Monte Carlo point templates); the render toggles and `ui.view` (`cloudMode`); the Canvas_Renderer atom-body drawing (`rendererAtoms.js`, so clouds leave only a selected-atom outline); the illustrative label (`splatLabel.js`); and a new review harness `scripts/diag/orbitalGallery.js`. No kernel file changes.
- **Phase 2 follow-ups** (tasks 23–24, orbital visual clarity) touch the `src/sim/splat/` lobe, display, palette, backdrop, and Cloud_Mode modules, the Canvas-renderer overlays (`rendererMarkers.js`, `rendererCloudLabels.js`, `rendererLobeHints.js`, `rendererGizmo.js`, `rendererSizeRing.js`), `src/index.html` and the Toolbar Cloud_Mode control, and the `scripts/diag/orbitalGallery*.js` harness. No kernel file changes.
- **Phase 2 follow-ups** (task 25, textbook lobe style) touch `scripts/orbitals/` (a second committed textbook fit set, or an analytic polar silhouette module), the `src/sim/splat/` lobe shape and style modules (`splatLobeStyle.js`, the lobe shaders and the Canvas lobe path), the `ui.view` record (`lobeStyle`) and `sandboxViewPersist.js`, the Developer_Drawer Lobe_Style switch in `src/index.html`, the illustrative label (`orbital-label.js`/`splatLabel.js`), and the `scripts/diag/orbitalGallery*.js` harness. No kernel file changes.
- **Phase 3** adds: the Audio_Engine in `src/utils/audioSynth*.js` and its sibling modules (the Master_Bus and voice budget, the Snapshot event extraction and aggregation, the temperature-driven Ambient_Bed, the spatial/focus panning, and the Audio_Mixer), the Toolbar Audio toggle wiring, and a `scripts/diag/` WAV feedback renderer writing to `.check/`. It reads Snapshots only and touches no kernel file.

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
- **Threshold, measured** (`.check/cfui-15.2/`, Reference_Device, default headless Chromium with no WebGPU adapter). Per frame, the splat Canvas fallback adds this much main-thread time over the Canvas_Renderer alone: up to 4.5 ms at 64 atoms or fewer (water_cluster 4.2 ms), 3.5–8.6 ms at 128 atoms, and 3.0–7.4 ms at 192 (knallgas_3d 7.0 ms). With the fallback on knallgas_3d, the render rate still passes (57–58 fps). The Trap Command latency, however, rises to 16.6–16.9 ms against the 16.7 ms budget; with the clouds off under the same load it is 6.4 ms. The 128-atom h2_cl2 gives the same 16.6 ms, and the 384-atom water_liquid drops from 27–31 fps to 21–22 fps. With water_cluster as the light scene, every Req 18 budget holds. Without WebGPU, the two reference scenes therefore draw the Canvas_Renderer glow, and the perf harness's default run measures the same path as before. With WebGPU (Metal), the splats draw both reference scenes at 60 fps. Re-measured in tasks 21.2, 21.4 and 21.5 (§23) and for the full-fit lobe silhouettes of task 23.1 (§24, `.check/cfui-23.1/threshold.out`): the Orbitals_Mode fallback costs 1.4–2.9 ms per draw up to 64 atoms and 10.6 ms at 128, so `CANVAS_SPLAT_MAX_ATOMS` stays 64. With the phase-tie passes of task 23.3 (`.check/cfui-23.3/threshold.out`) it costs 1.6–3.2 ms up to 64 atoms and 11.3 ms at 128; the threshold stays 64.
- **Composition.** The splat layer replaces only the atom body. The clouds draw on their own canvas just behind #simCanvas (`sandboxOrbitalsCanvas.js`). That canvas is the same size as #simCanvas, has `z-index: -1` inside the isolated #appShell (over the page background and under #simCanvas), and takes no pointer events. The Canvas_Renderer still draws the grid, bonds, atom cores with their symbols, mass and charge, the molecule labels, the Selection, Tethers and the aim overlay on top, so they stay crisp and testable on #simCanvas, and `pickAtom` and every gesture still run on #simCanvas. While a splat renderer draws the clouds (`splatClouds()`), the Canvas_Renderer skips the atom and bond glow and the |Ψ|² dots, and draws the core fill at 0.3 opacity, so the cloud shows through the core. No pixels are read back. Each frame (`sandboxOrbitals.js` `frame()`) chooses the renderer, takes the newest Snapshot, draws the Canvas_Renderer (which builds the view), and then draws the clouds of that Snapshot under that view. PBC ghost tiles get cores without clouds, as in task 15.1.
- **Render toggles** (Developer_Drawer #renderToggles). "Gaussian Splats" (`SimState.showGaussian`) turns the orbital clouds on and off. On, the page draws the WebGPU splats where WebGPU works, else the splat Canvas fallback up to 64 atoms, else the canvas glow. Off, it draws no clouds and no glow. "|Ψ|² Cloud Dots" (`SimState.showMonteCarlo`) stays a Canvas_Renderer-only option. It draws dots only on atoms that carry `electrons`, which means atoms added on this page, because Snapshot atoms carry none. It is hidden while splats draw the clouds. Both labels carry a `title` that says this.
- **Device loss.** The page creates one renderer at boot. Its `onLost` callback, and as a backstop a non-empty `lost()` reason, drops the WebGPU renderer and its canvas and logs one warning ("[qas] orbital clouds: <reason>; switched to the Canvas renderer"). The next frame draws on the Canvas path without a reload. The splat Canvas fallback is built on a fresh canvas, because a WebGPU canvas cannot take a 2D context, and it draws from the following frame. `createSplatRenderer` logs the loss itself only when the caller passes no `onLost`, and its `quiet` option drops the fallback log. A real GPU-process crash (CDP `Browser.crashGpuProcess`, headless Metal) switched at the first frame after the loss message and kept 60 fps.
- **Label.** The `<orbital-label>` is mounted while the chosen renderer draws clouds (`'webgpu'` or `'splat-canvas'`) and removed otherwise. The renderers are created with `label: false`.
- **Resize.** `watchResize(redraw)` (`sandboxCanvas.js`) calls the page frame after `resizeCanvases()`. The cloud canvas matches #simCanvas's size inside `frame()` and is redrawn in the same ResizeObserver callback.
- **HUD mounts.** `sandboxCanvas.js` `mountHud()` remains the place for HUDs over the canvas (the sim-hud). The cloud canvas sits before #simCanvas and never covers a HUD.
- **Locality centre (fixed at checkpoint 16).** `splatScene.js` wraps and culls the clouds about `view.center ?? view.xf.focus`, the same centre the Canvas_Renderer's `cullAtoms` uses (task 14.2), so with locality < 1 and a pan the clouds are drawn at the same periodic image and inside the same region as their cores. Before the fix it used `view.xf.focus`, the unpanned anchor. `splatScene.test.js` covers a panned region, the wrap across a box face, the 3D region at the Focal_Slab depth, and the fallback to `xf.focus` when a view has no `center`.

**Superseded by the rework (task 21).** The Phase 2 follow-up (§23, Req 30) replaces the Monte Carlo point templates (`splatTemplates.js`, `splatBondTemplate.js`, the per-point `SPLAT_WGSL` draw) with committed fitted-Gaussian mixtures and a true 3D Gaussian splat projection, and adds the Orbitals/Density Cloud_Mode switch. The pieces kept here are reused by §23: the charge → size/colour mapping (`splatCharge.js`), the `slabFactor` defocus, the `view.center` locality culling (`splatScene.js`), the Canvas and device-loss fallbacks (`splatChoice.js`, `sandboxOrbitals.js`), and the illustrative label (`splatLabel.js`).

### 12. Audio_Engine (Phase 3, `src/utils/audioSynth*.js`; Req 23, revised at checkpoint 24)

Extends the existing `audioSynth.js` (today a one-shot `playQuantumSound`) into a Snapshot-reading Audio_Engine, off by default, that turns bonds, collisions, species vibration, temperature, and reactions into sound without a cacophony. It reads Snapshots only and calls no Physics_Kernel function on the main thread (Req 23.6), so it cannot touch determinism or parity. The build is split across sibling modules under the 150-line rule: `audioEngine.js` (the graph and the per-frame update), `audioBus.js` (the Master_Bus), `audioVoices.js` (the Voice_Budget and stealing), `audioEvents.js` (Snapshot event extraction and Event_Aggregation), `audioScale.js` (the Consonance_Scale quantisation), `audioAmbience.js` (the Ambient_Bed and Temperature_Coupling), `audioPan.js` (spatial and focus attenuation), `audioPrefs.js` (the `ui.audio` record), `audioMixer.js` (the Audio_Mixer model and the Calm_Preset), and the `src/components/molecules/audio-mixer` Developer_Drawer section; `audioSynth.js` holds the page's engine, reader and mixer and re-exports the public names so existing callers (`bondManager.js`, `reactionRules.js`, `reactions.js`) keep working.

**The maintainer's concern (checkpoint 24).** "Now to see if we can make sound without causing a cacophony. I bet the overall volume needs to scale with total temperature maybe too." The chain below answers both: an anti-cacophony pipeline, and Temperature_Coupling as the overall-volume law. The maintainer invited other ideas, so the scale choice, the temperature coupling, and the mixer levels are all exposed for tuning, and a WAV feedback renderer (task 17.6) lets the maintainer listen to representative scenes and steer the tuning.

**Signal graph.** `WebAudio` nodes, created lazily on the first enable gesture (the audio context stays suspended until then, Req 23.1; the existing `initAudioIfNeeded` gesture rule is kept):

```text
per-event voices ─┐
ambient bed ──────┼─▶ submix gains (events, collisions, ambience) ─▶ master gain ─▶ limiter (DynamicsCompressor) ─▶ ceiling (WaveShaper, −1 dBFS) ─▶ destination
reaction cue ─────┘
```

- **Event extraction and aggregation (`audioEvents.js`, Req 23.8, 23.9; task 17.2).** Each frame the engine reads the Snapshot's bond-event records (`EVENT_STRIDE` = 3: `id_a, id_b, kind` ±1, already carried in the triple buffer, `simProtocolLayout.js`) and derives collision events from per-atom velocity changes between the last two Snapshots. Events are binned per frame and per spatial region (a coarse grid over the view, keyed by screen cell), and the per-cell count drives a rate measure. Below the Event_Aggregation rate threshold each bin plays its events as individual notes/clicks; at or above it the bin plays one textured voice (a short filtered-noise grain whose density and brightness rise with the bin's rate), so a knallgas burst is a rush of texture, not hundreds of separate clicks (Req 23.9). The formed/broken counters in the Observables stay exact; only the per-voice detail is capped.
- **Voice budget and stealing (`audioVoices.js`, Req 23.10; task 17.1).** At most `VOICE_BUDGET` (8) event voices sound at once. Each candidate event gets a priority from its energy (bond energy, or impact speed for a collision) and its proximity to the Camera focus or the Selection. When all voices are busy, a new higher-priority event steals the lowest-priority sounding voice (a quick release to avoid a click); a lower-priority event is dropped. The ambient bed and the reaction cue are on their own fixed voices outside the budget.
- **Consonance (`audioScale.js`, Req 23.11, 23.12; task 17.2).** Every event pitch is quantised to the current Consonance_Scale (a pentatonic default, plus a few modes). The raw pitch comes from the bond type and the species vibrational frequency (heavier isotope lower, Req 23.2, 23.3); quantising snaps it to the nearest scale degree in the audible band, so simultaneous notes harmonise instead of beating. The key or mode is a mixer choice (Req 23.12). `quantise(freq, scale, key)` is a pure function (a property test, monotone and idempotent on in-scale pitches).
- **Master bus and loudness (`audioBus.js`, Req 23.13, 23.14; task 17.1).** The Master_Bus runs the master gain into a `DynamicsCompressorNode` set as a limiter (`LIMITER`: threshold −12 dB, hard knee, ratio 20:1, attack 2 ms, release 150 ms), then a ceiling stage: a `WaveShaperNode` whose curve (`ceilingCurve`) is the identity up to 75 % of the ceiling and a tanh saturation toward it above, never leaving ±`CEILING` (−1 dBFS, ≈ 0.891). The compressor holds the loudness down; the WaveShaper is what guarantees the peak output never exceeds the limiter ceiling for any input, including the compressor's attack overshoot, which a gain stage cannot (an OfflineAudioContext render test, task 17.8). Above the limiter, the summed event loudness is normalised by event density: the events submix gain is scaled by a sub-linear law of the active voice count N (`eventGain(N) = base / √N`, equivalently −3 dB per doubling), so many simultaneous events do not grow louder in proportion to N (a monotone-but-sub-linear property test and an OfflineAudioContext RMS test, Req 23.14).
- **Temperature-coupled ambience (`audioAmbience.js`, Req 23.15, 23.16; task 17.3).** The Ambient_Bed is a filtered-noise (or granular) voice whose density and filter brightness rise with the newest Snapshot's bath or kinetic temperature (`OBS_T`). The master or ambient level follows Temperature_Coupling, a perceptual curve `level(T) = clamp(a·log(1 + T/T0), 0, cap)`: silent at 0 K, non-decreasing in T, and capped, so a hot scene is fuller but never runaway (a monotone, capped property test; Req 23.16). This is the maintainer's "overall volume scales with total temperature" made concrete. A mixer toggle switches the coupling off (then the master level is the mixer fader alone).
- **Spatial and focus attenuation (`audioPan.js`, Req 23.17; task 17.4).** Each event voice is panned by its screen x (a `StereoPannerNode`, left−right from the canvas position) and attenuated by its distance from the Camera focus, by the Focal_Slab (an out-of-slab event is quieter, matching the visual defocus), and by the locality region (an event outside the region is muted). The selected molecule's events get a small loudness emphasis so the thing the user is watching stays audible. All of this reads the same `view` transform the renderer uses; it sends no Command.
- **Reaction cue (`audioEvents.js`, Req 23.18; task 17.2).** A net exothermic burst — a downward spike in the Snapshot potential energy / a cluster of exothermic bond-formation events in one frame — plays one distinct, tasteful cue (a soft swell), rate-limited (a minimum interval and a cooldown) so repeated bursts do not stack into noise.
- **Master enable: the Toolbar Audio toggle (`sandboxEventsControls.js` `toggleAudio`, Req 4.1, 17.4, 23.1; task 17.5).** The toggle is the only master enable, and audio is off by default and on every load (`SimState.audioEnabled` starts false and is never stored). On runs `initAudioIfNeeded()` inside the click, the user gesture the autoplay policy needs: the first time it creates the AudioContext, builds the graph and the Snapshot reader; later it resumes a suspended context. No Web Audio, or a context that throws, leaves the toggle off and warns. Off runs `stopAudio()`: `engine.disable()` fades every event voice and glides the master to 0, the reader fades the species voices and the Ambient_Bed, and `SUSPEND_AFTER_MS` (250 ms) later the context is suspended unless audio was turned on again. (Before task 17.5 the off only cleared `SimState.audioEnabled` and never disabled the engine.)
- **Audio_Mixer (`audioMixer.js` + `<audio-mixer>`, Req 23.5, 23.12, 23.19; task 17.5).** A Developer_Drawer section, "Audio mixer" (`data-dd-section="audio"`, after the render toggles in `src/index.html`), opened with the Toolbar's developer button; a Developer_Drawer section rather than a Floating_Panel because the mixer is not a Default_Tool (Req 4.2). It has master, ambience, events and collisions faders (`engine.setLevel`; ambience, events and collisions each drive their own submix gain), a master mute (`engine.setMute`), the Consonance_Scale and key selectors (the reader's `setConsonance`, so every event pitch reaches `quantise` on the new scale), a "Volume follows temperature" checkbox for the Temperature_Coupling (`engine.setTempCoupling`), and a Calm button for the Calm_Preset. Every control has a 44 px target and an accessible name, and the mixer has no motion of its own. A short hint names the Toolbar's speaker button as the master enable.
- **Calm_Preset (`audioMixer.js`).** On, it caps each fader at `CALM_LEVELS` (master 0.7, ambience 0.4, events 0.3, collisions 0.2), never raising one: from the defaults (0.8, 0.5, 0.7, 0.5) the events drop 7.4 dB and the collisions 8 dB. It also switches the Temperature_Coupling to `CALM_CURVE` = { a = 0.75·a₀ ≈ 0.182, T0 = 50 K, cap = 0.6 }, so the coupled master is ≈ 0.36 of its fader at 300 K (standard 0.47), ≈ 0.56 at 1000 K (0.74), and at most 0.6 (−4.4 dB) from ≈ 1290 K up. The curve is applied at once through the ambience's runtime setter (`setCurve`), not at the next Snapshot. Off restores the standard curve and the faders from before Calm was turned on in this session; after a reload there are none to restore, so the faders stay. A fader moved while Calm is on keeps the preset and its curve.
- **Persistence.** The mixer state persists in the `ui.audio` record (`audioPrefs.js` over `uiPersist.js`, written on every change): the four faders, the scale and key, the Temperature_Coupling on/off, and the Calm_Preset flag. The master enable is never stored, so audio is off on every load (Req 17.4). The master mute lasts for the session too: a stored mute would make a later enable silent with nothing in the default view to say why.
- **Reduced_Motion (Req 23.19).** Nothing in the mixer or the engine enables audio or responds to `prefers-reduced-motion`; only the Toolbar toggle's click enables it. While Reduced_Motion is active, audio therefore stays off and unchanged: no AudioContext is created, and the mixer's controls set levels without turning audio on (`audio-mixer-state.test.js`).
- **Feedback loop (`scripts/diag/audioClips.js`, Req 23 maintainer review; task 17.6).** A dev script renders short clips with an `OfflineAudioContext` for representative scenes — knallgas ignition, `water_liquid` ambience, a Force_Hand bond break — driving the Audio_Engine from recorded Snapshot sequences and writing WAV files to `.check/` for the maintainer to listen to and give feedback, the same review pattern as the Orbital_Gallery.

**Layers built and deferred (Req 23.7; current at task 17.5).** The mixer, spatial panning, the temperature texture, and the reaction swell were deferred before checkpoint 24; they are built in the minimal forms above because they are what prevents the cacophony.

| Layer | State | Where |
|---|---|---|
| Master_Bus: master gain and mute, limiter, −1 dBFS WaveShaper ceiling | built (17.1) | `audioBus.js` |
| Voice_Budget (8) with priority stealing, events submix base/√N | built (17.1) | `audioVoices.js`, `audioEngine.js` |
| Event_Aggregation, bond notes, collision clicks, textured bins | built (17.2) | `audioEvents*.js`, `audioNotes.js`, `audioGrain.js` |
| Consonance_Scale (six scales, twelve keys) | built (17.2) | `audioScale.js` |
| Per-species voice (vibrational pitch, heavier isotope lower) | built, one subtle voice per species (17.2) | `audioSpecies.js` |
| Reaction cue (rate-limited swell) | built, minimal (17.2) | `audioEventsCue.js` |
| Ambient_Bed and Temperature_Coupling | built, minimal: filtered-noise grains (17.3) | `audioAmbience*.js` |
| Spatial panning and focus/slab/locality attenuation | built, minimal: stereo pan and gain (17.4) | `audioPan*.js` |
| Audio_Mixer with the Calm_Preset, `ui.audio` | built, minimal (17.5) | `audioMixer.js`, `<audio-mixer>` |
| WAV feedback renderer | a maintainer diagnostic, task 17.6 | `scripts/diag/audioClips.js` |
| Convolution reverb / room acoustics | deferred | — |
| HRTF 3-D audio (beyond stereo pan) | deferred | — |
| Per-element timbre banks (beyond the single species voice) | deferred | — |
| Recordable or exportable soundtrack in the app | deferred | — |
| Granular Ambient_Bed (beyond filtered-noise grains) | deferred | — |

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

### 23. Orbital rendering rework (Phase 2 follow-up, task 21; Req 30)

The rework turns the grainy Monte Carlo point clouds into fitted Gaussian splats with two Cloud_Modes. It is a renderer-and-data change; no kernel file changes.

**Offline Gaussian fitting (task 21.1; Req 30.1–30.6).** A build-time script `scripts/orbitals/fitOrbitals.js` writes a generated, committed data module `src/sim/splat/orbitalFits.js`.

- For each Element_Table element and each occupied valence orbital (s, p_x/p_y/p_z, and the d set where occupied) and each hybrid (sp, sp², sp³), it fits the orbital density `|ψ|²` with a small mixture (about 4–16) of anisotropic 3D Gaussians `{ weight, mean, covariance }`. The target density is the same Slater radial function (`slaterRules.js`) times the real harmonic `|Y|²` (`orbitalSampling.js`) the templates use today, evaluated on a dense grid (or a large sample set). The fit is least squares or expectation-maximisation, seeded deterministically, so the output is reproducible.
- The hybrids are the standard sp/sp²/sp³ combinations of the valence s and p orbitals, so a bonded atom's lobes are lobe Gaussians pointing along the hybrid directions, with the lone-pair hybrids included (two for O in sp³, one for N in sp³).
- Each fit records a normalised fit error (L2 or KL) that must stay at or below the Orbital_Fit_Bound (a stated constant in the module, e.g. ≤ 0.05 normalised L2); the build fails if an orbital exceeds it.
- For Density_Mode the script also fits each element's spherically averaged total valence density as a few concentric isotropic Gaussians (the mean at the origin, growing σ), with the core shell shown faintly or omitted as designed.
- The fits are deterministic and committed, so no fitting runs in the browser. `orbitalFits.test.js` (node) checks the Orbital_Fit_Bound, the normalisation (each mixture integrates to the orbital's electron count within tolerance, Property 19), and the symmetry of the p and hybrid lobes (a p_x fit maps onto p_y/p_z under the axis swap; the sp³ lobes are equivalent under the tetrahedral rotations).

**True 3D Gaussian splatting (task 21.2; Req 30.7–30.13).** `src/sim/splat/` is reworked to draw anisotropic 3D Gaussians projected to exact 2D ellipses, the standard 3DGS projection `Σ' = J·W·Σ·Wᵀ·Jᵀ` (W the view rotation/scale, J the Jacobian of the projective map at the Gaussian mean), instead of the per-point windowed splats.

- Per atom, its fitted Gaussians are transformed by the atom's orientation frame (`atomFrame`, reused): the mean by the frame, the covariance by `R·Σ·Rᵀ`.
- Each projected ellipse is rasterised as a 2D Gaussian and composited back-to-front, or by weighted order-independent blending (an accumulation + weight target resolved in a full-screen pass), so overlapping lobes and bonded densities merge without per-fragment sorting. This replaces the additive-column-density target + tone map of the point path; the tone map can stay as the display transform of the resolved density.
- Kept from §11: partial-charge → size and colour (`splatCharge.js`), the `slabFactor` defocus outside the Focal_Slab, the `view.center` locality culling (`splatScene.js`), the illustrative label, the Canvas fallback (now drawing the projected ellipses as 2D radial-gradient sprites for small scenes), and the device-loss fallback (`splatChoice.js`, `sandboxOrbitals.js`).
- Perf budgets (Req 30.12, 30.13): 60 fps at about 200 atoms on WebGPU on the Reference_Device; the Canvas fallback is chosen above a measured atom-count threshold (as `chooseRenderer`/`CANVAS_SPLAT_MAX_ATOMS` do today), re-measured because far fewer Gaussians are drawn per atom than the old 1024 points.

**Built (task 21.2).**

- **Projection** (`splatProject.js`, on the CPU and shared by both draw paths). The view has no Camera rotation, so W is the identity and J = K·s·[[1, 0, tx], [0, 1, ty]] at each Gaussian's mean, with K = ppm·zoom, s = `perspScale`, and t = (μ − focus − pan)·s/camDist (0 in 2D, where J is constant). The record holds the screen centre, the σ-scaled principal axes of Σ', and the column-density peak w·(K·s)²/(2π·√det Σ') × the exposure, which is a true column density in electrons per pm². The slab blur ((K·s·40 pm·blur)²) and a 0.3 px² anti-aliasing floor are added to Σ' before the peak is taken, so they spread the density without changing its integral. The record also carries the atom serial, the colour, and the phase sign (×2 for a radial Gaussian).
- **Compositing.** Each Gaussian is a quad of ±3σ along its axes. The fragment evaluates e^(−r²/2) − e^(−9/2), renormalised so the integral is exact (the local profile is within about 5 %). The quads are added with signed weights into the rgba16float target, rgb = colour × D and a = D. The sum does not depend on order (Req 30.8 by additive blending), and the hollow-shell and Density_Mode differences of Gaussians sum to their true non-negative column density. The tone map 1 − e^(−D^0.7) is unchanged. The phase colours of task 21.3 are a per-Gaussian instance colour, so they need no other target.
- **Mixtures** (`splatMixtures.js`). The atom-frame mixtures are cached per Cloud_Mode, element and integer charge state. The renderer only turns them by `atomFrame` each frame (`toWorld`). Density_Mode uses `densityFit` for the neutral atom. An ion draws each valence subshell's s shape of its n* scaled by its 1/ζ; the Slater radial part is the same for every l, so this is the exact spherical average, and it equals `densityFit` for the neutral atom. Orbitals_Mode draws `atomOrbitals` (phase-blind, frame from the bonds). `buildAtomMixture(atom, mode, frame)` is the hook for the hybrids of task 21.3. The default mode was `'density'` until task 21.3 made Orbitals the default. The page passes `SimState.view.cloudMode` to `draw`, and task 21.5 persists it. At most 65 536 Gaussians are drawn, and a scene past the cap is logged once.
- **Canvas fallback** (`splatCanvas.js`, `splatGradient.js`, `splatCompact.js`). Negative weights occur only in concentric isotropic (radial) Gaussians, the s shells and the Density_Mode fits. So each atom's radial Gaussians merge into one radial gradient sampled from their exact signed sum, clamped at 0, which is a positive-only screen-space fit. The lobe Gaussians are merged per orbital and phase into one moment-matched Gaussian (electrons, centroid and second moment kept). Each is drawn as a cached, undithered sprite of the kernel under the ellipse's transform, because a dozen overlapping canvas gradients showed a crosshatch. An atom with only radial Gaussians is tone-mapped exactly; any other atom uses one linear scale T(D₀)/D₀ from its centre column. Overlapping atoms add with `lighter`. The measured threshold stays at 64 atoms: up to 64 atoms the fallback costs 1.5–2.8 ms per frame in Density_Mode and 3.0–5.6 ms in Orbitals_Mode, and at 128 atoms 6.6 and 13.0 ms (Orbitals 48 fps).
- **Removed.** The Monte Carlo path (`splatTemplates.js`, `splatBondTemplate.js`, `splatRegistry.js`, `splatSprite.js`, `splatTemplates.test.js`) is deleted, not kept behind a flag, and so is its bond overlap density. Density_Mode merges bonded atoms as the promolecule sum, and Orbitals_Mode shows σ overlap through the hybrid lobes (task 21.3).

**Orbitals mode (the default; task 21.3; Req 30.14–30.19).**

- Draws the textbook valence orbitals as lobes, each orbital's lobes from its fitted Gaussians, with the phase shown in two colours (one for the + sign, one for −). Colour still shifts with partial charge (§11) on top of the phase hue.
- Bonded atoms use hybrid orbitals chosen from the bond-order graph and the coordination: sp³ for O in H₂O (two bonding and two lone-pair lobes, oriented by the bond vectors and the VSEPR geometry), sp³ for N in NH₃ and C in CH₄, sp² and sp for multiple bonds where the bond order marks them. The choice is a pure function of an atom's neighbour count and bond orders (from the Snapshot bond list and the bond-order / Transition_Pair data), with a small lookup for the common cases.
- Unbonded atoms show their valence orbitals in a fixed lab frame, or the spherical average for a closed shell (Ar, Na⁺).
- A bond shows σ overlap as the meeting of the two hybrid lobes; the cloud layer draws no bond sticks (bond sticks stay the Canvas_Renderer's job, and are hidden under the clouds as today).
- Label: `<orbital-label>` reads "Orbitals: illustrative (classical kernel)".

**Built (task 21.3).**

- **Bond orders** (`splatHybrid.js` `bondOrders`). A Snapshot bond is id_a, id_b, De, r0, α and carries no order. The kernel's bond order (BO_σ plus one π term, `bond_order_total`) is not in the Snapshot, and with a single π term it cannot reach 3: its N₂ sits at 142 pm with BO ≈ 1.2, and its O₂ and O₃ bonds at BO ≈ 1.6 (`qas_sim <scene> 200 --bo`). So the renderer reads the Lewis orders from the bond graph by valence saturation. Each atom has its usual covalence (`covalence`: H 1, otherwise V for V ≤ 4 valence s and p electrons and 8 − V above, so C 4, N 3, O 2, F 1, Ar 0; 0 for a d shell). A bond is raised while both of its atoms have valence left, an atom with exactly one open bond first, then the lowest index, which gives a ring a Kekulé structure. This gives N≡N, O=O, O=C=O, H–C≡N and C=C. Resonance, dative and charge-separated structures are not read: O₃ comes out as a singly bonded diradical and CO as C=O. The orders are computed once per frame over the whole scene, in linear time.
- **Hybridization** (`hybridization(Z, orders)`, pure, VSEPR). The atom has n σ bonds (its neighbours) and Σ(order − 1) π bonds. Its N = V − Σ order nonbonding electrons make ⌊N/2⌋ lone pairs and N mod 2 radical lobe. The steric number SN = n + lone pairs + radical, capped at 4 by dropping the radical then lone pairs, picks sp³ (4), sp² (3) or sp (2). So H₂O, NH₃, CH₄ and HF are sp³, O₂ and the O of CO₂ are sp², and N₂ and the C of CO₂ are sp. There is no hybrid for an unbonded atom, for SN 1 (H, Na), for more than 4 neighbours, or for a d valence shell (Fe). Those atoms draw their plain valence orbitals by Hund's rule: in the fixed lab frame when unbonded, otherwise in the bond frame (§23 error handling).
- **Directions** (`splatHybridFrame.js` `lobeDirections`). The σ lobes point along the atom's own bond vectors, so each lobe meets its partner's lobe or H 1s on the bond axis. That meeting is the σ overlap, and the cloud layer draws no bond sticks. The fitted sp³ lobes sit at 109.47°, so the set is not turned rigidly. Each lobe is the fitted lobe 0 (on +z) turned by its own rotation (`atomFrame` of its direction). For sp³ with three bonds (NH₃), the lone pair points opposite the bonds' sum. With two bonds (H₂O), the two lone pairs lie in the plane through the bisector perpendicular to the bond plane, symmetric about the bond plane and pointing away from the H atoms. Their angle comes from Coulson's orthogonality condition 1 + λᵢλⱼ cos θᵢⱼ = 0: the bonding hybrids take −cos θ/(1 − cos θ) of the s and the lone pairs share the rest. So water's 104.5° gives 115.3° between the lone pairs and 109.1° from each lone pair to each bond. With one bond (HF), three lone pairs sit at 109.47° to the bond, 120° apart. For sp², three bonds set the π axis (the normal of their plane). With two bonds the lone pair is opposite the bisector. With one bond (the O of O₂ or C=O), two lone pairs sit at 120° to the bond and the π axis is normal to their plane. For sp, the two π axes are perpendicular to the bond and to each other. A terminal atom's lobes about its bond are set by its partner's other bond (`sceneBonding` `ref`), so the O of H₂C=O keeps the molecular plane; without a partner bond they use the bond's screen-plane perpendicular. Each π axis is signed by one fixed world vector, so both p orbitals of a π bond put their + lobes on the same side (in phase, bonding).
- **Electrons per lobe** (`lobeElectrons`, the valence-bond count). A σ bond lobe holds this atom's one electron of the shared pair, a lone pair holds 2, a radical lobe 1, and each π bond's p orbital 1. An unused p orbital (Mg in MgCl₂) is empty and not drawn. Each charge state of the partial charge (§11) draws its lobes at its own size, the s subshell's 1/ζ. Slater's rules give a shell's s and p one Z_eff, so the π p orbital is the fitted p of that n* at the same scale. Each state also draws its own electron count. Extra electrons fill the radical lobe first, then the σ and π lobes equally, up to 2 each. Missing electrons leave the radical lobe, then the σ and π lobes, then the lone pairs. So the O⁻ state of water draws 1.5 electrons in each O–H lobe and 2 in each lone pair, and the C⁺ state of CO₂ draws 0.75 in each σ and π lobe. A state with a noble-gas shell (Ar, Na⁺, Cl⁻, F⁻, H⁻: `nobleShell`) draws its spherical average (`shellDensity`), bonded or not. That is its exact total density by Unsöld's theorem, so an ion pair shows no hybrid. This is the textbook valence-bond picture drawn on a classical kernel, and the label says it is illustrative.
- **Phase colours** (`splatCharge.js` `phaseColour`). The + phase is Okabe–Ito orange (230, 159, 0) and the − phase Okabe–Ito sky blue (86, 180, 233) (M. Okabe and K. Ito, "Color Universal Design", 2008). This pair stays distinct under protanopia, deuteranopia and tritanopia, and is the same for every element (the symbols name the atoms). The partial charge stays a colour hint as a subtle tint toward the same RICH blue or POOR red, at most `PHASE_TINT_MAX` = 0.25 (Density_Mode keeps 0.6). So the + colour stays warm (R > B) and the − colour cool (B > R) at any charge. The size and electron count still follow the charge states. A hybrid lobe is about 90 % + with a small − back lobe on the nucleus, so in a summed cloud the − phase shows mainly in the π p orbitals and the plain p orbitals of unbonded atoms. The WebGPU path needs no change: the colour is per Gaussian, and the resolve shows the density-weighted mean colour. The Canvas fallback now takes each ellipse sprite's colour from its own record, where it used the atom's first record. Its moment-matched merge keeps one + and one − Gaussian per lobe.
- **Wiring.** `buildAtomMixture(atom, mode, frame, compact, bonding)` returns parts that may carry their own rotation `R`. `buildInstances` turns each part by `R` or else by the atom frame, and in Orbitals_Mode it passes each atom's bonding (`splatOrbitals.js` `sceneBonding`). The cached mixtures are the one-electron lobe and p mixtures per element, charge state and hybrid (`lobeMixture`), so only the rotations are built per frame. `DEFAULT_CLOUD_MODE` is `'orbitals'`. `<orbital-label>` has a `mode` property: Orbitals_Mode reads "Orbitals: illustrative (classical kernel)", and Density_Mode read "Electron clouds: illustrative (classical kernel)" until task 21.4 made it "Electron density: illustrative (classical kernel)". `drawLayer` (`sandboxOrbitalsCanvas.js`) and `draw` (`splatRenderer.js`) point the label at the mode they draw (`splatLabel.js` `labelMode`).

**Density mode (task 21.4; Req 30.20–30.23).**

- Draws smooth, near-spherical atomic densities from each element's fitted total valence density, summed as a promolecule so bonded atoms merge into shared density (Property 20), with an optional mild bond-region enhancement proportional to bond order.
- Because the atomic densities are spherical isotropic Gaussians summed in the accumulation target, the result is smooth with no visible graininess.
- Label: `<orbital-label>` reads "Electron density: illustrative (classical kernel)".

**Built (task 21.4).**

- **Promolecule** (`splatDensity.js`). Each atom draws its Density_Mode mixture as built in task 21.2: per charge state of its partial charge, the neutral atom's `densityFit` or an ion's subshell s shapes. The accumulation target sums them into the promolecule ρ₀ = Σ ρ_a, so bonded atoms merge into shared density in any order (Property 20).
- **Bond term** (`bondTerms`, `sceneDensity`). A covalent bond's density difference Δρ = ρ − ρ₀ is an increase between the nuclei shared equally by both, and an ionic bond's stays on one nucleus (R. F. W. Bader, W. H. Henneker and P. E. Cade, J. Chem. Phys. 46, 3341, 1967). So each bond of Lewis order BO (`splatHybrid.js` `bondOrders`, once per frame over the scene) draws one isotropic Gaussian at its minimum-image midpoint, with σ = 0.2 × the bond length (`BOND_WIDTH`; the length is floored at 50 pm so a collapsed bond stays finite). It holds `BOND_CHARGE` · BO · covalency electrons, with `BOND_CHARGE` = 0.1 and covalency = 1 − (Δq/2)² (`splatCharge.js` `covalency`), so a full ion pair has none. Half comes from each atom: the atom's whole density is scaled by the share it keeps, 1 − (electrons given)/(electrons drawn). Δρ = w·g_mid − f_a·w·ρ̂_a − f_b·w·ρ̂_b therefore integrates to 0, and the electrons drawn do not change. An atom gives at most 25 % of its electrons (`GIVE_MAX`), and a bond to an atom that draws none (H⁺) has no term. `BOND_CHARGE` is a chosen illustrative size, not a computed deformation density. At the bond midpoint of a 2D view it raises the column density by 6 % for water's O–H (opacity 0.754 → 0.769), 8 % for H–F, 14 % for C–H and O=O, 23 % for N≡N (0.767 → 0.814) and 66 % for H₂'s small atoms (0.44 → 0.56). For Na⁺Cl⁻ at ±0.9 it adds 3 %, and at ±1 nothing (`.check/cfui-21.4/bondGain.out`).
- **Records.** The bond Gaussians follow the atoms, one serial each, with record kind ±3 (radial about the midpoint). WebGPU adds them like any other Gaussian. The Canvas fallback tone-maps each serial on its own and adds with `lighter`, so a bond drawn as its own T(D) would add 0.2–0.4 opacity at the midpoint, where WebGPU adds 0.02–0.13. So the fallback draws a bond term as its increment T(B + D) − T(B) over the atoms' column B at its centre (`splatGradient.js` `atomColumn`), which matches WebGPU at that point. In Density_Mode the fallback now costs 1.5–3.0 ms per frame up to 64 atoms (water_cluster 3.0 ms, was 2.8), 7.7 ms at 128 atoms (h2_cl2) and 5.3 ms at 192 (knallgas_3d), so the 64-atom threshold stays (`.check/cfui-21.4/threshold.out`). The WebGPU draw cost is unchanged: p50 3.8 ms at 192 atoms and 6.7 ms at 384, at 60 fps.
- **Smooth.** Every Density_Mode Gaussian is isotropic, so the field has no sample grain. Live, the mean |L − mean of its 4 neighbours| over the cloud pixels is 0.14–0.21 of an 8-bit level on WebGPU and 0.21–0.33 on the Canvas fallback up to 64 atoms; the bond terms add about 0.01 (`.check/cfui-21.4/live-metal.out`, `live-nogpu.out`, `canvasBondTexture.out`).
- **Colour and label.** The partial charge keeps the 60 % tint (`cloudColour`, `SHIFT_MAX`). A bond term takes its atoms' cloud colours weighted by the electrons each gave. `<orbital-label>` reads "Electron density: illustrative (classical kernel)" in Density_Mode, through its `mode` property and `labelMode`.

**Orbitals_Mode lobe contrast (a task 21.3 finding; proposed for checkpoint 22, built in task 21.5 with the maintainer's approval, see "Built (task 21.5, Orbitals_Mode lobes)" below).** In Orbitals_Mode the summed |ψ|² of overlapping sp³ lobes reads as one rounded cloud: water's two lone pairs are not resolved and the − phase barely shows. Measured with the renderer's own mixtures, water (O −0.8, H +0.4) viewed along its H–H axis so the lone pairs separate on screen (`.check/cfui-21.4/lobeContrast.out`):

- A full sp³ set sums to a spherical density (Unsöld), and water's occupancies (2, 2, 1.4 and 1.4 electrons) differ from that only a little. On circles 20–35 pm about the O the column density varies by 11–12 % with angle, and the tone map compresses that to 2 points of opacity (0.873–0.893). At 50–70 pm the variation comes from the H atoms, not the lone pairs.
- The − phase holds 8.9 % of the electrons (0.71 of 8), mostly in the hybrids' back lobes on the nucleus. It is 10 % of the column at the O and 16 % just behind an O–H lobe, so the density-weighted mean colour barely moves.
- So candidate (b), a steeper display curve or an iso-contour of the summed field, would draw a circle, because the field itself has about 12 % angular contrast. Candidate (a) alone keeps the − share at 10–16 % and does not separate the lone pairs, which are both +.
- Candidate (c) separates them. Take each lobe's column density over its own peak and combine the lobes by a per-pixel max. At 25 pm from the O the two lone pairs then read 0.98 with 0.47 between them, and the O–H lobes 0.96 with 0.65 between a lobe and a lone pair. At 40 pm the lone pairs read 0.85 with 0.38 between them. That is about 2:1, against 1.12:1 summed.

Proposed change (Orbitals_Mode only; Density_Mode keeps the additive sum):

1. **Records.** Each lobe (a hybrid lobe, a π p orbital, or a plain valence orbital; both charge states of one lobe together) gets a lobe serial and a normaliser 1/P, with P its projected + peak column density, estimated on the CPU at the lobe's centroid from its own Gaussians. One P per orbital normalises both phases, so a hybrid's back lobe keeps its size relative to its front lobe.
2. **WebGPU.** Keep the additive pass for colour (the density-weighted phase and charge colour, as now) and add a second rgba16float target with blend operation `max`. A second instanced draw writes the compact lobes (`splatCompact.js`, one moment-matched Gaussian per lobe and phase, as the Canvas fallback draws) into it as r = the normalised + density and g = the normalised − density. The compact lobes are used because a max over a lobe's own fitted Gaussians would show them as lumps. The tone pass takes its opacity from max(r, g) through an iso curve (for example smoothstep about 0.5 with a thin rim), and the − colour wherever g > r, so the phase contrast survives the sum.
3. **Canvas fallback.** It already draws compact lobes as sprites. Orbitals_Mode would draw them with the normalised iso profile and `globalCompositeOperation = 'lighten'` (a per-channel max) instead of `lighter`.
4. **Cost and checks.** WebGPU gains one target and one instanced draw of about 2 instances per lobe (about 10 per heavy atom, fewer than the fitted Gaussians drawn now). The Canvas fallback keeps its sprite count. The change touches `splatInstances.js`, `splatGpu*.js`, `splatShaders.js`, `splatCanvas.js` and `splatGradient.js` and their tests. It needs perf on WebGPU (192 and 384 atoms) and a re-measured Canvas threshold, plus before and after close-ups of H₂O, NH₃ and N₂ on both paths. The iso level and rim width are visual choices, so this is left for the maintainer's review at checkpoint 22, next to the Orbital_Gallery of task 21.6.

**Mode switch and atom drawing (task 21.5; Req 30.24–30.26).**

- A Density / Orbitals switch, persisted in `ui.view` as `cloudMode` (`sandboxViewPersist.js` `VIEW_DEFAULTS`/`viewRecord` gain `cloudMode`, default `'orbitals'`), exposed where the render toggles live (Developer_Drawer `#renderToggles`), with a compact toolbar or overflow control if it fits the Toolbar rules (§22).
- Orbitals is the default Cloud_Mode.
- While the clouds are drawn (`splatClouds()`), the Canvas_Renderer stops drawing atom circles and outlines — it keeps the symbols and labels where legible, or reduces them — except a thin outline on the selected atom (and the marked atom of a molecule selection). `rendererAtoms.js` already dims the core to `CORE_OVER_CLOUD`; the rework drops the core fill and stroke to nothing while clouds draw, restoring only the selection outline from `rendererSelection.js`.
- The Selection, Tether, aim, and the other overlays stay on top (they already draw on #simCanvas above the cloud canvas, §11 "Composition").

**Built (task 21.5, the switch and atom drawing).**

- **Cloud_Mode and `ui.view`.** The modes and the default live in `splatCloudMode.js` (`CLOUD_MODES`, `DEFAULT_CLOUD_MODE` = `'orbitals'`, `cloudModeOf`), which has no imports, so the view record and the Toolbar do not load the Orbital_Fits; `splatMixtures.js` re-exports them. `VIEW_DEFAULTS` and `viewRecord` (`sandboxViewPersist.js`) carry `cloudMode`. Any value other than the two mode names (another string, a number, null, an array or an object) restores as Orbitals and the rest of the record is kept. The mode is `SimState.view.cloudMode`, so `persistView` writes it on the page's slow tick like the Camera, and `restoreView` brings it back before the first frame.
- **Switch.** `#cloudModeSwitch` in #renderToggles, beside "Gaussian Splats", is a radio group named "Cloud mode" with Density and Orbitals (`src/index.html`). `sandboxCloudMode.js` binds it (`bindCloudMode`, from `bindControlEvents`). `setCloudMode` and `toggleCloudMode` set the mode and mirror it into the radios and every `<app-toolbar>` (`cloudMode` property). The orbital layer already passes the mode to the renderer each frame, and `drawLayer` points the label at it, so the label reads "Electron density: …" or "Orbitals: …" from the next frame.
- **Toolbar.** A `clouds` action after the developer button (`toolbarItems.js`). Its face shows the mode drawn: the icon is `clouds-orbitals` (Lucide `atom`) or `clouds-density` (Lucide `blend`), and the accessible name is "Cloud mode: Orbitals (switch to Density)" or "Cloud mode: Density (switch to Orbitals)", with no `aria-pressed`, like pause and the Fullscreen_Toggle. `TOOLBAR_ACTIONS.clouds` runs `toggleCloudMode`, and `syncToolbar` mirrors the mode in. In `OVERFLOW_ORDER` it moves third: autohide, developer, clouds, panels, …. Measured live (`.check/cfui-21.5/toolbarFit.out`): at 1280 px the full row is 1019–1061 px depending on the active Tool's label, with no overflow. At 1024 px that row needs more than the 1016 px available (the tweezer row was already 1015 px before this button), so developer and autohide move into the overflow, a 973–1015 px bar with the clouds button on the row. At 768 px the bar is one 752 px row, with developer, clouds, panels and autohide in the overflow. The compact test now checks the full row at 1280 px and the two-control overflow at 1024 px.
- **Atom drawing** (Req 30.25). While `splatClouds()` is true, `drawAtom` (`rendererAtoms.js`) draws no behind-plane shadow, core disc or core outline. For an out-of-slab atom it draws nothing and returns `'none'`, because the Splat_Renderer defocuses that atom's cloud itself. `rendererAtomLabels.js` draws the symbol and the charge with a 3 px dark outline (`TEXT_OUTLINE`), so they read on orange, sky blue and dark backgrounds. The charge sits at a fixed (16, −9) px from the symbol: with no core drawn, the zoom-scaled core rim that placed it left it floating 90 px away at zoom 7. The mass number is left out (the Inspector shows it). The atom pass (`rendererAtomPass.js`) leaves out the far-LOD dots, the fog discs and the PBC ghost copies, which would be lone symbols because the clouds have no ghosts. `lastAtomPass()` tallies what it drew (`body`, `symbol`, `defocused`, `point`, `none`, `ghosts`, `fog`).
- **Selected and marked atom.** The Selection rings of `rendererSelection.js` are that outline. Their size and width are unchanged (1.8 px dashed for an atom, 2 px solid for the marked atom). Over clouds each gets a dark casing 1.5 px wider underneath (`RING_CASING`), so the cyan line reads on the sky-blue − phase. The pass order is unchanged: the atoms, then the Selection, labels, Tethers and the aim overlay, all on #simCanvas above the cloud canvas.
- **Clouds off is unchanged.** A SHA-256 of every 2D-context call of `renderSimulation` on real kernel Snapshots (hf_water, knallgas, water_liquid and knallgas_3d, each in four views: whole box, zoomed and panned, locality 0.5, 3D) is byte-identical before and after the change with the clouds off (`.check/cfui-21.5/hash2d-before.out`, `hash2d-after.out`). With the clouds on, the frame's `arc` calls drop to the selected atom's ring and its casing (knallgas whole box: 143 → 2; water_liquid: the bodies, fog and ghosts of 384 atoms → 2).
- **Live** (`.check/cfui-21.5/live.out`; WebGPU on Metal and the Canvas fallback). Orbitals is the default. The drawer radios, the Toolbar button (on the row at 1024 px, in the overflow at 768 px) and both reloads keep SimState, `ui.view`, the radios, the button face and the label in step. Over the clouds the atom pass draws 0 bodies and 3 text-only atoms, and 1 of 32 pixels on the core outline circle is opaque (27 of 32 with the clouds off). The selected atom's ring draws 22–23 of 24 cyan pixels, and the overlay-over-clouds ratio is 0.043–0.049 (on top). Tap selects, the Force_Hand moves a water by about 100 pm with 33 trap Commands, and the Slingshot aims (paused while aiming) and fires an impulse. There are no console errors.

**Built (task 21.5, Orbitals_Mode lobes; candidates (c) and (a) above).**

- **Lobe records** (`splatLobes.js` `buildLobeInstances`, `splatLobeMerge.js`). Orbitals_Mode no longer draws the summed fitted Gaussians on either path; `buildInstances` serves Density_Mode and the tests. Per atom the compact mixture parts (`buildAtomMixture(…, compact)`) group into lobes, and both charge states of a lobe go into the same group:
  - a hybrid lobe by its `lobe` key (`lobeParts`: role and index, e.g. `sigma0`, `lone2`, `pi3`);
  - a plain valence orbital by the mixture's per-Gaussian orbital key (`stateMixture` keeps `keys`, e.g. `2px`);
  - a noble shell as `shell`.

  Per lobe and phase the Gaussians merge into one 3D Gaussian of the same electrons. Lobes are moment-matched. An s or noble shell is matched at its iso radius instead: moment matching would widen the cusped H 1s 1.9 times (σ 53 against 28 pm). The merged Gaussian is turned by the lobe's rotation and projected with Σ' = J·Σ·Jᵀ, plus the slab blur and the anti-aliasing floor.
- **Normalisation.** P is the projected column peak of the lobe's + part. So each + part peaks at n₀ = 1 and a hybrid's − back lobe at its own share: 0.21 for sp³, 0.14 for sp² and 0.04 for sp, side on (`.check/cfui-21.5/lobeStats.out`). A part centred 50 pm or more behind its atom draws at 1 − `depthTie` (0.96) of its peak, so of two parts seen one behind the other the front one wins the max. A part whose centre lies within 1 σ of its other phase's front part (a p orbital end on) is not drawn. Records are `LOBE_FLOATS` = 16: centre, σ axes, n₀, keep (1 − slab dim), colour, phase sign, blur, the tint shares toward RICH and toward POOR, and the lobe serial.
- **Look** (`splatLobeStyle.js` `LOBE_STYLE`, the tunables for review): `iso` 0.5, `soft` 0.04, `fill` 0.5, `core` 0.78, `glowIso` 0.18, `glow` 0.12, `rim` 0.55, `rimPx` 0.9, `rimLight` 0.45, `blurSoft` 0.25, `depthTie` 0.04. A part's fill is keep × max(inside × body, halo):
  - inside is smoothstep about `iso` with half-width max(`soft` + `blurSoft`·blur, the screen derivative);
  - body rises from `fill` at the iso line to `core` at the peak;
  - halo is a faint `glow` down to `glowIso`.

  Its rim is `rim` × keep × (1 − blur) within `rimPx` px of its iso line. The union of the lobes is the per-pixel max, so every lobe keeps its outline inside the union. With water seen along its H–H axis, the max over lobes at 40 pm from the O reads 1.00 on each lone pair and 0.43 between them (2.3:1). At 25 pm it reads 0.81 against 0.44 (1.85:1). The iso line at 0.5 runs between them (`.check/cfui-21.5/lobeMax.out`), where the summed density gave 1.12:1. In N₂ the in-plane π p orbital of each N draws both phases at n₀ = 1, with the + lobes on one side.
- **WebGPU** (`splatLobeShaders.js`, `splatGpuLobes.js`, `splatGpuInit.js` `lobePipe`/`lobeTonePipe`). One instanced draw of the lobe records writes two rgba16float targets:
  - `tint`, additive: Σw·(tint toward RICH), Σw·(tint toward POOR) and Σw, with w = n·keep;
  - `lobe`, blend `max`: r the + fill, g the − fill, b the rim.

  The fragment computes n, its fill and its rim from `fwidth(n)` before any discard, so the rim is `rimPx` wide at any zoom. The tone pass puts the rim over the larger fill. Its colour is the phase of the larger fill (− where g > r): Okabe–Ito orange or sky blue, tinted by the mean tint shares, with the rim `rimLight` of the way to white. `phaseColour` is linear in the tint shares, so this is exact over one atom. Both blends are order-independent. `frame(data, count, 'lobes' | 'density')` picks the path, and Density_Mode keeps its target and tone pass.
- **Canvas fallback** (`splatCanvasLobes.js`, `splatSurface.js`). Each part's fill is a 96 px sprite of its profile, cached by colour (16 levels a channel), n₀ (1/32) and blur (1/8). The sprites are drawn into the half-resolution cloud buffer with `globalCompositeOperation = 'lighten'` (a per-channel max), × the keep. After the buffer is drawn, each part's iso line is stroked as an ellipse on the canvas at full resolution. Where an orange and a sky-blue fill overlap, `lighten` shows the brighter channels of both; dropping the hidden end-on part removed the pink centre this gave N₂.
- **Before and after** (`.check/cfui-21.5/closeups-before-after.png`, the separate `closeup-{before,after}-{metal,nogpu}-{orbitals,density}-{h2o,nh3,ch4,n2}.png`; fixed synthetic molecules turned so their VSEPR directions project apart, `orient.mjs`). The luminance range on circles 25 pm about the central atom went from 1.03 to 1.73 on WebGPU and from 1.07 to 1.33 on the Canvas fallback for H₂O. For N₂ at 40 pm it went from 1.29 to 1.97 on WebGPU. N₂'s sky-blue (−) pixels (B − R > 40) went from 0 to 10 120 on WebGPU and from 0 to 8 178 on the Canvas fallback. The Density_Mode close-ups are pixel-identical before and after on both paths.
- **Perf** (`.check/cfui-21.5/simFps-*.out`, `threshold.out`).
  - WebGPU (three runs): knallgas_3d (192 atoms) draws in p50 3.1–3.8 ms (4.3 ms in task 21.4) and water_liquid (384) in 6.0–7.5 ms (8.1 ms), both at 60 fps.
  - "Trap: drag → drawn with the Trap applied" read 1, 1.5 and 1 frames. That budget has also failed in every WebGPU run of tasks 15.2, 21.3 and 21.4, Density_Mode included, which this task does not change.
  - The default run (no WebGPU) meets every budget.
  - Canvas fallback per draw, Orbitals_Mode: water_cluster 1.81 ms (was 5.76), argon_cluster 0.63, h2_cl2 6.37 (was 13.56) and knallgas_3d 2.99 (was 7.27). Density_Mode is unchanged: 3.17, 1.51, 7.42 and 5.07 ms.
  - `CANVAS_SPLAT_MAX_ATOMS` stays 64: at 128 atoms (h2_cl2) both modes are above the 4.5 ms that kept the Req 18 budgets.

**Visual review harness (task 21.6; Req 30.27).** A check-friendly script `scripts/diag/orbitalGallery.js` (Playwright plus the WebGPU flags, like the §11 live checks under `.check/cfui-15.*`) renders a contact sheet of single atoms (H, C, N, O, F, Na, Cl, Ar) and molecules (H₂, H₂O, NH₃, CH₄, HF, NaCl, O₂, N₂) in both Cloud_Modes at two zooms, written to `.check/` for the maintainer to review at checkpoint 22.

### 24. Orbital visual clarity (Phase 2 follow-up, task 23; Req 31)

Task 23 builds the five checkpoint 22 changes (Overview, "Phase 2 follow-ups (checkpoint 22 feedback)") on the task 21 renderer. It is a renderer-and-data change only; no kernel file changes, so checkpoint 24 re-runs the Golden_Test, the start-of-feature hashes, and parity to confirm they stay byte-identical. Each sub-task carries its own `.check/cfui-23.*` before/after close-ups and re-measured perf.

**Teardrop lobe silhouettes (task 23.1; Req 31.1–31.6).**

- *Current state.* Orbitals_Mode merges each lobe's fitted Gaussians into one moment-matched Gaussian (`splatLobes.js`, `splatLobeMerge.js`), normalises it to its + peak P, and combines lobes by a per-pixel `max`, with the iso/fill/core/rim tunables in `splatLobeStyle.js` (`iso` 0.5, `fill` 0.5, `core` 0.78, `rim` 0.55, `rimPx` 0.9). The silhouette is therefore an ellipse, so a hybrid lobe reads as a rimmed bubble, not a teardrop fat away from the nucleus and cusped toward it.
- *Change.* Draw each lobe from its full fitted mixture instead of the moment match. One screen-space quad per lobe (bounded by the lobe's projected extent); the fragment sums that lobe's projected Gaussians — the exact `splatProject.js` projection Σ' = J·Σ·Jᵀ and the column-density amplitude of task 21.2 — into a column density C, normalised by the lobe's + peak P as now. The silhouette is C/P thresholded at `LOBE_STYLE.iso`, so the outline follows the true asymmetric lobe.
- *Surface shading.* Build a fake normal from the screen-space gradient of C/P (`fwidth` on WebGPU, the analytic derivative of the summed Gaussians on the CPU), with the z component from the slope, lit by one soft key light plus the existing rim. The teardrop then reads as 3D and its long axis shows orientation (Req 31.3). The Okabe–Ito phase colours (`splatCharge.js` `phaseColour`) stay, shaded.
- *WebGPU.* Replace the per-lobe single-Gaussian `max` draw (`splatGpuLobes.js`, `splatLobeShaders.js`) with a per-lobe mixture draw: either one instanced quad per lobe that loops its ≤ 16 Gaussians in the fragment, or an additive per-lobe column target resolved by a shading pass that thresholds and lights. Both keep order-independence; the lobe-serial union of task 21.5 stays so overlapping lobes keep their own silhouette. The tunables stay in `splatLobeStyle.js` for review.
- *Canvas fallback.* It cannot sum the full mixture per pixel, so it keeps a precomputed per-lobe-type silhouette: for each lobe shape (s, p, sp, sp², sp³ lobe, π p) at a reference orientation, render the fit's thresholded teardrop to a sprite or polygon once, then rotate and scale it to the lobe's frame and size (`splatCanvasLobes.js`, `splatSurface.js`). This approximates the isosurface without a live sum (Req 31.5).
- *Perf (Req 31.6).* The WebGPU lobe draw grows from ~2 to ≤ 16 Gaussians per lobe, still far fewer than the old 1024 points. Re-measure the WebGPU rate at 192 and 384 atoms and the `CANVAS_SPLAT_MAX_ATOMS` fallback threshold, which may drop below 64; the new value is recorded in the §11 renderer-selection notes and `.check/cfui-23.1/threshold.out`.

**Built (task 23.1).**

- *The shape is an egg, not a textbook teardrop (the maintainer chose the faithful shape).* Thresholding the true projected column of a full fit at any level from 0.12 to 0.5 does not give a lobe narrow at the nucleus. Slater's 2s and 2p share the radial part r·e^(−ζr), so the s share widens a hybrid lobe about the nucleus. The textbook teardrop, pointed at the nucleus, is the polar plot of the angular part ½ + (3/2) cos θ, not a density. The CPU reference contours side on, at the iso level (`.check/cfui-23.1/lobeStats.out`; `proto.out` and `proto3d.out` hold the level sweep, the 3D isosurface of the fit and the analytic Slater hybrid):

  | Lobe | Iso level | Extent (pm from the nucleus) | Max width (pm) | Width at 25 % / 75 % of the length | Area centroid |
  | --- | --- | --- | --- | --- | --- |
  | C sp³ | 0.5 | 12.7–75.0 | 78.7 | 1.11 | 0.48 |
  | C sp³ | 0.25 | 5.9–95.2 | 119.9 | 1.15 | 0.48 |
  | N sp², C sp | 0.5 | 9.7–61.8, 10.3–73.4 | 66.4, 81.7 | 1.11, 1.15 | 0.48 |
  | Cl sp³ | 0.5 | 21.4–90.2 | 101.0 | 1.20 | 0.47 |
  | C p | 0.5 | 16.4–77.3 | 71.9 | 1.03 | 0.50 |

  N and O sp³ have the C shape at their own 1/ζ. So a hybrid lobe is blunt toward the nucleus and tapers outward, and side on it is wider than it is long. A p lobe is near-symmetric and leaves a gap of twice 16.4 pm at its nodal plane (C, iso 0.5). An ellipse would give a width ratio of exactly 1, as the moment-matched Gaussian of task 21.5 did.
- *Records* (`splatLobes.js`; `splatLobeMerge.js` `lobeGroups`, `splatLobeParts.js` `projectPhase`, `splatLobeGauss.js`, `splatLobePack.js`). A part (one phase of a lobe) packs that lobe's full fitted Gaussians of both charge states:
  - an O sp³ lobe has 8 + 8 Gaussians in its + part and 2 + 2 in its − part, an H 1s 5, and a p lobe 5 per state;
  - each is turned by the lobe's rotation and projected with the Σ' and column peak of task 21.2, including the slab blur and the anti-aliasing floor;
  - P is the peak of the + part's summed column, found by mean shift from the better of its moment centre and its largest Gaussian (≤ 10 steps, stopping below 0.05 px), and the packed amplitude is A·tie/P;
  - `LOBE_GAUSS_FLOATS` = 8 per Gaussian: centre, amplitude, Σ'⁻¹.

  `LOBE_FLOATS` = 32: the fields of task 21.5, then the Gaussian offset and count, the height scale h (the minor moment σ), the Canvas shape fields and the quad. The quad lies on the part's moment axes. It covers each Gaussian out to where its share of the left-out n is `EDGE_N` = 0.1, under the fill's lowest level of 0.14, plus 1 px; measured, n ≤ 0.02 at the quad edges. Caps: `MAX_GAUSSIANS` parts and `MAX_LOBE_GAUSSIANS` = 65 536 Gaussians (2 MB), logged once. The record, Gaussian and scratch buffers grow by doubling and are reused, so they are not allocated per frame. The per-atom mixture lookup still makes its small arrays, as before. Water side on: back lobes n₀ 0.185–0.217. The per-pixel max over lobes along the H–H axis reads 0.98 on the lone pairs against 0.47 between them at 25 pm (2.09:1), and 0.85 against 0.38 at 40 pm (2.23:1); the moment-matched lobes gave 1.85:1 and 2.3:1.
- *WebGPU* (`splatLobeShaders.js`, `splatLobeTone.js`, `splatGpuLobes.js`). The lobe pipeline gains a third binding, the packed Gaussians, a storage buffer. One quad per part, and the fragment loops over the part's Gaussians for n and its analytic gradient ∇n:
  - the fill's anti-aliasing width is |∇n| per px, which replaces `fwidth`;
  - the rim lies within `rimPx` of the iso line, at distance (n − iso)/|∇n|;
  - the `lobe` target (blend `max`: + fill, − fill, rim) is unchanged, so the per-pixel max union and every lobe's outline inside it stay;
  - the additive `tint` target now holds Σw·τ (the signed charge tint), Σw·shade, Σw·glint and Σw, with w = keep·2^(20(n − 1)). Where lobes overlap, the one of larger n gives the shade, 4:1 at Δn = 0.1, so their crease is soft;
  - the halo is now `glow` × n/iso. At its old flat plateau the + phase won every tie, which cut N₂'s − halo along a straight line.
- *Shading* (`splatLobeShade.js` `LOBE_LIGHT`, Req 31.3). The lobe is shaded as the height field H = h·√t, t = (n − iso)/(1 − iso), with `relief` 1, so N ∝ (−h·∇n/(2(1 − iso)), √t). N faces the viewer at the peak and lies outward in the screen plane on the iso line (`splatLobePack.test.js`). Lighting:
  - a key light toward (−0.5, −0.65, 0.57), normalised (upper left, in front), as wrapped Lambert (`wrap` 0.3) over `ambient` 0.5 with `diffuse` 0.62;
  - a Fresnel-like rim light, 0.28·(1 − N_z)³ toward white;
  - a flat 0.8 in the halo.

  Across an O lobe of water, the shade runs from 0.50 on the side away from the light to 1.11 on the side toward it (`shadeProbe.out`). `fill` rose from 0.5 to 0.6 and `core` from 0.78 to 0.82, so that the shaded surfaces read. The phase colours are unchanged.
- *Canvas fallback: a polygon contour, not sprites* (`splatLobeContour.js`, `splatCanvasLobeShape.js`, `splatCanvasLobes.js`; Req 31.5). A contour has no colour and no screen-plane angle, so it is cached only per shape, phase, level and tilt:
  - a shape is one lobe of one cached mixture, turned so that its + centroid lies on +z;
  - contours exist at 10 tilts from end on to side on (a lobe seen from behind projects the same column), with 40 rays, about 0.5 ms each on first use;
  - a draw interpolates the two nearest tilts, turns the contour to the screen angle of the lobe axis, and scales it by px/pm × the charge states' RMS radius over the shape's.

  The polygon is filled in the half-resolution buffer with a cached per-colour radial gradient of the same shade on a unit sphere, lit in screen space so every lobe is lit from the upper left. A pre-shaded sprite turned to the lobe's angle would turn its light with it, and sprites per colour and orientation would not fit a cache. The halo is the polygon at `glowIso` with a radial fade. The rim is the iso polygon stroked at full resolution. The − phase's bodies go into a buffer of their own and are drawn over the + union. With `lighten` alone, a − lobe inside the 2s shell of an unbonded C, N, O, F or Cl turned pink, a mixed tint that Req 31.13 rules out. The 2D canvas cannot compare n per pixel, so where a − lobe overlaps a + lobe the fallback shows the − phase. WebGPU shows the phase of the larger n there: on a lone C, O or Cl the 2s or 3s shell (n₀ = 1 over the p lobes' extent) leaves only a cap of the p orbital's − lobe, so the Canvas fallback shows more of the − phase than WebGPU (`closeups-before-after.png`). Task 23.3 adds the − phase's second cue on both paths. A radial shell draws as a circle. Fe's d orbitals have no axis, so they draw the moment ellipse where the windowed kernel crosses the level. An out-of-focus part keeps its sharp silhouette × its keep, with its rim × (1 − blur). The silhouette stays within |n − iso| ≤ 0.06 of the WebGPU column's iso line for CH₄ and a lone C at every tilt (`splatLobeContour.test.js`).
- *Perf* (`.check/cfui-23.1/simFps-*.out`, `gpuCost.out`, `threshold.out`, `buildTime-v2.out`).
  - WebGPU: knallgas_3d (192 atoms) runs at 60.1 fps with a draw p50 of 4.0 ms (3.1–3.8 ms in task 21.5). water_liquid (384) runs at 59.9 fps with a draw p50 of 9.3 ms (6.0–7.5 ms). "Trap: drag → drawn" read 2 frames, a budget that has failed in every WebGPU run since task 15.2.
  - GPU timestamps of the lobe pass on 1024×669: 0.48 ms at 192 atoms (0.83 ms zoomed ×3) and 3.67 ms at 384 (6.0 ms zoomed ×3), with the tone pass about 0.1 ms more. The 384-atom frame packs 11 376 Gaussians into 1 259 parts over 5.7 Mpx of quads. The CPU record build takes 1.3 ms at 192 atoms and 3.6 ms at 384, under the 16.7 ms frame, so no reduced resolution or LOD was needed.
  - Canvas fallback per draw in Orbitals_Mode: water_cluster 2.9 ms (1.8 ms in task 21.5), argon_cluster 1.4, h2_cl2 (128 atoms) 10.6 and knallgas_3d 7.8. On the same, busier machine Density_Mode reads 3.5, 1.6, 9.2 and 6.2 ms (3.2, 1.5, 7.4 and 5.1 in task 21.5). `CANVAS_SPLAT_MAX_ATOMS` stays 64.
- *Close-ups and gallery* (`.check/cfui-23.1/closeups-before-after.png`, from the separate `closeup-{before,after}-{metal,nogpu}-orbitals-{h2o,nh3,ch4,n2,c,o,cl}.png` of `closeups.mjs`, with the fixed molecules of task 21.5's `orient.mjs`; the regenerated Orbital_Gallery is in `.check/cfui-23.1/gallery/`). The lobes are tighter than the moment-matched ellipses, which widened them, and they are lit from the upper left with creases where they meet. The Density_Mode H₂O close-up is pixel-identical before and after on both paths. The task 21.5 live pass, re-run as `.check/cfui-23.1/live.mjs` with the noReload hook, passes on WebGPU (Metal) and on the Canvas fallback with no console errors (`live.out`, `hero-*.png`).

**Visible, comparable diffuse clouds (task 23.2; Req 31.7–31.11).**

- *Problem.* The global tone map 1 − e^(−D^0.7) (`splatShaders.js` `TONE_GAMMA`) maps a column density D to opacity. Sodium's 3s peaks at a column of ≈ 0.023 electrons/pm² (α ≈ 0.07) against fluorine's ≈ 4.59 (α ≈ 0.95), so sodium is barely there though it is physically the largest cloud. Measured peaks/opacities at `DEFAULT_EXPOSURE` 4500 (`.check/cfui-23.2/densityPeaks.out`): H 0.50/0.46, C 1.02/0.64, N 1.84/0.78, O 3.01/0.89, F 4.59/0.95, Na 0.023/0.07, Cl 1.21/0.68, Ar 1.70/0.77. The 90 %-enclosed column radius is ≈ 328 pm for sodium against ≈ 69 for fluorine, so the size difference is real and should show.
- *Change.* A per-atom display mapping that keeps the extent legible regardless of absolute peak: draw each atom's silhouette at the iso level of its own normalised column (so both sodium and fluorine reach their iso radius), the Density_Mode analogue of the task 21.5 per-lobe normalisation. Encode the absolute density in value or saturation by a log/asinh of the peak with an exposure floor, so a dense core still reads brighter without clipping a diffuse cloud to nothing (Req 31.9).
- *Size stays physical.* The silhouette iso radius follows the atom's fitted valence extent, so at one zoom sodium's cloud is visibly larger (Req 31.8). Valence mean radii from Slater's rules (`slaterRules.js` `meanRadius`, `.check/cfui-23.2/meanRadii.out`): H 79, C 81, N 68, O 58, F 51, Na 253, Cl 91, Ar 82 pm, so sodium is ≈ 5× fluorine.
- *Size reference (Req 31.10, optional, off by default).* A faint ring at the atom's ⟨r⟩ or r_max (`slaterRules.js` `peakRadius`), drawn by a Canvas_Renderer overlay pass. Illustrative r_max here: H 53, F 41, Na 217, Cl 78 pm; the relativistic SCF outer-shell maxima of Waber & Cromer (J. Chem. Phys. 42, 4116, 1965, https://doi.org/10.1063/1.1695904) are the reference these Slater values stand in for. Content rephrased for compliance.
- *Label (Req 31.11).* The illustrative label tooltip gains one line naming the mapping: each cloud is normalised to its own peak and brightness shows absolute density.

**Built (task 23.2).**

- *The mapping* (`splatDisplay.js`, tunables `DISPLAY`; TONE_WGSL is generated from it in `splatShaders.js`, and the Canvas fallback calls it in `splatGradient.js`). Each atom's column is divided by its own peak P, so n = 1 at its peak, and the summed n maps to opacity α(n) = top · T(n) · W(n):
  - T(n) = (1 − e^(−(4.8 n)^0.7)) / (1 − e^(−4.8^0.7)) is the old tone curve at fluorine's peak, so every atom keeps the profile fluorine had;
  - W(n) = smoothstep(0.02, 0.05, n) ends the cloud at its own iso level n = `edge` = 0.05, where α = 0.30;
  - top = 0.92.

  The absolute peak sets the colour's value, v(P) = 0.5 + 0.5 · min(1, asinh(P/0.2) / asinh(5/0.2)). This is a log-like compression with an exposure floor of 0.5, reaching 1 at P = 5 (just above fluorine). The drawn intensity over the background is v·α. At n = 0.05 every atom of n* ≥ 2 reaches 1.465 ⟨r⟩ (±0.2 %, C to Ar and Na), and H 1s reaches 1.30 ⟨r⟩ (`.check/cfui-23.2/densityPeaks.out`, the level sweep). That is why the edge sits at 0.05: there the iso radius ratio Na/F is 4.97 against the ⟨r⟩ ratio of 4.96. At 0.5 it would be 5.76.
- *Peaks and records* (`splatPeak.js`, `splatInstances.js` `display`, `splatDensity.js` `of`). A Density_Mode mixture is concentric isotropic Gaussians, so its column at b pm from the nucleus is Σ wᵢ/(2πσᵢ²)·κ(b²/σᵢ²), with κ the drawn windowed kernel. This column is independent of view and zoom. Its peak is found once per cached mixture by a 256-step scan and a 32-step refinement. It lies at the nucleus for H and off it for a shell: 23 pm for C and 107 pm for Na. The peak is sharp: it leaves out the anti-aliasing floor, the slab blur and the slab dim, so a defocused or out-of-slab atom still fades as before. An atom at a partial charge takes Σ w·peak over its two charge states. That equals the true peak when both states peak at one radius and is above it otherwise, so n ≤ 1.
  - With `display` (the renderer always sets it in Density_Mode), each atom's record amplitudes are × 1/P and its colour is × v(P).
  - A bond term of atoms a and b takes 1/P = fa/P_a + (1 − fa)/P_b and the values alike, weighted by the electrons each atom gave. The normalised density it moves therefore still integrates to 0: water's total normalised mass is the same with and without its two bond terms to 1e-4 (`splatDisplay.test.js`).
  - The WebGPU target and pass are unchanged (rgb = colour·v·n, a = n). The tone pass takes α(N) of the summed N and the density-weighted mean colour, so the value darkens the colour while the opacity follows the silhouette. Over `#050811` this matches an opacity of v·α, except that the background shows through by at most (1 − v)·α·17/255 less in its blue channel.
  - Without `display`, the records stay the physical column (Property 20 and the other tests).
  - *Canvas fallback compositing* (`splatCanvas.js`). The fallback maps each atom on its own, as before, and Density_Mode atoms now combine with `screen`, 1 − (1 − a)(1 − b) of the premultiplied colours and opacities. That is order-independent, and on an empty buffer an atom draws exactly as before. With `lighter`, the atoms add, and with every atom now near-opaque at its own peak, CH₄ and NH₃ blew out to cyan and white where clouds overlap (`gallery/density-canvas.png` against `gallery-canvas-screen/density-canvas.png`). `screen` saturates as WebGPU's mapping of the summed n does. It still brightens overlaps a little more than WebGPU, so each atom's disc shows inside a molecule, where WebGPU draws one merged silhouette. The bond terms come last and are still added with `lighter`, as increments over the atoms' column.
  - *Colour in molecules.* The WebGPU colour is the n-weighted mean, so a thin atom now tints its region as strongly as a dense one. Water's and methane's H clouds read as clearly as the O and C, with the H blue around a purple O or a green C, where the absolute weighting let the O and C colour dominate. This is a visual change for review at checkpoint 24.
- *Measured* (`displayTable.out`, the records at 0.6 px/pm):

  | Atom | P | v | Peak v·α (old α) | ⟨r⟩ pm | Visible r pm, WebGPU / Canvas | r / ⟨r⟩ |
  | --- | --- | --- | --- | --- | --- | --- |
  | H | 0.53 | 0.72 | 0.66 (0.47) | 79 | 103 / 103 | 1.30 |
  | C | 1.08 | 0.81 | 0.74 (0.65) | 81 | 119 / 118 | 1.46 |
  | N | 1.94 | 0.88 | 0.81 (0.80) | 68 | 99 / 98 | 1.46 |
  | O | 3.17 | 0.94 | 0.87 (0.89) | 58 | 85 / 84 | 1.46 |
  | F | 4.83 | 1.00 | 0.92 (0.95) | 51 | 75 / 73 | 1.47 |
  | Na | 0.024 | 0.52 | 0.47 (0.07) | 253 | 370 / 364 | 1.47 |
  | Cl | 1.28 | 0.83 | 0.76 (0.70) | 91 | 133 / 131 | 1.46 |
  | Ar | 1.79 | 0.87 | 0.80 (0.78) | 82 | 121 / 119 | 1.47 |

  So sodium's visible radius over fluorine's is 4.97 on both paths, against ⟨r⟩ 4.96. Its peak intensity went from 0.07 to 0.47, half of fluorine's 0.92. Ordered by P, the peak intensities rise strictly. Ions follow their states (`chargedValues.out`): Na at +0.9 is mostly its compact 2p⁶ core (v 1.00), Cl at −0.9 has v 0.83, and water's H at +0.4 has v 0.66.
- *Orbitals_Mode* (`splatLobes.js`, `splatLobeShaders.js`, `splatCanvasLobes.js`). The lobes were already normalised to their own peak (task 21.5), so their extent read at any density. Their fill shade is now × their atom's v, the same per-atom value as Density_Mode (`splatPeak.js` `atomValue`). The value is record field 32: `LOBE_FLOATS` went from 32 to 36, the WGSL struct `L` gained `i`, and the tint target's g is Σ w·shade·v. The Canvas fallback multiplies its fill colour by v. The rim, the glint and the silhouette are unchanged, so the lobe edges keep their contrast (task 23.3). Sodium's 3s draws at 0.52 of its former brightness, H 1s at 0.72, and C to F at 0.81–1.00.
- *Size_Reference* (`rendererSizeRing.js`, Req 31.10). A 1 px dashed ring, rgba(226, 232, 240, 0.55), sits at each drawn atom's ⟨r⟩ (`splatCharge.js` `cloudRadius` at its partial charge) × px per pm × its perspective scale. It fades × (1 − dim) outside the Focal_Slab, far-LOD dots get none, and a ring of 28 px or more is labelled in pm. It draws on #simCanvas after the atoms and under the Selection. It is off by default: `SimState.showSizeRings`, the "Size Rings ⟨r⟩" checkbox `#chkSizeRings` in #renderToggles, not persisted. Since the silhouette ends at 1.465 ⟨r⟩, the ring sits at 68 % of every n* ≥ 2 cloud's visible radius (77 % for H).
- *Label* (`orbital-label.js` `DISPLAY_NOTES`, Req 31.11). The tag's `title` (its tooltip) and its accessible name end with the mapping, generated from `DISPLAY` and `LOBE_STYLE.iso`. Density_Mode: each atom's cloud is scaled to its own peak and drawn out to 5 % of it, and its brightness shows its absolute density on a log scale, at least 50 %. Orbitals_Mode: each lobe is outlined at 50 % of its own peak, and its fill is brighter the denser its atom. The tag now takes the pointer (`pointer-events: auto`) so the tooltip shows; the perf harness only taps points where `elementFromPoint` is the canvas.
- *Live* (`.check/cfui-23.2/sizeRow.mjs` through the Orbital_Gallery helpers, with the noReload hook: H, C, N, O, F, Na, Cl, Ar in one row at 0.38 px/pm, `sizeRow-{before,after,after-rings}-{webgpu,canvas}-{density,orbitals}.png`, composed into `sizeRow-before-after-{webgpu,canvas}.png`). Measured from the cloud canvas, straight up from each nucleus:
  - Density_Mode: sodium's peak contrast over fluorine's went from 0.06 to 0.40 on WebGPU and from 0.05 to 0.41 on the Canvas fallback. Its visible radius (≥ 3 levels) over fluorine's went from 2.61 to 4.78 and from 2.59 to 4.60.
  - Orbitals_Mode: sodium's peak contrast went from 0.88 to 0.66 of fluorine's on WebGPU, at the same size.
  - No console errors.
- *Perf* (`.check/cfui-23.2/simFps-*.out`, `threshold.out`, `buildTime.out`).
  - The default run meets every budget except the accepted Trap-drawn tail (2 frames).
  - WebGPU in Orbitals_Mode, the default (second run): knallgas_3d runs at 60.0 fps with a draw p50 of 3.9 ms and water_liquid at 60.1 fps with 8.1 ms. Only the Trap-drawn tail fails. The first run also failed max-speed isolation, at 87 → 140 steps/s, with its unloaded baseline low; that row has failed now and then since task 15.2.
  - WebGPU in Density_Mode (`densityMode.mjs` preloads `ui.view`; `densityProbe.out` confirms the mode): 60.0 fps at both sizes, with a draw p50 of 3.1 ms (192 atoms) and 6.0 ms (384), against 3.8 and 6.7 ms in task 21.4. That run's max-speed isolation also failed (168 → 131 steps/s).
  - The record build is unchanged: 1.8 ms at 192 atoms and 3.9–4.6 ms at 384.
  - Canvas fallback per draw, with the final `screen` compositing (`threshold-screen.out`; `threshold.out` is the same build with `lighter`): Density_Mode got cheaper because the edge window ends each gradient sooner. water_cluster dropped from 3.5 to 1.8 ms, h2_cl2 from 9.2 to 4.2, knallgas_3d from 6.2 to 5.8 and water_liquid from 26.2 to 14.4. Orbitals_Mode is unchanged: 2.9, 9.7, 8.1 and 18.5 ms. `CANVAS_SPLAT_MAX_ATOMS` stays 64, because Orbitals_Mode at 128 atoms is still over budget.
- *Test runner.* `scripts/lib/findTests.js` skips `.check/`, so `node scripts/test.js node` no longer runs the test copies kept under `.check/cfui-22/`.

**Contrast and colour for attention (task 23.3; Req 31.12–31.14).**

- *Palette.* Keep Okabe–Ito orange (+) and sky blue (−) (`splatCharge.js` `phaseColour`), distinct under protanopia, deuteranopia and tritanopia (Okabe & Ito 2008), cross-checked with the Machado–Oliveira–Fernandes CVD simulation model (IEEE TVCG 15(6), 1291–1298, 2009, https://doi.org/10.1109/TVCG.2009.113). The two hues differ, but their luminances are close, so add a luminance separation between the phases rather than relying on hue alone (Req 31.12). Content rephrased for compliance.
- *Overlap cue (Req 31.13).* Where + and − overlap, do not average to a mixed tint: the lobe-serial `max` union already keeps the brighter phase, so add a second cue on the − phase — a distinct outline, optionally hatched — so a − region behind a + region still reads as −. On WebGPU this extends the lobe `rim`, coloured by the phase; on the Canvas fallback it is the per-part iso stroke of task 21.5 drawn as a dash or hatch for −.
- *Edge contrast (Req 31.14).* Size the rim and pick the edge colour so each lobe's iso edge holds ≥ 3:1 luminance contrast against the `#050811` canvas background (WCAG 2.1 SC 1.4.11 threshold for meaningful graphics, https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast.html). The background relative luminance is ≈ 0.0025, and the WCAG ratio is (L₁ + 0.05)/(L₂ + 0.05), so a 3:1 edge needs an edge luminance ≥ 0.108 (the ≳ 0.011 first written here left out the 0.05 terms); a unit check computes the ratio from the drawn edge colour (`splatLobeStyle.js`).

**Built (task 23.3).**

- *Palette* (`splatCharge.js` `PHASE_PLUS`, `PHASE_MINUS`, `PHASE_TARGETS`; colour science in `splatPalette.js`, `.check/cfui-23.3/palette.out` for the candidates). The two Okabe–Ito phase colours had almost the same relative luminance: orange 0.416 and sky blue 0.405, a ratio of 1.02:1. Under the Machado 2009 simulations (severity 1, on linear RGB) the ratio was 1.03–1.22:1. The phases keep the Okabe–Ito hues, but their lightness now differs. + is amber (247, 190, 30), luminance 0.567, hue 44°. − is a deep blue (30, 136, 229), luminance 0.235, hue 208°, between the Okabe–Ito sky blue and blue. The + phase is the lighter one because it carries the s shells, the σ lobes and H 1s, so most of a molecule stays bright.

  | Vision | Luminance ratio + : − | CIE76 ΔE |
  | --- | --- | --- |
  | normal | 2.16 | 135 |
  | protanopia | 1.73 | 131 |
  | deuteranopia | 2.50 | 138 |
  | tritanopia | 1.79 | 71 |

  A yellower + holds its luminance for protans, who see orange darker. That is why the ratio stays ≥ 1.73 in every row. The Okabe–Ito blue (0, 114, 178) gives a larger ratio (3.05 against amber), but its body on the dark background is only 2.06:1 lit and 1.28:1 on the shaded side, so the chosen blue trades some separation for a visible − body (2.60:1 lit).
- *Charge tint, subtle and luminance-safe.* `PHASE_TINT_MAX` stays 0.25. Each phase now tints toward its own copies of RICH and POOR, moved in linear light to that phase's luminance (`matchLuminance`): + toward (185, 195, 255) and (255, 179, 174), − toward (87, 124, 255) and (249, 62, 0). The tint then shifts the hue and leaves the phases' luminance apart. Mixing toward the raw RICH and POOR, the worst ratio at |q| = 1 fell to 1.38:1. With the matched targets it is ≥ 1.72:1 and ΔE ≥ 66 at every q, normal or simulated. At |q| = 1 a phase moves 7–23 ΔE from its base and keeps its hue family. The WebGPU tone pass tints toward the same per-phase targets.
- *The phase-tie rule, both paths* (`splatLobeStyle.js` `ownsBody`, `ownKeep` 0.5; `splatLobeShaders.js`, `splatLobeTone.js`, `splatGpuInit.js`, `splatGpuLobes.js`; `splatCanvasLobes.js`). Inside the iso line of a − part of keep ≥ 0.5, only the − phase draws: its fill, its own shade, glint and tint, and its double rim. A + rim there is hidden. Elsewhere the phase of the larger fill draws, as before. Depth could not settle this tie, because a side-on p lobe and the s shell over it share the nucleus's depth. The − phase therefore wins it deliberately: on WebGPU the per-pixel max had let the denser 2s or 3s shell (n₀ = 1 over the p lobes) cover all but a cap of the − lobe. On the CPU reference of both paths, a lone C, O and Cl now draw the − phase over ≥ 99 % of each − p lobe's silhouette. The larger fill alone draws it over 49 %, 48 % and 23 % (`splatLobeTone.test.js`, `.check/cfui-23.3/toneProbe.out`). A − part that is mostly out of focus (keep < 0.5) does not own its body, so it cannot cover a lobe in focus. Owning is binary per part, so such a lobe switches at keep 0.5 as the slab moves.
  - *WebGPU.* The lobe pass gains a third target, `minus` (rgba16float, blend `max`), written only by owning − parts: how far inside the iso line (the edge smoothstep, 0.5 on the line), shade × value, glint, and τ + 1. The `lobe` target now holds the + rim in b and the − rim in a, so each rim keeps its own phase colour. The tone pass sets own = smoothstep(0.35, 0.65, minus.r). The colour and opacity there come from the − part, and the + rim is multiplied by (1 − own). The − rim is drawn last.
  - *Canvas fallback.* Its order draws the same rule. The halos go into the buffer first, with the bodies of − parts that do not own theirs. Then every + body's iso polygon is cut out (`destination-out`), so a − halo leaves no blue under a + body, and the + bodies are drawn. After the buffer is drawn onto the canvas, the + rims are stroked. Then the owning − bodies' polygons are cut out of the canvas at full resolution, the − buffer is drawn in, and the − rims are stroked. Before this change the − buffer was drawn source-over at 0.6–0.82 opacity onto the orange, which gave a grey-teal − lobe.
  - *Agreement.* On lone C, O and Cl the two paths' − regions overlap with an IoU of 0.989–0.999 (CPU reference). Live, at 1.25 px/pm, the blue-family pixels on WebGPU and on the Canvas fallback are C 5 584 / 5 599, O 5 726 / 5 800, Cl 15 517 / 15 527 and N₂ 7 860 / 7 874. Before the change the counts were 2 723 / 3 731, 2 832 / 4 337, 3 889 / 10 237 and 7 031 / 6 692 (`closeups-{before,after}.out`).
- *No mixed tint.* Every body pixel of the CPU reference draws one phase's hue: 100 % of the C, O and Cl body pixels clear of the rims and of the 1 px ownership edge lie within 12° of their phase's hue. In the live close-ups, pixels whose hue lies in neither family dropped from 1 315 (C), 503 (O) and 3 790 (Cl) on the Canvas fallback to 26, 70 and 108, all on anti-aliased edges. The pink of task 23.1 is gone. Only the faint glow outside every body (fill below 2 × `glow`, `HALO_BLEND`) still blends the two phases, by their fills on WebGPU and by `lighten`'s per-channel max on the Canvas fallback. On WebGPU this replaces a hard straight phase edge in the glow, which the darker − made visible as a dark wedge.
- *Second cue: a double rim on −* (`splatLobeStyle.js` `rimGap` 3.5 px, `rimGapFrac` 0.3, `lobeRimMinus`, `rimGapPx`). The − outline is two lines: the rim on the iso line and a second one `rimGap` px inside it, at most 0.3 × the part's minor screen σ, so on a small far lobe they merge into one heavier line. On WebGPU the inner line sits at signed distance (n − iso)/|∇n| = gap. On the Canvas fallback it is the iso polygon moved inward along its vertex normals (`splatCanvasLobeShape.js` `inset`). It is a shape cue, so it reads without colour. The inner line over the − body contrasts 2.59:1 with the body.
- *Edge contrast.* `rim` rose from 0.55 to 0.65. The faintest edge either path draws is the rim's peak over nothing: the Canvas stroke's outer half, or the WebGPU rim just outside the fill (`edgeColour`). On the WebGPU iso line the rim lies over half the fill, on the dark side of the dimmest atom (value 0.5). Against #050811 the minimum over both phases, q ∈ [−1.5, 1.5] and the four vision types is 4.38:1. For untinted colours under normal vision it is 6.49:1 (+) and 4.68:1 (−) bare, and 7.39:1 and 5.30:1 on the WebGPU iso line. An out-of-focus lobe's rim still fades with its blur.
- *Canvas Density_Mode compositing* (`splatCanvas.js`). Atoms now combine with `lighten` instead of `screen`. The opacity is the same union 1 − (1 − a)(1 − b). The colour is the per-channel max, so it stays between the atoms' own colours, where `screen` whitened the overlaps. Modelled on the CPU against the WebGPU mapping of the summed column (`.check/cfui-23.3/densityComposite.out`, 520 px at 1.25 px/pm):

  | Molecule | Mean ΔE, screen → lighten | 95th percentile | Mean excess luminance (×255) |
  | --- | --- | --- | --- |
  | H₂O | 5.77 → 3.44 | 20.7 → 8.4 | 6.2 → 0.9 |
  | NH₃ | 9.92 → 6.95 | 28.0 → 14.6 | 12.1 → 2.2 |
  | CH₄ | 10.35 → 4.83 | 26.5 → 12.9 | 20.1 → 4.1 |
  | HF | 4.33 → 4.56 | 15.1 → 17.2 | 5.5 → 3.7 |
  | N₂ | 4.78 → 4.08 | 13.5 → 7.2 | 3.8 → 0.0 |

  HF is slightly worse in mean ΔE. Live, the brightest pixel of the Canvas close-ups fell from 148 to 104 (H₂O), 180 to 121 (CH₄) and 184 to 171 (HF), against 92, 106 and 159 on WebGPU (`closeups-density-before-after.png`). Each atom's disc still shows faintly inside a molecule. That comes from the per-atom window, which a 2D canvas cannot apply to the summed column. The WebGPU Density_Mode close-ups are byte-identical before and after.
- *Perf* (`.check/cfui-23.3/simFps-*.out`, `threshold.out`).
  - Default run: every budget passes except the accepted Trap-drawn tail (2 frames).
  - WebGPU: knallgas_3d at 60.0 and 60.2 fps (draw p50 3.7 and 3.8 ms; 3.9 ms in task 23.2), water_liquid at 60.1 and 60.0 fps (8.2 and 8.4 ms; 8.1 ms). Besides the Trap-drawn tail, max-speed isolation failed both runs, at 108 → 85 and 142 → 151 steps/s (unloaded baseline low, loaded faster in the second). That row has failed now and then since task 15.2. The 1× row passes.
  - Canvas fallback per draw in Orbitals_Mode, with the extra cut and owned − passes: water_cluster 3.22 ms (2.94 in task 23.2), argon_cluster 1.57 (1.39), h2_cl2 11.33 (9.69), knallgas_3d 8.92 (8.13). Density_Mode with `lighten`: 1.85, 0.94, 4.52 and 4.00 ms. `CANVAS_SPLAT_MAX_ATOMS` stays 64.
- *Close-ups, gallery, live.* `.check/cfui-23.3/closeups-before-after.png` (C, O, Cl, N₂, H₂O, HF; WebGPU and Canvas fallback, before and after) and `closeups-density-before-after.png` (H₂O, CH₄, HF), from `closeups.mjs` with the noReload hook. The Orbital_Gallery is regenerated in `.check/cfui-23.3/gallery/`. The task 23.1 live pass, re-run as `.check/cfui-23.3/live.mjs`, passes on WebGPU (Metal) and on the Canvas fallback with no console errors (`live.out`, `hero-*.png`).

**Positions, labels, and orientation (task 23.4; Req 31.15–31.19).**

- *Nucleus markers (Req 31.15).* `rendererAtoms.js`/`rendererAtomPass.js` draw a small crisp dot or crosshair (2–3 px) at each nucleus on #simCanvas above the cloud canvas, with the `TEXT_OUTLINE` casing so it reads on orange, sky blue, or dark. This is the position cue that replaces the core disc dropped in task 21.5 while the clouds draw.
- *Element labels (Req 31.16).* `rendererAtomLabels.js` keeps the symbol legible at every zoom; where a label would sit on a dense cloud it offsets the label radially and draws a short leader line back to the atom (a per-atom offset + line, no global label-layout solver).
- *Per-lobe labels (Req 31.17).* At or above a close-zoom threshold, and only for the selected atom, draw a label per lobe in Orbitals_Mode and Combined_Mode ("lone pair", "σ O–H", "π") from the hybrid roles already computed (`splatHybrid.js` `lobeParts`: `sigmaN`, `loneN`, `piN`; the σ partner element from the Snapshot bond list). Toggled with the existing Molecule Names checkbox or a new "Orbital labels" toggle in #renderToggles.
- *Orientation gizmo (Req 31.18).* A small corner widget drawing the camera x/y/z axes, shown only in the 3D (`persp`) view, as a Canvas overlay or a tiny component beside the focal-depth gauge. The view has no camera rotation today (W = identity, §11), so the axes are fixed; the gizmo still orients a user who has panned and zoomed and shows the z-into-screen convention.
- *Selected-atom axis hint (Req 31.19).* For the selected atom in Orbitals_Mode or Combined_Mode, draw the dominant lobe's principal axis (the hybrid or p direction from `splatHybridFrame.js` `lobeDirections`) or the nodal plane of a p/π lobe as a faint line or disc, so the orientation of the textbook orbital is explicit on the atom the user picked.

**Built (task 23.4).**

- *Draw order over the clouds* (`renderer.js`). The atom pass draws nothing for an atom over a cloud (`drawAtom` returns `'symbol'` before any canvas call). Then come the Size_Reference rings and the Transition_Pair dashes. The cloud pass follows (`rendererCloudLabels.js` `drawCloudOverlay`): the selected atom's axis hints, the Nucleus_Markers, then every label laid out together with its leader lines. After it come the Selection, the molecule names, the Orientation_Gizmo (3D only), the Tethers and the aim. So the Selection ring, the Tethers and the aim stay on top. The molecule pills are laid out before the cloud pass (`rendererLabels.js` `moleculePills`) and drawn later, and the cloud pass treats their boxes as obstacles.
- *Nucleus_Marker* (`rendererMarkers.js`, Req 31.15). The marker is a slate-50 core of radius 1.6 px inside a 1.5 px casing in `TEXT_OUTLINE` (rgba(5, 8, 17, 0.85)), 6.2 px across at every zoom. It sits at the projected nucleus (`_sx`, `_sy`), where the cloud is centred. Over the clouds there is no depth parallax, so the selected atom's ring is centred on the marker too (`selectionRings(…, flat)`); with the clouds off the ring keeps its parallax. The in-focus markers draw as one casing path and one core path. An atom outside the Focal_Slab draws its marker × (1 − dim), and none below 0.08. The casing borders whatever lies under the marker, and the core borders the casing. Over a dark colour the core stands out (19.1:1 on #050811); over a bright one the casing does (9.1:1 on the + amber, where the core alone gives 1.6:1). The worst colour under the marker is the mid grey where the two meet: grey 122 gives 4.10:1, and core against casing is 13.1:1 or more. `rendererMarkers.test.js` checks ≥ 3:1 over the background, both phase colours at q from −1.5 to 1.5, their rims (`edgeColour` and the rim-lit colour), every element's cloud colour at q = −1, 0 and 1, and all 256 greys. Live, from screenshots of the composite about the selected nucleus, the marker edge reads 4.11–6.83:1 against the cloud around it and the core 15.97:1 or more against its casing (`.check/cfui-23.4/live.json`).
- *Element labels* (`rendererCloudLabels.js`, `rendererLabelSides.js`, `rendererLabelLayout.js`, `rendererCloudLabelDraw.js`; Req 31.16). The symbol and charge make one outlined box in JetBrains Mono, with the charge raised beside the symbol. The symbol font is 12 px × `atomScale(zoom)`^0.3, clamped to 11–16 px, and the charge is 2 px smaller. The box sits LABEL_GAP = 6.8 px from its nucleus, clear of the marker's box on a diagonal. It points to the middle of the widest free run of 16 sectors around the nucleus, where each bond and each drawn lobe (from the previous frame's lobe list) marks its sector and the two beside it. With none it goes to the upper right. Placement is greedy, in priority order: the selected atom, its lobe labels, the other atoms front to back and heavier first, then the bonds' Δχ labels. Each label takes the first slot that hits no marker, pill, gizmo or earlier label and lies inside the canvas. The slots are its preferred direction and seven more at 45° steps, at 0, 10, 20 and 30 px beyond the gap, up to 40 px (`LAYOUT.maxLeader`). Past 6 px (`leaderMin`) a leader line runs from just outside the marker to the nearest point of the box. A label with no free slot is left out. That happens only in dense views, such as water_liquid's whole box in 2D: 274 of 384 labels drawn, 110 left out, against all of them overlapping before. Placed boxes go into a 32 px grid, so the pass costs O(labels). Over the clouds the Δχ labels of the bond pass (`rendererBonds.js` `lastDipoleLabels`) join the layout, outlined. Live they had overprinted the σ labels.
- *Per-lobe label list* (`splatLobeList.js`, Req 31.17). `buildLobeInstances` appends one entry per lobe that drew a part, so the WebGPU path and the Canvas fallback list the same lobes. An entry holds the atom and partner ids and Z, the lobe key, the screen anchor (the moment centre of its + part, else its − part), the nucleus on screen, px per pm, the anchor's depth offset and the keep. The renderer publishes the list it drew (`publishLobes`; null in Density_Mode), and `drawnLobes(atomId)` decodes it with kind and label: `sigmaN` "σ O–H" (the partner from the Snapshot bond list), `loneN` "lone pair", `radicalN` "radical", `piN` "π", a plain orbital ("2p", "1s", "3s") and `shell` "closed shell". An anchor within 3 px (or 0.15 σ) of its nucleus is *centred*: an s orbital, a shell, or a lobe seen end on. Its anchor moves 0.71 σ to the upper left, and it has no axis. The list is in floats and reused per frame. #simCanvas draws before the clouds in a page frame, so the overlay reads the previous frame's list and re-anchors it on the atom's current nucleus and px per pm.
- *Per-lobe labels* (`rendererLobeHints.js`). The toggle is a new "Orbital Labels" checkbox, `#chkLobeLabels` in #renderToggles (`SimState.showLobeLabels`, on by default, not persisted). It is not tied to Molecule Names, because turning off the molecule pills to clear a dense scene should not hide the lobe names. The labels draw for the selected atom only, in any Cloud_Mode other than Density (so Combined_Mode is ready), at or above `LOBE_LABEL_MIN_PPM` = 0.8 drawn px per pm at that atom. Each sits centred on its lobe's anchor, else outward with a leader. Lobes of one label whose anchors fall within 6 px share one label, so water seen face on reads "lone pair ×2". Live counts: water O "σ O–H" ×2 and "lone pair" ×2; NH₃ N "σ N–H" ×3 and "lone pair"; N₂ N "σ N–N", "π" ×2 and "lone pair"; the Cl⁻ of NaCl (q = −1) "closed shell"; none at 0.45 px/pm.
- *Axis hint* (`rendererLobeHints.js`, Req 31.19). This draws for the selected atom whenever its lobes are listed, at any zoom. A lobe's axis is its anchor's offset from the nucleus, (x − nx, y − ny) px on screen and dz in depth. A faint line (1 px, rgba(241, 245, 249, 0.5), over a 2.5 px casing at half opacity) runs through the nucleus from −0.6 to +2 × the offset, or ±2 × for a p orbital. A p orbital (π or plain p) also gets its nodal plane's trace: a dashed segment ⟂ the axis's projection, out to 2 × the 3D offset, at an opacity × the axis's in-plane share, so a p axis seen end on draws neither line. Centred lobes draw none, so a closed shell has no hint.
- *Orientation_Gizmo* (`rendererGizmo.js`, Req 31.18). It is canvas-drawn on #simCanvas in the 3D view only, in the lower-left corner (centre 45 px from the left and 101 px above the bottom). That is above the bottom panel bars and below the focal-depth gauge. It has a 31 px disc in the gauge's colours (rgba(2, 6, 23, 0.72), rim rgba(51, 65, 85, 0.7)) and 18 px axes: x red, y green, z blue. With no Camera rotation, +x points right and +y down. +z points out of the screen, toward the viewer (`perspScale` grows with z), so it draws end on as ⊙; an axis pointing away would draw ⊗. The text above says "z-into-screen", but the renderer's convention is z toward the viewer. `gizmoAxes(xf.rot)` turns the axes by a row-major world → camera rotation when the view carries one, and sorts them back to front, so the widget follows a Camera rotation once there is one. Its box is an obstacle for the labels.
- *Clouds off is unchanged* (`.check/cfui-23.4/hash2d.mjs`, `hash2d-before.out`, `hash2d-after.out`). The check hashes every 2D-context call of `renderSimulation` on real kernel Snapshots: hf_water, knallgas, water_liquid, knallgas_3d, mol_nacl and n2_h2, each in four views. With the clouds off, every 2D view is byte-identical before and after. The 3D view's log is the old log with one inserted block of 52 calls, the gizmo (texts x, y, z). The before hashes also match task 21.5's.
- *Tests.* `rendererLabelLayout.test.js`: dense seeded scenes of 60, 180 and 400 labels have no overlaps, cover no obstacle, stay inside the canvas, and keep every leader ≤ 40 px. It also covers the preferred side, centring, a cage that leaves a label out, and the sector masks. `rendererMarkers.test.js`: the contrast sweep and the marker points. `splatLobeList.test.js`: H₂O lists 2 σ O–H (each toward its H), 2 lone pairs and a 1s per H; each N of N₂ lists σ N–N, 2 π (with nodal planes) and a lone pair; both paths list the same lobes; and the published list is what the overlay reads. `rendererCloudLabels.test.js`, through `renderSimulation`, checks the following. A marker is drawn at every nucleus, under the labels, with the ring on top and centred on it. In a dense scene of 54 waters, no two labels overlap, none lies under a molecule pill, and every leader is within the limit. A selected O at close zoom gets per-lobe labels and 4 axis hints, which the toggle, a far zoom and Density_Mode turn off (the toggle hides the labels, not the hints). The gizmo axes turn with a rotation and draw in 3D only, with the clouds on or off. `rendererAtoms.test.js` and `orbital-layer.test.js` follow the labels into the cloud pass.
- *Perf* (`.check/cfui-23.4/simFps-*.out`, `overlayCost.out`).
  - Default run, second pass: every budget passes except the accepted Trap-drawn tail (2 frames). The first pass also failed max-speed isolation (5.3 %), the row that has failed now and then since task 15.2. Above 64 atoms without WebGPU the clouds are off, so these scenes do not run the cloud pass.
  - WebGPU: knallgas_3d runs at 60.0 fps with a draw p50 of 4.3 ms (3.7–3.8 ms in task 23.3), and water_liquid at 60.0 fps with 9.6 ms (8.2–8.4 ms). Only the Trap-drawn tail fails (1.5 frames).
  - The cloud pass on a no-op context: water_liquid 2.2 ms in 2D (whole box, 110 labels left out) and 0.8 ms in 3D; knallgas_3d 0.3 and 0.1 ms.
- *Live* (`.check/cfui-23.4/live.mjs` with the noReload hook, `live.out`, `live.json`). The pass covers mol_h2o, mol_nh3, n2_h2, water_cluster and mol_nacl, in 2D and 3D, at 1.4 and 0.45 px/pm, on WebGPU (Metal) and on the Canvas fallback. n2_h2 has 128 atoms, so without WebGPU it draws with the Canvas_Renderer and no clouds. Screenshots are `{metal,nogpu}-<scene>-{2d,3d}-{close,medium}.png`, plus a Density_Mode close-up. A tap on the O's marker selects it. Every drawn nucleus has a marker, and labels never overlap. The lobe labels and hints are as listed above. The gizmo draws in 3D only. There are no console errors.
- *Orbital_Gallery* (`.check/cfui-23.4/gallery/`). It shows the cloud canvas only, and it is pixel-identical to task 23.3's apart from the timestamp in each sheet's caption (`sheetDiff.out`).

**Combined view and the default (task 23.5; Req 31.20–31.26).**

- *The mode.* A third Cloud_Mode `combined` draws the Density_Mode promolecule as a soft translucent backdrop (its existing additive density pass and tone map at a reduced opacity) and the Orbitals_Mode teardrop lobe silhouettes with outlines on top. On WebGPU the Density target composites first, then the lobe target; on the Canvas fallback the density sprites then the lobe sprites. Both passes already exist (§23); `combined` runs them in order, so no new kernel or fit data (Req 31.20).
- *Default and accepted set.* `CLOUD_MODES` (`splatCloudMode.js`) grows to `['density', 'orbitals', 'combined']` and `DEFAULT_CLOUD_MODE` becomes `'combined'` (Req 31.21, changing Req 30.14). `cloudModeOf` restores any other stored value to the default (Req 31.22, 31.23). `VIEW_DEFAULTS`/`viewRecord` (`sandboxViewPersist.js`) already carry `cloudMode`; only the default and the accepted set change, and an existing `'orbitals'` or `'density'` record is kept.
- *Controls (Req 31.24, 31.25).* The drawer radio group `#cloudModeSwitch` (`src/index.html`) gains a third "Combined" radio. The Toolbar `clouds` action (`toolbarItems.js`) becomes a 3-way cycle: `toggleCloudMode` is replaced by `cycleCloudMode` (`sandboxCloudMode.js`) stepping Combined → Orbitals → Density → Combined, the button face showing the mode drawn with a third `clouds-combined` icon (Lucide `layers-2`, distinct from the `focal-depth` `layers`) and an accessible name "Cloud mode: Combined (switch to Orbitals)", etc. Re-measure the Toolbar fit; a third face does not change the row width (§22).
- *Label (Req 31.26).* `orbital-label` gains a `combined` text ("Orbitals + density: illustrative (classical kernel)") and detail; `LABEL_TEXTS`/`labelMode` extend, and `drawLayer`/`draw` point the label at the mode drawn.

**Built (task 23.5).**

- *Modes* (`splatCloudMode.js`). `CLOUD_MODES` is `['density', 'orbitals', 'combined']`, `DEFAULT_CLOUD_MODE` is `'combined'`, and `CLOUD_CYCLE` with `nextCloudMode` gives the Toolbar order Combined → Orbitals → Density. A mixture set is what one pass draws (`mixtureModeOf`: 'density', else 'orbitals', the mixtures' default as before), so `buildInstances` and `buildAtomMixture` never see 'combined'. `cloudModeOf` and `viewRecord` are unchanged in shape: a stored 'orbitals' or 'density' is kept, and an absent or unknown value, or a fresh boot, gives Combined.
- *Backdrop* (`splatBackdrop.js` `BACKDROP`: `alpha` 0.22, `desat` 0.6). The backdrop is the Density_Mode records (with `display`), their colours moved 60 % of the way to their Rec. 709 grey (`backdropRecords`), drawn at 0.22 × the Density_Mode silhouette. Its opacity therefore stays at most 0.22, under the lobe body's `fill` of 0.6. The opacity was chosen by sweeping it against the lobe-edge contrast over the brightest backdrop pixel (`.check/cfui-23.5/backdropSweep.out`): every element at full value, both phases, q from −1.5 to 1.5, the four vision types, both paths' edges. The worst pair is the − rim over a sulfur backdrop under deuteranopia: 3.54:1 at 0.2 and 3.13:1 at 0.25. `splatBackdrop.test.js` checks ≥ 3:1 at 0.22.
- *Both paths, two layers.* WebGPU (`splatGpu.js` kind `'combined'`, `splatGpuInit.js` `backdropPipe`) encodes the lobe pass and its tone onto the canvas, then the density splat pass and `BACKDROP_TONE_WGSL` (the Density_Mode tone at 0.22, `splatShaders.js` `toneWgsl`) with a premultiplied "under" blend (one − dst α, one). The Canvas fallback (`splatCanvas.js`) draws the lobes as in Orbitals_Mode, then the density into the cloud buffer and that at 0.22 with `destination-over`. Drawing the backdrop under the lobes gives the same picture as drawing it first. It also keeps the backdrop under the owning − bodies, whose cut-outs (`destination-out`, task 23.3) would otherwise erase it. The Density_Mode records moved to `splatCanvasDensity.js` to keep `splatCanvas.js` under 150 lines. The regenerated Orbitals and Density sheets of the Orbital_Gallery match task 23.4's except for the caption timestamp (`.check/cfui-23.5/sheetDiff.out`), so those two modes are unchanged on both paths. `draw` returns the lobe parts plus the density records in Combined_Mode, and it publishes the lobe list, so the task 23.4 lobe labels, markers and axis hints draw as in Orbitals_Mode.
- *Controls and label.* The drawer has a third "Combined" radio, checked in the shipped HTML. The `clouds` button calls `cycleCloudMode` (`sandboxCloudMode.js`; `toggleCloudMode` is gone). Its faces are `CLOUD_ICONS` and `CLOUD_LABELS` (`toolbarItems.js`): `clouds-combined` (Lucide `layers-2` since task 23.6; it was `layers`, the glyph `focal-depth` uses), "Cloud mode: Combined (switch to Orbitals)", "… Orbitals (switch to Density)" and "… Density (switch to Combined)". `<orbital-label>` defaults to Combined. Its tooltip states the backdrop's 22 % opacity and 60 % greying with the lobe mapping. The Toolbar fit is unchanged: one 982 px row at 1024 px with developer and autohide in the overflow, and a 752 px row at 768 px with clouds in the overflow.
- *Perf* (`.check/cfui-23.5/simFps-*.out`, `modeProbe.out`, `threshold.out`). The default run passes every budget except the accepted Trap-drawn tail (2 frames); without WebGPU the reference scenes are above 64 atoms and draw no clouds. On WebGPU in Combined_Mode, the default, knallgas_3d runs at 59.9 and 60.0 fps (draw p50 5.1 and 4.9 ms; 4.3 ms in Orbitals_Mode, task 23.4) and water_liquid at 59.6 and 60.0 fps (11.1 and 10.7 ms; 9.6 ms). The first run also failed max-speed isolation at 6.1 % (127.9 → 120.1 steps/s, a low unloaded baseline), the row that has failed now and then since task 15.2. The second run passed it at 4.8 % and failed only the Trap-drawn tail. No LOD was needed. On the Canvas fallback, Combined_Mode takes 4.83 ms per draw on water_cluster (45 atoms, 59.5 fps) and 2.54 ms on argon_cluster (64), against 3.09 and 1.68 ms in Orbitals_Mode. At 128 atoms (h2_cl2) it takes 15.3 ms (28 fps). `CANVAS_SPLAT_MAX_ATOMS` stays 64.
- *Live* (`.check/cfui-23.5/live.mjs` with the noReload hook, `live.out` and `live-run2.out`, WebGPU on Metal and the Canvas fallback). Checked on both renderers:
  - a fresh boot draws Combined;
  - the three radios and the toolbar cycle set and mirror the mode, the label follows, and each mode survives a reload;
  - mol_h2o draws 28 records in Combined, 10 in Orbitals plus 18 in Density;
  - with the other layers hidden, the backdrop shows on about 19 000 px that are bare in Orbitals_Mode, at most 20–22 levels over the background;
  - a selected O at 1.4 px/pm in Combined gets "σ O–H" ×2, "lone pair" ×2, 4 axis hints and 3 markers;
  - tap, the Force_Hand grab and the Slingshot aim still work;
  - no console errors.

  The hero shots (`hero-{metal,nogpu}-{combined,orbitals,density}-{mol_h2o,mol_nh3,mol_nacl,water_cluster,n2_h2}.png`) cover the three modes. n2_h2 has 128 atoms, so without WebGPU it draws with the Canvas_Renderer and no clouds. The Orbital_Gallery is regenerated in `.check/cfui-23.5/gallery/`, still with two modes until task 23.6.

**Orbital_Gallery update (task 23.6; Req 31.27, 31.28).**

- `scripts/diag/orbitalGallerySubjects.js` `MODES` grows to the three Cloud_Modes, so the sheet (`orbitalGalleryLayout.js`, `orbitalGallery.js`) renders Orbitals, Density, and Combined.
- Add a size-comparison row: the single atoms H, C, N, O, F, Na, Cl, Ar drawn at one shared zoom in one row (a `sizeRow` beside `sheetRows`), so sodium's 3s cloud sits beside fluorine's for a direct size read. Regenerate the sheets into `.check/` for the checkpoint 24 review.

**Built (task 23.6).**

- *Modes.* `MODES` is `CLOUD_CYCLE` (`splatCloudMode.js`): Combined (titled "Combined_Mode (default)"), Orbitals, Density, so each renderer writes `combined-`, `orbitals-` and `density-<renderer>.png`.
- *Size row* (`orbitalGallerySize.js`, `orbitalGalleryLayout.js` `sizeRow`). The eight atoms are injected as one subject along x through the box centre. Each has a slot of 1.5 × its neutral ⟨r⟩ (`cloudRadius`) on either side, 40 pm from the next; the Density_Mode silhouette ends at 1.465 ⟨r⟩. At 0.38 px/pm, the zoom of the task 23.2 check, the 2571 pm row is a 1001 × 300 px tile. It is drawn in every Cloud_Mode twice: with only the cloud canvas, and with `showSizeRings` on and #simCanvas shown (the rings at ⟨r⟩ with their pm labels, the grid, the Nucleus_Markers and the element labels). The two tiles sit side by side in a strip row under the four square rows (`sheetLayout` `strip`), captioned at each atom.
- *Deterministic.* The sheet titles no longer carry the run time (it stays in `index.html` and `gallery.json`). Two runs gave byte-identical tiles and sheets: 204 tiles and 6 sheets (`.check/cfui-23.6/determinism.out`, against `.check/cfui-23.6/gallery-run2/`).
- The `clouds-combined` Toolbar face is Lucide `layers-2`, so it no longer shares `layers` with the `focal-depth` gauge.

The iso level, rim width, key-light direction, and the backdrop opacity are visual choices, so task 23 leaves the final tuning for the maintainer's review at checkpoint 24, next to the regenerated Orbital_Gallery.

### 25. Textbook lobe style (Phase 2 follow-up, task 25; Req 32)

The checkpoint 24 round adds a second Lobe_Style the user chooses between. It is a renderer-and-data change on top of task 23; no kernel file changes, so checkpoint 18 (the final checkpoint) still finds the Golden_Test, the start-of-feature hashes, and parity byte-identical.

**Why two shapes (the §24 task 23.1 finding).** Task 23.1 drew each lobe from its full fitted |ψ|² mixture and found the silhouette is an egg blunt toward the nucleus, not the cusped teardrop textbooks draw, because Slater's 2s and 2p share the radial part r·e^(−ζr) so the s share of a hybrid widens the lobe about the nucleus. The faithful egg's width at 75 % of its length over its width at 25 % is ≈ 0.89 (wider toward the nucleus, §24 table). The textbook teardrop is the polar plot of the angular part (for sp³, ½ + (3/2) cos θ), a shape of the angle alone with no radial widening at the nucleus. The maintainer wants both available.

- **The two styles (`splatLobeStyle.js`, a `LobeStyle` of `faithful | textbook`).** `faithful` is today's full-mixture lobe (task 23.1), the default. `textbook` draws each lobe from its angular part |Y(θ,φ)|² (the hybrid's angular combination `(Y_s + √n·Y_pz)/√(n+1)` for a hybrid, matching the Orbital_Fit_Builder's `targets.js`) times a smooth radial envelope peaked at the orbital's valence mean radius ⟨r⟩ (`slaterRules.js` `meanRadius`), so the lobe is cusped toward the nucleus and bulbous away while its extent still tracks the element (Req 32.3, 32.4, 32.6).
- **How it is drawn.** Two options, chosen in task 25.1 and recorded there:
  1. **A second committed fit set.** The Orbital_Fit_Builder (`scripts/orbitals/`) fits the textbook angular-envelope densities with the same Gaussian-fitting pipeline into a second committed module (for example `orbitalShapesTextbook*.js` / a `TEXTBOOK_SHAPES` export), at or below the Orbital_Fit_Bound, so the existing `splatLobes`/`splatProject` path draws them unchanged — the renderer only swaps the mixture source by Lobe_Style (Req 32.7).
  2. **An analytic polar-shape silhouette.** The textbook lobe is drawn directly from the polar shape r(θ) = |A(θ)|^(2m) · E(r) with E the ⟨r⟩-peaked envelope, as a screen-space silhouette (a WebGPU shape function and a Canvas polygon), without a fit.
  Task 25.1 picks one; the second-fit-set route reuses the task 23.1 shading and Canvas polygon path with the least new code and keeps the fit-error guarantee, so it is the default plan, with the analytic route as the fallback if the fit of a cusped shape proves hard. Either way both styles draw on the WebGPU path and the Canvas fallback (Req 32.13).
- **Asymmetry (the test target, task 25.2).** The side-on silhouette width at 75 % of the length from the nucleus over the width at 25 % is above 1 for `textbook` (measured ≈ 1.1–1.3 for |A|^(2m) × a monotone or mildly peaked envelope, m ∈ {1, 2}) and below 1 for `faithful` (≈ 0.89). The teardrop-asymmetry test asserts `textbook > 1 > faithful` for the sp, sp², sp³ and p lobes of C, N and O (Req 32.6).
- **Scope.** Lobe_Style applies in Orbitals_Mode and Combined_Mode; Density_Mode is drawn from the total valence density and is unchanged (Req 32.9). The faithful↔textbook choice is orthogonal to the Cloud_Mode cycle.
- **Label (Req 32.8).** In the textbook style the `<orbital-label>` reads "Orbitals (textbook shape): illustrative" (and the combined-mode variant names the backdrop too); `LABEL_TEXTS` gains the textbook variants, and `labelMode`/`drawLayer` pick the text from the Lobe_Style as well as the Cloud_Mode.
- **Control and persistence (Req 32.10, 32.11, 32.12).** A Lobe_Style switch (a two-option radio or toggle) sits next to the Cloud_Mode radios `#cloudModeSwitch` in the Developer_Drawer (`src/index.html`). It persists in the `ui.view` record as `lobeStyle` (`sandboxViewPersist.js` `VIEW_DEFAULTS` gains `lobeStyle: 'faithful'`, `viewRecord` sanitises an unknown value back to the default through a `lobeStyleOf` helper beside `cloudModeOf`, Req 32.12).
- **Gallery and perf (Req 32.14, 32.15).** `scripts/diag/orbitalGallery*.js` adds the Lobe_Style variant so the Faithful_Lobe and Textbook_Lobe shapes sit side by side for review. The textbook draw is no heavier than the faithful full-mixture draw (an analytic silhouette or a fit of the same size), so the task re-runs the perf harness and holds the §11 budgets / `CANVAS_SPLAT_MAX_ATOMS` threshold, falling back to the Canvas_Renderer the same way.

**Built (task 25.1).**

- *Route: the second committed fit set.* The renderer only swaps the mixture source, so the task 23.1 lobe draw, its shading, the task 23.3 phase rules, the task 23.4 lobe labels and the Canvas polygon contours all serve the textbook lobes unchanged, and every fit keeps the Orbital_Fit_Bound (Req 32.7).
- *The target, |Y|⁴ rather than |Y|² (the maintainer's choice at task 25.1).* The density is |Y|^(2m)·E(r) in lengths of the orbital's ⟨r⟩, with E(r) = e^(−λr)·r²/(r² + ε²), ε = 0.15 ⟨r⟩ and λ = 4 − 2/(1 + ε²) = 2.044, so the radial probability r²E peaks at ⟨r⟩ (`scripts/orbitals/targets.js` `TEXTBOOK`, `envelope`, `textbookOrbital`). "Peaked at ⟨r⟩" is read as the radial probability, the convention of `slaterRules.js` `peakRadius`. A density factor that itself peaked at ⟨r⟩ would draw lobes about 2.6 ⟨r⟩ long, against the faithful 0.9–1.0 ⟨r⟩. The measurements behind m = 2 and ε are in `.check/cfui-25.1/` (`kTry.out`, `epsTry.out`, `epsTry-m2.out`):
  - The literal |Y|²·e^(−2r/⟨r⟩) has a direction-dependent limit at the nucleus that no Gaussian mixture follows. With the faithful counts its fit errors are p_z 0.284, sp 0.097 and sp³ 0.165. With 12 Gaussians p_z still reads 0.234, sp³ with 16 + 2 reads 0.154, and 1 500 Adam steps change nothing.
  - |Y|² with the ε core fits at 0.05–0.09 for ε from 0.05 to 0.15, but the sp lobe is then no longer cusped (w75/w25 0.98–0.99), and sp³ reads only 1.00–1.06.
  - m = 2 at ε = 0.15 fits under the bound and is cusped in every form, as below. Req 32.3 reads |Y|²; design §25 allows |A|^(2m) with m ∈ {1, 2}.
- *The fit set* (`scripts/orbitals/textbook.js`, `textbookModules.js`, `fitTextbook.js [--check]`). The fit reuses the faithful EM + Adam pipeline: the same regions and seeding, with seed keys `<form>|textbook`. `fitShapes` and `buildShapeSet` take the target family as an `Amplitude`, and the faithful build is byte-identical (`fitOrbitals.js --check`, `.check/cfui-25.1/fitOrbitals-check.out`). The shapes are fitted once in units of ⟨r⟩, on the n* = 1 grids with 64 radial nodes for the fit and 96 for the error, to resolve the ε core. They are stored rounded in `src/sim/splat/orbitalShapesTextbook{,H,D,D2}.js`, indexed by `orbitalTextbookFits.js` (`TEXTBOOK_SHAPES`, `TEXTBOOK_TARGET`, `TEXTBOOK_FIT_WORST`).
  - The p and hybrid lobes have the faithful Gaussian counts (p 5 per lobe; hybrid 8 + 2).
  - The narrower |Y|⁴ d lobes need 6 Gaussians per region (d_z² 6 + 3), 24 per orbital against the faithful 16. With the faithful counts they read 0.146 and 0.170. Only Fe has a d shell.
  - The worst error per family is p 0.0586, hybrid 0.0412 and d 0.0928 (d_z²).
  - There is no textbook s: an s orbital is spherical in either style and draws its faithful fit, so H 1s keeps its size. A noble shell is unchanged.
  - The build takes about 80 s and `--check` rewrites it byte-identically.
- *Lookup and draw* (`orbitalFitLookup.js` `shapeOf(nStar, form, style)`, `orbitalFit`, `atomOrbitals`, `hybridFit`; `splatOrbitals.js` `lobeMixture`, `lobeParts`; `splatMixtures.js` `stateMixture`, `buildAtomMixture`). A textbook shape is scaled from ⟨r⟩ to 1/ζ by (2n* + 1)/2 and to pm by the subshell's 1/ζ. A lobe therefore spans the subshell's ⟨r⟩ in pm (Req 32.4), and the caches key on the style. `buildLobeInstances` takes `lobeStyle`, and `draw(snapshot, view, mode, lobeStyle)` (`splatRenderer.js`) passes it in Orbitals_Mode and Combined_Mode only. Density_Mode never reads it (Req 32.9). The WebGPU path draws the textbook mixtures through the same lobe pipeline. The Canvas fallback's contours are cached per mixture (`splatLobeContour.js` `shapeIndex`), so the textbook lobes get their own polygon contours at every tilt with no new code (Req 32.13). `splatLobeStyle.js` holds `LOBE_STYLES`, `DEFAULT_LOBE_STYLE` = `'faithful'` and `lobeStyleOf`.
- *Shape* (`.check/cfui-25.1/lobeStats.out`, the CPU contour side on at iso 0.5). The textbook shapes are universal in ⟨r⟩, so C, N, O and Cl give one ratio per form. Width at 75 % over width at 25 % of the length (Property 26):

  | Lobe | Textbook | Faithful C, N, O | Faithful Cl |
  | --- | --- | --- | --- |
  | sp | 1.129 | 0.871 | 0.816 |
  | sp² | 1.180 | 0.900 | 0.845 |
  | sp³ | 1.164 | 0.900 | 0.836 |
  | p | 1.237 | 0.973 | 0.902 |

  - A textbook lobe spans 0.15–1.20 ⟨r⟩ from the nucleus and the faithful one 0.13–0.95 ⟨r⟩. C sp³ is 12.9–94.0 pm long and 68.9 pm wide in the textbook style, against 12.7–75.0 pm and 78.7 pm faithful. So the textbook lobe is about 25 % longer and 12 % narrower.
  - The |Y|⁴ hybrid back lobe is under 0.05 of its + peak, so it falls below the drawn fade and is not drawn. That leaves fewer records: mol_h2o draws 6 lobe parts in the textbook style against 10 faithful, and water_liquid 761 against 1 251. A textbook drawing of sp³ often shows a small back lobe, so this is a visible difference for the maintainer's review.
- *Label* (`orbital-label.js` `TEXTBOOK_TEXTS`, `TEXTBOOK_NOTE`, `labelOf`, property `lobeStyle`; `splatLabel.js` `labelMode(canvas, mode, style)`; `sandboxOrbitalsCanvas.js` `drawLayer(…, mode, style)`). In the textbook style, Orbitals_Mode reads "Orbitals (textbook shape): illustrative" and Combined_Mode reads "Orbitals (textbook shape) + density: illustrative". The tooltip ends with how the textbook shape differs from the faithful one. Density_Mode keeps its label in either style (Req 32.8, 32.9).
- *Control and persistence* (`src/index.html` `#lobeStyleSwitch`, `sandboxLobeStyle.js`, `sandboxViewPersist.js`). Two radios, "Lobes: Faithful / Textbook", sit right after `#cloudModeSwitch` in #renderToggles, with Faithful checked in the shipped HTML (Req 32.10). `bindCloudMode` binds them through `bindLobeStyle`, so `sandboxEventsControls.js` is unchanged. There is no Toolbar control. The style is `SimState.view.lobeStyle`. `VIEW_DEFAULTS` has `lobeStyle: 'faithful'`, and `viewRecord` sanitises the field through `lobeStyleOf`. A record without the field (saved before task 25.1) or with an unknown value restores as Faithful, and the rest of the record is kept (Req 32.11, 32.12).
- *Gallery* (`orbitalGalleryStyle.js` `STYLES`, `VARIANTS`, `styleRows`, `writeStyleSheet`; `orbitalGallerySheets.js`; `frameAt(page, mode, ppm, style)`). The sheets are now the three faithful Cloud_Modes, with file names unchanged, then `combined-textbook-` and `orbitals-textbook-<renderer>.png`. A `lobe-style-<renderer>.png` sheet puts each subject's Faithful_Lobe row directly above its Textbook_Lobe row (Orbitals_Mode, 1.5 px/pm). The sheets are regenerated in `.check/orbital-gallery/` (Req 32.15).
- *Perf* (`.check/cfui-25.1/simFps-*.out`, `styleProbe.out`, `threshold.out`; `textbookStyle.mjs` preloads `ui.view` with the textbook style).
  - The default run passes every budget except the accepted Trap-drawn tail (2 frames).
  - WebGPU, faithful: knallgas_3d runs at 60.0 fps (draw p50 5.0 ms) and water_liquid at 60.0 fps (11.0 ms).
  - WebGPU, textbook (two runs): knallgas_3d at 60.0 fps (4.9 and 4.8 ms) and water_liquid at 60.0 fps (11.0 and 11.1 ms), so the render-rate budgets hold in both styles (Req 32.14).
  - Max-speed isolation failed in all three WebGPU runs (19.9 %, 12.0 % and 34.1 %, one of them loaded faster than unloaded), with a load average near 8 from other work on the machine. That row has failed now and then since task 15.2, and the Lobe_Style does not touch the worker. The Trap-drawn tail read 1–2 frames.
  - One extra page frame (CPU) in Combined_Mode, faithful against textbook: knallgas_3d p50 2.96 against 3.06 ms, water_liquid 9.40 against 9.56 ms.
  - Canvas fallback per draw, faithful against textbook: water_cluster Orbitals 3.15 against 2.83 ms and Combined 6.09 against 4.92 ms; argon_cluster 1.61 against 1.59 and 2.52 against 2.49 ms; h2_cl2 (128 atoms) Orbitals 11.68 against 9.84 ms and Combined 17.40 against 14.33 ms, still over the budget. `CANVAS_SPLAT_MAX_ATOMS` stays 64.
- *Live* (`.check/cfui-25.1/live.mjs` with the noReload hook; `live.out`, `live.json`, `live-*.png`). The pass ran on WebGPU (Metal) and on the Canvas fallback, on mol_h2o:
  - a fresh boot draws Faithful;
  - the drawer's Textbook radio sets the style, the label and its tooltip follow, `ui.view` stores it, and a reload keeps it;
  - Density_Mode draws pixel-identical clouds in both styles, and Orbitals_Mode does not;
  - the Faithful radio and a second reload bring the default back;
  - there are no console errors.
- *Close-ups* (`.check/cfui-25.1/closeups.mjs`). `closeups-orbitals.png` and `closeups-combined.png` show H₂O, NH₃, CH₄, N₂, C and Cl in both styles on both renderers, with the separate `closeup-{metal,nogpu}-{orbitals,combined}-{faithful,textbook}-<id>.png`.
- *Tests.*
  - `splatLobeStyle.test.js`: `lobeStyleOf`, the stored errors at or below the bound, and Property 26 over the sp, sp², sp³ and p lobes of C, N and O, textbook above 1 and faithful below 1.
  - `sandboxViewPersist.test.js`: Property 25, the round trip, the fallback for any other value with the rest kept, and a pre-25.1 record.
  - `scripts/orbitals/fitTextbook.test.js`: the seeded textbook p_z rebuilds exactly; every fit is at or below the bound, with the stored worst per family; and every element's textbook lobes in pm keep the stored error at their own ⟨r⟩.
  - `orbital-label.test.js`: the textbook labels.
  - `orbitalGallery.test.js`: the variants and the comparison rows.
  - `developer-drawer-shell.test.js`: the new id.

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
| `ui.view` | `{ mode, locality, zoom, panX, panY, slabDepth, slabThickness, cloudMode, lobeStyle }` | Camera/view, written on the slow tick when changed (so the camera gestures, the wheel, the focal-depth gauge, and the drawer's view controls are all saved); the slab is clamped to each scene's box when drawn. `cloudMode` is the Cloud_Mode (`density`/`orbitals`/`combined`, default `combined`, task 23.5); `lobeStyle` is the Lobe_Style (`faithful`/`textbook`, default `faithful`, task 25). Both sanitise an unknown stored value back to the default on read (`cloudModeOf`, `lobeStyleOf`) |
| `ui.audio` | `{ master, ambience, events, collisions, scale, key, tempCoupling, preset }` | Audio_Mixer state (task 17.5), written on every mixer change: the four level faders in [0, 1] (defaults 0.8, 0.5, 0.7, 0.5), the Consonance_Scale (`pentatonic`, `minorPentatonic`, `major`, `minor`, `dorian`, `lydian`; default `pentatonic`) and its key (`C` … `B`; default `C`), the Temperature_Coupling on/off (default on), and the Calm_Preset flag (default off; on selects `CALM_CURVE`). An unknown scale or key, a wrong kind, or an out-of-range level falls back to its default or is clamped on read (`sanitizeAudioPrefs`). The master **enable** and the master **mute** are deliberately not stored: audio is off and unmuted on every load (Req 17.4, 23.1) |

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

### Property 19: Orbital fits are normalised, bounded, and symmetric

*For any* Element_Table element and any of its valence orbitals or hybrids, the fitted Gaussian mixture integrates to the orbital's electron count within the fit tolerance, its normalised fit error is at most the Orbital_Fit_Bound, and the p and hybrid lobe fits are symmetric under the orbital's point-group operations (a p_x fit maps onto the p_y and p_z fits under the axis swap; the sp³ lobes are equivalent under the tetrahedral rotations).

**Validates: Requirements 30.2, 30.3, 30.6**

### Property 20: Density mode is the promolecule sum of atomic densities

*For any* set of atoms and bonds, the Density_Mode field equals the sum of the per-atom fitted total valence densities (plus the optional bond-order enhancement), so it is independent of the order in which the atoms are summed and a lone atom's density is its own fitted total density.

**Validates: Requirements 30.20, 30.21**

### Property 21: Cloud_Mode cycles through its three states

*For any* starting Cloud_Mode, advancing the Toolbar Cloud_Mode control follows the order combined → orbitals → density → combined, so three advances return to the starting mode and every advance yields a valid Cloud_Mode.

**Validates: Requirements 31.25**

### Property 22: Cloud_Mode persists and falls back to the default

*For any* Cloud_Mode in {orbitals, density, combined}, saving it to the `ui.view` record then loading returns the same mode; and for any stored `cloudMode` value that is none of the three, loading returns the default Cloud_Mode (combined), with the rest of the record kept.

**Validates: Requirements 31.21, 31.22, 31.23**

### Property 23: Combined_Mode backdrop is the promolecule density

*For any* set of atoms and bonds, the Combined_Mode density backdrop field equals the Density_Mode promolecule field (the order-independent sum of the per-atom fitted total valence densities), so Combined_Mode adds the orbital lobe silhouettes over the same density Density_Mode draws.

**Validates: Requirements 31.20**

### Property 24: Diffuse clouds stay comparable at one zoom

*For any* two atoms drawn at the same zoom, the displayed cloud silhouette radius at the iso level under the per-atom display mapping is non-decreasing in the atom's valence mean radius, so a more diffuse atom never draws a smaller silhouette than a more compact atom and sodium's 3s cloud reads larger than fluorine's.

**Validates: Requirements 31.7, 31.8**

### Property 25: Lobe_Style persists and falls back to the default

*For any* Lobe_Style in {faithful, textbook}, saving it to the `ui.view` record then loading returns the same style; and for any stored `lobeStyle` value that is neither, loading returns the default Lobe_Style (faithful), with the rest of the record kept.

**Validates: Requirements 32.11, 32.12**

### Property 26: The textbook lobe is cusped toward the nucleus

*For any* lobe shape among sp, sp², sp³ and p, the Textbook_Lobe side-on silhouette is wider at 75 % of its length from the nucleus than at 25 % of its length (asymmetry ratio above 1), while the Faithful_Lobe silhouette of the same orbital is wider at 25 % than at 75 % (ratio below 1), so the two styles invert the lobe asymmetry.

**Validates: Requirements 32.3, 32.6**

### Property 27: Event aggregation stays within the voice budget

*For any* set of Snapshot bond and collision events in one frame, the Audio_Engine sounds at most Voice_Budget event voices, the voices it keeps are those of highest priority (event energy and proximity to the Camera focus or the Selection), and once the aggregated event rate reaches the Event_Aggregation threshold the bin contributes one textured voice rather than one voice per event.

**Validates: Requirements 23.8, 23.9, 23.10**

### Property 28: Event pitches land on the consonance scale

*For any* raw event pitch and any Consonance_Scale and key, the quantised pitch is a degree of that scale, quantising an already-in-scale pitch returns it unchanged (idempotence), and the quantiser is non-decreasing in the raw pitch.

**Validates: Requirements 23.11, 23.12**

### Property 29: Event loudness grows sub-linearly in event count

*For any* active event-voice count N ≥ 1, the summed event loudness is non-decreasing in N and grows sub-linearly (the summed loudness of N equal events is at most that of one event times N and the per-event gain is non-increasing in N), so dense bursts do not grow louder in proportion to their number, and the Master_Bus limiter keeps the output peak at or below the limiter ceiling for every input.

**Validates: Requirements 23.13, 23.14**

### Property 30: Temperature coupling is monotone and capped

*For any* Snapshot temperature T ≥ 0, the Temperature_Coupling level is non-decreasing in T, is zero (or the configured floor) at T = 0, and never exceeds the Temperature_Coupling ceiling.

**Validates: Requirements 23.16**

## Error Handling

- **Unknown or out-of-range trap id.** `set_trap`/`clear_trap` with a trap id at or above `MAX_TRAPS`, or a slot that is inactive, is a no-op in the kernel; the force accumulation is unchanged and no allocation occurs. The UI never issues more trap ids than `MAX_TRAPS` because it maps at most one trap per active pointer.
- **Trap on a removed atom.** If a trapped atom is removed (clear or scene reload) while a pointer is down, the worker's `slotOf` returns undefined and the `trap` handler clears the row; the UI drops the pointer→trap mapping on `pointercancel`.
- **Malformed Commands_File entry.** `commands.rs` rejects a `trap` or `impulse` entry with a missing or non-finite field, naming the entry index, exactly as it does for existing commands; the run exits non-zero before stepping.
- **WebGPU unavailable or lost.** The Splat_Renderer feature-detects `navigator.gpu` and falls back to the Canvas_Renderer; a lost GPU context falls back at runtime without stopping the simulation.
- **Local-storage unavailable or corrupt.** `uiPersist.js` wraps reads and writes; a parse failure or a disabled storage falls back to defaults (top-docked toolbar, panels in `bar`) and warns, never throwing (no silent empty catch, per the conventions). A retired `collapsed` or `tall` state is migrated, not treated as corrupt (Req 3.13).
- **Audio context blocked.** The Audio_Engine stays off by default and only creates or resumes the audio context on an explicit user enable gesture; a blocked or failed context leaves audio off, keeps the Toolbar Audio toggle in its off face, and warns (no silent empty catch).
- **Audio event flood.** A frame with far more events than the Voice_Budget cannot overload the graph: Event_Aggregation bins the events and, above the rate threshold, plays one textured voice per bin, and the Voice_Budget with priority stealing caps the sounding event voices at 8. The Master_Bus limiter holds the output peak at or below the limiter ceiling even if every voice sounds at once (Req 23.9, 23.10, 23.13).
- **Snapshot missing events or temperature.** A Snapshot with no bond-event records plays no event voices that frame; a non-finite or absent `OBS_T` holds the Ambient_Bed and Temperature_Coupling at their last finite value and warns once, never throwing. The engine reads the newest Snapshot only, so a dropped Snapshot simply skips a frame of audio.
- **Unknown Lobe_Style (task 25).** A persisted `lobeStyle` that is neither `faithful` nor `textbook` restores as the default `faithful` and the rest of the `ui.view` record is kept (`lobeStyleOf`, Req 32.12). A lobe whose textbook mixture or shape is missing falls back to the faithful lobe for that orbital rather than crashing, and the renderer logs one warning naming the element and orbital.
- **Slow render.** A render frame slower than the Snapshot interval drops Snapshots (triple buffer) and never blocks the Sim_Worker; this is a designed path, not an error.
- **Fullscreen request rejected.** A rejected `requestFullscreen` promise, or a prefixed call that throws, leaves the view and the Fullscreen_Toggle unchanged and warns (Req 25.9). A browser with neither the standard nor the WebKit-prefixed API hides the toggle (Req 25.2).
- **Trap anchor missing from a Snapshot.** For the one frame after a clear, or if a trapped atom is removed, the Tether's anchor atom may be absent from the Snapshot. The Tether pass skips a Trap whose anchor is missing, or draws it dashed to its last known anchor, and never throws; the force readout is hidden for that frame.
- **Impulse sent while paused after an aim.** When the user had paused before an aim, the release sends the `impulse` Commands and leaves the sim paused; the kernel applies the Impulse at the next frame the user runs or steps, so no kick is lost and none applies while paused (Req 8.10, 26.1).
- **Force_Hand on the lightest atom.** The Force_Hand spring is bounded by `ω·DT ≲ 0.1` for a 1 u atom (§18), so even grabbing a hydrogen cannot destabilise the integrator; the capped force and the `C_LIGHT` velocity clamp already in the B step bound the resulting speed. A damping `c` or target velocity that arrives non-finite is rejected by the bridge and the kernel exactly as a non-finite `k`/`cap` is, changing nothing.
- **`matchMedia` unavailable.** When `matchMedia` is absent or throws (old or headless environments), `deviceDefaultTool` falls back to the fine-pointer default (Slingshot) and warns; a persisted `ui.tool` still overrides it, so the fallback only affects a first load with no stored Tool.
- **Toolbar overflow when nothing fits.** If the mount is too narrow for even the priority controls, the Toolbar keeps the grab Tools and pause on the row and places the rest in the Toolbar_Overflow; the overflow button itself always fits, so no control becomes unreachable (Req 29.4).
- **Orbital fit over the bound or missing.** The Orbital_Fit_Builder fails the build if any orbital's fit error exceeds the Orbital_Fit_Bound, so a bad fit never ships. At runtime a missing or malformed Orbital_Fits entry for an element or hybrid falls back to the element's spherical total-density fit (never a crash), and the renderer logs one warning naming the element.
- **Unknown hybrid or coordination.** When the bond-order graph gives a coordination the hybrid lookup does not cover, Orbitals_Mode draws the atom's plain valence orbitals in the atom frame rather than a hybrid, so an unusual molecule still draws.
- **WebGPU unavailable or lost in either mode.** Both Cloud_Modes use the same `chooseRenderer` path as §11: no WebGPU, or a lost device, falls back to the Canvas projected-ellipse path up to the measured threshold, then to the Canvas_Renderer glow, without stopping the simulation.
- **Unknown Cloud_Mode (task 23.5).** A persisted `cloudMode` that is none of `orbitals`, `density`, or `combined` restores as the default Combined_Mode and the rest of the `ui.view` record is kept (`cloudModeOf`, Req 31.23); a scene with no lobes to draw in Combined_Mode still draws the density backdrop.
- **Teardrop lobe over the fallback threshold (task 23.1).** The full-mixture teardrop draw runs only on WebGPU and the per-lobe-type silhouette Canvas fallback up to the re-measured `CANVAS_SPLAT_MAX_ATOMS`; above it the Canvas_Renderer glow draws, as §11. A lobe whose fitted mixture is missing falls back to the element's spherical total-density fit, never a crash, and the renderer logs one warning naming the element.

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
| 19 Orbital fits normalised/bounded/symmetric | `src/sim/splat/orbitalFits.test.js` | fast-check over elements and orbitals/hybrids; ∫ = electron count, error ≤ bound, lobe symmetry |
| 20 Density promolecule sum | `src/sim/splat/splatDensity.test.js` | fast-check over atom/bond sets; field = order-independent sum of atomic densities |
| 21 Cloud_Mode cycle | `src/sim/splat/splatCloudMode.test.js` | fast-check over start modes (`combined → orbitals → density → combined`) |
| 22 Cloud_Mode persist + default | `src/pages/sandbox/sandboxViewPersist.test.js` | fast-check over records incl. unknown `cloudMode` values |
| 23 Combined backdrop = promolecule | `src/sim/splat/splatDensity.test.js` | fast-check over atom/bond sets; backdrop field = Density_Mode field |
| 24 Diffuse-cloud comparability | `src/sim/splat/splatLobes.test.js` | fast-check over element pairs; iso radius non-decreasing in ⟨r⟩ |
| 25 Lobe_Style persist + default | `src/pages/sandbox/sandboxViewPersist.test.js` | fast-check over records incl. unknown `lobeStyle` values |
| 26 Textbook lobe cusped toward nucleus | `src/sim/splat/splatLobeStyle.test.js` | fast-check over sp/sp²/sp³/p; textbook w75/w25 > 1 > faithful |
| 27 Aggregation within the voice budget | `src/utils/audioEvents.test.js` | fast-check over event sets; ≤ 8 voices, highest priority kept, texture above threshold |
| 28 Pitch quantisation on scale | `src/utils/audioScale.test.js` | fast-check over pitches, scales, keys; on-scale, idempotent, monotone |
| 29 Loudness sub-linear + limiter | `src/utils/audioBus.test.js` + OfflineAudioContext | fast-check over N; monotone, sub-linear; render peak ≤ ceiling |
| 30 Temperature coupling monotone + capped | `src/utils/audioAmbience.test.js` | fast-check over T ≥ 0; non-decreasing, zero at 0 K, ≤ cap |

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

### Phase 2 follow-up tests (orbital rendering rework, task 21)

- **Orbital fits (21.1).** `src/sim/splat/orbitalFits.test.js` (node) checks the Orbital_Fit_Bound, the normalisation to the electron count, and the p and hybrid lobe symmetry over every Element_Table element and orbital/hybrid (Property 19; Req 30.2, 30.3, 30.6). The fits are generated at build time and committed, so the test reads the committed module.
- **3D projection and density sum (21.2, 21.4).** A node test of the `Σ' = J·W·Σ·Wᵀ·Jᵀ` projection (a known covariance projects to the expected 2D ellipse) and of the promolecule density sum being order-independent (Property 20; Req 30.7, 30.20, 30.21), plus a unit check that the Canvas fallback resolves when `navigator.gpu` is absent.
- **Modes, switch, and atom drawing (21.3, 21.5).** A component/browser test that Orbitals is the default; that H₂O/NH₃/CH₄ draw the sp³ hybrid lobes and O₂/N₂ the sp²/sp lobes; that the phase shows in two colours; that the mode labels read as specified and the `cloudMode` persists in `ui.view`; and that while clouds draw the Canvas_Renderer draws no atom circles except a thin outline on the selected and marked atoms, with the Selection, Tether, and aim overlays on top (Req 30.14–30.19, 30.22–30.26).
- **Perf (21.2).** The perf harness reports the Splat_Renderer render fps at about 200 atoms on WebGPU (≥ 60 fps) and the measured Canvas-fallback atom-count threshold (Req 30.12, 30.13, 18.2, 21.7).
- **Review harness (21.6).** `scripts/diag/orbitalGallery.js` renders the single-atom and molecule contact sheet in both modes at two zooms into `.check/` for the checkpoint 22 maintainer review (Req 30.27); it is a diagnostic, not an assertion test.

### Phase 2 follow-up tests (orbital visual clarity, task 23)

- **Cloud_Mode cycle and persistence (23.5, 23.7).** `splatCloudMode.test.js` for the three-state cycle (Property 21) and `sandboxViewPersist.test.js` for the round trip and the unknown-value fallback to the default Combined_Mode (Property 22; Req 31.21, 31.22, 31.23, 31.25).
- **Combined backdrop and diffuse comparability (23.8).** `splatDensity.test.js` extended so the Combined_Mode backdrop field equals the Density_Mode promolecule field (Property 23; Req 31.20), and a display-mapping test (`splatLobes.test.js`) that the per-atom iso silhouette radius is non-decreasing in the valence mean radius, so sodium reads larger than fluorine (Property 24; Req 31.7, 31.8).
- **Lobe silhouettes, packing and the surface (23.1, node).** `splatLobeContour.test.js`: the CPU reference contour of the fitted sp³ lobe (C, N, O) side on, at the iso level and at 0.25, is asymmetric along its axis. It is 1.05–1.35× wider at 25 % of its length than at 75 % (measured 1.11–1.15, against 1 for an ellipse), with its area centroid in its inner half (0.48). This is the faithful shape of §24, blunt toward the nucleus. A p lobe is near-symmetric, with a gap at its node, and round end on. The Canvas silhouette lies within 0.06 of the WebGPU column's iso level. `splatLobePack.test.js`: the per-part offset and count tile the packed buffer; each run peaks at its n₀ inside its quad and is ≤ `EDGE_N` at its edge; the total is capped with one warning; and the analytic gradient matches finite differences. It also checks the normals: the pseudo-normal faces the viewer at the peak and points outward in the screen plane on an H 1s's iso circle, and the key light brightens the side facing it. `splatLobes.test.js` now groups the full mixtures and evaluates the per-pixel max on the packed columns (Req 31.1–31.5).
- **Palette, edge contrast and the phase-tie rule (23.3, node).** `splatPalette.test.js` checks the helpers: white on black is 21:1, greys survive the simulations, a protan sees red darker and red–green collapses under deuteranopia. It checks that the phases differ in luminance (≥ 1.7:1, + the lighter) and in ΔE (≥ 60), normal and under the three Machado 2009 simulations. At every partial charge they keep ≥ 1.6:1 and ΔE ≥ 50, and a tint moves a phase 5–30 ΔE within its hue family. Every lobe edge holds ≥ 3:1 against #050811 under each vision type, both bare and on the WebGPU iso line, and the − inner rim reads against its body (≥ 1.5:1). `splatLobeTone.test.js` emulates the lobe fragment on the CPU, blends the three targets as WebGPU does and applies `lobeTone`. It models the Canvas order on one pixel with the W3C compositing formulas, over the Canvas silhouettes. On lone C, O and Cl the − phase covers ≥ 99 % of its p lobes, against < 60 % by the larger fill alone. The two paths' − regions overlap with IoU ≥ 0.9, and ≥ 99.5 % of body pixels draw one phase's hue. The Canvas stack leaves only the − body inside an owning − body and only the + body over a − halo (Req 31.4, 31.12–31.14).
- **Teardrops, contrast, labels, orientation (23.1, 23.3, 23.4, 23.9).** A component/browser test that a lobe draws a shaded teardrop silhouette (not a filled ellipse) with its phase colours (Req 31.1, 31.3, 31.4), that the − phase keeps a distinct outline where it overlaps a + region and each lobe edge holds ≥ 3:1 contrast against the background (Req 31.12, 31.13, 31.14), that a Nucleus_Marker draws at each nucleus and element labels stay legible with leader lines (Req 31.15, 31.16), that per-lobe labels and the selected-atom axis hint draw for the selected atom at close zoom (Req 31.17, 31.19), that the Orientation_Gizmo draws in the 3D view (Req 31.18), and that the Canvas fallback draws per-lobe-type silhouettes (Req 31.5). A unit check computes the edge-to-background contrast ratio from the drawn edge colour (Req 31.14).
- **Perf (23.1, 23.10).** The perf harness re-reports the Splat_Renderer render fps at ~200 and ~400 atoms on WebGPU with the teardrop lobes (≥ 60 and ≥ 30 fps) and the re-measured `CANVAS_SPLAT_MAX_ATOMS` fallback threshold (Req 31.6).
- **Review harness (23.6).** `scripts/diag/orbitalGallery.js` renders the contact sheet in all three Cloud_Modes plus the single-zoom size-comparison row into `.check/` for the checkpoint 24 maintainer review (Req 31.27, 31.28); it is a diagnostic, not an assertion test.

### Phase 2 follow-up tests (textbook lobe style, task 25)

- **Lobe_Style persistence (25.2).** `sandboxViewPersist.test.js` extended so the `lobeStyle` field round-trips and an unknown stored value falls back to the default `faithful` with the rest of the `ui.view` record kept (Property 25; Req 32.11, 32.12).
- **Teardrop asymmetry (25.2).** `splatLobeStyle.test.js` builds each lobe's side-on silhouette in both styles and asserts the width at 75 % of the length from the nucleus over the width at 25 % is above 1 for `textbook` and below 1 for `faithful`, over the sp, sp², sp³ and p lobes of C, N and O (Property 26; Req 32.3, 32.6). Where the second-fit-set route is used, it also asserts each textbook fit's error is at or below the Orbital_Fit_Bound (Req 32.7).
- **Mode scope and label (25.2, component/browser).** A test that the Lobe_Style switch changes the Orbitals_Mode and Combined_Mode lobes but not Density_Mode (Req 32.9), that the textbook label reads "Orbitals (textbook shape): illustrative" (Req 32.8), and that both styles draw on the WebGPU path and the Canvas fallback (Req 32.13).
- **Perf and gallery (25.1).** The perf harness re-runs in the textbook style to confirm the §11 budgets and the `CANVAS_SPLAT_MAX_ATOMS` threshold hold (Req 32.14); `scripts/diag/orbitalGallery*.js` renders the Faithful_Lobe and Textbook_Lobe variants into `.check/` for the checkpoint 18 maintainer review (Req 32.15), a diagnostic, not an assertion test.

### Phase 3 tests (audio, task 17)

- **Engine core and voice budget (17.1, 17.7).** `audioVoices.test.js` for the Voice_Budget cap and priority stealing (highest energy and proximity kept) and `audioBus.test.js` for the sub-linear loudness law and the limiter ceiling with an OfflineAudioContext render (Properties 27, 29; Req 23.10, 23.13, 23.14).
- **Event extraction, aggregation, and consonance (17.2, 17.7).** `audioEvents.test.js` that bond and collision events are binned per frame and region, that above the rate threshold a bin yields one textured voice (Property 27; Req 23.8, 23.9), and `audioScale.test.js` that every event pitch is quantised onto the chosen Consonance_Scale and the quantiser is idempotent and monotone (Property 28; Req 23.11, 23.12). A unit test that `pitch(species)` gives a heavier isotope a lower pitch and that bond/collision events map to notes (Req 23.2, 23.3, 23.4).
- **Temperature and spatial (17.3, 17.4, 17.7).** `audioAmbience.test.js` that the Temperature_Coupling level is monotone, zero at 0 K, and capped (Property 30; Req 23.15, 23.16), and `audioPan.test.js` that an event's pan follows its screen x and its gain falls with distance from the Camera focus, out-of-slab, and outside the locality region, with the selected molecule emphasised (Req 23.17).
- **Mixer and off-by-default (17.5, 17.7).** `audioMixer.test.js` and `audioMixerCalm.test.js` (node, fake AudioContext): the mixer never enables audio, the faders set the engine levels on their own submixes, the mute silences the master and is not stored, the scale and key reach `quantise` (a bond note lands on the chosen scale), the Temperature_Coupling toggle reaches the engine, the Calm_Preset caps the faders and couples on the gentler `CALM_CURVE` (never above the standard curve, monotone, capped at 0.6) and restores both when off, and `ui.audio` round-trips with audio off and unmuted on reload. `audioSynth.test.js`: toggled off, the engine is disabled and faded and the context suspends; on again resumes it. Component tests `audio-mixer.test.js` and `audio-mixer-state.test.js` drive the same through the `<audio-mixer>` controls (44 px targets, accessible names) and check that under Reduced_Motion the page's mixer creates no AudioContext and enables nothing; `app-toolbar-bind.test.js` checks the Toolbar toggle enables and disables the engine (Req 23.1, 23.5, 23.12, 23.19, 17.4).
- **Dense-burst render (17.8).** An OfflineAudioContext render of a dense knallgas burst asserts the peak level stays under the limiter ceiling and the RMS loudness grows sub-linearly with the event rate (Req 23.13, 23.14).
- **WAV feedback renderer (17.6).** `scripts/diag/audioClips.js` renders short WAV clips for knallgas ignition, `water_liquid` ambience, and a Force_Hand bond break into `.check/` for the maintainer to listen to; it is a diagnostic, not an assertion test.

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

DOM structure, toolbar and panel interaction, icon rendering, accessibility, the Lab_Gallery and Developer_Drawer layout, the fullscreen toggle, the trap-visualization drawing (its style and anchor math do have Property 14), the selection-highlight drawing, WebGPU splat rendering, the focal-slab visuals, the orbital-cloud drawing and Cloud_Mode switch (its fit data and density sum do have Properties 19 and 20), the Lobe_Style lobe drawing (its persistence and silhouette asymmetry do have Properties 25 and 26), and the audio synthesis itself (its pure aggregation, voice-budget, quantisation, loudness, and temperature-coupling logic do have Properties 27–30, and the limiter ceiling and sub-linear loudness are checked by OfflineAudioContext renders) are either fixed-structure or side-effecting and do not have a meaningful "for all inputs" statement; they are covered by example, component, and integration tests.
