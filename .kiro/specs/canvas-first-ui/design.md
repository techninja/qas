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

### Tablet round 1 follow-ups (hands-on tablet testing, 2026-12-06)

After checkpoint 27 the maintainer did the first hands-on tablet testing, on a Pixel Tablet (Android Chrome, touch only, a small screen) and on desktop. The sounds, the mixer, the three push/pull interactions, the trap visualization, and the panel resize and dock all land. The problems are interaction, shell, and rendering, and the fixes stay inside the existing input channels (the addAtom, removeAtom, Trap, and Impulse Commands), so **no kernel file changes** and the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity stay byte-identical, which checkpoint 33 re-runs to confirm. The physics roadmap the maintainer raised (radiation, X-ray and photon emission, electrons) is parked for a separate discussion and is out of scope here. The round is built by task groups 28–33 (Components and Interfaces §27–§35).

Each follow-up below records the recommended default and the alternatives the maintainer may pick at review.

1. **Gesture arbitration on touch (Requirement 34, §27).** The Pixel Tablet showed interacting, editing, and looking around fighting: zoom only worked when a finger landed on empty space, because a finger on an atom started a multitouch Trap. The decided rule: two or more fingers are always the Camera (pinch about the midpoint, two-finger pan, the focal-depth gesture), whatever is under them; one finger on an atom runs the active Tool, one finger on empty space pans; a second finger within the Gesture_Window releases the first finger's Trap with no Impulse and makes the gesture the Camera; a deliberate two-finger molecule grab stays possible only when the first finger has already held an atom past the Gesture_Window and the second lands on an atom; three or more fingers are the Camera. **Default to decide:** the Gesture_Window is 200 ms (band 150–250 ms; two-finger gestures land their second finger well inside this, pinch task completion is around 765 ms in the Hoggan et al. and kinematics measurements, [MDN user-activation input events](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/User_activation) note touch activation fires on pointerup/touchend; content rephrased for licensing). This refines Requirement 6.6's two-finger split (now gated on the first finger passing the window) and keeps Requirement 28.7 (derive from the Pointer_Count and timing, never the per-event `pointerType`).
2. **Adaptive grid and scale ruler (Requirement 35, §28).** `drawGrid` (`rendererFrame.js`) draws fixed 48-px screen-spaced lines translated by `offX`/`offY` but not scaled by the zoom and anchored to the box origin, not the world, which is the maintainer's "offset, breaks under zoom while panning tracks". The fix anchors the lines in world pm through the view transform, spaces them on a 1-2-5 sequence so the on-screen spacing stays in the Readable_Band, draws major and minor lines with a smooth cross-fade, and adds a corner Scale_Bar with a pm/Å/nm label. **Defaults to decide:** the Readable_Band is 40–120 CSS px; the unit thresholds are pm below 100 pm, Å (×0.01) from 100 pm to 1000 pm, nm (×0.001) above. Alternative: a fixed single-level grid with only the Scale_Bar, if the cross-fade proves distracting.
3. **Periodic stage clarity and cost (Requirement 36, §29).** `rendererAtomPass.js` draws every atom in all eight neighbouring PBC tiles whenever `full && !clouds`, and `rendererBonds.js` draws wrap-edge ghost bonds, so zooming out shows eight full edge renders the user cannot interact with. The fix draws the box boundary clearly, fades each Periodic_Ghost by its distance outside the box edge to nothing at the Ghost_Margin, draws only the ghosts within the margin (so off-margin tiles cost nothing), keeps ghosts unpickable (they already are: `pickAtom` reads the primary atoms only), and rubber-bands the zoom-out and pan about the Zoom_Fit. **Defaults to decide:** the Ghost_Margin is 12 % of the box size; the Zoom_Fit frames the box plus margin in the Fit_Rect from both the box's and the Fit_Rect's aspect ratios, is the default framing of every scene, and is recomputed on every resize, orientation, fullscreen, header, dock, and 2D/3D change (plan review, below; the small-cluster framing first proposed here was not existing behaviour and is dropped). Alternative: a hard zoom-out clamp with no spring, if the rubber-band feels loose.
4. **Scene editing on touch (Requirement 37, §30).** `spawnArmed` places an element only on Shift+click, so touch has no placement path. The fix adds a Place_Tool opening a most-recent-first Element_Palette and an Erase_Tool, both through the existing addAtom/removeAtom Commands, so no kernel change is needed. A place tap drops the chosen element at the tapped point (at the Focal_Slab depth in 3D); an erase tap removes an atom, and a second tap on the same molecule within the Erase_Window removes the whole molecule (the Selection tap-to-narrow, reversed). **Defaults to decide:** the spawn velocity matches the existing `spawnAt` (a small thermal jitter, not zero); the Erase_Window is 500 ms; Edit_Undo is a one-level undo of the last add or erase through the inverse Command (erase the last-added id; re-add the last-erased atom's element, position, and velocity from the Snapshot before the erase), and is **deferred** only if the re-add cannot reproduce the atom's id deterministically for parity — recorded either way. Molecule_Stamps and the multi-finger-tap shortcut are **deferred** (stamps need scene-template wiring; multi-finger taps conflict with Requirement 34). At the plan review the Place_Tool, Erase_Tool, and Edit_Undo become the Build Interaction_Context, and a Mode_Chip stays on the canvas while either editing Tool is active (Req 37.11–37.15).
5. **Toolbar labels and discoverability (Requirement 38, §31).** The icons are inscrutable on first use with no hover. The fix shows a Toolbar_Label under each icon by default on a coarse pointer (a persisted setting hides them), shows a tooltip on long-press without activating, lists labels in the "more" menu, adds a persistent Toolbar_Handle while autohidden, and fixes the observed bug where the "more" menu stays open over the drawer after an item is chosen (`appToolbarActions.js` `activate` closes the overflow for every item kind, not only `popover`). **Default to decide:** labels on by default on coarse pointers, off on fine; alternative: labels off by default with a first-run hint. At the plan review the Toolbar also groups its Tools into the Explore, Push/pull, and Build Interaction_Contexts, and the Toolbar_Handle gains a Tool_Chip showing the active Tool while the bar is hidden (Req 38.9–38.19).
6. **Reclaim the header (Requirement 39, §32).** The branding header eats the small tablet's height. The fix collapses the header in the sandbox into a Brand_Button at the Toolbar's start that opens an About_Sheet, and gives the canvas the full viewport height. **Default to decide:** collapse into the Brand_Button; alternative (recorded): auto-hide the header on scroll/idle instead. The header readouts (pH, bond ΣE, last ΔH) move into the About_Sheet or a Floating_Panel.
7. **Floating panel affordances (Requirement 40, §33).** Panels do not read as draggable and closing is unclear. The fix draws a Panel_Grip on the header, adds explicit header buttons for collapse/float/dock/close, persists the closed state, and adds a Panels_Menu to reopen closed panels, keeping the `H` hide-all and the Toolbar hide mode. **Default to decide:** the direct-transition buttons replace the single cycling state button (the cycle is kept only as the handle's keyboard affordance); alternative: keep the cycle button and add the close button beside it.
8. **Renderer consistency (Requirement 41, §34).** Knallgas_3d (about 192 atoms) falls to the plain glow (coloured circles) on a device without usable WebGPU, where the Cloud_Mode toggle has no visible effect and the ghost tiles show. Whether the Pixel Tablet's Chrome has WebGPU is unknown: WebGPU is a secure-context feature and reached Android (Chrome 121, Qualcomm and ARM GPUs on Android 12+), so a served HTTPS or localhost origin on a recent Chrome should have it, while an http LAN-IP origin would not expose `navigator.gpu` ([Chrome WebGPU troubleshooting](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips), [What's new in WebGPU 121](https://developer.chrome.com/blog/new-in-webgpu-121); content rephrased for licensing). The fix is a Renderer_Readout in the Developer_Drawer plus a console note on fallback (diagnosis), a disabled/explanatory Cloud_Mode toggle when the active renderer cannot draw clouds (the UX rule), and the Canvas_LOD improvement: above the 64-atom threshold draw clouds for the 64 atoms nearest the Camera focus or Selection and glow for the rest if the budget holds. **Default to decide:** Canvas_LOD on when the measured budget holds; alternative: keep the plain glow and only show the readout and the explanatory toggle.
9. **Audio follow-ups (Requirement 42, §35).** The maintainer wants the audio-on preference remembered and the tool interactions audible. The fix stores an Audio_Arm preference in `ui.audio` so a returning user who had audio on gets it armed and started on the first gesture with the Soft_Start (the live master enable and the master mute stay unpersisted, so no AudioContext is created before the gesture and audio is unmuted on load), and adds a Tool_Channel to the Audio_Mixer for gentle tonal interaction sounds (a soft tick on grab and release, a hum rising with the tether force, a rising swoop on launch, tonal blips for place and erase using the element's Element_Note). **Defaults to decide:** the master mute stays unpersisted (justified: a stored mute would make an armed load silent with nothing in the default view to explain why, the same reasoning as Requirement 33.23); the Tool_Channel default level is modest (below the bond notes, like the clicks). Alternative: persist the master mute too, if the maintainer prefers a remembered mute over a remembered arm.

**Plan review (2026-12-06).** The maintainer approved the plan ("Most everything looks like good responses to my notes") with two refinements. Both are built inside the same task groups and still change no kernel file.

- **Aspect-ratio-aware framing (Req 36.8, 36.10–36.16; §29; tasks 28.3, 28.4).** Today the base scale `SimState.pxPerPm` is set once per scene load in `experimentSync.js` as `min(canvas.width / W, canvas.height / H) × 0.92`. That ignores the Ghost_Margin and the 3D projected footprint, and nothing recomputes it when the canvas changes shape (`sandboxCanvas.js` `watchResize` resizes the canvas only), so after a rotation the old framing can crop a wide box on a portrait tablet. The fix makes the Zoom_Fit the base scale itself, so zoom 1 is the Zoom_Fit in every view and on every canvas. The Zoom_Fit is computed from the box's projected aspect ratio and the Fit_Rect's (the canvas minus any docked panel columns), takes the limiting axis, and centres the box; it is recomputed on every resize, orientation change, fullscreen toggle, header collapse, dock change, and 2D/3D switch. A view at or beyond the old fit re-fits; a zoomed-in view keeps its drawn scale and its centre point. The rubber-band zoom-out limit is zoom 1, and the soft pan limit keeps part of the box in the Fit_Rect. Properties 43 (amended), 50, and 51.
- **Tool context with the autohiding Toolbar (Req 37.11–37.15, 38.6, 38.9–38.19; §27, §30, §31; tasks 29.1, 30.1, 30.2).** The maintainer agreed to manage tool context with the existing autohiding Toolbar. The Toolbar groups its Tools into three labelled, tinted Interaction_Contexts: Explore (a new Explore_Tool for select and inspect, whose one-finger drag pans, and a Fit_View button), Push/pull (the four existing push/pull Tools), and Build (Place, Erase, and Edit_Undo). While the bar is hidden, the Toolbar_Handle's Tool_Chip shows the active Tool's icon in its context tint, plus the chosen element for the Place_Tool; a tap on the handle summons the bar, and a tap on the chip returns to the Device_Default_Tool. A Mode_Chip ("Placing O", "Erasing") stays on the canvas while an editing Tool is active, so the scene is never edited by surprise. Two-finger Camera gestures work in every context because the §27 arbiter never reads the active Tool. Properties 52 and 53.

**Deferred and out of scope for tablet round 1.**

- The physics roadmap (radiation, X-ray and photon emission, electrons): parked for a separate maintainer discussion.
- Molecule_Stamps in the Element_Palette and the multi-finger-tap Add/Erase shortcut (§30; Req 37.10).
- Edit_Undo, only if re-adding an erased atom cannot reproduce its id deterministically for parity (§30; Req 37.9).
- Exploding erase: once the planned physics-expansion spec models nuclei (protons/neutrons/quarks), an Erase_Tool variant may release the atom's binding energy as an explosion that affects its neighbours; deferred to that spec.

### Tablet round 2 follow-ups (2026-12-08)

After checkpoint 33 the maintainer judged the Place_Tool and its Element_Palette far better than the legacy Spawn_Popover and its Periodic_Picker, which do not fit the current design, and asked for both to go. The maintainer also set when the file-size rule applies. Both changes stay in the UI and the process, so **no kernel file changes**; checkpoint 35 re-runs the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity to confirm they stay byte-identical. The round is built by task 34 and closed by checkpoint 35.

1. **Retire the Spawn_Popover and the Periodic_Picker (Requirement 43, §36).** The Toolbar `spawn` item, its popover container, the page's `#spawnPopover` markup, the Periodic_Picker overlay, their bindings, CSS, the `atom-plus` icon, the Toolbar_Label, and their tests go. The Element_Palette already holds the armed element and charge (task 30.1) and only mirrors them into the two selects, so the state move is the removal of that mirror; Shift+click already reads the palette. Each retired control is mapped in the §36 table: the element and charge selects are the palette's rows already, "+ Spawn" becomes the palette's Centre_Place (the keyboard-only way to add an atom), "+H⁺" is the palette's H at q = +1, "+OH⁻" is the drawer catalog's OH⁻ entry, and the picker's search, periodic layout, and greyed elements are dropped with reasons. **Defaults to decide:** keep a Centre_Place (alternative: drop "+ Spawn" outright, leaving no keyboard-only add); place it at the Free_Point nearest the Fit_Rect centre (alternative: the old ±40 × ±30 px random jitter, which can stack atoms). **Confirmed on 2026-12-11:** the maintainer accepted the Centre_Place as built ("That's fine, most of my testing will be on touch devices for this phase").
2. **File_Size_Gate timing (Requirement 19.9–19.14, §37).** Line count stands in for complexity: without a gate, files grow into tangles as features pile up, and nothing pushes back. The limits stay (code 150, tests 300, docs 500, after formatting). They become a gate each checkpoint runs after the feature's tests pass, decomposing any changed file over its limit before it commits. During a task, a file over its limit is a flag in the task report, not a blocker. §37 records what each check enforces, measured on 2026-12-08, including that `node scripts/spec.js docs` does not run the docs line check.

### Tablet round 2 follow-up: start-up loader and gate scope (2026-12-11)

After checkpoint 35 the maintainer gave three pieces of feedback. Task 36 builds the changes and checkpoint 37 closes the round. **No Physics_Kernel file changes.** The one Sim_Worker change is a `booting` message posted from the worker module in the browser, so checkpoint 37 re-runs the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity to confirm they stay byte-identical.

1. **Centre_Place confirmed (Requirement 43, §36).** "That's fine, most of my testing will be on touch devices for this phase." The Centre_Place and its nearest-Free_Point rule stay as built, and the two Centre_Place defaults are closed.
2. **File_Size_Gate scope (Requirement 19.15–19.18, §37).** "Definitely ignore scratch from spec checks, really only for code and tests and docs in the codebase and that's ignored." The gate drops `.check/` through `SPEC_IGNORE_DIRS` in `.env`. That one list feeds all four checks. Measured on 2026-12-11, the change takes the violations from 25 to 16: code 15 → 12, tests 1 → 1, docs 9 → 3, and imports clean before and after.
3. **Startup_Loader (Requirement 44, §38).** The maintainer saw old UI elements, the developer panel, and a header before the canvas took over, and asked for a loader. Reading the boot path found two causes:
   - The Tailwind Play CDN runtime builds its utility CSS asynchronously after the body is parsed, so the first paint has none of it.
   - The light-DOM custom elements show their children in place until their modules, about 427 unbundled files, have loaded.

   The page also has no failure path: a Wasm_Build fetch that fails inside the Sim_Worker leaves an empty canvas forever. The design puts an inline Startup_Loader first in `<body>` and hides everything else with inline CSS until Page_Ready. The loader reports six Boot_Stages from a pure model and shows a message with a Retry button on a failure or a 45 s Stage_Timeout. It sets `<html data-ready>` once after the first frame and records the stage times as performance marks.

   **Defaults to confirm:**
   - Keep the Tailwind runtime behind the loader. The alternative is a precompiled stylesheet.
   - A 45 s Stage_Timeout.
   - A 3 s cap on the web fonts.
   - Up to 2 s for the orbital layer before the first frame counts.
   - Retry reloads the page.

### Tablet round 3 (2026-12-15)

After checkpoint 37, subatomic-expansion built on this spec's shell. Its as-built notes record what changed for this spec:

- *Task 1.13.* The Inspector's Composition_Section and the Developer_Drawer box "Subatomic layer (this scene)", which sends the frame-stamped `subatomic` Command.
- *Task 3.13.* The Radiation Interaction_Context (`#facc15`), with the Radioactive_Source and the Geiger_Counter as loose Tools in the overflow, and a disabled face while the Subatomic_Layer is off. Its reason points to the drawer.
- *Task 3.28.* The Cloud_Chamber_View toggle in the Radiation group, labelled "Tracks" because "Chamber" was cut off at 10 px. It ranks first among the context controls in `OVERFLOW_ORDER`. The whole row now needs 1600 px, and at 768 px the Lab_Gallery opener sits in the "more" menu ("Lab in More on a portrait tablet", flagged for the maintainer).
- *Task 11.7.* The Element_Display_Records for all 118 elements (Jmol colours, IUPAC names, Pyykkö–Atsumi radii), with naming and drawing by the composition Z.
- *Task 11.10.* Composition_Clouds for every Z, with charge states from −2 up to the bare nucleus (`splatCharge.js::chargeStates` clamps to [minState(Z), Z]).

The maintainer's tablet round 3 feedback comes mostly from a Pixel Tablet. It becomes Requirements 45–52, built by tasks 38–41 and closed by checkpoint 42.

1. **Accordion toolbar groups (Requirement 45, §39).** Eight Toolbar_Groups replace the flat row and its "more" menu: App, Explore, Push/pull, Build, Radiation, Scene, View, and Sound, with Pause and Step pinned. A collapsed group is one Group_Button. A tap opens its Group_Tray inline when the row has room, and under the bar otherwise. One tray is open at a time. Under Auto_Expand, groups show their members inline as far as the width allows. On a phone the four Setting_Groups fold into one Menu_Group. A pure Group_Layout replaces `OVERFLOW_ORDER` and `overflowKeys`.
2. **View group (Requirements 46 and 52, §40).** The 2D/3D select moves from the Developer_Drawer's physics controls to a Projection_Toggle in the View group, next to the Cloud_Mode control. The View group also gets the Lobe_Style and Orbital_Colour controls, the Cloud_Chamber_View toggle renamed "Chamber view", and Fit_View. The Sound group gets a Mixer_Shortcut.
3. **Element-coloured orbitals (Requirement 47, §41).** A new Orbital_Colour setting defaults to Element_Colour. Each lobe takes the hue of its atom's Density_Mode colour, at two fixed OKLab lightnesses: light for the + phase and dark for the − phase. The − phase keeps its inner rim. Phase_Colour keeps today's amber and blue.
   - *"All gold with the occasional blue, I guess for polarity?"* No. The amber and the blue are the two signs of the orbital wave function, for example the two lobes of a p orbital or the small back lobe of a hybrid. They are the same for every element by design (task 23.3), because the labels name the atoms. The partial charge is only a tint of at most 25 %. Polarity has its own overlay, the drawer's Dipoles (Δχ) arrows.
4. **All 118 elements (Requirements 48 and 49, §42).** The Element_Palette's 16-element grid becomes a Periodic_Grid of all 118 elements, with the recent row kept. Where the cells are under 44 px, as on a phone or a portrait tablet, a Magnified_Row gives 44 px targets. The 97 elements without a kernel row place as Inert_Stand_Ins. Each element places as its Placement_Default (subatomic-expansion task 13.7), with a Half_Life_Badge when that nuclide is radioactive: oganesson places as ²⁹⁴Og, t½ 0.7 ms. The 16 page elements keep the existing addAtom path, and every other element uses subatomic-expansion's Z_Placement (`addAtomZ`, task 13.3).
5. **Iron flicker (Requirement 50, §43).** *"Is this a superposition or just some broken rendering?"* It is a rendering artefact. The Physics_Kernel is classical (Requirement 21.5): it holds no electron wave function, so nothing in the simulation can be in a superposition. The lobes are drawn each frame from the atom's element, composition, partial charge, and bonds. A flicker is the drawing switching between two pictures as those inputs change from frame to frame. §43 lists the candidate causes, the trace that tells them apart, and the fix: hysteresis on the drawn charge states and a stable lobe order.
6. **Subatomic switch where it is needed (Requirement 51, §44).** A Subatomic_Switch toggle leads the Radiation group, and a "Subatomic layer: off · Turn on for this scene" row heads the Composition_Section. Both send the existing frame-stamped `subatomic` Command. The Developer_Drawer box stays until task 43.1 moves it to the Scene_Panel.
7. **Chamber view (Requirement 52, §40).** "Tracks" becomes "Chamber view", with a one-sentence description in its name and tooltip and a "Chamber view · atoms hidden" heading on the chamber legend. The track analysis panel is subatomic-expansion's Radiation_Analysis (its Requirements 44–47, tasks 13.17–13.23), with an Energy_Histogram, a Detector_Plot, and track inspection. Its toggle joins the Radiation group; the panel is not part of this spec.

**Kernel and parity.** This round edits no Physics_Kernel file and adds no input channel. A parallel revision of subatomic-expansion (its post-checkpoint-4 revision, tasks 13–14) builds what the palette needs, and its tasks.md and design (Component 23, OD20, OD22) already record the coordination with this spec:
- *Z_Placement* (its Requirement 41, task 13.3): the `wasm_add_atom_z` export, the Sim_Worker `addAtomZ` Command, logged frame-stamped, the Commands_File `addAtom` entry with `protons` and `neutrons`, the page's `wasmAddAtomZ`, and the parity cases.
- *Placement_Defaults* (its Requirement 43, task 13.7): per Z, the N and the rule, served as `PLACE` and `placeOf(z)` (`{ n, a, reason }`) by `src/data/elementsAll.js`, with `placementNeutrons` and `placementWhy` in `src/data/elementPlacement.js`.
- *The Radiation_Analysis toggle* (task 13.17), an `analysis` item in the Radiation context.
- *The decay-off note* (OD20), shown beside this spec's Inspector Subatomic_Switch.

Task 41.1 routes the palette through Z_Placement. Tasks 13.3 and 13.7 landed at subatomic-expansion's checkpoint 14 (2026-12-17), so task 41 no longer waits; it confirms that the vendored Wasm_Build exports `wasm_add_atom_z` before it starts. The 16 page elements keep `addAtom` (OD22), so the Golden_Test output, the start-of-feature hashes, and the existing parity cells stay byte-identical.

**Process.** The line limits (code 150, tests 300, docs 500) are the File_Size_Gate of checkpoint 42 (Requirement 19.9–19.14). During tasks 38–41 and 43–45 a file over its limit is a flag in the task report. Several files the round touches are at or near the limit today: `toolbarItems.js`, `app-toolbar.js`, and `appToolbarActions.js` are at 150 lines, and `appToolbarTemplate.js` is at 149. `inspectorCompPanel.js` is at 128 lines, since subatomic-expansion's checkpoint 14 moved its DOM writers to `inspectorCompDom.js`.

**Defaults to confirm.** Each is recorded with its alternative in the section named.

- *Groups (§39).* The membership of the glossary entries, with Fit_View and the Toolbar_Labels setting in View and the brand glyph on the App group at the start of the row. The Setting_Group tints: Scene `#f472b6`, View `#a78bfa`, Sound `#2dd4bf`, and App `#cbd5e1`. The Expand_Order (Push/pull, Build, Radiation, Scene, View, Sound, App) and the Fold_Order (App, Sound, View, Scene, Radiation). Auto_Expand as the default Group_Mode.
- *Group behaviour (§39).* A tray opens inline when the row has room, and under the bar otherwise. A tray closes after each member choice, cycling controls included. A press outside a tray closes it and still reaches the canvas, as an outside press on today's popovers does.
- *Colour (§41).* Element_Colour as the default. The Element_Hue taken from the Density_Mode colour, so the 16 page elements keep the page palette (H sky blue `#38bdf8`) rather than Jmol CPK (H white). The tones at OKLab L = 0.86 and 0.62. The neutral threshold at OKLCH chroma 0.03. The − rim as the second cue.
- *Palette (§42).* The Magnified_Row below 44 px cells, rather than a full-size table that scrolls sideways. RECENT_MAX kept at 4. The Placement_Default of subatomic-expansion (OD21), which gives ²⁹⁴Og (t½ 0.7 ms) as in the brief's example. The brief's wording, the natural-nuclide rule of task 11.3, would give ²⁹⁵Og (t½ 680 ms, an estimated mass). The 16 page elements on `addAtom` and the rest on Z_Placement (subatomic-expansion OD22).
- *Flicker (§43).* A display-charge filter with τ = 0.25 s, state hysteresis at 0.08 (enter) and 0.02 (leave), and a pair band of h = 0.1 e. The final values follow the diagnosis.
- *Subatomic switch (§44).* The Radiation group, not View, holds the toolbar switch, because View controls are render-only and the switch changes physics. The Developer_Drawer box is kept by task 39.3, and task 43.1 moves it to the Scene_Panel (§46).

### Tablet round 3 additions (2026-12-17)

**subatomic-expansion's group 13 has landed.** Its checkpoint 14 (`01fd829`) finished group 13 after round 3 was written. What changed for this spec, and how tasks 38–41 are amended:

| Landed in subatomic-expansion | Where it is in the code | Amendment to round 3 |
|---|---|---|
| The Radiation_Analysis toggle (task 13.17) | `ANALYSIS_ITEM` (`analysis`, a toggle, Toolbar_Label "Analysis") in `toolbarRadiation.js`, after `chamber`. `CONTEXTS.radiation.items` is `source geiger chamber analysis`. `radiationFace` leaves `analysis` enabled while the layer is off | Task 38.1 takes `chamber` out to View and keeps `analysis`. Task 39.3 puts `subatomic` first. The Radiation group is then `subatomic source geiger analysis` (§39) |
| The Radiation_Analysis panel (tasks 13.17–13.22) | `src/components/organisms/radiation-analysis/`, added to `#panelLayer` on open by `sandboxRadiationAnalysis.js`, removed on close, and closed on every load. A keyboard close focuses its toggle "or the more button holding it" | Task 38.2 sends that focus to the Group_Button holding the toggle, or to the Menu_Group, and does the same for `sandboxPanelsMenu.js::focusMenuItem` |
| `analysis` in the overflow order | `OVERFLOW_ORDER` in `appToolbarOverflowKeys.js` ranks it first of the context controls. Checkpoint 14 measured Step in "more" at 768 px, Audio at 1280 px, and the Developer_Drawer button at 1440 px; everything fits at 1600 px (its finding 6) | Task 38.2's Group_Layout replaces this. Pause and Step are Pinned_Controls at every width |
| More toolbar tests that reach controls through "more" | `app-toolbar-audio`, `-brand`, `-clouds`, `-hide`, `-move`, and `-tip`, beside the tests §39 lists | Task 38.2 migrates them too |
| The Decay_Speed_Control (task 13.5) | `mountDecaySpeed(host, { before })` in `src/sim/decaySpeedControl.js`. Its one shared state is in `decaySpeedStore.js`, and its Commands and Auto loop are in `decaySpeedState.js`. It is mounted in the Composition_Section before `#inspCompWhy` (`inspectorCompDecaySpeed.js`) and in the Radiation_Analysis header, and it hides itself while the layer is off | Task 39.3 puts the Subatomic_Switch above it. The Scene_Panel adds a third mount (§46) |
| The layer-off note (task 13.7, OD20) | `src/sim/inspectorCompLayer.js` (pure: `layerFields`, `DECAY_OFF_NOTE`, `DECAY_OFF_WHY`). `inspectorCompPanel.js` writes the note into the text of `#inspStability` and sets `data-decay="off"`. The hook for this spec is the header span that holds `#inspStability` and `#inspStabilityTag`: the toggle mounts after the tag | Task 39.3's row is the new `src/sim/inspectorCompSwitch.js`, since the name `inspectorCompLayer.js` is taken, and it mounts in that span. There is no `#inspCompLayerNote` slot. `DECAY_OFF_WHY` names the Inspector's switch in place of the drawer's (§44) |
| Z_Placement and the Placement_Defaults (tasks 13.3, 13.7) | `wasmAddAtomZ` in `src/sim/wasmBridgeAddAtomZ.js`, re-exported by `wasmBridgeCommands.js`. It registers the pending page atom and resolves `{ slot, code }`. The codes are `Z_PLACEMENT_RESULTS` in `simCoreAddAtomZ.js`. The defaults are `PLACE` and `placeOf(z)` (`{ n, a, reason }`) in `src/data/elementsAll.js`, with `placementNeutrons(z)` (−1, the Natural_Mode, for `abundant`) and `placementWhy(z)` in `src/data/elementPlacement.js` | Task 41 no longer waits on them, and uses these names (§42) |

**Three additions (Requirements 53–56, §45–§47).** The maintainer asked for three more things. They are built by tasks 43–45, which run after task 41 and before checkpoint 42, so the checkpoint covers them.

1. **Scene_Readout (Requirement 53, §45).** A compact, labelled readout beside the Scale_Bar: the Bath_Temperature, the Sim_Speed or "Auto ×…", and the simulated time per second, or "paused". It has a collapsed and an expanded state, and a tap opens the Scene_Panel. It takes one of two Readout_Slots clear of the gizmo, the Rate_HUD, the Toolbar, the Mode_Chip, and the chamber legend, and sends nothing.
2. **Scene_Panel (Requirement 54, §46).** A Floating_Panel opened from the Scene_Readout and from the Scene group. It holds the bath, the Thermostat and γ, the Speed_Ceiling and Auto_Speed, a Decay_Speed_Control, the "Subatomic layer (this scene)" box, the Scene_Facts, and Reset scene. The moved controls leave the Developer_Drawer, which points to the panel. Every change uses an existing Command.
3. **Auto_Speed (Requirements 55 and 56, §47).** A governor that lowers the Sim_Speed on a √2 Speed_Ladder when the render rate falls below 85 % of the Display_Rate or the worker cannot keep up, and raises it after 5 s of Headroom. It never goes above the user's Speed_Ceiling. Hysteresis bands, dwell counts, Failed_Level memory, and a Render_Bound latch stop it oscillating. It never changes the 0.25 fs timestep.

**What the code says about speed, the timestep, and the HUD (detail in §45–§47).**
- *Sim speed today.* `SimState.simSpeed` is the worker's multiplier of 60 Kernel_Frames per wall second, read back from the Snapshot header (`H.SPEED`, −1 for max). 1× is 60 frames of 1.5 fs, 90 fs of simulated time per second. Max steps as fast as the kernel goes in 8 ms slices. The page sends it with the `speed` Command (`wasmSetSpeed` → `simClient.setSpeed`). It is not persisted: each load runs at 1×. The measured rate is `SimState.simStepsPerSec` (`H.STEPS_PER_SEC`, 500 ms windows, 0 while paused). It is lower than asked for when the kernel cannot keep up, because the worker drops a debt older than 1 s.
- *`SimState.timeScale`* is a different, legacy 0–1 page factor that nothing lowers any more. It only scales the Finger_Speed_Map and drives the hidden `#speedBadge`. The glossary's Time_Scale, the ratio of wall time to simulated time, is 1.1 × 10¹³ at 1×.
- *Timestep.* `DT` = 0.25 fs and `N_SUB` = 6 are compile-time kernel constants. The thermostat coefficients and the Charge_Model interval derive from them. Nothing at run time changes them.
- *Rate_HUD.* `<sim-hud>`, bottom-right, shows the preset, the worker's steps per second, the render fps (`noteRenderFrame`, 500 ms windows), and the frame, every 250 ms. The page does not estimate the display's refresh rate, so §47 adds the Display_Rate.
- *Bath temperature.* Today the Snapshot does not carry it. `SimState.bathTemp` is the page's last sent or scene value. Two cases differ from the kernel. A `thermal_pulse` ignition (methane_burn_3d) moves the kernel's bath to 3000 K for 2000 frames. After a `thermal` ignition load (peroxide_decomp), the page's label shows 450 K while the kernel stays at 220 K. **Decided by the maintainer (2026-12-17):** the page shows the kernel's actual value through a read-only export that subatomic-expansion adds in its task 15.23 (its Requirement 63, Component 33). It is `wasm_get_bath_temp()`, carried in the Snapshot header field `H.BATH_T` (layout version 3) and mirrored as `SimState.kernelBathTemp`, in kelvin. §45 reads that mirror and keeps no page model of a pulse.
- *The rule Auto_Speed refines.* "A slow render frame … never lowers kernel steps per second" (Requirement 18.4). It still holds with Auto_Speed off, and the isolation row runs that way (Requirement 56).

**Room for subatomic-expansion's group 15.** Group 15, written in parallel, adds Emitter_Markers, a Beam_Control, a Nuclide_Population mode, and a Nucleus_View.
- *Radiation group.* It has 4 members: `subatomic`, `source`, `geiger`, and `analysis`. In the §39 estimate it expands inline at 1024 px with no entry to spare (19 of about 19), so a fifth member makes it a Group_Button at 1024 px, one more tap. At 768 px and 390 px it is a Group_Button already. A fifth member therefore costs nothing at 768 px and one tap at 1024 px.
- *Recommended placement, so that none needs a toolbar member.* The Beam_Control goes in the Radioactive_Source's palette, which already offers the proton beam. The Nuclide_Population mode goes in a Radiation_Analysis mode beside Energy, Detector, Tracks, and Spectrum. The Nucleus_View goes in the Composition_Section's body as a `<details>` under the Decay_Speed_Control, so the Inspector's `window` stays within 40 % of the layer height. The Emitter_Markers are canvas overlays and need no control. A View-group toggle is also possible: View has 8 members and stays a Group_Button at every reference width, so a ninth member changes no row.
- *Inspector.* After task 39.3 the Composition_Section header holds the stability line, its Illustrative_Marker, and the Subatomic_Switch, and wraps under the title on a narrow panel. Group 15 should not add to that header.
- *Bottom-left corner.* After task 45 it holds the Orientation_Gizmo, the Scale_Bar, and the Scene_Readout. Canvas overlays that group 15 draws near the bottom-left (an emitter legend, for example) should register a Readout_Obstacle box, as the chamber legend does (§45).

**Defaults to confirm.** Each is recorded with its alternative in the section named.
- *Readout (§45).* Simulated time per second in the collapsed face, and per rendered frame in the expanded one. A DOM readout anchored on the Scale_Bar's widest box. Collapsed on a first load. (The bath source is no longer a default to confirm: the maintainer chose the kernel's value through subatomic-expansion's read-only export, §45.)
- *Panel (§46).* A Floating_Panel for the controls, with the Scene_Readout as the fixed fixture. Declared closed in `src/index.html`, so the moved controls keep their ids. A Thermostat switch that sends γ = 0 and restores the kept γ. The moved controls leave the drawer, which points to the panel. The Scene_Panel opener first in the Scene group, which may stop the Scene group expanding at 1280 px.
- *Auto_Speed (§47).* On by default. The thresholds 0.85 and 0.95 of the Display_Rate and 0.90 and 0.97 of the asked-for steps. Dwell counts of 3 windows down and 10 up, with a 2-window warm-up, a 10 s probe window, and a 3 % no-effect margin. The √2 Speed_Ladder with a 0.25× floor. The Finger_Speed_Map left at the 1× rate.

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
- **Tablet round 1 follow-ups** (tasks 28–33) touch: the pointer router and gesture model (`src/pages/sandbox/sandboxFieldRoute.js`, `sandboxFieldGesture.js`, a new `sandboxFieldArbiter.js`) and the camera (`sandboxFieldCamera.js`, a new `sandboxFieldCameraLimit.js`); the Canvas_Renderer grid, scale bar, box boundary, and ghost passes (new `src/sim/renderGrid.js`, `renderScaleBar.js`, `renderGhost.js`; `rendererFrame.js`, `renderer.js`, `rendererAtomPass.js`, `rendererBonds.js`); the Place_Tool and Erase_Tool (`src/sim/trapToolRegistry.js`, new `src/sim/sceneEdit*.js` and a palette component, routed through the existing `atomManager.js`/`wasmBridgeCommands.js`/`simCoreSceneCmds.js`); the Toolbar labels, handle, brand button, and overflow fix (`src/utils/toolbarItems.js`, `src/components/organisms/app-toolbar/*`, `src/index.html`); the Floating_Panel grip, direct-transition buttons, and Panels_Menu (`src/components/molecules/floating-panel/*`, `src/utils/panelState.js`, `sandboxPanels.js`); the Renderer_Readout and Canvas_LOD (`src/sim/splat/splatChoice.js`, a new `splatLod.js`, `sandboxOrbitals.js`, the drawer); and the audio arm and Tool_Channel (`src/utils/audioChannels.js`, `audioPrefs.js`, a new `audioTool.js`, `audio-mixer`). No kernel file changes.
- **Tablet round 2 follow-up** (task 36) touches the following. No kernel file changes.
  - The page order and inline loader: `src/index.html`.
  - The boot-stage model and controller: new `src/utils/bootStages.js` and `src/pages/sandbox/sandboxBoot*.js`.
  - The stage reporters: `src/pages/sandbox/sandbox-view.js`, `src/sim/wasmBridge.js`, `src/sim/simClient.js`, `simClientInbox.js`, `simClientPort.js`, the browser branch of `src/sim/simWorker.js`, and `src/sim/presets.js`.
  - Two committed Playwright wait helpers (`scripts/perf/perfProbe.js`, `scripts/diag/orbitalGalleryPage.js`) and the `shellFrame` helper of `app-toolbar-brand.test.js`.
  - The `SPEC_IGNORE_DIRS` line of `.env`.
- **Tablet round 3** (tasks 38–41) touches the following. No Physics_Kernel file changes in this spec; Z_Placement and the Placement_Defaults are the subatomic-expansion dependencies of §42.
  - The toolbar model: new `src/utils/toolbarGroups.js` and `toolbarGroupLayout.js`; `toolbarItems.js`, `toolbarContexts.js`, `toolbarRadiation.js`, `toolbarText.js`, `toolbarState.js`, `uiIcons.js`, and new item modules beside them (`toolbarView.js`, `toolbarSound.js`).
  - The toolbar component: `src/components/organisms/app-toolbar/*`, where `appToolbarOverflow.js` and `appToolbarOverflowKeys.js` give way to `appToolbarGroups.js`, plus its CSS and tests.
  - The view controls: `src/components/molecules/physics-controls/*` (the 2D/3D select leaves), a new `src/pages/sandbox/sandboxProjection.js`, `sandboxLobeStyle.js`, a new `sandboxOrbitalColour.js`, `sandboxViewPersist.js`, `sandboxEventsToolbar.js`, and `src/index.html` (the drawer radios).
  - The splat renderer: `src/sim/splat/splatCharge.js`, a new `splatElementTone.js`, a new `splatOrbitalColour.js`, a new `splatChargeDisplay.js`, `splatMixtures.js`, `splatInstances.js`, `splatLobes.js`, `splatLobeTone.js`, `splatCanvasLobe*.js`, `splatLod.js`, `splatLabel.js`, and the Orbital_Gallery (`scripts/diag/orbitalGallery*.js`).
  - The palette and placement: `src/pages/sandbox/sandboxPalette*.js`, a new `src/sim/periodicLayout.js`, a new `src/sim/atomPlacer.js`, `src/sim/sceneEditMru.js`, `src/sim/atomManager.js`, `sandboxEdit.js`, and `src/sim/inspectorComp.js` (the Inert_Stand_In label). They call subatomic-expansion's `wasmAddAtomZ` and read its Placement_Defaults through `placeOf`, `placementNeutrons`, and `placementWhy`.
  - The Subatomic_Switch: `src/sim/inspectorComp*.js` (a new `inspectorCompSwitch.js`, and `inspectorCompLayer.js`'s `DECAY_OFF_WHY`), `src/pages/sandbox/sandboxSubatomicToggle.js`, `sandboxFieldRadiationGate.js`, and the chamber legend (`src/sim/rendererTracksLegend.js`).
- **Tablet round 3 additions** (tasks 43–45) touch the following. No Physics_Kernel file changes, and no Command type is added.
  - The Scene_Panel: `src/index.html` (the panel, and the moved drawer rows), `src/utils/panelState.js` (the declared `closed` default), `src/components/molecules/physics-controls/*` (the speed, bath, and γ rows leave), new `src/sim/simSpeed.js`, `src/sim/sceneFacts.js`, and `src/pages/sandbox/sandboxScenePanel.js`, `src/sim/experiments.js` (`loadedSceneSeed`), new `src/utils/toolbarScene.js`, `toolbarItems.js`, `toolbarGroups.js`, `toolbarText.js`, `uiIcons.js`, and `sandboxEventsToolbar.js`.
  - Auto_Speed: new `src/sim/autoSpeed.js`, `src/sim/displayRate.js`, `src/utils/sceneState.js`, and `src/pages/sandbox/sandboxAutoSpeed.js`; `src/sim/wasmBridgeStatus.js` (`noteRenderFrame`'s interval ring and window hook); and `scripts/perf/simFps.js`, `perfBudgets.js`, and a new `perfAutoSpeed.js`.
  - The Scene_Readout: new `src/sim/sceneReadout.js` and `src/sim/sceneReadoutLayout.js`, `src/sim/renderScaleBar.js` (`scaleBarSlot`), `src/sim/rendererTracksLegend.js` (its box), new `src/components/molecules/scene-readout/`, `src/pages/sandbox/sandboxCanvas.js`, `sandbox-view.js`, and `src/index.html` (`#speedBadge` goes).
  - The kernel's bath on the page (task 45.2): `src/sim/uiReadouts.js` (`updateThermalBathUI` reads `SimState.kernelBathTemp`), a re-run from `src/sim/snapshotTick.js`, and `src/sim/experimentSync.js` (the `thermal` branch goes). They read subatomic-expansion task 15.23's mirror. That task owns the export, `H.BATH_T`, the decoder, and `wasmBridgeMirror.js`, and this spec edits none of them.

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

### 12. Audio_Engine (Phase 3, `src/utils/audioSynth*.js`; Req 23, revised at checkpoint 24; tone revised at checkpoint 18, see §26)

> **Revised at checkpoint 18 (Req 33, §26).** The tone layers below are reworked after the maintainer's listening review: the Ambient_Bed becomes a tonal Element_Chord pad and the aggregated-bin texture a tonal strum (no broadband noise by default), the per-species voice is pitched by the Element_Note of the element's periodic-table position instead of the reference spring, collision clicks need a Contact_Partner and get their own voice budget, the bond midpoint uses the minimum image, and a Soft_Start keeps audio off and unmuted on every load with a fade-in. The bond form and break notes (`audioNotes.js`, `audioPitch.js`, `audioScale.js`) are kept exactly. §26 holds the detail; the built-vs-deferred table below is updated in place.

Extends the existing `audioSynth.js` (today a one-shot `playQuantumSound`) into a Snapshot-reading Audio_Engine, off by default, that turns bonds, collisions, species vibration, temperature, and reactions into sound without a cacophony. It reads Snapshots only and calls no Physics_Kernel function on the main thread (Req 23.6), so it cannot touch determinism or parity. The build is split across sibling modules under the 150-line rule: `audioEngine.js` (the graph and the per-frame update), `audioBus.js` (the Master_Bus), `audioVoices.js` (the Voice_Budget and stealing), `audioEvents.js` (Snapshot event extraction and Event_Aggregation), `audioScale.js` (the Consonance_Scale quantisation), `audioAmbience.js` (the Ambient_Bed and Temperature_Coupling), `audioPan.js` (spatial and focus attenuation), `audioPrefs.js` (the `ui.audio` record), `audioMixer.js` (the Audio_Mixer model and the Calm_Preset), and the `src/components/molecules/audio-mixer` Developer_Drawer section; `audioSynth.js` holds the page's engine, reader and mixer and re-exports the public names so existing callers (`bondManager.js`, `reactionRules.js`, `reactions.js`) keep working.

**The maintainer's concern (checkpoint 24).** "Now to see if we can make sound without causing a cacophony. I bet the overall volume needs to scale with total temperature maybe too." The chain below answers both: an anti-cacophony pipeline, and Temperature_Coupling as the overall-volume law. The maintainer invited other ideas, so the scale choice, the temperature coupling, and the mixer levels are all exposed for tuning, and a WAV feedback renderer (task 17.6) lets the maintainer listen to representative scenes and steer the tuning.

**Signal graph.** `WebAudio` nodes, created lazily on the first enable gesture (the audio context stays suspended until then, Req 23.1; the existing `initAudioIfNeeded` gesture rule is kept):

```text
per-event voices ─┐
ambient bed ──────┼─▶ submix gains (events, collisions, ambience) ─▶ master gain ─▶ limiter (DynamicsCompressor) ─▶ ceiling (WaveShaper, −1 dBFS) ─▶ destination
reaction cue ─────┘
```

As built after §26 (tasks 26.5 and 26.6 and its retune), each source feeds its own Mixer_Channel gain ahead of its submix, a fixed output gain precedes the limiter, a fixed makeup trim follows it, and the Soft_Start fade is the last stage:

```text
source ─▶ Mixer_Channel gain ─▶ submix (√N) ─▶ master × coupling ─▶ output gain ─▶ limiter ─▶ makeup trim ─▶ ceiling ─▶ Soft_Start fade ─▶ destination
```

- **Event extraction and aggregation (`audioEvents.js`, Req 23.8, 23.9; task 17.2).** Each frame the engine reads the Snapshot's bond-event records (`EVENT_STRIDE` = 3: `id_a, id_b, kind` ±1, already carried in the triple buffer, `simProtocolLayout.js`) and derives collision events from per-atom velocity changes between the last two Snapshots. Events are binned per frame and per spatial region (a coarse grid over the view, keyed by screen cell), and the per-cell count drives a rate measure. Below the Event_Aggregation rate threshold each bin plays its events as individual notes/clicks; at or above it the bin plays one textured voice (a short filtered-noise grain whose density and brightness rise with the bin's rate), so a knallgas burst is a rush of texture, not hundreds of separate clicks (Req 23.9). The formed/broken counters in the Observables stay exact; only the per-voice detail is capped.
- **Voice budget and stealing (`audioVoices.js`, Req 23.10; task 17.1).** At most `VOICE_BUDGET` (8) event voices sound at once. Each candidate event gets a priority from its energy (bond energy, or impact speed for a collision) and its proximity to the Camera focus or the Selection. When all voices are busy, a new higher-priority event steals the lowest-priority sounding voice (a quick release to avoid a click); a lower-priority event is dropped. The ambient bed and the reaction cue are on their own fixed voices outside the budget.
- **Consonance (`audioScale.js`, Req 23.11, 23.12; task 17.2).** Every event pitch is quantised to the current Consonance_Scale (a pentatonic default, plus a few modes). The raw pitch comes from the bond type and the species vibrational frequency (heavier isotope lower, Req 23.2, 23.3); quantising snaps it to the nearest scale degree in the audible band, so simultaneous notes harmonise instead of beating. The key or mode is a mixer choice (Req 23.12). `quantise(freq, scale, key)` is a pure function (a property test, monotone and idempotent on in-scale pitches).
- **Master bus and loudness (`audioBus.js`, Req 23.13, 23.14; task 17.1).** The Master_Bus runs the master gain into a `DynamicsCompressorNode` set as a limiter (`LIMITER`: threshold −12 dB until the task 26.6 retune, −4 dB since; hard knee, ratio 20:1, attack 2 ms, release 150 ms), then a ceiling stage: a `WaveShaperNode` whose curve (`ceilingCurve`) is the identity up to 75 % of the ceiling and a tanh saturation toward it above, never leaving ±`CEILING` (−1 dBFS, ≈ 0.891). The compressor holds the loudness down; the WaveShaper is what guarantees the peak output never exceeds the limiter ceiling for any input, including the compressor's attack overshoot, which a gain stage cannot (an OfflineAudioContext render test, task 17.8). Since task 26.6 a fixed makeup trim between the compressor and the ceiling cancels the compressor's automatic makeup gain, so a signal under the threshold passes at unity, and since its retune a fixed output gain (`OUTPUT_DB` = +20 dB) sits before the compressor and the threshold is −4 dB, so the trim is −2.28 dB (−6.84 dB at −12 dB; §26). Above the limiter, the summed event loudness is normalised by event density: the events submix gain is scaled by a sub-linear law of the active voice count N (`eventGain(N) = base / √N`, equivalently −3 dB per doubling), so many simultaneous events do not grow louder in proportion to N (a monotone-but-sub-linear property test and an OfflineAudioContext RMS test, Req 23.14).
- **Temperature-coupled ambience (`audioAmbience.js`, Req 23.15, 23.16; task 17.3).** The Ambient_Bed is a filtered-noise (or granular) voice whose density and filter brightness rise with the newest Snapshot's bath or kinetic temperature (`OBS_T`). The master or ambient level follows Temperature_Coupling, a perceptual curve `level(T) = clamp(a·log(1 + T/T0), 0, cap)`: silent at 0 K, non-decreasing in T, and capped, so a hot scene is fuller but never runaway (a monotone, capped property test; Req 23.16). This is the maintainer's "overall volume scales with total temperature" made concrete. A mixer toggle switches the coupling off (then the master level is the mixer fader alone).
- **Spatial and focus attenuation (`audioPan.js`, Req 23.17; task 17.4).** Each event voice is panned by its screen x (a `StereoPannerNode`, left−right from the canvas position) and attenuated by its distance from the Camera focus, by the Focal_Slab (an out-of-slab event is quieter, matching the visual defocus), and by the locality region (an event outside the region is muted). The selected molecule's events get a small loudness emphasis so the thing the user is watching stays audible. All of this reads the same `view` transform the renderer uses; it sends no Command.
- **Reaction cue (`audioEvents.js`, Req 23.18; task 17.2).** A net exothermic burst — a downward spike in the Snapshot potential energy / a cluster of exothermic bond-formation events in one frame — plays one distinct, tasteful cue (a soft swell), rate-limited (a minimum interval and a cooldown) so repeated bursts do not stack into noise.
- **Master enable: the Toolbar Audio toggle (`sandboxEventsControls.js` `toggleAudio`, Req 4.1, 17.4, 23.1; task 17.5).** The toggle is the only master enable, and audio is off by default and on every load (`SimState.audioEnabled` starts false and is never stored). On runs `initAudioIfNeeded()` inside the click, the user gesture the autoplay policy needs: the first time it creates the AudioContext, builds the graph and the Snapshot reader; later it resumes a suspended context. No Web Audio, or a context that throws, leaves the toggle off and warns. Off runs `stopAudio()`: `engine.disable()` fades every event voice and glides the master to 0, the reader fades the species voices and the Ambient_Bed, and `SUSPEND_AFTER_MS` (250 ms) later the context is suspended unless audio was turned on again. (Before task 17.5 the off only cleared `SimState.audioEnabled` and never disabled the engine.)
- **Audio_Mixer (`audioMixer.js` + `<audio-mixer>`, Req 23.5, 23.12, 23.19; task 17.5).** A Developer_Drawer section, "Audio mixer" (`data-dd-section="audio"`, after the render toggles in `src/index.html`), opened with the Toolbar's developer button; a Developer_Drawer section rather than a Floating_Panel because the mixer is not a Default_Tool (Req 4.2). It has master, ambience, events and collisions faders (`engine.setLevel`; ambience, events and collisions each drive their own submix gain), a master mute (`engine.setMute`), the Consonance_Scale and key selectors (the reader's `setConsonance`, so every event pitch reaches `quantise` on the new scale), a "Volume follows temperature" checkbox for the Temperature_Coupling (`engine.setTempCoupling`), and a Calm button for the Calm_Preset. Every control has a 44 px target and an accessible name, and the mixer has no motion of its own. A short hint names the Toolbar's speaker button as the master enable. (Revised at task 26.6: the four faders become a master row and one row per Mixer_Channel, each with a fader, a mute and an activity meter, plus a Reset mix button; §26.)
- **Calm_Preset (`audioMixer.js`; per channel since task 26.6, `audioMixerState.js`, §26).** On, it caps each fader at `CALM_LEVELS` (master 0.7, ambience 0.4, events 0.3, collisions 0.2), never raising one: from the defaults (0.8, 0.5, 0.7, 0.5) the events drop 7.4 dB and the collisions 8 dB. (Since the task 26.6 retune it caps every Mixer_Channel at 0.6 of its default and the master at 0.7, §26.) It also switches the Temperature_Coupling to `CALM_CURVE` = { a = 0.75·a₀ ≈ 0.182, T0 = 50 K, cap = 0.6 }, so the coupled master is ≈ 0.36 of its fader at 300 K (standard 0.47), ≈ 0.56 at 1000 K (0.74), and at most 0.6 (−4.4 dB) from ≈ 1290 K up. The curve is applied at once through the ambience's runtime setter (`setCurve`), not at the next Snapshot. Off restores the standard curve and the faders from before Calm was turned on in this session; after a reload there are none to restore, so the faders stay. A fader moved while Calm is on keeps the preset and its curve.
- **Persistence.** The mixer state persists in the `ui.audio` record (`audioPrefs.js` over `uiPersist.js`, written on every change): the four faders (revised to per-Mixer_Channel levels at §26, task 26.6), the scale and key, the Temperature_Coupling on/off, and the Calm_Preset flag. The master enable is never stored, so audio is off on every load (Req 17.4). The master mute lasts for the session too: a stored mute would make a later enable silent with nothing in the default view to say why.
- **Reduced_Motion (Req 23.19).** Nothing in the mixer or the engine enables audio or responds to `prefers-reduced-motion`; only the Toolbar toggle's click enables it. While Reduced_Motion is active, audio therefore stays off and unchanged: no AudioContext is created, and the mixer's controls set levels without turning audio on (`audio-mixer-state.test.js`).
- **Feedback loop (`scripts/diag/audioClips.js`, Req 23 maintainer review; task 17.6).** A dev script renders short clips with an `OfflineAudioContext` for representative scenes — knallgas ignition, `water_liquid` ambience, a Force_Hand bond break — driving the Audio_Engine from recorded Snapshot sequences and writing WAV files to `.check/` for the maintainer to listen to and give feedback, the same review pattern as the Orbital_Gallery.

**Layers built and deferred (Req 23.7; current at checkpoint 27, through task 26.7).** The mixer, spatial panning, the temperature texture, and the reaction swell were deferred before checkpoint 24; they are built in the minimal forms above because they are what prevents the cacophony.

| Layer | State | Where |
|---|---|---|
| Master_Bus: master gain and mute, limiter, −1 dBFS WaveShaper ceiling | built (17.1); the Soft_Start `fade` stage after the ceiling (26.5), the makeup trim after the limiter (26.6), and the fixed +20 dB output gain before it with the threshold at −4 dB (26.6 retune) added at §26 | `audioBus.js`, `audioLimiter.js`, `audioSoftStart.js` |
| Voice_Budget (8 notes) with priority stealing, events submix base/√N | built (17.1); a separate 4-voice collision budget added at §26 (26.4) | `audioVoices.js`, `audioEngine.js` |
| Bond form and break notes | built (17.2); **kept unchanged at checkpoint 18** (Req 33.1) | `audioNotes.js`, `audioPitch.js` |
| Event_Aggregation and the aggregated-bin texture | built (17.2); the bin texture became a **tonal strum** at §26 (26.3), `AGG_RATE` retuned from 180 to 60 ev/s with a two-event floor and a budget-pressure rule (Req 33.8, 33.9) | `audioEvents*.js`, `audioStrum*.js` |
| Collision clicks | built (17.2); reworked to need a **Contact_Partner**, a crisper transient, and the separate budget at §26 (26.4) (Req 33.17–33.21) | `audioEventsHit.js`, `audioNotes.js` |
| Consonance_Scale (six scales, twelve keys) | built (17.2) | `audioScale.js` |
| Per-species voice | built, reference-spring pitch (17.2); **re-pitched by the Element_Note** at §26 (26.1), superseding Req 23.2's pitch source (Req 33.16); **folded into the Element_Chord pad** at §26 (26.2, Req 33.30), `audioSpecies.js` keeping only the census | `audioSpecies.js`, `audioChord.js`, `audioElement.js` |
| Element_Note mapping (period/group/block → quantised note) and Isotope_Step | **built at §26 (26.1), new** (Req 33.10–33.16) | `audioElement.js` |
| Reaction cue (rate-limited swell) | built, minimal (17.2); gated off during Soft_Start (Req 33.25) | `audioEventsCue.js` |
| Ambient_Bed | built as filtered-noise grains (17.3); **replaced by the tonal Element_Chord pad with ducking**, built at §26 (26.2) (Req 33.2–33.7) | `audioAmbience*.js`, `audioChord*.js` |
| Temperature_Coupling | built, minimal (17.3); **curve unchanged**, now drives Element_Chord brightness and movement, not noise density (Req 33.4) | `audioAmbience.js` |
| Spatial panning and focus/slab/locality attenuation | built, minimal: stereo pan and gain (17.4) | `audioPan*.js` |
| Audio_Mixer with the Calm_Preset, `ui.audio` | built, minimal with four faders (17.5); **expanded to seven per-source Mixer_Channels with mutes, activity meters, per-channel Calm caps, Reset mix, and the four-fader migration**, built at §26 (26.6) (Req 33.29–33.41); an eighth channel, the Tool_Channel `tool`, added at §35 (32.2, Req 42.8, 42.12, 42.14) | `audioChannels.js`, `audioChannelBus.js`, `audioMeter.js`, `audioMixer.js`, `audioMixerState.js`, `audioPrefs.js`, `<audio-mixer>` |
| Soft_Start: off and unmuted on every load, 1.5 s fade-in, no load/reset burst | **built at §26 (26.5), new** (Req 33.22–33.26): its own `fade` gain after the ceiling, u² over 12 segments | `audioSoftStart.js`, `audioBus.js`, `audioEngine.js`, `audioSnapshot.js`, `audioSynth.js` |
| Audio_Arm: the remembered enable, started by the first gesture | **built at §35 (32.1), new** (Req 42.1–42.7): `arm` in `ui.audio`, no AudioContext before the gesture, the armed Toolbar face; the live enable and the master mute stay unpersisted | `audioPrefs.js`, `audioArm.js`, `sandboxAudio.js`, `toolbarAudio.js` |
| Tool sounds: grab and release ticks, the tether hum, the Slingshot swoop, place and erase blips | **built at §35 (32.2), new** (Req 42.9–42.11, 42.13): on the Tool_Channel, outside the Voice_Budget, from UI hooks and the held Trap only | `audioTool.js`, `audioToolTones.js`, `eventHook.js`, `sandboxAudioTool.js` |
| WAV feedback renderer and the periodic-table tour clip | a maintainer diagnostic, task 17.6; the tour and per-channel RMS added at §26 (26.7) (Req 33.27, 33.28) | `scripts/diag/audioClips*.js` |
| Convolution reverb / room acoustics | deferred | — |
| HRTF 3-D audio (beyond stereo pan) | deferred | — |
| Per-element timbre banks (beyond the block timbre of the Element_Note) | deferred | — |
| Recordable or exportable soundtrack in the app | deferred | — |
| Filtered-noise Ambient_Bed | retired from the default at §26 (26.2); an optional texture behind `setNoise`, default 0, built only when raised, at a fixed density; **built as the optional noise Mixer_Channel** at 26.6 (Req 33.31): its fader is the channel gain and also drives `setNoise`, so at 0 or muted no buffer source is built | `audioAmbienceBed.js`, `audioGrain.js` (non-default) |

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

### 26. Audio tone rework (Phase 3 follow-up, task 26; Req 33, revising §12)

At checkpoint 18 the maintainer listened to the WAV clips and gave four notes: keep the bond "bloops"; the rest is turning into a white-noise wash "like the ocean"; pattern the per-species sounds after the elements' places in the periodic table; the clicks are good but lost; and audio should always start muted, "don't want surprises." The measurements behind the notes (`.check/audio-clips/clips.json`): in `knallgas` all eight event voices were busy for the first three seconds and Event_Aggregation fired once in ten seconds, so individual clicks saturated the budget; in the `mol_hcl` Force_Hand clip a lone released hydrogen clicked about 25 times a second from thermostat kicks with no partner within 1000 pm; the mix read nearly mono because the unpanned noise bed dominated and that bed was not seeded identically between renders; and `audioEvents.js` took a bond's raw pair midpoint, so a bond across the periodic boundary sounded from mid-box.

This rework reads Snapshots only and changes no kernel file (the parked-physics rule holds), and it keeps every file under the 150-line rule: `audioEngine.js` is already at the limit (150 lines), so the new work goes in sibling modules.

**Keep the bloops (Req 33.1).** The bond form and break notes stay exactly as built: `audioNotes.js` `bondNote`, the `audioPitch.js` wavenumber→audible map, the `audioScale.js` quantisation, and the De-driven loudness are untouched. Only the per-species voice, the ambient bed, the aggregated-bin texture, the collision clicks, the bond-event position, and the enable behaviour change.

**Element_Note (`audioElement.js`, new; Req 33.10–33.16).** Each element gets a note from its periodic-table position, a pure function independent of which elements the kernel simulates (the periodic-table tour sounds elements beyond the kernel Element_Table). A small `elementPosition(Z)` gives `{ period, group, block }` by the standard filling order; the note is a chromatic target in semitones from the key tonic, then quantised to the current Consonance_Scale and key (`quantise`, so it lands in-scale for whatever scale the mixer selects):

```text
semis(el) = REG(period) + COL(column)        // relative to the key tonic
REG(period) = -5 * (period - 1)              // register: a fourth down per period
elementNote(el) = quantise(tonicHz * 2^(semis/12), scale, key)   // tonicHz at MIDI 72 for the key
```

- **Period → register (Req 33.11).** `REG` drops five semitones per period, so a later period's register is never higher. A full octave per period would drop H₂…period-5 below the calm band, so the register steps a perfect fourth and the period runs overlap; the ordering guarantee is stated on the register anchor (the period's noble-gas home), not on every pair.
- **Column → scale degree (Req 33.12).** `COL` rises left to right and puts the noble gas on `0`, the register's home degree (the top of that period's run); the s- and p-block main-group columns map as below, and every d- or f-block element takes the one d/f column, −9 semitones, between group 2 (−10) and group 13 (−8) (Req 33.14). The d/f column sits where the d and f blocks sit in the table, so the chromatic target is non-decreasing left to right across a whole period, d and f blocks included, and like every column it then snaps to the nearest scale degree. (Task 26.1 first gave the d/f column group 14's −7, above group 13, so the note dropped from Zn to Ga, and from Cd to In, Hg to Tl and Cn to Nh; task 26.2 moved it to −9.)

  | Column | 1 | 2 | d/f | 13 | 14 | 15 | 16 | 17 | 18 |
  |---|---|---|---|---|---|---|---|---|---|
  | `COL` (semitones) | −12 | −10 | −9 | −8 | −7 | −5 | −3 | −2 | 0 |

- **Block → timbre (Req 33.13).** The Element_Note's voice timbre is `s` → sine, `p` → low-passed triangle, `d` → soft FM bell, `f` → softer bell. He is 1s², so it takes the s-block sine.
- **Isotope_Step (Req 33.15).** `elementNote(el, mass)` shifts the element's note **down one Consonance_Scale degree per rank** up the element's ascending isotope list (lightest = rank 0), so a heavier isotope is at least one degree lower than a lighter one and Req 23.2's heavier-isotope-lower behaviour survives quantisation. ¹²C and ¹³C, about half a semitone apart on the old reference spring and otherwise snapping to one degree, now differ by a full scale degree.
- **Supersession (Req 33.16).** The per-species voice (`audioSpecies.js`) is re-pitched from `speciesPitch` (the reference spring) to `elementNote(element, mass)`, which supersedes the pitch source of Req 23.2; the Element_Chord and the strum use Element_Notes too. The bond notes do not use Element_Notes. At task 26.2 the per-species voices are folded into the Element_Chord pad (Req 33.30, below): they sounded the same Element_Notes in the same timbres on the same submix, so two beds would only double the pad.

The chosen mapping, in the default C major-pentatonic (the resulting note snaps the chromatic target to the nearest pentatonic degree, a tie to the lower; other scales snap the same target to their own degrees):

| Element | Z | Period | Group | Block | semis | Element_Note (default) | In kernel table |
|---|---|---|---|---|---|---|---|
| H  | 1  | 1 | 1  | s | −12 | C4 (262 Hz) | yes |
| He | 2  | 1 | 18 | s | 0   | C5 (523 Hz) | no |
| Li | 3  | 2 | 1  | s | −17 | G3 (196 Hz) | no |
| C  | 6  | 2 | 14 | p | −12 | C4 (262 Hz) | yes |
| N  | 7  | 2 | 15 | p | −10 | D4 (294 Hz) | yes |
| O  | 8  | 2 | 16 | p | −8  | E4 (330 Hz) | yes |
| F  | 9  | 2 | 17 | p | −7  | E4 (330 Hz) | yes |
| Ne | 10 | 2 | 18 | p | −5  | G4 (392 Hz) | no |
| Na | 11 | 3 | 1  | s | −22 | D3 (147 Hz) | yes |
| Mg | 12 | 3 | 2  | s | −20 | E3 (165 Hz) | yes |
| Al | 13 | 3 | 13 | p | −18 | G3 (196 Hz) | no |
| Si | 14 | 3 | 14 | p | −17 | G3 (196 Hz) | no |
| P  | 15 | 3 | 15 | p | −15 | A3 (220 Hz) | yes |
| S  | 16 | 3 | 16 | p | −13 | C4 (262 Hz) | yes |
| Cl | 17 | 3 | 17 | p | −12 | C4 (262 Hz) | yes |
| Ar | 18 | 3 | 18 | p | −10 | D4 (294 Hz) | yes |
| K  | 19 | 4 | 1  | s | −27 | A2 (110 Hz) | yes |
| Fe | 26 | 4 | 8 (d) | d | −24 | C3 (131 Hz) | yes |
| Br | 35 | 4 | 17 | p | −17 | G3 (196 Hz) | yes |
| I  | 53 | 5 | 17 | p | −22 | D3 (147 Hz) | yes |

The whole set sits in 110–1000 Hz. The noble gases descend by period (He C5, Ne G4, Ar D4); within a period the note is non-decreasing left to right (period 2: Li G3 ≤ C C4 ≤ N D4 ≤ O E4 = F E4 ≤ Ne G4), d and f blocks included (period 4: K A2 ≤ Ca C3 = Sc…Zn C3 = Ga C3 ≤ Ge D3 ≤ … ≤ Kr A3). The pentatonic snap creates ties (F = O, S = Cl, Al = Si), which is expected and acceptable, the same collision the Isotope_Step guards against for isotopes. The ordering holds on the pre-quantise `semis` target, which `quantise` carries through non-decreasingly (Property 28), so Properties 31 and 32 assert on `semis` and the per-element Isotope_Step.

**Element_Chord pad (`audioChord.js`, `audioChordBed.js`, new; `audioAmbience.js` revised, its curve split into `audioAmbienceCurve.js`; Req 33.2–33.7, 33.30).** The Ambient_Bed stops being filtered noise and becomes a tonal pad: the Element_Notes of the elements present in the newest Snapshot, weighted by abundance and capped at the four most abundant (from `speciesCensus`), each a sustained oscillator in the Element_Note's block timbre on the ambience submix, outside the Voice_Budget. Temperature drives it through the **unchanged** Temperature_Coupling curve (`couplingLevel`, `COUPLING` = `clamp(a·ln(1+T/50), 0, 1)`, a = 1/ln(61)): the coupling level sets the master as before, and in addition the pad's **brightness** (a low-pass cutoff over the chord, dark when cold and open when hot) and its **movement** (a slow arpeggio/tremolo rate across the chord notes) rise with the coupling level. No noise density is driven by temperature (Req 33.4). The pad **ducks** by `CHORD_DUCK` (a few dB) while event voices sound, read from the engine's sounding-voice count, so it sits under the events (Req 33.5). It fades to silence on pause or disable (Req 33.6), as the old bed did. It is deterministic for an offline render (Req 33.7): the chord is a pure function of the census and the smoothed temperature, and the arpeggio/tremolo phase advances from the audio clock, with no unseeded randomness (the old bed's seeded-but-render-varying grain scheduling is gone). A filtered-noise texture may return only as a non-default Audio_Mixer option if the maintainer later wants the ocean back; the default is the tonal pad. As built (task 26.2):

- **Notes (Req 33.3, 33.16).** `elementChord(census, scale, key)` sums the census per element, ranks by count (ties by element index), and keeps the top `CHORD_MAX` = 4 elements that have a note. Each note is the element's Element_Note at its most populous isotope (the lighter on a tie), so a D₂O scene sits one scale degree under H₂O, in its block timbre (`startTimbre`), weighted `CHORD_PEAK·√share` with `CHORD_PEAK` = 0.05, so the summed weight is at most 0.1. The chord does not depend on the order the atoms are counted (Property 33).
- **The per-species voices are folded in (Req 33.30).** They sounded the same Element_Notes in the same timbres on the same submix, so they now are the pad, and there is one tonal bed instead of two. `audioSpecies.js` keeps only `speciesCensus`. The heavier-isotope-lower behaviour survives as the dominant-isotope pitch; a minority isotope in a mixed scene is no longer voiced on its own.
- **Graph.** Each note source feeds its note gain, the note gains feed one pad low-pass (Butterworth: Q = −3.01 dB, since a Web Audio lowpass reads Q in dB), and the low-pass feeds one duck gain into the ambience submix (since task 26.6, into the pad Mixer_Channel ahead of it).
- **Level.** On the ambience submix (0.5), a note holding every atom peaks at 0.025, about 9 dB under a typical bond note's peak (0.10 on the events submix at 0.7) and about 15 dB under it while ducked. The `water-liquid-ambience` clip renders at −39.3 dBFS RMS (peak −32.7 dBFS) against the noise bed's −32.3 dBFS RMS (peak −18.5 dBFS), with its energy on H's C4 and O's E4 and nothing above O's third harmonic.
- **Brightness and movement (Req 33.4).** With the heat h (the coupling curve capped at 1), the cutoff is `CHORD_CUTOFF` 400·6^h Hz and the arpeggio rate is `CHORD_MOVE` 0.15·8^h Hz. Each note's gain sways by up to `CHORD_SWAY` = 0.4 of its weight on a raised cosine, with the crests 1/n of a cycle apart from the lowest note up; a one-note chord is a tremolo.

  | T | heat (= coupling level) | Cutoff | Arpeggio rate |
  |---|---|---|---|
  | 0 K | 0 | 400 Hz | 0.15 Hz |
  | 300 K | 0.47 | 934 Hz | 0.40 Hz |
  | 1000 K | 0.74 | 1508 Hz | 0.70 Hz |
  | 3000 K and up | 1 | 2400 Hz | 1.2 Hz |

- **Ducking (Req 33.5).** While any event or collision voice sounds (the voice pool's `count('events') + count('collisions')` after the frame's plays, read only), the duck gain falls to −`CHORD_DUCK` = −6 dB (0.50) with a 30 ms time constant, and it recovers with a 250 ms time constant once none sounds.
- **Fades (Req 33.6).** Each frame re-arms every note gain (an 80 ms glide) and schedules its fall to 0 `CHORD_HOLD` = 0.4 s later (150 ms time constant), the per-species voices' constants, so with no Snapshot (a paused sim) the pad fades on its own. A paused Snapshot hushes it at once (150 ms) and freezes the arpeggio; `reset` (audio off through `stopAudio`, or a reader reset) fades and stops every note. A new or returning note ramps in over `CHORD_ATTACK` = 0.6 s, and the note of an element that left fades (150 ms) and stops.
- **Determinism (Req 33.7).** Every change is scheduled at the frame's audio time, the arpeggio phase is the sum of rate·dt over the frames, and nothing is random (no detune; the arpeggio order is fixed, lowest note first). Two offline renders of `water-liquid-ambience` are byte-identical.
- **Noise (Req 33.2, 33.31).** The default graph builds no noise source. The retired filtered-noise bed (`audioAmbienceBed.js` over `audioGrain.js`) survives only as an optional texture behind one level, `createAmbience(engine, { noise })` or `reader.setNoise(level)`, default 0. It is built only once the level is raised, and it runs at the fixed heat `NOISE_HEAT` = 0.5, so no temperature drives its density (Req 33.4). Task 26.6 exposes that level as the noise Mixer_Channel: the texture now feeds the noise channel gain (which carries the level) with no gain of its own (below). Since task 26.3 no default sound uses `audioGrain.js`: `audioNotes.js` `textureGrain` is removed and a busy bin plays a tonal strum (below).

**Tonal aggregation strum (`audioStrum.js`, new; `audioEventsBin.js`, `audioNotes.js` revised; Req 33.8, 33.9).** A busy bin no longer plays a `textureGrain` noise voice. It plays a short **strum**: a quick roll (≈ 20–40 ms between notes) of three to five quantised Consonance_Scale notes drawn from the bin's elements' Element_Notes (bond pairs and colliding fragments), on one budget voice, the roll direction and spread set by the bin's rate. The rate threshold is retuned against the knallgas clip: `AGG_RATE` drops from 180 ev/s (3 events/frame) toward ≈ 60 ev/s (≈ 1 event/frame per bin), and a budget-pressure rule promotes the densest bins to strums first when a frame's note plays would otherwise exceed the note budget, so the eight note voices are freed within well under a second instead of staying saturated for three seconds. The final number is read back from the re-rendered `clips.json` (the knallgas `textures` count should rise from 1 and `maxVoices` should stop pinning at 8 for seconds). As built (task 26.3; `audioStrum.js`, `audioStrumVoice.js`, `audioStrumGate.js` and `audioStrumPressure.js` new, `audioSnapshot.js` revised):

- **Notes (Req 33.8).** The bin's elements are the atoms its events name (a bond's two atoms, a collision's two fragment roots), counted per element and isotope from the Snapshot (`atomElements`, `binElements`). `strumNotes` takes their Element_Notes, most abundant element first, each at its most populous isotope (`elementCensus`) and in its block timbre, then those notes' octaves (up one, down one, up two, …) until the roll has its size, inside `STRUM_BAND` C2–B6 (MIDI 36–95, five of every pitch class). An octave keeps the pitch class, so every note is on the Consonance_Scale and on one of the elements' notes. With no known element the roll is built on the key's tonic. A knallgas bin of H and O rolls C4 E4 C5, then adds E5 and C3.
- **Size and roll.** `strumSize` gives 3 notes at `STRUM_RATE_REF` = 120 ev/s (two events in one 60 Hz frame) and one more per doubling of the rate, at most 5. The notes start `STRUM_SPREAD`/(n − 1) apart with `STRUM_SPREAD` = 80 ms (40, 27 or 20 ms), so more notes roll faster over the same spread. The roll goes up, or down when broken bonds are the bin's majority (a break sounds lower, as a bond note does); the direction follows the bin's events, not its rate as sketched above.
- **Timbre and level.** Each note is a `startTimbre` source (sine, low-passed triangle, FM bell, soft bell) under its own `STRUM_ENV` pluck: a 4 ms attack, a 100 ms decay to 30 % and a 200 ms release (0.30 s), so the strum sounds like a soft harp or glockenspiel roll; the whole voice spans 0.38 s. The note peaks sum to `STRUM_PEAK` = 0.06, 4.4 dB under a typical bond note's 0.10 (De = 400 kJ/mol) even if every note peaked at once; with the staggered decays the summed envelope peaks at about 0.044, about 7 dB under. The bin's Spot (the mean pan and gain of its events, `spotOf`) pans and attenuates it. `audioStrumVoice.js` builds oscillators and gains only, with no noise buffer and no buffer source. The aggregated-bin Play kind, `texture` until task 26.7, is now `strum` (`audioEventsBin.js`, `audioPan.js` `spotOf`, `audioSnapshot.js`, `audioStrumGate.js`), and the clip report counts `strums`.
- **Threshold (Req 33.9).** `AGG_RATE` = 60 ev/s with a floor `AGG_MIN` = 2: a bin strums when it has at least two events and its rate count/dt is at least 60 ev/s, which at 60 Hz is two events in one cell in one frame. Without the floor, 60 ev/s makes every lone bond event a strum at 60 Hz (the knallgas replay keeps 8 of its 116 bond notes), deleting the bloops (Req 33.1). Any value in (60, 120] ev/s behaves the same at 60 Hz; the floor also keeps a lone event a note when Snapshots arrive faster than 60 Hz.
- **Budget pressure (Req 33.9).** `relievePressure` (`audioStrumPressure.js`) works per submix. When the frame's demand (one voice per note, one per strum, none for a joined bin) exceeds its room (the voices free at the frame time, `freeVoices`, at most the budget), the `notes` bins whose density is at least `AGG_MIN` become strums, densest first (then by count, energy and bin order), until the demand fits. A bin's density is its events this frame plus its key's events over `STRUM_WINDOW` = 0.3 s (about a bond note's length, `audioStrumGate.js` `recent`), so a cell whose notes still sound counts as denser than a quiet one, and a lone event in a quiet cell is never promoted. While a key's strum sounds (until its last note ends), the key's new events join it and take no voice.
- **Knallgas, measured.** The clip Snapshots were replayed in node through the engine and the Snapshot reader on the fake context (`.check/cfui-26.3/notes.mjs`), and the clip was re-rendered (`.check/cfui-26.3/clips/clips.json`). Before task 26.3 (with 26.1, 26.2 and 26.4 in): 116 notes, 48 clicks and 0 strums; all 8 note voices were saturated for 0.68 s in total, the longest run 0.18 s, the last at 3.3 s. After: 79 notes, 48 clicks and 13 strums (8 by rate and 5 by pressure, with 16 bins joining a sounding strum); saturated for 0.43 s in total, the longest run 0.15 s. The old 180 ev/s with the same strum and pressure rules gives 90 notes, 13 strums and 0.77 s saturated, so 60 ev/s is kept. The clip renders at −15.7 dBFS peak and −32.8 dBFS RMS (before −12.0 and −30.5); those totals also carry task 26.5's Soft_Start fade and cue gate, which moved the reaction cue from 0.58 s and 3.07 s to 2.02 s.

**Contact_Partner collision clicks (`audioEventsHit.js`, `audioEvents.js`, `audioVoices.js`, `audioEngine.js` revised; `audioNotes.js` crisper click; Req 33.17–33.21).** The collision detector stops firing on a single fragment's centre-of-mass Δv. A click now needs a **Contact_Partner**: two bonded-atom fragments whose nearest atoms are within a contact distance derived from their van der Waals radii (the kernel `sigma`, so contact ≈ `CONTACT_K·(σ_a + σ_b)/2`, well under the 1000 pm the lone hydrogen lacked a partner in), and whose centre-of-mass velocities change with opposing impulses between the two Snapshots (each Δv at least `COLLISION_DV` and their changes pointing oppositely along the separation axis, an approximate equal-and-opposite momentum exchange). A thermostat kick on an isolated atom has no partner, and a Trap's own pull with no partner has none either, so neither clicks (Req 33.18); this changes task 17.2's documented intent, which clicked on any fragment CoM Δv. The click gets a **crisper transient** timbre (a shorter attack and decay, a brighter partial), distinct from the bond notes (Req 33.19). Collisions move to their **own Voice_Budget of four** voices, separate from the eight note voices: the voice pool is split by submix so a note can never steal a collision click's voice and the reverse (Req 33.20). `createVoicePool` grows a per-bus cap (`{ events: 8, collisions: 4 }`), and the aggregate/priority path ranks and caps each bus independently. As built (task 26.4):

- **Contact distance.** `CONTACT_K` = 1.5 × the mean σ: two atoms of different fragments are in contact within 1.5·(σ_a + σ_b)/2 of each other (minimum image), past the Lennard-Jones minimum (2^⅙·σ ≈ 1.12σ) with room for a frame's travel (`audioEventsContact.js`).
- **Opposing kicks.** The two fragments' Δv components along the separation axis must have opposite signs, in either direction: kicks that push the pair apart and kicks that pull it together both count, because the kernel's legacy Lennard-Jones sign pulls most contacts together.
- **One click per fragment.** Each fragment joins at most one click per frame, with its closest qualifying partner.
- **Click timbre (Req 33.19).** A sine two octaves above the pair's pitch (`CLICK_RATIO` = 4 × the pair's reference-spring pitch), capped at `CLICK_MAX_HZ` = 3520 Hz before quantising, with a 2 ms attack, a 12 ms decay to silence (and a 5 ms release), and an octave glide down (`CLICK_GLIDE` = 0.5) over the transient.
- **Budgets (Req 33.20).** Notes 8 (`VOICE_BUDGET`) and clicks 4 (`COLLISION_BUDGET`), each submix ranked and capped on its own, with no cross-stealing.

**Minimum-image bond midpoint (`audioEvents.js` `bondEvents`; Req 33.21).** `bondEvents` computes the pair midpoint as `a + mic(b − a, box)/2` (the `renderCull.js` `mic` helper the renderer already uses), so a bond formed across the periodic boundary sounds from the wrapped midpoint beside the atoms, not from mid-box.

**Soft_Start (`audioEngine.js`, `audioSynth.js`, `sandboxEventsControls.js` revised; Req 33.22–33.26).** Audio stays off on every load and the master enable is never stored (already true, `SimState.audioEnabled` starts false, restated as Req 33.22); the master mute is never stored either (already true, restated as Req 33.23), so audio is unmuted on load; the Toolbar Audio toggle reads `SimState.audioEnabled` and so shows its off face on every load (Req 33.26). On enable, the Master_Bus master gain ramps from 0 to its target over `SOFT_START_S` ≈ 1.5 s (a one-shot ramp distinct from the small `GAIN_SMOOTH` glide), so there is no jump into sound (Req 33.24). No sound plays on a scene load or reset or from the first Snapshots after an enable (Req 33.25): the Snapshot reader resets its previous-Snapshot state on enable and on load/reset, and the first post-reset frame emits no bond events, no collisions, no strum, and no reaction cue (the reaction-cue gate is held through the Soft_Start window); collisions already need a previous Snapshot, and the bond-event and cue suppression on the first frame after a reset is added here. As built (task 26.5; `audioSoftStart.js` new, `audioBus.js`, `audioEngine.js`, `audioSnapshot.js`, `audioSynth.js` revised):

- **Its own stage.** The fade is a separate `fade` GainNode after the ceiling (master → limiter → ceiling → fade → destination), not a ramp on the master gain, so the master keeps its fader × coupling glide (`GAIN_SMOOTH`) and a level change during the fade glides as usual while the fade multiplies it. The fade stays in [0, 1], so the ceiling still bounds the peak, and it scales the limited output, so the limiter does not bend the fade-in.
- **Curve.** `SOFT_START_S` = 1.5 s along `fadeCurve(u) = u²` (−12 dB halfway, gentler than a linear ramp), scheduled as `SOFT_START_STEPS` = 12 linear segments (within 0.2 % of the curve).
- **Re-enable.** A disable cancels the fade and glides it to 0 (`GAIN_SMOOTH`); the next enable fades in from wherever the level then is, along the rest of the curve, so a quick off/on neither clicks nor jumps to full volume.
- **Fresh starts.** A fresh start is a Snapshot of a new epoch (a scene load or reset) or the first Snapshot after a reader reset (every enable, through `initAudioIfNeeded`, and every audio off). That Snapshot sounds no bond note, click, strum or cue, and the reaction-cue gate is held for `bus.softStart` (the Soft_Start window) from it, on loads and resets as well as on enable. A scene load does not re-run the master fade: only `enable()` fades in.
- **Option.** `createAudioEngine({ softStart })` sets the fade length in seconds (default `SOFT_START_S`); 0 means no fade (an instant start), which the level-measuring render tests use (the clip renders keep the default).

**Feedback clips and the periodic-table tour (`scripts/diag/audioClips.js`, `audioClipsScenes.js`, `audioClipsTour.js` new; Req 33.27, 33.28).** The three clips and their Calm variants are re-rendered through the reworked engine (`--calm` renders both), so the maintainer hears the tonal bed, the strums, and the honest clicks. A new **periodic-table-tour** clip plays the Element_Notes of H, He, Li, C, N, O, F, Ne, Na, Mg, Al, Si, P, S, Cl, Ar in order, one note each (about 0.4 s apart), driven directly from `audioElement.js` with no simulation, so the mapping can be heard end to end. It is added to `CLIPS` and written as `periodic-table-tour.wav`; it remains a diagnostic, not an assertion test, like the other clips.

**Per-source Audio_Mixer channels (`audioChannels.js`, `audioChannelBus.js`, `audioMeter.js`, `audioLimiter.js`, `audioMixerState.js` new; `audioMixer.js`, `audioPrefs.js`, `audioBus.js`, `audioEngine.js`, `audioAmbience.js`, `audioSnapshot.js`, `audioStrumGate.js`, `audioSynth.js`, `<audio-mixer>` revised; Req 33.29–33.41).** After listening to the live build the maintainer liked the tones but still heard broadband noise over the rest, and asked to turn each source up and down by ear while it plays, before a tidy-up commit and the larger tablet testing. The four-fader mixer (§12) becomes a per-source mixer: one Mixer_Channel per sound-producing source, each a gain between the source and its submix, so any one source can move without touching the rest.

The channel gains sit before the three submixes, which keep their jobs: the events and collisions submixes apply the sub-linear base/√N loudness law across their voices (now `eventGain(N)` alone, the level having moved to the channels), the ambience submix stays at unity, and the master is the master fader times the Temperature_Coupling level. The full chain is **channel gain → submix (√N on events/collisions) → master × coupling → output gain → limiter → makeup trim → ceiling → Soft_Start fade → destination**, so a channel fader scales one source ahead of the loudness law and the limiter, which still cap the sum. A level or mute change is one `setTargetAtTime` on the channel gain from the current audio time (`GAIN_SMOOTH` 15 ms), so it starts in the frame the control moves, with no graph rebuild (Req 33.35). As built (task 26.6, with the levels, the output gain and Calm retuned from task 26.7's clip measurements):

| Mixer_Channel (`name`) | Source and where it now connects | Submix | Default | Headroom top | Calm cap |
|---|---|---|---|---|---|
| Element_Chord pad (`pad`), the per-species voices folded in (26.2) | `audioChordBed.js` duck gain, via `audioAmbience.js` `bus.input('pad')` | ambience | 0.25 (0.5 before the retune) | 1.0 | 0.15 |
| Bond formed notes (`formed`) | `audioNotes.js` `bondNote`, played by `audioSnapshot.js` with `channel: e.kind` | events | 0.7 | 1.4 | 0.42 |
| Bond broken notes (`broken`) | the same, a broken bond's `e.kind` | events | 0.7 | 1.4 | 0.42 |
| Collision clicks (`clicks`) | `audioNotes.js` `collisionClick`, played by `audioSnapshot.js` with `channel: 'clicks'` | collisions | 0.5 | 1.0 | 0.3 |
| Aggregation strum (`strum`) | `audioStrumVoice.js` `startStrum`, played by `audioStrumGate.js` with `channel: 'strum'` | events | 1.3 (0.7 before the retune) | 2.59 | 0.78 |
| Reaction cue (`cue`) | `audioNotes.js` `cueChord` tones started by `audioSnapshot.js` into `bus.input('cue')`, outside the Voice_Budget | events | 0.6 | 1.2 | 0.36 |
| Optional noise texture (`noise`) | `audioAmbienceBed.js` over `audioGrain.js`, via `audioAmbience.js` `bus.input('noise')`; built only when raised | ambience | 0 | 1.0 | 0 |

- **Master** is the master fader (default 0.8, top 1, Calm cap 0.7), not a channel; it stays `busGains`' master × coupling. The per-species voices are folded into the pad (task 26.2, Req 33.30), so there is no species channel. The legacy one-shot sounds (`playQuantumSound`) play on `formed`, a break on `broken`.
- **Modules.** `audioChannels.js` (pure: the table, `MIX_DEFAULTS`, `CALM_CAPS`, `levelCeiling`/`clampLevel`, `channelGains`, `migrateLevels`), `audioChannelBus.js` (the channel GainNodes and their meter taps, built once with the Master_Bus, silent until the first bus update), `audioMeter.js` (the analyser tap and the RMS reading), `audioMixerState.js` (Calm, `mixerNext`, `resetMix`, split from `audioMixer.js`), and `audioLimiter.js` (the output gain, the limiter settings, the makeup trim and the ceiling curve, split from `audioBus.js`). `audioEngine.js` stays at 150 lines: `play` asks `bus.input(event.channel, submix)` for its destination, `setMute(on, name)` mutes the master or one channel, and `setLevel` clamps to the channel's top. A source with an unknown or missing channel gets its submix's default channel (`formed`, `clicks`, `pad`), so nothing bypasses the faders.
- **The strum's submix.** A busy collision bin also strums (its bin key carries the collisions submix). Its strum takes a voice from the collisions budget, as before, but sounds on the `strum` channel and so through the events submix, where the √N factor counts the events voices; every roll follows the one strum fader.
- **Headroom (Req 33.32).** Each fader spans 0 to `headroom(default)` = default × 10^(6/20), rounded to 0.01: +6.0 dB above every non-zero default (1.4 for the bond notes, 2.59 for the strum, 1.2 for the cue, 1.0 for the clicks, 0.5 for the pad), and 1.0 for the noise channel, whose default is 0, so it can still be raised. (Until the retune the top was at least 1 for every channel, which with the pad at 0.25 would have left it +12 dB of headroom.) `sanitizeAudioPrefs` and `engine.setLevel` clamp each level to its top. The √N law and the limiter keep a raised channel from overrunning the output.
- **Mutes.** Each Mixer_Channel has a mute (its gain target forced to 0, its level kept) alongside the master mute; a fader moved while muted stays silent until the mute is lifted. The mixer holds the channel mutes and pushes only the changed ones to `engine.setMute(on, name)`. Like the master enable and mute, channel mutes are session state, never stored (Req 33.38); only the levels persist.
- **Noise channel (Req 33.2, 33.31).** Its fader is the channel gain and also drives `reader.setNoise`: above 0 and unmuted, the texture (the retired filtered-noise bed at the fixed `NOISE_HEAT`) is built on the next Snapshot frame into the noise channel, with no gain of its own; at 0 or muted its grains fade and no more start. The default (0) builds no buffer source, so the default graph has no broadband-noise source; raising it brings back a tunable version of the old "ocean". `initAudioIfNeeded` re-applies the mixer once the reader exists, so a stored noise level reaches it.
- **Makeup trim.** Chrome's DynamicsCompressorNode applies the Web Audio spec's automatic makeup gain, (1 / curve(0 dBFS))^0.6. For `LIMITER` (threshold −12 dB, hard knee, ratio 20) the curve maps 0 dBFS to −11.4 dB, so the makeup is 0.6 × 11.4 = 6.84 dB (`makeupDb`), and every signal under the threshold came out 6.84 dB louder than its faders. A fixed `trim` GainNode after the compressor and before the ceiling, `makeupTrim()` = 10^(−6.84/20) = 0.455, cancels it. Measured by OfflineAudioContext render in headless Chromium (`.check/cfui-26.6/trimRender.mjs`; asserted in `audio-mixer-render.test.js`): a 440 Hz tone at −40, −30 and −20 dBFS RMS gains +6.84 dB through a bare compressor with the `LIMITER` settings and 0.00 dB through the bus at unity, and at the default mix (master 0.8, pad 0.5) it comes out 7.96 dB down, 20·log10(0.4). Above the threshold the limiter still compresses, now without the makeup: a steady 0 dBFS RMS tone at unity comes out at −14.0 dBFS RMS, peak −10.9 dBFS, so the −1 dBFS ceiling is left for transients. Every clip was therefore about 6.8 dB quieter at the same fader positions than before task 26.6. Those numbers are for the task 26.6 threshold of −12 dB; since the retune below the threshold is −4 dB, the curve maps 0 dBFS to −3.8 dB, the makeup is 0.6 × 3.8 = 2.28 dB and the trim 10^(−2.28/20) = 0.769. The trim keeps its job: a signal under the threshold still passes the limiter at unity (`audio-mixer-render.test.js`: a −40 dBFS RMS tone gains +2.28 dB through a bare compressor with the `LIMITER` settings, and exactly the output gain through the bus at unity).
- **Output stage (task 26.6 retune).** Task 26.7's clips came out 14–20 dB under checkpoint 18 (knallgas −22.5 dBFS peak and −39.4 dBFS RMS, water −39.6 and −46.2, Force_Hand −25.4 and −40.8): the trim accounted for 6.84 dB, and the rest was low per-source peaks and gain staging, more than the faders' headroom (+1.9 dB on the master, +6 dB on a channel) could make up. A fixed `output` GainNode between the master and the limiter, `OUTPUT_GAIN` = 10^(`OUTPUT_DB`/20) with `OUTPUT_DB` = +20 dB (`audioLimiter.js`, built in `audioBus.js`), raises every source alike, so it does not move the balance, the bloops' timbre, pitch and loudness law (Req 33.1), or the trim's behaviour. With 20 dB more in front of it, a −12 dB threshold would compress every bloop peak 20:1 (the knallgas peaks reach about −3 dBFS), so `LIMITER.threshold` moved to −4 dB, just under the ceiling's knee (−3.5 dBFS): the bloops' peaks pass and only the rare spike is held, and the limited level stays in the ceiling's linear part. The −1 dBFS WaveShaper ceiling and the Soft_Start fade are unchanged. The clip report reads the limiter's gain reduction from the audio (`scripts/diag/audioClipsGr.js`: the output's 10 ms window peaks against the pre-limiter sum's, across the compressor's 6 ms pre-delay), because the node's `reduction` meter starts near −16 dB on a fresh node and falls back over about 2 s whatever the input.
- **Activity meter (Req 33.33, 33.34).** An AnalyserNode (`fftSize` 1024, ≈ 21 ms at 48 kHz) is tapped off each channel gain (`channelGain.connect(analyser)`, its output left unconnected, so it reads the post-fader signal without adding a path), and one more after the Soft_Start fade for the master row's output meter (`bus.meter`). `mixer.meters()` reads each analyser's RMS (`getFloatTimeDomainData`) as a level on a −60…0 dBFS scale (`audioMeter.js` `meterLevel`). `<audio-mixer>` (`audioMixerMeters.js`) reads it on a `requestAnimationFrame` loop, once per render frame, and sets each bar's `transform: scaleX(level)`; a bar rises at once and falls by at most 0.04 per frame (about 0.4 s full to empty), so a short note stays readable. The loop runs only while the section is open: the enclosing `<details data-dd-section="audio">` is open and so is the `<developer-drawer>` (either may be absent). A MutationObserver on their `open` attributes starts and stops it, so a closed section or drawer schedules no frame and reads no analyser. The meters are decoration (`aria-hidden`), not controls.
- **Calm_Preset (Req 33.36).** Calm caps the master and each channel at `CALM_LEVELS` (= `CALM_CAPS`, the table's Calm column and the master's 0.7), never raising one (min with the cap), plus the gentler `CALM_CURVE`. Since the retune every channel's cap is `CALM_SCALE` = 0.6 of its default (−4.4 dB, on the 0.01 fader grid), the pad included, so from the defaults Calm lowers every source alike and keeps the balance; before it, Calm capped the bond notes and the strum at 0.3, the clicks at 0.2 and the pad only at 0.4, which handed the knallgas mix to the pad (5.9 dB over the bloops). A noise channel at any level goes to 0 under Calm. Turning Calm off restores the session's levels from before it was turned on.
- **Reset mix (Req 33.37).** `mixer.reset()` (the "Reset mix" button) restores the master and every channel to its default (`MIX_DEFAULTS`) and unmutes every channel. While Calm is on, the defaults are capped and Calm off then restores the defaults. It leaves the master mute, the scale, key, Temperature_Coupling and the Calm_Preset flag alone. The new levels are stored and applied at once.
- **Migration (Req 33.38, 33.39).** `sanitizeAudioPrefs` runs `migrateLevels` first: each channel with no stored level takes its old fader's (`MIGRATE_FROM`: ambience→pad, events→formed, broken and strum, collisions→clicks) scaled by the channel's default over the old fader's default (`FOUR_FADER_DEFAULTS` 0.5, 0.7, 0.5) and put on the 0.01 grid, so the pad takes half the old ambience, the strum 1.3/0.7 of the old events, and the bond notes and clicks their old levels; the master keeps its key; the cue and the noise take their defaults (0.6 and 0); the sanitiser then clamps to the tops (an old fader at 1 lands on 0.5, 1.0, 1.86 and 1.0, all within them). A channel that has a level keeps it, so migrating a migrated record changes nothing (idempotent, Property 38), and the old keys are dropped on the next save. The old defaults (0.8, 0.5, 0.7, 0.5) migrate to exactly the new defaults (0.8, pad 0.25, formed and broken 0.7, strum 1.3, clicks 0.5), and every other old level keeps its share of its old default. `loadAudioPrefs` reads the stored record raw (`uiGet` without a fallback shape, which would drop the old keys before they migrate) and sanitises it. The `ui.audio` shape is now `{ master, pad, formed, broken, clicks, strum, cue, noise, scale, key, tempCoupling, preset }`; the master enable, the master mute and the channel mutes are never stored (Req 33.22, 33.23, 33.38).
- **Layout, touch and tablet (Req 33.40, 33.41).** The section is one compact column: the hint; the master row; one row per channel (a label, a fader from 0 to the channel's top, its value in percent, a small meter, and a 44 px icon mute toggle with `aria-pressed` and an `aria-label` such as "Mute pad"); the Calm and Reset mix buttons; the scale and key selectors; and "Volume follows temperature". Every fader, mute, button, selector and the coupling toggle is a 44-by-44 CSS px target with keyboard operation (Tab in row order, the arrow keys on a fader, Space or Enter on a button) and an accessible name (Req 17), inside the viewport and uncovered at the 1024×768 and 768×1024 reference viewports in the drawer's `min(32rem, 100% − 1rem)` width (`audio-mixer-tablet.test.js`; screenshots `.check/cfui-26.6/1024x768-mixer.png`, `768x1024-mixer.png`).
- **Mix retune and the measured clip levels (task 26.6 retune, from task 26.7's measurements).** In task 26.7's knallgas clip the pad (RMS −43.6 dBFS) was as loud as the formed notes (−43.7), Calm left the pad 5.9 dB over the bloops, and the strum peaked 10.6 dB under the formed notes. The defaults now: the bond notes keep 0.7 and lead; the pad drops 6 dB (0.5 → 0.25), which keeps it clearly audible alone in water; the strum rises 5.4 dB (0.7 → 1.3); the cue keeps 0.6 (its loudest half second within 1 dB of the formed notes'). The clicks keep 0.5 and `CLICK_PEAK`: their peak already sat 4.4 dB under the formed notes' peak and 5.5 dB under the loudest bloop's, inside the 4–8 dB target (the median click starts about 2 dB under the median bond note, `.check/cfui-26.6b/peaks-after.out`), so raising them would have closed the gap; they come forward through the pad cut and the output gain instead. Rendered by `node scripts/diag/audioClips.js --calm` into `.check/audio-clips/` (log `.check/cfui-26.6b/clips-final.out`; the checkpoint 18 baseline `.check/audio-clips-cp18/` is untouched):

  | Clip | Task 26.7 peak / RMS (dBFS) | Retuned peak / RMS | Retuned Calm peak / RMS | Limiter and ceiling gain reduction |
  |---|---|---|---|---|
  | knallgas-ignition | −22.5 / −39.4 | −3.7 / −20.8 | −12.7 / −30.5 | at most 0.8 dB; over 0.5 dB for 0.04 s of 10.2 s sounding; none under Calm |
  | water-liquid-ambience | −39.6 / −46.2 | −25.6 / −32.2 | −33.7 / −40.3 | none |
  | force-hand-bond-break | −25.4 / −40.8 | −6.7 / −26.5 | −16.7 / −35.1 | none |
  | periodic-table-tour | −26.4 / −36.4 | −12.4 / −22.4 | (no Calm variant) | none |

  Per Mixer_Channel in knallgas, dBFS before the limiter (RMS / loudest half second / peak; task 26.7's are before the output gain, so the same faders now read 20 dB higher):

  | Channel | Task 26.7 default | Retuned default | Task 26.7 Calm RMS | Retuned Calm RMS |
  |---|---|---|---|---|
  | pad | −43.6 / −40.4 / −33.6 | −29.7 / −26.4 / −19.6 | −50.7 | −39.2 |
  | formed | −43.7 / −38.1 / −25.8 | −23.7 / −18.1 / −5.8 | −56.6 | −33.6 |
  | broken | −49.2 / −43.5 / −24.7 | −29.2 / −23.5 / −4.7 | −61.7 | −38.8 |
  | clicks | −56.7 / −47.7 / −30.2 | −36.7 / −27.7 / −10.2 | −70.2 | −46.7 |
  | strum | −60.3 / −51.6 / −36.4 | −35.0 / −26.2 / −11.0 | −73.0 | −44.7 |
  | cue | −49.3 / −38.9 / −29.7 | −29.3 / −18.9 / −9.7 | −61.0 | −39.4 |

  The gaps at the default: the pad's loudest half second is 8.3 dB under the formed notes' and its RMS 11.6 dB under it (task 26.7: 2.3 and 5.5 dB); the click peak is 4.4 dB under the formed peak (5.5 under the broken); the strum peak is 5.2 dB under the formed peak (6.3 under the broken; task 26.7: 10.6). The formed and broken notes carry 67 % of the channel energy (task 26.7: 49 %), the pad 13 % (39 %). Calm lowers every channel's RMS by 9.5–10.1 dB (the 0.6 caps, the master's 0.7 and `CALM_CURVE`), so the channels' RMS gaps stay within 0.4 dB of the default's (their peaks, single events, within 2 dB); the pad's loudest half second sits 6.8 dB under the formed notes' there, because the Calm curve's 0.6 cap trims the hot burst where the notes peak more than the cooler stretch where the pad peaks. The water clip's pad alone sits at −32.2 dBFS RMS (−30.9 dBFS over its loudest half second, at 300 K); the clip report still calls it "quiet" by its peak (−25.6 dBFS, under `QUIET_DB` −20), which is intended for a lone pad.

### 27. Touch gesture arbitration (tablet round 1, task 28.1; Req 34)

The pointer router (`sandboxFieldRoute.js`) already keeps a per-pointer gesture map and routes atom presses, empty-space camera gestures, traps, aims, and taps, deriving behaviour from the Pointer_Count and timing, never from `pointerType` (Req 28.7). Tablet round 1 adds an arbiter so that the Camera wins when two or more fingers are down and a quick second finger cancels a just-started Trap.

- **`sandboxFieldArbiter.js`** (new, pure, ≤ 150 lines): `classifyGesture({ pointerCount, firstDownAt, firstHeldAtom, now })` returns `'tool'`, `'pan'`, or `'camera'`, and `withinWindow(firstDownAt, now)` tests the Gesture_Window. The rules (Req 34.1–34.6): a second pointer down `withinWindow` of the first → `camera`, releasing the first pointer's Trap with no Impulse; two or more pointers down → `camera`, except that a second finger landing on an atom **after** the first finger has held an atom past the window keeps the two single-atom Traps (Req 34.5, the deliberate split, refining Req 6.6); one pointer on an atom → `tool`; one pointer on empty space → `pan`. Three or more fingers are always `camera`.
- **`GESTURE_WINDOW_MS`** in `sandboxFieldGesture.js`: default **200 ms** (band 150–250 ms). A two-finger gesture lands its second finger well inside 200 ms; a deliberate one-finger grab-then-second-grab crosses it. Stated in the Gesture_Window glossary term (Req 34.9).
- **Router wiring** (`sandboxFieldRoute.js`): `down` records the first pointer's down time and whether it has resolved to a held-atom Trap. A second `down` consults `classifyGesture`: within the window it calls `traps.releaseTrap(pid)` on the first pointer with the no-impulse clear (the same clearing `trap` Command the release path sends, which the kernel applies with the atom's current velocity, Req 6.4, so there is no Impulse), promotes both pointers to `camera` (`camera.begin`), and marks neither a tap; past the window with both on atoms it leaves the two Traps. A third pointer always forces `camera`. The empty-space and single-atom paths are unchanged, so the desktop mouse interactions of Requirements 6, 8, and 9 are untouched (Req 34.7). No Command is sent for a camera gesture (Req 34.1), which Property 39 asserts.
- **Why 200 ms and not a distance test.** The maintainer's "fighting" is a near-simultaneous two-finger touch read as a grab then a camera. A time window catches it without waiting for motion; the existing `TWO_FINGER_DECIDE_PX` still discriminates pinch from depth once the gesture is a camera.
- **Every Interaction_Context (plan review, Req 37.13).** `classifyGesture` reads the pointers and the timing, never the active Tool, so two or more fingers are the Camera under the Explore_Tool, the Push/pull Tools, and the Build Tools alike. The Place_Tool and Erase_Tool act only on a one-pointer tap released with no second pointer down (§30), so a pinch that starts over empty space or over an atom places and erases nothing. The §30 router tests assert no `addAtom` or `removeAtom` for a two-finger gesture under each editing Tool.
- **As built (task 28.1; defaults to confirm).** `GESTURE_WINDOW_MS` = 200 ms lives in `sandboxFieldGesture.js` and is re-exported by `sandboxFieldArbiter.js`. `classifyGesture` also takes `onAtom`, whether the new pointer landed on an atom, which the deliberate split needs (`isSplit`). The router asks `classifyDown` and promotes with `createCameraPromotion`, both in `sandboxFieldRouteCamera.js` beside the router, which is at 150 lines. A first finger that is still a press (no drag past the threshold) has sent no Command, so a quick two-finger touch over atoms sends none. A first finger that has already trapped gets one clearing `trap` Command, with no Impulse, when the second lands within the window. Live (`.check/cfui-28.1/live.out`, 1024 × 768 touch): a pinch landing on two atoms 155 px apart had no jump when the second finger landed, followed the spread, and sent 0 Commands; a grab joined by a quick second finger sent 2 `trap` Commands (the grab and its clear) and no Impulse; the deliberate split held two Traps with the Camera still; a one-finger pan on empty space sent nothing, and a mouse drag still trapped. Checkpoint 33 repeated the pinch over two atoms at 1024 × 768, 768 × 1024 and 800 × 1280 @2x over the HTTPS proxy: 0 Commands each time (`.check/cfui-33/touch.out`).

### 28. Adaptive grid and scale ruler (tablet round 1, task 28.2; Req 35)

`drawGrid(ctx, full, offX, offY, domW, domH)` (`rendererFrame.js`) steps 48 screen px from the box origin, so the grid is fixed in screen space and only translates with the pan — it does not scale with the zoom and is anchored to the box, not the world (the maintainer's "offset, breaks under zoom"). It also draws only in the plain whole-box ortho view (`full`).

- **`renderGrid.js`** (new, pure, ≤ 150 lines): `gridLevels(worldPerPx, band)` picks the 1-2-5 Grid_Level whose minor-line spacing in px falls in the Readable_Band and returns the two bracketing levels with a cross-fade weight `t ∈ [0, 1]` (Req 35.2, 35.3). The 1-2-5 ladder is `step(n) = [1, 2, 5][n mod 3] · 10^⌊n/3⌋` pm. `gridLines(view, level)` yields the world-pm line coordinates spanning the visible rect, projected through `view.project` so the lines sit at world positions and move exactly with pan and zoom (Req 35.1). The major lines are every fifth minor line.
- **`renderScaleBar.js`** (new, pure + a small draw, ≤ 150 lines): `scaleBarSpan(worldPerPx, maxPx)` picks a round 1-2-5 world length whose drawn width is at most `maxPx`, and `scaleBarLabel(pm)` formats it in pm, Å, or nm by the unit thresholds (pm < 100; Å for 100–1000; nm > 1000). The draw places the bar and label in a canvas corner (Req 35.4, 35.5). Property 41 asserts the label equals the span's world length at the current zoom.
- **Wiring** (`renderer.js`, `rendererFrame.js`): `drawScene` calls the new grid and scale-bar passes with `view` in place of the fixed `drawGrid` step loop, in both the 2D and the 3D view; in 3D the grid is drawn on the Focal_Slab plane (`view.slab` depth) through the same `view.project`, so it tracks the sharp atoms (Req 35.6). Both passes read `view` only and send no Command (Req 35.7, Property 10). `drawGrid`'s box-boundary dashed rect moves to the §29 box-boundary pass so the grid module stays view-anchored.
- **Readable_Band default** 40–120 CSS px, stated in the glossary (Req 35.8). Below 40 px the grid steps up a level, above 120 px it steps down, with the cross-fade across the overlap.
- **As built (task 28.2; defaults to confirm).** The fine level is the smallest step at least 40 px apart (so 40–100 px); the coarser level fades in by a smoothstep in log spacing while the fine spacing falls from 40·f to 40 px, f = min(2, 120 / (40·r)) for the step ratio r (60 → 40 px for ×2 steps, 48 → 40 px for ×2.5), so both levels stay in the band through the fade and no level pops. The ladder runs 1 pm to 100 nm. Lines are slate hairlines, the minors at 7 % alpha and the majors at 16 %, over the whole canvas. The Scale_Bar sits bottom-left, 70 px up (above the bottom panel bars, level with the Orientation_Gizmo, and right of it in 3D), clear of the Toolbar_Handle and the Mode_Chip at the Toolbar's top dock edge; it is 48–120 px long with the label above its left end. The box outline is task 28.3's `drawBoxBoundary` in `rendererFrame.js`, drawn in both views (§29 As built).

### 29. Periodic stage clarity and cost (tablet round 1, tasks 28.3, 28.4; Req 36)

The ghost pass in `rendererAtomPass.js` loops `tx, ty ∈ {−1, 0, 1}` and draws every atom in all eight neighbour tiles whenever `full && !clouds`, skipping only tiles fully off-canvas; `rendererBonds.js` draws a wrap-edge ghost copy whenever a bond endpoint lands outside the domain rect. Zooming out therefore shows eight full edge renders.

- **`renderGhost.js`** (new, pure, ≤ 150 lines): `ghostAlpha(distOutsidePx, marginPx)` is a smooth fall from the base ghost alpha (0.28) at the box edge to 0 at the Ghost_Margin, and `ghostVisible(tileRect, canvasRect, marginPx)` is true only when the tile's nearest edge is within the margin of the canvas, so an off-margin tile is skipped before any per-atom work (Req 36.2, 36.3). The margin is `GHOST_MARGIN_FRAC` = 0.12 of the box size, defined in `renderFit.js` (below) so that the ghost fade and the Zoom_Fit use one margin, and stated in the glossary (Req 36.9).
- **Box boundary** (`rendererFrame.js` `drawBoxBoundary`, taking over the dashed rect from the old `drawGrid`): a clear dashed outline of the simulation box, drawn in both views (Req 36.1).
- **Ghost atoms and bonds** (`rendererAtomPass.js`, `rendererBonds.js`): the tile loop consults `ghostVisible` to skip off-margin tiles and `ghostAlpha` to fade the drawn ones; the wrap-edge ghost bonds use the same alpha by their midpoint's distance outside the box, so bonds and atoms fade together (Req 36.7). Ghosts remain unpickable: `pickAtom` reads the primary view atoms only, never the ghost copies (Req 36.4). Property 42 asserts the fade and the off-margin cull.
- **Framing model (plan review).** Today `experimentSync.js` sets `SimState.pxPerPm = min(cw / W, ch / H) × 0.92` once per scene load, so zoom 1 is a 92 % fill of the canvas's limiting axis at load time, with no Ghost_Margin, no 3D footprint, and no update when the canvas changes shape. The design makes `SimState.pxPerPm` the Zoom_Fit scale itself, recomputed by every refit, so **zoom 1 is the Zoom_Fit** in both views and on every canvas. The zoom-out bound is then `zoom = 1`, and a stored zoom means "times the fit", which carries across devices and orientations. The default view is a little further out than today's: the box spans 1 / 1.24 ≈ 81 % of the limiting axis instead of 92 %, which is the "little outside it" the maintainer asked for. The small-cluster framing (`SMALL_CLUSTER_FRAC`) first proposed for Req 36.8 is dropped, because no such framing exists in the code today; every scene frames at the Zoom_Fit, centred.
- **`renderFit.js`** (new, `src/sim/`, pure, ≤ 150 lines):
  - `GHOST_MARGIN_FRAC` = 0.12, imported by `renderGhost.js`.
  - `fitRect(canvas, docked)` is the Fit_Rect: the canvas rect minus the left and right columns of the shown, docked Floating_Panels (`docked` holds their canvas-relative rects). It is the whole canvas when no panel is docked, and the whole canvas again if the columns would leave less than `FIT_MIN_FRAC` = 0.4 of the canvas width.
  - `footprintScale(box, persp)` is the largest perspective scale over the box depth: `perspScale(D / 2, 0, camDistOf(box))` in the 3D view, because the near face at z = +D/2 draws largest (at most 1.6 / 1.1 ≈ 1.45 with `camDist` = 1.6 × the largest side), and 1 in the 2D view.
  - `fitScale(box, marginFrac, rect, persp)` = `min(rect.w / W, rect.h / H) / ((1 + 2 · marginFrac) · footprintScale(box, persp))` is the px per pm at which the box grown by the margin in x and y, projected, just fits the Fit_Rect. The `min` picks the limiting axis from both aspect ratios (W:H against w:h), so a wide box on a portrait canvas is limited by the width and gets the larger gap above and below (Req 36.10, 36.11).
  - `refitCamera(cam, oldScale, newScale)` is the refit rule (Req 36.13, 36.14). A camera with `zoom ≤ 1` (at or beyond the old fit) returns the fitted camera `{ zoom: 1, panX: 0, panY: 0 }`. A closer-in camera keeps its drawn scale, `zoom' = zoom · oldScale / newScale`, and its pan in pm, so the world point at the Fit_Rect centre stays put; if `zoom' ≤ 1` the camera is at or beyond the new fit and gets the fitted camera instead. `refitCamera(cam, s, s)` returns `cam` unchanged.
- **Projection centre** (`renderTransform.js` `viewTransform`, `renderView.js` `buildView`, `sandboxFieldPointerGeom.js`, `sandboxFieldCamera.js` `cameraFrame`): the transform's centre `(cx, cy)` becomes the Fit_Rect centre (`SimState.fitRect`), defaulting to the canvas centre when no Fit_Rect is set. Pan 0 then centres the box in the Fit_Rect in both views, and the perspective vanishing point sits there. `buildView`'s screen-pm origin follows: `offX = cx − (W / 2 + panX) · scale` and `offY = cy − (H / 2 + panY) · scale`. With no docked panel the centre is the canvas centre, so for a given scale every drawn coordinate, pick, and trap target is bit-for-bit as today; drawing, picking (`renderPick.js`), trap targets, and the Camera keep sharing one transform.
- **`sandboxFieldCameraLimit.js`** (new, `src/pages/sandbox/`, pure, ≤ 150 lines): `resistZoom(z)` is the rubber-band map that lets the zoom go a little below 1 (the Zoom_Fit) while a gesture runs, never below `ZOOM_MIN`, and `settleZoom(z)` returns `max(z, 1)` on release (Req 36.5). `panBounds(box, marginFrac, rect, scale, persp)` is the soft pan limit per axis, measured on the projected footprint (the bounding rect of the eight projected box corners grown by the margin). Where the footprint is wider than the Fit_Rect, the pan may move it until a footprint edge meets the Fit_Rect edge, so the Fit_Rect stays inside the box plus margin; where it is narrower, the pan is 0 on that axis and the box stays centred. `clampPan`, `resistPan`, and `settlePan` apply the bounds (Req 36.6). The margin strip is `m / (1 + 2m)` ≈ 9.7 % of the footprint on each side, and `ZOOM_MAX` = 8 keeps the footprint at most 8 times the Fit_Rect, so the strip is at most 0.77 of the Fit_Rect and the Fit_Rect always overlaps the box itself (Req 36.15). Property 43 asserts the resist/settle and the pan bound.
- **`sandboxFieldFit.js`** (new, `src/pages/sandbox/`, ≤ 150 lines): the refit watcher and `fitView()`. `refit()` reads the canvas size and the docked panels' rects, computes the Fit_Rect and `fitScale`, applies `refitCamera` to the view settings, and writes `SimState.pxPerPm` and `SimState.fitRect`. It runs in the same callback that resized the canvas, before the redraw, so the first frame at the new size is already framed (Req 36.12). The triggers are:
  - the `#canvasContainer` ResizeObserver in `sandboxCanvas.js` `watchResize`, because a window resize, an orientation change, a fullscreen enter or exit, and the §32 header collapse all resize the container;
  - a MutationObserver on the `#panelLayer` panels' reflected `state`, `dock`, and `hidden` attributes, for a dock, an undock, or a close, since docked panels overlay the canvas and do not resize it;
  - the 2D/3D switch: `physicsControlsHandlers.js` sets `view().mode` and then calls `refit()`, because the 3D footprint differs.
- **Framing on load** (`experimentSync.js`, `sandboxViewPersist.js`): `syncSceneState` computes the base scale through `fitScale` instead of the 0.92 fill. A user scene load (a Lab_Gallery pick or a reset, flagged by the caller) also sets zoom 1 and pan 0, the Zoom_Fit centred (Req 36.8); `fitView()`, the §31 Fit_View button, does the same (Req 38.14). The boot load keeps the camera `restoreView` brought back, clamped by `settleZoom` and `clampPan`, or else the `VIEW_DEFAULTS` zoom 1 and pan 0, which are the Zoom_Fit centred (Req 36.16).
- **Wiring** (`sandboxFieldCamera.js`): `cameraUpdate`/`cameraWheel` pass the zoom and pan through `resistZoom`/`resistPan` while the gesture runs, and `cameraEnd` calls `settleZoom`/`settlePan` so the view springs back on release. `ZOOM_MIN` (0.25) stays as the hard floor under the rubber-band and `ZOOM_MAX` (8) as the zoom-in limit. All of it writes the view settings, `SimState.pxPerPm`, and `SimState.fitRect` only, and sends no Command (Property 10). Property 50 asserts the fit geometry and Property 51 the refit rule.
- **Alternatives recorded.** (a) Keep the zoom factor relative to the fit across a refit instead of the drawn scale: simpler, but a rotation would change the on-screen size of what the user zoomed into. (b) Fit to the whole canvas and ignore docked panels: simpler, but a docked panel then covers part of the box at the fit.
- **As built (task 28.3; defaults to confirm).**
  - *Fade and cull* (`renderGhost.js`). `GHOST_ALPHA` = 0.28 and `GHOST_ALPHA_MIN` = 1/255; a ghost under one 8-bit step is skipped. `ghostMargin(box)` is 0.12 of the drawn box on each axis. `ghostAlphaAt(x, y, box, margin)` takes the lesser of the two axes' `ghostAlpha`, so ghosts draw only inside the box grown by the margin, the Zoom_Fit footprint. `ghostBand` cuts each neighbour tile to that region, and `ghostTiles` keeps the tiles whose band reaches the canvas (padded by the 60·k px an atom can reach in by), so an off-margin tile costs no per-atom work. `ghostVisible(tileRect, canvasRect, padPx)` tests a band against the canvas; it takes a pad instead of the margin, because the band already holds the margin.
  - *Where.* Ghosts draw in the plain whole-box 2D view only, as before; the 3D view and the locality view draw none. The wrap-edge ghost bonds moved to `rendererBondWrap.js` and fade by `ghostAlphaAt` at the segment midpoint. `lastAtomPass()` and `lastBondGhosts()` report each frame's ghosts and tiles for tests and tools. `pickAtom` reads the view atoms only, so a pick at a ghost's drawn point finds nothing.
  - *Box boundary* (`rendererFrame.js` `drawBoxBoundary(ctx, view, part)`). The pass runs twice a frame (`renderer.js`): `'back'` under the atoms and `'front'` over them. In 2D the outline is sky-blue dashes (8 on, 6 off, alpha 0.6) over a dark 3.5 px casing, so it reads across the atoms. In 3D it is the 12 projected edges: the far face (z = −D/2) at alpha 0.2 and the four depth edges at 0.34 under the atoms, and the near face as the 2D outline over them. The locality view keeps its faint dashed circle.
  - *Measured* (`.check/cfui-28.3/ghostTally-{before,after}.out`, 1024 × 768, 2D). Ghosts drawn per frame: water_liquid 813 → 204 at the fit and 1895 → 201 at the zoom-out rubber-band limit (zoom 0.696); knallgas_3d 369 → 80 and 959 → 81. water_liquid rose from 26.5–27.6 to 32.4–32.7 fps at the fit and from 21.3–22.2 to 34.7–34.8 fps at the limit; knallgas_3d holds 60 fps. Checkpoint 33 (`.check/cfui-33/ghostCull.out`) recounted every ghost copy from the drawn view with the sim paused: the pass drew exactly the copies inside the margin (water_liquid 206 of the 634 on the canvas at the fit and 206 of 1571 at the limit; 35 of 150 at zoom 2 at the box's right edge) and visited only the tiles whose band reaches the canvas (8, 8, 2 at zoom 2 centred, 1 at the edge).
- **As built (task 28.4; defaults to confirm).**
  - *Rubber-band* (`sandboxFieldCameraLimit.js`). `band(x, d) = d·c·x / (c·x + d)` with `RESIST_C` c = 0.55. The zoom bands in log units with span `ZOOM_SPAN` = ln 2, so the shown zoom stays above 1/2 (`resistZoom(ZOOM_MIN)` = 0.696). The pan bands with a span of `PAN_SPAN_FRAC` = 0.25 of the Fit_Rect on that axis. `unresistZoom`/`unresistPan` invert them, so a gesture continues from what is shown.
  - *Spring-back* (`sandboxFieldCameraSettle.js`). A release eases to the settled Camera over `SETTLE_MS` = 250 ms (ease-out cubic, the zoom in log units), drawn every frame even while paused. A wheel-out settles once the wheel has been quiet for `WHEEL_IDLE_MS` = 160 ms (`sandboxFieldCameraRubber.js`). The camera step math (`cameraFrame`, the pan, pinch and wheel steps) moved to `sandboxFieldCameraStep.js`. `refit()` and `fitScene()` settle the Camera into the soft limits without the animation.
  - *Triggers.* `DOCK_ATTRS` is `state`, `dock`, `hidden`, and `closed` (task 29.3). `fitScene(canvas, frame)` frames a load: the fitted Camera for a Lab_Gallery pick or a reset, else the restored Camera settled.
  - *Measured live* (`.check/cfui-28.4/live.out`, hf_water 2000 × 1200 × 400 pm, before §32 removed the header). At 1024 × 768 the left and right gaps were 99.1 px, the margin, on the limiting axis. At 768 × 1024 the width limits and the gaps above and below were 3.7 times larger. With the Inspector docked the Fit_Rect stopped at its column and the box sat centred beside it. The 3D switch refit 0.4129 → 0.3871 px/pm, so the near face draws at the 2D size. A pinch out to a free zoom of 0.375 showed 0.738 and sprang back to 1 in 308 ms; a 200 px pan at the fit showed −186 of a free −517 pm and sprang back in 307 ms; a stored zoom of 0.5 restored as 1. Checkpoint 33 (`.check/cfui-33/touch.out`) measured the box against the Fit_Rect over the HTTPS proxy at 1024 × 768, 768 × 1024 and 800 × 1280 @2x, through a rotation each way and with the Inspector docked: whole, centred, at least the margin on every side, and meeting the Fit_Rect on the limiting axis.

### 30. Scene editing on touch — Add and Erase (tablet round 1, task 30; Req 37)

`spawnArmed(p)` in `sandboxFieldPointer.js` places an element only on Shift+click, reading the `#spawnElementSelect`/`#spawnChargeSelect` values; touch has no path. The existing `createAtom`/`wasmAddAtom` (`atomManager.js`, `wasmBridgeCommands.js`) and `removeAtom`/`wasmRemoveAtom` are the addAtom and removeAtom input channels, already frame-stamped Commands the worker applies (`simCoreSceneCmds.js`), so Add and Erase need no kernel change.

- **Tool registry** (`trapToolRegistry.js`): add `place` and `erase` as selectable Tool ids alongside the grab Tools and the Slingshot, each with no Trap (`toolOf` null, a `toolDef` entry), so they ride the active-Tool indicator (Req 37.7) and `ui.tool`.
- **`sceneEditMru.js`** (new, pure, ≤ 150 lines): the Element_Palette's most-recent-first order. `pushRecent(list, sym)` moves `sym` to the front without duplicates, capped; `paletteOrder(recent, all)` is the recent elements first, then the rest of the Element_Table in table order (Req 37.2). Persisted in `ui.palette`. Property 45 asserts the dedupe and ordering.
- **Element_Palette** (a small popover, reusing the Toolbar popover slot or a `floating-panel`): the Element_Table elements as buttons in `paletteOrder`, the chosen one marked. Molecule_Stamps are **deferred** (they need the scene-template atoms/bonds of §7's catalog; recorded here, Req 37.10).
- **Placement** (a new router path in `sandboxFieldRoute.js`/`sandboxFieldPlace.js`): while the Place_Tool is active, an empty-space tap (no drag, no second finger) calls `spawnAt(sym, p.x, p.y, charge)` at the tapped canvas point, which `pointerToWorld` maps to the Focal_Slab depth in 3D (Req 37.3). The spawn velocity matches `spawnAt`'s existing small thermal jitter, not zero (the default to confirm). Shift+click still placement works on a fine pointer (Req 37.8).
- **`sandboxFieldErase.js`** (new, pure, ≤ 150 lines): `eraseTarget(prev, hitAtomId, moleculeOf, now)` mirrors `nextSelection` in reverse — a first tap on an atom targets that atom; a second tap within the Erase_Window on an atom of the same molecule targets the whole molecule (Req 37.6, Property 44). The router applies the target by calling `removeAtom(id)` for an atom or for each member id for a molecule. `ERASE_WINDOW_MS` = 500 ms.
- **Edit_Undo** (`sceneEditUndo.js`, new): a one-level stack of the last edit. An add's undo removes the added id; an erase's undo re-adds the removed atom(s) from the Snapshot captured before the erase (element, position, velocity, charge) through `createAtom`. **Recommended built**; it is **deferred** only if re-adding cannot reproduce the atom id deterministically for the parity harness (a replayed session addresses atoms by id), in which case the design records the reason and Edit_Undo waits for an id-preserving removeAtom/addAtom pairing. The multi-finger-tap shortcut is **deferred** (Req 37.10), because it conflicts with §27.
- **Build context and the Mode_Chip (plan review; Req 37.11–37.15, 38.11, 38.16).** The `place` and `erase` Tools and the Edit_Undo action (where built) carry `context: 'build'` in `toolbarContexts.js` (§31), so they draw in the Build group. `modeChip.js` (new, `src/utils/`, pure, ≤ 150 lines) gives `modeChipFace(tool, element)`: `{ shown: true, text: 'Placing O', icon: 'place' }` for the Place_Tool with O chosen, `{ shown: true, text: 'Erasing', icon: 'erase' }` for the Erase_Tool, and `{ shown: false }` for every other Tool, whatever the Toolbar's autohide state (Property 53). `sandboxModeChip.js` (new, `src/pages/sandbox/`) mounts a small `role="status"` element (a polite live region) over the canvas, pinned at the edge the Toolbar docks to, beside the Toolbar_Handle and clear of the Scale_Bar corner. The element has `pointer-events: none`, so a tap beneath it reaches the active Tool (Req 37.14, 37.15), and it re-renders when the active Tool or the chosen element changes. The chip uses the Build tint, and the Erasing face a warning red (`#f87171`) because it removes atoms. The Element_Palette's chosen element also fills the Tool_Chip's element slot through the ToolbarView `element` field (Req 38.16). **Default to confirm:** the Mode_Chip placement and the Erasing red; alternative: a × on the Mode_Chip that returns to the Device_Default_Tool.
- **Two fingers stay the Camera (Req 37.13).** The place and erase paths run only for a one-pointer tap released with no second pointer down, and the §27 arbiter promotes any two-pointer gesture to the Camera before a tap resolves, so a pinch under either editing Tool sends no `addAtom` or `removeAtom`.
- **As built (task 30.1; defaults to confirm).**
  - *Place_Tool.* `place` is `PLACE_TOOL` in `trapToolRegistry.js` (label "Place", no Trap), last in `TOOL_IDS` and a valid `ui.tool`. Its Toolbar item is `PLACE_ITEM` in `src/utils/toolbarPlace.js` (beside `toolbarItems.js`, which stays at 150 lines), after the Slingshot and alone in the Build group until task 30.2: Lucide `map-pin-plus` (UI_ICONS `place`), the Toolbar_Label "Place", and the name "Place atoms: choose an element, then tap empty space". It is a `tool` that also opens a popover keyed `place` (`toolPopover`). A tap selects the Place_Tool and opens the Element_Palette. A tap while it is active opens or closes the palette, and choosing any other Tool closes it. The button is `aria-pressed`, plus `aria-expanded` with `aria-controls="toolbarPalette"`. Escape closes the palette and puts focus back on Place.
  - *Element_Palette.* It is a toolbar popover (`#toolbarPalette`, under the middle of the bar) that adopts the page's `<div id="elementPalette" data-tb-popover="place">`. `sandboxPalette.js` holds the state and the events, `sandboxPaletteView.js` builds the markup, and `app-toolbar-palette.css` styles it. The palette has three parts:
    - a one-line hint, "Pick an element, then tap empty space";
    - one 44 × 44 toggle for each of the 16 Element_Table elements (`EL_SYMBOLS`, the list and order of the Spawn popover's select) in `paletteOrder`. Each toggle shows the symbol over the atomic number in the element's colour and is named "Oxygen (O)". A recently placed element has a corner dot and ", recently placed" in its name. The grid has 8 columns (two rows) and 7 on a viewport under 27 rem;
    - a Charge row: q = 0, +1, −1.

    Each row is a named group with one roving tab stop (arrow keys, Home, End), and Tab from Place reaches the armed element. Choosing an element arms it, closes the palette, and puts focus back on Place, so a user picks once and then taps, taps, taps. Choosing a charge keeps the palette open. At 768 px the palette is 394 px wide.
  - *Recent order.* `sceneEditMru.js` keeps `RECENT_MAX` = 4 elements, one row on a phone. `pushRecent` runs on each placement, not on a choice, because Req 37.2 counts placed elements. The list is persisted as `ui.palette` `{ recent }`, and `loadRecent` keeps only Element_Table symbols, each once, up to 4. The palette starts on the first `paletteOrder` element: the last element placed, or H when none is stored. The two persistence helpers live in the same module and take an injected storage; `pushRecent` and `paletteOrder` are pure.
  - *One armed element and charge.* The palette's element and charge are one state with the Spawn popover's `#spawnElementSelect` and `#spawnChargeSelect`: a change on either side shows on the other. So Shift+click, + Spawn, and the Place_Tool place the same element and charge. The charge starts at q = 0, the select's default, and a user changes it in the palette's Charge row or in the Spawn popover. The isotope is always the element's default (`defaultMass`), as on the existing spawn path, which has no isotope choice; no isotope picker was added.
  - *Placement rules.* The Place_Tool behaves like the Explore_Tool, plus placing (`PAN_TOOLS` in `sandboxFieldExplore.js`). A one-pointer drag pans wherever it starts. A tap on empty space places the armed element at the down point instead of emptying the Selection (`placeTap`, run on pointerup). A tap means a release with no drag past 8 px, no 500 ms long press, and no second pointer. Two or more pointers are the Camera (§27) and send no `addAtom` (Req 37.13). The secondary button still aims the Slingshot.
  - *Decision: a tap on an atom selects it and places nothing.* This uses the Selection model and gives the Inspector feedback without an edit. Placing on top of the atom would overlap two atoms and blow them apart. "Place nearby" needs an offset rule nobody has asked for, and doing nothing feels broken. The 32 px pick radius also keeps a placed atom at least that far from a drawn one, so new atoms never start overlapping.
  - *Depth, velocity, channel.* `createPlacer` with `pointerToSlab` (`sandboxFieldPointerGeom.js`) maps the canvas point through the drawn view's transform (Camera and Fit_Rect centre included) onto z = the Focal_Slab depth in 3D (`view.slab.depth`, box frame) and z = 0, the midplane, in 2D. The call chain is `spawnAtWorld` (`elementPicker.js`) → `createAtomPm` (`atomManager.js`; `createAtom` is now a px wrapper over it) → `wasmAddAtom`, the existing addAtom Command. There is no kernel change. The spawn velocity is `spawnAt`'s existing jitter (up to ±0.2 pm/fs on each in-plane axis, vz = 0, the default above), and the new atom becomes `selectedAtomId`, as before.
  - *Shift+click (Req 37.8).* Shift+click now runs the same placer under any Tool, so the atom lands at the world point under the cursor. Before, `spawnArmed` divided canvas px by `pxPerPm` and ignored the Camera and the box's offset in the canvas, so atoms landed away from the cursor (the "sorta worked" the maintainer saw). This is a behaviour fix and a deviation from "keep it unchanged".
  - *Audio hook.* `onAtomPlaced(fn)` in `sandboxFieldPlace.js` calls `fn({ atom, symbol, charge, at })` after each placement and returns an unsubscribe function. A listener that throws is logged and skipped. The palette's recent list already uses it, and task 32.2 can subscribe `placeBlip(symbol)`.
  - *Mode_Chip.* `modeChipFace(tool, element)` is in `src/utils/modeChip.js`. `sandboxModeChip.js` mounts `#modeChip` as the first child of `#toolbarMount`, so the bar and its popovers draw over it; an open palette covers it.
    - Live region: the chip is `role="status"` with `aria-live="polite"` and stays in the document. While no editing Tool is active, its pill is emptied and not displayed.
    - Placement: 4.5 rem (72 px) from the top, under the docked bar (bottom at 60–66 px) and the Toolbar_Handle (bottom at 58 px), with its right edge 4 px left of the bar's axis. A centred chip covered the Inspector's title on the 768 px tablet, where the default right-hand panel column starts at the axis. It is far from the Scale_Bar's bottom-left corner. Measured at 768 × 1024: left 276, top 72, 104 × 30 px.
    - Look: the Build tint, the `map-pin-plus` icon, 13 px text.
    - Input: `pointer-events: none` on the chip and the pill, so a tap on it reaches the canvas and places.
    - Updates: it re-renders on `toolchange` and `palettechange`.
  - *Tool_Chip (Req 38.16).* The palette sets the toolbar's `element` to the armed element, and the chip shows it as its badge while the Place_Tool is active ("Place C, Build context. Tap for the default tool").
  - *Overflow, revisited for the Build Tools (§31).* Pause and every Tool stay pinned except the two Push/pull instruments, `LOOSE_TOOLS`. The Optical_Tweezer and then the AFM_Tip rank last in `OVERFLOW_ORDER`, after Fit_View, so they move only after every other control. Push/pull therefore splits only on a phone, and the Build group stays whole.
    - 768 px: Reset also moves into the More menu (reset, clear, audio, developer, clouds, panels, fullscreen, labels, autohide).
    - 1024 px: Clear also moves.
    - 390 px: the row is Explore, AFM, Hand, Sling, Place, Pause and More; only the tweezer moved. With task 30.2's Erase, the AFM_Tip moves too, and Explore, Hand, Sling, Place, Erase, and Pause stay.
    - 1280 × 800: in the page the whole row still fits (measured overflow ""). In the component test layer, which has no page fonts, the 1280 px row puts Labels and Autohide into More. The toolbar tests that need the whole row therefore use 1440 px or drop the Fullscreen_Toggle.
  - *A tap that dismisses the palette.* A tap on the canvas while the palette is open closes it (the toolbar's outside-press rule for every popover) and is also the Place_Tool's tap, so it places the armed element. The palette is open only after a tap on Place, and choosing an element closes it, so this is rare. **Default to confirm**; alternative: a dismissing tap places nothing.
  - *Deferred.* Molecule_Stamps are deferred: they need §7's scene-template atoms and bonds placed as one group (several addAtom Commands plus their bonds). The multi-finger-tap shortcut stays deferred (Req 37.10). The charge is not shown on the Mode_Chip, because Property 53 fixes its text as "Placing" and the symbol.
- **As built (task 30.2; defaults to confirm).**
  - *Erase_Tool.* `erase` is `ERASE_TOOL` in `trapToolRegistry.js` (label "Erase", no Trap), last in `TOOL_IDS` and a valid `ui.tool`. The Build items live in `src/utils/toolbarBuild.js` (`toolbarItems.js` stays at 150 lines and spreads `BUILD_ITEMS`): Place, then `ERASE_ITEM`, a `tool` with Lucide `eraser` (UI_ICONS `erase`), the Toolbar_Label "Erase", and the name "Erase atoms: tap an atom, tap its molecule again to erase the rest". The Tool_Chip reads "Erase, Build context. …" in the Build tint.
  - *Erase rules.* The Erase_Tool joins `PAN_TOOLS`, so it behaves like the Explore_Tool, plus erasing. A one-pointer drag pans wherever it starts, a long press is no tap, an empty-space tap empties the Selection and erases nothing, and a tap on an atom erases (`eraseTap`, on pointerup, through `editTap` in `sandboxFieldEdit.js`, beside the router, which is at 150 lines). `eraseTarget(prev, hitAtomId, moleculeOf, now)` in `sandboxFieldErase.js`:
    - The first tap erases the tapped atom at once and opens the Erase_Window over the rest of its molecule, which is the molecule at that tap (`clusterIds` on the mirrored bond graph) minus the atom.
    - A second tap within `ERASE_WINDOW_MS` = 500 ms (inclusive, measured between the two taps' pointerdown `timeStamp`s) on any atom of that rest erases the whole rest and closes the window, so a third tap erases one atom again.
    - Because the rest is fixed at the first tap, a molecule that the first erase split apart still goes whole. For example, erasing the O of a water leaves two lone H atoms, and a tap on either takes both.
    - A tap after the window, on another molecule, or after erasing a lone atom (which opens no window) erases one atom.
    - The page eraser (`createEraser`, bound in `sandboxFieldPointer.js`) calls `removeAtom(id)` once per id, in order, and skips any id already gone. It empties the Selection when the Selection held an erased atom. `removeAtom` clears only `selectedAtomId`, which would leave stale molecule ids.
  - *Highlight.* Each erased atom leaves a short warning-red ring (`#f87171`, growing from 6 to 60 px in about 0.35 s at 60 fps) at the point where it was last drawn, using the existing wavefront effect (`SimState.waves`, `drawWavefronts`). The ring shows what went and that the window is open. Nothing is highlighted before an erase, because the spec erases on the first tap.
  - *Mode_Chip.* `modeChipFace('erase')` is `{ shown: true, text: 'Erasing', icon: 'erase', tint: ERASING_TINT }` (`#f87171`, about 7.3:1 against the chip's dark glass), whatever element is armed. `sandboxModeChip.js` needed no change beyond its comment, because it swaps the icon when the face's icon changes.
  - *Two fingers (Req 37.13).* Two or more pointers are the Camera through the §27 arbiter, early or late, and send no `removeAtom`. This is checked in the router tests, in the page binding test, and live with a CDP touch pinch (zoom 1.00 → 1.63, no removeAtom).
  - *Edit_Undo: built, not deferred (Req 37.9).*
    - Modules: `src/sim/sceneEditUndo.js` (pure, one level) and `src/pages/sandbox/sandboxEdit.js` (the page side).
    - What it records: every placement (`onAtomPlaced`: the Place_Tool and Shift+click) and every erase (`onAtomErased`). The + Spawn button and scene loads are not edits.
    - Undo of an add: it removes the added id, if the atom is still in the scene.
    - Undo of an erase: it re-adds each atom through `createAtomPm` (the addAtom Command) from the copy taken before the erase. The copy holds the element, the isotope mass, the charge, x, y, z, vx, vy, and vz. `createAtomPm` gained an optional `vz` argument so that vz is restored too.
    - A two-tap molecule erase: the rest that the second tap erases joins the record of its first atom, so one Undo puts the whole molecule back. If no erase record is live (an add or an undo came between), the rest stands alone.
    - One level: a new edit replaces the record, and an undo consumes it, with no redo.
    - Stale records: the record is tagged with the Snapshot epoch (`bridge.lastEpoch`), so a load, reset, or clear leaves nothing to undo.
    - The button: the `undo` item (`UNDO_ITEM`, an `action`, Lucide `undo-2`, label "Undo", name "Undo the last add or erase") sits in the Build group. It is enabled only while `canUndo` is true. The toolbar's `canUndo` property is updated on every record change and on the 250 ms `syncToolbar` poll, which catches epoch changes. While there is nothing to undo the button is `aria-disabled`, named "… (nothing to undo)", and does nothing on a tap or key. It stays a roving tab stop.
    - No keyboard shortcut (Ctrl/Cmd+Z) was added, because none was asked for.
  - *Ids and parity.* The re-added atoms take fresh ids (`SimState.nextId`). The page assigns every id, and the addAtom Command carries it, so the worker's command log replays a re-add exactly, whatever the id. Fresh ids also mean the mirror's `pendingRemove`/`pendingAdd` maps never hold the same id twice. Nothing depends on the old id:
    - the Selection was emptied at the erase;
    - the kernel's `forget_atom` dropped any Trap on the slot;
    - the reaction log names elements, not ids.

    The CLI/Wasm/Worker parity harness is unaffected: there is no kernel change, and its sessions contain no UI edits. Side effect: like Spawn, `createAtomPm` selects the first re-added atom when nothing is selected, so the Inspector shows it.
  - *Bonds.* No bond Command is sent. The kernel's forces come from BO(r) over the positions (Req 9.6). The baseline config generates the angle terms each step from the same 1–2 bits (`gen_angles`). The Bond_Reporter reports a pair from BO(r) alone. Atoms put back at their bond lengths therefore rebond on their own. Live, both O–H bonds of a restored water were reported again within 1.2 s.
    - Limit: atoms come back where they were, with the velocities they had at the erase. If the scene moved in between, a re-added atom can overlap a neighbour that drifted into its place, or fail to rebond to the rest of a partly erased molecule that has moved away.
  - *Audio hook.* `onAtomErased(fn)` in `sandboxFieldErase.js` calls `fn({ kind: 'atom' | 'molecule', ids, atoms })` once per erase, after the removal. A molecule's second tap is one call with the rest, and `atoms` holds copies of the erased atoms. It returns an unsubscribe function. A listener that throws is logged and skipped. Edit_Undo and the erase ring already use it, and task 32.2 can subscribe `eraseBlip`.
  - *Overflow and row layouts (measured in the page).* Erase is a pinned Tool. `undo` ranks last in `OVERFLOW_ORDER`, after the tweezer and the AFM_Tip, so it is the last control to move and the Build group splits only where nothing else can move.
    - 390 × 844 (touch): Explore, Hand, Sling, Place, Erase, Pause, and More. The AFM_Tip moves too now, and Undo goes into the More menu (brand, fit, tweezer, afm, undo, lab, …).
    - 768 × 1024 (touch): Brand, Explore, Fit, Tweezer, AFM, Hand, Sling, Place, Erase, Undo, Lab, Spawn, Heat, Pause, Step, and More. Cool and Spark join the menu (cold, spark, reset, clear, audio, developer, clouds, panels, fullscreen, labels, autohide).
    - 1024 × 768: the same row plus Cool and Spark. Reset joins the menu.
    - 1280 × 800: everything but developer, clouds, labels, and autohide. In the page the whole row no longer fits at 1280, and in the component layer it fits at 1440.
    - Known effect, not changed here: at 1280 the Developer_Drawer button is now in the More menu. The drawer returns focus to its opener on Escape or close (`openerOf`), but that opener is hidden in the menu, so focus falls to the body. The 768 tablet has worked this way since task 29.1. A possible follow-up is to fall back to the control of the hidden container, the More button. (Fixed in task 31.1: focus now falls back to the More button, §34 As built.)
  - *Deferred.* The multi-finger-tap Add/Erase shortcut stays deferred (Req 37.10). The exploding erase stays with the physics-expansion spec.

### 31. Toolbar labels, handle, and the overflow fix (tablet round 1, task 29.1; Req 38)

`toolbarFace` (`toolbarItems.js`) gives each item its icon, name, and ARIA; `app-toolbar.css` styles the bar; `appToolbarHide.js` runs the autohide; `appToolbarActions.js` `activate` runs an item. Today there are no text labels, no long-press tooltip, no autohide handle, and the "more" popover is closed only for `popover` items, so an `action`/`toggle`/`drawer` item chosen from the overflow leaves it open over the drawer (the maintainer's bug).

- **`appToolbarLabels.js`** (new, ≤ 150 lines): the label-visibility model — on by default on a coarse Primary_Pointer, off on fine, overridden by a persisted `ui.toolbar.labels` (Req 38.1, 38.2). `labelsShown(profile, stored)` is the pure rule. The template renders the item's `label` text under its `app-icon` when shown.
- **Long-press tooltip** (`appToolbarActions.js` + a small `appToolbarTip.js`): a 500 ms press on a button shows its tooltip (the item `label`) and suppresses the activation on release; a tap under the long-press time activates (Req 38.3, 38.4). This reuses the Pointer_Events_API, no `pointerType` branch.
- **Overflow labels** (`appToolbarButtons.js` `more`): each "more"-menu item renders its icon and its `label` text side by side (Req 38.5).
- **Overflow-closes-on-activate fix** (`appToolbarActions.js` `activate`): after running any item chosen while the overflow is open (not only `popover` items), set `host.popover = ''` and move focus to the "more" button, so the menu closes over the drawer (Req 38.7).
- **Toolbar_Handle** (`appToolbarHide.js`, `app-toolbar.css`): while autohidden, a small always-visible handle at the bar's docked edge marks the Toolbar and reveals it on a tap outside the Tool_Chip (Req 38.6), in addition to the existing reveal-zone and focus reveal.
- **Interaction_Contexts** (plan review; `toolbarContexts.js`, new, `src/utils/`, pure, ≤ 150 lines, beside `toolbarItems.js`, which is at its 150-line limit). `CONTEXTS` lists `explore`, `pushpull`, and `build` in that order, each with its label (`Explore`, `Push/pull`, `Build`), its tint, and its item keys; `contextOf(key)` returns an item's context, or null for a non-Tool control (Req 38.9, 38.11). Explore holds `explore` and `fit`; Push/pull holds `tweezer`, `afm`, `hand`, and `slingshot`; Build holds `place`, `erase`, and `undo` (§30). `appToolbarTemplate.js` draws each context as a `role="group"` whose `aria-label` is its label, with a separator and a tinted underline on its buttons; the group label shows as a small caption with the group while the Toolbar_Labels show (Req 38.10). The non-Tool controls (Lab, spawn, temperature, Spark, reset and clear, audio, pause and step, the drawer, the view toggles) follow the three groups in their existing `sep` groups. The Toolbar_Overflow moves those controls out first and keeps each context group whole on the row, while Req 29.4 still keeps the grab Tools and pause on it. **Defaults to confirm:** the tints Explore `#60a5fa`, Push/pull `#fb923c`, and Build `#34d399`, each at least 3:1 against the bar background (WCAG 1.4.11) and never the only cue, since the group, its label, its accessible name, and each icon carry the context too (Req 38.19); the group labels follow the Toolbar_Labels setting. Alternative: always show the group labels.
- **Explore_Tool** (plan review; `trapToolRegistry.js`, `sandboxFieldExplore.js` new, `sandboxFieldRoute.js`): an `explore` Tool id with no Trap (`toolOf` null, a `toolDef` entry) and a valid `ui.tool`. While it is active, the router sends an atom press released without moving to the existing tap-select path (the Selection model of Req 5, with the Inspector update of Req 5.9), and turns a one-pointer drag into `camera.begin` wherever it starts, over an atom or over empty space (Req 38.12, 38.13). It sends no Command, and it refines Req 9.4 (a drag that begins on an atom is a Trap or a Slingshot aim) for this Tool only. The coarse long-press aim belongs to the grab Tools and does not apply; the desktop secondary-button Slingshot aim of Req 8.8 stays. Its icon is a Lucide glyph (for example `mouse-pointer-click`) added to `scripts/build-icons.js` `ICON_MAP` and `UI_ICONS`.
- **Fit_View** (plan review; a `fit` action in the Explore context, Lucide `scan`): runs `fitView()` from `sandboxFieldFit.js` (§29), which sets zoom 1 and pan 0 at the current Zoom_Fit (Req 38.14). It is the quick way back to the whole stage after zooming in.
- **Tool_Chip** (plan review; `appToolbarChip.js`, new, ≤ 150 lines; `appToolbarHide.js`, `app-toolbar.css`): while the Toolbar is autohidden, the Toolbar_Handle is a small pill holding the Tool_Chip and a grip. `toolChipFace(view)` (pure) returns the active Tool's icon, its context tint, the element symbol when the Tool is `place` (the ToolbarView `element`, filled by §30), and the accessible name, for example "Force hand, Push/pull. Tap for the default tool", or at the default Tool "Force hand, Push/pull. Tap to show the toolbar" (Req 38.15, 38.16, 38.19). A tap on the chip fires the `toolbar-action` `default-tool`; the page (`sandboxEventsToolbar.js`) maps it to `deviceDefaultTool` (`sandboxFieldTool.js`, Req 28) and makes that Tool active, or reveals the Toolbar when the active Tool already is the default (Req 38.17, 38.18). A tap on the handle outside the chip reveals the Toolbar (Req 38.6). The chip and the grip are each at least 44 × 44 CSS px. Property 52 asserts the chip face and the tap rule.
- **Accessibility** (Req 38.8, 38.19): the labels are decoration beside the existing accessible names (the name does not change when a label shows); the handle, the Tool_Chip, the context groups, the Explore_Tool and Fit_View buttons, and the "more" items keep the 44 px target, keyboard operation, and accessible name of Req 17. **Default to confirm:** labels on by default on coarse pointers.
- **As built (task 29.1; defaults to confirm).**
  - *Labels.* Each Toolbar_Label is a short word in `src/utils/toolbarText.js` (at most 8 letters, 10 px, inside the 44 × 44 button, so the row keeps its width and the overflow measure): Explore, Fit, Tweezer, AFM, Hand, Sling, Lab, Spawn, Heat, Cool, Spark, Reset, Clear, Audio, Pause/Play, Step, Dev, Clouds, Panels, Full/Exit, Labels, Autohide, plus Move, More, and Toolbar on the handle grip. The "more" menu keeps each item's full `label` beside its icon, and the long-press tooltip shows the full label. The setting is a `labels` toggle (Lucide `tag`) beside the autohide pin, first in `OVERFLOW_ORDER`, so on a tablet it lives in the "more" menu. `ui.toolbar.labels` is written only once the user sets it (`loadLabels`/`saveToolbar` in `toolbarState.js`); the Primary_Pointer comes from the page's one reading (`devicePointer`, set as the toolbar's `pointerFine`).
  - *Long press.* 500 ms (`TIP_MS`, the canvas `LONG_PRESS_MS`); a press that moves past the 10 px tap slop is no long press; the tooltip stays 1.5 s after release; the browser long-press context menu and the touch callout are suppressed on the buttons; keyboard activation is never suppressed. A mouse held 500 ms gets the tooltip too, since no `pointerType` is read.
  - *Contexts and overflow.* With a caption the labelled bar is 58 px tall at 768 px (52 px without labels). The overflow ranks a context control (Fit_View) after every other control, so the groups stay whole wherever the non-Tool controls can make room; at 768 px audio, the drawer, clouds, panels, fullscreen, labels, and autohide go into the menu (the Fullscreen_Toggle no longer fits the tablet row), and on a 390 px phone only the Tools and pause stay, so Fit_View and step move into the menu (seven pinned 44 px buttons and the more button exceed 382 px). Task 30's two Build Tools will need the phone rule revisited (done in task 30.1: the tweezer and the AFM_Tip may now move, last, §30 As built).
  - *Explore_Tool.* A lone primary press on an atom is a Camera gesture from pointerdown (`sandboxFieldExplore.js` `downGesture`); a release with no drag and no long press selects the atom (`tapHit`). A long press is no tap, as on empty space. Explore holds no atom, so a late second finger is the Camera, never the deliberate split. The chip name reads "Explore, Explore context. …".
  - *Tool_Chip.* A chip tap that switches to the Device_Default_Tool keeps the bar hidden, so the chip shows the change; the chip is excluded from the autohide tap-reveal (`appToolbarHide.js`). A mouse near the hidden bar still reveals it first (Req 2.4), so the handle mostly serves touch. The handle hands focus to the bar's roving stop when it hides under keyboard focus. The chip's name adds the word "context" ("Force hand, Push/pull context. Tap for the default tool").
  - *Overflow close.* A disabled item chosen from the "more" menu (step while running) leaves the menu open, since nothing ran.

### 32. Reclaim the header — Brand_Button and About_Sheet (tablet round 1, task 29.2; Req 39)

The page header (`src/index.html` `#appHeader`) is a flex row of the logo, the title, and the pH / bond ΣE / last ΔH readouts (`uiReadouts.js` writes `#readoutPh`, `#readoutEnergy`, `#readoutDeltaH`). On the Pixel Tablet it eats canvas height.

- **Collapse the header** (`src/index.html`, `sandbox-view.js`): in the sandbox the header is hidden and `#appShell` takes the full viewport height (Req 39.3). Collapsing or expanding the header resizes `#canvasContainer`, which runs the §29 refit (Req 36.12). A **Brand_Button** (`app-icon` plus the Ψ² mark) is added at the start of the Toolbar (`toolbarItems.js`, a `brand` item at index 0) that opens the **About_Sheet** (Req 39.1, 39.2).
- **About_Sheet** (a `floating-panel` or a small sheet component): the branding, the subtitle, and the pH / bond ΣE / last ΔH readouts moved out of the header, with the same ids so `uiReadouts.js` keeps writing them (Req 39.4). The Brand_Button keeps the 44 px target, keyboard, and accessible name (Req 39.5).
- **Alternative (recorded, Req 39.6):** auto-hide the header on idle or scroll instead of collapsing it into the Brand_Button, if the maintainer prefers to keep the header's readouts always visible on desktop. **Default to confirm:** collapse into the Brand_Button.
- **As built (task 29.2; defaults to confirm).**
  - *Header.* `#appHeader` is gone from `index.html`, so no element is left to hide, there is no first-paint flash, and no boot refit is needed. The header held only the logo, the title, the subtitle, and the three readouts (plus `#readoutPhLabel`); nothing else had to move. A visually hidden `<h1>` keeps the page heading for assistive tech, and the sheet's title is an `<h2>`. `sandbox-view.js` changed in its module notes only. Measured: the canvas went from 768 × 925 to 768 × 1024 (portrait tablet) and from 1280 × 739 to 1280 × 800. The Zoom_Fit rose from 0.4966 to 0.5161 px/pm (+3.9 %) at 1280 × 800. It held at 0.3097 at 768 × 1024, where the box's width limits the fit and the box gains height room instead. A header put back live shrinks the Fit_Rect, and removing it grows the Fit_Rect back through the §29 ResizeObserver refit.
  - *Brand_Button.* The `brand` item is a `popover` item at index 0 of `TOOLBAR_ITEMS` (`toolbarItems.js`, now 150 lines). It leads the row as `LEAD_KEYS` in `toolbarContexts.js`, with a separator before the Explore group. `appToolbarBrand.js` draws the Ψ² mark plus the Icon_Set `brand` glyph (Lucide `chevron-down`, a caret that turns up while the sheet is open), the Toolbar_Label "About", and the name "About Quantum Atomic Sandbox". The button is not pinned. In `OVERFLOW_ORDER` it ranks after every other non-Tool control and before Fit_View. It therefore stays on the tablet and desktop rows and goes into the "more" menu, first, only on a phone, where the pinned row plus the brand (398 px) would exceed 382 px. The 44 px brand pushes Clear into the menu at 768 px, and audio and the Fullscreen_Toggle at 1024 px. Nothing overflows at 1280 px (bar 1228 px fine).
  - *About_Sheet.* The sheet is a toolbar popover (`host.popover === 'brand'`), not a `floating-panel`, so the Hide_All_Toggle and panel persistence do not apply. It is a 20 rem (320 px) card under the bar's start, about 200 px tall, with a 44 px close button. A second tap on the button, Escape, or a press outside the bar also closes it, and an open sheet holds an autohiding bar shown. Its content is the `<div data-tb-popover="brand">` in `index.html`, which `appToolbarSlot.js` adopts into the sheet's body. The readouts keep their ids, are laid out as one row each (so a long ΣE or "Acidic (H₃O⁺/H⁺)" fits), and stay in the document while the sheet is closed.

### 33. Floating panel affordances (tablet round 1, task 29.3; Req 40)

`floatingPanelTemplate.js` already draws a move-handle button, a single state-cycle button (`bar → window → docked → bar`), and an optional close button that returns to `bar`. The header reads as a title bar, not obviously draggable, and closing is only the cycle plus the conditional ×.

- **Panel_Grip** (`floatingPanelTemplate.js`, `floating-panel.css`): a visible grip glyph (dots or a bar) on the move handle, so the header reads as draggable (Req 40.1).
- **Direct-transition buttons** (`floatingPanelTemplate.js`, a small `floatingPanelButtons.js`): explicit header buttons for collapse-to-`bar`, float-to-`window`, dock-to-`docked`, and close, each calling `setState` or `close` directly (Req 40.2, 40.3). **Default to confirm:** these replace the single cycling state button; the cycle stays only as the handle's keyboard affordance (arrow keys still nudge, and the state button's keyboard path is kept for non-pointer users). Alternative: keep the cycle button and add the close button beside it.
- **Closed-state persistence** (`panelState.js`, `floating-panel.js`): a panel's record gains a `closed` boolean; `loadPanel` restores it and `savePanel` writes it, so a closed panel stays closed across loads (Req 40.4). Close now hides the panel (`hidden`) rather than returning to `bar`. Docking, undocking, closing, or hiding a docked panel changes the Fit_Rect, which runs the §29 refit (Req 36.12).
- **Panels_Menu** (`sandboxPanels.js` + a Toolbar `panels-menu` item, or an entry in the More overflow): lists the closed panels and reopens one to a shown Panel_State (`window`), clearing its `closed` flag (Req 40.5). Property 46 asserts the closed-state round trip and that each direct-transition button sets its named state.
- **Hide-all kept** (Req 40.6): the Hide_All_Toggle and `H` of Req 3.14–3.16 and the Toolbar hide mode are unchanged; the Panels_Menu is for individually closed panels, the Hide_All_Toggle for the session-wide hide. The grip, buttons, and menu keep the 44 px target, keyboard, and accessible name (Req 40.7).
- **As built (task 29.3; defaults to confirm).**
  - *Panel_Grip.* A 2 × 3 dot grip (8 × 15 px of CSS dots, `floating-panel-head.css`) sits before the panel's 20 px icon on the 44 px move handle and turns cyan on hover, on focus, and while dragging. The whole header keeps `cursor: grab`. The grip is `aria-hidden`; the handle keeps its name "Move ⟨label⟩".
  - *Direct buttons.* They replace the cycle button (the default above). `floatingPanelButtons.js` draws one button per other Panel_State (`directTargets` in `panelState.js`), in the order bar, window, docked, then close. A bar shows Open (chevron-down) and Dock, a window Collapse (chevron-up) and Dock, a docked panel Collapse and Float (Lucide `picture-in-picture-2`). The Dock glyph is the edge docking would pick now (`panel-right` or `panel-left`, from a non-persisted `edge` property that `keepInBounds` keeps). Each is a 44 × 44 button with a 16 px glyph on a 30 px chip that lights on hover; close turns red on hover. A button calls `setState` once (one `statechange`); when it held focus, focus moves to the button that goes back (Open → Collapse). Enter and Space on the move handle cycle bar → window → docked → bar, so the cycle of Req 3.2 stays as the handle's keyboard path; a pointer tap on the handle still does nothing. Names: "Open", "Collapse", "Float", "Dock", or "Close ⟨label⟩"; the tooltips say where ("Dock Inspector to the right edge", "Close Inspector (reopen it from the toolbar's Panels menu)").
  - *One row; narrow panels.* Every header is one 44 px row: the handle, the title, two transition buttons, and close, 176 px of buttons, at every shipped width (320–384 px panels, the tablet included). No menu was needed. A menu saves room only when it hides two buttons, and the second would be close, the control the maintainer could not find. The three-button bar squeezes the bar's summary line instead: the 20 rem Reaction log would keep 45 px ("No rea…"). So a bar under 21 rem hides its title (a container query in `floating-panel-head.css`), and its summary gets about 138 px; the handle's icon and the region's name still say which panel it is. The 22–24 rem bars keep the title and 118–148 px of summary. Alternative: a "⋯" menu holding Dock and close on a narrow bar.
  - *Closed state.* The four shipped panels are `closable`. Close sets a reflected `closed` attribute (`floating-panel[closed] { display: none }`), frees the panel's dock slot (`layoutDock` skips it), persists `closed: true` in `ui.panel.<id>`, and fires `close` `{ keyboard }`. The flag is written only while set, so an open panel's record is byte-identical to before. `loadPanel` returns `closed`, true only for a stored `true`. The state and position are kept while closed; `reopenPanel` clears `closed` and sets `window` (`REOPEN_STATE`, Req 40.5).
  - *Refit on close.* `closed` joined `DOCK_ATTRS` and `dockedRects` skips `[closed]`, so the task 28.4 MutationObserver on `#panelLayer` refits when a docked panel closes. Measured at 768 × 1024 touch: the Fit_Rect is 0,0,768,1024 with no docked panel, 352,0,416,1024 with Energy docked left (0.1677 px/pm), and 0,0,768,1024 again once Energy closes (0.3097 px/pm).
  - *Panels_Menu.* A Toolbar `popover` item, `panes` (`src/utils/toolbarPanes.js`, beside `toolbarItems.js`, which stays at 150 lines; Lucide `app-window`; Toolbar_Label "Reopen"; name "Panels menu: reopen a closed panel"). It shows only while a panel is closed (`requires: 'panelsClosed'`, mirrored by `syncPanelsMenu` on every toolbar sync), so the default toolbar does not change. It follows the Hide_All_Toggle on the row and in `OVERFLOW_ORDER`. At 768 px it goes into the More menu right after "Hide all panels (H)" and the row stays as it was. At 1280 px it stays on the row, and Labels and Autohide move into a More menu, since the 1228 px bar plus one 44 px button exceeds the 1272 px of room. Its popover (`#toolbarPanes`, under the bar's end) holds the page's `<div data-tb-popover="panes">`, which `src/pages/sandbox/sandboxPanelsMenu.js` fills with one 44 px toggle per panel: the panel's icon and label, `aria-pressed` while the panel shows, and a "Close" or "Reopen" hint. Choosing an entry closes the menu. A closed panel reopens as a `window` and its move handle takes focus; a shown one closes. When the last closed panel reopens, the item and its menu go. A panel closed from the keyboard hands focus to the item, or to the More button that holds it. Alternative: a permanent item, rejected because it would keep two controls in a More menu on the 1280 px desktop.
  - *Hide_All interplay.* Hide_All skips closed panels, so neither `H` nor the toggle shows a closed panel, and it is still closed after the unhide. Reopening a panel from the Panels_Menu while the rest are hidden shows that panel at once (`releasePanel` takes it out of the hide); the rest return with the toggle. The hide stays session-only; `closed` persists.
  - *Fixed on the way.* `placeOverflow` drops a button whose row slot is gone: a conditional item that stops showing while its button sits in the More menu would otherwise stay there and then appear twice. An `app-icon` made with `createElement` needs its `name` property set; it does not read the attribute.
  - *Icons.* New UI_ICONS `panel-collapse` (chevron-up), `panel-float` (picture-in-picture-2), `panel-dock-left` (panel-left), and `panels-menu` (app-window); `panel-minimize` went with the cycle button; `src/icons.json` was regenerated (`node scripts/build-icons.js`).

### 34. Renderer consistency — readout, toggle state, and Canvas_LOD (tablet round 1, task 31; Req 41)

`chooseRenderer` (`splatChoice.js`) returns `'webgpu'`, `'splat-canvas'` (up to `CANVAS_SPLAT_MAX_ATOMS` = 64), or `'canvas'` (the plain glow), and `sandboxOrbitals.js` holds the WebGPU adapter, the loss reason, and the drawn kind in `state()`. Knallgas_3d (about 192 atoms) without usable WebGPU falls to `'canvas'`, where the Cloud_Mode toggle does nothing and the §29 ghosts show.

- **Renderer_Readout** (a Developer_Drawer section, `sandboxOrbitals.js` `state()`): WebGPU available / lost / absent (from the adapter, the `onLost` reason, and whether `navigator.gpu` exists), the drawn kind (`webgpu` / `splat-canvas` / `canvas`), and the atom count against `CANVAS_SPLAT_MAX_ATOMS` and the WebGPU path (Req 41.1). A console note already logs a device loss; a note is added when the renderer first falls to the plain glow because the atom count is over the threshold without WebGPU (Req 41.6). This is the diagnosis step: it will say plainly whether the Pixel Tablet has WebGPU, is losing it, or never had it.
- **Toggle state** (`toolbarItems.js` `toolbarFace` for `clouds`, the drawer render toggle): when the active renderer cannot draw clouds (`'canvas'`), the Cloud_Mode button and the "Gaussian Splats" toggle show a disabled or explanatory face (`disabled: true` with a reason in the label/title) rather than silently doing nothing (Req 41.2); while clouds can draw they stay active (Req 41.3). A `canDrawClouds` flag comes from the orbital layer's chosen kind.
- **Canvas_LOD** (`splatLod.js`, new, pure, ≤ 150 lines): `nearestForClouds(atoms, focus, selection, max)` partitions the atoms into the `max` (= `CANVAS_SPLAT_MAX_ATOMS`) nearest the Selection, then the Camera focus, for the cloud set, and the rest for the glow set (Req 41.4). `sandboxOrbitals.js` and the splat Canvas path (`splatCanvas.js`) draw clouds for the cloud set and let the Canvas_Renderer draw the plain glow for the rest, used only when the measured per-frame budget holds; otherwise the plain glow and the explanatory toggle stand (Req 41.5). Property 47 asserts the partition is exactly the nearest `max`. The §29 ghost fade and cull apply on both paths (Req 41.7).
- **Perf note.** The Canvas_LOD adds the cloud cost of up to 64 atoms plus the glow of the rest; task 31 measures it on knallgas_3d against the Req 18 budgets (the accepted Trap-drawn tail aside) and keeps the plain glow if it does not hold. **Default to confirm:** Canvas_LOD on when the budget holds.
- **As built (task 31.1; defaults to confirm).**
  - *Readout.* A `renderer` section ("Renderer", open by default) in `src/index.html`, the first of the page's drawer sections. It follows the drawer's own two template sections (Physics controls, Thermo plot), so on the 800 px tablet it sits one scroll down. The block `#rendererReadout` has a verdict line, a hint line (shown only on an insecure page), and four rows: WebGPU, Renderer, Atoms, and Isolated. Styles are in `developer-drawer-readout.css`. The verdict is green while clouds draw, amber on the plain glow, and grey while checking. The WebGPU value is green when available, red when lost, and amber when absent. The words carry every state, and the colours only repeat them.
  - *Wording* (`src/sim/splat/splatStatus.js`, pure). WebGPU: `available: <vendor> <architecture>` (plus "(software fallback adapter)" for a fallback adapter), `lost: device lost: <reason>`, `checking: requesting an adapter`, or `absent: <why>`. The absent reasons are checked most basic first: `not a secure context (http)` when `isSecureContext` is false, then `navigator.gpu missing`, then `adapter request failed` (the `no WebGPU adapter` rejection of `initGpu`), then `set-up failed: <message>` for a device, shader, or presentation-probe error. Renderer: `webgpu (clouds on WebGPU), N splats`, `splat-canvas (clouds on the Canvas), N splats`, or `canvas (plain glow, no clouds)`. Atoms: `192, over the Canvas cloud limit of 64; WebGPU: no limit` (or `within`). Isolated: `crossOriginIsolated: yes, SharedArrayBuffer snapshots` or `no, postMessage snapshots`, the Snapshot transport `simClient.js` picks (added at the maintainer's request, beyond Req 41.1's list). The verdict is one of: `Clouds on WebGPU`; `Clouds on the Canvas: WebGPU <status>`; `Plain glow: 192 atoms > 64 and WebGPU <status>`; `Plain glow: the Gaussian Splats toggle is off`; `Plain glow until the WebGPU check settles`. The verdict leaves the reason to the WebGPU row below it, which keeps the line short and avoids "(not a secure context (http))". The insecure-page hint reads "WebGPU needs a secure context: open the page over https or on localhost".
  - *State.* `createOrbitalLayer` `state()` adds `atoms`, `splats`, `max` (`CANVAS_SPLAT_MAX_ATOMS`), `api` (whether `navigator.gpu` exists), `secure`, and `isolated`. It keeps `kind`, `gpu.adapter`, `fallback.reason`, `lost`, and `drawn`. The three context flags are read once, at creation. `dropLayer` and `toggleLabel` moved to `sandboxOrbitalsCanvas.js` to keep `sandboxOrbitals.js` at 150 lines.
  - *Console note* (`src/sim/splat/splatGlowNote.js`). The note is a `console.warn`: `[qas] orbital clouds: plain glow, 192 atoms > CANVAS_SPLAT_MAX_ATOMS (64) and WebGPU absent: not a secure context (http); WebGPU needs https or localhost`. The tail after the reason appears only on an insecure page, and the lost form ends `WebGPU lost: device lost: <reason>`. A latch (`glowNoteOnce`) logs it once per page load, on the first glow frame whose WebGPU check has settled as absent or lost, with the Gaussian Splats toggle on (a toggle-off glow is no fallback) and the atoms over the limit. After it logs, it reads no more state. Each fall from WebGPU to a Canvas path already logs: `[splat] WebGPU unavailable (<reason>); Canvas fallback` at set-up, and the device-loss warning. So Req 41.6 is covered by these two notes and the new one.
  - *Refresh gating* (`src/pages/sandbox/sandboxRendererReadout.js`, bound in `sandboxEvents.js`). A requestAnimationFrame loop reads `pageOrbitals()?.state()` and paints once per frame, writing only text that changed. It runs only while the section's `<details>` and the `<developer-drawer>` are both open (`sectionOpen` from `audioMixerMeters.js`). A MutationObserver on their `open` attributes starts and stops the loop. Measured live: 0 reads with the drawer closed, 60–61 reads/s open, and 0 with the section closed.
  - *Focus fix* (`developerDrawerFocus.js` `focusTarget`, used by `closeDrawer` and the close-on-toggle path in `developer-drawer.js`). Focus returns to the opener while the opener is rendered (`getClientRects`). Otherwise it goes to the rendered control whose `aria-controls` names an ancestor of the opener, which is the More button for the overflow menu. Failing that, it goes to the Toolbar row's roving stop or its first rendered button. Measured live at 1280 × 800 touch: Escape lands on the More button. This closes the §30 known effect.
  - *Live* (`.check/cfui-31.1/live.mjs`, knallgas_3d at 1280 × 800 touch). Over `https://qas.tn42.com/sandbox` with the WebGPU flags: webgpu, `available: apple metal-3`, crossOriginIsolated yes, no glow note. With `navigator.gpu` deleted: canvas, `absent: navigator.gpu missing`, one glow note. With no flags (headless): canvas, `absent: adapter request failed`, one note. Over `http://192.168.86.60:6342/sandbox`: not a secure context, `navigator.gpu` absent even with the flags, canvas, `absent: not a secure context (http)` plus the hint, crossOriginIsolated no (the COOP/COEP headers arrive but are ignored on an insecure origin), transport postMessage, one note. This is the maintainer's Pixel Tablet case.
  - *Alternative (recorded).* Move the Renderer section above the drawer's own two sections, so the readout shows without scrolling. That changes the drawer slot's adopt order (`developerDrawerSlot.js`), so it was left out.
- **As built (task 31.2; defaults to confirm).**
  - *Gate* (`src/sim/splat/splatCloudGate.js`, pure). `canDrawClouds(s)` reads the orbital layer's `state()`. It is true while the kind drawn draws clouds, while WebGPU is available (at any atom count), while the atoms are within `CANVAS_SPLAT_MAX_ATOMS`, while `s.lod` is true, and while the WebGPU check is still pending. It is false only over the limit with WebGPU settled as absent or lost. The pending case counts as true so the faces do not flash a disabled state on load. The Gaussian Splats toggle does not enter: it is the user's choice, not the renderer's. A table test checks that `canDrawClouds` agrees with `chooseRenderer` with the toggle on, once WebGPU has settled. The layer also exposes it as `canDrawClouds()` (`sandboxOrbitals.js`).
  - *Reason wording.* `cloudsReason` reuses `gpuStatus` (`splatStatus.js`), so it is the readout's wording: `Clouds need WebGPU here: 192 atoms > 64; WebGPU absent: not a secure context (http)`, or `…; WebGPU absent: navigator.gpu missing`, or `…; WebGPU lost: device lost: <reason>`.
  - *Cloud_Mode button: disabled, and it explains itself.* While `cloudsWhy` (a new `<app-toolbar>` property, '' while clouds can draw) is set, `cloudFace` (`toolbarClouds.js`) keeps the mode icon and returns `disabled: true` with the name `Cloud mode: Combined, unavailable. <reason>`. The button template renders that as `aria-disabled="true"`, not the `disabled` attribute, so the button stays focusable and tappable. The existing `.tb-btn[aria-disabled='true']` style dims it, and the name is also its `title`. A tap or Enter runs nothing: `activate` already skips a disabled face, so there is no cycle and no `toolbar-action`. Instead the tap shows the tooltip with that name (`appToolbarTip.js`) for `TIP_WHY_MS` = 5000 ms, long enough to read the reason. A long press shows it as before (29.1). Two alternatives were rejected. A true `disabled` button cannot be focused or tapped, so on touch it could not explain itself. A button that cycles and also explains would still change a persisted mode with nothing visible, which is the reported symptom.
  - *Gaussian Splats toggle: explanatory, and it stays operable.* On the plain glow the toggle still shows or hides the glow (`rendererAtoms.js` and `rendererBonds.js` read `showGaussian`), so disabling it would remove a working control. A note, `<p id="gaussianWhy">` in `src/index.html` (amber, 11 px, its own row under the toggle), reads `Plain glow only. <reason>`. The checkbox names the note as its description (`aria-describedby="gaussianWhy"`). While clouds can draw, the note is empty and hidden, so the checkbox has no description.
  - *Toggle off (beyond Req 41.2's renderer case).* With the Gaussian Splats toggle off, a Cloud_Mode tap also changes nothing drawn. The button therefore takes the same disabled face, named `Clouds are off: the Gaussian Splats toggle is off (Developer drawer)`. When both apply, the renderer reason wins. The toggle gets no note for its own off state.
  - *Every disabled Toolbar button now explains itself on a tap.* The tap rule lives in `appToolbarTip.js` and applies to any `aria-disabled` Toolbar button, so Step ("pause first") and Undo ("nothing to undo") now show their names on a tap too. This is a deliberate side effect. A disabled item in the More menu still leaves the menu open (§31).
  - *Page sync* (`src/pages/sandbox/sandboxCloudGate.js`, bound in `sandboxEvents.js`). `syncCloudGate` writes `cloudGate(state())` into every `<app-toolbar>`'s `cloudsWhy` and into the note, and only writes a value that changed. `bindCloudGate` runs it at once and then every `GATE_MS` (250 ms, the toolbar's own sync cadence). A device loss, a scene load across the limit, the toggle, or WebGPU becoming available therefore shows within 250 ms. The gate has its own timer so that `sandboxEventsToolbar.js` (148 lines) stays as it was.
  - *Drawer Cloud_Mode radios.* The radios stay operable and get no note of their own. They show the chosen mode, and the note sits between the toggle and them. Alternative (recorded): also point the radiogroup's `aria-describedby` at the note. It was left out because it would replace the group's `title` as its description.
  - *Hook for 31.3.* While the Canvas_LOD draws and its budget holds, 31.3 sets `lod: true` in `state()`. `canDrawClouds` already reads it (the `GateState` typedef), so the controls go active without a change here. If 31.3 instead reports the LOD path as a kind that draws clouds, `drawsClouds(s.kind)` covers it while the toggle is on.
  - *Files.* New: `splatCloudGate.js` (62 lines), `sandboxCloudGate.js` (58). Changed: `toolbarClouds.js` (51), `toolbarItems.js` (150), `app-toolbar.js` (150), `appToolbarTip.js` (137), `sandboxOrbitals.js` (150), `sandboxEvents.js` (37), and `src/index.html`. The three files at the limit stay at 150 lines because comments were reflowed.
  - *Live* (`.check/cfui-31.2/live.mjs`, knallgas_3d at 1280 × 800 touch, where the clouds button sits in the More menu). Over `http://192.168.86.60:6342/sandbox`: the button is disabled with `…; WebGPU absent: not a secure context (http)`. A touchscreen tap shows that name as the tooltip, does not cycle, and leaves the More menu open. The drawer note shows the same reason. After mol_h2o loads (3 atoms, splat-canvas) the button is active, the note is gone, and a tap cycles to Orbitals. Over `https://qas.tn42.com/sandbox` with `navigator.gpu` deleted: the reason is `navigator.gpu missing`. With the WebGPU flags: webgpu, the button is active, and a tap cycles. After a real GPU-process crash (CDP `Browser.crashGpuProcess`), the renderer is canvas and the button is disabled with `WebGPU lost: device lost: A valid external Instance reference no longer exists.` The tap's tooltip shows it, and the page does not reload.
- **As built (task 31.3; defaults to confirm).**
  - *Cloud set* (`src/sim/splat/splatLod.js`, pure). `nearestForClouds(atoms, focus, selection, max, { flat, keep, slack })` ranks the Selection's atoms first, then by distance to the Camera focus, then by atom id, so equal distances rank the same whatever the input order. The first `max` ids are the cloud set and the rest, in input order, the glow set. In the 2D view (`flat`) the distance is in the screen plane, because that view draws every atom in one plane; in 3D it counts depth. A Selection larger than `max` keeps its atoms nearest the focus. `lodFocus(view, box)` is the Camera focus: the view anchor plus the pan, at the Focal_Slab depth in 3D (as `renderLocality.js`). `lodAtoms(atoms, view, box)` places each world atom at its minimum image about the view centre, where `buildView` and the Splat_Renderer's scene draw it.
  - *Stability.* The set is chosen again at most every `LOD_REFRESH_MS` (250 ms), and at once when the Selection changes (`sandboxOrbitalsLod.js`). An incumbent's distance counts × (1 − `LOD_SLACK`) with `LOD_SLACK` = 0.15, so an atom at the cut changes sides only when another atom is at least 15 % nearer. Measured live with knallgas_3d running (`.check/cfui-31.3/live.out`): 1.0–1.5 atoms per second change sides, in 4–6 of 114–141 frames over 4 s. A pan moves the set with the focus: after a pan of 0.3 box widths at zoom 1.6, the clouds averaged 481–489 pm from the new focus and the glow atoms 1365–1379 pm. A touch tap at the glow atom farthest from the centre selected a two-atom molecule there, and both atoms were in the cloud set 600 ms later (the Selection change re-chooses the set on the next frame). Choosing the set (`lodAtoms`, `nearestForClouds`, and the `Set`) takes 0.087 ms for 384 atoms in node on the M2 Pro (`rankCost.out`), so the refresh period exists for stability, not cost.
  - *Per-atom drawing.* `setSplatClouds(on, set)` (`splatChoice.js`) now takes the Canvas_LOD cloud set, and `cloudAtom(id)` says whether an atom is a cloud this frame: every atom while clouds draw without a set, else the set's atoms only. `splatCloudSet()` returns the set. The Canvas_Renderer reads `cloudAtom` per atom. `rendererAtoms.js` draws the body (the core disc, outline, and symbol) for a glow atom and nothing for a cloud atom. `rendererAtomPass.js` draws ghosts, far-LOD dots, and fog discs for glow atoms only. `rendererBonds.js` draws the bond glow only where neither atom is a cloud. `rendererCloudLabels.js` draws Nucleus_Markers and laid-out labels for the cloud set only. `rendererSelection.js` uses the cased, unparallaxed ring when the selected atom is a cloud. No atom is drawn twice. On the splat side, the layer passes the set as `view.only`. `sceneOf` (`splatScene.js`) adds `drawn(k)`, and `buildInstances` and `buildLobeInstances` skip undrawn atoms. The bond graph stays whole, so a cloud atom keeps the frame, hybrids, and bond orders it has in the full scene. A Density_Mode bond term draws while either of its atoms draws (`splatDensity.js`), at the drawn atom's display share.
  - *Ghosts (Req 41.7).* On the Canvas_LOD path the ghost tiles are visited as on the plain-glow path, with the same `ghostTiles` cull and `ghostAlphaAt` fade. Glow atoms keep their ghost copies. Cloud atoms have none, as on the full-cloud path, where the Splat_Renderer draws no ghost clouds. At zoom 1 the cloud set is central, so its atoms' copies would fall past the Ghost_Margin anyway. Live at the right box edge (zoom 2.2): 17–21 faded ghosts of glow atoms in 1 tile.
  - *Why the budget is a frame rate.* The first gate timed the cloud draw's script time. It allowed the Canvas_LOD at 4.7–6.6 ms per frame, and the Req 18 harness then failed three budgets (`.check/cfui-31.3/simFps-lod-cpu8.out`): knallgas_3d 36.2 fps (18.2), water_liquid 23.0 fps (18.3), and the Trap Command 27.5 ms (18.5). Most of the Canvas fallback's cost is raster work after the draw calls return (SwiftShader in the headless Reference_Device), so script time hides it. The gate therefore measures the page's render frame rate while the Canvas_LOD draws.
  - *Gate* (`src/sim/splat/splatLodBudget.js`, pure; a runtime measure with a latch). `LOD_BUDGET` = { fps 60, heavyFps 30, heavyAtoms 300, tolerance 0.05, trim 0.05, warmup 10, window 40 }. The floor is the Req 18 target of the scene's class less the harness's 5 % tolerance: 57 fps up to 300 atoms (Req 18.2, knallgas_3d) and 28.5 fps above (Req 18.3, water_liquid). After 10 warm-up frames, the rate of the last 40 frame intervals (the slowest 5 % left out) is checked every 20 frames while the Canvas_LOD draws. While it is measuring, the budget holds, so the clouds draw and can be measured. Once a check is under the floor, the budget latches and the plain glow stays. The latch is the hysteresis: the path never returns to clouds by itself, so it cannot flap. Each Cloud_Mode and scene class has its own latch for the page session (`sandboxOrbitalsLod.js`), because the cost differs by mode and the target by class. So a later scene load in the same mode does not draw clouds for a second before it falls back again, and switching mode measures the new mode. The check keeps running while the Canvas_LOD holds, so a heavier zoom, a heavier mode, or other page load can still latch it. `chooseRenderer` takes `lod: lod.allowed()`, and above the limit without WebGPU it returns `'splat-canvas'` while that holds.
  - *Measured on the Reference_Device* (headless Chromium 158, SwiftShader, M2 Pro, 1024 × 768 @1x; `.check/cfui-31.3/lodCost-3.out`; page rAF rate over 5 s and the page frame's script time p50). knallgas_3d (192 atoms): plain glow 60.0 fps (1.6 ms); Canvas_LOD Combined 37.0 fps (6.6 ms), Orbitals 43.9 fps (5.2 ms), Density 59.4 fps (3.2 ms); at zoom 2, Combined 39.6 and Density 59.2 fps. The gate latched Combined at 35.6 fps < 57.0 and held Density at 59.2 fps. water_liquid (384 atoms): plain glow 32.8 fps (4.4 ms); Combined 23.0, Orbitals 27.4, Density 31.5 fps (7.1 ms). The gate latched Combined at 22.9 fps < 28.5 and held Density at 30.1 fps. In the harness (`scripts/perf/simFps.js`), with the gate in the default Combined_Mode (`simFps-gate-combined-2.out`), every budget passes: knallgas_3d 59.3 fps, water_liquid 31.2 fps, Trap Command 1.7 ms, Trap drawn 1 frame. With Density_Mode preset (`--import .check/cfui-31.3/densityView.mjs`, `simFps-gate-density.out`), every budget passes too: 60.0 fps, 30.9 fps, Trap Command 2.9 ms. The first frame-rate gate (warmup 20, window 60) left knallgas_3d at 54.8 fps in the harness (`simFps-gate-combined.out`), because the harness's 5 s window included about 2 s of measuring at 40 fps. The shorter warm-up and window fixed that.
  - *Decision.* On the Reference_Device the Canvas_LOD meets the Req 18 budgets in Density_Mode only. In the default Combined_Mode and in Orbitals_Mode it does not (23–44 fps), so the gate keeps the plain glow and the §31.2 explanatory toggle (Req 41.5). The gate decides per device, so a device with faster Canvas raster (GPU-accelerated 2D on a real tablet) can keep Combined. At the Pixel Tablet's 1280 × 800 viewport in the same headless browser, over three live runs of both origins (`live.out` keeps the last run; the two earlier runs' numbers are from their console output, which the next run overwrote), Combined latched at 31.1–33.6 fps in all six. Density is marginal there: it held at 58.3–60.6 fps in three runs, two of which then latched at 55.3–56.8 fps once the Developer_Drawer was open, and it latched at 45.6–52.3 fps in the other three.
  - *Readout wording* (`splatStatus.js`). While the Canvas_LOD draws, the verdict is `Clouds on the Canvas for the 64 nearest atoms; glow for 128`. The Renderer row adds `; Canvas_LOD: 64 clouds + 128 glow, 59.2 fps`, or `…, measuring` before the first check. Within the limit the row does not mention a latched Canvas_LOD. Once the budget latches, the verdict is `Plain glow: 192 atoms > 64 and WebGPU absent; Canvas_LOD over budget` and the Renderer row reads `canvas (plain glow, no clouds); Canvas_LOD off: 35.6 fps < 57.0 fps over 40 frames`. The `state()` adds `lod`, `clouds`, `lodFps`, and `lodOver`.
  - *Toggle reason* (`splatCloudGate.js`). `canDrawClouds` is true on the Canvas_LOD path, because the kind drawn is `'splat-canvas'` (and `lod` is true). Once the budget latches, the reason gains the budget: `Clouds need WebGPU here: 192 atoms > 64; WebGPU absent: navigator.gpu missing; the Canvas_LOD is over its frame budget (32.2 fps < 57.0 fps over 40 frames)`.
  - *Console note (Req 41.6)* (`splatGlowNote.js` `lodGlowNote`, logged by the layer each time a latch trips): `[qas] orbital clouds: plain glow, the Canvas_LOD is over its frame budget (32.2 fps < 57.0 fps over 40 frames); 192 atoms > CANVAS_SPLAT_MAX_ATOMS (64) and WebGPU absent: navigator.gpu missing`. The 31.1 count note (`glowNote`) now stays quiet for a Canvas_LOD fall and while the Canvas fallback is still being built after a device loss, since the Canvas_LOD follows then.
  - *Visual result* (`.check/cfui-31.3/*-forced-cut-*.png`, with the budget floors at 0 so that the Canvas_LOD draws). A cloud atom and a glow atom do not read as the same kind of thing. A cloud atom is its cloud, with a Nucleus_Marker and an outlined symbol. A glow atom is the plain path's body: a dark core disc with an element-coloured ring, its symbol, and its mass, at the zoom-scaled size. Snapshot atoms carry no `electrons`, so the plain path draws no orbital glow for them (`wasmBridgeEntities.js`). In Density_Mode the colours agree: H is blue and O is red in both. In Combined_Mode the lobes are phase-coloured (H gold, O blue and white) beside blue and red rings, so the cut reads as two drawing styles. Bonds across the cut keep their line. A mixed bond has no Canvas bond glow, and in Density_Mode its bond term draws at the midpoint with the cloud atom's share only, so it is fainter than a bond between two clouds.
  - *Known effects.* (1) The first scene over the limit in a mode draws clouds while they are measured: 50 frames, about 1.6 s at 32 fps, then the glow. This happens once per Cloud_Mode and scene class per page session. (2) The continuous check also counts page load that is not the Canvas_LOD's, such as an open Developer_Drawer, so a marginal mode can latch then. (3) While the budget is over, the Toolbar's Cloud_Mode button is disabled (§31.2), so Density_Mode has to be chosen from the drawer's Cloud_Mode radios. The reason does not suggest it.
  - *Alternatives (recorded).* A static gate, the Canvas_LOD in Density_Mode only, would avoid effect (1) on the Reference_Device. It cannot adapt to a faster or slower device, so the runtime gate was chosen. A softer glow body for glow atoms on the Canvas_LOD path (no disc, a faint element-coloured halo) would match the clouds better. It is a visual change to the plain path's atoms, so it was left out. A hint in the reason to try Density_Mode was also left out.
  - *Tests.* `splatLod.test.js`: the partition (disjoint, covering, the cloud set ≤ max, nearest first), the Selection first, ties by id across input orders, flat versus 3D, the hysteresis, `lodFocus`, and `lodAtoms`. `splatLodBudget.test.js`: the floors, holding at 60 fps, the latch after the warm-up and a window, trimmed slow frames, the heavy class, and an interval-less frame. `splatChoice.test.js`: `lod` in `chooseRenderer`, `cloudAtom`, and `splatCloudSet`. `splatCloudGate.test.js` and `splatStatus.test.js`: the Canvas_LOD gate, reason, wording, and notes. `splatScene.test.js`: `drawn` and the whole bond graph for the drawn O's lobes. `rendererAtoms.test.js`: cloud atoms as clouds and the rest as bodies, each once, and the bond glow rule. `rendererGhostPass.test.js`: the glow atoms' ghosts faded and culled, and none for cloud atoms (Req 41.7). Browser: `orbital-layer-lod.test.js` (new: the Canvas_LOD holding, the Selection joining, and the budget over with its note and a verdict that stands), plus the updated `orbital-layer.test.js`, `developer-drawer-readout.test.js`, and `app-toolbar-clouds.test.js`.
  - *Files.* New: `splatLod.js` (96 lines), `splatLodBudget.js` (86), `sandboxOrbitalsLod.js` (111). Changed: `splatChoice.js` (104), `splatScene.js` (79), `splatInstances.js` (150), `splatLobes.js` (150), `splatDensity.js` (129), `splatStatus.js` (148), `splatCloudGate.js` (63), `splatGlowNote.js` (58), `rendererAtoms.js` (147), `rendererAtomPass.js` (112), `rendererBonds.js` (99), `rendererSelection.js` (126), `rendererCloudLabels.js` (149), `sandboxOrbitals.js` (148; the options typedef moved to `sandboxOrbitalsCanvas.js`, 90). No kernel or physics file changed.

### 35. Audio follow-ups — remembered enable and the Tool_Channel (tablet round 1, task 32; Req 42)

Audio is off and the enable is never stored (`SimState.audioEnabled` starts false, `audioPrefs.js` drops any `enabled`/`mute` key); the Soft_Start fades the output in on an enable (§26). The mixer has seven channels (pad, formed, broken, clicks, strum, cue, noise); there is no channel for the user's own tool interactions, so the maintainer found interaction sources less obvious than the physics sources.

- **Audio_Arm** (`audioPrefs.js`, `sandboxEventsControls.js`, `audioSynth.js`): a persisted `arm` boolean is added to `ui.audio`. On a load with `arm` true, the page registers a one-shot first-gesture listener (a `pointerdown`/`pointerup`/`keydown` on the page, the activation-triggering events) that calls `initAudioIfNeeded()` and runs the Soft_Start, then removes itself (Req 42.3). Before that gesture no AudioContext is created (Req 42.4), honouring the browser's user-gesture requirement for Web Audio. Enabling sets `arm` true; disabling sets it false (Req 42.2, 42.5). The live master enable (`SimState.audioEnabled`) and the master mute stay unpersisted (Req 42.6): a first-time visitor with no `arm` stays silent (Req 42.1), and the master mute is kept unpersisted for the same reason as Req 33.23 — a stored mute would make an armed load silent with nothing in the default view to explain why. The Toolbar Audio toggle reads the armed/sounding state on load (Req 42.7). **Default to confirm:** the master mute stays unpersisted; the alternative is to persist the mute instead of the arm.
- **Tool_Channel** (`audioChannels.js`): an eighth Mixer_Channel `tool` on the events submix, default level **0.5** (modest, like the clicks), its Calm cap `CALM_SCALE` of the default, its fader top +6 dB (Req 42.8, 42.12). `CHANNELS`, `CHANNEL_NAMES`, `MIX_DEFAULTS`, and `CALM_CAPS` extend to it. The four-fader/seven-channel migration leaves `tool` at its default when it is missing (Req 42.12, extending Req 33.39), idempotently.
- **`audioTool.js`** (new, ≤ 150 lines): the interaction voices, played on the `tool` channel from UI events and the held-Trap Snapshot state, never a Command (Req 42.13). `grabTick()`/`releaseTick()` are soft ticks; `tetherHum(f)` is a quiet sine whose pitch rises with the Trap force fraction `f = |F|/cap` (the same `f` the Tether draws, §13/§20), a continuous voice started on grab and ended on release (Req 42.10); `launchSwoop(energy)` is a rising swoop on a Slingshot release; `placeBlip(el)`/`eraseBlip(el)` are tonal blips pitched from the element's `elementNote` (`audioElement.js`, Req 42.11). The grab/release/launch hooks fire from the Tool and Slingshot paths (`trapTool.js`, `sandboxFieldAim.js`), the place/erase hooks from §30, and the tether hum reads the held Trap each frame. All on the Tool_Channel with its own meter and the modest default (Req 42.9).
- **Mixer row** (`audio-mixer`): a Tool_Channel row with a fader, a mute, and an activity meter, laid out and reachable at the tablet reference viewports (Req 42.14), like the other channel rows.
- **Optional (Req 33, mixer labels note):** the mixer rows may each carry a one-line source description; recorded as a small nicety, not required.
- **As built (task 32.1, the Audio_Arm; defaults to confirm).**
  - *Record* (`audioPrefs.js`). `AUDIO_DEFAULTS` gains `arm: false`. `sanitizeAudioPrefs` keeps a boolean `arm` and turns any other kind off. A first visit (no record), a seven-channel record from before the arm, and a four-fader record all load with `arm` off (Req 42.1). `enabled`, `mute`, and `mutes` are still dropped (Req 42.6).
  - *Who writes it.* The Audio_Mixer is the only writer of `ui.audio`. It holds the whole record in memory and stores all of it on every change, so `arm` goes through it (`audioMixer().set({ arm })`). A separate write would be overwritten by a stale `arm` on the next fader move. `initAudioIfNeeded()` sets `arm` after an enable that sounds, and only if it is not already set (Req 42.2). `stopAudio()` clears it (Req 42.5). An enable that fails (no Web Audio, or the context throws) stores nothing. Reset mix and the Calm_Preset keep `arm`, and `mixer.state()` now includes it.
  - *Arming on load* (`src/pages/sandbox/sandboxAudio.js`, new). The Toolbar Audio toggle (`toggleAudio`) moved here from `sandboxEventsControls.js`, whose only importer, `sandboxEventsToolbar.js`, now imports it from here. No re-export was kept. `bindAudioArm(target = window, storage)` runs first in `bindControlEvents`, before `bindToolbar`, so the toolbar's first sync already shows the armed face. It reads the stored record directly (`loadAudioPrefs`) and creates no engine, mixer, or AudioContext (Req 42.4). If `arm` is set, it registers `onFirstGesture` (`src/utils/audioArm.js`, new). `audioArmed()` is true while that listener waits.
  - *Which gesture starts it* (`audioArm.js` `activates`). The listener starts audio only on the HTML activation-triggering input events: a mouse `pointerdown`, a touch or pen `pointerup`, or a `keydown` other than Escape. Where the browser reports `navigator.userActivation`, it must also be active. A touch `pointerdown` grants no activation yet, and an AudioContext created then would stay suspended, so a touch starts audio on its `pointerup` and a mouse on its `pointerdown`. The start calls `initAudioIfNeeded()`, which is the same Soft_Start enable as the toggle's (Req 42.3). The listener removes itself before it starts audio, so it runs once.
  - *Passed through, not swallowed.* The listener sits on the window in the capture phase and is passive. It never calls `preventDefault` or `stopPropagation`. The first tap, drag, pinch, or key therefore still reaches its target and does what the user meant: a Tool tap selects, places, or erases, and a drag moves the Camera.
  - *The Audio toggle as the first gesture.* The listener skips any event whose target is inside `[data-toolbar-item="audio"]` and leaves it to the toggle. The toggle's click then starts audio once and cancels the pending listener. Without the skip, the press would start audio and the click that follows would turn it straight back off. A long press on the toggle (its tooltip) or a press dragged off it starts nothing, and the arm stays pending. **Default to confirm:** the armed toggle means "tap to start", so it is not pressed and a tap on it starts audio. That matches the name "starts on your first touch" and Req 42.3. The alternative is to treat the armed state as on, so that a tap on the toggle disarms with no sound at all. It was not chosen because the first gesture would then start nothing. Its cost is that a user who wants silence and taps the toggle hears the start of the 1.5 s fade before a second tap stops it.
  - *Armed face* (`src/utils/toolbarAudio.js`, new; `app-toolbar-audio.css`, new). The `audio` item and its faces moved out of `toolbarItems.js` (no longer in `TOGGLES`; `audioFace` runs in `toolbarFace`'s default branch beside `buildFace`). Off: `audio-off`, not pressed, "Audio". Armed (the ToolbarView's `audioArmed` while `audio` is false): the `audio-on` glyph at 50 % opacity with an 8 px amber badge (`rgb(251 191 36)`, ringed in the bar colour) on its top-right corner. It is not pressed (`aria-pressed="false"`), its name is "Audio armed, starts on your first touch", and its Toolbar_Label is "Armed" (`toolbarText.js`). Sounding: `audio-on`, pressed, "Audio". `<app-toolbar>` gains an `audioArmed` property, and `appToolbarButtons.js` sets `data-armed` on the button, which the CSS draws. No new Icon_Set glyph was needed, so `src/icons.json` is unchanged. The face changes to sounding at the next toolbar sync, within `SYNC_MS` (250 ms) of the starting gesture.
  - *Master mute.* It stays unpersisted for the reason given above (Req 42.6, 33.23).
  - *Known effects.* (1) At 1024 px and narrower, the Audio toggle sits in the Toolbar_Overflow, so the armed face shows only inside More, and the More button carries no hint of it. A badge on the More button while audio is armed would be a small follow-up. (2) If the AudioContext fails on the arming gesture, audio stays off, the face reads off, and the stored `arm` is kept for the next load.
  - *Tests.* `audioPrefs.test.js` (the key list; arm stored and cleared beside the levels, with no `enabled` or `mute`; older records and wrong kinds unarmed). `audioArm.test.js` (new: the activation rules and the `userActivation` gate; once and self-removing; never cancelled, so a later page listener sees every event; skip and cancel). `sandboxAudio.test.js` (new, node, recording AudioContext): a first visit is unarmed and off. On an armed load there is no AudioContext before the gesture, a touch down does not start audio, its pointerup does, the fade is 0, 0.25, and 1 at 0, 0.75, and 1.5 s, and later gestures change nothing. Off clears the arm and on sets it, with no enable or mute key stored. `toolbarAudio.test.js` (new: the three faces and the "Armed" label). `app-toolbar-audio.test.js` (new, browser, trusted input): the armed face (name, not pressed, `data-armed`, glyph opacity 0.5, badge colour) with no AudioContext; the first real click on the canvas still places its atom through `addAtom` and starts audio, and the face then shows sounding; a first click, or Enter, on the toggle itself leaves audio on (no double toggle) and the listener gone; a key elsewhere starts an armed load. `audioMixerCalm.test.js` now expects `arm: false` in `state()`.
  - *Live* (`.check/cfui-32.1/live.mjs`, `https://qas.tn42.com/sandbox`, a 1024 × 768 touch tablet and a 1280 × 800 mouse desktop, all checks passed, `live.out`). In both variants: a first visit shows the off face, no AudioContext, and no stored arm. Enabling from the toggle (through More on the tablet) stores `arm: true`. After a reload, no AudioContext exists until a gesture, and the armed face shows. On the first tap on an atom, the atom's molecule is selected, one AudioContext is running, and the fade reads 0.001, 0.031, 0.235, 0.602, and 1 at 0.02, 0.26, 0.73, 1.16, and 1.68 s (the tablet; the desktop read the same within 0.01). The master meter rose from 0 to 0.47. Off from the toggle stores `arm: false`, and the next load is off and unarmed. Screenshots: `{tablet,desktop}-armed{,-toggle}.png` and `{tablet,desktop}-sounding{,-toggle}.png`.
  - *Files.* New: `audioArm.js` (71 lines), `sandboxAudio.js` (69), `toolbarAudio.js` (51), `app-toolbar-audio.css` (29). Changed: `audioPrefs.js` (83), `audioSynth.js` (146), `sandboxEventsControls.js` (127), `sandboxEventsToolbar.js` (146), `toolbarItems.js` (150), `toolbarText.js` (63), `appToolbarButtons.js` (122), `app-toolbar.js` (150), `components.css` (37), and `appToolbarTestKit.js` (138). `audioEngine.js` (150) and `audioChannels.js` are unchanged. The two files at 150 lines stayed there because comments were reflowed. No kernel or physics file changed.
- **As built (task 32.2, the Tool_Channel; decisions to confirm).**
  - *Channel* (`audioChannels.js`). `tool: channel('events', 0.5)`, last in mixer order, after `noise`, so the user's own sounds sit below the simulation's. Default 0.5 (the clicks' level), Calm cap 0.3 (`CALM_SCALE` × 0.5), fader top 1.0 (+6.0 dB). `CHANNEL_NAMES`, `MIX_DEFAULTS`, `CALM_CAPS`, `LEVEL_NAMES`, the `ui.audio` shape (`tool` after `noise`), the channel GainNode and its meter tap, `engine.setLevel`/`setMute`, Reset mix, Calm, and the clip recorder's tracks all follow from the table, so no other audio module changed. *Migration:* `MIGRATE_FROM` has no `tool` key, so a four-fader record, a seven-channel record from before task 32.2, or a `tool` of the wrong kind loads `tool` at 0.5. A stored level is kept, clamped to 1, and migrating again changes nothing (Req 42.12, extending Req 33.39).
  - *Mixer row* (`audioMixerLabels.js`). Label "Tools", mute "Mute tools", tooltip "Your tools: grab and release ticks, the tether hum, the slingshot swoop, place and erase". The template draws it from `LEVEL_NAMES` like every other row: a label, a fader from 0 to 1, the value, a meter, and a 44 px mute (Req 42.8, 42.14). A rule above the row to set it apart was tried and dropped: `audio-mixer.css` is at 149 lines, so the CSS is unchanged.
  - *Voices* (`src/utils/audioTool.js`, new; tones in `src/utils/audioToolTones.js`, new). Every sound is a sine on a degree of the current Consonance_Scale and key. The scale and key come from the Snapshot reader (`snapshotAudio()`), so they are the ones the events use. Every peak is at most `TOOL_PEAK_MAX` = 0.05. At the default mix that is 0.05 × 0.5 = 0.025, under the softest bond note (`NOTE_PEAK.min` 0.04 × formed 0.7 = 0.028) and 8.9 dB under a typical bloop (0.10 × 0.7 = 0.07). The voices start straight into `bus.input('tool')`, outside the Voice_Budget, as the reaction cue does. A burst of bond notes therefore never drops the user's own action, and a tool sound never steals a bloop. The tool channel still feeds the events submix, so its √N gain lowers tool sounds while bond notes sound, but tool sounds do not add to N and do not duck the pad. Each call plays at most one sound, and none while the engine is off. In C major pentatonic:

    | Sound | Pitch | Envelope | Peak (effective at the default mix) | Against a typical bloop |
    |---|---|---|---|---|
    | `grabTick()` | the key's fifth over C5: G5, 784 Hz | 3 ms attack, 35 ms decay to 0, 15 ms release (53 ms) | 0.04 (0.02) | −10.9 dB |
    | `releaseTick()` | the key's home, C5, 523 Hz (a fifth down from the grab) | as the grab | 0.04 (0.02) | −10.9 dB |
    | `tetherHum(f)` | the degree nearest MIDI 60 + 12·f: C4 262 Hz at rest to C5 at the cap (C4 D4 E4 G4 A4 C5) | continuous; see below | 0.03 × (0.3 + 0.7·f): 0.009 at rest, 0.03 at the cap (0.0045 to 0.015) | −23.8 dB at rest, −13.4 dB at the cap |
    | `launchSwoop(E)` | from G4 392 Hz, gliding up to the degree nearest 5 + 7·s semitones, s = E/(E + 400 kJ/mol): a fourth (C5) for a light kick, up to an octave (G5); the glide takes 0.16 s | 12 ms attack, 110 ms decay to 0.4, 40 ms hold, 100 ms release (0.26 s) | 0.05 × (0.6 + 0.4·s): 0.03 to 0.05 (0.015 to 0.025) | −13.4 to −8.9 dB |
    | `placeBlip(el)` | the element's Element_Note (`elementMidi`): H C4, O E4, Cl C4 | 4 ms attack, 60 ms decay to 0.3, 20 ms hold, 80 ms release (0.16 s) | 0.05 (0.025) | −8.9 dB |
    | `eraseBlip(el, mass)` | the atom's Element_Note (its isotope's: D sits a degree under H), gliding down two scale degrees (O: E4 to C4) | as the place blip | 0.05 (0.025) | −8.9 dB |

    The **tether hum** is one held oscillator. It fades in from 0 on the grab with a 0.12 s time constant (about 0.36 s to 95 %). Its level then follows f with the same constant, its pitch glides between degrees with a 0.05 s constant, and f is smoothed with a 0.15 s constant so a jittering tweezer does not warble. Each Snapshot re-arms it and schedules a fall to 0 `HUM_HOLD` = 0.4 s later (0.08 s constant). With no Snapshot, as in a paused sim, it falls silent and does not drone. The last release fades it with a 0.08 s constant and stops it. Audio off stops it with a 0.05 s constant. An element with no note gives no blip.
  - *Hooks* (`src/utils/eventHook.js`, new: `createHook(what)` returns `{ on, emit }`, in the `onAtomPlaced` style; a failing listener is logged and skipped). `onTrapGrab` and `onTrapRelease` live in `trapToolPointers.js` and are re-exported by `trapTool.js`. Both fire with `{ ...trapView, pointerId }`. A grab fires only when the pointer held no Trap, so the two-atom split's partner re-target does not tick. A release fires on every Trap clear: pointer up, cancel, and the Gesture_Window camera promotion of a Trap that had started. `onLaunch` lives in `sandboxFieldAim.js` and fires after the `impulse` with `{ ids, dvx, dvy, energy, frac }`, where `energy` is the aim's Kick_Energy. A release that fires nothing (too small a pull) does not swoop. None of these modules imports audio.
  - *Page wiring* (`src/pages/sandbox/sandboxAudioTool.js`, new). `bindToolAudio()` runs in `bindControlEvents` beside `bindAudioArm`. A grab plays the grab tick. A release plays the release tick and, once no Trap is left, fades the hum. A launch plays the swoop for its Kick_Energy. A placement (the Place_Tool, and Shift+click, through the same placer) plays `placeBlip(symbol)`. An erase plays one `eraseBlip` for its first erased atom, with that atom's mass. For an atom erase that is the tapped atom; for a molecule's second-tap erase it is the first atom of the rest. Edit_Undo's re-adds do not blip, because they do not go through the placer. On each Snapshot, `heldFraction` runs the Tether pass's own `trapAnchor`/`trapForce` (`rendererTrapModel.js`) for every held Trap over the mirrored atoms and the Snapshot box, and the hum takes the largest |F|/cap. With audio off, nothing is made: no engine, no AudioContext (Req 42.4 holds). A Snapshot with audio off stops the hum. Only the hooks, the held Traps and the Snapshot are read, and no Command is sent (Req 42.13).
  - *Multi-touch: one hum.* Several Traps (the two-atom split) share one hum at the strongest Trap's fraction: the maximum, not a sum. Two close sines would beat into a warble, and a sum would grow louder with each finger. The maximum keeps the hum quiet, keeps the pitch non-decreasing in every Trap's |F|/cap, and lets the pull that matters most set the pitch. **Default to confirm:** the alternative is one hum per Trap.
  - *Clip* (`audioClipsHand.js` now records `fracs[f]`, the held Trap's |F|/cap from the Tether model with the atom's velocity for the damping term; `audioClipsScenes.js` returns it; `audioClipsRender.js` plays the grab tick at the grab frame, the hum while the Trap holds, and the release tick). `node scripts/diag/audioClips.js --out=.check/cfui-32.2/clips --clips=force-hand-bond-break --calm` (log `.check/cfui-32.2/clips.out`; the shared `.check/audio-clips/` is untouched). The Force_Hand's |F|/cap stays low (90th percentile 0.13, at most 0.37 at the break), so the hum sits on C4 and steps to D4 and E4 as the bond breaks. Per channel, before the limiter (RMS / loudest 0.5 s / peak, dBFS): tool −37.7 / −30.5 / −17.4 against the broken bloop's −36.7 / −24.4 / −8.0, so the tool's loudest half second is 6.1 dB and its peak 9.4 dB under the bloop. The tool carries 7 % of the channel energy (pad 84 %, broken 9 %). Under Calm: tool −47.3 / −40.5 / −25.5 against broken −46.7 / −34.4 / −17.9. The whole clip: peak −6.2 dBFS, RMS −27.1 dBFS, no limiter reduction. The tool's whole-clip RMS is close to the bloop's only because the hum lasts 1.7 s and the one bloop 0.3 s.
  - *Tests.* `audioChannels.test.js` (the eight channels, the `tool` entry, its top and Calm cap, its gain muted). `audioPrefs.test.js` (the key list). `audioToolPrefs.test.js` (new: a four-fader record, a seven-channel record and a wrong kind load `tool` at 0.5, idempotently; a stored level is kept, clamped and persisted). `audioTool.test.js` (new, node, fake context): each hook plays exactly one sound, into the tool channel only, and none while off; the hum is one held voice; the blips start on the Element_Note (D under H; the erase glides down; an unknown element is silent); a muted or zero channel's gain is 0; no Command is posted. `audioToolTones.test.js` (new): the tones are short in-scale sines, all under the softest bloop, a grab above a release, and a swoop rising wider for a harder kick; the hum's pitch and level are non-decreasing in |F|/cap (300 random fractions over every scale and key), it is silent without a fraction, it fades in, it is re-armed with its fall, and it fades and stops on release. `sandboxAudioTool.test.js` (new, node, recording sim client): `heldFraction` gives the strongest Trap, and null with no atom or target. Through the real hooks (`createPointerTraps`, `aimRelease`, `createPlacer`, `createEraser`, `notifySnapshot`), each action makes one tool sound, a re-target makes none, both Traps share one hum, and the last release stops it. Only the Tools' own `trap` and `impulse` Commands are posted. With audio off, no engine is made, and turning audio off stops the hum. `eventHook.test.js` (new). Browser: `audio-mixer-tool.test.js` (new) checks the Tools row at 1024 × 768 and 768 × 1024: a fader from 0 to 1 at 0.5 and a meter that paints from the tool analyser; the fader and the mute "Mute tools" are 44 px, inside the viewport and uncovered; ArrowLeft moves the fader and Space mutes the tool channel alone; Calm gives 0.3 and Reset mix 0.5. `audio-mixer-tablet.test.js` now counts 23 controls. Property 49's OfflineAudioContext render remains optional task 32.3.
  - *Live* (`.check/cfui-32.2/live.mjs`, `https://qas.tn42.com/sandbox`, a 1024 × 768 touch tablet with CDP touch input, all checks passed, `live.out`). Audio was enabled from the toggle in More (one AudioContext, running), and the tool channel came up at 0.5. Tools were chosen by script; each action used real touch input. Peak tool-channel meter, as RMS over the meter's 21 ms window: a Force_Hand grab, hold and release made 3 sounds into the tool channel (tick, hum, tick) and peaked at −40.2 dBFS, sending only `trap`. Placing O made 1 sound (−36.3 dBFS, `addAtom`). An erase made 1 sound (−36.4 dBFS, `removeAtom`). A Slingshot fire made 1 sound (−39.2 dBFS, `impulse`). The bloops in the same windows peaked at −29.9 to −33.1 dBFS. The Tools row's fader is 44 px high and its mute is 44 × 44 px and named "Mute tools". A held hum lit its meter (`scaleX(0.178)`). There were no page errors. Screenshots: `1024x768-mixer-tool.png` (the hum on the Tools meter), `1024x768-mixer-page.png`, `768x1024-mixer-tool.png`.
  - *Decisions and deviations.* (1) `tool` sits last in the mixer, after `noise`. (2) The tool voices play outside the Voice_Budget. (3) One hum per gesture set, at the strongest Trap (above). (4) The "soft ticks" are tonal 53 ms sine ticks on scale degrees, not noise clicks. (5) `placeBlip(el, mass?)` and `eraseBlip(el, mass?)` take an optional mass. An erase passes the atom's mass, so D erases a degree under H. A placement passes none, because it places the default isotope. (6) A molecule erase plays one blip, for its first erased atom. (7) A Trap released by the Gesture_Window camera promotion (it had started) still plays a release tick. (8) The clip was rendered into `.check/cfui-32.2/clips/`, not over the shared `.check/audio-clips/`.
  - *Files.* New: `audioTool.js` (123 lines), `audioToolTones.js` (126), `eventHook.js` (41), `sandboxAudioTool.js` (93). Changed: `audioChannels.js` (139), `audioPrefs.js` (84), `trapToolPointers.js` (106), `trapTool.js` (122), `sandboxFieldAim.js` (139), `sandboxEventsControls.js` (130), `audioMixerLabels.js` (43), `audio-mixer.js` (68), and the clip scripts `audioClipsHand.js` (137), `audioClipsScenes.js` (107) and `audioClipsRender.js` (135). `audioEngine.js` (150), `audioSynth.js` (146), `audioBus.js` (149), `audioChannelBus.js` and `audio-mixer.css` are unchanged. No kernel or physics file changed.

### 36. Retire the legacy Spawn popover and periodic picker (tablet round 2, task 34; Req 43)

**Findings from the code (2026-12-08).**

- *The Toolbar item.* `TOOLBAR_ITEMS` (`src/utils/toolbarItems.js`) holds `{ key: 'spawn', kind: 'popover', icon: 'spawn', label: 'Spawn atoms' }` right after `lab`, in the `lab` `sep` group among the non-Tool controls. Its Toolbar_Label is "Spawn" (`toolbarText.js`). Its icon key `spawn` maps to the composite `atom-plus` (`uiIcons.js`; `scripts/iconComposites.js`; built into `src/icons.json`; attributed in `THIRD_PARTY_NOTICES.md`). `OVERFLOW_ORDER` (`appToolbarOverflowKeys.js`) ranks it between `hot` and `lab`.
- *The popover container.* `appToolbarTemplate.js` renders `.tb-pop#toolbarPopover[data-tb-pop]` ("Spawn atoms", shown while `popover === 'spawn'`), and nothing else uses it. `appToolbarSlot.js` `adopt` moves every content child without a known `data-tb-popover` key there, and waits for it to exist. `appToolbarButtons.js` `POPOVER_ID` is the `aria-controls` of a `popover` item other than `panes`. `app-toolbar.css` styles `.tb-pop` and hides it while `[hidden]`; `app-toolbar-items.css` gives `.tb-pop :is(button, select)` the 44 px target.
- *The Spawn_Popover markup* (`src/index.html`, `#spawnPopover[data-tb-popover="spawn"]`, with the comment above `<app-toolbar>` describing it). The controls are listed in the table below.
- *Bindings.* `sandboxEventsField.js` `bindSpawn` fills `#spawnElementSelect` from `ELEMENTS` ("H — Hydrogen"…), binds "+ Spawn" to `spawnAt(sym, cx, cy, charge)` at the canvas-pixel centre with a ±40 × ±30 px jitter, and binds "Browse Table" to `openElementPicker`. `spawnAt` divides canvas px by `pxPerPm` onto the midplane, ignoring the Camera and the box offset: the same mapping §30 fixed for Shift+click. `sandboxEventsSpawn.js` `bindSpawnEvents` binds "+H⁺" and "+OH⁻" without optional chaining, so removing their markup without their handlers would throw at boot. It also loops over `.spawn-btn`, which no markup has (dead code), and binds the drawer catalog's `.spawn-mol-btn`, which stays. `sandboxPalette.js` mirrors the armed state into both selects (`changed`) and back from their `change` events (`bindPalette`). `sandboxEvents.js` calls `bindPalette` after `bindFieldEvents` only because the select had to be filled first.
- *The Periodic_Picker.* `src/sim/elementPicker.js` (94 lines) builds the overlay with an inline `<style>` and exports `openElementPicker`, `spawnAt`, and `spawnAtWorld`. `src/sim/elementPickerGrid.js` (92 lines) lays out the table and the search results. No test covers either module.
- *Correction to the round's brief.* Shift+click no longer reads the selects. Task 30.1 removed `spawnArmed`. `sandboxFieldPointer.js` now runs the placer with `armed()` from `sandboxPalette.js` on a Shift+pointerdown, under any Tool. The Element_Palette already owns the element and charge; the selects only mirror them. Moving the state therefore means removing the mirror, and Shift+click needs no change.
- *Other readers.*
  - The Tool_Channel's `placeBlip` (`sandboxAudioTool.js`) hears `onAtomPlaced` only, so the Place_Tool and Shift+click blip while "+ Spawn", "+H⁺", "+OH⁻", and a picker click never did. After the retirement every single-atom add from the Toolbar goes through the placer and blips. The drawer catalog's +Spawn still makes no blip, as before.
  - Edit_Undo (`sandboxEdit.js`) records `onAtomPlaced` only. §30 already lists the + Spawn button as "not an edit", so nothing undoable is lost.
  - `atomManager.js` keeps `createAtom` (px, the drawer catalog) and `createAtomPm` (pm, the placer and Edit_Undo) unchanged.
  - The Inspector follows `SimState.selectedAtomId`, which `spawnAtWorld` sets, at its 10 Hz render (`inspectorPanel.js`). It needs no change, and it reads none of the retired controls.
  - The Developer_Drawer's Molecule JSON catalog (`ui.js` cards with `.spawn-mol-btn`; `sandboxEventsSpawn.js` `spawnCatalogMolecule`) is separate from the Spawn_Popover and stays. Its catalog holds `OH-` (O at q −1 bonded to H) and `H3O+`.
  - No persisted record stores the Spawn_Popover's selection or an open popover, so nothing migrates.
  - Tests that name the item or the popover: `app-toolbar.test.js` (the generic popover test, `POPOVER_ID`), `app-toolbar-keys.test.js` (keyboard open, Tab into the content, Escape), `app-toolbar-overflow.test.js` (an overflowed popover item opens its own popover), `app-toolbar-tip.test.js` (a popover replacing the tooltip), `app-toolbar-bind.test.js` (`OWN` keys), `app-toolbar-place.test.js` (the select mirror), `app-toolbar-hide.test.js` (a comment), `src/utils/toolbarState.test.js` (the Default_Tools list, `face('spawn')`), and `src/utils/toolbarItems.test.js` (`popover: 'spawn'` as a foreign popover value). `scripts/iconComposites.test.js` requires every composite to back a `UI_ICONS` key, so `atom-plus` must leave with `spawn`.

**What each retired control does, and what happens to it (Req 43.7, 43.13).**

| Control | What it does today | Disposition |
|---|---|---|
| Spawn_Popover `#spawnElementSelect` | the 16 `ELEMENTS` (the Element_Table, same order) as "H — Hydrogen" options | **Moved, already there.** The Element_Palette's element grid has the same 16 elements in the same order, each named "Hydrogen (H)". |
| Spawn_Popover `#spawnChargeSelect` | q = 0, +1, −1 | **Moved, already there.** The palette's Charge row (`CHARGES`). |
| Spawn_Popover "+ Spawn" `#btnSpawnSelected` | adds the selected element and charge near the canvas-pixel centre (camera-blind), without pointing | **Moved** into the palette as the Centre_Place, at the Free_Point nearest the Fit_Rect centre, through the placer (correct world point, slab depth, blip, recent list, Edit_Undo). It keeps a keyboard-only add (Req 17.2). |
| Spawn_Popover "Browse Table" `#btnOpenPicker` | opens the Periodic_Picker | **Dropped**: the picker is retired. |
| Spawn_Popover "+H⁺" `#btnSpawnProton` | adds H (1 u, q = +1) with a fixed velocity (0.8, 0.6) at a random px point, logs "Injected H⁺: lowers pH." | **Covered**: the palette's H at q = +1 places the same atom (H's default isotope is 1 u). The fixed velocity is dropped for the spawn jitter of Req 37.3. The log line is dropped, because the reaction log reports reactions and the pH readout follows the atoms either way. |
| Spawn_Popover "+OH⁻" `#btnSpawnHydroxide` | adds O (16 u, q = −1) bonded to H at +44 px, logs "Injected OH⁻: raises pH." | **Covered** by the Developer_Drawer's Molecule JSON catalog entry `OH-` (the same two atoms and bond, q = −1 on O), whose +Spawn stays (Req 43.12). Its log line reads "Spawned Hydroxide Ion (OH⁻) from catalog." Single-tap molecules in the palette stay deferred with the Molecule_Stamps (§30). |
| Spawn_Popover hint "or Shift+click the canvas" | the only on-screen mention of Shift+click | **Moved** into the palette's hint line on a fine Primary_Pointer: "Pick an element, then tap empty space, or Shift+click anywhere" (Req 43.11). |
| `.spawn-btn` loop in `bindSpawnEvents` | binds nothing; no markup has the class | **Dropped**: dead code. |
| Periodic_Picker overlay, title "Spawn Element", ✕ `#pickerClose`, backdrop click | a modal over the whole page | **Dropped**: nothing is left to open or close. |
| Periodic_Picker search `#pickerSearch` | filters by name or symbol | **Dropped**: 16 elements fit in two palette rows, and each toggle's accessible name carries the element's name. |
| Periodic_Picker periodic layout `#pickerGrid` | 18 columns by period, with each element's colour and Z | **Dropped**: the palette shows each symbol over its Z in the element's colour in table order. The layout's teaching value is noted; a periodic-layout option for the palette is a possible later item, not planned. |
| Periodic_Picker greyed elements (He, Li, Be, B, Ne, Al, Si) and "More coming soon" | shows elements the kernel cannot place | **Dropped**: the palette lists only placeable elements (Req 37.2). |
| Periodic_Picker element click | adds the element near the canvas-pixel centre at q = 0 (it ignored the charge select) and closes | **Moved** into the Centre_Place, which uses the armed charge. |
| Periodic_Picker cells (`min-width: 36px`) | under the 44 px rule | **Dropped** with the overlay; one of the ways it did not fit the tablet design. |

**Design.**

- **Removal by file (Req 43.1, 43.2, 43.17).**
  - `src/index.html`: the `#spawnPopover` block and its description in the comment above `<app-toolbar>`.
  - `src/utils/toolbarItems.js`: the `spawn` item. `src/utils/toolbarText.js`: `spawn: 'Spawn'`. `src/utils/uiIcons.js`: `spawn: 'atom-plus'`. `scripts/iconComposites.js`: `'atom-plus'`. `THIRD_PARTY_NOTICES.md`: its row. `src/icons.json`: rebuilt with `node scripts/build-icons.js`, which drops `spawn` and `atom-plus`.
  - `appToolbarOverflowKeys.js`: `spawn` out of `OVERFLOW_ORDER`, which becomes `labels autohide developer clouds panels panes fullscreen audio clear reset spark cold hot lab step brand fit tweezer afm undo`. Lab still moves late, after the temperature controls and before Step (Req 43.14), and leads its own `sep` group after the Interaction_Contexts (Req 43.15).
  - The container: `.tb-pop`/`[data-tb-pop]` in `appToolbarTemplate.js`, `POPOVER_ID` in `appToolbarButtons.js` (a `popover` item's `aria-controls` is `PANES_ID` for `panes`; the Brand_Button keeps its own), and the `.tb-pop` rules in `app-toolbar.css` and `app-toolbar-items.css`. `adopt` (`appToolbarSlot.js`) waits for the About_Sheet body, the Panels_Menu, and the Element_Palette only, moves `brand`, `panes`, and `place` children into them, and drops any other content child with one console warning naming its key, so nothing is lost silently. The `popover` kind stays for `brand` and `panes`, and `appToolbarActions.js` keeps its popover rules (an overflowed `brand` or `panes` opens its own popover and closes More).
  - `src/sim/elementPicker.js` and `src/sim/elementPickerGrid.js`: deleted. `spawnAtWorld` moves unchanged into a new `src/sim/atomSpawn.js` (about 30 lines), and `sandboxFieldPointer.js` imports it from there. The px wrapper `spawnAt` is dropped with its two callers.
  - `sandboxEventsField.js`: `bindSpawn` and the `elementPicker.js` import go; `bindFieldEvents` binds the pointer and the sliders. `sandboxEventsSpawn.js`: the `.spawn-btn` loop and the "+H⁺" and "+OH⁻" handlers go; `bindSpawnEvents` binds the drawer catalog, and `clearAll` stays.
  - Comments that describe the retired controls: `app-toolbar.js`, `appToolbarSlot.js`, `appToolbarTemplate.js`, `appToolbarActions.js`, `appToolbarButtons.js`, `sandboxEventsToolbar.js`, `sandboxEvents.js`, `toolbarContexts.js`, `sandboxFieldPlace.js`, `sandboxPaletteView.js`, `elementsDisplay.js`, and the README file tree.
- **One armed state (Req 43.4–43.6).** `sandboxPalette.js` drops `select()` and the mirror in `changed` and `bindPalette`. `changed` still sets the Toolbar's `element` (the Tool_Chip), re-renders the palette, and fires `palettechange` (the Mode_Chip). The Place_Tool tap, Shift+click, and the Centre_Place all call the one page placer with `armed`. `chooseElement` and `chooseCharge` still reject a value outside the Element_Table or `CHARGES` and change nothing. Property 55.
- **Centre_Place (Req 43.8–43.10, 43.16).**
  - *Point.* `centrePlacePoint(rect, isFree, step)` (new, `src/utils/centrePlace.js`, pure). Candidates are visited in a fixed order: the Fit_Rect centre first, then rings of radius k·`step` for k = 1, 2, …, with 6k points on ring k starting at angle 0 and turning counter-clockwise, until a ring lies wholly outside the Fit_Rect. Candidates outside the Fit_Rect are skipped. It returns the first candidate `isFree` accepts, or null. `step` is the pick radius (`pickRadiusPx()`, 32 px × the zoom when zoomed in), so successive placements sit about one pick radius apart. Property 54.
  - *Free test.* A candidate is a Free_Point when `pickAtom(x, y, pickRadiusPx())` finds no drawn atom and no Centre_Place point placed since the last drawn frame lies within the pick radius. The second rule stops two key presses inside one frame from stacking two atoms on the centre, before the first atom is drawn.
  - *Placement.* The chosen canvas point goes through the same page placer as a tap. It lands at the Focal_Slab depth in 3D and on the midplane in 2D, with the spawn jitter, becomes the Selection, and notifies `onAtomPlaced`, so the recent list, Edit_Undo, and `placeBlip` follow (Req 43.10). `sandboxFieldPointer.js` keeps the placer it builds and exposes it as `pagePlacer()`, the `pointerTrapTool()` pattern. That file is at 148 lines, so this may be a File_Size_Gate flag for checkpoint 35 (§37).
  - *Control.* One 44 px button after the Charge row (`sandboxPaletteView.js`), icon `map-pin-plus`, label "Place at centre", named "Place O at the centre of the view" with the armed symbol. It is one more roving stop, after the element grid and the Charge row. Activating it keeps the palette open and focus on the button, so repeated presses add more atoms.
  - *No Free_Point.* The palette gains a `role="status"` `aria-live="polite"` line, empty until a Centre_Place finds no Free_Point. It then reads "No free spot in view: zoom out or erase some atoms", and the next successful placement or palette render clears it (Req 43.9).
  - **Default to confirm:** the Centre_Place exists (alternative: drop "+ Spawn" and leave keyboard-only users no way to add an atom); nearest Free_Point (alternative: the old random jitter).
  - **Confirmed (2026-12-11).** The maintainer keeps both as built: "That's fine, most of my testing will be on touch devices for this phase."
- **Hint (Req 43.11).** `paletteChildren` takes the pointer profile (`devicePointer()`). On a fine pointer the hint reads "Pick an element, then tap empty space, or Shift+click anywhere"; on a coarse pointer it stays as built.
- **Overflow and row layouts.** Removing one 44 px button gives the row about 48 px back. The expected effect is that Cool returns to the row at 768 × 1024, Reset returns at 1024 × 768, and the 390 px More list loses Spawn. Task 34.1 re-measures these in the page and records them here as built.
- **No kernel change (Req 43.18).** Every placement still uses the existing addAtom Command.
- **As built (task 34.1; defaults to confirm).**
  - *Removed.* `src/sim/elementPicker.js`, `src/sim/elementPickerGrid.js`, the `#spawnPopover` block, the `spawn` item, its Toolbar_Label and icon key, the `atom-plus` composite and its notice row, the `.tb-pop` container and rules, `POPOVER_ID`, `bindSpawn`, the `.spawn-btn` loop, the "+H⁺" and "+OH⁻" handlers, and the select mirror. `src/icons.json` (gitignored, generated) was rebuilt: 106 icons, 4 composites.
  - *Added.* `src/sim/atomSpawn.js` (`spawnAtWorld`, unchanged), `src/utils/centrePlace.js` (pure), `src/pages/sandbox/sandboxPaletteCentre.js` (the button's binding, called from `sandboxEvents.js`), and `src/utils/centrePlace.test.js` (examples; Property 54 is task 34.2's).
  - *`adopt`.* It waits for the About_Sheet body, the Panels_Menu and the Element_Palette. Any other content child is removed with one `console.warn` naming its key (`[app-toolbar] no popover for data-tb-popover="…": content dropped`). A `popover` item other than `panes` now gets no `aria-controls`; the only other one, the Brand_Button, renders its own.
  - *`OVERFLOW_ORDER`.* `labels autohide developer clouds panels panes fullscreen audio clear reset spark cold hot lab step brand fit tweezer afm undo`. Lab leads its own `sep` group after the Interaction_Contexts.
  - *Row and More, measured in the page* (`.check/cfui-34.1/live.out`). The expected effects held:
    - 390 × 844 touch: Explore, Hand, Sling, Place, Erase, Pause and More. More: brand, fit, tweezer, afm, undo, lab, hot, cold, spark, reset, clear, audio, step, developer, clouds, panels, fullscreen, labels, autohide.
    - 768 × 1024 touch: Brand … Undo, Lab, Heat, Cool, Pause, Step and More. Cool is back on the row. More: spark, reset, clear, audio, developer, clouds, panels, fullscreen, labels, autohide.
    - 1024 × 768 touch: the 768 row plus Spark and Reset. Reset is back. More: clear, audio, developer, clouds, panels, fullscreen, labels, autohide.
    - 1280 × 800 fine: everything but developer, labels and autohide. Clouds is back.
    - Component layer (no page fonts): 768 More as in the page; 1280 More is `developer labels autohide`; 1024 More still holds Reset. The 1280 bar without the Fullscreen_Toggle now comes within 6 px of the layer's edges, so the handle-nudge test runs on a 1440 px layer.
  - *Centre_Place point.* "Counter-clockwise" is as drawn: canvas y grows downwards, so the point at angle θ is (cx + r·cos θ, cy − r·sin θ), and the second ring point is up and to the right. The Fit_Rect's edges count as inside. The rings stop once k·step passes the half-diagonal. A step that is not a positive finite number visits the centre only, and an unusable rect gives null. `centreCandidates` exports the visiting order.
  - *Fit_Rect and free test.* The Fit_Rect is `fitRectIn(canvas, SimState.fitRect)`: the rect the last refit wrote with `fitRect`, which the drawn view projects about, or the whole canvas before the first refit. The points placed since the last drawn frame are kept with the `lastView()` they were placed under and dropped when a new view is drawn. Both distance tests are strict (`< pickRadiusPx()`), as `pickAtom` is.
  - *Control.* A 44 px tall button after the Charge row: `map-pin-plus` (UI_ICONS `place`) and "Place at centre", named "Place O at the centre of the view". It was 141.5 × 44 px at 1024 × 768. It is its own tab stop, not in a roving group: three Tabs from Place reach it. After an activation, focus goes to the button, or to its replacement when the placement re-rendered the palette (a new recent element).
    - **Resolved at checkpoint 35 (WCAG 2.5.3, Label in Name).** The 34.1 name did not contain the visible text "Place at centre". The visible text is now "Place O at centre" and the name "Place O at centre of the view", both with the armed symbol, so the name starts with the visible text. `app-toolbar-place.test.js` checks it.
  - *Status line.* `<p role="status" aria-live="polite" data-palette-status>`. It is clipped to 1 px while empty, so it stays in the accessibility tree and takes no room. Filled, it shows amber text. A successful Centre_Place empties it, and every palette render recreates it empty.
  - *Hint.* `paletteHint(fine)` in `sandboxPaletteView.js`; `paletteChildren` takes `devicePointer()`. The read-once `devicePointer` moved to `sandboxFieldTool.js`, beside `pointerProfile`, and `sandboxFieldPointer.js` re-exports it. This lets `sandboxPalette.js` read it without an import cycle, because `sandboxFieldPointer.js` imports `armed` from `sandboxPalette.js`. For the same reason the Centre_Place binding is a sibling module rather than part of `sandboxPalette.js`.
  - *Deviation: the pH readout did not follow a placement.* Three Shift+click H⁺ left it at 7.00 (`.check/cfui-34.1/phProbe-before.out`). The readouts refresh only through `updateInspectorUI`, which a Selection change, a catalog spawn and Clear call, and the placer called none of them. `bindPointerEvents` now subscribes `updateInspectorUI` to `onAtomPlaced` when the canvas has a document, so every Place_Tool tap, Shift+click and Centre_Place refreshes the Inspector, the species list and the readouts. Live, in a cleared field, two Centre_Place H at q = +1 took the pH from 7.00 to 5.26 to 3.52.
  - *Measured live* (`.check/cfui-34.1/live.out`):
    - No Spawn control is on the row, in More, or in the page at any of the four sizes, and no page errors occurred.
    - A Place tap put O at the tapped point (to 0.4 px).
    - At 1024 × 768 touch the Fit_Rect centre (512, 384) was free. The first Centre_Place landed on it (0.0 px) and the second 32 px to its right (ring 1, angle 0). The palette stayed open with focus on the button.
    - At 1280 × 800, Shift+click under the Slingshot placed C at the cursor, and two Enters on the Centre_Place placed two C 32 px apart.
    - The drawer catalog's OH⁻ +Spawn added O at q −1 and H.
    - The full-view case was not reproduced live. `centrePlacePoint` returns null in the unit test, and task 34.2 covers the status message.
  - *Other edits.* `README.md`: the file tree, the feature row and the Interaction line that described the picker. Comments in `src/sim/atomDraw.test.js` and `src/sim/elementTable.test.js` that named the picker or the spawn list. `app-toolbar-hide.test.js`: its outside press had landed on the "more" list (on Labels before, on Autohide once the list got shorter) and now presses the canvas left of it.
  - *File_Size_Gate flags for checkpoint 35.* `app-toolbar-palette.css` is 168 lines and `sandboxFieldPointer.js` 154.
  - *Checkpoint 35 splits (§17 method).* The Centre_Place button and status-line rules moved from `app-toolbar-palette.css` (now 130 lines) into `app-toolbar-palette-centre.css` (44), imported after it in `src/styles/components.css` and in `appToolbarTestKit.js`. The canvas's DOM listeners (Pointer Events, `contextmenu`, wheel, and the Shift+pointerdown placement) moved from `sandboxFieldPointer.js` (now 118 lines) into `sandboxFieldPointerListen.js` (`listenPointer(sim, router, place)`, 54). `bindPointerEvents` calls it, and every export stays at its path.

### 37. File_Size_Gate timing (tablet round 2; Req 19.9–19.14)

**What the checks enforce** (run on 2026-12-08 with `@techninja/clearstack` 0.4.43 and the repository `.env`):

| Limit | Files | How to run it alone | Source |
|---|---|---|---|
| 150 lines | `.js` and `.css` code files; test files are skipped | `node scripts/spec.js code lines` ("Code (max 150 lines)") | `SPEC_CODE_MAX_LINES=150`, `SPEC_CODE_EXTENSIONS=.js,.css` |
| 300 lines | test files (`*.test.js`) | `node scripts/spec.js tests` ("Tests (max 300 lines)") | clearstack's built-in limit; `.env` has no override |
| 500 lines | `.md` documents outside `.kiro/` | `node --input-type=module -e "import { check } from '@techninja/clearstack/lib/check.js'; await check(process.cwd(), 'docs');"` ("Docs (max 500 lines)") | `SPEC_DOCS_MAX_LINES=500`, `SPEC_DOCS_EXTENSIONS=.md`, `SPEC_DOCS_IGNORE=.kiro/` |

- **The docs check is not `spec.js docs`.** `scripts/spec.js` sends a first argument of `docs` to the clearstack docs tool (`isDocs`), not to the line check, so `node scripts/spec.js docs` does not count lines. The line check runs alone through `check(ROOT, 'docs')`, as in the table, or from the interactive menu. Running it changed nothing in the working tree.
- **Scope.** Every check scans the repository except `SPEC_IGNORE_DIRS` (`node_modules`, `src/vendor`, `.git`, `.configs`, `wasm-kernel/target`, `wasm-kernel/pkg`, and, since task 36.2, `.check`). The `.kiro/` spec documents are not gated by the docs check. Until 2026-12-11 the `.check/` scratch tree was scanned too, so its copies appeared as violations.
  - *Files scanned (task 36.2, 2026-12-11; with `.check/` scanned in brackets).* `code lines` 720 (737), `tests` 299 (309), docs 80 (93). The 40 dropped files are 17 code, 10 test, and 13 Markdown files under `.check/`.
  - *`imports` is unaffected by the change.* It reads only `.js` files under `src/`, so its 428 files never included `.check/`.
- **Baseline on 2026-12-08, before task 34.** All of these predate the round and fall under Req 19.13.
  - `code lines`: 15 violations, 3 under `.check/` and 12 under `scripts/` (for example `scripts/validate/tests/phaseB.js`, 391 lines). None are under `src/`.
  - `tests`: 1 violation, `scripts/validate/fidelity.test.js` (405 lines).
  - Docs: 9 violations, 6 under `.check/cfui-18/`, plus `UPGRADE_TODO.md` (1178), `docs/physics-engine.md` (506), and `docs/physics-gaps.md` (797).
- **When.**
  - During a task, a file over its limit is a flag in the task report: the file and its count (Req 19.10). The task goes on. This follows the clearstack convention (`docs/clearstack/CONVENTIONS.md`): treat about 120 lines as a yellow light, mark a `// SPLIT CANDIDATE:` seam, and split when the feature is complete rather than mid-feature.
  - At a checkpoint, once the node and browser tests pass, the checkpoint runs the three checks and `node scripts/spec.js imports` (Req 19.11). It reads the changed files from `git diff --name-only` against the previous checkpoint's commit plus the uncommitted changes.
  - Each changed file over its limit is split by responsibility with the §17 method: sibling modules, the original path re-exporting its public names. The tests are re-run before the commit (Req 19.12). A reported file that nothing in the round touched is listed and left alone (Req 19.13).
- **Why.** The maintainer's reasoning: line length stands in for complexity, as the linting standards use it, and lines pile up as logic accumulates. Tests and documents carry more boilerplate, so they get more lines. Without a gate files grow into spaghetti, and tech debt grows by default. Enforcing the gate at every step blocked feature work that was not yet tested, so it now runs once per checkpoint.
- **Effect on the plan.** The completed tasks' "sibling modules under the 150-line rule" and "must not grow past 150 lines" lines now read as flags under this timing; their text is not rewritten. `node scripts/spec.js all` is still never run from a task (Req 19.6).
- **Scope amendment (2026-12-11; Req 19.15–19.18).** The maintainer: "Definitely ignore scratch from spec checks, really only for code and tests and docs in the codebase and that's ignored."
  - *How clearstack scopes a check.* Clearstack does not read `.gitignore`. Each line check walks the repository and skips a folder whose name, relative path, or path prefix is in `SPEC_IGNORE_DIRS` (`findFiles` in `@techninja/clearstack/lib/spec-scan.js`). `loadConfig` builds that list once (`lib/spec-config.js`). It feeds `code lines`, `tests`, and the docs check. It also feeds the repository's `imports` override in `clearstack.spec.js`, which calls `checkImports(root, loadConfig(root).ignore, …)`. One entry therefore covers all four checks.
  - *Where the setting lives.* `SPEC_IGNORE_DIRS` is on line 8 of the tracked `.env`, and `.check` is added there. The git-ignored `.env.local` repeats the list, and `loadConfig` merges the `.env`, `.env.local`, and environment lists, so `.env` alone is enough and `.env.local` stays as it is. The entry is `.check` with no trailing slash, because the match compares folder names and paths. `SPEC_DOCS_IGNORE` (`.kiro/`) is the wrong place: it filters the docs check only. `clearstack.spec.js` has no scope setting of its own.
  - *Other git-ignored folders (2026-12-11).*
    - `node_modules`, `src/vendor`, `wasm-kernel/target`, and `wasm-kernel/pkg` are listed already.
    - `wasm-kernel/target-t540` and `wasm-kernel/target-t540b` hold no `.js`, `.css`, or `.md` file, so they add no violation and stay unlisted. Under Req 19.17 they are added if one ever does.
    - `tmp/`, `test-results/`, `playwright-report/`, and `scenes/` do not exist.
    - `.check/` holds 40 gated files.
- **Baseline on 2026-12-11, before and after the scope amendment (Req 19.18).** Task 36.2 ran the four checks before and after the `.env` change (logs in `.check/cfui-36.2/`). The counts equal the earlier dry run, which added `.check` through the environment without changing a file.

  | Check | Before | After | Files scanned, before → after | Dropped out |
  |---|---|---|---|---|
  | `code lines` | 15 | 12 | 737 → 720 | `.check/cfui-22/pretty-toolbarItems.js` (155), `.check/cfui-24/pretty-toolbarItems.js` (163), `.check/subatomic-1.2/vendor-before/wasm_kernel.js` (804) |
  | `tests` | 1 | 1 | 309 → 299 | none; `scripts/validate/fidelity.test.js` (405) remains |
  | docs | 9 | 3 | 93 → 80 | the six `.check/cfui-18/*.md` copies: `head-design.md` (1163), `head-requirements.md` (584), `headpretty-design.md` (1197), `headpretty-requirements.md` (585), `nowpretty-design.md` (1382), `nowpretty-requirements.md` (634) |
  | `imports` | clean | clean | 428 → 428 | none |

  The 16 left are all outside `src/` and predate the round, so they fall under Req 19.13: listed at each checkpoint and left unchanged.
  - Code (12, all under `scripts/`): `diag/eeqbc-dataset.js` (223), `golden/capture-start.js` (257), `validate/fidelity.js` (197), `validate/fidelityMetrics.js` (152), `validate/parse.js` (215), `validate/reference.js` (203), `validate/registryRun.js` (152), `validate/tests/baseline.js` (151), `validate/tests/phaseA1.js` (217), `validate/tests/phaseA2.js` (172), `validate/tests/phaseB.js` (391), `validate/tests/phaseBT48.js` (164).
  - Tests (1): `scripts/validate/fidelity.test.js` (405).
  - Docs (3): `UPGRADE_TODO.md` (1178), `docs/physics-engine.md` (506), `docs/physics-gaps.md` (797).
- **As built (task 36.2, 2026-12-11).**
  - *The change.* Line 8 of `.env` now ends `…,wasm-kernel/pkg,.check`. Nothing else in `.env` changed, and `.env.local`, `SPEC_DOCS_IGNORE`, and `clearstack.spec.js` are as they were. `loadConfig` now returns the seven-entry list (`node_modules`, `src/vendor`, `.git`, `.configs`, `wasm-kernel/target`, `wasm-kernel/pkg`, `.check`). The shell environment sets no `SPEC_IGNORE_DIRS`.
  - *No other route to the setting.* `scripts/spec.js` reads it only through clearstack's `loadConfig`, `buildChecks`, and `check`. `clearstack.spec.js` reads it only through `loadConfig(root).ignore` in its `imports` override, which replaces the built-in `imports` check of the same key.
  - *Other readers of the list.* These now skip `.check/` as well, and none of them is part of the File_Size_Gate. The stylelint command takes only the list's `src/` entries, so it is unchanged.
    - the `code i18n` check;
    - the JSDoc type checks, whose jsconfig `exclude` gains `.check/**`;
    - the `check watch` file watcher, which drops any changed path containing `.check` (no tracked path contains that text);
    - clearstack's `report.js` summary.
  - *The `tables` scope is unaffected.* `scripts/tables/subatomic/check.js` and `scripts/tables/elements/check.js` read fixed paths and never call `findFiles`. Their raw-source caches are under `.check/tables/` and are still read. After the change, `node scripts/spec.js tables` passed both checks. Run alone, the subatomic check compared against the cached sources (it did not print "raw sources not cached"), and the elements check reported "↔ the cached PAL.java".
  - *Other git-ignored folders (Req 19.17).* `git ls-files --others --ignored --exclude-standard --directory` lists `.check/`, `node_modules/`, `src/vendor/hybrids/`, `src/vendor/tailwind/`, `wasm-kernel/pkg/`, `wasm-kernel/target/`, `wasm-kernel/target-t540/`, and `wasm-kernel/target-t540b/`, plus the files `.env.local` and `src/icons.json`. Only `target-t540` and `target-t540b` are unlisted, and `findFiles` finds 0 `.js`, `.css`, or `.md` files in each, so nothing else was added.
  - *Dev server.* `npm run dev` watches `.env` through `--env-file`. Its child process restarted 1 s after the write (`.env` modified 22:09:09, child started 22:09:10). The parent `node --watch` process kept running. `/sandbox` answered 200 on the first probe, at 22:12:15, so the restart itself was not timed.
  - *Deviations.* None.
- **Checkpoint 37 (2026-12-12).** The gate ran over the 89 files changed since checkpoint 35 (`685dfc3`), which include subatomic-expansion tasks 3.17 and 3.1 and the maintainer's two `app-button` files, after the node (1 233) and browser (234) tests passed. No changed file is over its limit: the largest code files are `scripts/parity/composition.js` (150), `scripts/perf/perfProbe.js` (149), `scripts/diag/orbitalGalleryPage.js` (147) and `src/sim/wasmBridge.js` (147); the largest test file is `src/sim/simCoreCompCmds.test.js` (252); the largest gated documents are `docs/physics-subatomic-composition.md` (442) and `README.md` (431). Prettier reports every changed `.js` file clean, so no split was needed. The whole tree reports the 16 listed above and nothing else: code 12, tests 1, docs 3, and `imports` clean over 438 files. They are untouched and left as they are (Req 19.13).

### 38. Startup_Loader and the start-up flash (tablet round 2 follow-up, task 36.1; Req 44)

**Findings from the code (2026-12-11).** These come from reading `src/index.html`, the boot path, and the vendored runtime. The throttled frame-by-frame capture is checkpoint 37's.

| Suspected cause | Verdict | Evidence | What shows before the app is ready |
|---|---|---|---|
| A Tailwind runtime that styles only after its script runs | **Confirmed, the main cause** | `index.html:9` loads `/vendor/tailwind/tailwind.js`, a parser-blocking classic script. It is the Tailwind Play CDN 3.4.17 (407 KB), vendored by `scripts/vendor-deps.js:24` from `cdn.tailwindcss.com/3.4.17`. It builds the utility CSS in the page: a MutationObserver on `<html>` runs an async PostCSS build over every class in the document, and only then appends its `<style>` to `<head>` (the last statement of `tailwind.js`). The browser paints the parsed body before that build lands. `app-toolbar-brand.test.js:46-47` already polls for it ("Tailwind writes its styles after load"). | No utility class works yet. The `.sr-only` page heading (`index.html:49`) shows as a large "Quantum Atomic Sandbox" heading. The HUDs hidden only by the `hidden` class show: "⏱ 1.0×" (`:66`), "Classic Experiment Staged · Awaiting Eₐ" (`:67-76`), and "Bond Strain" (`:78-81`). The overlay layers are not positioned (`absolute inset-0` on `#canvasContainer` `:64`, `#panelLayer` `:85`, `#drawerMount` `:209`, `#toolbarMount` `:363`), so their content stacks in normal flow. |
| Drawer, panel and toolbar markup showing before their custom elements upgrade | **Confirmed** | The components render to light DOM (`shadow: false`, `developer-drawer.js:111-113`). Until an element is defined and its first render moves its children (`developerDrawerSlot.js`, `floatingPanelSlot.js`, `appToolbarSlot.js` `adopt`), the children render in place. `floating-panel` and `app-toolbar` are `display: contents` (`floating-panel.css:7-8`, `app-toolbar.css:6-7`). `developer-drawer` is a 32 rem absolutely placed box (`developer-drawer.css:5-11`), and its `.dd` background exists only after render. All four elements are defined by static imports of `sandbox-view.js`. That graph is about 427 unbundled modules and 1.6 MB of source, at least 9 fetch rounds deep (breadth-first import depth 8, measured 2026-12-11). | The panel bodies (`index.html:99-204`): "Tap an atom to select its molecule…", Species, and the reaction log with "Clear log". The whole Developer_Drawer content (`:223-359`): the Renderer readout, the Bath & forces sliders, the Render toggles, the Audio mixer, the quark and Morse canvases, and the Molecule JSON catalog. This is the "dev panel". |
| The old header and readout ids now in the About_Sheet | **Confirmed (a case of the row above)** | `#aboutSheet` (`index.html:375-399`) holds the former `#appHeader` content and ids. It renders in flow until `app-toolbar` moves it into the Brand_Button popover. | The Ψ² logo, "Quantum Atomic Sandbox", the subtitle, and Solution pH, Bond ΣE, and Last ΔH. This is the "old header". |
| Content shown before `hidden` attributes are set by JS | **Ruled out as a separate cause** | Markup that starts hidden carries the `hidden` attribute in the HTML: `inspDetail` (`:103`), `inspUnsupported` (`:160`), `inspCompTip` (`:176`), the readout hint (`:230`), and `gaussianWhy` (`:290`). The UA stylesheet hides these from the first paint. What leaks is the Tailwind `hidden` class (row 1). A panel the user closed shows until `floating-panel` restores `closed` on mount (row 2). | Nothing beyond rows 1 and 2. |
| The canvas sized only after boot | **Confirmed, minor** | `#simCanvas` keeps its 300 × 150 default until `resizeCanvases()` runs at DOMContentLoaded (`sandbox-view.js:95`, `sandboxCanvas.js:20-30`). That call measures `#canvasContainer`, which has its full size only once the Tailwind `absolute inset-0` applies. A build that lands later resizes and refits through the ResizeObserver (`sandboxCanvas.js:61-67`). The render loop starts at DOMContentLoaded (`sandbox-view.js:120`) and draws empty frames until the Sim_Worker is ready. | A small or empty canvas, then a jump to full size. |
| Web fonts arriving late | **Confirmed, minor, and it can delay the first paint** | `index.html:12-14` loads the Google Fonts stylesheet from another origin, render-blocking, with `display=swap`. Text first paints in the fallback face and swaps later. An unreachable fonts origin holds the first paint until the request fails. | Text reflow in the Toolbar labels and panel titles when the fonts arrive. |

Other findings:

- **Failures show nothing.**
  - `initWasm` (`wasmBridge.js:53-83`) catches only an error thrown while it starts the worker, and logs it.
  - `client.ready` (`simClient.js:56-58`) resolves on the worker's `ready` message and has no reject path. The page adds no Worker `error` listener (`simClientPort.js:19-31`).
  - So a failed Wasm_Build fetch inside the worker (`await kernel.default()`, `simWorker.js:52`) or a worker module that fails to load leaves the page waiting forever on an empty canvas, with no timeout.
  - An unknown boot scene makes `wasmLoadScene` return null with a console warning (`wasmBridge.js:114-117`).
- **Background.** `index.html:8` already sets the page background inline, so the first paint is dark, not white.
- **Existing readiness signals.** The committed Playwright helpers poll `wasmReady() && lastView()?.atoms.length > 0`: `scripts/perf/perfProbe.js:19-26`, and `scripts/diag/orbitalGalleryPage.js:53-60`, which also waits for `pageOrbitals()`. The `.check/cfui-*/live.mjs` scratch copies do the same.
- **Live reload.** `index.html:412-416` starts it from its own module script. Its Live_Reload_Pill is a fixed `#liveReloadPill` at `z-index: 60`, appended to `<body>` (`liveReload.js:84-110`).

**Design.**

- **Page order (Req 44.1–44.3).** `src/index.html` becomes:
  1. `<head>`: the meta tags, the title, the icon, one inline `<style id="bootCss">` (the critical CSS, replacing the one-line style at `:8`), and the importmap. No external stylesheet or script stays in `<head>`.
  2. `<body>`: first `#startupLoader`, styled only by `#bootCss`, with a system font stack and an inline SVG. Then the moved resources in their current order: `tokens.css`, `components.css`, the fonts preconnects and stylesheet, and the Tailwind `<script>`. Then the page heading and `#appShell` as today, then the module scripts.
  - Stylesheet links are allowed in `<body>` (`stylesheet` is a body-ok link type). Every element after the loader is hidden by `#bootCss`, so the loader paints as soon as its HTML arrives, whatever the browser does with in-body stylesheets.
  - The Tailwind runtime scans the whole document on every build (`document.querySelectorAll("[class]")`), so moving its script after the loader misses no class.
- **Hide until Page_Ready (Req 44.2).** `#bootCss` holds `html:not([data-ready]) body > :not(#startupLoader, #liveReloadPill) { visibility: hidden }`.
  - `visibility` keeps the layout, so the canvas, the Floating_Panels, and the Toolbar_Overflow measure the real page while hidden.
  - Hidden elements take no pointer events and no focus, and they leave the accessibility tree.
  - No file in `src/` sets `visibility: visible` (searched 2026-12-11), so no descendant can show through.
  - Anything appended to `<body>` during boot is hidden too, except the Live_Reload_Pill.
- **Boot_Stages (Req 44.4–44.6).** Every stage also fails if it stays the stage in progress longer than the Stage_Timeout.

  | Order | Key | Label | Done when | Failed when |
  |---|---|---|---|---|
  | 1 | `styles` | Styling the page | All of: `tokens.css` and `components.css` have loaded; the Tailwind utilities are attached (probe: the `.sr-only` heading computes `position: absolute`); the fonts stylesheet has loaded and `document.fonts.ready` has resolved, or 3 s have passed since the boot module ran (fallback fonts are not a failure) | a page stylesheet fires `error`, or `window.tailwind` is missing once the parser has passed its script |
  | 2 | `app` | Loading the app | `sandbox-view.js`'s DOMContentLoaded handler has bound the page (`bindEvents`, `mountHud`), and `app-toolbar`, `floating-panel`, `developer-drawer`, and `lab-gallery` are defined | the app `<script type="module" id="appScript">` fires `error`, meaning a module in its graph failed to fetch or parse |
  | 3 | `worker` | Starting the simulation worker | the Sim_Worker posts `booting`, its first message, sent once its modules have loaded and before it fetches the Wasm_Build | the Worker fires `error` |
  | 4 | `kernel` | Loading the physics kernel | the Sim_Worker posts `ready`: the Wasm_Build is fetched and instantiated | the Worker fires `error` (for example the rejected `await kernel.default()` of a failed Wasm fetch), or the worker posts `error` before `ready` |
  | 5 | `scene` | Loading the scene | the boot scene's first Snapshot is mirrored into `SimState`, on either boot path of `sandbox-view.js:104-113` (the rehydrate, or the second `loadPreset`) | the load resolves with no scene (`wasmLoadScene` returns null) or rejects |
  | 6 | `frame` | Drawing the first frame | `loop()` draws a frame after stages 1–5 are done, once the orbital layer's `ready()` has settled or 2 s have passed since `scene` | the Stage_Timeout only |

- **Model (`src/utils/bootStages.js`, new, pure).** `createBoot(stages, { timeoutMs })` returns `{ done(key, now), fail(key, cause), tick(now), state() }`.
  - `state()` gives each stage's state, `current` (the index of the first stage not done), `failed` (`{ key, cause }` or null), and `ready`.
  - A `done` may arrive in any order and more than once.
  - A `frame` report counts only once stages 1–5 are done. An earlier one is ignored, and the page reports again on the next frame.
  - The first failure is terminal: later reports change nothing.
  - `ready` becomes true once, on the accepted `frame` report.
  - `tick(now)` fails the current stage, with the cause `timeout`, once it has been current for longer than `timeoutMs`.
  - Property 56.
- **Controller (`src/pages/sandbox/sandboxBoot.js`, new; sibling modules such as `sandboxBootStyles.js` if it passes 150 lines).**
  - It is loaded by its own `<script type="module" src="/pages/sandbox/sandboxBoot.js">`, placed before the app script. Deferred module scripts run in document order, so it runs before `sandbox-view.js`. Its graph is the model only, so it runs within a few fetches after the parse ends.
  - It exports `bootDone(key)` and `bootFail(key, cause)`. Page modules import them as `#pages/sandbox/sandboxBoot.js`, the same URL, so the page shares one instance.
  - It renders `state()` into the loader and runs `tick` once a second until ready or failed.
  - It listens for `error` on `#appScript` and checks the stylesheets and `window.tailwind`.
  - It hides the static fallback hint (below) as soon as it runs.
  - On `ready` it sets `<html data-ready>` and sets `aria-busy="false"` on `#appShell` in the same task, then fades the loader.
- **Reporters.**
  - `sandbox-view.js` reports `app` at the end of its binding block, `scene` after the boot load on both paths, and `frame` from `loop()` after `renderFrame()`. After Page_Ready the frame report costs one boolean test.
  - `initWasm(onReady, hooks)` (`wasmBridge.js`) takes `{ onStage, onFail }`. `sandbox-view.js` passes the boot functions, so `src/sim/` never imports a page module.
  - `simClientPort.js` forwards the Worker's `error` and `messageerror` events. `simClient.js` rejects `ready` on them, so the catch in `initWasm` runs and reports `kernel` failed with the event's message.
  - `simClientInbox.js` handles the new `booting` message by calling `onStage('worker')`.
  - `simWorker.js` posts `{ type: 'booting' }` in its browser branch before `await kernel.default()`. The node branch, which the Parity_Harness drives, is unchanged. The inbox already ignores unknown types (`default:`).
  - `loadPreset` (`presets.js`) returns the promise of its load. Callers that ignore the promise are unchanged.
- **Page_Ready and the fade (Req 44.9–44.12).** `#bootCss` holds `html[data-ready] #startupLoader { opacity: 0; pointer-events: none; transition: opacity 250ms ease-out }`.
  - The loader gets `hidden` on `transitionend`, or 400 ms after Page_Ready if no `transitionend` arrives.
  - Under Reduced_Motion it gets `hidden` at once.
  - The shell shows in the frame the attribute is set, under the fading loader, and takes input at once.
- **The loader (Req 44.4, 44.7, 44.8, 44.13–44.15).**
  - *Layer.* A fixed full-viewport layer on `#060913` at `z-index: 55`, over the Lab_Gallery (50) and under the Live_Reload_Pill (60), with a centred column at most 22 rem wide.
  - *Figure.* An inline SVG atom: a nucleus and three tilted elliptical orbits, each with an electron, turned by CSS `@keyframes`. Under `prefers-reduced-motion: reduce` the orbits stand still.
  - *Text.* The title "Quantum Atomic Sandbox", then a `<p role="status" aria-live="polite">` stage line, for example "Loading the physics kernel (4 of 6)". The six stages follow as an `<ol>`, each with its label and a state word and mark: ○ waiting, ◐ in progress, ✓ done, ✕ failed.
  - *Name.* The container is `role="group"` with `aria-label="Starting Quantum Atomic Sandbox"`. `#appShell` starts with `aria-busy="true"`.
  - *Static first state.* The markup starts with `styles` in progress, so the loader is right before any script runs.
  - *Size.* Text is at least 14 px, and the column fits 390 × 844 without scrolling.
- **Failure and Retry (Req 44.16–44.20).**
  - *Message.* On the first failure the stage line and the list mark the failed stage. A `role="alert"` block reads "Couldn't finish: {label}" and gives the cause in plain words: "the physics kernel didn't download", "it took longer than 45 s", or "the scene didn't load". It ends with "Check the connection, then retry."
  - *Retry.* The button is at least 44 × 44 px and named "Retry: reload the sandbox". It takes focus and calls `location.reload()`. A reload keeps the URL and its query, so a `?live=` value survives.
  - *Console.* One `console.error('[qas] boot failed:', key, cause)`.
  - *Page.* The shell stays hidden behind the loader, so a failed start never shows a half-drawn page.
  - *Fallback with no controller.* If `sandboxBoot.js` itself fails to load, nothing would update the loader. The static markup therefore holds a "Still starting? Reload the page" link (`href=""`, the same URL), shown by a CSS animation delay 60 s after load with no script. The controller removes it as soon as it runs.
- **Stage_Timeout.** 45 s for every stage, counted from the moment the stage becomes current.
  - The whole boot under the checkpoint's throttled profile is estimated at 20–25 s. That covers about 2.6 MB uncompressed (the modules, the 548 KB Wasm_Build, and the 407 KB runtime) at 180 kB/s, plus about 10 round trips of 562 ms. The server does not compress.
  - Task 36.1 records the measured stage times. The timeout stays at least twice the slowest stage measured under throttling.
- **Live reload (Req 44.21, 44.22).** The pill is excluded from the hide rule and sits above the loader. `liveReload.js` and its `?live=` handling are unchanged. A reload request during boot on localhost reloads the page, as before.
- **Timing (Req 44.23, 44.24).**
  - Each accepted `done` adds `performance.mark('qas:boot:<key>')`, timed from navigation start. Page_Ready adds `qas:ready` and logs one line, for example `[qas] boot: styles 410 ms · app 1210 ms · worker 1290 ms · kernel 1650 ms · scene 1720 ms · frame 1760 ms`. These numbers are illustrative.
  - Playwright reads the marks with `performance.getEntriesByType('mark')`.
  - Task 36.1 fills the table under "As built", and checkpoint 37 re-measures it.
- **Playwright amendment (Req 44.25).**
  - The existing scripts wait on their own signals and may switch to Page_Ready.
  - Their signal (the Sim_Worker ready and a drawn view with atoms) can come true a frame or more before Page_Ready, while the shell is still hidden. So `waitReady` in `perfProbe.js` and the sandbox wait in `orbitalGalleryPage.js` add `document.documentElement.hasAttribute('data-ready')`. Both files are near 150 lines, so either may become a checkpoint flag.
  - The `.check/` scratch scripts are left as they are.
  - `shellFrame` in `app-toolbar-brand.test.js` runs no boot script, so it marks its iframe's `<html data-ready>` to lay out the shell as before.
- **No kernel change (Req 44.26).** The `booting` message is posted by the Sim_Worker module, not by the Physics_Kernel, and only in the browser.
- **Defaults to confirm.**
  - *Tailwind.* Keep the Tailwind runtime and hide the page behind the loader until its build lands. Alternative: precompile the utilities into a static stylesheet at vendor time (the Tailwind CLI in `scripts/vendor-deps.js`). That removes the async gap and the 407 KB parse, but `src/` would then need a rebuild for every new class, and the current dev loop has no build step.
  - *Timings.* The Stage_Timeout of 45 s and the 3 s font cap.
  - *Orbital wait.* Up to 2 s for the orbital layer before the first frame counts. Alternative: count the first glow frame and let the clouds swap in after Page_Ready.
  - *Retry.* Retry reloads the page. Alternative: restart the worker in place, which would mean tearing down a half-started worker and its bindings.
- **Not in this round.**
  - `<link rel="modulepreload">` for the 427-module graph (clearstack ships `lib/build-modulepreload.js`), which would cut the fetch rounds.
  - Self-hosted fonts.

  Either would shorten the boot. Neither is needed to remove the flash.
- **Residual.**
  - A class that no element used before Page_Ready gets its style one Tailwind build late, as today. This happens when an element first renders after Page_Ready, for example in a Floating_Panel list refresh.
  - Checkpoint 37's capture runs 1 s past Page_Ready to look for this. If it finds unstyled content there, a "runtime settled" check (the runtime's `<style>` unchanged for two frames) is added before Page_Ready.
- **As built (task 36.1).** Measured 2026-12-12 on the served sandbox (headless Chromium, the noReload hook, a fresh context per run; scratch scripts and frames in `.check/cfui-36.1/`).
  - *Files.* New: `src/utils/bootStages.js` (100 lines, the model), `src/pages/sandbox/sandboxBoot.js` (140, the controller), `sandboxBootView.js` (88, the rendering), `sandboxBootStyles.js` (104, the `styles` probe), and `sandboxBootReport.js` (73, the page reports and the `initWasm` hooks). Changed: `src/index.html`, `sandbox-view.js` (129), `wasmBridge.js` (147), `simClient.js` (142), `simClientPort.js` (41), `simClientInbox.js` (61), `simWorker.js` (79), `presets.js` (60), `scripts/perf/perfProbe.js` (149), `scripts/diag/orbitalGalleryPage.js` (147), and `app-toolbar-brand.test.js` (194). Every code file is under its limit.
  - *Measurements.* "Before" is the page at the start of the task, where the first frame is the helpers' old signal (worker ready and a drawn view with atoms) and the first paint shows the legacy content. "Loader visible" is the first animation frame in which `#startupLoader` passes `checkVisibility`; the first contentful paint is within 15 ms of it.

    | Viewport | Throttling | Loader visible (ms) | Page_Ready, first frame (ms) | Before: first paint, first frame (ms) |
    |---|---|---|---|---|
    | 1024 × 768, touch | none | 86 | 515 | 279, 564 |
    | 1024 × 768, touch | CPU 4×, network 3G | 725 | 59 466 | 6 748, 58 736 |
    | 1280 × 800, mouse | none | 84 | 543 | 242, 459 |
    | 1280 × 800, mouse | CPU 4×, network 3G | 730 | 59 482 | 6 777, 58 740 |

  - *Stage marks (ms from navigation).* Unthrottled 1024 × 768: app 370, worker 436, kernel 437, styles 460, scene 495, frame 515. Throttled 1024 × 768: styles 8 374, app 51 881, worker 55 081, kernel 59 110, scene 59 442, frame 59 465. So under throttling `app` is in progress for about 43.5 s (the unbundled module graph over 3G), `kernel` about 4 s and `worker` about 3.2 s. Unthrottled, `styles` is often the last early stage, held by the web fonts.
  - *Visibility trace.* In all four runs, no legacy element was visible before Page_Ready on any animation frame (3 252 frames throttled): not the heading, the About_Sheet, the drawer sections, the panel content, the toolbar children, the three HUDs, or the canvas. Before the change, the throttled page showed the About_Sheet header content, the whole Developer_Drawer, and the panel bodies from 6.7 s until the first frame at 58.7 s.
  - *Failure runs*, each ending in the stage-named alert, focus on Retry, one `[qas] boot failed:` line, and a Retry that reloads the same URL and reaches Page_Ready:
    - an aborted Wasm fetch (`context.route('**/*.wasm')` does intercept the worker's fetch): `kernel`, "The physics kernel didn't load";
    - a Wasm fetch that never answers, with `page.clock` fast-forwarded 92 s: `kernel` timed out;
    - an aborted `sim/renderer.js`: `app` (`#appScript` `error`);
    - an aborted `simWorker.js`: `worker` (the Worker `error` event);
    - an aborted `components.css`: `styles`;
    - an aborted Tailwind runtime: `styles`.
  - *Other live checks.* Reduced_Motion: the electrons stand still in a triangle and the loader is hidden in the task that sets Page_Ready. The Live_Reload_Pill shown over the loader is the element at its own centre, and a tap reloads. `?live=off` opens no stream and still reaches Page_Ready. With the failure alert shown, the loader fits 390 × 844, 768 × 1024, 1024 × 768, and 1280 × 800 with no scroll; Retry is 89 × 44 and every text is at least 14 px. `data-ready` is set once per load. A normal load logs no page error. The page's computed styles in `#appShell` (2 374 elements, 480 properties) are identical to the page before the change.
  - *Perf harness* (`scripts/perf/simFps.js`, twice): 7 of 8 budgets pass. "Trap: drag → drawn with the Trap applied" reads 2 frames, as in the run of subatomic-expansion checkpoint 12 the day before this task and in every WebGPU run since task 15.2 (noted above). It measures a gesture after Page_Ready, which this task does not touch. The frame report costs one boolean test after Page_Ready.
  - *Deviations and decisions.*
    - **Stage_Timeout 90 s, not 45 s.** The `app` stage takes about 43.5 s under the checkpoint 37 profile, and the rule above keeps the timeout at least twice the slowest throttled stage. The whole throttled boot is about 59 s, not the 20–25 s estimated: the 427 module requests are limited by 3G latency and HTTP/1.1's six connections more than by bandwidth.
    - **Cascade order kept.** The runtime appends its `<style>` to `<head>`, which put the utilities before the moved `<body>` links, so component rules began to win over utilities of the same specificity. Swapping the order in the page changed the opacity of two `<select>` elements and the background of three `<input>` elements. `keepUtilitiesLast` (`sandboxBootStyles.js`) moves that element after the last page link once the utilities apply. The runtime keeps its reference and rewrites the element in place.
    - **Link `onerror` attributes.** Chrome gives a link whose load failed an empty `sheet`, and the error event fires before the controller runs, so the `tokens.css`, `components.css`, and fonts links carry `onerror="this.dataset.failed = ''"`, which the `styles` probe reads.
    - **The `styles` probe** also waits for `#toolbarMount` to compute `position: absolute`, so the runtime's build has seen the end of the document. It also calls `document.fonts.load` for the seven declared faces before `document.fonts.ready`, so hidden text does not leave the fonts unrequested.
    - **The live reload script runs before the app script** (it was after it). Module scripts run in document order, so the pill now works above the loader while the app graph loads. `liveReload.js` is unchanged.
    - **The failed stage is the one in progress at the worker.** `initWasm` reports `worker` failed before the worker posts `booting`, `kernel` after it, and `scene` if `onReady` throws. After `ready` it also reports `worker` before `kernel`, so a missing `booting` cannot leave `worker` in progress.
    - **The worker reports a Wasm failure itself.** In its browser branch it posts `{ type: 'error' }` with the cause before the module fails, and the inbox rejects `ready` on an `error` that comes before `ready`. Only the browser port forwards the Worker's `error` and `messageerror`: the node port is unchanged, so an uncaught worker error still ends a node run. The worker-path parity leg (`scripts/parity/experimentsWorker.js knallgas 120`) gives the CLI's hash `ef7edd448bac4fc9`.
    - **A script error before `app` fails `app` at once**, instead of waiting out the timeout. Resource errors do not reach that listener.
    - **Electrons are HTML spans** over the inline SVG orbits and nucleus, so their transform animation runs on the compositor and keeps moving while the main thread parses the runtime and the modules. The progress bar uses `scaleX` for the same reason. A fade-in of the loader was tried and dropped: under CPU throttling it held the loader near transparent for about 3 s.
    - **The boot timing line** starts with `loader <first contentful paint> ms`.
    - **Not formatted by Prettier:** `src/index.html` was not Prettier-clean before the task, and a write would reformat the whole file, so it keeps its hand format.
- **Checkpoint 37 (2026-12-12).** Re-measured on the served sandbox with the vendored Wasm of subatomic-expansion task 3.1 (621,937 B), headless Chromium, the noReload hook and a fresh context per run (scratch scripts, frames and logs in `.check/cfui-37/`). The throttled profile is the one above: `Network.emulateNetworkConditions` at 562.5 ms latency, 180 000 B/s down and 84 375 B/s up, and `Emulation.setCPUThrottlingRate` 4.

  | Viewport | Throttling | Loader visible (ms) | First contentful paint (ms) | Page_Ready, first frame (ms) |
  |---|---|---|---|---|
  | 1024 × 768, touch | none | 97 | 107 | 539 |
  | 1024 × 768, touch | CPU 4×, network 3G | 719 | 730 | 59 651 |
  | 1280 × 800, mouse | none | 145 | 162 | 631 |
  | 1280 × 800, mouse | CPU 4×, network 3G | 723 | 736 | 59 830 |

  - *Stage marks (ms from navigation).* Unthrottled 1024 × 768: app 402, styles 434, worker 469, kernel 471, scene 516, frame 539. Unthrottled 1280 × 800: styles 394, app 468, worker 545, kernel 546, scene 608, frame 631. Throttled 1024 × 768: styles 8 423, app 52 046, worker 55 255, kernel 59 271, scene 59 625, frame 59 651. Throttled 1280 × 800: styles 8 315, app 52 115, worker 55 334, kernel 59 376, scene 59 803, frame 59 830. The slowest throttled stage is still `app`, about 43.7 s, so the 90 s Stage_Timeout stays at least twice it. The throttled first frames are within 0.4 s of task 36.1's.
  - *Frames.* A `Page.startScreencast` capture (every third frame) ran from navigation to 1 s after Page_Ready: 30, 32, 1 194 and 1 196 frames, with a median spacing of 50 ms (largest gap 50, 67, 167 and 183 ms; the large gaps are under CPU throttling). The frames show the loader with its stages, then the loader at "Ready" fading over the styled shell, then the styled shell. No frame shows legacy or unstyled content, including the second after Page_Ready, so the "runtime settled" check of *Residual* is not needed.
  - *Visibility trace.* On every animation frame until Page_Ready (23, 23, 3 266 and 3 222 frames), none of the page heading, `#aboutSheet`, the Developer_Drawer sections, the Floating_Panel content, the Toolbar children, `#expGuideHud`, `#speedBadge`, `#tensionHud` or the canvas was visible. A normal load logs no page error, sets `data-ready` once, hides the loader and leaves `aria-busy="false"`.
  - *Forced failures*, each ending in the stage-named alert, a focused Retry (89 × 44), one `[qas] boot failed:` line, and a Retry that reloads the same URL and reaches Page_Ready:
    - an aborted `sim/renderer.js` through `page.route`, at 1024 × 768 touch unthrottled and at 1280 × 800 throttled: `app`, "Part of the app didn't download";
    - an aborted Wasm fetch through `context.route('**/*.wasm')`, which intercepts the worker's fetch, at 1024 × 768 touch unthrottled and throttled: `kernel`, "The physics kernel didn't load". The worker's rethrow is reported once as a page error, as in task 36.1.
  - *Other checks.* The Live_Reload_Pill over the loader is the element at its own centre (189 × 44), and a tap reloads to Page_Ready. `?live=off` opens no stream and reaches Page_Ready. Under Reduced_Motion no loader animation runs and the loader is hidden in the task that sets Page_Ready. With the failure alert shown the loader fits 390 × 844, 768 × 1024, 1024 × 768 and 1280 × 800 without scrolling, with every text at least 14 px.

### 39. Accordion toolbar groups (tablet round 3, tasks 38.1, 38.2; Req 45)

**Findings from the code (2026-12-15).**

- *Items.* `toolbarItems.js` (150 lines, at its limit) lists 30 items in row order:
  - `brand`;
  - the Explore context, `explore` and `fit`;
  - Push/pull, `tweezer`, `afm`, `hand`, and `slingshot`;
  - Build, `place`, `erase`, and `undo` (`toolbarBuild.js`);
  - Radiation, `source`, `geiger`, and `chamber` (`toolbarRadiation.js`), and, since subatomic task 13.17, `analysis` after `chamber`, which makes 31 items;
  - then `lab`, `hot`, `cold`, `spark`, `reset`, `clear`, `audio`, `pause`, `step`, `developer`, `clouds`, `panels`, `panes`, `fullscreen`, `labels`, and `autohide`.

  `toolbarContexts.js::rowItems` draws the lead (`brand`), the four context groups, and then the rest in their `sep` groups.
- *Overflow.* `appToolbarOverflowKeys.js` moves the fewest controls into the "more" popover by `OVERFLOW_ORDER` (`labels autohide developer clouds panels panes fullscreen audio clear reset spark cold hot lab step brand chamber geiger source fit tweezer afm undo`). It keeps Pause and every Tool except the `LOOSE_TOOLS` (`geiger source tweezer afm`) on the row. `rowWidth` assumes one button width (`unit`, the move handle's), which `appToolbarOverflow.js::measureRow` reads.
- *Measured rows* (subatomic task 3.28, in the page):

  | Viewport | Row | More |
  |---|---|---|
  | 390 × 844 touch | explore hand slingshot place erase pause | everything else, `chamber` after the Tools |
  | 768 × 1024 touch | brand explore fit tweezer afm hand slingshot place erase undo source geiger chamber pause step | lab hot cold spark reset clear audio developer clouds panels fullscreen labels autohide |
  | 1024 × 768 touch | the 768 row plus lab and hot | cold spark reset clear audio developer clouds panels fullscreen labels autohide |
  | 1280 × 800 mouse | through spark reset clear audio pause step | fullscreen developer clouds panels labels autohide |

  So the row holds about 8 buttons at 390 px, 17 at 768 px, 19 at 1024 px, and 24 at 1280 px, counting the move handle and the more button.

  *Amended after subatomic-expansion's checkpoint 14 (2026-12-17).* With `analysis` added (task 13.17), `OVERFLOW_ORDER` ranks it first of the context controls. In the page, Step is in "more" at 768 px, Audio at 1280 px, and the Developer_Drawer button at 1440 px, and everything fits at 1600 px (its finding 6). The Group_Layout below replaces this: Pause and Step are Pinned_Controls at every width.
- *Moving buttons.* `appToolbarSlot.js::placeOverflow` moves each button element between its row slot and the popover (`moveBefore` where available), so bindings and focus survive the move. The groups keep this method.
- *Tests with row expectations.* In `src/components/organisms/app-toolbar/`: `app-toolbar-overflow`, `-compact`, `-keys`, `-fullscreen`, `-bind`, `-panes`, `-place`, `-radiation`, `-chamber`, `-rays`, `app-toolbar.test.js`, and `appToolbarLabels.test.js`, and, reaching controls through "more" since subatomic-expansion's group 13, `-audio`, `-brand`, `-clouds`, `-hide`, `-move`, and `-tip`. In `src/utils/`: `toolbarItems.test.js`, `toolbarContexts.test.js`, `toolbarRadiation.test.js`, and `toolbarState.test.js`.
- *Focus after a panel closes.* `sandboxRadiationAnalysis.js::focusToggle` and `sandboxPanelsMenu.js::focusMenuItem` focus the toggle that closed the panel "or the more button holding it". With the groups they focus the Group_Button holding the toggle, or the Menu_Group.

**Groups.** `src/utils/toolbarGroups.js` (new, pure) lists the eight Toolbar_Groups. The Tool_Groups take their label, tint, and members from `CONTEXTS` in `toolbarContexts.js`, so a Tool added to a context joins its group. `contextOf` and the Tool_Chip are unchanged.

| Group | Key | Toolbar_Label | Tint | Group icon | Members, in order |
|---|---|---|---|---|---|
| App | `app` | App | `#cbd5e1` | the brand glyph | `brand` (About_Sheet), `developer`, `panels` (Hide_All_Toggle), `panes` (Panels_Menu, shown while a panel is closed), `groupMode`, `autohide` |
| Explore | `explore` | Explore | `#60a5fa` | none; its one member shows in its place | `explore` |
| Push/pull | `pushpull` | Push/pull | `#fb923c` | `hand` | `tweezer`, `afm`, `hand`, `slingshot` |
| Build | `build` | Build | `#34d399` | `place` | `place`, `erase`, `undo` |
| Radiation | `radiation` | Radiation | `#facc15` | `source` (Lucide `radiation`) | `subatomic` (§44), `source`, `geiger`, `analysis` (the Radiation_Analysis toggle of subatomic-expansion task 13.17, in `CONTEXTS.radiation.items` since that task landed) |
| Scene | `scene` | Scene | `#f472b6` | `lab` | `scenePanel` (§46, task 43.2), `lab`, `hot`, `cold`, `spark`, `reset`, `clear` |
| View | `view` | View | `#a78bfa` | Lucide `eye` | `projection`, `clouds`, `lobeStyle`, `orbitalColour`, `chamber`, `fit`, `labels`, `fullscreen` (§40) |
| Sound | `sound` | Sound | `#2dd4bf` | the Audio face | `audio`, `mixer` (§40) |
| (Pinned_Controls) | — | — | — | — | `pause`, `step` |

- *Count.* 36 controls when a panel is closed and the Fullscreen API exists, and 37 with the Scene_Panel opener of task 43.2. Since the Scene_Panel starts closed (§46), the `panes` item shows on a first load.
- *Tints.* Against the bar background (`rgb(2 6 23)` at 88 % over the canvas) the tints measure 7.4:1 (View) to 13.6:1 (App), all above 3:1. The label, the accessible name, and the icon carry the group as well (Req 45.3).
- *Active Tool.* A Tool_Group's Group_Button shows the active Tool's icon while it holds that Tool, and its name says so, for example "Push/pull tools, Force hand active" (Req 45.5).
- *Brand.* The App group leads the row with the brand glyph, so the branding stays at the start of the Toolbar (Req 45.7, refining 39.1). Its first member, About, opens the About_Sheet as the Brand_Button does today.

**Group_Layout (`src/utils/toolbarGroupLayout.js`, new, pure; replaces `appToolbarOverflowKeys.js`).**

- *Inputs.*
  - `groups`: the eight groups with their shown members. `shownItems` still applies each item's `requires`.
  - `m`: `{ avail, base, gap, sep, widthOf(key) }`, measured by `appToolbarGroups.js`. Widths are per key, because a Toolbar_Label wider than 44 px widens its button (Req 52.4), so the single `unit` of `rowWidth` no longer holds.
  - `mode`: `'auto'` (Auto_Expand) or `'compact'`.
- *Steps.*
  1. **Collapse.** Every group starts as its Group_Button, a one-member group as that member, with the Pinned_Controls at the end.
  2. **Fold.** While the row is wider than `avail`, the next group of `FOLD_ORDER` (`app`, `sound`, `view`, `scene`, `radiation`) folds into the Menu_Group. The Menu_Group forms once two groups fold, because folding App alone saves no width. It takes App's place at the start of the row, with the brand glyph and the Toolbar_Label "Menu". Explore, Push/pull, Build, and the Pinned_Controls never fold. The narrowest row is therefore the handle, Menu, Explore, Push/pull, Build, Pause, and Step: seven buttons, where eight fit at 390 px today.
  3. **Expand** (Auto_Expand only). Each unfolded group of `EXPAND_ORDER` (`pushpull`, `build`, `radiation`, `scene`, `view`, `sound`, `app`) replaces its Group_Button with its members while the row still fits. The step stops at the first group that does not fit, so the expanded groups are a prefix of the Expand_Order and only grow as the width grows.
  4. **Open tray.** The open collapsed group's tray is `inline` when the row plus that group's members fits `avail`, and `below` otherwise. The Menu_Group's tray is always `below`, in one labelled section per folded group (Req 45.21).
- *Output.* `{ row, expanded, collapsed, folded, tray }`, where `row` lists the drawn entries (button keys and group keys) and `tray` is `'inline'`, `'below'`, or null.
- *Narrower than 330 px.* No reference width gets there. The row keeps the narrowest layout and scrolls sideways inside the bar, as the stopgap before task 19.19 did, so no control is lost.

**Expected layouts.** These are estimated from the measured counts above. Task 38.2 measures the real ones and records them here (Req 45.34).

| Viewport | Row (G a Group_Button; members inline in brackets) | Folded into the Menu_Group |
|---|---|---|
| 390 × 844 touch | handle, Menu G, Explore, Push/pull G, Build G, Radiation G, Pause, Step: 8 | App, Sound, View, Scene |
| 768 × 1024 touch, and the Pixel Tablet in portrait (about 800 px) | handle, App G, Explore, [tweezer afm hand slingshot], [place erase undo], Radiation G, Scene G, View G, Sound G, Pause, Step: 16 | none |
| 1024 × 768 touch | the 768 row with [subatomic source geiger analysis] in place of Radiation G: 19 | none |
| 1280 × 800 mouse, and the Pixel Tablet in landscape | the 1024 row with [lab hot cold spark reset clear] in place of Scene G: 24 | none |
| Compact | handle, App G, Explore, Push/pull G, Build G, Radiation G, Scene G, View G, Sound G, Pause, Step: 11, folding at 390 px as above | at 390 px: App, Sound, View, Scene |

On a portrait tablet the Lab_Gallery opener is two taps away (Scene, then Lab), as it is today through More, and from 1280 px it is on the row. At 768 px the Scene tray (6 members) opens below the bar, because 16 + 6 entries pass the 17 that fit. With the Scene_Panel opener of task 43.2 the Scene group has 7 members. The 1280 px row would then need 25 entries where about 24 fit, so the Scene group may stay a Group_Button at 1280 px (§46). Task 43.2 measures it.

**What replaces `OVERFLOW_ORDER` (Req 45.33, 45.34).**

| Today | From tablet round 3 |
|---|---|
| `OVERFLOW_ORDER`, `LOOSE_TOOLS`, `pinned`, `rank` | `EXPAND_ORDER`, `FOLD_ORDER`, and `PINNED` (`pause`, `step`) in `toolbarGroups.js` |
| `overflowKeys(items, m)` | `groupLayout(groups, m, mode)` in `toolbarGroupLayout.js` |
| `rowWidth(row, more, m)` with one `unit` | `rowWidth(entries, m)`, the sum of `widthOf` per entry plus gaps and separators |
| `MORE_KEY`, `MORE_ID`, the more button, `#toolbarMore` | `MENU_KEY` and the Menu_Group's tray; the `more` Toolbar_Label becomes "Menu" |
| `tabStops(focusKey, overflow)` | `tabStops(focusKey, layout, openGroup)`: the row stop and the open tray's stop |
| `appToolbarOverflow.js` (`measureRow`, `fitOverflow`, `watchOverflow`) | `appToolbarGroups.js` (`measureRow` with per-key widths, `fitGroups`, `watchGroups`) |
| `appToolbarSlot.js::placeOverflow` | `placeGroups`: each button moves to its row slot, its inline tray slot, the tray below the bar, or its Menu_Group section |
| `host.overflow` (space-separated keys) | `host.layout` (the Group_Layout) and `host.openGroup` ('' when none is open) |
| `popover === 'more'` | `openGroup` |
| `contextGroups`, `rowItems` | kept for the Tool_Chip and the tints; the row order comes from `toolbarGroups.js` |

| Test | Change |
|---|---|
| `app-toolbar-overflow.test.js` | Becomes `app-toolbar-groups.test.js`: the Group_Layout at 390, 768, 1024, 1280, and 1600 px; no wrap; two-tap reach; the Menu_Group sections; and the carried-over "more" rules (an item chosen from a tray closes it, Req 38.7) |
| `app-toolbar-compact.test.js` | Compact mode at each width and the narrowest row |
| `app-toolbar-keys.test.js` | The row and tray stops: arrows on the row; Enter, Space, and ArrowDown open; arrows in the tray; Escape returns focus |
| `-fullscreen`, `-panes`, `-place`, `-radiation`, `-chamber`, `-rays`, `-bind`, `app-toolbar.test.js`, `appToolbarLabels.test.js` | Reach each control through its group (View, App, Build, or Radiation) instead of the row or More; row expectations become Group_Layout expectations |
| `toolbarItems.test.js`, `toolbarContexts.test.js`, `toolbarRadiation.test.js` | The new items and faces; `chamber` and `fit` in View |
| `toolbarState.test.js` | The `groupMode` round trip and fallback (Property 62) |

**Open and close.**

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open : tap, Enter, Space, or ArrowDown on a Group_Button
  Open --> Open : tap another Group_Button (that one opens, this one closes)
  Open --> Closed : tap the same Group_Button
  Open --> Closed : choose a member (the member runs)
  Open --> Closed : press outside the tray and its Group_Button
  Open --> Closed : Escape (focus returns to the Group_Button)
  Open --> Closed : a resize expands the open group inline
  Closed --> Closed : long press on a Group_Button (tooltip only)
```

- `host.openGroup` holds the open group's key. The existing capturing `pointerdown` handler of `app-toolbar.js` closes it on an outside press. The press still reaches the canvas, as an outside press on today's popovers does.
- A member that opens a popover (Place, Source, About, or the Panels_Menu) closes the tray and sets `host.popover`, so a tray and a popover are never open together (Req 45.12).
- A resize that expands the open group inline closes the tray, since its members are now on the row. A resize that folds it moves it into the Menu_Group's tray, which stays open.
- The open group is not persisted (Req 45.27).

**Keyboard and ARIA.** These follow the WAI-ARIA APG [Toolbar](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) and [Disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) patterns.

- The row stays one `role="toolbar"` with one roving tab stop. Arrow keys, Home, and End move along the row's buttons and Group_Buttons.
- A Group_Button is a disclosure button with `aria-expanded` and `aria-controls` naming its tray, and a name such as "Push/pull tools, Force hand active" or "View settings". Enter, Space, or ArrowDown opens the tray and focuses its active member (the pressed Tool or toggle), or its first member (Req 45.29).
- An open tray is a `role="group"` named by its group's label, and it is a second roving tab stop. Arrow keys, Home, and End move inside it (Req 45.28). Escape closes it and returns focus to its Group_Button. Tab leaves it open.
- A 500 ms long press on a Group_Button (`appToolbarTip.js`) shows, for example, "Push/pull: Optical tweezer, AFM tip, Force hand, Slingshot" and leaves the group closed (Req 45.17).
- Under Reduced_Motion a tray appears and disappears at once. Otherwise its members fade and slide in over 120 ms (Req 45.31).

**Persistence.** `ui.toolbar` gains `groupMode`, `'auto'` or `'compact'`. It is written only once the user sets it, like `labels`, and `loadToolbar` restores `'auto'` from a missing or unknown value (Req 45.24, 45.25; Property 62). The App group's `groupMode` toggle (Lucide `unfold-horizontal`, Toolbar_Label "Expand", named "Expand groups when there is room") is pressed while Auto_Expand is on.

**Tool_Chip and Mode_Chip.** Unchanged. They read the active Tool, its Interaction_Context, and the armed element, not the row (Req 45.32).

**Decisions, each with its alternative.**

- A tray opens inline when the row has room, as the brief asks. The alternative is to always open below the bar, which never shifts the buttons to the right of the open group.
- A tray closes after every member choice. The alternative keeps the View tray open after a cycling control (Cloud_Mode, Lobe_Style, Orbital_Colour), so that repeated taps cycle.
- Fit_View sits in View, as the brief proposes. The alternative keeps it with the Explore_Tool, which makes Explore a two-member group again.
- The Expand_Order puts the Tools first. The alternative puts Scene before Build, which brings the Lab_Gallery opener back onto the 768 px row.

### 40. View group, Sound group, and the Chamber view name (tablet round 3, task 38.3; Req 46, 52)

**Findings from the code.**

- The 2D/3D select is the `<select name="view">` of the "View" row in `physicsControlsTemplate.js`, beside the locality range. `physicsControlsHandlers.js::onViewMode` sets `SimState.view.mode` to `'ortho'` or `'persp'` and calls `refit()` (Req 36.12). `sandboxViewPersist.js` already persists `mode`.
- The Cloud_Mode radios (`#cloudModeSwitch`, `sandboxCloudMode.js`) and the Lobe_Style radios (`#lobeStyleSwitch`, `sandboxLobeStyle.js`) live in the drawer's Render toggles. Only Cloud_Mode has a Toolbar control (`clouds`, `toolbarClouds.js`), with the disabled face from `cloudsWhy`.
- The Cloud_Chamber_View toggle is `CHAMBER_ITEM` in `toolbarRadiation.js`, named "Cloud chamber view: show only the particle tracks", with the Toolbar_Label "Tracks". `radiationFace` gives it the disabled face while the layer is off.
- The Audio_Mixer is the `<audio-mixer>` in the drawer section `details[data-dd-section="audio"]`.

**New items.** They live in new `src/utils/toolbarView.js` and `toolbarSound.js` modules beside `toolbarItems.js`, which is at its limit and spreads them as it spreads `BUILD_ITEMS`. New Lucide names go into `scripts/build-icons.js` `ICON_MAP` and `UI_ICONS` (Req 16.2). Checked on 2026-12-17: `square` and `box` are already in `ICON_MAP`, and `eye` and `sliders-horizontal` are already extracted for `panels-shown` and `developer`, so the new glyphs are `egg`, `droplet`, and `unfold-horizontal`, and the others need only their new `UI_ICONS` keys.

| Key | Kind | Icon (Lucide) | Toolbar_Label | Accessible name |
|---|---|---|---|---|
| `projection` | action | `square` (2D), `box` (3D) | 2D or 3D | "View: 2D (switch to 3D)", or "View: 3D (switch to 2D)" |
| `lobeStyle` | action | `egg` (Faithful), `droplet` (Textbook) | Lobes | "Lobe style: Faithful (switch to Textbook)" |
| `orbitalColour` | action | `palette` (Element), `contrast` (Phase) | Colour | "Lobe colour: Element (switch to Phase)" |
| `chamber` | toggle | `line-squiggle` (kept) | Chamber | "Chamber view: hides the atoms and shows only the particle tracks. Needs the subatomic layer; the atoms keep moving while hidden" |
| `mixer` | action | `sliders-horizontal` | Mixer | "Audio mixer: open the Developer drawer at the mixer" |
| `groupMode` | toggle | `unfold-horizontal` | Expand | "Expand groups when there is room" |

**Projection_Toggle (Req 46.2–46.5).**

- `src/pages/sandbox/sandboxProjection.js` (new) holds `setProjection(mode)`: the body of `onViewMode` (set `SimState.view.mode`, then `refit()`), plus a `VIEW_EVENT` on the document.
- The toolbar's `toolbar-action` `projection` calls it with the other mode (`sandboxEventsToolbar.js`). The ToolbarView gains `projection`, read from `SimState.view.mode` at boot and on `VIEW_EVENT`.
- The physics-controls template keeps the row's locality range under the label "Locality" and drops the select. `onViewMode` goes.
- The Selection and the scene are untouched (Req 20.6), as with the drawer select today.

**Lobe_Style and Orbital_Colour controls (Req 46.6–46.10).**

- Each control cycles its two values through the setter the drawer radios use: `sandboxLobeStyle.js`, and the new `sandboxOrbitalColour.js`. The setter updates `SimState.view` and fires `VIEW_EVENT`, and the next slow tick persists the value.
- The toolbar controls and the radios re-render on `VIEW_EVENT`, so they agree before the next drawn frame (Req 46.9).
- Both controls take the `cloudsWhy` disabled face of `toolbarClouds.js` (Req 46.10).
- The drawer gets `#orbitalColourSwitch` radios after `#lobeStyleSwitch` in `src/index.html` (Req 46.8).

**Chamber view (Req 52).**

- `CHAMBER_ITEM` keeps its key, kind, icon, `cloudChamber` state, and `radiationFace`. It moves to the View group with the name above and the Toolbar_Label "Chamber".
- The label measures about 46 px at 10 px, so the button widens to fit it (Req 52.4). `groupLayout` measures widths per key, so the row still fits.
- `rendererTracksLegend.js` heads the legend with "Chamber view · atoms hidden" (Req 52.3).
- The track analysis panel is subatomic-expansion's Radiation_Analysis (its tasks 13.17–13.23: the Energy_Histogram, the Detector_Plot, and track inspection). Its `analysis` toggle stays in the Radiation group, as subatomic-expansion's coordination note asks; this spec only gives it that place (Req 52.6).

**Mixer_Shortcut.** The `mixer` action opens the Developer_Drawer, opens `details[data-dd-section="audio"]`, scrolls it into view, and focuses its `<summary>`, so a keyboard user lands on the mixer.

**Fit_View, the Toolbar_Labels setting, and the Fullscreen_Toggle** move into the View group unchanged.

### 41. Element-coloured orbitals (tablet round 3, task 40; Req 47)

**Findings from the code.**

- `splatCharge.js::phaseColour(phase, q)` gives + `PHASE_PLUS` [247, 190, 30] and − `PHASE_MINUS` [30, 136, 229] for every element. The partial charge tints them by at most `PHASE_TINT_MAX` = 0.25 toward `RICH` or `POOR`, moved to each phase's luminance (`PHASE_TARGETS`). Density_Mode uses `cloudColour(e.rgb, q)`: the element colour mixed by up to 0.6 toward `RICH` or `POOR`.
- `splatInstances.js` (line 103) builds each atom's colour pair: `[phaseColour(1, q), phaseColour(-1, q)]` in the orbital modes, `[cloudColour(e.rgb, q), null]` in Density_Mode.
- `splatLobeTone.js` writes the phase colours and their tint targets into the WGSL source as constants (`PLUS`, `MINUS`, `RP`, `PP`, `RM`, `PM`). It decides which phase owns a pixel by comparing the blended colour with these constants. A per-element colour cannot be compared with a constant, so the owner must come from a per-instance phase sign instead.
- The Canvas lobes (`splatCanvasLobePaint.js`, `splatCanvasLobes.js`) cache their fills per colour, so per-element tones add at most 2 × 118 cache entries.
- `splatElementOfZ(z).rgb` is the colour Density_Mode draws (subatomic task 11.10): the page palette for the 16 page elements (H `#38bdf8`, C `#10b981`, O `#f43f5e`, Fe `#f97316`), the display colours for He–Ne, and the Jmol colours for the other 97.

**Which colour (decision).** The brief asks for the Jmol/CPK hue. But Density_Mode draws the 16 page elements in the page palette, which the maintainer likes ("nicely colored per element"). A lobe in Jmol colour would then differ in hue from the same atom's density cloud: H would be white in its lobes and sky blue in its density. So the Element_Hue is the hue of the Density_Mode colour, and an element has one hue in every Cloud_Mode (Req 47.3, Property 58). The alternative is to move every element, Density_Mode included, to Jmol CPK (H white, C grey, O red, N blue), the chemistry convention.

**Colour math (`src/sim/splat/splatElementTone.js`, new, pure).** For an element whose Density_Mode colour is c (sRGB 0–255):

1. Convert c to OKLab and then to OKLCH (L, C, h), with Ottosson's matrices ([A perceptual color space for image processing](https://bottosson.github.io/posts/oklab/), 2020). OKLab is used because CIELAB shifts blues toward purple as their lightness changes, and Oklab was fitted to avoid that ([Oklab color space](https://en.wikipedia.org/wiki/Oklab_color_space)).
2. If C < C_NEUTRAL = 0.03, set C = 0, so the element draws in neutral greys (Req 47.8). Over Z 1–118 this holds for Al, Sc, Ti, V, Ag, Sn, Pt, and Pb.
3. Fix each tone's lightness: L₊ = 0.86 for the Light_Tone and L₋ = 0.62 for the Dark_Tone. Keep h. Reduce C, by a 24-step bisection, to the largest value at which (L, C, h) lies inside sRGB. This is the chroma-reduction gamut mapping of [CSS Color 4](https://www.w3.org/TR/css-color-4/#gamut-mapping).
4. Convert to sRGB and round to 8 bits.
5. Tint by the partial charge as `phaseColour` does: `cloudColour(tone, q, PHASE_TINT_MAX, [matchLuminance(RICH, tone), matchLuminance(POOR, tone)])`. The tint keeps each tone's luminance, so the phase contrast holds at every charge (Req 47.9).

The tones depend on (Z, phase) and the tint on q, so they are cached per Z and are the same in every scene, view, and frame (Req 47.13).

*Why fixed lightness.* Element colours run from near white (He `#a5f3fc` on the page, `#d9ffff` in Jmol) to dark blue (Jmol Ir `#175487`). Shading relative to each colour would push He's light tone to white and Ir's dark tone toward the background. Fixed lightness gives every element the same phase contrast and edge contrast, so the phase reads the same everywhere and the hue carries the element.

*Measured.* The scratch script `.check/cfui-r3-design/splatTones.mjs` ran over `splatElementOfZ` for Z 1–118 at q = 0, using the WCAG contrast ratio and the Machado 2009 simulations of `splatPalette.js`.

| Check | Worst over Z 1–118 | Bar |
|---|---|---|
| Light_Tone : Dark_Tone | 2.33:1 (Sm) | ≥ 2:1 (Req 47.5); Phase_Colour has 2.2:1 |
| The same under protanopia, deuteranopia, and tritanopia | 2.07:1 (Np) | ≥ 1.7:1 |
| Each tone against the background `#050811` | 4.79:1 (Es) | ≥ 3:1 (Req 47.7) |
| Hue drift after 8-bit rounding, chromatic elements | 1.6° (Ca) | ≤ 5° (Property 58) |

| Element | Density colour | Light_Tone (+) | Dark_Tone (−) |
|---|---|---|---|
| H | 56, 189, 248 | 153, 219, 255 | 0, 146, 198 |
| C | 16, 185, 129 | 99, 239, 180 | 0, 159, 109 |
| O | 244, 63, 94 | 255, 189, 192 | 235, 53, 87 |
| Fe | 249, 115, 22 | 255, 193, 162 | 212, 94, 0 |
| Xe | 66, 158, 176 | 135, 225, 244 | 55, 148, 166 |
| Au | 255, 209, 35 | 250, 204, 22 | 162, 131, 0 |
| U | 0, 143, 255 | 176, 213, 255 | 0, 135, 241 |
| Og | 148, 163, 184 | 195, 210, 232 | 121, 135, 156 |

Task 40.1 writes the full 118-row table into this section (Req 47.19).

**Phase never by hue alone.** The − phase keeps its inner rim (`lobeRimMinus`, task 23.3) in Element_Colour, so the phase shows by lightness and by shape (WCAG 1.4.1, Req 47.6). Polarity keeps the drawer's Dipoles overlay, and the partial charge keeps its tint.

**Combined_Mode.** The density backdrop keeps `cloudColour(e.rgb, q)` at its reduced opacity (`splatBackdrop.js`), unchanged (Req 47.11). With Element_Colour the lobes share its hue. The palette test therefore also checks the Dark_Tone edge against the backdrop composited over the background at the backdrop's peak opacity, at ≥ 1.5:1, the bar the − rim meets against its own body today.

**Renderer changes.**

- *Setting.* `splatOrbitalColour.js` (new, pure) exports `ORBITAL_COLOURS` (`['element', 'phase']`), `DEFAULT_ORBITAL_COLOUR` (`'element'`), and `orbitalColourOf`, which sanitises a value as `lobeStyleOf` does. `SimState.view.orbitalColour` is persisted by `sandboxViewPersist.js` (Req 47.14, 47.15).
- *Instances.* `splatInstances.js` picks the pair by the setting: `[elementTone(Z, +1, q), elementTone(Z, −1, q)]` for Element_Colour, and `[phaseColour(1, q), phaseColour(-1, q)]` for Phase_Colour.
- *WebGPU owner.* `splatLobeTone.js` reads each lobe's phase sign from its instance, for example as one flag bit or float in the lobe instance of `splatGpuLobes.js`, and its two colours from the instance colours. It stops comparing the blend with constant colours. Phase_Colour must draw the same pixels as before: an Orbital_Gallery capture before the change is compared with one after.
- *Canvas.* The Canvas lobe fills (`splatCanvasLobePaint.js`, `splatCanvasLobes.js`) take the atom's colour pair and decide the owner by the lobe's sign, not by its colour.
- *Label.* `splatLabel.js` adds to the tooltip "Lobe colour: element (light +, dark − with a rim)" or "Lobe colour: phase (amber +, blue −)" (Req 47.16).
- *Cost.* No extra pass: each atom's colour pair already exists, so the budgets hold (Req 47.17). The perf harness re-runs `knallgas_3d` and `water_liquid` in both settings.

**Orbital_Gallery.** `scripts/diag/orbitalGallery*.js` renders each Cloud_Mode sheet twice, Element_Colour beside Phase_Colour. It adds a row of Fe, Cu, Xe, Au, and U beside H, C, N, O, and Na at one zoom, into `.check/` for the checkpoint 42 review (Req 47.18).

### 42. All 118 elements in the Element_Palette (tablet round 3, task 41; Req 48, 49)

**Findings from the code and from subatomic-expansion.**

- *Palette.* `sandboxPaletteView.js` draws one 44 px toggle per `EL_SYMBOLS` element (16) in `paletteOrder(recent, EL_SYMBOLS)`, named and coloured from `ELEMENTS[sym]`. `sandboxPalette.js::chooseElement` refuses a symbol outside `EL_SYMBOLS`, and `sceneEditMru.js::loadRecent(EL_SYMBOLS)` drops unknown symbols. `RECENT_MAX` is 4.
- *Placement today.* `atomManager.js::createAtomPm` reads `ELEMENTS[symbol]` for the mass and Z, pushes a page atom, and calls `wasmBridgeCommands.js::wasmAddAtom`. That sends `addAtom { id, x, y, z, vx, vy, vz, mass, charge, el, tEff }` with `el = EL_SYMBOLS.indexOf(symbol)`, and sends nothing for any other symbol. The worker's `addAtom` calls `wasm_add_atom` at once, and the CLI Commands_File has no entry for it.
- *Z_Placement (subatomic-expansion Requirement 41, task 13.3, design Component 23).* A parallel revision of subatomic-expansion adds the channel this palette needs:
  - the export `wasm_add_atom_z(x, y, z, vx, vy, vz, protons, neutrons, charge, t_eff) → f64`, which returns the slot, or −code;
  - the Sim_Worker Command `addAtomZ { id, x, y, z, vx, vy, vz, protons, neutrons = −1, charge = 0, tEff = 298, atFrame }`, applied at the frame boundary and logged frame-stamped in the Commands_File spelling, with the reply `{ slot, code }`;
  - the page calls `simClient.addAtomZ(...)` and `wasmBridgeCommands.js::wasmAddAtomZ`;
  - the Commands_File entry `{"type": "addAtom", "protons", "neutrons", "x", "y", "z", …}`, with the counts spelled out because `z` is the coordinate;
  - the refusal codes: 3 `zBelowOne`, 4 `zAboveMax`, 6 `neNegative`, 7 `neOverflow`, 8 `noNuclide`, 11 `unbound`, 12 `unboundAnion`, and the new 13 `noFreeSlot` and 14 `badInput`;
  - a composition derived at add time with the layer on or off, by the SMILES label path;
  - for a Kernel_Element with N omitted, the same state as `wasm_add_atom` (its Requirement 41.6);
  - parity cases in `scripts/parity/caseCommands.js`.

  Its coordination note recommends that the palette use `addAtomZ` for every Z outside the 16 page elements and keep `addAtom` with `defaultMass` for the 16, so that their placements and tests stay as they are (its OD22).
- *Placement_Defaults (subatomic-expansion Requirement 43, task 13.7, Component 25).* `scripts/tables/elements/placement.js` gives each Z its Placement_Default. The rule is `abundant` (the most abundant isotope), else `measured` (the longest-lived bound ground state with a measured half-life and decay energy), else `natural` (`natural_index`).
  - *As landed (checkpoint 14).* Each `ELEMENTS_ALL` row of `src/data/elementsAll.js` holds the N and the rule in its `PLACE_N` and `PLACE_REASON` columns. `PLACE` and `placeOf(z)` serve them as `{ n, a, reason }`. `src/data/elementPlacement.js` adds `placementNeutrons(z)`, the `neutrons` a Z_Placement sends (−1, the kernel's Natural_Mode, for `abundant`, and the N otherwise), `placementWhy(z)`, the reason text the Inspector's nuclide tooltip shows, and `isPlacementDefault(z, n)`. This spec uses those names.
  - The rule gives ²⁹⁴Og, the brief's example. The brief's wording, the natural-nuclide rule of task 11.3, would give ²⁹⁵Og, an isotope with a 680 ms half-life and an estimated mass. That spec chose the stated rule (its OD21).
  - The record has no half-life. The half-life is in the Detailed_Tier page copy (`src/data/nuclides.js`) for 57 nuclides, and in the lazily loaded Full_Tier page data (`src/sim/nuclideFull.js`, `loadFullTier` and `fullTierEntry`, 36,759 B gzip) for the rest.
- *Layer off (subatomic-expansion Requirement 43.7, OD20).* A radioactive atom placed with the layer off keeps its identity and does not decay. The Inspector's stability line then adds "decay is off: the subatomic layer is off", beside this spec's Composition_Section Subatomic_Switch (§44).

**Placement routing (`src/sim/atomPlacer.js`, new, pure; Req 49.1–49.4).**

- `placement(sym, at, v, charge)` returns one of two Commands:
  - for a symbol of `EL_SYMBOLS`, `{ kind: 'addAtom', el, mass: ELEMENTS[sym].defaultMass, … }`, exactly today's Command;
  - for any other of the 118 symbols, `{ kind: 'addAtomZ', protons: Z, neutrons, charge, … }`. `neutrons` is `placementNeutrons(Z)`: −1 (Natural_Mode, which gives the same nuclide) for the `abundant` rule, and the Placement_Default's N for `measured` and `natural`, as subatomic-expansion's Component 25 says. `wasmAddAtomZ` treats −1 and an absent `neutrons` alike.
- `reAdd(record)` builds the Edit_Undo re-add. A record from a Z_Placement atom holds the Z and N of the atom's mirrored composition before the erase, so the re-add keeps its isotope, for example ¹²⁸I after a capture.
- `atomManager.js::createAtomPm` sends the routed Command, through `wasmAddAtom` or `wasmAddAtomZ`, and reads `atomDraw.js::recordOf(sym)` for the page atom's provisional name and colour. On an `addAtomZ` refusal it removes the provisional page atom and hands the code to the palette (Req 49.5).
- *Refusal text*, in the palette's polite status line:
  - 8 `noNuclide`: "Not in the nuclide table: ³⁰⁰Og";
  - 11 `unbound`: "That nuclide is unbound and would fall apart at once";
  - 12 `unboundAnion`: "This anion would not hold its extra electron: choose charge 0 or +1";
  - 6 and 7: "That charge leaves no electrons";
  - 13 `noFreeSlot`: "The scene is full (512 atoms)";
  - 14 `badInput`, 3, and 4: "This element could not be placed".
- *Before task 13.3 lands* (Req 49.7). `wasmAddAtomZ` is missing, or the worker answers that it has no `addAtomZ`. The 97 cells then carry "not yet placeable: needs the Z_Placement channel" in their names, and a placement attempt shows that line and sends nothing. The 16 page elements place as before. Task 13.3 has landed, so this is now the defensive state for a stale vendored Wasm_Build; task 41.1 confirms the export before it starts.
- *Replay* (Req 49.9). `addAtomZ` is logged frame-stamped by the worker, so a session with palette placements replays on the CLI. Placements of the 16 page elements go through the immediate `addAtom`, which the CLI does not replay today. This spec leaves that unchanged, since moving the 16 would change their masses (subatomic-expansion OD22).

**Periodic_Grid (`src/sim/periodicLayout.js`, new, pure).**

- *Cells.* `cellOf(Z)` returns `{ row, col }`. Rows 1–7 are the periods and columns 1–18 the IUPAC groups. Row 8 holds La–Lu (Z 57–71) and row 9 Ac–Lr (Z 89–103), in columns 3–17, under a one-row gap. As on the IUPAC table, group 3 of periods 6 and 7 holds a placeholder cell, "57–71" or "89–103". Focusing it moves focus to its f-block row, and a tap on it shows that row in the Magnified_Row.
- *Size.* `gridMetrics(width)` gives the cell size s = ⌊(width − 2·pad − 17·gap) / 18⌋, with pad 8 px and gap 2 px, capped at 48 px. Below 44 px the grid is an overview with the Magnified_Row.

  | Viewport | Palette width | Cell | Mode |
  |---|---|---|---|
  | 390 × 844 | 374 px | 18 px | overview with the Magnified_Row |
  | 768 × 1024 | 752 px | 39 px | overview with the Magnified_Row |
  | Pixel Tablet in portrait, about 800 px | 784 px | 40 px | overview with the Magnified_Row |
  | 1024 × 768 | 880 px (capped) | 46 px | direct |
  | 1280 × 800 | 880 px (capped) | 46 px | direct |

- *Magnified_Row* (Req 48.5–48.7).
  - A press on the overview selects the grid row under it and shows that row as one strip of 46 px cells under the overview. The strip scrolls sideways when it is wider than the palette, which every 18-cell period is on a phone, and it centres the pressed element.
  - Sliding the finger over the overview moves the strip with it, like a loupe. Lifting the finger arms nothing.
  - A tap on a strip cell arms that element. That is the second tap.
  - With a mouse on a narrow window the same rules apply.
  - With the keyboard the overview cells are buttons in one roving stop. Arrow keys move between them (Req 48.14), the strip follows the focused cell, and Enter or Space arms the focused element.
- *Cell* (Req 48.3, 48.8, 48.11). The symbol over the atomic number, in the Density_Mode colour (`splatElementOfZ`), as today.
  - An Inert_Stand_In's cell has a dashed border, a shape cue rather than colour alone.
  - A radioactive Placement_Default adds a Half_Life_Badge, a 6 px dot in the top right corner.
  - The accessible name reads, for example, "Xenon (Xe), 54, inert stand-in (illustrative)" or "Oganesson (Og), 118, radioactive, half-life 0.7 milliseconds, inert stand-in (illustrative)".
- *Half-lives.* The palette reads a Placement_Default's half-life and flags from `src/data/nuclides.js` where it has the nuclide, and otherwise from `nuclideFull.js`. That data loads on the palette's first open, once per page load, as the Inspector loads it.
  - Until it arrives, a cell whose nuclide is not in `nuclides.js` shows no badge, and the Element_Detail_Line says "half-life loading".
  - If the fetch fails, the line says "half-life unavailable". Placement is never blocked.
  - The alternative is to ask subatomic-expansion to add the half-life text and flags to the Placement_Default columns of `ELEMENTS_ALL` (its task 13.7), which would remove the fetch.
- *Element_Detail_Line* (Req 48.13). Under the grid, for the armed element:
  - "Fe · Iron · ⁵⁶Fe, stable · full force field";
  - "U · Uranium · ²³⁸U, radioactive, t½ 4.468 Gy · inert stand-in (illustrative)";
  - "Og · Oganesson · ²⁹⁴Og, radioactive, t½ 0.7 ms · inert stand-in (illustrative)".

  `placementWhy(Z)` goes in the line's tooltip, for example "the longest-lived oganesson isotope with a measured half-life and decay energy", the text the Inspector's nuclide tooltip already shows. The Illustrative_Marker is the `.illustrative-tag` of subatomic task 1.13, with its reason, for an estimated or limit half-life or an estimated mass (Req 48.12).
- *Recent row.* The rule is unchanged (`pushRecent`, `paletteOrder`, Property 45), over the 118 symbols, above the grid. `loadRecent` takes all 118 symbols (Req 48.18).
- *Names and colours.* Every place that reads `ELEMENTS[sym]` for the armed symbol (`sandboxPaletteView.js`, `sandboxPaletteCentre.js`, `atomManager.js`) reads `atomDraw.js::recordOf(sym)` instead, which covers all 118 (subatomic task 11.7). The Tool_Chip, the Mode_Chip, and the place blip already take any symbol (Req 48.16).
- *Inspector.* `inspectorComp.js::UNSUPPORTED_TEXT` becomes "inert stand-in (illustrative)", and its tooltip keeps its explanation (Req 48.9). The term Unsupported_Element in subatomic-expansion is unchanged; only the visible words change, and subatomic-expansion's tests that read the old words are updated with it.

### 43. Iron orbital flicker (tablet round 3, tasks 39.1, 39.2; Req 50)

**The maintainer's question.** It is a rendering artefact, not a superposition. The Physics_Kernel is classical (Requirement 21.5). Each atom is a point with a position, a velocity, a partial charge, and, with subatomic-expansion, counts of protons, neutrons, and electrons. No electron wave function is stored or evolved, so the simulation has no state that could be in a superposition. The lobes are a picture built each frame from the element, the composition, the partial charge, and the bonds (§23, §24, subatomic task 11.10). When one of those inputs flips between two values from frame to frame, the picture flips with it.

**Candidate causes.** Each is a path by which an input that jitters between frames can switch what is drawn. The trace of task 39.1 tells them apart.

| Candidate | Mechanism in the code | What the trace shows on flicker frames | Fix if confirmed |
|---|---|---|---|
| 1. Charge-state flip | `splatCharge.js::chargeStates(q, Z)` splits q between ⌊q⌋ and ⌊q⌋ + 1 by weight, and drops a state under `W_MIN` = 0.02. A q that crosses an integer swaps the pair, for example {−1, 0} for {0, +1}. A q near 0.02 or 0.98 adds and drops a state. Each state draws its own lobes (Fe 3d⁶ 4s², Fe⁺ 3d⁶ 4s¹, Fe⁻ 3d⁷ 4s²), each cut at the iso level, so a lobe whose weight crosses the level appears or vanishes. Under the sqe-dsf Charge_Model an iron atom's partial charge moves every frame with its neighbours. | The drawn states, or their presence, change while q moves by a few hundredths | The display-charge filter and state hysteresis below |
| 2. Canvas_LOD membership churn | `splatLod.js` draws clouds for the `CANVAS_SPLAT_MAX_ATOMS` atoms nearest the focus, ties by id. An atom at the edge of that set swaps between cloud and glow as its neighbours move. | The atom toggles between the cloud set and the glow set, on the Canvas path only | Membership hysteresis: a member stays until a non-member is nearer by 10 % |
| 3. Fit lookup for the d shell | `orbitalFitLookup.js` scales each subshell's shape by its Slater 1/ζ. A state change changes the d occupancy (`occupancy`, in Hund's order) and Z_eff, so the 3d lobe set and its size change. | The lobe keys or sizes change with the state | Follows from candidate 1; no change of its own if 1 is held |
| 4. Instance order | Lobe instances are sorted by depth. In the 2D view an atom's d lobes share one depth, so equal keys can swap between frames. The − rim and the owner blend depend on the order. | The lobe order hash changes while positions and q do not | A stable sort key: depth, then atom id, then lobe index |
| 5. Depth tie between atoms | `splatLobes.js` lowers a lobe of an atom drawn behind another within 50 pm of depth (`depthTie`). Depth jitter across that window flips which atom's lobe draws over the other's. | The owner of overlapping pixels flips with a neighbour's z jitter | Hysteresis on the tie, or a tie-break by id |
| 6. Bond churn and the atom frame | `splatFrame.js` puts a bonded atom's z axis on its first bond, and `buildAtomMixture` draws hybrid lobes for a bonded atom. An iron atom near the bond cutoff to O or H gains and loses bonds, or changes its first bond, between frames. Its lobes then jump between the lab frame and a bond frame, and between hybrid and plain lobes. | The bond list or the frame changes on flicker frames | Hold the frame and the hybrid set for 0.25 s after the bond set changes |

**Diagnosis (task 39.1).** `.check/cfui-39/flicker.mjs` drives the served sandbox with Playwright. It loads `knallgas_3d` and `water_liquid`, places Fe with the Place_Tool, and records 600 frames on the WebGPU path and on the Canvas path (`navigator.gpu` hidden). For each frame it records:

- the trace fields of Req 50.1, from a view-only debug read of the orbital layer added for the task (`pageOrbitals().debugAtom(id)`);
- a hash of a 64 × 64 crop around the atom.

A flicker frame is a crop change above a set threshold while the atom moved less than 1 px. The trace is correlated with the flicker frames. An O atom and a C atom placed the same way are the control, which shows whether the effect is specific to iron's d shell. The task records the cause and a trace excerpt here.

**Fix (task 39.2).** These are defaults, adjusted to the finding.

- *Display charge* (`src/sim/splat/splatChargeDisplay.js`, new, pure). Each atom id has a state `{ q̃, lo, drawn }` per Snapshot epoch, advanced by `stepDisplay(prev, q, dt)`:
  1. q̃ ← q̃ + α·(q − q̃), with α = 1 − exp(−dt / τ) and τ = 0.25 s of wall time. The first frame sets q̃ = q. While paused, dt = 0 and nothing changes (Req 26).
  2. `lo` stays while lo − h ≤ q̃ ≤ lo + 1 + h, with h = 0.1 e. Otherwise lo = ⌊q̃⌋, clamped to the drawn states [minState(Z), Z].
  3. The weights are 1 − t for state lo and t for state lo + 1, with t = clamp(q̃ − lo, 0, 1).
  4. A drawn state stays drawn while its weight is at least W_OFF = 0.02. A state that is not drawn enters at W_ON = 0.08. The drawn weights are renormalised to 1.
  5. The first frame draws exactly the states and weights of `chargeStates(q, Z)` (Req 50.7). A composition change or a new Snapshot epoch resets the state.
- *Bounds.* A weight changes by at most α per frame, about 0.065 at 60 fps (Req 50.4). Within a band of half-width b = (W_ON − W_OFF) / 2 = 0.03 e around the first charge, each state can enter or leave at most once, and `lo` can change at most once, since b < h. That band is the Charge_Hysteresis of Req 50.3 and Property 61.
- *Use.* `splatMixtures.js::buildAtomMixture` takes the drawn states from `splatChargeDisplay.js` in place of `chargeStates(atom.q, atom.Z)`. The cloud size (`cloudRadius`) and the illustrative marker read the same states, so the label and the cloud agree.
- *Stable order.* Lobe instances sort by depth, then atom id, then lobe index (Req 50.5).
- *Where the diagnosis finds them* (Req 50.6): a 10 % Canvas_LOD membership margin, a hysteresis on the depth tie, and a 0.25 s hold on the atom frame and hybrid set after a bond change.
- *Scope.* Renderer only: no Command and no Physics_Kernel file (Req 50.8). The cost is one small record per drawn atom.

**Verification (Req 50.9).** After the fix the same script records every Drawn_Configuration change with the atom's partial charge, and checks that no configuration the atom has left returns within 0.25 s, on both paths and in both scenes.

### 44. Subatomic switch where it is needed (tablet round 3, task 39.3; Req 51)

**Findings from the code.**

- `sandboxSubatomicToggle.js` binds the drawer's `#chkSubatomic` to `wasmBridgeComp.js::wasmSetSubatomic(on)`, which sends the frame-stamped `subatomic` Command through `simClient.setSubatomic`. `subatomicOn()` shows the requested state until a Snapshot with a `cmdSeq` at or past that request arrives, and the box re-syncs on every Snapshot.
- `inspectorComp.js::LAYER_OFF_WHY` reads "Composition changes need the subatomic layer (Developer drawer → Subatomic layer)". `sandboxFieldRadiationGate.js` writes the `radiationWhy` reason "This scene has the subatomic layer off: turn it on in the Developer drawer (Subatomic layer)" into the toolbar every 250 ms.
- Subatomic task 3.13 decided against a toolbar button that turns the layer on, because such a shortcut would change the scene's physics from a tool button. The maintainer now asks for one. The design keeps that concern visible: the switch is a labelled toggle, not a Tool, and its name states the effect.
- `inspectorCompPanel.js` is at 128 lines. Subatomic-expansion's checkpoint 14 moved its DOM writers to `inspectorCompDom.js`.
- *Landed with subatomic-expansion's group 13 (2026-12-17).*
  - `src/sim/inspectorCompLayer.js` exists: the pure layer-off note of task 13.7 (`layerFields`, `DECAY_OFF_NOTE` "decay is off: the subatomic layer is off", and `DECAY_OFF_WHY`, which names the Developer_Drawer's switch "until then").
  - `inspectorCompPanel.js` writes the note into the text of `#inspStability` and sets `data-decay="off"` there. Its comment names the hook: the composition header's span holding `#inspStability` and `#inspStabilityTag`, where this spec's toggle mounts after the tag so the note sits beside it.
  - The Decay_Speed_Control is mounted in the section before `#inspCompWhy` (`inspectorCompDecaySpeed.js`), shown only while the layer is on.
  - The Radiation context holds `analysis` after `chamber`, and `radiationFace` leaves it enabled while the layer is off.

**Design.**

- *One binding.* `sandboxSubatomicToggle.js` becomes the binding for all three Subatomic_Switches. Each reads `subatomicOn()` on every Snapshot, and a change sends `wasmSetSubatomic`. Because all three read one function, they show the same requested or confirmed state (Req 51.4, 51.5). With no worker, `wasmSetSubatomic` returns null: the switch stays off, and the Composition_Section or the toolbar tooltip says "The simulation is not running" (Req 51.9).
- *Composition_Section switch* (`src/sim/inspectorCompSwitch.js`, new, DOM; the name `inspectorCompLayer.js` is taken by the note). It mounts once in the composition header's span after `#inspStabilityTag`, the OD20 hook, as `#inspCompLayer`: a status line, "Subatomic layer: off" or "Subatomic layer: on for this scene", and a 44 px button, "Turn on for this scene" or "Turn off". The header row wraps (`flex-wrap`), so on a narrow Inspector the switch moves under "Composition". Turning the layer on then shows the Decay_Speed_Control below in place. The button's name adds "changes this scene's physics until the next scene load" (Req 51.1, 51.7). `LAYER_OFF_WHY` becomes "Composition changes need the subatomic layer: use Turn on for this scene, above" (Req 51.8).
- *Radiation group toggle.* `subatomic` is a `toggle` item in `toolbarRadiation.js`, first in the group, with the Lucide `atom` icon and the Toolbar_Label "Subatomic", widened to fit (Req 52.4).
  - It is pressed while the layer is on, and named "Subatomic layer for this scene: changes its physics until the next scene load".
  - `radiationFace` leaves it enabled, as it leaves `analysis`, because it is the way to enable the other Radiation controls.
  - `CONTEXTS.radiation.items` becomes `subatomic source geiger analysis`, after task 38.1 has moved `chamber` to View.
  - The `radiationWhy` reason becomes "This scene has the subatomic layer off: turn on Subatomic, first in this group" (Req 51.8).
- *Drawer box.* Kept by task 39.3 as the third switch (Req 51.6). Task 43.1 then moves it, with its id `#chkSubatomic` and its binding, into the Scene_Panel (Req 54.16, §46), so it stays the third switch. The alternative is to remove it, leaving one switch on each of the toolbar and the Inspector.
- *Decay-off note* (Req 51.11). Subatomic-expansion task 13.7 already shows "decay is off: the subatomic layer is off" on the stability line `#inspStability`, with `data-decay="off"`, for a radioactive selected atom while the layer is off (its Requirement 43.7, D26, OD20). Mounting the switch after `#inspStabilityTag` puts the note beside it, so no separate slot is needed. Task 39.3 changes `DECAY_OFF_WHY` to name this switch, "Turn it on with Turn on for this scene, beside this line", in place of the drawer's. The note's text and rule stay subatomic-expansion's.
- *Coordination.* subatomic-expansion D26 keeps the rule that nothing turns the layer on by itself, and its Requirement 43.8 names the Inspector's toggle and the drawer switch as the ways to turn it on. The Radiation group toggle is a third switch that the user operates. It never acts by itself, so it keeps that rule. This spec asks subatomic-expansion to add it to the list of Requirement 43.8, and to read "the drawer switch" there as the Scene_Panel's box once task 43.1 has moved it.
- *Replay.* Unchanged. Every switch sends the same `subatomic` Command, which the CLI Commands_File already replays (subatomic task 1.13).

### 45. Scene_Readout beside the Scale_Bar (tablet round 3 additions, task 45; Req 53)

**Findings from the code (2026-12-17).**
- *Scale_Bar.* `renderScaleBar.js` draws it on `#simCanvas` every frame. Its bottom edge is 70 px above the canvas bottom (`SCALE_BAR.bottom = GIZMO.bottom`), which clears the bottom panel bars. Its left edge is at 14 px in the 2D view and at 86 px in the 3D view, right of the Orientation_Gizmo (centre x 45, radius 31, gap 10). It is 35 px tall (padding 2 × 7, text 11, gap 4, tick 6) and 62–134 px wide, because the bar's length follows the zoom (48–120 px).
- *Orientation_Gizmo.* In the 3D view only, a 62 × 62 px box at x 14–76 with its bottom 70 px up (`gizmoBox`).
- *Rate_HUD.* `<sim-hud>`, appended to `#canvasContainer` by `sandboxCanvas.js::mountHud`, at `right: 0.5rem; bottom: 0.5rem`. It is one 11 px mono line, "⚙ preset · sim N steps/s · render M fps · f N", about 20 px tall and 260–320 px wide, refreshed every 250 ms from `wasmStatus()`, with "paused" in place of the steps while paused.
- *Toolbar and Mode_Chip.* The Toolbar docks at the top edge by default and can be dragged anywhere. While autohidden, its Toolbar_Handle sits at the top edge. The Mode_Chip (`#modeChip`) is the first child of `#toolbarMount`, at the dock edge.
- *Other overlays near the bottom.*
  - The focal-depth gauge: 3D only, `left: 0.5rem`, 52 px wide, centred 2.5 rem below the middle.
  - The Cloud_Chamber_View legend, drawn bottom-right while in effect at about x w − 148 to w − 16 and y h − 100 to h − 50 (`rendererTracksLegend.js`).
  - The bottom panel bars (Energy at x 8, Reaction log at x 368). They live in `#panelLayer`, above the canvas. The 70 px offset clears them in `bar`, and a panel moved over the corner covers the readout as it covers the Scale_Bar.
- *`#speedBadge`.* An absolute `bottom-2 left-2` badge in `src/index.html`, shown by `sandbox-view.js` while `SimState.timeScale < 0.95`. Nothing has set the time scale below 1 since the main-thread engine was retired, so it never shows (Req 53.21).
- *Values.*

  | Value | Source today | Note |
  |---|---|---|
  | Bath_Temperature | `SimState.bathTemp`, page state; from subatomic-expansion task 15.23, `SimState.kernelBathTemp`, from the Snapshot header `H.BATH_T` | Not in the Snapshot before task 15.23. The controls set `SimState.bathTemp` and send `bath`, and `syncSceneState` sets it from the scene meta. Two cases differ from the kernel. After loading a `thermal`-ignition scene (peroxide_decomp), `SimState.targetBathTemp` and `#labelTemp` show 450 K, which the page never sends: the kernel stays at 220 K, because a Thermal ignition injects energy (`scenes.rs::fire_ignition`). During a `thermal_pulse` ignition (methane_burn_3d: 3000 K for 2000 frames from frame 10, then back to 1500 K, `ignition.rs::start_thermal_pulse`), the kernel's target changes and no page value follows it. The readout reads `SimState.kernelBathTemp` ("Bath from the kernel" below) |
  | Thermostat | `SimState.gamma` | γ from the scene meta or the γ controls; off at γ = 0 |
  | Sim_Speed | `SimState.simSpeed`, from the Snapshot header `H.SPEED` (−1 for max, read as Infinity) | the speed the worker runs: the user's, or the Governed_Speed |
  | Steps per second | `SimState.simStepsPerSec`, from `H.STEPS_PER_SEC` | the worker's 500 ms window, 0 while paused |
  | Render fps | `bridge.rates.renderFps` | `noteRenderFrame`'s 500 ms window |
  | Kinetic temperature | `bridge.obs[OBS.T]` | the Observables temperature of the newest Snapshot |
  | fs per Kernel_Frame | `FS_PER_FRAME` = 1.5 (`sandboxFieldUnits.js`) | `N_SUB` × `DT` = 6 × 0.25 fs |

**Face (`src/sim/sceneReadout.js`, new, pure; Req 53.2–53.9, 53.24; Property 63).** `readoutFace(input)` takes `{ bathK, gamma, speed, auto, ceiling, stepsPerSec, renderFps, kineticK, paused, reason, mode }` and gives `{ lines, label }`, in 11 px JetBrains Mono like the Rate_HUD. `bathK` is `SimState.kernelBathTemp`; a non-finite `bathK` shows "Bath –".

| State | Lines |
|---|---|
| collapsed | "Bath 298 K" and "Speed 1× · 90 fs/s". With Auto_Speed: "Speed Auto ×0.7 · 63 fs/s". Paused: "Speed 1× · paused". Thermostat off: "Bath 298 K · thermostat off". During methane_burn_3d's thermal pulse: "Bath 3000 K", the value the Snapshot carries. Before a Snapshot carries the bath: "Bath –" |
| expanded | adds "Kinetic 301 K", "Ceiling 1× · 42 steps/s", "Sim time 63 fs/s · 1.1 fs per frame", and §47's reason line, for example "Lowered: render 48 of 60 fps" |

- *Sim time.* S × 1.5 fs per second, in fs/s below 1000 and in ps/s from 1000 with two significant figures ("1.8 ps/s"). Per rendered frame it is S × 1.5 / R fs, shown only while R > 0.
- *Speed.* `speedLabel` from `simSpeed.js` (§46): "1×", "0.35×", or "max". With Auto_Speed: "Auto ×0.7" or "Auto max".
- *Name.* The face's accessible name reads the values in words (Req 53.20).

**Bath from the kernel (decision made by the maintainer, 2026-12-17; Req 53.2, 53.23–53.25, 54.27).** The Scene_Readout and the Scene_Panel's `#labelTemp` show the kernel's actual bath target, read from the Snapshot. This replaces the page-side model of this section's first version (`sceneBath.js` with `bathShown`, which followed the scene's `thermal_pulse` window on the page) and its open choice. That model is not built.
- *Why.* The page model was already wrong in methane_burn_3d and peroxide_decomp, and it would have to repeat the kernel's pulse schedule: the start frame, the restart rule, the restore temperature, and a `bath` Command ending the pulse. The maintainer chose the read-only kernel getter. The rejected alternative was a worker-side mirror, which would still have to model that schedule.
- *Owner.* subatomic-expansion owns the export and the Snapshot layout. Its task 15.23 adds them (its Requirement 63, design Component 33). This spec reads the mirror only and still edits no Physics_Kernel file.
- *Interface* (from subatomic-expansion Component 33):

  | Part | Name | Unit and absent value |
  |---|---|---|
  | Wasm export | `wasm_get_bath_temp() -> f64`, returning `State.bath_temp` | K |
  | Snapshot field | `H.BATH_T`, index 24 of the 25-float header, layout version 3 | K; NaN when the vendored Wasm_Build has no getter |
  | Decoded field | `snap.bathTemp` | K; NaN for a version-1 or version-2 Snapshot |
  | Page mirror | `SimState.kernelBathTemp`, written by `wasmBridgeMirror.js::mirrorScalars` | K; NaN until the first version-3 Snapshot |

- *Values it gives.* methane_burn_3d shows 1500 K, then 3000 K through its pulse, then 1500 K. peroxide_decomp shows 220 K. After a `bath` Command it shows the Command's temperature, from the next Snapshot on.
- *Readout (Req 53.2, 53.23–53.25).* `bathK` is `SimState.kernelBathTemp`. The face no longer marks a pulse with "· pulse", because the page would need the pulse model again to know that one is running.
- *Bath label (Req 54.27, task 45.2).* `uiReadouts.js::updateThermalBathUI` writes `#labelTemp` and the thermal domain line from `SimState.kernelBathTemp` when it is finite, and from `SimState.targetBathTemp` otherwise. On a slider move, the label shows the slider's value at once, and the next Snapshot confirms it. A Snapshot hook re-runs `updateThermalBathUI` when the mirrored value changes, so the label follows a pulse. `#sliderTemp` keeps the Bath_Temperature control's value, and Heat and Cool keep stepping from `SimState.targetBathTemp`.
- *peroxide_decomp at load.* `experimentSync.js::syncSceneState` loses its `thermal` branch, which moved `SimState.targetBathTemp` and `#sliderTemp` to the ignition's 450 K without sending a `bath` Command. The slider then agrees with the kernel's 220 K, and a Heat press steps from 220 K. Whether peroxide_decomp should run at 450 K is a question for the Scene_Catalog in `scenes.rs`, outside this spec; this display shows what the kernel does.
- *Dependency.* Task 45 confirms that subatomic-expansion task 15.23 has landed before it starts: the vendored Wasm_Build exports `wasm_get_bath_temp`, `simProtocolLayout.js` has `H.BATH_T` with `VERSION` 3, and `SimState.kernelBathTemp` is mirrored. If it has not landed, task 45 stops and asks.

**Readout_Slots and the layout (`src/sim/sceneReadoutLayout.js`, new, pure; Req 53.14–53.17; Property 64).**
- *Anchor.* `scaleBarSlot(persp, w, h)`, exported from `renderScaleBar.js`, is the Scale_Bar's box at its widest, 134 × 35 px. The readout anchors on this box, not the drawn one, so it does not move as the user zooms.
- *Beside:* left = bar.x + 134 + 8, bottom 70 px, level with the bar's bottom. *Above:* left = bar.x, bottom = 70 + 35 + 8 px.
- *Sizes.* Collapsed: 44 px tall (two lines and padding), as wide as its text plus a 44 px expand button. Expanded: up to six lines, about 104 px tall. The chip: 44 × 44 px.
- *Choice.* `readoutSlot({ w, h, persp, mode, sizes, obstacles })` tries the persisted mode, then collapsed, then the chip, each in Beside and then Above. It takes the first box that lies 8 px inside the canvas and clear of every Readout_Obstacle grown by 4 px, and returns `{ slot, mode, box }`, or `{ mode: 'hidden' }`.
- *Obstacles,* read when the layout runs: `gizmoBox` in 3D, the Scale_Bar's widest box, and the `getBoundingClientRect` of `<sim-hud>`, the Toolbar's bar or Toolbar_Handle, `#modeChip`, and `focal-depth-gauge`. While the Cloud_Chamber_View is in effect, the chamber legend's box is added; `rendererTracksLegend.js` exports it.
- *When.* On a resize, `VIEW_EVENT`, the Toolbar's move, hide, and show, `palettechange` and a Tool change (the Mode_Chip), and a Cloud_Chamber_View toggle, not every frame.

**Expected placement.** Estimated from the sizes above; task 45.2 measures it and records it here (Req 53.22).

| Viewport | 2D view | 3D view |
|---|---|---|
| 390 × 844 | Collapsed Beside at x 156, about 220 of the 226 px there. Expanded Above. With the Chamber view on, the legend blocks Beside, so Above | Beside leaves 154 px, so both states go Above, at x 86 |
| 768 × 1024 | Beside, both states | Beside, both states |
| 1024 × 768 | Beside, both states | Beside, both states |
| 1280 × 800 | Beside, both states | Beside, both states |

The Rate_HUD's band, 8–28 px above the bottom, lies under both slots at every width.

**Component (`src/components/molecules/scene-readout/`, new).** `<scene-readout>` (hybrids, light DOM like `<sim-hud>`) is mounted by `mountHud` after `<sim-hud>`.
- It is a `role="group"` named "Scene readout", holding the face button, which opens the Scene_Panel through `openScenePanel()` (§46), and the 44 px expand toggle with `aria-expanded`.
- It refreshes every 250 ms from `SimState` (the bath from `SimState.kernelBathTemp`), `bridge.rates`, `bridge.obs`, and `simSpeed.js` (Req 53.18), and sends nothing (Req 53.19).
- `ui.scene.readout` persists its state (Data Models).
- `#speedBadge` and its loop code in `sandbox-view.js` are removed (Req 53.21).

**Decisions, each with its alternative.**
- The collapsed face gives the simulated time per second, and the expanded face adds it per rendered frame, because the per-second value does not jitter with the render rate. The alternative leads with the value per frame.
- A DOM readout placed from the canvas geometry, because it is a 44 px control with an accessible name. The alternative draws the values into the Scale_Bar's box on the canvas and makes the box a hit area.
- Collapsed on a first load. The alternative starts expanded on a fine pointer.

### 46. Scene_Panel (tablet round 3 additions, task 43; Req 54)

**Findings from the code (2026-12-17).**
- *Two copies of some controls in the Developer_Drawer.*
  - `<physics-controls>` (`physicsControlsTemplate.js`) has Preset; Sim speed (`SPEEDS`: 0.25, 0.5, 1, 2, 4, 8, 16, max) with the "sim N steps/s · render M fps" rates; View (the 2D/3D select, which task 38.3 removes) and Locality; Bath T (linear, 0–5000 K); Friction γ (linear, 0–1 fs⁻¹); Volume; Plane alignment; and Step.
  - The "Bath & forces" section of `src/index.html` has Thermal Bath (`#sliderTemp`, log scale 0.5–8000 K, with `#labelTemp`), Bond Force (`#sliderMorseScale`), Friction γ (`#sliderGamma`, log scale 0.001–0.6 fs⁻¹, with `#labelGamma`), Launch Max (`#sliderLaunchEnergy`), the presets (`.temp-jump-btn`: 0, 77, 298, 2200, and 6500 K), Tunnel H⁺ (`#btnProtonTransfer`), and the thermal domain line (`#thermalDomainBadge`, `#thermalDomainDesc`, `#thermalDomainWiki`).
  - The "Quark & nucleon view" section holds `#chkSubatomic`.
- *Bindings by id.* `sandboxEventsControls.js` binds `#sliderTemp` and the presets, and `heatShock` and `coolBath` (the Scene group's Heat and Cool) write `#sliderTemp`. `sandboxFieldSliders.js` binds `#sliderGamma`. `experimentSync.js` and `uiReadouts.js::updateThermalBathUI` write the slider, the label, and the domain line. `sandboxSubatomicToggle.js` binds `#chkSubatomic`.
- *Thermostat.* The O step uses c₁ = exp(−γ·DT) and c₂ = √(1 − c₁²) (`bonds.rs::set_gamma`). At γ = 0, c₁ = 1 and c₂ = 0: no friction and no noise, so the run conserves energy. No on/off control exists. γ = 0 is reachable only through `<physics-controls>`' linear range, since `#sliderGamma`'s lowest stop is 0.001. The path is the `gamma` Command (`wasmSetGamma`).
- *Facts.*
  - The scene id is `loadedSceneId()`, its Layman_Title is the Experiment_Catalog's `layman`, and the preset is `wasmStatus().config`.
  - The layout seed is known only when the page overrides it (`_lastLoad.seed`, like `qas_sim --seed`). The scene meta (`wasm_get_scene_meta`) has no seed, and scenes with explicit atoms have none.
  - The box is the Snapshot's (`SimState.domainW`, `domainH`, `domainDepth`). Periodicity follows `integrator.rs::apply_boundary`: x and y always wrap, and z wraps when the depth is above 0. `k_iso` comes from the meta; water_sphere has 5 × 10⁻⁵ kJ/mol/pm², a pull toward the centre.
- *Panels.* The default panels are declared in `src/index.html` and persist `ui.panel.<id>`. `loadPanel` closes a panel only for a stored `closed: true`, and `savePanel` writes `closed` only while it is set. The Radiation_Analysis is added on open, removed on close, and closed on every load.

**A Floating_Panel or a fixed fixture (decision, Req 54.26).** The maintainer offered both: "some kind of panel (or permanent UI fixture with collapsed mode?)". This design gives each a role. The Scene_Readout (§45) is the permanent fixture with a collapsed mode. The controls go in a Floating_Panel, which already has the bar, window, and docked states, dragging, Hide_All, the Panels_Menu, persistence, and the 40 % height cap with scrolling. A fixed fixture holding the controls would take the bottom-left corner that a 390 px or 768 px portrait screen needs for the scene. The alternative is a collapsible fixed fixture: the Scene_Readout's expanded state grows in place into the controls.

**Declared closed in `src/index.html` (decision).** The Scene_Panel is declared with the moved controls inside it, so their ids and bindings survive the move.
- It starts closed through a declared `closed` default. `loadPanel` uses the declared value only when no record is stored, so a stored record without `closed` stays open (Property 70).
- The Panels_Menu lists it like the other panels, so its `panes` item shows while the Scene_Panel is closed, a first load included. `panes` is an App group member, so the row does not change.
- The alternative adds the panel on open, as the Radiation_Analysis does. That keeps `panes` hidden on a first load, but the moved controls would need new bindings, and the panel would not come back open after a reload.

**Markup.** `<floating-panel id="panelScene" panel-id="scene" label="Scene" icon="scene-panel" closable closed state="window" x="8" y="66" style="--fp-width: 22rem" reopen-hint="the Scene readout or the toolbar's Scene group">`, after `#panelEnergy`. Its `bar` summary, `#sceneSummary`, holds the Scene_Readout's collapsed text (Req 54.20). Its detail, in order:

| Section | Content | Ids (moved ones keep theirs) |
|---|---|---|
| Facts | the Scene_Facts as a `<dl>` | `#sceneFacts` (new) |
| Temperature | the Thermal Bath slider and label, the five presets, and the thermal domain line | `#sliderTemp`, `#labelTemp`, `.temp-jump-btn`, `#thermalDomainBadge`, `#thermalDomainDesc`, `#thermalDomainWiki` (moved) |
| Thermostat | the switch "Thermostat (Langevin friction)", then the γ slider and label | `#chkThermostat` (new); `#sliderGamma`, `#labelGamma` (moved) |
| Speed | the Speed_Ceiling choice as two rows of four 44 px radios, the Auto_Speed switch (§47), the governed-speed line with its reason, and the time-scale line | `#sceneSpeed` (new) |
| Decay speed | a `mountDecaySpeed` mount, which hides itself while the layer is off | `#sceneDecaySpeed` (new) |
| Subatomic layer | the "Subatomic layer (this scene)" box (Req 54.16) | `#chkSubatomic` (moved) |
| Actions | "Reset scene" | `#btnSceneReset` (new) |

- *Thermostat switch (Req 54.9–54.11).* Turning it off keeps γ (`SimState.gamma`) and sends `wasmSetGamma(0)`, and `#labelGamma` reads "off". Turning it on sends the kept γ, or 0.05 fs⁻¹ when none above 0 was kept. Moving `#sliderGamma` turns it on, since the slider's lowest stop is 0.001. A scene load sets the switch from the scene's γ, which is above 0 in every catalog scene.
- *Bath label (Req 54.27).* `#labelTemp` and the thermal domain line show the kernel's bath from `SimState.kernelBathTemp`, as §45 "Bath from the kernel" describes. Task 45.2 wires it, because it needs subatomic-expansion task 15.23, so task 43 has no dependency on that spec's group 15.
- *Speed (Req 54.12, 54.13).* `src/sim/simSpeed.js` (new) holds `SPEEDS` and `speedLabel`, moved from `physicsControlsRun.js`, and the Speed_Ceiling: `ceiling()`, `setCeiling(m)`, and a `SPEED_EVENT`. With Auto_Speed off, `setCeiling` sends `wasmSetSpeed(m)`; task 44.2 puts the governor behind it. The ceiling is not persisted, so each load starts at 1×, as the worker does.
- *Time scale (Req 54.14).* "1 s here = 90 fs simulated, slowed ×1.1×10¹³", from S × 1.5 fs and 10¹⁵ / (S × 1.5). This is the glossary's Time_Scale, measured. `SimState.timeScale` is not shown: it is a legacy page factor that stays at 1 and only scales the Finger_Speed_Map (§47).
- *Facts (`src/sim/sceneFacts.js`, new, pure; Req 54.17, 54.18).* For example:
  - "Scene: A bigger hydrogen–oxygen explosion (knallgas_3d)";
  - "Preset: …", from `wasmStatus().config`;
  - "Layout seed: catalog", or the override's number;
  - "Box: 2400 × 2400 × 2400 pm, periodic in x, y, and z", or "periodic in x and y" at depth 0, with ", pulled to the centre (k 5×10⁻⁵ kJ/mol/pm²)" where `k_iso` is above 0.

  `experiments.js` gains `loadedSceneSeed()` beside `loadedSceneId()`. The facts render on `preset-loaded` and then every 250 ms while the panel shows, so a volume change shows within 250 ms.
- *Reset (Req 54.19).* `#btnSceneReset` runs `resetExperiment()`, as the Toolbar's Reset does.

**Openers (Req 54.4–54.7).** `sandboxScenePanel.js` (new) exports `openScenePanel()` and `closeScenePanel()`.
- *Open.* `reopenPanel` as a `window` when the panel is closed, `releasePanel` when a Hide_All is in effect, then focus on the Panel_Header.
- *Close.* `closePanel`, which persists `closed`.
- *Who opens it.* The Scene_Readout's face; the Scene group's new first member `scenePanel`; and the two drawer pointers. `scenePanel` is a toggle in `src/utils/toolbarScene.js` (new), with the icon key `scene-panel` (Lucide `sliders-vertical`), the Toolbar_Label "Panel", and the name "Scene panel: bath, thermostat, speed, and the scene's facts". It is pressed while the ToolbarView's `scenePanelOpen` is on. Its key is `scenePanel` because `scene` is the group's own key in the Group_Layout.

**Developer_Drawer after the move (Req 54.22–54.24).**
- "Bath & forces" keeps Bond Force, Launch Max, and Tunnel H⁺, under the summary "Forces & launch". "Quark & nucleon view" keeps its views.
- Each gets the pointer "Moved to the Scene panel: bath temperature, thermostat, sim speed, decay speed, and the subatomic layer", with a 44 px "Open Scene panel" button. The button closes the drawer, which draws over the panel layer, and opens the panel.
- `<physics-controls>` keeps Preset, Locality, Volume, Plane alignment, and Step. It drops the Sim speed row with its rates (the Rate_HUD shows them), the Bath T row, and the Friction γ row, with the handlers and actions only they used.

**Group_Layout effect.** The Scene group grows to 7 members. In the §39 estimate, 1280 × 800 fits about 24 entries and the expanded Scene group would need 25, so the Scene group may stay a Group_Button at 1280 px. Task 43.2 measures it. The alternative drops Heat and Cool from the Scene group, since the Scene_Panel holds the bath, which keeps Scene at 5 members.

**Coordination with subatomic-expansion.** Its Requirement 43.8 names the Inspector's toggle and the drawer's switch as the ways to turn the layer on; after task 43.1 the drawer's switch is the Scene_Panel's box. Its `DECAY_OFF_WHY` names the Inspector's switch from task 39.3. Its Decay_Speed_Control gets a third mount, which shares the one state by design.

### 47. Auto_Speed governor (tablet round 3 additions, task 44; Req 55, 56)

**How the speed works today (findings, 2026-12-17).**
- *Path.* `wasmSetSpeed(mult)` (`wasmBridgeCommands.js`) → `simClient.setSpeed` → the `speed` Command `{ value }`, with `null` for max → `simCoreControlCmds.js` sets `st.speed`, Infinity for `null`. The only control is `<physics-controls>`' Sim speed select. The speed is not persisted, so each load runs at 1×.
- *Loop (`simWorkerLoop.js`).* The rate is r = speed × slowmo × `BASE_RATE` (60) steps per second. The worker steps in slices of at most 8 ms and at most ⌈r / 30⌉ steps, counting the steps it owes since the run (re)started. When it falls more than 1 s behind, it drops the debt (`resetRate`) instead of catching up. When it is ahead, it waits 1–50 ms. At max (r = Infinity) it steps through every slice and yields with a zero-delay message. A speed or pause change restarts the count. The worker never waits on the renderer.
- *Read back.* Every Snapshot carries `H.SPEED` (−1 for max) and `H.STEPS_PER_SEC` (a 500 ms window, 0 while paused). `wasmBridgeMirror.js` mirrors them as `SimState.simSpeed` and `SimState.simStepsPerSec`.
- *`slowmo`.* It multiplies the rate (`wasmSetSlowmo`), but no caller sends it. The Slingshot aim pauses instead: `sandboxFieldAimTime.js` saves `SimState.simSpeed` and the pause, and sends both back on release.
- *Log.* The `speed` Command enters the worker's event log like any Command (`simCore.js`, at most `MAX_LOG` = 20 000 entries per scene). It has no Commands_File entry, because it changes wall time only. The CLI and the Parity_Harness step frames.
- *Timestep.* `DT` = 0.25 fs and `N_SUB` = 6 are compile-time constants (`types.rs`). The thermostat's c₁ = exp(−γ·DT) is computed from DT, and the Charge_Model solves once per frame (interval `N_SUB`). A Kernel_Frame is 1.5 fs (`FS_PER_FRAME`), so 1× is 90 fs of simulated time per wall second.
- *Render rate.* `noteRenderFrame` counts drawn frames in 500 ms windows (`bridge.rates.renderFps`, `SimState.renderFps`). The page has no estimate of the display's refresh rate.
- *`SimState.timeScale`.* A 0–1 slow-motion factor left from the main-thread engine. Nothing sets it below 1. It scales the Finger_Speed_Map (`SIM_FS_PER_S` × timeScale, the 1× rate) and drives the hidden `#speedBadge`. The Finger_Speed_Map ignores the Sim_Speed, so at 4× a flick injects the same velocity as at 1×.
- *The rule Auto_Speed refines.* "A slow render frame drops Snapshots and never lowers kernel steps per second", checked by Requirement 18.4's isolation row: a 50 ms busy-wait in every render callback, with |Δ steps/s| ≤ 5 %.

**What Auto_Speed changes, and why not the timestep (Req 56.1, 56.11).** Auto_Speed changes how many Kernel_Frames run per wall-clock second, through the `speed` Command. Every frame is still 6 BAOAB substeps of 0.25 fs, with the same forces, the same thermostat noise (keyed by the frame counter), and Commands applied at frame boundaries. So a session of frame-stamped Commands reaches the same state at every frame at any speed (Property 69), and the CLI, which steps frames, replays it.

The maintainer's words, "force the sim time step distance", could also mean varying the timestep itself. The design rejects that for four reasons:
1. *Trajectories.* A different dt gives a different floating-point sequence from the first step. No frame would match a recorded one, so the Golden_Test (`legacy-40a8639`), the Start_Hash_Test cells, and the parity cells would all differ.
2. *Replay.* The dt schedule would follow the page's render rate, a wall-clock signal that no Commands_File records, so the CLI could not replay a session.
3. *Validated results.* The realism gates, the thermostat statistics (c₁ = exp(−γ·dt)), the per-frame Charge_Model interval, and the Force_Hand stability bound (ω·DT ≲ 0.1, §18) were validated at 0.25 fs.
4. *Stability.* 0.25 fs gives about 36 steps per O–H stretch period (about 9 fs). A larger dt breaks energy conservation for the fastest bonds, and a smaller one costs more work per simulated fs.

"Slowing down the sim more to do less per sim frame" therefore becomes fewer Kernel_Frames per rendered frame. At 0.5× the worker runs 30 frames a second, half the work per rendered frame, and each frame is unchanged.

**Why lowering the speed helps, and when it does not.** The worker and the page share the device's cores, memory bandwidth, and thermal budget. At max, or while it is behind, the worker never waits and publishes a Snapshot after every slice. A lower speed lets it wait between slices, which frees time for the main thread on a tablet. When the render is slow for its own reasons, lowering the speed does not help: `water_liquid`'s 400 atoms render at about 30 fps at any speed, and the perf harness's busy-wait holds the render under 20 fps. The Render_Bound latch detects this and stops lowering.

**Signals.** One Governor_Window closes with each 500 ms window of `noteRenderFrame`:
- R, the render fps of the window;
- D, the Display_Rate;
- S, `SimState.simStepsPerSec` from the newest Snapshot, and whether the window brought a new Snapshot (the Snapshot `seq` changed);
- Q = 60 × the Governed_Speed, the steps per second asked for (Infinity at max);
- frozen: `SimState.paused`, `isAimPaused()`, or `document.visibilityState === 'hidden'`.

**Display_Rate (`src/sim/displayRate.js`, new, pure; Req 55.24, 55.25; Property 68).** For each window, take the median frame interval m. When at least half the intervals lie within ±15 % of m, the window's estimate is 1000 / m, snapped to the nearest of 50, 60, 75, 90, 100, 120, 144, 165, and 240 Hz when within 4 %. D is the largest estimate since the last restart, and at least 60. A window with many dropped frames therefore keeps the earlier, higher estimate. A resize or a page becoming visible restarts it, which covers a move to another monitor and a power-saving change. `noteRenderFrame` keeps the window's intervals in a fixed ring, so nothing is allocated per frame.

**Thresholds (defaults to confirm; Req 55.28).**

| Name | Value | Why |
|---|---|---|
| Render_Lag | R < 0.85 D (51 fps at 60 Hz) | Below the 57 fps pass rule of the 200-atom budget, with room for a 500 ms window's ±2 fps jitter |
| Worker_Lag | S < 0.90 Q, at a finite Q only | The worker drops a debt older than 1 s, so S stays below Q while it is behind. 10 % covers one step of window jitter at 0.25× (15 steps/s) |
| Headroom | R ≥ 0.95 D and, at a finite Q, S ≥ 0.97 Q | The budget's 57 fps. The bands between lag and Headroom, 10 points for the render and 7 for the worker, are the hysteresis |
| Down dwell | 3 counted windows (1.5 s) | Quick relief, but longer than one bad window |
| Up dwell | 10 counted windows (5 s) | Rare probes. The asymmetry stops a sawtooth |
| Warm-up | the 2 windows (1 s) after a speed change, the end of a pause, an aim, or a hidden page, and a Governor_Reset | The worker restarts its count and its 500 ms window after a change, so the next window straddles two speeds |
| Probe window | 10 s | A raise lowered within it marks its level failed |
| No-effect margin | 3 % of D (1.8 fps at 60 Hz) | Above the noise of a three-window mean |
| Speed_Floor | 0.25× (15 steps/s, 22.5 fs/s) | The lowest drawer speed today, at which motion is still visible |
| Speed_Ladder | 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, max | Steps of about √2, a 29 % change in work. The drawer's `SPEEDS` are every second level |
| Command spacing | at least 1.5 s between governor `speed` Commands | Follows from the down dwell. It bounds the event log's use to 2400 entries an hour |

**Control loop (`src/sim/autoSpeed.js`, new, pure).** `governStep(state, window)` returns `{ state, send, reason }`, where `send` is the Governed_Speed to send, or null. The state is listed under Data Models.

```mermaid
stateDiagram-v2
  [*] --> Counting : Auto_Speed on (start at the ceiling)
  Counting --> Counting : band window (both counts restart)
  Counting --> Lowered : 3 lag windows (one level down; from max, to the ladder level under 0.9·S/60)
  Counting --> Raised : 10 Headroom windows (one level up, not to a Failed_Level, not above the ceiling)
  Lowered --> Checking : lowered for Render_Lag
  Lowered --> WarmUp : lowered for Worker_Lag
  Checking --> Bound : mean render rate rose by under 3 % of D (back to the level before; latch set)
  Checking --> Counting : it rose by at least 3 % of D
  Raised --> WarmUp
  WarmUp --> Counting : 2 windows
  Bound --> Counting : Render_Lag no longer lowers
  Counting --> Frozen : paused, aiming, or hidden
  Frozen --> WarmUp : resumed
```

1. *Frozen or warming up.* A frozen window, a window in the warm-up, or a window with no new Snapshot changes nothing but the warm-up count, and resets both dwell counts (Req 55.17–55.19).
2. *Classify.* Lag is Worker_Lag, or Render_Lag while the Render_Bound latch is clear. Otherwise the window is Headroom or in the band.
3. *Count.* A lag window adds to the down count and clears the up count. A Headroom window does the reverse. A band window clears both (Req 55.13).
4. *Lower* at a down count of 3 (Req 55.10, 55.11). From a finite level, one level down, never below the floor. From max, to the highest ladder level at or below 0.9 × S / 60. If the level left had been raised to within 10 s, it becomes a Failed_Level (Req 55.14). A lowering for Render_Lag alone opens the no-effect check, holding the mean R of the last three windows.
5. *Check* (Req 55.15). Three counted windows after a Render_Lag lowering, if their mean R rose by less than 3 % of D, the governor goes back to the level before and sets the Render_Bound latch.
6. *Raise* at an up count of 10 (Req 55.12). One level up, unless the next level is above the ceiling or failed. The raise time is kept for step 4.
7. Every change sets `send`, the reason, and a 2-window warm-up (Req 55.18, 55.22).

User actions act at once and do not count toward the spacing (Req 55.6–55.8). Turning Auto_Speed on starts at the ceiling with a Governor_Reset. Turning it off sends the ceiling. A new ceiling below the Governed_Speed clamps it to the ceiling, and any ceiling change is a Governor_Reset.

**Bound on changes (Property 67).** Under a stationary load the level changes a bounded number of times and then holds:
- each level is left at most once by a lowering that does not undo a raise of the last 10 s;
- each level fails at most once, which costs one raise and one lowering;
- the Render_Bound latch costs one lowering and one return.

That gives at most 3 × 14 + 2 = 44 changes on the 14-level ladder. In practice it settles within a few.

**Wiring (`src/pages/sandbox/sandboxAutoSpeed.js`, new; task 44.2).**
- It takes each window from `noteRenderFrame`'s hook and sends with `wasmSetSpeed`. The Governed_Speed comes back in the next Snapshot's `H.SPEED`, and the Scene_Readout reads it there (Req 55.26).
- Governor_Resets come from `preset-loaded` and a client epoch change (a load, reset, or clear), `SPEED_EVENT` (a ceiling change), the Auto_Speed switch, `VIEW_EVENT` (projection and Cloud_Mode), a renderer-kind change (`splatStatus`), a canvas resize, and an atom count 10 % away from the count at the last reset.
- The Auto_Speed switch is `#chkAutoSpeed` in the Scene_Panel's Speed section, named "Auto speed: slows how fast simulated time runs when the screen cannot keep up; each step's physics is unchanged" (Req 55.27).
- The governed line reads, for example, "Auto ×0.7 of 1× · lowered: render 48 of 60 fps", "lowered: the simulation ran 40 of 60 steps/s", "held: 1.4× did not keep up", or "render-bound: slowing did not help" (Req 55.21).
- The Slingshot aim needs no change. `pauseForAim` saves `SimState.simSpeed`, which is the Governed_Speed, and `restoreAfterAim` sends it back. The governor is frozen meanwhile and warms up after.
- The Finger_Speed_Map is unchanged, at the 1× rate (Req 56.6). A gesture injects the same velocity at any Governed_Speed, as it does today at any chosen speed, so below 1× a thrown atom moves slower on screen than the finger did. The alternative scales the map by S × 1.5 fs, which changes Requirement 11 and the energy a swipe injects, so it is not done here.
- subatomic-expansion's Auto_Clock is unaffected: its reads are timed in wall time, and its `decayScale` Commands are frame-stamped.

**Default: on (decision, Req 55.2).** Auto_Speed is on by default because:
- at the default 1× ceiling it can only slow the simulation;
- it acts only after 1.5 s of lag, and the Render_Bound latch stops it where slowing does not help;
- the Scene_Readout says when it acts;
- it is the maintainer's stated approach to performance.

The alternative is off by default, as an opt-in in the Scene_Panel, which keeps "the speed you choose is the speed you get" literal. Either way the perf harness turns Auto_Speed off for the isolation row (Req 56.9).

**Performance harness (task 44.3; Req 56.8–56.10).** `scripts/perf/simFps.js` seeds `ui.scene` with `{ auto: false }` before it loads the page for the existing rows. A new `scripts/perf/perfAutoSpeed.js` adds two rows, listed with their pass rules under Performance budgets. It reads the speed changes from the page's governor log.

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
| `ui.toolbar` | `{ x, y, autohide, labels?, groupMode? }` | Toolbar position, autohide flag, and the Toolbar_Label visibility (task 29.1, Req 38.2; absent means the coarse-pointer default of §31). From task 38, `groupMode` is the Group_Mode, `'auto'` (Auto_Expand) or `'compact'`, written only once the user sets it; absent or unknown restores `'auto'` with the rest of the record kept (Req 45.24, 45.25, Property 62). The open Group_Tray is not stored (Req 45.27) |
| `ui.panel.<id>` | `{ x, y, state, dock?, h?, closed? }` | each Floating_Panel's position, Panel_State (`bar`, `window`, or `docked`), dock side (`left` or `right`, set while `docked`), window height in CSS px (only with the optional resize grip), and the `closed` flag (task 29.3, Req 40.4; a closed panel stays hidden until the Panels_Menu reopens it) |
| `ui.palette` | `{ recent: string[] }` | the Element_Palette's most-recently-placed elements, newest first, deduped and capped (task 30, Req 37.2) |
| `ui.tool` | `string` | last active Tool: `tweezer`, `afm`, `hand` (task 19.17), `slingshot` (task 19.3), `explore` (task 29.1), or `place` / `erase` (task 30). Absent on first load, when the active Tool is the Device_Default_Tool (§19): `slingshot` for a fine Primary_Pointer, `hand` for a coarse one. A set value overrides the device default (Req 28.6). |
| `ui.view` | `{ mode, locality, zoom, panX, panY, slabDepth, slabThickness, cloudMode, lobeStyle, orbitalColour }`, plus subatomic-expansion's `cloudChamber`, `photonRays`, and `raySquiggle` | From task 40, `orbitalColour` is the Orbital_Colour, `'element'` (the default) or `'phase'`; an unknown stored value restores the default with the rest of the record kept (`orbitalColourOf`, Req 47.14, 47.15, Property 62). From task 38.3 the View group's Projection_Toggle writes `mode`, which the drawer select wrote before. Camera/view, written on the slow tick when changed (so the camera gestures, the wheel, the focal-depth gauge, and the drawer's view controls are all saved); the slab is clamped to each scene's box when drawn. `cloudMode` is the Cloud_Mode (`density`/`orbitals`/`combined`, default `combined`, task 23.5); `lobeStyle` is the Lobe_Style (`faithful`/`textbook`, default `faithful`, task 25). Both sanitise an unknown stored value back to the default on read (`cloudModeOf`, `lobeStyleOf`). From task 28.4, `zoom` is relative to the Zoom_Fit (1 is the Zoom_Fit, §29): a restored zoom below 1 restores as 1 and a restored pan is clamped to the soft pan limit (Req 36.16). A record saved before task 28.4 held a zoom relative to the old 0.92 fill, so the same stored value draws about 12 % further out once (0.806 / 0.92 of the old scale in 2D); the clamp still keeps it at or inside the fit |
| `ui.audio` | `{ master, pad, formed, broken, clicks, strum, cue, noise, tool, scale, key, tempCoupling, preset, arm }` | Audio_Mixer state (task 17.5; per-Mixer_Channel from task 26.6; the `tool` channel and `arm` from task 32; no species channel, since the per-species voices are folded into the pad at 26.2), written on every mixer change: the master level (default 0.8) and the per-channel levels (defaults pad 0.25, formed 0.7, broken 0.7, clicks 0.5, strum 1.3, cue 0.6, noise 0.0, tool 0.5), each clamped on read to its channel ceiling (+6 dB above its default; 1.0 for the noise channel); the Consonance_Scale (`pentatonic`, `minorPentatonic`, `major`, `minor`, `dorian`, `lydian`; default `pentatonic`) and its key (`C` … `B`; default `C`); the Temperature_Coupling on/off (default on); the Calm_Preset flag (default off; on selects `CALM_CURVE` and the per-channel Calm caps); and the **Audio_Arm** flag (default off; task 32, Req 42.2, 42.5): true once the user enabled audio, so a later load arms audio and the first user gesture starts it with the Soft_Start. A pre-26.6 four-fader record `{ master, ambience, events, collisions }` migrates on read to the channels (ambience→pad, events→formed, broken and strum, collisions→clicks, each scaled from its old default to the channel's; cue→its default; `tool`→its default), idempotently (`sanitizeAudioPrefs`, Property 38, extended by task 32). An unknown scale or key, a wrong kind, or an out-of-range level falls back to its default or is clamped. The master **enable**, the master **mute**, and the per-channel mutes are deliberately not stored: `arm` records the *preference*, while audio still makes no sound and creates no AudioContext until the first gesture, and is unmuted on every load (Req 17.4, 33.22, 33.23, 42.1, 42.4, 42.6) |
| `ui.scene` | `{ auto?, readout? }` | From the tablet round 3 additions (tasks 44.2, 45.2): `auto` is the Auto_Speed setting (default `true`) and `readout` the Scene_Readout state (`'collapsed'`, the default, or `'expanded'`), each written only once the user sets it; an unknown value restores its default with the other field kept (Property 70). The Speed_Ceiling is not stored, so each load starts at 1×. The Scene_Panel uses `ui.panel.scene`, whose declared `closed` default applies only when no record is stored (§46) |

The Hide_All_Toggle state is kept in memory for the session and is not persisted, so a reload always shows the panels.

The Element_Palette's armed element and charge (task 34, Req 43.4) are session state in `sandboxPalette.js`, as they were before: the element starts on the first `paletteOrder` entry built from `ui.palette`, and the charge starts at q = 0; neither is stored. The retired Spawn_Popover stored nothing, so no record migrates. The Centre_Place's pending points (§36) live only until the next drawn frame.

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

### Fit state (task 28.4, plan review; render state only)

| Field | Written by | Meaning |
|---|---|---|
| `SimState.pxPerPm` | `sandboxFieldFit.js` `refit`, `experimentSync.js` `syncSceneState` | the Zoom_Fit scale: px per pm at zoom 1 (previously the 0.92 fill, set once per scene load) |
| `SimState.fitRect` | `sandboxFieldFit.js` `refit` | `{ x, y, w, h }` in canvas px: the Fit_Rect; its centre is the projection centre of `viewTransform` |
| `view.zoom`, `view.panX`, `view.panY` | the Camera (§10, §29) | the zoom relative to the Zoom_Fit (at least 1 at rest) and the pan in pm from the box centred in the Fit_Rect |

None of these reaches the Sim_Worker; all are view state (Property 10).

### Experiment_Catalog additions (display only)

Each entry in `src/data/experimentCatalog*.js` gains:

| Field | Type | Meaning |
|---|---|---|
| `layman` | `string?` | Layman_Title; falls back to `name` when absent |
| `category` | `string` | Lab_Gallery group (for example `Combustion`, `Acids & bases`, `Dissolving`, `Gases`, `Reference`) |

These are presentation fields only and do not reach the Scene_Catalog or the Physics_Kernel.

### Boot state (task 36.1; page state only, not persisted)

| Field | Written by | Meaning |
|---|---|---|
| `stages[i].state` | `bootStages.js` `done`, `fail`, `tick` | `waiting`, `active`, `done`, or `failed` for each of `styles`, `app`, `worker`, `kernel`, `scene`, `frame`, in that order |
| `current` | `bootStages.js` | index of the first stage not done (6 once all are done); never decreases |
| `since` | `bootStages.js` | the time the current stage became current, the start of its Stage_Timeout |
| `failed` | `bootStages.js` `fail`, `tick` | `{ key, cause }` of the first failure, `cause` being `timeout` or an error message; null otherwise; terminal |
| `ready` | `bootStages.js` | true from the accepted `frame` report on; never true when `failed` is set |
| `<html data-ready>` | `sandboxBoot.js` | Page_Ready: set once, in the same task as `ready` becomes true |
| `#appShell[aria-busy]` | `index.html`, `sandboxBoot.js` | `true` in the markup, `false` at Page_Ready |
| `qas:boot:<key>`, `qas:ready` | `sandboxBoot.js` | performance marks, timed from navigation start |

Nothing here reaches the Sim_Worker or local storage.

### Group_Layout and toolbar state (task 38; render state only)

| Field | Written by | Meaning |
|---|---|---|
| `GROUPS` | `toolbarGroups.js` (constant) | the eight Toolbar_Groups: `{ key, label, tint, icon, members }`, the Tool_Groups built from `CONTEXTS` |
| `EXPAND_ORDER`, `FOLD_ORDER`, `PINNED` | `toolbarGroups.js` (constants) | `pushpull build radiation scene view sound app`; `app sound view scene radiation`; `pause step` |
| `host.layout` | `appToolbarGroups.js` `fitGroups` | the Group_Layout `{ row, expanded, collapsed, folded, tray }` for the measured width, Group_Mode, and shown items |
| `host.openGroup` | `appToolbarActions.js` | the open Toolbar_Group's key, `menu` for the Menu_Group, or '' |
| `host.groupMode` | `loadToolbar`, the App group's toggle | `'auto'` or `'compact'`, persisted in `ui.toolbar` |
| ToolbarView `projection`, `lobeStyle`, `orbitalColour`, `subatomicOn` | the page, on `VIEW_EVENT` and on each Snapshot | the faces of the View and Radiation group controls (§40, §44) |
| ToolbarView `scenePanelOpen` | `sandboxScenePanel.js`, when the Scene_Panel opens or closes | the pressed face of the Scene group's `scenePanel` member (§46) |

None of these reaches the Sim_Worker. The `subatomic` toggle's press sends the existing `subatomic` Command, as the drawer box does.

### Z_Placement as the palette uses it (task 41.1)

| Field | Type | Meaning |
|---|---|---|
| `protons` | integer 1–118 | the element's Z, for every element outside the 16 Element_Table elements |
| `neutrons` | integer | `placementNeutrons(Z)`: the Placement_Default's N, or −1 (Natural_Mode) for the `abundant` rule; for an Edit_Undo re-add, the N of the erased atom's composition |
| `charge` | integer | the armed charge, q = 0, +1, or −1 |
| `x`, `y`, `z`, `vx`, `vy`, `vz`, `tEff` | numbers | as the existing addAtom sends them: the tapped point at the Focal_Slab depth, the scene's spawn velocity, the bath temperature |
| reply `{ slot, code }` | worker → page | the slot added, or a refusal code (3, 4, 6, 7, 8, 11, 12, 13, 14) shown as the palette's status line (§42) |

The Command, its frame-stamped log, and its Commands_File spelling are subatomic-expansion's (its Component 23). The 16 Element_Table elements keep the existing `addAtom { el, mass: defaultMass }`. The page's Edit_Undo record for a Z_Placement atom stores `protons` and `neutrons` from the atom's mirrored composition.

### Display charge (task 39.2; render state only)

| Field | Written by | Meaning |
|---|---|---|
| `q̃` | `splatChargeDisplay.js` `stepDisplay` | the smoothed partial charge, τ = 0.25 s of wall time, frozen while paused |
| `lo` | `stepDisplay` | the held lower state of the drawn pair, changed only when q̃ leaves [lo − h, lo + 1 + h], h = 0.1 e |
| `drawn` | `stepDisplay` | the drawn states with their renormalised weights; a state enters at weight 0.08 and leaves below 0.02 |

The state is keyed by atom id and Snapshot epoch, reset by a composition change, and never reaches the Sim_Worker.

### Element tones (task 40.1; derived, cached per Z)

| Field | Meaning |
|---|---|
| `tones[Z]` | `[light, dark]`, the Light_Tone and Dark_Tone of Z in sRGB 0–255 (§41) |
| `targets[Z]` | per tone, `RICH` and `POOR` moved to that tone's luminance, for the partial-charge tint |

Both are pure functions of the Element_Display_Record or page colour of Z, built on first use.

### Scene settings (`ui.scene`; tasks 44.2, 45.2)

| Field | Type | Default | Meaning |
|---|---|---|---|
| `auto` | boolean | `true` | Auto_Speed is on (§47) |
| `readout` | `'collapsed'` or `'expanded'` | `'collapsed'` | the Scene_Readout's state (§45) |

`src/utils/sceneState.js` (new) reads and writes the record through `uiPersist.js`. A field is written only once the user sets it, like `ui.toolbar.labels`. A missing or unknown value reads as its default, and the other fields are kept (Property 70). The Speed_Ceiling is not persisted. The Scene_Panel's own record is `ui.panel.scene`, the shape every Floating_Panel uses, with the declared `closed` default applying only when no record is stored (§46, Property 70).

### Auto_Speed state (task 44.1; page state only)

| Field | Meaning |
|---|---|
| `k`, `ceilingK` | the Governed_Speed's and the Speed_Ceiling's indices on the Speed_Ladder (13 is max) |
| `down`, `up` | the dwell counts of consecutive counted lag and Headroom windows |
| `warm` | counted windows still to skip (2 after a change, an unfreeze, or a Governor_Reset) |
| `failed` | the Failed_Levels, a set of ladder indices |
| `renderBound` | the Render_Bound latch |
| `check` | `{ fromK, before }` while a Render_Lag lowering's no-effect check runs: the level before it and the mean render rate of the three windows before it |
| `lastRaise` | `{ k, at }`: the level last raised to and when, for the 10 s probe window |
| `lastSendAt` | the time of the last governor `speed` Command, for the 1.5 s spacing |
| `reason` | `''`, `'render'`, `'worker'`, `'failed'`, or `'bound'`, shown by the Scene_Readout and the Scene_Panel |

Nothing here reaches the Sim_Worker except the `speed` Commands that `send` asks for.

### Display_Rate estimate (task 44.1; page state only)

| Field | Meaning |
|---|---|
| `hz` | the estimate: the largest snapped window estimate since the last restart, at least 60 |
| `ring` | the frame intervals of the current 500 ms window, a fixed-size `Float64Array` |

### Scene_Readout layout (task 45.1; render state only)

| Field | Meaning |
|---|---|
| `slot` | `'beside'`, `'above'`, or null |
| `mode` | `'collapsed'`, `'expanded'`, `'chip'`, or `'hidden'`; it differs from the persisted state only when that state does not fit |
| `box` | `{ x, y, w, h }` in CSS px from the canvas's top left |

### Kernel bath mirror (subatomic-expansion task 15.23; read by tasks 45.1 and 45.2)

| Field | Owner | Meaning |
|---|---|---|
| `H.BATH_T` | subatomic-expansion (`simProtocolLayout.js`) | Snapshot header index 24 of 25, layout version 3: the kernel's bath target `State.bath_temp` in K, NaN without the getter |
| `snap.bathTemp` | subatomic-expansion (`simProtocolDecode.js`) | the decoded value in K; NaN for a version-1 or version-2 Snapshot |
| `SimState.kernelBathTemp` | subatomic-expansion (`wasmBridgeMirror.js`, `SimState.js`) | the newest Snapshot's bath target in K, default NaN. This spec only reads it; it is not persisted |

`SimState.bathTemp` and `SimState.targetBathTemp` keep their meaning: the bath the page last sent or loaded, and the Bath_Temperature control's value.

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

### Property 31: The Element_Note is ordered by period and group

*For any* two elements, the Element_Note chromatic target of a later-period element is not higher than that of an earlier-period element, and within one period the chromatic target is non-decreasing from the leftmost group to the noble gas, which sits on that period's register home degree; since quantisation is non-decreasing (Property 28), the quantised Element_Notes preserve this order.

**Validates: Requirements 33.10, 33.11, 33.12**

### Property 32: The Isotope_Step keeps a heavier isotope lower

*For any* element and any two of its isotopes, the heavier isotope's Element_Note is at least one Consonance_Scale degree below the lighter isotope's, so a heavier isotope always sounds strictly lower even after quantisation.

**Validates: Requirements 33.15, 33.16**

### Property 33: The Element_Chord is the abundance-weighted top elements and is deterministic

*For any* Snapshot, the Element_Chord pad's notes are exactly the Element_Notes of the (at most four) most abundant elements present, weighted by their abundance and independent of the order the elements are summed, and rendering the same Snapshot sequence offline twice produces identical samples.

**Validates: Requirements 33.3, 33.7**

### Property 34: A collision click requires a Contact_Partner

*For any* two fragments across two Snapshots, a collision click sounds if and only if the fragments are within the Contact_Partner contact distance and their centre-of-mass velocities change with opposing impulses each at least the collision threshold, so a fragment whose velocity changes with no partner within the contact distance (a thermostat kick on an isolated atom, or a Trap's own pull) produces no click.

**Validates: Requirements 33.17, 33.18**

### Property 35: The bond-event position is the minimum-image midpoint

*For any* bonded pair and periodic box, the bond event's position is the minimum-image midpoint `a + mic(b − a, box)/2`, which lies within half a box length of each atom on every periodic axis, so a bond formed across the boundary sounds beside its atoms rather than from mid-box.

**Validates: Requirements 33.21**

### Property 36: The note and collision voice budgets are disjoint

*For any* set of note and collision events in one frame, the Audio_Engine sounds at most eight note voices and at most four collision voices, and admitting a note never evicts a sounding collision voice nor the reverse, so note voices never steal collision-click voices.

**Validates: Requirements 33.20**

### Property 37: A muted or zero Mixer_Channel is silent and the Calm_Preset never raises a channel

*For any* Mixer_Channel and any mixer state, a channel at zero level or muted contributes no signal to the master bus, the optional noise-texture channel is zero in the default mix (so the default graph builds no broadband-noise source), and turning the Calm_Preset on leaves every channel level at or below its pre-Calm value.

**Validates: Requirements 33.31, 33.32, 33.36**

### Property 38: The four-fader migration preserves the effective default mix

*For any* stored four-fader `ui.audio` record, migrating it to the per-Mixer_Channel record maps master→master, ambience→the pad channel (the per-species voices are folded into it), events→the formed, broken and strum channels, and collisions→the clicks channel, each channel taking its old fader's share of the old default times its own default (to the 0.01 fader grid, so the old defaults land exactly on the new defaults), sets the reaction-cue channel to its default, and migrating an already-migrated record changes nothing (idempotence).

**Validates: Requirements 33.38, 33.39**

### Property 39: Touch gesture arbitration follows the pointer count and the Gesture_Window

*For any* sequence of canvas pointer-downs and the time between them, the Sandbox_UI classifies the gesture from the Pointer_Count and the Gesture_Window only: two or more pointers give a Camera gesture (except the deliberate two-atom split, where the first pointer has held an atom past the window and the second lands on an atom), a second pointer landing within the Gesture_Window releases the first pointer's Trap with no Impulse, and a Camera gesture sends no Command.

**Validates: Requirements 34.1, 34.4, 34.5, 34.6, 34.8**

### Property 40: The adaptive grid is world-anchored and stays in the readable band

*For any* Camera zoom and pan, the chosen Grid_Level keeps the on-screen minor-line spacing within the Readable_Band, and every grid line projects to the same world (pm) coordinate under the view transform, so the grid moves exactly with pan and zoom rather than drifting in screen space.

**Validates: Requirements 35.1, 35.2**

### Property 41: The scale bar label is the world length of the bar

*For any* Camera zoom, the Scale_Bar's drawn width times the world-per-pixel at that zoom equals the world length stated in its label, and the label's unit (pm, Å, or nm) is the one whose numeric value falls in that unit's range.

**Validates: Requirements 35.4, 35.5**

### Property 42: Periodic ghosts fade with distance and vanish beyond the margin

*For any* Camera and box, each Periodic_Ghost's opacity is non-increasing in its distance outside the box edge and is zero at or beyond the Ghost_Margin, and a ghost tile entirely beyond the Ghost_Margin is not drawn, so off-margin tiles cost nothing and the wrap-edge ghost bonds fade with their atoms.

**Validates: Requirements 36.2, 36.3, 36.7**

### Property 43: The zoom-out and pan rubber-bands settle to their bounds

*For any* zoom-out or pan past the Zoom_Fit and the soft pan limit, the resisted value stays past the bound by less than the free value while the gesture runs and settles exactly to the bound on release, and settling an already-settled view changes nothing. *For any* box, Fit_Rect, view mode, zoom from the Zoom_Fit to `ZOOM_MAX`, and pan, the settled pan keeps part of the simulation box itself inside the Fit_Rect, and on an axis where the projected box plus margin is narrower than the Fit_Rect the settled pan centres the box on that axis.

**Validates: Requirements 36.5, 36.6, 36.15**

### Property 44: The erase target narrows atom then molecule, in reverse of the Selection

*For any* atom and the molecule containing it, a first Erase_Tool tap targets that atom, and a second tap within the Erase_Window on an atom of the same molecule targets the whole molecule, mirroring the Selection model's tap-to-narrow in reverse; a tap after the Erase_Window, or on another molecule, targets a single atom again.

**Validates: Requirements 37.5, 37.6**

### Property 45: The Element_Palette orders the most recently placed first without duplicates

*For any* sequence of element placements, the Element_Palette order lists each placed element once, most recently placed first, followed by the remaining Element_Table elements in table order, and placing an element already at the front leaves the order unchanged.

**Validates: Requirements 37.2**

### Property 46: Closed-panel state persists and direct transitions set the named state

*For any* Floating_Panel record, closing the panel sets and persists its `closed` flag and reopening through the Panels_Menu clears it to a shown Panel_State, and each direct-transition button sets exactly its named Panel_State (`bar`, `window`, or `docked`) without cycling through the others.

**Validates: Requirements 40.3, 40.4, 40.5**

### Property 47: Canvas_LOD draws clouds for the nearest atoms and glow for the rest

*For any* atom set above the Canvas threshold and a Camera focus and Selection, the Canvas_LOD cloud set is exactly the `CANVAS_SPLAT_MAX_ATOMS` atoms nearest the Selection then the focus, the glow set is the rest, the two sets are disjoint and cover every atom, and the cloud set size is at most the threshold.

**Validates: Requirements 41.4**

### Property 48: Audio arm persists and starts audio on the first gesture

*For any* stored `ui.audio` record, audio is armed on load if and only if the record's `arm` flag is set, an armed load creates no AudioContext until the first user gesture and then starts audio with the Soft_Start, and enabling sets `arm` while disabling clears it; the live master enable and master mute are never part of the stored record.

**Validates: Requirements 42.1, 42.2, 42.3, 42.4, 42.5, 42.6**

### Property 49: The Tool_Channel obeys the silence and Calm rules and the tether hum tracks the force

*For any* mixer state, the Tool_Channel at zero level or muted contributes no signal to the master bus and the Calm_Preset never raises it, and for any Trap force the tether hum's pitch is non-decreasing in the force fraction |F|/cap, so interaction sources are audible and controllable like every other Mixer_Channel.

**Validates: Requirements 42.8, 42.10, 42.12**

### Property 50: The Zoom_Fit frames the whole box, centred, and meets the Fit_Rect on the limiting axis

*For any* simulation box W, H > 0 and D ≥ 0, any Fit_Rect w × h > 0 at any position in the canvas, and either view (2D orthographic or 3D perspective), at the Zoom_Fit with pan 0 the bounding rect of the eight projected corners of the box grown by the Ghost_Margin lies inside the Fit_Rect, is centred in it (equal gaps on opposite sides), and meets the Fit_Rect's edges on the limiting axis (a gap of at most 0.5 px there), so the box itself has at least the Ghost_Margin to every Fit_Rect edge.

**Validates: Requirements 36.8, 36.10, 36.11**

### Property 51: A refit re-frames a fitted view and keeps a zoomed-in one

*For any* Camera and any old and new Zoom_Fit scales, recomputing the Zoom_Fit gives the fitted Camera (zoom 1, pan 0) when the Camera was at or further out than the old Zoom_Fit; otherwise it keeps the Camera's drawn scale (zoom × scale) and its pan in pm, so the world point at the Fit_Rect centre stays put, unless that drawn scale is further out than the new Zoom_Fit, when it gives the fitted Camera; and recomputing with an unchanged scale leaves the Camera unchanged.

**Validates: Requirements 36.13, 36.14**

### Property 52: The Tool_Chip shows the active Tool and its context and returns to the device default

*For any* active Tool, chosen element, and Primary_Pointer profile, the Tool is in exactly one Interaction_Context, and the Tool_Chip shows that Tool's icon in its Interaction_Context's tint, shows the chosen element exactly when the active Tool is the Place_Tool, and names the Tool and its context in its accessible name; a tap on the Tool_Chip makes the Device_Default_Tool for that profile active when the active Tool differs from it, and reveals the Toolbar when the active Tool is already the Device_Default_Tool.

**Validates: Requirements 38.11, 38.15, 38.16, 38.17, 38.18**

### Property 53: The Mode_Chip is shown exactly while an editing Tool is active

*For any* active Tool, chosen element, and Toolbar autohide state, the Mode_Chip is shown exactly when the active Tool is the Place_Tool or the Erase_Tool, its text is "Placing" followed by the chosen element's symbol for the Place_Tool and "Erasing" for the Erase_Tool, and the autohide state never changes the face.

**Validates: Requirements 37.11, 37.12**

### Property 54: The Centre_Place point is the nearest Free_Point inside the Fit_Rect

*For any* Fit_Rect, set of occupied canvas points, and ring step, `centrePlacePoint` returns either a candidate that lies inside the Fit_Rect and is free, with no candidate earlier in the visiting order (the centre, then the rings outward) also free, or null; it returns the Fit_Rect centre whenever the centre is free, and it returns null exactly when no candidate inside the Fit_Rect is free.

**Validates: Requirements 43.8, 43.9**

### Property 55: The Element_Palette holds the one armed element and charge every placement uses

*For any* sequence of element and charge choices, including symbols outside the Element_Table and charges outside q = 0, +1, −1, the armed element is the last valid element chosen (or the first `paletteOrder` element when none was), the armed charge is the last valid charge chosen (or q = 0 when none was), an invalid choice changes neither, and a placer built on the armed state spawns exactly that element with exactly that charge.

**Validates: Requirements 43.4, 43.5**

### Property 56: The Boot_Stages advance in order and Page_Ready is set exactly once after the first frame

*For any* sequence of boot events — `done` reports for any of the six stages in any order and with repeats, `fail` reports for any stage, and `tick` times that are non-decreasing — the following hold:
- the current stage index never decreases;
- a stage is shown done if and only if it was reported done before the first failure, where a `frame` report counts only once the other five stages are done;
- the current stage fails with the cause `timeout` exactly when a `tick` comes more than the Stage_Timeout after it became current;
- `ready` turns true at most once, exactly on the first accepted `frame` report, and never when a failure or timeout came first;
- after the first failure, no later event changes the state.

**Validates: Requirements 44.5, 44.6, 44.9, 44.10, 44.17**

### Tablet round 3

The new pure logic of tablet round 3 is the Group_Layout and its open and close model, the element tones, the Periodic_Grid, the placement routing, the display charge, and the two new settings. Z_Placement's kernel behaviour, its equivalence for a Kernel_Element, and its CLI/Wasm/Worker parity are subatomic-expansion's (its Properties 33 and 6). The byte-identity of the existing paths re-runs Property 1 here. So Property 60 covers only this spec's routing.

### Property 57: The toolbar row never wraps, every control is two taps away, and at most one group is open

*For any* Toolbar width from 360 to 1600 CSS px, any per-key button widths of at least 44 px, either Group_Mode, any set of shown controls (with or without the Fullscreen_Toggle and the Panels_Menu), and any sequence of taps on Group_Buttons and members, outside presses, Escape presses, and resizes, the following hold:
- the drawn row, including an inline Group_Tray, is no wider than the available width, and the Pinned_Controls are on it;
- every shown control is either on the row or a member of exactly one Toolbar_Group whose Group_Button (or the Menu_Group's) is on the row, so it is reached in at most two taps;
- the expanded groups are a prefix of the Expand_Order, empty under Compact, and the folded groups are the shortest prefix of the Fold_Order that lets the row fit;
- after every event at most one Group_Tray is open, a tap on a Group_Button leaves exactly its tray open or, if it was open, none, and a member choice, an outside press, or Escape leaves none open.

**Validates: Requirements 45.2, 45.8, 45.9, 45.10, 45.11, 45.13, 45.14, 45.15, 45.16, 45.18, 45.19, 45.20, 45.21, 45.22, 45.23, 52.4**

### Property 58: Element tones keep the element's hue in every Cloud_Mode and separate the phases by luminance

*For any* element from Z = 1 to Z = 118 and any partial charge q from −2 to +2, with Element_Colour:
- the Light_Tone has the higher luminance, and the two tones' contrast is at least 2:1, and at least 1.7:1 under each of the protanopia, deuteranopia, and tritanopia simulations;
- each tone is at least 3:1 against the canvas background;
- at q = 0, for an element whose Density_Mode colour has OKLCH chroma of at least 0.03, both tones' hues lie within 5° of that colour's hue, and for any other element both tones have chroma under 0.03;
- the tones are the same for the same (Z, phase, q) whatever was computed before.

**Validates: Requirements 47.3, 47.4, 47.5, 47.7, 47.8, 47.9, 47.13**

### Property 59: The Periodic_Grid places each element once and reaches it in two taps

*For any* element from Z = 1 to Z = 118 and any palette width from 360 to 1600 CSS px:
- `cellOf(Z)` is a cell of the grid that no other element has, in the row of Z's period and the column of its group, or in the f-block row for Z 57–71 and 89–103;
- when the cells are at least 44 px, one tap on Z's cell arms Z; otherwise the Magnified_Row shown for a press on Z's overview cell contains Z in a cell of at least 44 px, so two taps arm Z;
- an arrow-key move from any cell lands on a cell of the grid, and a move followed by the opposite move returns to the starting cell wherever both moves change the cell.

**Validates: Requirements 48.1, 48.4, 48.5, 48.7, 48.14**

### Property 60: The placer routes every element to its channel with its Placement_Default

*For any* of the 118 elements, any armed charge of 0, +1, or −1, any point and velocity, and any erase followed by an Edit_Undo of a placed atom with any mirrored composition:
- for an Element_Table element, the placer sends exactly today's addAtom Command, with the element index and the default isotope mass, and no `addAtomZ`;
- for any other element, it sends exactly one `addAtomZ` with `protons` = Z and the armed charge, and with `neutrons` equal to `placementNeutrons(Z)`: −1 (Natural_Mode) exactly when the Placement_Default's rule is `abundant`, and the Placement_Default's n otherwise;
- the Edit_Undo re-add of an atom placed by Z_Placement sends `addAtomZ` with the `protons` and `neutrons` of that atom's mirrored composition;
- a refusal code leaves no page atom and puts that code's text in the palette's status line.

**Validates: Requirements 49.1, 49.2, 49.3, 49.4, 49.5**

### Property 61: The drawn charge states do not flicker under partial-charge jitter

*For any* element, constant composition, first partial charge q₀, and sequence of partial charges and frame times in which every charge lies within 0.03 e of q₀ (the Charge_Hysteresis band):
- the first frame draws exactly the states and weights of `chargeStates(q₀, Z)`;
- over the sequence the drawn state set changes at most once and never returns to a set it has left;
- every drawn weight changes by at most 1 − exp(−Δt / τ) from one frame to the next;
- a frame with Δt = 0 changes nothing.

**Validates: Requirements 50.3, 50.4, 50.7**

### Property 62: The round 3 toolbar and view settings persist and fall back to their defaults

*For any* `ui.toolbar` record and `ui.view` record, including missing, wrong-typed, and unknown `groupMode` and `orbitalColour` values: reading gives `groupMode` equal to the stored value when it is `'auto'` or `'compact'` and `'auto'` otherwise, and `orbitalColour` equal to the stored value when it is `'element'` or `'phase'` and `'element'` otherwise; every other field reads as it did before these fields existed; and writing a read record then reading it again gives the same record.

**Validates: Requirements 45.24, 45.25, 47.14, 47.15**

### Tablet round 3 additions

The new pure logic is the Scene_Readout's face and its slot, the Auto_Speed control loop, the Display_Rate estimate, and the two records. The physics-neutrality of the Sim_Speed is a property of this spec's worker loop and core, checked on the vendored Wasm_Build. The byte-identity of the existing paths re-runs Property 1. The bath-from-the-kernel decision adds no property here: the face's missing-bath case (53.24) joins Property 63, the readout's and the bath label's wiring (53.23, 53.25, 54.27) are examples, and the Snapshot-to-mirror path is subatomic-expansion's Property 48. The prework reflection folds the readout's eight display criteria into one face property, the persistence criteria of three requirements into one property with three parts, as Property 62 does, and the controller's criteria into three properties: its invariants, its response to sustained load, and its settling under a stationary load.

### Property 63: The Scene_Readout's face shows the values it is given

*For any* Bath_Temperature from 0 to 8000 K or none (a non-finite value, as before a Snapshot carries one), γ ≥ 0, Sim_Speed (a Speed_Ladder level, a drawer speed, or max), Auto_Speed on or off with any Speed_Ceiling, measured steps per second from 0 to 10⁵, render rate from 0 to 240 fps, kinetic temperature, paused flag, reason, and state:
- the collapsed face has two lines. The first starts with "Bath" and gives the rounded Bath_Temperature in K, or "–" when there is none, with "thermostat off" exactly when γ = 0. The second starts with "Speed" and gives "N×" or "max", or, exactly while Auto_Speed is on, "Auto ×N" or "Auto max";
- while the simulation runs, the second line's sim time, read back, equals S × 1.5 fs per second to its shown precision, in fs/s below 1000 fs/s and in ps/s from 1000 fs/s; while paused it reads "paused" and gives no sim time;
- the expanded face holds the collapsed lines plus the Speed_Ceiling, the steps per second, the kinetic temperature, the reason when one is given, and the fs per rendered frame exactly when R > 0, equal to S × 1.5 / R to its shown precision;
- the accessible name holds the same values in words.

**Validates: Requirements 53.2, 53.3, 53.4, 53.5, 53.6, 53.7, 53.8, 53.9, 53.24**

### Property 64: The Scene_Readout takes a free slot inside the canvas

*For any* canvas from 320 × 320 to 2560 × 1600 CSS px, either projection, any readout sizes, either persisted state, and any set of up to eight Readout_Obstacle boxes anywhere on the canvas:
- the result is a box in a Readout_Slot, Beside or Above the Scale_Bar's widest box, or it is hidden;
- a returned box lies at least 8 px inside the canvas and overlaps neither the Scale_Bar's widest box nor any obstacle grown by 4 px;
- the mode is the persisted state when that state fits a slot, else collapsed when collapsed fits, else the chip when the chip fits, and hidden only when nothing fits;
- the slot is Beside whenever the chosen mode fits Beside;
- the result depends only on its inputs, not on earlier results.

**Validates: Requirements 53.1, 53.14, 53.15, 53.16**

### Property 65: Auto_Speed stays on the ladder within its bounds, holds in the band, and spaces its Commands

*For any* Speed_Ceiling, start, and sequence of Governor_Windows (any R, any D ≥ 60, any S, new-Snapshot and frozen flags, times 500 ms apart), interleaved with ceiling changes, Auto_Speed toggles, and Governor_Resets:
- after every event the Governed_Speed is a Speed_Ladder level from the Speed_Floor up to the current Speed_Ceiling, and after a ceiling change below it, it equals the new ceiling at once;
- turning Auto_Speed on sets the Governed_Speed to the Speed_Ceiling;
- a frozen window, a warm-up window, a window with no new Snapshot, and a band window never change the level;
- after any change of level, the next two windows change nothing;
- two governor `speed` Commands sent after windows are at least 1.5 s apart, and each one carries the new level.

**Validates: Requirements 55.5, 55.6, 55.8, 55.13, 55.17, 55.18, 55.19, 55.22**

### Property 66: Auto_Speed responds monotonically to sustained load

*For any* sim-bound stationary load, any Display_Rate D, any Speed_Ceiling, and any start level, with no freeze and no Governor_Reset, the following hold. A sim-bound load here is a render rate R(g) that does not increase with the Governed_Speed g and rises by at least 3 % of D for each level down while it is below 0.85 D, with steps per second S(g) = min(60 g, S_max).
- If the start level shows lag, the level never rises until it reaches the highest lag-free level at or below the start, or the Speed_Floor. It falls one level per down dwell, or from max jumps once to the ladder level at or below 0.9 × S / 60, and it never goes below that level.
- If the start level shows Headroom, the level never falls until it reaches the Speed_Ceiling or a level whose next level lags. It rises one level per up dwell. On reaching a level that lags, it returns within one down dwell and marks that level failed.

**Validates: Requirements 55.10, 55.11, 55.12, 55.14**

### Property 67: Auto_Speed settles under a stationary load

*For any* stationary load, meaning any functions R(g) in [0, D] and S(g) in [0, 60 g] of the Governed_Speed g, whether sim-bound, render-bound, or neither, and any Display_Rate D, Speed_Ceiling, and start level, with no freeze and no Governor_Reset, over any number of windows:
- the level changes at most 3 × 14 + 2 = 44 times, and is constant after its last change;
- at the settled level there is no Worker_Lag, and no Render_Lag unless the Render_Bound latch is set;
- at the settled level, either it is the Speed_Ceiling, or the next level up is a Failed_Level, or the window shows no Headroom;
- a load whose render rate is a constant below 0.85 D and whose worker keeps up at every level changes the level at most twice and ends at the start level, with the Render_Bound latch set.

**Validates: Requirements 55.14, 55.15, 55.16**

### Property 68: The Display_Rate estimate is the display's refresh rate

*For any* refresh rate f of 50, 60, 75, 90, 100, 120, 144, 165, or 240 Hz, and any sequence of 500 ms windows of frame intervals, each a whole number of periods 1000/f with jitter within ±2 % of the period:
- after the first window in which at least half the intervals are single periods, the estimate equals max(60, f), and it stays there;
- the estimate is never below 60 and never above max(60, f);
- after a restart, windows of only double periods give at most max(60, f / 2) after snapping.

**Validates: Requirements 55.24, 55.25**

### Property 69: The Sim_Speed never changes the physics

*For any* small catalog scene (for example `hf_water` and `h2_f2`), any frame count N up to 120, any session of frame-stamped `trap`, `impulse`, `bath`, and `gamma` Commands at frames below N, and any sequence of `speed` Commands with Speed_Ladder values or max sent at any wall times, running the Sim_Worker loop to frame N gives the same state hash at every frame as running the same session with no `speed` Command.

**Validates: Requirements 56.1, 56.3**

### Property 70: The scene settings and the Scene_Panel's record persist and fall back to their defaults

*For any* `ui.scene` record, including missing, wrong-typed, and unknown `auto` and `readout` values, and any stored `ui.panel.scene` record (none, corrupt, open without `closed`, or with `closed: true`) with either declared `closed` default:
- reading gives `auto` equal to the stored boolean and `true` otherwise, and `readout` equal to the stored value when it is `'collapsed'` or `'expanded'` and `'collapsed'` otherwise, with every other field kept;
- the panel reads as closed exactly when the stored record has `closed: true`, or, when no valid record is stored, when the declared default is closed;
- writing a read record and reading it again gives the same record, for both records.

**Validates: Requirements 53.10, 53.11, 53.12, 54.2, 54.3, 55.1, 55.2, 55.3**

## Error Handling

- **Unknown or out-of-range trap id.** `set_trap`/`clear_trap` with a trap id at or above `MAX_TRAPS`, or a slot that is inactive, is a no-op in the kernel; the force accumulation is unchanged and no allocation occurs. The UI never issues more trap ids than `MAX_TRAPS` because it maps at most one trap per active pointer.
- **Trap on a removed atom.** If a trapped atom is removed (clear or scene reload) while a pointer is down, the worker's `slotOf` returns undefined and the `trap` handler clears the row; the UI drops the pointer→trap mapping on `pointercancel`.
- **Malformed Commands_File entry.** `commands.rs` rejects a `trap` or `impulse` entry with a missing or non-finite field, naming the entry index, exactly as it does for existing commands; the run exits non-zero before stepping.
- **WebGPU unavailable or lost.** The Splat_Renderer feature-detects `navigator.gpu` and falls back to the Canvas_Renderer; a lost GPU context falls back at runtime without stopping the simulation.
- **Local-storage unavailable or corrupt.** `uiPersist.js` wraps reads and writes; a parse failure or a disabled storage falls back to defaults (top-docked toolbar, panels in `bar`) and warns, never throwing (no silent empty catch, per the conventions). A retired `collapsed` or `tall` state is migrated, not treated as corrupt (Req 3.13).
- **Audio context blocked.** The Audio_Engine stays off by default and only creates or resumes the audio context on an explicit user enable gesture; a blocked or failed context leaves audio off, keeps the Toolbar Audio toggle in its off face, and warns (no silent empty catch).
- **Audio event flood.** A frame with far more events than the Voice_Budget cannot overload the graph: Event_Aggregation bins the events and, above the rate threshold, plays one textured voice per bin, and the Voice_Budget with priority stealing caps the sounding event voices at 8. The Master_Bus limiter holds the output peak at or below the limiter ceiling even if every voice sounds at once (Req 23.9, 23.10, 23.13).
- **Snapshot missing events or temperature.** A Snapshot with no bond-event records plays no event voices that frame; a non-finite or absent `OBS_T` holds the Element_Chord and Temperature_Coupling at their last finite value and warns once, never throwing. The engine reads the newest Snapshot only, so a dropped Snapshot simply skips a frame of audio.
- **Element_Note for an unknown element (task 26.1).** `elementPosition(Z)` covers the kernel Element_Table and the periodic-table-tour elements; an element it does not know falls back to the nearest known main-group position (never a crash) and `elementNote` still returns an in-scale note. The Element_Chord caps at the four most abundant elements, so a Snapshot with many species cannot grow the pad without bound.
- **Collision without a Contact_Partner (task 26.4).** A fragment whose velocity changes with no fragment inside the contact distance plays no click (Req 33.18); this is the designed path for thermostat kicks and lone Trap pulls, not an error. A fragment seen in only one of the two Snapshots is skipped as before.
- **Soft_Start interrupted (task 26.5).** Disabling audio during the ≈ 1.5 s fade-in cancels the ramp and glides to 0 like any disable; re-enabling restarts the fade from the current level, so a quick off/on does not click or jump to full volume.
- **Mixer channel record and meters (task 26.6).** A stored `ui.audio` with an unknown channel key, a wrong kind, or an out-of-range level falls back to that channel's default or is clamped to its ceiling (`sanitizeAudioPrefs`), and a pre-26.6 four-fader record is migrated, not treated as corrupt (Req 33.39). An absent `AnalyserNode` or `getFloatTimeDomainData` (an old or headless context) leaves the activity meters blank and the faders working, never throwing; the meter loop runs only while the drawer section is open, so a closed or never-opened mixer creates no loop.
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
- **A third pointer or a lifted finger mid-gesture (task 28.1).** The arbiter re-reads the Pointer_Count on every pointer-down and pointer-up: a third finger forces a Camera gesture, and lifting a finger re-bases the camera gesture as Phase 1 already does. A within-window Trap release sends the same clearing `trap` Command the normal release sends, so no atom is left trapped and no Impulse is applied; a pointer with no gesture (a hover move) is ignored, as today.
- **Degenerate grid or scale (task 28.2).** At an extreme zoom where no 1-2-5 level lands in the Readable_Band, `gridLevels` clamps to the nearest level rather than looping, and a non-finite `worldPerPx` draws no grid that frame; the Scale_Bar hides rather than drawing a zero- or infinite-length bar. The grid and scale bar never throw and never send a Command.
- **Degenerate fit (task 28.4).** A zero, negative, or non-finite W or H, or a zero-size canvas (a hidden container), keeps the last `pxPerPm` and Fit_Rect and skips that refit; `fitScale` never returns 0, a negative value, or Infinity. Docked columns that would leave the Fit_Rect under `FIT_MIN_FRAC` (0.4) of the canvas width fall back to the whole canvas. A burst of ResizeObserver callbacks (a rotation animating the size) refits on each one; a refit at an unchanged scale changes nothing (Property 51), so the Camera settles at the final size with no drift.
- **Refit during a camera gesture (task 28.4).** A refit while a camera gesture runs re-bases the gesture on the refitted Camera, as a pointer joining or leaving does, so the next move does not jump back to the pre-refit Camera.
- **Chips with an unknown Tool or no element (tasks 29.1, 30).** An unknown or retired `ui.tool` already restores as the Device_Default_Tool (Req 28.6); `toolChipFace` and `modeChipFace` given an id outside the registry return the default Tool's face and a hidden Mode_Chip, never throwing. The Place_Tool always has a chosen element: the Element_Palette starts on the first element of `paletteOrder` (the most recently placed, or H on a first visit), so the Mode_Chip and the Tool_Chip always name the element a tap would place.
- **Place or erase on a missing or full scene (task 30).** A place tap when the kernel is at its atom capacity is a no-op with a one-time warning (the worker's `addAtom` already bounds the count); an erase tap that hits no atom does nothing; a second erase tap whose first atom's molecule has already dissolved targets a single atom again. Edit_Undo with an empty stack is a no-op. Every edit goes through the existing frame-stamped Commands, so a replay stays in sync.
- **Palette with an unknown stored element (task 30).** A `ui.palette.recent` entry that is not an Element_Table symbol is dropped on read; a corrupt or absent record gives an empty recent list (the palette shows the plain table order), never throwing.
- **Toolbar long-press versus tap (task 29.1).** A press that moves past the drag threshold or is released before the long-press time activates on release (a tap); a press held past the time shows the tooltip and suppresses the activation. A pointercancel during a pending long-press shows nothing and activates nothing. The overflow-close fix runs on every activated item, so a keyboard activation closes the menu too.
- **Header collapse with no About_Sheet mount (task 29.2).** If the About_Sheet fails to mount, the Brand_Button still toggles its `hidden` state and the readouts keep their ids, so `uiReadouts.js` writes do not throw; the branding is at worst unreachable, never a crash.
- **Reopening a panel that is already open, or a missing panel (task 29.3).** The Panels_Menu lists only closed panels; reopening clears the `closed` flag and shows the panel in `window`. A persisted `closed` on a panel id that no longer exists is ignored. Closing the last visible panel still leaves the Toolbar and canvas, so no control becomes unreachable.
- **Renderer readout before the layer is built (task 31).** The Renderer_Readout reads `pageOrbitals()?.state()`; before the orbital layer mounts it shows "starting", not an error. The disabled Cloud_Mode toggle is still focusable and keyboard-reachable, with its reason in the accessible name, so it never becomes a dead control.
- **Canvas_LOD over budget (task 31).** When the measured per-frame budget does not hold, `chooseRenderer` keeps the plain glow (`'canvas'`) and the explanatory toggle stands; the Canvas_LOD partition is computed only on the splat-canvas path, so it costs nothing when unused. A Selection or focus that is off-screen still yields a valid nearest-N partition (distance is to the world point, not the drawn pixel).
- **Audio armed but the first gesture is blocked (task 32).** If the first-gesture enable fails (no Web Audio, or the context is refused), audio stays off with the existing warning, the Toolbar toggle keeps its off face, and `arm` is left as stored so the next load tries again; no AudioContext leaks. A stored `arm` with audio disabled this session does not re-arm until the next load.
- **Tool_Channel source before the mixer exists (task 32).** `audioTool.js` plays only through `engine.play({ channel: 'tool', … })` while audio sounds; with audio off or before the enable gesture the hooks are no-ops, so a grab or erase before audio is armed makes no sound and starts no context. A missing `tool` level in a migrated record takes its default (Req 42.12).
- **Centre_Place with no Free_Point or no Fit_Rect (task 34).** A full view returns null from `centrePlacePoint`, sends no `addAtom`, and shows the palette's polite status line (Req 43.9). A zero-size canvas or a Fit_Rect with no area (a hidden container) also places nothing, warns once, and never throws. Two activations inside one frame cannot stack atoms: the pending Centre_Place points count as occupied until the next drawn frame. A full kernel is the existing no-op of the place path (task 30).
- **Unknown popover content (task 34).** A content child of `<app-toolbar>` whose `data-tb-popover` is not `brand`, `panes`, or `place` (for example a stale `spawn` block in an old page copy) is dropped by `adopt` with one console warning naming the key, so the Toolbar still renders.
- **File_Size_Gate reports outside the round (checkpoints from 35 on).** A file over its limit that nothing in the round touched (the pre-existing `scripts/` and `.check/` copies, `UPGRADE_TODO.md`, two `docs/` files) is listed in the checkpoint report and left as is (Req 19.13). It does not block the commit. From checkpoint 37 the `.check/` copies are out of scope (Req 19.16), so they are no longer reported.
- **A Boot_Stage fails (task 36).** The first failure is terminal for the page load.
  - The Startup_Loader names the stage and the cause, shows Retry with focus, and keeps the shell hidden.
  - The console gets one `[qas] boot failed:` line with the stage and the cause.
  - Reports that arrive later, such as a `ready` from a worker that recovered after its timeout, change nothing (Property 56).
  - Retry reloads the same URL.
- **A Boot_Stage hangs (task 36).** A Wasm fetch that never answers, a worker that never posts, or a scene request that never replies fails its stage as timed out 45 s after the stage became current. A slow stage that is still working is not cut off early: the timer counts only while the stage is current, and the timeout is at least twice the slowest throttled stage measured.
- **The Tailwind runtime or a page stylesheet does not load (task 36).** A stylesheet `error` event, or `window.tailwind` missing after the parse, fails `styles` at once. A runtime that loads but never attaches its build fails `styles` by timeout. Either way the page never shows unstyled markup.
- **Web fonts blocked or offline (task 36).** This is not a failure. After 3 s the `styles` stage completes with the fallback faces, and a font that arrives later swaps in place (`display=swap`). The fonts stylesheet sits after the loader, so a blocked fonts origin no longer holds the first paint.
- **The boot controller itself does not load (task 36).** If `sandboxBoot.js` fails, the app graph that imports it fails too, and nothing updates the loader. 60 s after load the static markup shows a CSS-revealed "Still starting? Reload the page" link to the same URL, which needs no script.
- **A frame report before the scene (task 36).** `loop()` draws from DOMContentLoaded on, before the Sim_Worker is ready. Those frames' reports are ignored until stages 1–5 are done, so an empty frame never sets Page_Ready.
- **A row narrower than the narrowest Group_Layout (task 38).** Below about 330 px even the folded row (handle, Menu, Explore, Push/pull, Build, Pause, Step) does not fit. The row keeps that layout and scrolls sideways inside the bar, so no control is lost, and `groupLayout` still returns a layout, never throws.
- **Button widths not yet measured (task 38).** Before the web fonts load, `measureRow` may read the fallback label widths. `fitGroups` refits when the fonts settle (`document.fonts.ready`) and on every resize. A layout from the fallback widths can only differ in which groups are expanded, never in reach.
- **An open tray whose group changes place (task 38).** A resize that expands the open group inline closes its tray. A resize that folds it moves the tray into the Menu_Group's, which stays open. A tray whose group is no longer shown (all its members hidden by `requires`) closes, and focus goes to the row stop.
- **A tray and a popover at once (task 38).** A member that opens a popover closes its tray first. A popover opened another way, such as the Tool_Chip or a key, closes any open tray, so the two are never open together.
- **Unknown `groupMode` or `orbitalColour` (tasks 38, 40).** An unknown stored value restores the default and keeps the rest of the record (Property 62). A setter given an unknown value changes nothing and warns once.
- **An element with no colour or no tone (task 40).** Every Z from 1 to 118 has a Density_Mode colour (`splatElementOfZ`). For a Z outside that range, which only a corrupt Snapshot could hold, `elementTone` returns the Phase_Colour pair, and the renderer logs one warning naming the Z.
- **A gamut search that finds no chroma (task 40).** At the two fixed lightnesses, chroma 0 is always inside sRGB, so the bisection always ends on a valid colour, the neutral grey at worst.
- **A Z_Placement refused (task 41).** The worker's reply carries the code and maps no slot. The page removes its provisional atom and shows the code's text in the palette's status line (§42), for example "The scene is full (512 atoms)". An Edit_Undo re-add that is refused leaves the undo stack unchanged and shows the same line.
- **Z_Placement not yet built (task 41).** If the vendored Wasm_Build has no `wasm_add_atom_z`, or the worker has no `addAtomZ`, the 97 elements that need it are shown as not yet placeable with the reason in their names. A placement attempt shows that reason and sends nothing, and the 16 page elements keep placing through `addAtom`. The channel landed with subatomic-expansion's checkpoint 14, so this guards a stale vendored Wasm_Build only; task 41.1 confirms the export before it starts.
- **A Placement_Default missing (task 41).** Every Z from 1 to 118 has one since subatomic-expansion task 13.7 landed, and its `check.js` fails on any difference. For a Z outside 1–118, which only a corrupt record could hold, `placeOf` and `placementNeutrons` return null. The placer then sends −1, so the kernel places the natural nuclide of `natural_index`, and the Element_Detail_Line names that nuclide.
- **Half-life data not loaded (task 41).** The Full_Tier page data loads once per page load. Until it arrives, a cell whose Placement_Default is not in `nuclides.js` shows no Half_Life_Badge and the line says "half-life loading". A failed fetch says "half-life unavailable". Placement never waits for it.
- **A display-charge record for a removed or reloaded atom (task 39).** The record is keyed by atom id and Snapshot epoch. A new epoch clears every record, and an id missing from the Snapshot drops its record, so nothing leaks and a reused id starts fresh at `chargeStates`.
- **Subatomic_Switch with no worker (task 39).** `wasmSetSubatomic` returns null. The switch stays off and shows "The simulation is not running", and no Command is queued (Req 51.9).
- **Scene_Readout before the first Snapshot, or with no worker (task 45).** `SimState.simSpeed` and `simStepsPerSec` are undefined until the first Snapshot. The face then shows "Speed –" and no sim time, and a non-finite kinetic temperature shows "–". It never throws, and it sends nothing.
- **No kernel bath in the Snapshot (task 45).** `SimState.kernelBathTemp` is NaN before the first version-3 Snapshot, after a version-1 or version-2 Snapshot, and when a stale vendored Wasm_Build has no `wasm_get_bath_temp` (subatomic-expansion Component 33). The face then shows "Bath –" rather than a page estimate (Req 53.24). `#labelTemp` falls back to the Bath_Temperature control's value, which is what the user set. Task 45 starts only once subatomic-expansion task 15.23 has landed, so the stale-build case guards a mismatched vendored build only.
- **No Readout_Slot fits (task 45).** On a crowded or tiny canvas the readout falls back to collapsed, then to the 44 px chip, then hides (Property 64). The Scene group's member still opens the Scene_Panel, so nothing becomes unreachable. A Scale_Bar that is hidden because no span fits does not move the readout: it anchors on the bar's widest box.
- **An obstacle missing from the page (task 45).** A Toolbar, `#modeChip`, or `focal-depth-gauge` that is not mounted, or whose box has no area, is left out of the obstacle list. A layout pass before the fonts load measures fallback widths and runs again on `document.fonts.ready`.
- **Scene_Panel controls before the kernel is ready (task 43).** The moved controls keep their existing guards: `wasmSetBath` and `wasmSetGamma` send nothing without a client. The Thermostat switch and the Speed_Ceiling choice also update the page state, so the first Snapshot after the worker starts shows them. The facts read "–" until a scene has loaded.
- **Thermostat on with no kept γ (task 43).** When the switch is turned on after a load whose γ was 0, which no catalog scene has, it sends 0.05 fs⁻¹, the default of most scenes.
- **A stored `ui.panel.scene` with no panel, or a panel with no record (task 43).** The record of a panel id that no longer exists is ignored, as for other panels. With no record, the declared `closed` default applies. A stored open record without `closed` opens the panel, so a panel the user left open does not close itself after a reload (Property 70).
- **Unknown `ui.scene` values (tasks 44, 45).** A non-boolean `auto` or an unknown `readout` restores its default and keeps the other field (Property 70). A setter given an unknown value changes nothing and warns once.
- **No new Snapshot in a Governor_Window (task 44).** A stalled or busy worker, or a hidden page whose timers are throttled, publishes nothing. The window is left out of the dwell counts (Req 55.19), so a stall is never read as Worker_Lag and cannot drive the speed down to the floor.
- **Display_Rate unknown (task 44).** Before a window with enough frames, in a headless page, or after a restart, D is 60. A display slower than 60 Hz reads as Render_Lag, and the no-effect check then sets the Render_Bound latch after one lowering and one return.
- **A `speed` Command with no worker (task 44).** `wasmSetSpeed` sends nothing without a client. The governor's state still changes, and the readout shows the speed of the newest Snapshot, so it never claims a speed the worker did not take.
- **Auto_Speed and a user speed change at once (task 44).** A Speed_Ceiling choice is a Governor_Reset and clamps at once. A governor send due in the same window is dropped, because the warm-up after the reset counts no window, so the two never race.
- **Governor Commands filling the event log (task 44).** Governor `speed` Commands are at least 1.5 s apart, at most 2400 an hour against the 20 000-entry `MAX_LOG`, and in practice a few per scene. The log keeps the frame-stamped physics Commands that replay needs.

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
| 31 Element_Note ordered by period and group | `src/utils/audioElement.test.js` | fast-check over element pairs; later period not higher, within-period non-decreasing, noble on home |
| 32 Isotope_Step keeps heavier lower | `src/utils/audioElement.test.js` | fast-check over elements and isotope pairs; heavier ≤ lighter − one degree |
| 33 Element_Chord top elements + deterministic | `src/utils/audioChord.test.js` + OfflineAudioContext | fast-check over element mixes; top-4 abundance-weighted, order-independent; identical render twice |
| 34 Contact_Partner clicks | `src/utils/audioEventsHit.test.js` | fast-check over fragment pairs; click iff contact + opposing impulses; no partner → none |
| 35 Minimum-image bond midpoint | `src/utils/audioEvents.test.js` | fast-check over pairs and boxes; midpoint = a + mic(b−a, box)/2, within half a box |
| 36 Disjoint note and collision budgets | `src/utils/audioVoices.test.js` | fast-check over mixed event sets; ≤ 8 notes, ≤ 4 collisions, no cross-bus stealing |
| 37 Channel silence + Calm cap | `src/utils/audioChannels.test.js` + OfflineAudioContext | fast-check over channel states; zero/mute → no signal, noise default 0, Calm never raises |
| 38 Four-fader migration preserves the mix | `src/utils/audioPrefs.test.js` | fast-check over four-fader records; mapping + idempotent migration |
| 39 Touch gesture arbitration | `src/pages/sandbox/sandboxFieldArbiter.test.js` | fast-check over pointer-down sequences and inter-down times; count/window → tool/pan/camera, within-window release has no impulse, no Command for camera |
| 40 Grid world-anchored and in band | `src/sim/renderGrid.test.js` | fast-check over zoom/pan; Grid_Level spacing in the Readable_Band, lines at fixed world pm |
| 41 Scale-bar label = world length | `src/sim/renderScaleBar.test.js` | fast-check over zoom; width × world-per-px = labelled length, unit in range |
| 42 Ghost fade and off-margin cull | `src/sim/renderGhost.test.js` | fast-check over distance and margin; opacity non-increasing, zero past the margin, off-margin tiles skipped |
| 43 Zoom/pan rubber-band settles | `src/pages/sandbox/sandboxFieldCameraLimit.test.js` | fast-check over overshoots, boxes, Fit_Rects, modes, zooms, and pans; resisted < free, settles to the bound, idempotent once settled; the settled box overlaps the Fit_Rect and is centred on a narrower axis |
| 44 Erase narrows atom then molecule | `src/pages/sandbox/sandboxFieldErase.test.js` | fast-check over molecule graphs and tap times; first atom, second (within window, same molecule) the molecule |
| 45 Palette most-recent-first, deduped | `src/sim/sceneEditMru.test.js` | fast-check over placement sequences; each once, recent first, then table order; front-placement idempotent |
| 46 Closed-panel persist + direct transitions | `src/utils/panelState.test.js` | fast-check over records; closed round trip, each button sets its named state |
| 47 Canvas_LOD nearest partition | `src/sim/splat/splatLod.test.js` | fast-check over atom sets, focus, selection; cloud set = nearest N, disjoint cover, ≤ threshold |
| 48 Audio arm persist + first-gesture start | `src/utils/audioPrefs.test.js` + `src/utils/audioSynth.test.js` | fast-check over records (armed iff `arm`); enable sets, disable clears; no context before the gesture |
| 49 Tool_Channel silence/Calm + tether hum | `src/utils/audioChannels.test.js` + `src/utils/audioTool.test.js` | fast-check over channel states and forces; zero/mute silent, Calm never raises, hum pitch non-decreasing in |F|/cap |
| 50 Zoom_Fit frames the whole box | `src/sim/renderFit.test.js` | fast-check over W, H, D, Fit_Rect size and offset, and mode; projected box + margin inside, centred, gap ≤ 0.5 px on the limiting axis |
| 51 Refit rule | `src/sim/renderFit.test.js` | fast-check over cameras and scale pairs; at/beyond fit → fitted, closer in → drawn scale and pan kept or fitted, unchanged scale → unchanged |
| 52 Tool_Chip face and tap | `src/components/organisms/app-toolbar/appToolbarChip.test.js` | fast-check over Tool ids, elements, and pointer profiles; one context per Tool, icon and tint of that context, element iff Place_Tool, tap → device default or reveal |
| 53 Mode_Chip iff an editing Tool | `src/utils/modeChip.test.js` | fast-check over Tool ids, Element_Table symbols, and the autohide flag; shown iff `place`/`erase`, text "Placing X"/"Erasing" |
| 54 Centre_Place nearest Free_Point | `src/utils/centrePlace.test.js` | fast-check over Fit_Rects, occupied point sets (including sets that cover every candidate), and steps; result inside and free, no earlier candidate free, the centre when free, null iff none free |
| 55 One armed element and charge | `src/pages/sandbox/sandboxPalette.test.js` | fast-check over choice sequences with invalid symbols and charges; armed = last valid choices (else the first `paletteOrder` element and q = 0), invalid changes nothing, a placer on `armed` spawns exactly them |
| 56 Boot_Stages in order, Page_Ready once | `src/utils/bootStages.test.js` | fast-check over event sequences (`done` for any stage in any order with repeats, `fail`, non-decreasing `tick` times); current index non-decreasing, done iff reported before the first failure (`frame` only after the other five), timeout iff a tick passes the Stage_Timeout while current, `ready` at most once and only on the accepted `frame`, nothing changes after a failure |
| 57 Row fits, two taps, one tray open | `src/utils/toolbarGroupLayout.test.js` | fast-check over widths 360–1600 px, per-key widths ≥ 44 px, both Group_Modes, shown-control sets, and event sequences (Group_Button taps, member choices, outside presses, Escape, resizes); row ≤ available width with the Pinned_Controls on it, each shown control on the row or in exactly one group reached in ≤ 2 taps, expanded and folded groups the stated prefixes, ≤ 1 tray open after every event |
| 58 Element tones | `src/sim/splat/splatElementTone.test.js` | fast-check over Z 1–118 and q in [−2, 2]; Light_Tone brighter, ≥ 2:1 and ≥ 1.7:1 under the three simulations, ≥ 3:1 against the background, hue within 5° at q = 0 for chromatic colours and grey otherwise, the same result whatever was computed first |
| 59 Periodic_Grid once, two taps | `src/sim/periodicLayout.test.js` | fast-check over Z 1–118 and widths 360–1600 px; a unique cell at the period and group (or f-block row), one tap at ≥ 44 px cells, else a Magnified_Row holding Z at ≥ 44 px, arrow moves stay on the grid and invert |
| 60 Placement routing | `src/sim/atomPlacer.test.js` | fast-check over the 118 symbols, charges 0/+1/−1, points, velocities, `PLACE` rows of each rule, mirrored compositions, and refusal codes, with a recording client; `addAtom` unchanged for the 16, one `addAtomZ` with Z, the charge, and `neutrons` = −1 iff `abundant` (else the Placement_Default's n) for the rest, the Edit_Undo re-add with the mirrored Z and N, no page atom and the code's text after a refusal |
| 61 Drawn states do not flicker | `src/sim/splat/splatChargeDisplay.test.js` | fast-check over Z, q₀, charge sequences within 0.03 e of q₀, and frame times including 0; first frame = `chargeStates`, ≤ 1 change of the drawn set and no return, weight steps ≤ 1 − exp(−Δt/τ), Δt = 0 changes nothing |
| 62 Round 3 settings persist and fall back | `src/utils/toolbarState.test.js` and `src/pages/sandbox/sandboxViewPersist.test.js` | fast-check over records with arbitrary `groupMode` and `orbitalColour` values; valid values kept, others the default, the other fields unchanged, read-write-read idempotent |
| 63 Readout face | `src/sim/sceneReadout.test.js` | fast-check over baths (finite, and non-finite for "Bath –"), γ, speeds, Auto_Speed and ceilings, steps/s, render rates, kinetic temperatures, the paused flag, reasons, and both states; two collapsed lines, the bath with "thermostat off" iff γ = 0, the Auto face iff Auto_Speed, the sim time read back = S × 1.5 fs/s in the right unit, "paused" while paused, the expanded extras with the per-frame value iff R > 0, and the name in words |
| 64 Readout slot | `src/sim/sceneReadoutLayout.test.js` | fast-check over canvases from 320 × 320 to 2560 × 1600, projections, sizes, states, and up to eight obstacles; the box 8 px inside and clear of the bar and every grown obstacle, the order persisted → collapsed → chip → hidden, Beside first, and the same result for the same inputs |
| 65 Auto_Speed bounds, band, spacing | `src/sim/autoSpeed.test.js` | fast-check over ceilings and window sequences (any R, D ≥ 60, S, Snapshot and frozen flags) with ceiling changes, toggles, and resets; the level on the ladder within the floor and the ceiling, clamped at once, at the ceiling when turned on, unchanged by frozen, warm-up, stale, and band windows, two quiet windows after a change, and sends ≥ 1.5 s apart that carry the level |
| 66 Monotone response | `src/sim/autoSpeedResponse.test.js` | fast-check over sim-bound load models, D, ceilings, and start levels; under lag, down without a rise to the highest lag-free level or the floor, one level per dwell (one jump from max); under Headroom, up without a fall to the ceiling or the first lagging level, which is left within one dwell and marked failed |
| 67 Settles under a stationary load | `src/sim/autoSpeedSettle.test.js` | fast-check over arbitrary R(g) and S(g), D, ceilings, start levels, and 2000-window runs; at most 44 changes and then constant; no Worker_Lag at the settled level and no Render_Lag unless latched; the ceiling, a failed next level, or no Headroom there; a constant render-bound load changes the level at most twice and ends at the start |
| 68 Display_Rate | `src/sim/displayRate.test.js` | fast-check over the standard rates, jitter within 2 % of the period, drop patterns, and restarts; max(60, f) from the first window with half single periods, never below 60 or above max(60, f), and at most max(60, f / 2) from double periods alone after a restart |
| 69 Speed is physics-neutral | `src/sim/simWorkerSpeed.test.js` | fast-check, 100 runs on small scenes with N ≤ 120, over frame-stamped `trap`, `impulse`, `bath`, and `gamma` sessions and `speed` sequences at random wall times, on the vendored Wasm_Build through `createLoop` with a fake clock and a hash after each step; every frame's state hash equals the run with no `speed` Command |
| 70 Scene settings and the panel record | `src/utils/sceneState.test.js` and `src/utils/panelState.test.js` | fast-check over `ui.scene` records with arbitrary `auto` and `readout` values, and `ui.panel.scene` records (none, corrupt, open without `closed`, closed) with either declared default; valid values kept and others the default, the other fields kept, closed iff the stored record says so or, with none stored, the declared default says so, and read-write-read idempotent |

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

### Phase 3 follow-up tests (audio tone rework, task 26)

- **Element_Note and Isotope_Step (26.1, 26.8).** `audioElement.test.js`: Property 31 (the chromatic target is non-increasing in period and non-decreasing by column within a period, the noble gas on the register home) and Property 32 (a heavier isotope is at least one scale degree lower), plus example checks of the block → timbre lookup (Req 33.13), the d/f-block → mid-column mapping (Req 33.14), and the table values for H, He, C, O, F, Ne, Ar, K, Fe, I in the default scale. A unit check that the species voice is pitched by `elementNote` (Req 33.16) and the bond notes are unchanged (Req 33.1).
- **Element_Chord pad (26.2, 26.8).** `audioChord.test.js`: Property 33 (the chord is the abundance-weighted Element_Notes of the ≤ 4 most abundant elements, order-independent) and an OfflineAudioContext render of the same Snapshot sequence twice asserting identical samples; example checks that the pad ducks while event voices sound (Req 33.5), fades on pause and disable (Req 33.6), brightens and moves faster with temperature through the unchanged curve and drives no noise density (Req 33.4), and that the default graph builds no noise source (Req 33.2).
- **Tonal strum and threshold (26.3, 26.8).** `audioStrum.test.js`: the strum has 3–5 notes, all in-scale and each an octave of one of the bin's elements' Element_Notes in its timbre (a property over censuses, scales and keys), its size, roll and level, and its voice builds no noise source (Req 33.2, 33.8); `audioPitch.test.js` keeps every event pitch, the strum's included, on the scale. `audioEventsBin.test.js` (Property 27, moved from `audioEvents.test.js`): the plays never exceed a submix's budget and keep its highest priorities, a bin of at least two events at or above `AGG_RATE` is one strum, and under budget pressure the densest bins become strums first. `audioStrumPressure.test.js`: pressure examples (densest first, recent events count, a lone quiet event is never promoted, clicks relieved on their own budget) and a replay property that no frame takes more voices than a budget (Req 33.9). The retuned `AGG_RATE` is read back from the knallgas `clips.json`.
- **Contact_Partner clicks, budget, midpoint (26.4, 26.8).** `audioEventsHit.test.js`: Property 34 (a click fires iff two fragments within the contact distance exchange opposing impulses; a lone thermostat kick and a lone Trap pull make none, Req 33.17, 33.18); `audioEvents.test.js`: Property 35 (the minimum-image bond midpoint, Req 33.21); `audioVoices.test.js`: Property 36 (the disjoint 8-note / 4-collision budgets with no cross-bus stealing, Req 33.20); an example that the click envelope is crisper than a bond note (Req 33.19).
- **Soft_Start (26.5, 26.8).** `audioSynth.test.js` / `audioEngine.test.js`: audio is off and unmuted on load and neither the enable nor the mute is persisted (Req 33.22, 33.23); an OfflineAudioContext render that the master ramps from 0 over ≈ 1.5 s on enable (Req 33.24); that a scene load or reset and the first Snapshot after an enable play no note, click, strum, or reaction cue (Req 33.25); and `app-toolbar` / control tests that the Toolbar Audio toggle shows its off face on load (Req 33.26).
- **Per-source channels (26.6, 26.8).** `audioChannels.test.js`: Property 37 (a zero or muted channel is silent, the noise channel is 0 in the default mix, and Calm never raises a channel) with an OfflineAudioContext render that a muted channel's source does not reach the output; `audioPrefs.test.js`: Property 38 (the four-fader migration mapping and its idempotence); plus example checks that a level or mute change applies within a frame with no graph rebuild (Req 33.35), the Reset mix restores the defaults (Req 33.37), and the activity meters refresh only while the drawer section is open (Req 33.33, 33.34). Component tests `audio-mixer.test.js` / `audio-mixer-state.test.js` that each channel row keeps its 44 px target, keyboard operation, and accessible name and lays out at the 1024×768 and 768×1024 reference viewports (Req 33.40, 33.41).
- **Clips and the periodic-table tour (26.7).** `scripts/diag/audioClips.js` re-renders the three clips and their Calm variants and the new `periodic-table-tour.wav` (the Element_Notes of H, He, Li, C, N, O, F, Ne, Na, Mg, Al, Si, P, S, Cl, Ar in order) into `.check/audio-clips/` for the checkpoint 18 maintainer listening review, and prints each Mixer_Channel's RMS in the clip summary so the noise sources can be compared by number (Req 33.27, 33.28); a diagnostic, not an assertion test.

### Tablet round 1 follow-up tests (tasks 28–33)

- **Gesture arbitration (28.1).** `sandboxFieldArbiter.test.js` (node, fast-check): Property 39 over pointer-down sequences and inter-down times — the count and the Gesture_Window decide tool/pan/camera, a within-window second finger releases the first Trap with no Impulse, a deliberate split keeps both Traps only past the window, and a camera gesture sends no Command. A router test that a quick two-finger touch over an atom posts no `trap` then a camera gesture, and a mouse drag on an atom still traps (desktop unchanged, Req 34.7). The `pointerType`-invariance regression (Property 13) is re-run to confirm the arbiter did not add a branch.
- **Adaptive grid and scale bar (28.2).** `renderGrid.test.js`: Property 40 (the Grid_Level keeps the spacing in the Readable_Band and lines are at fixed world pm across zoom and pan). `renderScaleBar.test.js`: Property 41 (the label equals the drawn length × world-per-px and the unit is in range). A component/browser test that the grid and scale bar draw in both the 2D and the 3D view at the slab depth and send no Command (Req 35.6, 35.7).
- **Periodic stage (28.3, 28.4).** `renderGhost.test.js`: Property 42 (opacity non-increasing in distance, zero past the Ghost_Margin, off-margin tiles skipped). `sandboxFieldCameraLimit.test.js`: Property 43 (the resist/settle bounds, idempotence, and the pan limit keeping part of the box in the Fit_Rect). `renderFit.test.js`: Property 50 (the fit geometry from both aspect ratios, including a wide box on a portrait Fit_Rect and a deep box in 3D) and Property 51 (the refit rule). Examples: a Lab_Gallery load and a reset set zoom 1 and pan 0; `restoreView` with a stored zoom of 0.5 restores 1 and with no record restores the fit (Req 36.8, 36.16). A browser test that the box boundary draws, a zoom-out springs back, and a pick never hits a Periodic_Ghost (Req 36.1, 36.4, 36.5), and that resizing `#canvasContainer`, docking a panel, and switching 2D/3D each refit before the next drawn frame (Req 36.12).
- **Scene editing (30).** `sandboxFieldErase.test.js`: Property 44 (atom then molecule within the Erase_Window). `sceneEditMru.test.js`: Property 45 (most-recent-first, deduped). A router test that a Place_Tool empty-space tap sends one `addAtom` at the tapped world point (at the slab depth in 3D) and an Erase_Tool tap sends `removeAtom`, that Shift+click still places on a fine pointer (Req 37.3, 37.5, 37.8), and an Edit_Undo example that an undo of the last add removes the added id and an undo of the last erase re-adds the atom; where Edit_Undo is deferred, the test asserts the deferral is recorded, not the behaviour. `modeChip.test.js`: Property 53 (the Mode_Chip iff an editing Tool). Examples: a two-finger pinch with the Place_Tool or the Erase_Tool active sends no `addAtom` or `removeAtom` and moves the Camera (Req 37.13); the Mode_Chip shows while the Toolbar is autohidden, is a `role="status"` element, and a tap at its position still places (Req 37.11, 37.14, 37.15); and the Tool_Chip shows the chosen element with the Place_Tool active (Req 38.16).
- **Toolbar labels and discoverability (29.1).** `appToolbarLabels.test.js`: `labelsShown` over coarse/fine profiles and the stored flag (Req 38.1, 38.2). Component tests that a coarse-pointer toolbar renders labels under the icons and a fine one does not, that a long-press shows a tooltip without activating and a tap activates (Req 38.3, 38.4), that the "more" menu lists labels (Req 38.5), that the Toolbar_Handle reveals an autohidden bar (Req 38.6), and a regression that choosing any item kind from the overflow closes the "more" menu (Req 38.7). `appToolbarChip.test.js`: Property 52 (the Tool_Chip face and the tap rule). Component tests that the three Interaction_Context groups render in order as named groups with their tints and, while labels show, their captions (Req 38.9–38.11); that the Toolbar_Handle shows the Tool_Chip while autohidden, a tap outside the chip reveals the bar, and a chip tap returns to the default Tool (Req 38.6, 38.15, 38.17, 38.18); that Fit_View frames at the fit (Req 38.14); and router tests that with the Explore_Tool active a tap on an atom selects and a drag that starts on an atom pans the Camera, each sending no Command (Req 38.12, 38.13). The 44 px / keyboard / name checks extend `app-toolbar`'s accessibility test (Req 38.8, 38.19).
- **Header reclaim (29.2).** A component test that the sandbox header is collapsed, the Brand_Button opens the About_Sheet, the canvas takes the full height, and the pH / ΣE / ΔH readouts keep their ids and update (Req 39.1–39.5). The alternative auto-hide is recorded, not tested.
- **Panel affordances (29.3).** `panelState.test.js` extended: Property 46 (the `closed` round trip and the direct-transition state setters). Component tests that the Panel_Grip renders, each direct-transition button sets its state or closes, a closed panel stays hidden on reload, the Panels_Menu reopens it, and the `H` hide-all still works (Req 40.1–40.6); the 44 px / keyboard / name checks (Req 40.7).
- **Renderer consistency (31).** `splatLod.test.js`: Property 47 (the nearest-N partition). A component test of the Renderer_Readout over injected states (WebGPU available / lost / absent, the kind, the counts, Req 41.1), that the Cloud_Mode toggle is disabled with a reason on the plain-glow path and active otherwise (Req 41.2, 41.3), and a `chooseRenderer`/orbital-layer test that Canvas_LOD draws the nearest clouds plus glow above the threshold when a budget flag is on and the plain glow when it is off (Req 41.4, 41.5). The perf harness re-measures the Canvas_LOD cost on knallgas_3d against the Req 18 budgets.
- **Audio arm and the Tool_Channel (32).** `audioPrefs.test.js` extended: Property 48's persistence half (armed iff `arm`, enable sets, disable clears, no enable/mute stored) and that the four-fader migration leaves `tool` at its default (Req 42.12). `audioSynth.test.js` / `audioEngine.test.js`: the first-gesture start half (no AudioContext before the gesture, the Soft_Start on the gesture, Req 42.3, 42.4). `audioChannels.test.js` + `audioTool.test.js`: Property 49 (the Tool_Channel silence and Calm rules with an OfflineAudioContext render that a muted Tool_Channel source does not reach the output, and the tether hum's pitch non-decreasing in |F|/cap). A component test that the mixer's Tool_Channel row has a fader, a mute, and a meter at the tablet reference viewports (Req 42.14) and that the Toolbar Audio toggle shows the armed state on load (Req 42.7).
- **Live tablet check (33).** A Playwright pass at 1024 × 768 and 768 × 1024 (and a Pixel-Tablet-like 1600 × 2560 at DPR 2 if useful) drives the served sandbox for two-finger camera over atoms, Add and Erase, the toolbar labels and long-press tooltips, panel close and reopen, and the remembered audio pref, plus the framing across a landscape-to-portrait rotation and a panel dock, the Interaction_Context groups, the Tool_Chip on the autohidden handle, and the Mode_Chip, and captures screenshots for the maintainer; a diagnostic and smoke pass, not an assertion suite.

### Tablet round 2 follow-up tests (tasks 34–35)

- **Centre_Place point (34.2).** `centrePlace.test.js` (node, fast-check): Property 54 over Fit_Rects, occupied point sets, and steps, with generators that include a free centre, a blocked centre, and a view where every candidate is occupied. An example checks the visiting order of the first two rings.
- **One armed state (34.2).** `sandboxPalette.test.js` (node, fast-check): Property 55 over choice sequences, plus an example that the module reads no `#spawnElementSelect` or `#spawnChargeSelect`.
- **Retirement and wiring (34.2), examples.**
  - The Toolbar has no `spawn` item on the row or in More at 390 px.
  - `OVERFLOW_ORDER` is the old order without `spawn`, and every key in it names an item.
  - Lab leads the first `sep` group after the contexts.
  - The Default_Tools list holds `place`.
  - The page boots with no `#spawnPopover`, `[data-tb-pop]`, or `#elementPickerOverlay`, and with no error.
  - `adopt` drops an unknown popover child with one warning.
  - Shift+click on a fine pointer places the palette's armed element and charge at the cursor (Req 43.6).
  - The palette shows 16 element toggles and 3 charges (Req 43.7) and names Shift+click on a fine pointer only (Req 43.11).
  - The Centre_Place button is 44 × 44, reachable by Tab and the arrows, activated by Enter, and named with the armed symbol. One activation sends one `addAtom` near the Fit_Rect centre at the slab depth, notifies `onAtomPlaced` once (the recent list, Edit_Undo, `placeBlip`), and keeps the palette open. A full view sends nothing and fills the status line (Req 43.8–43.10, 43.16).
  - The drawer catalog's OH⁻ +Spawn adds O at q −1 and H (Req 43.12).
  - The `spawn`-based popover tests now target the About_Sheet (`brand`), so Escape, an outside press, Tab into the content, and an overflowed popover item opening its own popover stay covered.
  - `scripts/iconComposites.test.js` and `uiIcons.test.js` pass on the rebuilt `src/icons.json`.
- **Retired references (35).** A search over `src/`, `scripts/`, `README.md`, and `THIRD_PARTY_NOTICES.md` for `spawnPopover`, `spawnElementSelect`, `spawnChargeSelect`, `btnSpawnSelected`, `btnOpenPicker`, `btnSpawnProton`, `btnSpawnHydroxide`, `elementPicker`, `data-tb-pop`, `POPOVER_ID`, and `atom-plus` finds nothing (Req 43.17).
- **Kernel gates (35).** `npm run check` re-runs the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity, which stay byte-identical (Req 43.18).
- **Live check (35).** A Playwright pass on the served sandbox at 1024 × 768 with touch and at 1280 × 800 with a mouse.
  - Place a tap on empty space, then the Centre_Place.
  - On the desktop, a Shift+click under the Slingshot places the armed element at the cursor.
  - No Spawn control shows on the row, in More, or in the page.
  - Screenshots go into `.check/`.
  - A diagnostic and smoke pass, not an assertion suite.

### Tablet round 2 follow-up tests (tasks 36–37)

- **Boot-stage model (36.3).** `bootStages.test.js` (node, fast-check): Property 56. The generators include every completion order, repeated reports, a `frame` before the scene, a failure in each stage, and tick gaps around the Stage_Timeout. An example checks the six keys and their order.
- **Page order (36.3), node, static.** A test that parses `src/index.html` checks that:
  - `#bootCss` comes before every `<link rel="stylesheet">` and every `<script>`, and `<head>` holds no external stylesheet or script;
  - `#startupLoader` is the first element of `<body>`, named `Starting Quantum Atomic Sandbox`, with the `role="status"` line, six stages with `styles` in progress, the hidden alert block with its Retry button, and the static reload link;
  - the hide rule excludes only `#startupLoader` and `#liveReloadPill`, and `#appShell` starts with `aria-busy="true"` (Req 44.2, 44.3, 44.13, 44.14).
- **Controller (36.3), browser, on a fixture copy of the loader markup and `#bootCss`.** The test checks that:
  - each `done` updates the list and the stage line;
  - Page_Ready sets `data-ready` once and `aria-busy="false"`;
  - after Page_Ready the element at the loader's centre is a page element, the loader is `hidden` after the fade, and it is hidden at once under a Reduced_Motion stub;
  - a failure fills the alert with the stage label, focuses Retry, and logs once, and Retry calls `reload` on an injected location;
  - a fake clock past 45 s fails the current stage as timed out;
  - one `qas:boot:<key>` mark per stage and `qas:ready` are added, with one boot line in the console (Req 44.4, 44.5, 44.8, 44.11, 44.12, 44.16–44.20, 44.23).
- **Viewports (36.3).** At 390 × 844, 768 × 1024, 1024 × 768, and 1280 × 800 the loader fits with no scroll, and Retry is at least 44 × 44 (Req 44.15).
- **Sim_Worker client (36.3).** A port that fires `error` before `ready` rejects `ready` and reports `kernel` failed. A `booting` message reports `worker`. The node-branch worker posts no `booting`, so the parity runs are unchanged.
- **Live reload (36.3).** With the loader up, the pill from `showPill` is the element at its own centre. `liveReload.test.js` passes unchanged (Req 44.21, 44.22).
- **Gate scope (36.2, 37).** The four checks run before and after the `.env` change. Their counts are recorded in §37, and no `.check/` path is reported afterwards (Req 19.15–19.18).
- **Kernel gates (37).** `npm run check` re-runs the Golden_Test, the start-of-feature hashes, and CLI/Wasm/Worker parity, which stay byte-identical (Req 44.26).
- **Live check (37).** A Playwright pass on the served sandbox at 1024 × 768 with touch and at 1280 × 800 with a mouse, each unthrottled and throttled.
  - *Throttling.* Through a CDP session: `Network.emulateNetworkConditions` with Chrome DevTools' 3G preset (formerly "Fast 3G": 562.5 ms latency, 180 000 B/s down, 84 375 B/s up) and `Emulation.setCPUThrottlingRate` at rate 4.
  - *Frames.* `Page.startScreencast` (or a `page.screenshot` loop) captures a frame about every 50 ms from navigation until 1 s after Page_Ready, into `.check/cfui-37/`.
  - *Visibility trace.* An init script records on every animation frame until Page_Ready whether any of these is visible (`checkVisibility({ visibilityProperty: true })`): the page heading, `#aboutSheet`, the Developer_Drawer sections, the Floating_Panel content, `#expGuideHud`, `#speedBadge`, or `#tensionHud`. The trace must show none of them, and the frames must show only the loader and then the styled shell.
  - *Forced failures.*
    - Abort one app module with `page.route`.
    - Abort the Wasm fetch with `context.route('**/*.wasm')`. If the worker's fetch is not intercepted, record that and force a timeout with `page.clock` instead.
    - Each run must show the stage-named message and a focused Retry. Lifting the route and pressing Retry must reach Page_Ready.
  - *Also:* the Live_Reload_Pill above the loader, a `?live=off` load, and a Reduced_Motion load.
  - *Timing.* The stage marks and the time to first frame are recorded in §38.
  - A diagnostic and smoke pass with the visibility trace as its one assertion.

### Tablet round 3 tests (tasks 38–42)

PBT does apply to this round where the logic is pure and input-varying: the Group_Layout and its open/close model, the element tones, the Periodic_Grid, the placement routing, the display charge, and the two settings (Properties 57–62). The additions add the Scene_Readout's face and slot, the Auto_Speed control loop, the Display_Rate, the physics-neutral Sim_Speed, and the two records (Properties 63–70). The rest is DOM, drawing, or a diagnosis, covered by examples, browser tests, and the live check.

- **Groups (38.4).**
  - Node: Property 57 (`toolbarGroupLayout.test.js`). Examples: the row order and the App group's brand glyph (Req 45.1, 45.7); the `GROUPS` membership against the glossary lists, with every `TOOLBAR_ITEMS` key in exactly one group or pinned (Req 45.2); each tint ≥ 3:1 against the bar (Req 45.3); `groupFace` for each group and for each Tool id as the active Tool (Req 45.4, 45.5); the expected layouts of §39 at the four reference widths with the measured widths.
  - Browser (the migrated `app-toolbar-groups`, `-compact`, and `-keys` tests, and the reach-through-group updates of the other toolbar tests in §39): a tap opens a tray and closes the other; a member runs and closes the tray; Place from the Build tray opens the Element_Palette; an outside press and Escape close, and Escape returns focus; the long-press tooltip leaves the group closed; Enter, Space, and ArrowDown open and focus the active member; arrows, Home, and End inside the tray; `aria-expanded`, `aria-controls`, and the tray's group name; 44 px targets; no animation under a Reduced_Motion stub; no tray open after a reload; the Tool_Chip unchanged while autohidden (Req 45.8–45.33).
- **View and Sound groups (38.4).** Browser: the View group order (Req 46.1). The Projection_Toggle switches 2D and 3D, keeps the Selection and the scene, refits, persists `mode`, and shows 2D or 3D on its face (Req 46.2–46.4). The drawer shows "Locality" and no 2D/3D select (Req 46.5). The Lobe_Style and Orbital_Colour controls and the drawer radios stay in sync before the next frame (Req 46.6–46.9). Both are disabled with the reason while clouds cannot draw (Req 46.10). No View control posts a Command (Req 46.11). The Mixer_Shortcut opens the drawer at the mixer with focus on its summary.
- **Chamber view (38.4).** The name, the label "Chamber", the widened button, and the description (Req 52.1, 52.2, 52.4). The legend heading while in effect (`rendererTracks.test.js`, Req 52.3). The persistence and the disabled face unchanged (Req 52.5).
- **Element colours (40.4).**
  - Node: Property 58 (`splatElementTone.test.js`), plus an exhaustive pass over Z 1–118 that writes the measured contrasts for §41 (Req 47.19); the Combined_Mode backdrop check (Dark_Tone edge ≥ 1.5:1 against the backdrop at its peak opacity); the `splatLobeTone.test.js` CPU emulation re-run with element tones, so that the − phase owns its lobes by sign as it does by colour today (Req 47.6); Property 62's `orbitalColour` half.
  - Browser: both values draw on the WebGPU path and the Canvas fallback (Req 47.12); a Phase_Colour Orbital_Gallery frame matches its pre-change capture (Req 47.10); Density_Mode frames are unchanged (Req 47.11); the tooltip text (Req 47.16).
  - Perf: the harness re-runs both settings (Req 47.17).
- **Flicker and the Subatomic_Switch (39.4).**
  - Node: Property 61 (`splatChargeDisplay.test.js`). An example that the lobe instance order is the same for one scene given in two atom orders (Req 50.5). Examples for each hold the diagnosis adds (Req 50.6).
  - Integration: the verification run of §43 on both paths and in both scenes (Req 50.9).
  - Browser: the Composition_Section row text and button, the Radiation toggle first and pressed while on, one `subatomic` Command per activation, the requested state on all three switches until a Snapshot confirms it, a reset updating all three, the reasons naming the nearest switch, the names stating the effect, the no-worker message, and the decay-off note beside the switch: the switch mounted after `#inspStabilityTag`, `#inspStability` with `data-decay="off"` for a radioactive atom with the layer off, and `DECAY_OFF_WHY` naming the Inspector's switch (Req 51.1–51.11).
- **Palette and placement (41.3).**
  - Node: Property 59 (`periodicLayout.test.js`) and Property 60 (`atomPlacer.test.js`). Property 45 re-run over the 118 symbols (Req 48.2, 48.18). An exhaustive pass over the 118 elements for the inert mark and the Half_Life_Badge, against the Kernel_Element list, `PLACE`, and the half-life data (Req 48.8, 48.10, 48.11).
  - Browser: the grid at 1024 × 768 arms on one tap. At 390 × 844 and 768 × 1024 a press shows the Magnified_Row, which a tap arms (Req 48.4–48.6). The Element_Detail_Line for Fe, U, and Og, with the marker and the `placementWhy` tooltip (Req 48.12, 48.13). Arrow keys across the grid and the f-block rows (Req 48.14). The Charge row, the Centre_Place, and Shift+click still place (Req 48.15). The Tool_Chip and the Mode_Chip show "Xe" (Req 48.16). The palette fits the four viewports (Req 48.17). The Inspector label for an Inert_Stand_In (Req 48.9).
  - Through the worker (subatomic-expansion task 13.3 has landed): a placed ²⁹⁴Og is one `addAtomZ` with `neutrons` 176, and it draws, labels, and voices as Og (Req 49.2, 49.6). A refusal shows its text and leaves no page atom (Req 49.5). Before the channel exists, the 97 cells read "not yet placeable" (Req 49.7). A session with palette placements replays on the CLI with an equal state hash (Req 49.9). The Golden_Test and the Start_Hash_Test are unchanged (Req 49.10, Property 1).
- **Scene_Panel (43.3).**
  - Node: Property 70's panel half (`panelState.test.js`). Examples: `sceneFacts` for `knallgas_3d`, `hf_water`, `water_sphere` (with `k_iso`), a depth-0 scene, and a seeded load (Req 54.17). The bath label's checks are task 45.3's, since task 45.2 wires it.
  - Browser: the panel starts closed, opens from the Scene group and the readout as a `window` with focus on its header, comes out of a Hide_All alone, and reopens after a reload in its last state (Req 54.1–54.7). The moved ids still send `bath` and `gamma` and still take Heat, Cool, and a scene load (Req 54.8, 54.9). The Thermostat switch sends 0 and then the kept γ (Req 54.10, 54.11). A ceiling choice with Auto_Speed off sends one `speed` (Req 54.13). The time-scale line (Req 54.14). The Decay_Speed_Control shows only with the layer on and agrees with the Inspector's (Req 54.15). `#chkSubatomic` works from the panel (Req 54.16). Reset (Req 54.19). The bar summary (Req 54.20). A Command recorder sees only `bath`, `gamma`, `speed`, `subatomic`, `decayScale`, and the scene load (Req 54.21). The drawer's pointer, and no speed, bath, γ, or subatomic control left in the drawer (Req 54.22–54.24). 44 px targets and keyboard operation (Req 54.25).
- **Auto_Speed (44.4).**
  - Node: Properties 65–69 and Property 70's `auto` half. Examples: from max, one jump to the ladder level under 0.9 × S / 60; a ceiling below the Governed_Speed clamps it at once; turning Auto_Speed off sends the ceiling; the Finger_Speed_Map gives the same velocity at two Governed_Speeds (Req 56.6); an aim freezes the governor and the release warms it up; a window with no new Snapshot counts nothing; the reasons.
  - Browser: the Auto_Speed switch, its name, and its persistence; the governed line in the panel; a forced Render_Lag (a stubbed render rate) lowering the speed that the next Snapshot then shows (Req 55.26, 55.27).
  - Integration: a session recorded with Auto_Speed on replays on the CLI from the worker's log with the same final hash (Req 56.5). `npm run check` unchanged (Req 56.4, Property 1).
  - Perf: the Auto_Speed rows under Performance budgets (Req 56.8–56.10).
- **Scene_Readout (45.3).**
  - Node: Properties 63 (with the missing-bath case) and 64, and Property 70's `readout` half.
  - Bath from the kernel (Req 53.23, 53.25, 54.27). In the browser with a stubbed mirror: `SimState.kernelBathTemp` 3000 while `SimState.bathTemp` is 1500 shows "Bath 3000 K" at the next refresh; a mirrored Snapshot with a new bath updates `#labelTemp` and the domain line; a slider move shows its value at once, and the next Snapshot keeps it. Through the worker on the vendored Wasm_Build: methane_burn_3d after its pulse fires shows "Bath 3000 K"; peroxide_decomp shows "Bath 220 K", with `#labelTemp` and `#sliderTemp` at 220 K, not 450 K.
  - Browser: the readout beside the Scale_Bar in 2D and 3D at the four viewports, with its box clear of the gizmo, the Rate_HUD, the Toolbar and Toolbar_Handle, the Mode_Chip, and the chamber legend (Req 53.1, 53.14); a re-placement after a resize, a 2D/3D switch, a Toolbar drag to the bottom-left, the Place_Tool's Mode_Chip, and the Chamber view (Req 53.17); the expand toggle and its persistence (Req 53.10–53.12); a tap opening the Scene_Panel (Req 53.13); "paused" while paused (Req 53.7); no Command posted (Req 53.19); 44 px targets and the name in words (Req 53.20); no `#speedBadge` (Req 53.21).
- **Checkpoint 42 live check.** A Playwright pass on the served sandbox at 390 × 844, 768 × 1024, 1024 × 768, and 1280 × 800 with touch (CDP touch emulation), plus 1280 × 800 with a mouse. It checks:
  - the Group_Layout at each width against the table of §39, with no wrap;
  - reach to every control in at most two taps;
  - the tray rules;
  - the Tool_Chip while autohidden;
  - the View group's Projection_Toggle;
  - Element_Colour and Phase_Colour on `water_liquid` and an iron atom;
  - placing Xe, U, and Og;
  - the iron flicker verification;
  - the Subatomic_Switch from the Radiation group and from the Inspector, with a source emitting after it;
  - the Chamber view and its legend;
  - the Scene_Readout in 2D and 3D, collapsed and expanded, with and without the Chamber view, against §45's placement table;
  - the Scene_Panel opened from the readout and from the Scene group, with a bath, Thermostat, and ceiling change;
  - Auto_Speed on `water_liquid` at the max ceiling, recording the Governed_Speed, its reason, and the render rate for 30 s.

  Screenshots go into `.check/cfui-42/`. It is a diagnostic and smoke pass. Its assertions are the no-wrap check, the two-tap reach, the flicker check, and the readout's obstacle check.

### Performance budgets (Requirement 18)

**Reference_Device.** Playwright Chromium, headless, with a 1024 × 768 CSS px viewport (tablet landscape) at device scale factor 1, on the served sandbox page (`http://localhost:6342/sandbox`, cross-origin isolated, so snapshots use the SharedArrayBuffer triple buffer). Every result records the host machine model, OS, CPU, memory, browser version, the page's WebGL renderer (GPU), and the canvas size.

**Reference scenes.** No catalog scene has exactly 200 or 400 atoms. The nearest are `knallgas_3d` (192 atoms; also `water_vapor` and `nh3_hcl`) and `water_liquid` (384 atoms; also `neutralization_3d` and `caf2_precipitate`). `water_liquid` is the heavy scene because it is a dense bonded liquid, the most bonds to draw at that size.

| Budget | Req | Scene | Measured | Target | Pass rule |
|---|---|---|---|---|---|
| Render fps, ~200 atoms | 18.2 | `knallgas_3d` | drawn frames per second over 5 s at 1× sim speed | ≥ 60 fps | ≥ 57 fps (5 % for vsync and timer jitter) |
| Render fps, ~400 atoms | 18.3 | `water_liquid` | as above | ≥ 30 fps | ≥ 28.5 fps |
| Sim isolation | 18.4, 56.9 | `knallgas_3d`, 1× and max speed, Auto_Speed off (from tablet round 3, `ui.scene` seeded with `{ auto: false }`) | Sim_Worker steps/s (snapshot frame counter) over 5 s, without and with a 50 ms busy-wait in every render callback | unchanged | \|Δ\| ≤ 5 %, and the slowed render fps at most half the normal one (otherwise void) |
| Selection latency | 18.5 | `knallgas_3d` | tap an atom: frames from the handled pointerup to the first drawn frame with the Selection | ≤ 1 frame | median of 10 trials |
| Trap Command latency | 18.5 | `knallgas_3d` | ms from the timestamp of the pointermove that starts the drag to the posted `trap` Command | ≤ 16.7 ms (one frame) | median of 10 trials |
| Trap drawn latency | 18.5 | `knallgas_3d` | frames from that handled pointermove to the first drawn frame whose snapshot has the Trap applied (`cmdSeq`) | ≤ 1 frame (**tail accepted**) | median of 10 trials |

**Trap drawn latency tail (accepted at checkpoint 13).** The harness measured a median of 2 frames and a max of 3 frames against the ≤ 1 frame target, so this one budget row fails. The maintainer accepted the tail as-is for Phase 1 (checkpoint 13 feedback), because a Command is posted within 1.7 ms (the Trap Command latency row passes) and the extra frames are the worker's apply-at-frame-boundary plus the Snapshot round trip, not a main-thread stall. The checkpoint 20 verification treats this row as a known, accepted failure: the perf harness still runs and reports it, and it does not block the checkpoint.
| Slingshot latency | 18.5 | `knallgas_3d` | frames from the long-press aim start to the first drawn frame showing the aim | ≤ 1 frame | median of 10 trials |

**Auto_Speed rows (tablet round 3 additions, task 44.3; Req 56.8–56.10).** `scripts/perf/perfAutoSpeed.js` reads the governor's sends from the page.

| Budget | Req | Scene | Measured | Target | Pass rule |
|---|---|---|---|---|---|
| Auto_Speed quiet | 56.10 | `knallgas_3d`, 1× ceiling, Auto_Speed on | Governed_Speed changes over 20 s after the load settles | 0 | 0 changes while the 200-atom render budget holds; when it fails, the row reports the changes and is void |
| Auto_Speed render-bound | 56.8, 56.10 | `knallgas_3d`, max ceiling, Auto_Speed on, the 50 ms busy-wait in every render callback | Governed_Speed changes over 20 s, and the final Governed_Speed | the Render_Bound latch: one lowering and one return | ≤ 2 changes, and the final speed is max |

A frame count of 1 means the first frame that begins after the page handles the event shows the effect; the frame already under way when the event is handled counts only if it shows it. Each latency row also reports the end-to-end ms from the event's own timestamp. The harness (`node scripts/perf/simFps.js`, Requirement 18.6) prints the Reference_Device and this table, writes a JSON result to `.check/perf/`, and exits non-zero when a budget fails. At checkpoint 20 the only expected failure is the accepted trap-drawn latency tail above; any other failing row blocks the checkpoint.

### Integration and smoke tests

- `npm run check` runs the cargo tests, the Golden_Test and Start_Hash_Test (Property 1), `capture-start --check`, and the CLI/Wasm/Worker parity and replay gates (Property 2), now including damped-trap command files (task 19.17). Because the damped Trap is additive, the no-input Golden and start-hash results are unchanged; task 19.20 re-proves this after the kernel change.
- The performance harness reports the render fps, isolation, and latency budgets on the Reference_Device (Phase 1) and the Splat_Renderer budgets with fallback (Phase 2).
- The check-only spec scopes `node scripts/spec.js code lines`, `node scripts/spec.js tests`, and `node scripts/spec.js imports` enforce the 150-line code limit, the 300-line test limit, and the import-alias rules without rewriting files; a review item confirms no code starts or stops the server on port 6342. `node scripts/spec.js all` is not run from a task because it formats and lint-fixes across the repository (Req 19.6). From tablet round 2 these scopes, plus the docs line check run through `check(ROOT, 'docs')` (§37), form the File_Size_Gate that each checkpoint runs after the tests pass (Req 19.9–19.14). From the tablet round 2 follow-up the gate skips the `.check/` scratch folder through `SPEC_IGNORE_DIRS` (Req 19.15–19.18).
- A live Playwright pass at 1024 × 768 and 768 × 1024 drives the served sandbox, exercises the reworked panels, pointer grab with each Tool (Optical_Tweezer, AFM_Tip, Force_Hand), the device-default Tool, the Slingshot, the extended trap visualization, the composite tool icons, the Toolbar_Overflow, fullscreen, selection, and paused freeze, and captures screenshots for the maintainer (checkpoint 20).

### Why some criteria have no property

DOM structure, toolbar and panel interaction, icon rendering, accessibility, the Lab_Gallery and Developer_Drawer layout, the fullscreen toggle, the trap-visualization drawing (its style and anchor math do have Property 14), the selection-highlight drawing, WebGPU splat rendering, the focal-slab visuals, the orbital-cloud drawing and Cloud_Mode switch (its fit data and density sum do have Properties 19 and 20), the Lobe_Style lobe drawing (its persistence and silhouette asymmetry do have Properties 25 and 26), and the audio synthesis itself (its pure aggregation, voice-budget, quantisation, loudness, temperature-coupling, Element_Note ordering, Isotope_Step, Element_Chord content, Contact_Partner clicks, minimum-image midpoint, split-budget logic, per-channel silence and Calm caps, and the four-fader mixer migration do have Properties 27–38, and the limiter ceiling, sub-linear loudness, Element_Chord determinism, Soft_Start fade-in, and the muted-channel silence are checked by OfflineAudioContext renders, while the mixer's per-channel faders, meters, and tablet layout are component tests) are either fixed-structure or side-effecting and do not have a meaningful "for all inputs" statement; they are covered by example, component, and integration tests.

For tablet round 1, the pure, input-varying logic has Properties 39–53 (the gesture arbitration, the grid level and scale label, the ghost fade and cull, the rubber-band settle and pan limit, the erase target and palette order, the closed-panel and direct-transition state, the Canvas_LOD partition, the audio arm persistence, the Tool_Channel silence and tether-hum monotonicity, and, from the plan review, the Zoom_Fit geometry, the refit rule, the Tool_Chip face and tap, and the Mode_Chip visibility). The refit triggers, the Interaction_Context group layout, the Explore_Tool routing, and the two-finger Camera under the editing Tools are wiring or fixed structure and are covered by browser, component, and router tests. The rest of the round — the grid and scale-bar drawing, the box-boundary and ghost drawing, the Place/Erase routing and the Element_Palette and About_Sheet DOM, the toolbar labels, handle, Brand_Button and overflow-close, the Panel_Grip and direct-transition buttons, the Renderer_Readout and the disabled toggle, and the interaction-sound playback — is fixed-structure or side-effecting, covered by example, component, and integration tests, with a live Playwright tablet pass for the whole round (checkpoint 33).

For tablet round 2, the Centre_Place point search and the single armed state have Properties 54 and 55. The retirement itself (an item, a popover, an overlay, and their wiring removed) is fixed structure, covered by examples and a reference search. The File_Size_Gate timing is a process rule checked by running the gate at checkpoint 35, so it has no property.

For the tablet round 2 follow-up, the boot-stage model has Property 56: its order, its failure and timeout rules, and the single Page_Ready. The other parts are covered by example, browser, and live checks:
- The page order and the hide rule, the loader's markup, its name and fade, Retry, and the timing marks are fixed structure or side effects.
- What paints before Page_Ready depends on the browser and the network, so the throttled frame capture and visibility trace at checkpoint 37 cover it.
- The File_Size_Gate scope is clearstack configuration, checked by running the four checks before and after.

For tablet round 3, the pure logic has Properties 57–62: the Group_Layout with its open and close model, the element tones, the Periodic_Grid, the placement routing, the display charge, and the two settings. Z_Placement's kernel behaviour and parity are subatomic-expansion's Properties 33 and 6, and the byte-identity of the existing paths is Property 1, re-run. The other parts are covered by example, browser, and live checks:
- The group order, membership, tints, faces, keyboard and ARIA, the View and Sound items, the Chamber view name, and the Subatomic_Switch rows are fixed structure.
- The lobe drawing in both colours, the backdrop, and the Phase_Colour pixel identity are rendering, covered by the Orbital_Gallery and pixel comparisons.
- The flicker diagnosis is a measurement, and its verification run is an integration check.
- The Placement_Defaults and their rule are subatomic-expansion's (its Property 39). This spec checks its cells against the `place` records exhaustively over the 118 elements, which covers the whole domain.
- The documentation criteria (Req 45.34, 47.19, 49.11, 50.1, 50.2, and 52.6) are checked at review.

For the tablet round 3 additions, the pure logic has Properties 63–70: the readout's face and slot, the Auto_Speed invariants, response, and settling, the Display_Rate, the physics-neutral Sim_Speed, and the two records. The other parts are covered by example, browser, integration, and live checks:
- The Scene_Panel's sections, the moved ids, the Thermostat switch, the openers, the drawer pointer, and the readout's wiring are fixed structure or a few fixed states.
- The Scene_Facts have a handful of scene cases, so examples cover their whole domain. The bath shown is the kernel's mirrored value: its wiring is a few fixed states (examples), and subatomic-expansion's Property 48 covers the Snapshot path.
- The Golden_Test, the start-of-feature hashes, parity, and the CLI replay of an Auto_Speed session are integration checks, and Property 1 re-runs.
- How much Auto_Speed helps a real tablet depends on the device, so the perf rows and the checkpoint 42 live check report it rather than assert it.
- The documentation criteria (Req 53.22, 54.26, 55.28, and 56.11) are checked at review.
