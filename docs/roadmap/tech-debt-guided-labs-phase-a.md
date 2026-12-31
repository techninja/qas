# Tech Debt — Guided Labs Phase A

Items deferred from `feat/guided-labs-phase-a` for a future sprint. Each is
an optional (`*`) task from `.kiro/specs/guided-labs/tasks.md` that was
skipped for speed. Pick any of these up as a standalone clean-up sprint.

---

## IOU-1 — `experimentChipAnchor` unit tests

**Spec task**: 1.4 (anchor sub-task)  
**File**: `src/sim/experimentChipAnchor.js`  
**What's missing**: A property test that generates random chip sizes, viewport
sizes and obstacle rectangles and asserts the returned position keeps the
8 px gap and stays inside the viewport. The pure function is already written;
it just needs a `experimentChipAnchor.test.js` alongside it.  
**Effort**: ~30 min

---

## IOU-2 — Picker sections property test (Property 3)

**Spec task**: 1.11  
**File**: `src/sim/pickerSections.js` (not yet written)  
**What's missing**: Once `pickerSections.js` exists, add
`pickerSections.sections.test.js` with a fast-check property that generates
random Picker_Entry sets and Lab_Progress records and asserts the sections
partition the visible entries correctly (Continue, Featured, categories,
Guided before Free, no duplicates).  
**Effort**: ~1 h (depends on pickerSections.js landing first)

---

## IOU-3 — Picker filters and search property test (Property 4)

**Spec task**: 1.12  
**File**: `src/sim/pickerSections.filter.test.js` (not yet written)  
**What's missing**: A fast-check property comparing the filter/search output
against a reference predicate over generated entry sets and filter states.  
**Effort**: ~1 h (depends on pickerSections.js landing first)

---

## IOU-4 — Card view property test (Property 5)

**Spec task**: 1.14  
**File**: `src/sim/pickerEntries.card.test.js` (not yet written)  
**What's missing**: Once `pickerEntries.js` `cardView` is written, add a
fast-check property asserting the card view carries the required fields
(title, hook, Complexity_Rating word, up to 3 tags, Difficulty and minutes
for a Guided_Lab, accessible name).  
**Effort**: ~45 min

---

## IOU-5 — Complexity rating property test (Property 6)

**Spec task**: 1.18  
**File**: `src/sim/complexityRating.test.js` (not yet written)  
**What's missing**: A fast-check property asserting the rating is bounded
1–5 and monotone in Load_Index (a ≤ b → rating(a) ≤ rating(b)).  
**Effort**: ~30 min

---

## IOU-6 — Complexity estimate floor property test (Property 7)

**Spec task**: 1.19  
**File**: `src/sim/complexityEstimate.test.js` (not yet written)  
**What's missing**: A fast-check property asserting the estimate is at least
the measured floor for a known scene and ignores the package's own complexity
block.  
**Effort**: ~30 min

---

## IOU-7 — Device speed prediction property test (Property 8)

**Spec task**: 1.21  
**File**: `src/sim/deviceSpeed.test.js` (not yet written)  
**What's missing**: A fast-check property asserting the predicted load is
monotone in Device_Speed and the Slow_Device_Warning fires exactly when
predicted load ≥ 0.9.  
**Effort**: ~30 min

---

## IOU-8 — Thumbnail coverage and script-helper tests

**Spec task**: 1.23  
**Files**: `scripts/labs/thumbs.test.js`, reachability helper unit tests  
**What's missing**: A node test that checks every catalog id and Built_in_Package
has a Thumbnail file with the correct RIFF/WEBP signature, dimensions and byte
limit. Also unit tests for the `--only` plan filter and the reachability helper.  
**Effort**: ~1 h (depends on captureThumbs.js and thumbs existing)

---

## IOU-9 — Ratings coverage and fit tests

**Spec task**: 1.25  
**Files**: `scripts/labs/complexity.test.js`, `scripts/labs/complexityFit.test.js`  
**What's missing**: Coverage and schema test for the Ratings_File, and a
fast-check property asserting the NNLS fit recovers a known model with
non-negative coefficients.  
**Effort**: ~1 h (depends on measureComplexity.js and complexityFit.js)

---

## IOU-10 — Browser tests for chip and details (task 1.8)

**Spec task**: 1.8  
**Files**: `experiment-chip.test.js`, `experiment-details.test.js` (browser)  
**What's missing**: web-test-runner tests for chip visibility under autohide
and hidden panels, loading state within a frame, 44 px minimum size, focus
return on Escape, no `#expGuideHud`, and reaction announcement kept.  
**Effort**: ~2 h (depends on the chip and details components existing)

---

## IOU-11 — Browser tests for the picker sheet (task 1.16)

**Spec task**: 1.16  
**File**: `lab-picker.test.js` (browser)  
**What's missing**: web-test-runner tests for side sheet at 1024×768, bottom
sheet at 390, modal focus, scrim close, no pause/speed Commands, card opens
Lab_Details, Back restores scroll, carousel keys.  
**Effort**: ~2 h (depends on lab-picker component existing)
