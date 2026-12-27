# QAS Sharing Architecture

## The problem

A QAS experiment has several things that need to travel together: a scene
reference, physical layer settings, an optional guided lab (steps, conditions,
show-me scripts), media (thumbnail, screenshots), and eventually a result
record (what happened, state hash, timestamp). These need to be shareable
across a spectrum of contexts — a Reddit comment, a teacher's lesson plan, a
journal supplement, a student's saved progress — without requiring a server for
the common cases.

This document defines the unified format and the three-tier delivery model that
covers all of those cases.

---

## One format: `qas.experiment` v1

The `Experiment_Package` format (defined in
`src/data/labs/experiment-package.v1.schema.json`) is the single shareable
unit. It replaces the earlier `qas.env.v1` concept from the embed spec — an
env config is simply a package without a `lab` block.

```
qas.experiment v1
├── meta          title, hook, description, author, tags, difficulty, minutes
├── scene         { builtin: <id> } or { empty: { box, bath, gamma } }
├── layers        config preset, subatomic, decayClock, crossSection, rangeScale, beam
├── lab?          goal, steps (conditions + show-me), summary, bonus
├── media         thumbnail, screenshots (Image_Refs)
└── complexity    rating, source, atoms  (informational; page recomputes)
```

A "quick link" (just a scene + temperature + toolbar preset) is a package with
no `lab`, minimal `meta`, and no `media`. A full guided lab is the same format
with all fields populated. The schema version bump (`schemaVersion: 2`) handles
future additions; v1 readers reject v2 packages with "made by a newer QAS".

### What `qas.env.v1` becomes

The embed spec's `physicsPolicy`, `environment`, `initialState`, `ui`, and
`timeline` fields map onto the package format as follows:

| `qas.env.v1` field | Package equivalent |
| --- | --- |
| `physicsPolicy.kernelPreset` | `layers.config` |
| `environment.temperatureK` | `layers` → `bath` in empty-box `scene`, or a `lab` step condition |
| `environment.thermostat` | not yet in layers; roadmap item |
| `environment.seed` | `scene.builtin` seed field |
| `initialState.catalogSceneId` | `scene.builtin` |
| `ui.mode` | URL parameter `?mode=embed` (see Tier 1 below) |
| `ui.toolbar.allowedTools` | `layers` → toolbar preset (see Toolbar_Presets below) |
| `timeline.checkpoints` | `lab.steps` with `elapsed` or `action` conditions |
| `timeline.autoplay` | URL parameter `?autoplay=0` |

The `postMessage` stepping API from the embed spec is unchanged — it operates
on top of whatever the URL loaded.

### Toolbar presets

Five named presets control which tools and panels are visible. They are
referenced by name in the URL (`?ui=classroom`) or in a package's `meta` as
a suggested preset for the audience tier.

| Preset | Audience | Tools visible |
| --- | --- | --- |
| `explorer` | Tiers 1–2 | Hand, Place (6 elements), Temp slider, Reset |
| `classroom` | Tiers 3–4 | + Slingshot, Erase, Orbitals toggle, Species panel |
| `ap-lab` | Tiers 5–6 | Full chemistry toolbar + Inspector + Chamber + Verdict |
| `subatomic` | Tier 7 | Inspector (p/n/e) + Radiation + Decay Clock + Analysis |
| `research` | Tiers 8–10 | All controls + NVE/BAOAB + Export + Seed lock + Field |

---

## Three-tier delivery

### Tier 1 — Zero backend (static Cloudflare Pages)

Works today, works forever, no infrastructure required.

| Pattern | Fragment / param | Limit | Best for |
| --- | --- | --- | --- |
| Built-in lab by id | `#lab=<id>` | — | Linking to any Launch_Lab |
| Inline package (no media) | `#pkg=<base64url-deflate-raw>` | 4 KB fragment | Share button, lesson plan links |
| Built-in scene + UI overrides | `?scene=<id>&ui=<preset>&t=298` | URL length | Quick links in comments, video descriptions |
| Hosted package JSON | `?env=<url>` | URL length | GitHub-hosted teacher labs, journal supplements |
| Embed mode | `?mode=embed&autoplay=0` | — | iframes in Substack, LMS, textbooks |

