# Open Decisions — Checkpoint 2 Confirmed

Confirmed by the maintainer on 2026-12-28 before Phase B begins.
Overrides and expansions are noted inline.

---

## OD1 — Picker layout ✓

Responsive sheet: side sheet in landscape ≥ 768 px, bottom sheet otherwise.

## OD2 — Card activation ↑ EXPANDED

Card tap expands the card to full-row within the sheet (larger thumbnail,
title, hook visible). The expanded card shows three load actions:

- **Load** — `loadClassicExperiment(id, { frame: true })`
- **Auto-trigger** — `loadClassicExperiment(id, { autoTrigger: true, frame: true })`
  (for scenes with an ignition; hidden when `trigger` is false)
- **Start paused** — load then immediate pause, for fast-acting experiments
  where the user wants to step through manually

A second tap on the already-expanded card collapses it. Guided labs show
**Start lab** instead of the three load actions. This replaces the separate
Lab_Details view for Free_Scenes; the expanded card IS the details.

## OD3 — Experiment_HUD ✓

Retired. Chip and Experiment_Details carry its role.

## OD4 — Chip placement ✓

Bottom-left of the canvas (already implemented).

## OD5 — Rating scale ✓

1–5 with words Very light … Very heavy.

## OD6 — Tablet_Factor ✓

2 (retune after a real tablet session if needed).

## OD7 — WebGPU measurement ✓

Null until a headed or WebGPU-enabled run fills it.

## OD10 — Starter scene ↑ REVISED

The starter should be immediately obvious: one angry little thing reacts in
a big way. Use `hf_water` (2 atoms, H and F already close) or `mol_hf` with
a single "push them together" step. The multi-step tutorial concept
(linkable, educator-shareable, bath temp changes, curriculum hooks) is the
right long-term direction and maps directly to Phase B's guided lab system —
build it as the first Launch_Lab rather than a special-cased starter.

`lab_water` (the new Rust scene with H₂/O₂ apart) is deferred; the
feasibility sweep is not needed for Phase B launch.

## OD11 — "Build a water molecule" scene ✓

Empty box, user fills with Place.

## OD12 — Tritium counting ✓

Aimed β⁻ source to reach 10 counts; step teaches range.

## OD13 — Welcome back ↑ REVISED

Defer step-level "done before" tracking. Near-term goal: persist and restore
full page state (scene id, bath, layers settings) on reload — session resume.
This is more immediately useful and does not require the Lab_Engine.
Curriculum-quality progress tracking is a later stretch goal.

## OD14 — Returning default scene ✓

`hf_water` as today.

## OD15 — Celebration sound ✓

Rising triad on the `cue` channel.

## OD16 — Scoring ✓

None; hints and Show_Me counts recorded but no score shown.

## OD17 — Reset during a lab ✓

Reset restarts the lab at step 1.

## OD18 — Validation engine ✓

Subset JSON Schema interpreter + semantic checks.

## OD19 — Thumbnail format ✓

WebP captured in Chromium.

## OD20 — Unknown package keys ✓

Reject (`additionalProperties: false`).

## OD21 — Link limit ✓

4,000 characters for the fragment.

## OD22 — Imported package persistence ✓

Session-only.

## OD23 — Catalog scenes as Free_Scenes ✓

Every catalog entry is a Free_Scene; guided labs only for the Launch_Labs.

## OD24 — Inline scenes ✓

Deferred to Phase D.

## OD25 — Lab_Details step detail ✓

Show Lab_Goal and step count, not every instruction, before Start.

## OD26 — "Into the beam" placement ✓

Sixth Launch_Lab, after "Turn iodine into xenon", Advanced. The light-volume
rendering question for the Beam_Target_Scene is a separate concern for
subatomic-expansion group 15.

## OD27 — "Turn iodine into xenon" scene ✓

Beam_Target_Scene with beam off at load; user places iodine, turns beam on,
then stops it to watch ¹²⁸I decay with no new captures.

## OD28 — Optional second goal ↑ OVERRIDDEN

The Bonus_Goal becomes a **skippable last step** rather than a separate
goal with its own latch. Simpler model: it is Lab_Step n+1 with a Skip
button, counts toward "Step k of n+1", and completing it is recorded in
progress. The separate `labEngineBonus.js` module and the `bonus` engine
status are not needed.

## OD29 — "Into the beam" decay clock ✓

Fixed for gold (¹⁹⁸Au 2.695 d shown as ~1 s at 1×). The Decay_Speed_Control's
Auto mode remains available as a user-accessible option in the UI.

## OD30 — New leaf names ✓

Use correct vocabulary (`transmuted`, `placed`, `beam`, `analysis`) in the
JSON and the code. Provide plain-language aliases and layman-readable labels
in all UI surfaces (coach instructions, Lab_Details, Import_Review) wherever
the technical term would confuse a non-specialist.
