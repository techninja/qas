# QAS 10×10 Curriculum & Shareable Environment Architecture

A structured 100-story progression for **Quantum Atomic Sandbox (`@techninja/qas`)**, ramping from a 6-year-old dragging two hydrogen atoms together on a tablet to a chemistry professor prototyping transition states and exporting trajectories for DFT.

## Core Architectural Principle

**One unified physics kernel, zero per-experiment force-field overrides.**  
Difficulty and audience fit are controlled purely through **initial physical conditions**, **macroscopic environment ($T$, box size, external fields, beams)**, and **UI/toolbar scaffolding** (`qas-env-config.schema.json`).

## Readiness Summary Across All 100 Stories

- **Ready Today (existing catalog scenes):** 56 stories
- **Config-Only (achievable now via `qas.env.v1` JSON + existing kernel):** 25 stories
- **Engine / Platform Roadmap (needs embed mode, export, or new physics):** 19 stories

## The 10 Tier Documents

| Tier | File | Audience | Default Toolbar |
| :--- | :--- | :--- | :--- |
| 01 | [`01-tier-curious-child-and-layman.md`](./01-tier-curious-child-and-layman.md) | Curious Child & Layman | `explorer` |
| 02 | [`02-tier-middle-school-foundations.md`](./02-tier-middle-school-foundations.md) | Middle School Foundations | `explorer+` |
| 03 | [`03-tier-high-school-general-chemistry.md`](./03-tier-high-school-general-chemistry.md) | High School General Chemistry | `classroom` |
| 04 | [`04-tier-ap-ib-chemistry.md`](./04-tier-ap-ib-chemistry.md) | AP / IB Chemistry | `ap-lab` |
| 05 | [`05-tier-undergraduate-organic-and-inorganic.md`](./05-tier-undergraduate-organic-and-inorganic.md) | Undergraduate Organic & Inorganic Chemistry | `ap-lab+` |
| 06 | [`06-tier-physical-chemistry-and-spectroscopy.md`](./06-tier-physical-chemistry-and-spectroscopy.md) | Physical Chemistry & Spectroscopy | `ap-lab+` |
| 07 | [`07-tier-nuclear-and-subatomic-physics.md`](./07-tier-nuclear-and-subatomic-physics.md) | Nuclear & Subatomic Physics | `subatomic` |
| 08 | [`08-tier-science-communicators-and-educators.md`](./08-tier-science-communicators-and-educators.md) | Science Communicators, Video Creators & Interactive Textbook Authors | `embed / guided` |
| 09 | [`09-tier-graduate-and-computational-chemistry.md`](./09-tier-graduate-and-computational-chemistry.md) | Graduate & Computational Chemistry | `research` |
| 10 | [`10-tier-phd-and-computational-researcher.md`](./10-tier-phd-and-computational-researcher.md) | Ph.D. & Chemistry Professor | `research+` |

## Linking & Embedding Files Included

- [`embed-env-config-spec.md`](./embed-env-config-spec.md) — URL schemes (`?env=`, `?cfg=`, `?mode=embed`), iframe `postMessage` stepping API for video/articles, and audience toolbar presets.
- [`qas-env-config.schema.json`](./qas-env-config.schema.json) — Strict JSON Schema (`qas.env.v1`) enforcing `allowParameterOverrides: false`.