The `#pkg=` fragment never reaches the server. The `?env=` pattern fetches an
external JSON at load time — the host must serve it with CORS headers.

The `postMessage` API works in any embed regardless of how the package was
loaded.

### Tier 2 — Cloudflare R2 + Workers (no accounts)

A separate lightweight service (`qas-share`, separate repo) that provides
content-addressed storage for packages too large for a URL fragment, or that
include media.

**How it works:**

1. QAS computes `SHA-256(canonical_json)` of the package (without media for
   the short form, with media for the full form).
2. A `PUT /pkg/<sha256>` to the Workers endpoint stores the package in R2 if
   it does not already exist (content-addressed = no duplicates, no updates).
3. The response is `{ url: "https://qas.tn42.com/?env=https://share.qas.tn42.com/pkg/<sha256>" }`.
4. The Share button copies that URL.

**Properties:**

- No auth, no accounts, no user data.
- Immutable once written — a SHA-256 key cannot be overwritten.
- Public read, write-once. A Worker rate-limits writes by IP.
- Free tier: R2 gives 10 GB storage and 10 M reads/month. A 50 KB package
  with screenshots costs ~$0.000005 to store. The free tier handles tens of
  thousands of shared labs.
- The main QAS repo has no dependency on this service — `?env=` already works
  with any CORS-enabled URL. The Share button degrades to `#pkg=` (inline,
  no media) if the service is unreachable.

**What this unlocks:**

- Full packages with screenshots shared by URL.
- The "paper trail" from `docs/app-spec/APP_SPEC.md`: a CI run or a student
  can upload a result document (scene + state hash + observables + timestamp)
  and the URL is the citation. The document is immutable and permanently
  addressable.
- Teacher-authored labs without needing a GitHub account.

### Tier 3 — Cloudflare D1 + Workers (accounts, separate project)

A second separate service for user identity, saved progress, and experiment
history. This is optional infrastructure — QAS works fully without it.

**What it adds:**

- A user can save their lab progress across devices.
- A student can submit a result to a teacher's "class" (a shared namespace).
- The paper trail becomes attributable: result documents are signed by a user
  identity.
- A teacher can see which students completed which labs.

**Implementation notes:**

- Cloudflare D1 (SQLite at the edge) + Workers + Cloudflare Access for auth.
- Free tier: 5 GB D1 storage, 100K D1 reads/day, Workers free tier.
- Integrates with the main QAS app via `postMessage` (same-origin iframe) or
  a shared Cloudflare Access JWT.
- Separate repo, separate deploy. The main QAS app never hard-depends on it —
  the progress store (`ui.labs` in localStorage) is always the primary, and
  Tier 3 is a sync layer on top.

---

## URL scheme summary

```
https://qas.tn42.com/

Query params (processed server-side / at load):
  ?scene=<id>          load a built-in scene
  ?env=<url>           fetch and load a package JSON from an external URL
  ?mode=embed          hide chrome, enable postMessage API
  ?autoplay=0          start paused
  ?ui=<preset>         toolbar preset override
  ?t=<kelvin>          temperature override
  ?seed=<n>            RNG seed override

Fragment (never sent to server):
  #lab=<id>            load a built-in lab package
  #pkg=<b64>           load an inline compressed package (no media)
  #result=<b64>        load and display a result document (Phase C+)
```

Query params and fragment can be combined: `?mode=embed#lab=make-water` embeds
the Make Water guided lab.

---

## `postMessage` API

When `?mode=embed` is set, QAS listens for inbound commands and emits outbound
telemetry. The host page controls the simulation without any UI chrome.

### Inbound (host → QAS)

