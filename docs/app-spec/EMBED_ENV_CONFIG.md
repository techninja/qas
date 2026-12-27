# QAS Shareable Environment Config & Embed Specification (`qas.env.v1`)

## 1. Core Principle: Zero Force-Field Overrides

To pass the scrutiny of any chemist, **every QAS link and embed runs the exact same canonical physics kernel and element tables (`reference/realism.v1.json`, `reference/nuclides.full.v1.json`)**.

An environment config JSON is strictly limited to:

1. **Physical initial conditions** (atoms, isotopes, positions, velocities, beams, RNG seed).
2. **Macroscopic environment** (temperature $T$, thermostat mode `baoab`/`nve`, periodic or reflective box dimensions, external $\mathbf{E}$-field, radioactive decay clock scale).
3. **UI & Toolbar scaffolding** (which tools and panels are visible for the target audience—e.g. Hand-only for a 7-year-old vs. Inspector + Energy Plot + CSV export for a grad student).
4. **Deterministic stepping & chapters** (for science communicators, YouTubers, and interactive textbooks).

If a chemistry reaction does not occur without tweaking a bond depth or charge hardness, the fix belongs in the Rust kernel (`wasm-kernel`), **never** in the environment JSON.

---

## 2. URL Linking Patterns (Zero-Backend / Static Cloudflare Pages)

Because QAS is a zero-build Clearstack app hosted statically on Cloudflare Pages (`qas.tn42.com`), environment configs work with zero server state:

| Pattern | Example URL | Best For |
| :--- | :--- | :--- |
| **Built-in Scene + UI Overrides** | `https://qas.tn42.com/?scene=nh3_hcl&ui=embed&tools=hand,slingshot&panels=hud,species&t=298` | Quick links in lesson plans, Reddit/HN comments, video descriptions. |
| **External JSON Config URL** | `https://qas.tn42.com/?env=https://raw.githubusercontent.com/.../nh3-hcl-demo.json` | GitHub-hosted teacher labs, journal supplementary material, reproducible papers. |
| **Inline Compressed Config** | `https://qas.tn42.com/?cfg=<base64url-deflate-json>` | "Copy Share Link" button inside QAS—instant, serverless, permanent snapshot. |
| **Iframe Embed Mode** | `<iframe src="https://qas.tn42.com/?env=...&mode=embed&autoplay=0" allow="fullscreen"></iframe>` | Substack/blog posts, interactive textbooks, LMS modules (Canvas/Moodle). |

---

## 3. Host-Page `postMessage` Stepping API (for Video & Interactive Articles)

When embedded in an `<iframe>`, QAS listens for and emits lightweight JSON messages so articles, slide decks, or automated video-capture scripts (like Playwright/NearEdit) can step through atomic events deterministically:

### Inbound Commands (Host → QAS)

```json
{ "type": "qas:loadEnv", "config": { "...qas.env.v1..." } }
{ "type": "qas:play" }
{ "type": "qas:pause" }
{ "type": "qas:step", "frames": 10 }
{ "type": "qas:setEnv", "temperatureK": 650, "boxPm": [1800, 1800, 1800] }
{ "type": "qas:setToolbar", "activeTool": "slingshot", "visible": true }
{ "type": "qas:camera", "zoomPm": 220, "followAtomIndex": 4 }
{ "type": "qas:gotoCheckpoint", "index": 2 }
```

### Outbound Telemetry Events (QAS → Host)

```json
{ "type": "qas:ready", "kernelVersion": "0.x", "seed": 42 }
{ "type": "qas:frame", "step": 1200, "tempK": 301.4, "peEv": -42.8, "keEv": 5.1, "species": { "H2O": 8, "O2": 0 } }
{ "type": "qas:checkpointReached", "index": 2, "step": 1500, "caption": "Proton transfers to NH3 once cluster stabilizes charge" }
{ "type": "qas:verdict", "id": "T47", "status": "PASS", "metric": "NH4+Cl- pairs: 18/32" }
```

---

## 4. Audience Toolbar Presets

Instead of manually listing every button in every URL, QAS can ship 5 named toolbar profiles referenced by `ui.preset`:

1. **`explorer` (Tiers 1–2):** `Hand` + `Place` (6 common elements) + `Temp` slider + `Reset`. No Inspector, no numbers cluttering the screen.
2. **`classroom` (Tiers 3–4):** `Hand` + `Slingshot` + `Place/Erase` + `Temp` + `Orbitals/Labels` toggle + `Species` panel.
3. **`ap-lab` (Tiers 5–6):** Full chemistry toolbar + `Inspector` + `Chamber Size` + `Play/Step` + `Verdict` badge.
4. **`subatomic` (Tier 7):** `Inspector (p+/n0/e-)` + `Radiation Source/Beams` + `Decay Clock` + `Radiation Analysis` panel.
5. **`research` (Tiers 8–10):** All controls + `NVE/BAOAB` switch + `Energy/Trajectory Export (CSV/JSON)` + `Seed` lock + `External Field`.

---

## 5. Example Config (`nh3_hcl` Interactive Explainer)

```json
{
  "schemaVersion": "qas.env.v1",
  "id": "nh3-hcl-vapor-salt",
  "title": "Ammonia + HCl: Why Isolated Pairs Don't Transfer Protons",
  "tier": 6,
  "storyRef": "T04-S05",
  "regime": "molecular",
  "physicsPolicy": {
    "kernelPreset": "baseline",
    "allowParameterOverrides": false,
    "honestyDisclosure": "Orbitals + density: illustrative (classical reactive kernel)"
  },
  "environment": {
    "temperatureK": 298,
    "thermostat": "baoab",
    "boxPm": [2400, 2400, 2400],
    "boundary": "periodic",
    "seed": 42
  },
  "initialState": {
    "catalogSceneId": "nh3_hcl"
  },
  "ui": {
    "mode": "embed",
    "activeTool": "hand",
    "toolbar": {
      "visible": true,
      "allowedTools": ["hand", "slingshot", "pan"],
      "controls": ["play-pause", "step", "reset", "temp-slider", "labels-toggle"]
    },
    "panels": ["hud", "species", "verdict"],
    "visuals": {
      "orbitals": true,
      "electronDensity": true,
      "partialChargeColor": true,
      "atomLabels": true,
      "scaleBar": true
    },
    "camera": { "zoomPm": 400 }
  },
  "timeline": {
    "autoplay": false,
    "stepsPerFrame": 1,
    "checkpoints": [
      { "step": 0, "pause": true, "caption": "32 NH3 + 32 HCl gas molecules at 298 K. Drag one NH3 next to one HCl—notice it stays hydrogen-bonded." },
      { "step": 1200, "pause": true, "caption": "In small clusters, cooperative electrostatics stabilizes the NH4+ Cl- contact ion pair." }
    ]
  }
}
```
