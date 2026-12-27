# Tier 8: Science Communicators, Video Creators & Interactive Textbook Authors

**Target Audience:** YouTube science educators, Substack writers, curriculum designers, and teachers.  
**Default Toolbar Preset:** `embed / guided (Locked Camera, Checkpoints, Clean Canvas, Optional Minimal Controls)`  
**Pedagogical / Scientific Goal:** Turn QAS from a standalone app into a linkable, embeddable, step-through visual storytelling engine where viewers can pause the 'video' and grab the atoms themselves.

---

## T08-S01: One-Click 'Copy Shareable State' URL

- **QAS Readiness:** `Engine Needed (`qas.env.v1`URL serializer)`
- **User Story:** As a teacher who just arranged a custom set of molecules and temperature, I want to click 'Share' and get a permanent URL that reopens the exact same atoms, temperature, camera zoom, and toolbar setup.
- **Touch / Control Flow:** Configure scene → click Share → paste `?cfg=...` link into Slack/Canvas/YouTube description.
- **Chemist's Verification Criterion:** Reloading the URL reproduces bit-for-bit identical initial positions, seed, temperature, and UI layout.

## T08-S02: Guided Checkpoint Step-Through for Video Explanations

- **QAS Readiness:** `Engine Needed (`timeline.checkpoints` + `postMessage`)`
- **User Story:** As a science YouTuber, I want to author a `qas.env.v1` JSON with 4 timed checkpoints (auto-pausing with captions and camera focus) so I can narrate a reaction step-by-step and then drop the link in my video description.
- **Touch / Control Flow:** Step Next/Prev through checkpoints; viewers can break out of the tour at any moment with the Hand tool.
- **Chemist's Verification Criterion:** Deterministic seed guarantees every viewer hits the exact same reaction event at checkpoint step $N$.

## T08-S03: Clean Embed Mode for Blog Posts & Interactive Articles

- **QAS Readiness:** `Engine Needed (`?mode=embed`)`
- **User Story:** As a Substack or interactive-textbook author, I want to embed a 600×400 live QAS iframe with zero chrome except Play/Pause, Reset, and a single Temperature slider, so readers experiment inline.
- **Touch / Control Flow:** Embed `<iframe src='https://qas.tn42.com/?env=...&mode=embed'>` with `ui.toolbar.controls: ['play-pause','reset','temp-slider']`.
- **Chemist's Verification Criterion:** Zero console errors, responsive canvas resize, and strict sandboxing with no scroll-jacking.

## T08-S04: Split-Screen 'What If?' Comparison Links

- **QAS Readiness:** `Engine Needed (dual iframe or preset switcher)`
- **User Story:** As a curriculum designer, I want to link two side-by-side embeds that differ ONLY in one environmental variable (e.g., 298 K vs 600 K, or 2400 pm vs 1200 pm box) to isolate cause and effect.
- **Touch / Control Flow:** Host page sends synchronized `qas:play` / `qas:step` via `postMessage` to both iframes.
- **Chemist's Verification Criterion:** Both embeds run the identical kernel and seed; observed divergence is 100% due to the single changed environmental variable.

## T08-S05: Deterministic Frame-Accurate Recording Export for Video Editors

- **QAS Readiness:** `Config-Only (Playwright +`postMessage`step)`
- **User Story:** As a video creator, I want to step QAS frame-by-frame via `qas:step` and capture crisp 60 fps PNG/WebM frames without real-time dropped frames.
- **Touch / Control Flow:** Drive embedded QAS with `qas:step` in headless Chromium / Playwright; composite with narration.
- **Chemist's Verification Criterion:** Frame output is 100% deterministic for a given seed and environment JSON.

## T08-S06: Classroom Kiosk Lock (Prevent Accidental Nuke/Erase)

- **QAS Readiness:** `Engine Needed (`ui.mode: 'kiosk'`)`
- **User Story:** As a middle school teacher handing tablets to 30 kids, I want to link a lab where the Erase tool and Subatomic tab are hidden so students stay focused on today's acid-base activity.
- **Touch / Control Flow:** Load URL with `ui.toolbar.allowedTools: ['hand', 'pan']` and `panels: ['hud', 'species']`.
- **Chemist's Verification Criterion:** Hidden tools cannot be invoked by touch or keyboard shortcuts while kiosk/guided mode is active.

## T08-S07: Interactive Quiz / Lab Verdict Webhook

- **QAS Readiness:** `Engine Needed (`qas:verdict`postMessage)`
- **User Story:** As an online course builder, I want QAS to emit a `qas:verdict` event when a student successfully sparks Knallgas or builds a stable ⁴He atom, so my LMS can check off the lab step.
- **Touch / Control Flow:** Student manipulates atoms until built-in verdict (`T24`, `T47`, etc.) transitions to PASS; host page receives `qas:verdict`.
- **Chemist's Verification Criterion:** Verdict is evaluated from real simulation state (molecule graph / nuclide identity), never a fake button click.

## T08-S08: Annotation Callout Anchored to a Moving Atom

- **QAS Readiness:** `Engine Needed (`highlightAtomIndices`+ label pin)`
- **User Story:** As a presenter giving a live lecture, I want to pin a visual ring or callout to a specific atom (e.g. the transferring proton in NH3 + HCl) so the audience's eye never loses it in thermal motion.
- **Touch / Control Flow:** Click atom → Pin highlight, or declare `highlightAtomIndices: [17]` in checkpoint JSON.
- **Chemist's Verification Criterion:** Highlight ring tracks the atom's real 3D projected coordinates smoothly at 60 fps across periodic boundary wraps.

## T08-S09: Honesty & Scope Disclosure Badge on Every Embed

- **QAS Readiness:** `Ready (bottom-right disclosure badge)`
- **User Story:** As a science communicator who gets fact-checked by chemists in the comments, I want every embed to keep the subtle 'classical kernel / illustrative orbitals' disclosure visible and clickable to the physics contract.
- **Touch / Control Flow:** Bottom-right status pill links directly to `docs/physics-engine.md` / `PHYSICS_CONTRACT.md`.
- **Chemist's Verification Criterion:** Eliminates ambiguity about what is computed dynamically vs. illustrated.

## T08-S10: Audio-Sonified Export for Accessibility & Podcasts

- **QAS Readiness:** `Ready (`scripts/diag/audioClips*.js`)`
- **User Story:** As an accessibility advocate or podcast producer, I want to render the physical collision/radiation audio track alongside a scene so blind or visually impaired students can hear reaction onset and decay bursts.
- **Touch / Control Flow:** Enable Audio Mixer or run `audioClips` generator on any `qas.env.v1` scene.
- **Chemist's Verification Criterion:** Audio events map 1:1 to real collision impulses and nuclear decay timestamps.