```json
{ "type": "qas:loadEnv", "config": { "...qas.experiment v1..." } }
{ "type": "qas:play" }
{ "type": "qas:pause" }
{ "type": "qas:step", "frames": 10 }
{ "type": "qas:setEnv", "temperatureK": 650 }
{ "type": "qas:setToolbar", "activeTool": "slingshot", "visible": true }
{ "type": "qas:camera", "zoomPm": 220, "followAtomIndex": 4 }
{ "type": "qas:gotoCheckpoint", "index": 2 }
```

### Outbound (QAS → host)

```json
{ "type": "qas:ready", "kernelVersion": "0.x", "seed": 42 }
{ "type": "qas:frame", "step": 1200, "tempK": 301.4, "peEv": -42.8, "keEv": 5.1,
  "species": { "H2O": 8, "O2": 0 } }
{ "type": "qas:checkpointReached", "index": 2, "step": 1500,
  "caption": "Proton transfers to NH3 once cluster stabilizes charge" }
{ "type": "qas:verdict", "id": "T47", "status": "PASS",
  "metric": "NH4+Cl- pairs: 18/32" }
{ "type": "qas:result", "stateHash": "a3f2...", "observables": { ... },
  "timestamp": "2026-12-28T10:00:00Z" }
```

The `qas:result` event is emitted at the end of a guided lab or when the host
calls `qas:step` with `{ "emit": "result" }`. It carries the state hash and
observables needed for the paper trail.

---

## Result documents

A result document is a small JSON object that records what happened in a
simulation run. It is the machine-readable form of the "paper trail" described
in `docs/app-spec/APP_SPEC.md`.

```json
{
  "format": "qas.result",
  "schemaVersion": 1,
  "experimentId": "make-water",
  "experimentHash": "<sha256 of the package canonical form>",
  "kernelVersion": "0.x",
  "kernelPreset": "baseline",
  "seed": 42,
  "frames": 1800,
  "stateHash": "a3f2c1d4e5b6...",
  "observables": {
    "tempK": 301.4,
    "species": { "H2O": 8, "H2": 0, "O2": 0 },
    "bondsFormed": 16,
    "bondsBroken": 8
  },
  "labResult": {
    "completed": true,
    "stepsCompleted": ["push", "spark", "water"],
    "bonusCompleted": false,
    "durationFrames": 1420
  },
  "timestamp": "2026-12-28T10:00:00Z",
  "device": "headless Chromium 131 / ubuntu-latest"
}
```

A result document can be:

- Committed to the repository (CI paper trail — the hash suite already does
  this implicitly via `state_hash`; this makes it explicit and human-readable).
- Uploaded to Tier 2 R2 storage and cited by URL.
- Submitted to a Tier 3 class namespace.

The `experimentHash` ties the result to an exact version of the experiment
package, and the `stateHash` ties it to the kernel's deterministic output.
Both are verifiable by anyone with the package and the CLI:
`qas_sim <scene> <frames> --config <preset> --seed <n> --state-hash`.

---

## Implementation order

1. **Now (pre-guided-labs):** this document. No code changes.
2. **Guided-labs Phase A:** `experimentState.js` and the chip — no URL changes.
3. **Guided-labs Phase B:** `#lab=<id>` fragment handling in `sandboxLabBoot.js`.
4. **Guided-labs Phase C:** `#pkg=<b64>` Share_Links (inline, no media). The
   `labLink.js` module already specifies this.
5. **After Phase C:** `qas-share` Tier 2 service (separate repo). The Share
   button upgrades from inline to hosted when the service is available.
6. **Later:** Tier 3 accounts service (separate repo, optional).

The `?scene=`, `?env=`, `?mode=embed`, `?ui=`, `?t=`, `?seed=` query params
and the `postMessage` API can be implemented at any point — they are
independent of the guided-labs phases and unblock the curriculum's 25
Config-Only stories (see `docs/curriculum/README.md`).
