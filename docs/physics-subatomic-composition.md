# Subatomic Composition Model

Every QAS atom carries its contents: Z protons, N neutrons and e electrons. This page describes the model as built in Phase A of the subatomic-expansion spec and its follow-ups (tasks 1.1–1.15 and 11.1–11.10). It covers the Atom_Composition, the two tiers of the Nuclide_Table, the nuclei that cannot hold together, the elements that have no force-field row, and the electron clouds that follow the composition. A teaching note then answers "what would happen if a real proton or neutron hit this atom?", and the last sections show how to use, rebuild and check each piece.

Decay, radiation particles and nucleon capture are Phase B. Where this page mentions them it names the Phase B task; [physics-subatomic-decay.md](physics-subatomic-decay.md) describes decay, the Decay_Clock, the particle transport and the energy ledger, [physics-subatomic-capture.md](physics-subatomic-capture.md) describes capture and the tracks, and [physics-subatomic-views.md](physics-subatomic-views.md) describes the Nucleus_View and nucleon zoom. The design and the as-built record are in `.kiro/specs/subatomic-expansion/design.md` (Components 1, 2, 9, 12 and 14–20). The force field, integrator and unit system are in [physics-engine.md](physics-engine.md).

Each model section ends with what is exact and what is illustrative, and a table near the end collects them. Here "exact" means the number is taken from a cited evaluation or follows from a stated rule without approximation. "Illustrative" means it is a simplification that the UI marks with an Illustrative_Marker.

---

## The Atom_Composition

### What is stored

`wasm-kernel/src/physics/composition.rs` keeps, for each atom slot, `z` (protons), `n` (neutrons, or `N_NATURAL` = −1), `ne` (electrons), `nuclide` (a Nuclide_Table row), `unsupported` (the Unsupported_Fallback marker), `net` (Z − e) and an `origin` record for round trips. It is allocated for all 512 slots at every scene load, whether the Subatomic_Layer is on or off. With the layer off nothing in the step loop reads it, and `state_hash` (positions, velocities and element indices) never does.

### What is derived from it

`composition::derive(st, slot)` rewrites the atom from (Z, N, e) before the next force evaluation, and allocates nothing.

- **Element.** The kernel row of Z. The kernel has 21 rows: the 16 page elements (H, C, N, O, F, Na, Mg, P, S, Cl, Ar, K, Ca, Fe, Br, I) plus He, Li, Be, B and Ne at indices 16–20. A Z with no row takes the Unsupported_Fallback (below).
- **Force-field columns.** Lennard-Jones ε and σ and the ReaxFF-style columns come from the element row, so chemistry follows the new element at once.
- **Charge.** The net charge is Z − e. The partial-charge model keeps running: `derive` shifts the partial charge and the Formal_Charge only by the change in Z − e, so an electron op changes the charge by exactly one unit. Under a preset with fixed charges (such as `baseline`) the charge an op or a decay adds since the element was set also acts across the atom's bonded 1-2 and 1-3 pairs, whose Coulomb term the bond otherwise stands for (`charge_shift.rs`, task 3.2): Na⁺ − e pulls its bonded Cl⁻ harder, and Na⁺ + e drops the bond's ionic attraction. Under a Charge_Model preset every pair already counts.
- **Mass, Natural_Mode.** An atom loaded from a scene has N = −1 and keeps its stored mass (the standard atomic weight, or an isotope mass such as the 2.014102 u of deuterium), so existing scenes keep their bytes.
- **Mass, explicit N.** M_atom(Z, N) + (e − Z)·m_e, with the neutral-atom mass from the Nuclide_Table and m_e = 5.48579909065×10⁻⁴ u (CODATA 2018). A (Z, N) in neither tier takes Z + N u, marked Illustrative.
- **Bonds.** A change of element drops the slot's seeded Morse parameters, which belonged to the old element's bonds.

### Which nuclide a natural atom is

A Natural_Mode atom still names a nuclide, so the Inspector can show it. `natural_nuclide(Z, mass)` tries three rules in order:

1. The ground state with A = round(mass), if the Detailed_Tier has it. H at 2.0 u is ²H and at 3.016 u is ³H.
2. Otherwise the most abundant isotope in the Full_Tier, or the longest-lived bound ground state. Br at 79.904 u is ⁷⁹Br, Pb is ²⁰⁸Pb, Po is ²⁰⁹Po.
3. Otherwise none, which now happens only for Z = 0 or Z > 118.

The mass match reads the Detailed_Tier only. Matched against the Full_Tier, a standard weight lands on a radioactive neighbour: 79.904 u would give ⁸⁰Br (t½ 17.7 min) and 65.38 u would give ⁶⁵Zn. Every atom of every catalog scene resolves to the same Detailed_Tier row as before the Full_Tier existed (`wasm-kernel/tests/composition_model.rs`).

### Electron configuration

`composition::subshell_occupancy(ne)` fills the subshells in Madelung order (1s 2s 2p 3s 3p 4s 3d …), each to 2(2l + 1). The Inspector shows it through a JavaScript port (`src/sim/shellConfig.js`) that a test compares with the Rust table.

### The Subatomic_Layer

`SceneDef.subatomic` and `KernelConfig.subatomic` gate every new process, and `State.subatomic` is set at load from either. All 38 scenes that predate the feature have it off. The composition demo scene `atom_builder` has it on. With the layer off the frame adds one `bool` test, and the Start_Hash_Manifest still holds: `capture-start.js --check` gives 5078 cells identical, the 62 cells that `allowed_changes` already permitted, and 8 load rejections unchanged. The composition is shown for every scene, but it can only be changed while the layer is on.

### The Composition_API

Six operations change one atom by one unit: `+e -e +p -p +n -n` (codes 0–5). The page, the worker, the CLI and the Wasm build all queue them through `tickle`, and the queue (64 entries) is applied in order at the frame boundary, after the bond list is built and before the Observables. An op stamped at frame f applies in the step from f to f + 1, so the next force evaluation uses the new element.

| Code | Name | Meaning |
| --- | --- | --- |
| 0 | `ok` | queued |
| 1 | `badSlot` | not an active atom |
| 2 | `badOp` | op code outside 0–5 |
| 3 | `zBelowOne` | at least one proton |
| 4 | `zAboveMax` | Z would pass 118 |
| 5, 6 | `nNegative`, `neNegative` | nothing left to remove |
| 7 | `neOverflow` | more than 255 electrons |
| 8 | `noNuclide` | not returned since task 3.19 (was: (Z, N) outside the range NUBASE2020 lists for that Z) |
| 9 | `layerOff` | the Subatomic_Layer is off |
| 10 | `queueFull` | 64 ops already waiting |
| 11 | `unbound` | not returned since task 3.19 (was: a listed Particle_Unbound_Nuclide, such as ⁴H) |
| 12 | `unboundAnion` | + e would make an Unbound_Anion, such as N⁻, Ar⁻ or Cl²⁻ |

- **Validation.** A nucleon op is accepted when the new Z is from 1 to 118 and N is not negative. A (Z, N) that cannot hold together is accepted too and falls apart at the same frame boundary (Unbound_Breakup, below); tasks 11.3 and 11.4 refused it. An electron op keeps (Z, N); + e is refused when it would make an anion of charge −2 or lower, or the anion of an element whose anion Ning and Lu 2022 list as unbound. An invalid op changes nothing.
- **Momentum.** A mass change multiplies the velocity by m_old/m_new, so m·v is kept, and the kinetic-energy change is booked as External_Work.
- **Round trips.** The first nucleon op on a Natural_Mode atom records its origin. An op that returns the atom to that (Z, N) restores Natural_Mode and the stored mass bit for bit, so ²H + p − p gives back the deuterium stored at 2.014102 u.
- **Events.** Each applied op writes a Composition_Event `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]`. For a nucleon op dE is the binding energy released, from the Nuclide_Table masses: ¹H + n → ²H gives −2.2246 MeV and ²H + p → ³He⁺ gives −5.4935 MeV (the CLI prints these as −2.146×10⁸ and −5.300×10⁸ kJ/mol). For an electron op dE comes from the Ionization_Table (below).

### Electron-op energies: the Ionization_Table

Task 3.17 added `reference/ionization.subatomic.v1.json`: the NIST ASD ver. 5.12 ionization energy of every stage NIST lists (5847 values for Z 1–110, with uncertainties and NIST's marks) and the Ning–Lu 2022 electron affinity of every element (93 bound, 17 unbound, 8 not listed). For an atom of net charge q = Z − e:

| Op | dE | Example |
| --- | --- | --- |
| − e | +IE(Z, q), the ionization energy of the ion with charge q | H: +13.598434599702 eV; Na: +5.13907696 eV |
| + e on a cation (q ≥ 1) | −IE(Z, q − 1): recombination releases the energy of the stage it restores | Na⁺: −5.13907696 eV |
| + e on a neutral atom | −EA(Z) | Cl: −3.612725 eV |
| − e on an anion (q = −1) | +EA(Z) | Cl⁻: +3.612725 eV |
| + e that would make an Unbound_Anion | refused, `unboundAnion` | neutral N, the noble gases, Be, Mg, Mn, Zn, Cd, Yb, Hg, Fm, No or Fl; any anion, since no free atom holds a second extra electron |

- **Round trip.** − e then + e book the same value with opposite signs, so they sum to exactly zero.
- **Missing stages.** For the 1174 stages NIST does not list (part of Z 104–110, all of Z 111–118) the kernel books a Slater estimate: the screened-hydrogenic total energy E = −Ry·Σ(Z_eff/n*)² of the ion with one electron fewer, minus that of the ion. Against the 5847 NIST values its median ratio is 0.95, so it is shown with "≈" and the illustrative tag. Og⁰ gives ≈ 20.7 eV.
- **Not listed by Ning and Lu** (Rf–Ds, Cn): + e is allowed and books 0 eV, marked illustrative. So does − e from an anion with no tabulated binding, such as an O²⁻ that a scene loads.
- **Where it goes.** dE is the Composition_Event's `dE_kj` (× 96.48533212 kJ/mol per eV) on the CLI `CE` line, `wasm_comp_events` and the worker's `compEvents`, bit for bit. The energy readout's External_Work is unchanged by it; the energy ledger (task 3.1) books it in its ionization column.
- **In the Inspector.** A line under the buttons names what they book, for example "next ionization 10.45 eV · electron affinity 3.059 eV" for iodine, or "next ionization 14.53 eV · no bound anion" for nitrogen. Its tooltip has the exact value and source. NIST's [ ] and ( ) marks, a calculated or limit affinity and a Slater estimate show the illustrative tag. A refused + e on nitrogen reads "N⁻ is unbound: nitrogen doesn’t hold an extra electron".

### In the Snapshot

Snapshot v2 (`src/sim/simProtocolLayout.js`) carries a composition block after the events: `[z, n, ne, net, flags]` per atom, with `H.VERSION` = 2 and the layer state in `H.SUBATOMIC`. A version-1 reader still decodes a v2 Snapshot, because the v1 layout is its prefix. The flag bits are the same in JavaScript (`COMP_FLAG`) and Rust (`SNAP_*`):

| Bit | Flag | Meaning |
| --- | --- | --- |
| 1 | `UNSUPPORTED` | Unsupported_Fallback |
| 2 | `NATURAL` | Natural_Mode (N = −1) |
| 4 | `RADIOACTIVE` | the nuclide is not stable |
| 8 | `ISOMER` | the nuclide is an isomer |
| 16 | `UNTABULATED` | (Z, N) is in neither tier |
| 32 | `ESTIMATED` | the mass or half-life is estimated from systematics |

The CLI (`qas_sim --comp`), the Wasm build (`get_composition`) and the Sim_Worker's last Snapshot give bit-identical rows and events (Properties 6 and 7, `scripts/parity/experiments.test.js` and `wasm-kernel/tests/subatomic_parity.rs`).

### Exact and illustrative

- Exact: Z, N, e and the net charge Z − e; a nucleon op's mass change and dE, from AME2020 masses; an electron op's dE where NIST ASD measured the stage; the Madelung configuration of the neutral ground state of all 21 kernel elements (the first exceptions, Cr and Cu, are not kernel elements).
- Illustrative: the Madelung configuration of d- and f-block ions, which really lose their ns electrons first, and of the neutral Madelung exceptions. The Inspector tags both. Also illustrative: the Z + N u mass of an untabulated (Z, N), and an electron op's dE from a Slater estimate, a calculated or limit electron affinity, or the 0 eV of an anion with no tabulated binding.

---

## The Nuclide_Table: Two Tiers

| | Detailed_Tier (task 1.4) | Full_Tier (task 11.1) |
| --- | --- | --- |
| Entries | 60: 50 stable, 10 radioactive | 4378: 3558 ground states (Z 0–118) and 820 isomers |
| Holds | mass, half-life, branches, Q-values, and from ENSDF the fed levels, β endpoints, γ cascades and a 65-point β spectrum CDF per branch | mass, half-life, abundance, every decay mode with branch and Q-value, all with uncertainties and flags |
| Sources | AME2020, NUBASE2020, ENSDF (IAEA LiveChart API) | AME2020 (`mass_1`, `rct1`, `rct2_1`), NUBASE2020 (`nubase_4`) |
| JSON | `reference/nuclides.subatomic.v1.json` | `reference/nuclides.full.v1.json` |
| Kernel copy | `wasm-kernel/src/tables/nuclides.inc` (Rust literals) | `nuclides_full.bin` read through `nuclides_full.inc` |
| Page copy | `src/data/nuclides.js`, imported | `src/data/nuclidesFull.json`, fetched on first use |

### The Detailed_Tier

The 50 stable entries are every stable isotope of the 21 kernel elements plus ²⁰⁶Pb and ¹²⁸Xe. The 10 radioactive entries each have a recorded user: ³H, ⁸Be, ¹⁴C, ²²Na, ²⁴Na, ²⁴ᵐNa, ⁴⁰K and ²¹⁰Po, and ¹²⁸I and ¹²⁸Te for the neutron_activation scene (task 3.33 appended them and ¹²⁸Xe after the first 57 rows). ¹²⁸Te's only mode, 2β⁻ (t½ 2.25 Yy), is not modelled, so its row has no modes and an `unmodelled_modes` note. Every daughter is in the table. Each β branch has a 65-point cumulative spectrum of the allowed shape with the non-relativistic Fermi function. The Decay_Engine draws each β particle's energy from its branch's spectrum ([physics-subatomic-decay.md](physics-subatomic-decay.md), "Three-body β decay").

### The Full_Tier

- **Selection.** Every NUBASE2020 ground state, and every isomer (i = 1–6) with an excitation energy that is stable or has a measured half-life of at least 1 ms. ¹⁸⁰ᵐTa is the one stable isomer. The design estimated 4379 entries; the built rule gives 4378, because it drops 7 isomers NUBASE2020 marks as refuted and adds 6 measured ones that have no stated uncertainty. 48 isomers with only an estimated half-life and 21 with only a limit are left out.
- **Half-lives.** Of the ground states, 253 are stable, 369 have an estimated half-life (`#`), 57 a limit, and 49 none (3 of them `p-unst`). The value is kept as the source's text, unit and uncertainty, plus seconds to 10 significant digits (1 y = 365.24219878 d).
- **Modes.** 7216 items in 45 kinds; 2171 have no measured intensity (`?`). Branches are in % of all decays exactly as NUBASE2020 lists them and are not renormalised. A β item includes its β-delayed items, so ¹¹Li reads β⁻ 100 % with β⁻n 86.3 %. NUBASE2020's `B+` is the sum of β⁺ and EC, and the page names it "β⁺+EC".
- **Q-values.** AME2020 tabulates most of them: Q_β⁻ and Q_EC in `mass_1`, Q_α and the two-nucleon separation energies in `rct1`, S_n and S_p in `rct2_1`. An isomeric transition takes the excitation energy, and 490 others are computed from the masses. 314 have no Q: 305 fission items and 9 whose daughter is not in the table. The kernel computes every Q from the record masses, so energy balance is exact by construction, and `check.js` asserts that these agree with AME2020 within 1 eV plus the tabulated uncertainty.
- **Flags.** Stable, unbound, mass estimated, half-life estimated, half-life a limit, no half-life, and a link to the Detailed_Tier row (60 links). 1161 rows have an estimated mass or half-life, and the Snapshot's `ESTIMATED` bit marks them.

### Files and sizes

Sizes are recorded, not capped (Req 26.5, 26.6). Each checkpoint writes a Size_Record with every item's size, gzip size and growth since the previous checkpoint, and a task that rebuilds the Wasm or regenerates a table records its sizes in its notes. A gzip size above its Size_Ceiling, 2 MiB (2,097,152 B) for the Wasm_Build and 2 MiB for the total of the lazily loaded page data, is flagged for the maintainer and fails nothing. gzip is `gzip -9` for the Wasm and Node's `zlib.gzipSync` default for the tables.

| Item | Checkpoint 12 | Checkpoint 4 (Phase B) | Checkpoint 14 (Phase B follow-ups) |
| --- | --- | --- | --- |
| `wasm_kernel_bg.wasm` | 560,769 B, 236,478 B gzip | 759,250 B, 317,324 B gzip (+198,481 B, +80,846 B) | 765,441 B, 318,910 B gzip (+6,191 B, +1,586 B: Particle_Births, Z_Placement, the shortest-half-life read and superheavy_chain) |
| `reference/nuclides.full.v1.json` | 667,258 B | 667,269 B (the 3 new Detailed_Tier links) | unchanged |
| `wasm-kernel/src/tables/nuclides_full.bin` | 163,280 B, 67,276 B gzip | 163,280 B, 67,280 B gzip (3 flag bytes) | unchanged |
| `src/data/nuclidesFull.json` (fetched on first use) | 183,757 B, 36,759 B gzip | 183,760 B, 36,766 B gzip | 183,885 B, 36,872 B gzip (+125 B, +106 B: the page-only `NO_CHANNEL` bit) |
| `wasm-kernel/src/tables/nuclides.inc` (Detailed_Tier, compiled in) | 27,380 B, 7,150 B gzip | 36,078 B, 9,867 B gzip (60 entries) | unchanged |
| `wasm-kernel/src/tables/ionization.inc` (Rust literals, compiled in) | — | 79,619 B, 20,126 B gzip | unchanged |
| `wasm-kernel/src/tables/capture.inc` (compiled in) | — | 12,483 B, 3,640 B gzip | unchanged |
| `wasm-kernel/src/tables/stopping.inc` (compiled in) | — | 20,213 B, 5,966 B gzip | unchanged |
| `src/data/ionization.js` and its two halves (imported, not lazy) | — | 49,499 B, 18,676 B gzip | unchanged |
| `src/data/stopping.js` (imported, not lazy) | — | 16,853 B, 5,274 B gzip | unchanged |
| `reference/ionization.subatomic.v1.json` | — | 197,295 B, 41,985 B gzip | unchanged |
| `src/data/elementsAll.js` and its two halves (imported, not lazy) | 8,307 B, 3,939 B gzip | unchanged | 11,327 B, 4,666 B gzip (+3,020 B, +727 B: the Placement_Default columns) |

Both gzip totals are far below their 2 MiB Size_Ceilings: the Wasm_Build is at 15.2 % of its ceiling and the lazily loaded page data at 1.8 % (checkpoint 14). The design's Size_Record (Component 14, "Size policy") has every row.

The blob stores one column per field, widest first: 24 B per nuclide and 8 B per mode. The mass is an integer count of 10⁻¹² u that converts to the JSON's f64 bit for bit. The kernel reads every field in place with `from_le_bytes` from an `include_bytes!` slice, so the CLI and the Wasm build read the same bytes and nothing is copied. A per-Z offset table and a binary search find a (Z, N, isomer) in at most 7 probes.

### Precedence

`Composition.nuclide` is a Full_Tier row. Where that row links to a Detailed_Tier entry, every value comes from the Detailed_Tier; the 60 linked masses are equal bit for bit, and their stability agrees. Stability reads NUBASE2020's stable flag, not the mode list: ²⁰⁸Pb is stable although NUBASE2020 lists a possible α mode for it.

### On the page

`src/sim/nuclideFull.js` fetches the page data once, the first time the Inspector shows a composition that has no row in `src/data/nuclides.js`. Until it arrives, the stability line reads "radioactive · decay data loading…" (or "stable · …") from the Snapshot flags, or "decay data unavailable" after a failed fetch, which is retried for the next new composition. Some lines as they read once loaded:

| Nuclide | Stability line |
| --- | --- |
| ¹²⁸Xe (¹²⁷I + p) | stable |
| ¹²⁸I (¹²⁷I + n) | radioactive · β⁻ / β⁺+EC · t½ 24.99 min |
| ¹⁸⁰ᵐTa | stable (the tooltip adds that no decay has been seen and NUBASE2020 lists β⁻ as possible) |
| ²⁹³Og | radioactive · α · t½ 1 ms (est.), followed by the Illustrative_Marker |

The tooltip lists every branch as the source gives it, and a long press on the badge shows it on touch. An estimated or limit half-life, or a branch given with `#`, `<` or `>`, shows the Illustrative_Marker; an estimated mass shows it next to the mass.

### Exact and illustrative

- Exact: masses, half-lives, abundances, branches and Q-values are the AME2020 and NUBASE2020 values with their uncertainties. The kernel keeps half-lives as f32, well inside their stated uncertainty, since NUBASE2020 gives at most 6 significant digits.
- Illustrative: every value AME2020 or NUBASE2020 marks `#` (estimated from systematics), which the UI marks. The β spectra use the allowed shape only, so forbidden transitions such as ⁴⁰K are approximate. Phase B renormalises the branches over the modes it models and marks that too (OD9).

---

## Particle-Unbound Nuclides and the Drip Lines

Add neutrons to a nucleus and at some N the last neutron is no longer bound: the nucleus sheds it at once. That N is the neutron drip line. Add protons and the proton drip line comes much sooner, because the protons repel each other.

### Which nuclei count as unbound

- **Listed resonances.** The table build flags a ground state `unbound` when NUBASE2020 marks it `p-unst`, or when it has no measured half-life or one below 1 ns and every listed mode is direct emission of one to four neutrons or one to three protons. NUBASE2020 gives 108 such ground states, from ⁴H to ¹⁶⁸Au, listed in the JSON header. ⁴H is one: t½ 139 ys (1.39×10⁻²² s), 100 % neutron emission, releasing 1.6 MeV.
- **Not flagged.** The long-lived proton emitters, such as ¹⁰⁵Sb (1.12 s), are ordinary radioactive entries. ⁸Be is not flagged either, because it breaks into two α particles, not by nucleon emission.
- **Outside the listed range.** For each Z the listed ground states form one run of N with no gaps, so any (Z, N) outside it is treated as unbound. NUBASE2020 lists iodine from ¹⁰⁶I to ¹⁴⁷I; ²He, ⁸H and ¹⁴⁸I are outside their ranges.

### Unbound_Breakup: the nucleus falls apart

Since task 3.19 an op that makes an unbound nucleus is accepted (tasks 11.3 and 11.4 refused it). At the frame boundary that applies it, before any decay decision, the Decay_Engine sheds one nucleon per step until the atom holds a bound nuclide (`breakup.rs`). A decay whose daughter is unbound (⁹C β⁺ → ⁹B) breaks up at the same boundary too.

- **Which nucleon.** A listed resonance sheds by its first direct mode: a neutron for n to 4n, a proton for p to 3p. A (Z, N) outside the listed range sheds towards it. So ³H + n gives ⁴H → ³H + n, ⁴He + n gives ⁵He → ⁴He + n, ⁸C goes to ⁴He in four proton steps, and ¹H with ten more neutrons goes to ³H in eight neutron steps. ²He, two protons, becomes ¹H + p: the atom keeps one proton as its nucleus.
- **Each step.** A two-body emission of a neutron or proton particle, with exact momentum balance and the decay recoil cap, from Q = (M_parent − M_daughter − m_nucleon)·c². Each step writes a Decay_Event (mode `n` or `p`, flag 256 `BREAKUP`) and a Composition_Event (cause `decay`). The atom keeps its electrons.
- **Masses.** A listed (Z, N) takes its AME2020 mass. A (Z, N) outside the listed range takes the Bethe–Weizsäcker liquid-drop formula with Rohlf's coefficients (a_V 15.75, a_S 17.8, a_C 0.711, a_A 23.7, a_P 11.18 MeV), anchored on the last listed isotope of its Z: the formula's separation energies are added to that isotope's mass. Such a step is flagged Illustrative. ²⁶C comes out at 26.11 u.
- **Q floor.** A step whose own Q is below 1 keV still sheds its nucleon, with 1 keV. The liquid-drop formula calls ¹⁴⁸I bound by 2.0 MeV, and ⁶Be's first proton has no energy alone (Q = −0.59 MeV). Later steps of the same breakup repay the debt, so ⁶Be → ⁵Li + p → ⁴He + p shares its 1.37 MeV 2p Q-value. What no later step repays is supplied by the ledger's `external` column. Such steps carry flag 512.
- **Limits.** At most 64 steps per atom per frame; a longer breakup, which only a composition set by hand can need, goes on at the next boundary. The breakup runs at every Decay_Clock factor, 0 included. The atom leaves Natural_Mode: after ³H + n → ³H it holds the Nuclide_Table mass of ³H.
- **Draws.** Step s draws its direction from the `Decay` stream at k = 32 + 2s, clear of a decay's k < 32.

The Inspector shows the breakup as decay events, then why, from the kernel's hint (`nuclides::bound_hint`, `wasm_tickle_hint`) and the worker's `breakups` read:

| Case | Status line |
| --- | --- |
| past the last bound N | "⁴H → ³H + n. ⁴H is unbound: beyond the neutron drip line it sheds a neutron at once" |
| two steps | "⁵H → ⁴H + n → ³H + n. ⁵H is unbound: beyond the neutron drip line it sheds two neutrons at once" |
| between bound isotopes | "⁵He → ⁴He + n. ⁵He is unbound: though inside the neutron drip line, it sheds a neutron at once" |
| ²He | "²He → ¹H + p. ²He is unbound: two protons with no neutron can’t hold together (liquid-drop masses, illustrative)" |
| not listed | "¹⁴⁸I → ¹⁴⁷I + n. ¹⁴⁸I is not known: NUBASE2020 lists ¹⁰⁶I to ¹⁴⁷I, so here it counts as past the neutron drip line and sheds neutrons at once (liquid-drop masses, illustrative)" |
| Z above 118 (refused) | "No element beyond oganesson (Z = 118) is known" |

The liquid-drop formula fails for the lightest nuclei. It gives ²He a Q of 31 MeV, while the measured two-proton system is unbound by well under 1 MeV, so the ²He proton flies off far too fast. The Illustrative note marks it.

### Where the model and nature differ

19 of the 108 resonances lie between bound isotopes rather than past the drip line: ⁵He, ⁷He, ¹⁰Li, ¹³Be, ⁹B, ¹⁶B, ¹⁸B, ²¹C, ²⁴N, ²⁵O, ²⁶O, ²⁷O, ²⁸F, ³⁰F, ³³Ne, ³⁶Na, ³⁸Na, ²⁵P and ⁸⁵Tc. The wording says so. NUBASE2020's list ends where measurements end, not where binding ends. The neutron drip line is established experimentally only for the lightest elements, up to neon, so an unlisted neutron-rich nucleus such as ¹⁴⁸I is most likely bound and β⁻-radioactive, just not made yet. That is why the text says "counts as past the drip line": it states the sandbox's rule, not a measurement.

---

## Elements Without a Force-Field Row

### The Unsupported_Fallback

The force field has parameters for 21 elements. The five added by task 1.4 (He, Li, Be, B, Ne) have UFF and van der Waals parameters, and every pair involving them is non-bonding: Lennard-Jones, plus Coulomb when charged. The page's Element_Palette still offers only the original 16, because the new rows have not been validated by a Gate_Test.

Any other Z from 1 to 118 is an Unsupported_Element. It uses neon's row (`UNSUPPORTED_EL` = 20): noble, valence 0, no Morse bonds, ε = 0.1757 kJ/mol and σ = 154 pm. It interacts by Lennard-Jones, and by Coulomb when charged, and stays finite for any Z. The Snapshot sets `UNSUPPORTED` and the Inspector shows the tag "Unsupported element (shown as inert)". So the ¹²⁸Xe made from ¹²⁷I + p is inert, which happens to suit xenon. Aluminium made from Na⁺ + 2p is inert too, which real aluminium is not. The `--atoms` element column still prints `Ne`, the force-field row in use, while its composition columns name the nuclide (`128Xe`).

### Element_Display_Records

`src/data/elementsAll.js` (with its halves `elementsAllP1to5.js` and `elementsAllP6to7.js`) has 118 rows `[Z, symbol, name, colour, radiusPm, placeN, placeReason]`, plus a note where there is one, generated by `scripts/tables/elements/build.js`. Every reader takes the columns through `COL`:

- **Colours.** Jmol's CPK colours (`PAL.argbsCpk` in Jmol-SwingJS commit 709fd54), which define Z 1–109: iodine `#940094`, xenon `#429eb0`, lead `#575961`. Ds to Og (Z 110–118) have no standard colour, so they take the fallback grey `#94a3b8` and the note "no standard colour" (`COL.NOTE`, the eighth field).
- **Placement_Default** (task 13.7). `placeN` and `placeReason` are the N of the nuclide a placed atom of that element gets and the rule that chose it, `abundant`, `measured` or `natural`, served as `PLACE` ([physics-subatomic-analysis.md](physics-subatomic-analysis.md), "Placement_Defaults").
- **Radii.** The Pyykkö–Atsumi (2009) single-bond covalent radii, transcribed into the committed `pyykko2009.csv`.
- **Names.** IUPAC (4 May 2022), with IUPAC spellings: aluminium, caesium, sulfur.

`src/sim/atomDraw.js::elementOfZ` looks a Z up in the 16 page records, then the He–Ne display records (`src/data/elementsDisplay.js`), then the Element_Display_Records. An atom is drawn by its composition Z only when Z differs from its load-time element, so every layer-off scene draws exactly as before. The page's drawing radii are compressed (H 32, C 46 and K 77 for covalent radii of 32, 75 and 196 pm), so an Unsupported_Element's drawing radius is its covalent radius r₁ mapped through the least-squares line of the 16 page elements, 25.65 + 0.2667·r₁: Al 59, Xe 61, Pb 64, Og 68.

The CLI molecules line, the worker's Product_Counts and the parity harness all name an Unsupported_Element by its Z, so Na⁺ + 2p is counted as `Al` on every leg. The audio voices an atom by its composition Z, so the transmuted xenon plays xenon's Element_Note.

The molecule classifier writes a lone ion's charge with its magnitude when it is an integer of 2 or more: ³He²⁺ reads "Helium Ion (He²⁺)", and Mg²⁺, Ca²⁺ and O²⁻ read as written. A singly charged ion keeps its old text (`Na+`, `Cl⁻`, `Xe⁺`), and so does a fractional partial charge. This is display only: the species key that the expected products and the HUD match is still the element symbol. Of the catalog scenes only caf2_precipitate changes what it shows: its free Ca²⁺ ions, 8 at the first frame, read "Ca²⁺" instead of "Ca+" until they bond.

### Exact and illustrative

- Exact: symbols, names and the cited covalent radii.
- A convention, not physics: the CPK colours.
- Illustrative: the drawing radius, and the whole Unsupported_Fallback interaction. It is inert LJ physics with neon's parameters, not the element's chemistry, and its LJ size is neon's.

---

## Composition_Clouds

### How a cloud is built

The clouds are Slater-type orbitals: a nodeless radial function R ∝ r^(n\*−1)·e^(−ζr) with ζ = Z_eff/n\*. Z_eff comes from Slater's 1930 screening rules, which work for any Z and any ion. The effective quantum number n\* is 1, 2, 3, 3.7, 4.0 and 4.2 for n = 1 to 6, and n = 7 also uses 4.2. Each (n\*, orbital form) shape is fitted once, in units of 1/ζ, as a small mixture of Gaussians, and is scaled at draw time by n\*·a₀/Z_eff. Every fit keeps its normalised L2 error below the ORBITAL_FIT_BOUND of 0.1.

### Which electrons it draws

- **Charge state.** The renderer reads the atom's partial charge q, which `derive` keeps at (Z − e) plus the polarisation, and blends the integer charge states around it. `splatCharge.js::chargeStates(q, Z)` now clamps to [minState(Z), Z]; before task 11.10 it stopped at +3, so a bare Be⁴⁺ drew a Be³⁺ cloud.
- **Bare nucleus.** With e = 0 there is no electron and no cloud. Only the Nucleus_Marker draws, labelled with the charge: "H +1", "He +2".
- **Configuration.** The renderer uses `slaterRules.js::configuration(Z, q)`: a cation loses its highest-n electrons first, so Fe²⁺ is [Ar] 3d⁶, and an anion continues the Madelung order. This agrees with the kernel's isoelectronic Madelung filling for every e ≤ 18 and differs for d- and f-block cations, where the renderer's rule is closer to nature. Both are kept (OD14), and the Inspector tags the kernel's.
- **Every element.** `splatElementOfZ` returns a cloud element for every Z from 1 to 118, coloured as the canvas draws it.
- **f subshells.** There is no fitted f shape. An f subshell is drawn spherically averaged: one orbital with the s shape of its n\*, holding all its electrons, labelled "4f" or "5f".
- **Density_Mode.** A neutral atom uses its per-element density fit (the 16 committed ones plus He, Li, Be, B and Ne from task 11.9). An ion sums its subshells' s shapes.

### The extension fits

`scripts/orbitals/fitOrbitalsExt.js` reuses the committed fitting pipeline to add the shapes that Z up to 118 needs. The committed modules stay byte-identical (`fitOrbitals.js --check`).

| Set | Used for | Worst error |
| --- | --- | --- |
| d at n\* = 3.7 | 4d | 0.0742 (d_z²), 0.0526 for the other four |
| d at n\* = 4.0 | 5d | 0.0728 (d_z²), 0.0482 |
| n\* = 4.2: s, p, sp, sp², sp³, d | n = 6 and 7 | s 0.0056, p 0.0459, hybrids 0.0309–0.0401, d 0.0718 (d_z²) |
| Density_Mode | He, Li, Be, B, Ne | 0.0097–0.0171 |

For comparison, the committed worst d error is 0.0828 (n\* = 3, d_z²). The seven new modules total 36,783 B (10.8 KB gzip) and are imported statically, so a transmuted heavy atom has its cloud on its first frame.

### When the cloud label shows "≈"

The cloud label adds an amber "≈" Illustrative_Marker when the cloud has electrons and any of these holds:

- Z ≥ 87, where relativistic effects break Slater's rules;
- the element's neutral ground state breaks the Madelung order: Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, La, Ce, Gd, Pt, Au, Ac, Th, Pa, U, Np, Cm and Lr;
- the atom is a d- or f-block ion;
- a drawn state has an open f subshell.

So Xe⁺ (a main-group ion) has no marker, Fe⁺ reads "Fe +1 ≈", and a bare nucleus has neither a cloud nor a marker.

With the layer off nothing changed. 90 comparisons of the renderer state with runs from before task 11.10 were identical in every recorded field: WebGPU and Canvas, on knallgas_3d, water_liquid and mol_h2o, in every Cloud_Mode and Lobe_Style. All 352 Orbital_Gallery images were byte-identical.

### Exact and illustrative

- Exact: the electron count, which is the composition's e, and the configuration for e ≤ 18.
- Illustrative: every cloud shape and size. They are one-electron Slater-type orbitals with Slater's screening, fitted to Gaussians. Clementi–Raimondi exponents would be more accurate for neutral atoms up to Z = 86 but cover no ions (OD13). The f subshells, the d- and f-block ions and Z ≥ 87 are further approximations, which the "≈" marks.

---

## Teaching Note: What If a Proton or a Neutron Hit the Atom?

The Inspector's +n and +p buttons put a nucleon straight into the nucleus. In nature the nucleon has to reach the nucleus first, which is easy for a neutron and nearly impossible for a proton. Take ¹²⁷I, the only stable iodine isotope.

### A neutron

A neutron has no charge, so nothing pushes it away. A slow neutron that reaches ¹²⁷I is captured readily: the thermal (2200 m/s) cross section is 6.15 b (NIST NCNR, Sears 1992), and for iodine absorption is radiative capture, (n,γ).

- **The excited nucleus.** Capture forms ¹²⁸I with an excitation energy equal to the neutron separation energy, S_n = [M(¹²⁷I) + m_n − M(¹²⁸I)]·c² = 6826 keV, about 6.83 MeV, from the AME2020 masses. The nucleus sheds it as γ rays within about 10⁻¹⁴ s.
- **The recoil.** A photon of energy E kicks the nucleus with E²/(2Mc²). If one photon carried all 6.83 MeV, the ¹²⁸I atom would recoil with 195 eV. A cascade of several photons gives less, typically of order 10² eV. The I–I bond of I₂ holds about 1.5 eV, so the atom is knocked out of its molecule. This is the Szilard–Chalmers effect, named after the 1934 paper that used it to separate the radioactive iodine chemically from the irradiated iodine.
- **The decay.** ¹²⁸I is radioactive with t½ = 24.99 ± 0.02 min (NUBASE2020). In 93.1 ± 0.8 % of decays it emits an electron (β⁻, Q = 2122.5 keV) and becomes ¹²⁸Xe, a stable noble gas that bonds to nothing. In 6.9 ± 0.8 % it captures an electron or emits a positron (β⁺+EC, Q_EC = 1255.8 keV) and becomes ¹²⁸Te. ¹²⁸Te is listed as radioactive too, by double β⁻ decay, but with t½ = 2.25×10²⁴ y it counts as stable in practice.

This chain is neutron activation, used in reactors and in neutron activation analysis.

### A proton

A proton carries charge +1, and the iodine nucleus carries +53. To touch the nucleus the proton must climb the Coulomb barrier, V_C = 1.44 MeV·fm·Z₁Z₂/R with R = 1.2·(A₁^⅓ + A₂^⅓) fm. For p + ¹²⁷I that is 10.55 MeV.

At room temperature a particle has kT ≈ 0.026 eV (0.0257 eV at atom_builder's 298 K), about 4×10⁸ times too little. Quantum tunnelling lets a proton reach the nucleus below the barrier, but at thermal energies its probability is effectively zero, and the sandbox does not model it. So thermal protons never fuse with iodine. Only an accelerator beam above the barrier gets in. ¹²⁷I + p → ¹²⁸Xe then releases S_p(¹²⁸Xe) = 8166 keV plus the beam's centre-of-mass energy as γ rays. At those energies the proton more often knocks a neutron out, (p,n) to ¹²⁷Xe, than stays in.

For lighter targets the barrier is lower: 0.60 MeV for p + p, 2.19 MeV for p + ¹²C and 0.44 MeV for d + t, the reaction the deferred fusion item of the design starts from (Future Work 3).

### What the buttons do instead

- **No approach.** +n and +p skip the approach and the barrier. A slow neutron would get in as the buttons show; a free proton at room temperature would not.
- **Energy is recorded, not released.** The kernel books the separation energy as the Composition_Event's dE: −6826 keV for ¹²⁷I + n and −8166 keV for ¹²⁷I + p (the second includes the 13.6 eV by which m_p + m_e exceeds M(¹H)). No γ ray is emitted and the atom gets no recoil.
- **The product.** The new nuclide's mass and stability come from the Full_Tier at once, so ¹²⁸I shows its half-life and branches. It does not decay in Phase A; from task 3.2 the Decay_Engine decays it while the layer is on, ground state to ground state, at its half-life times the Decay_Clock factor.
- **The tooltip.** While the layer is on, the four nucleon buttons carry a tooltip that explains the direct placement, the slow neutron and the Coulomb barrier, computed for the selected atom ("about 10.55 MeV for ¹²⁷I"), and says that the simulation's neutron and proton particles are captured the same way: a neutron at any energy, a proton only above the barrier. It shows on hover, and on touch with a long press (500 ms), which does not fire the button; a tap still fires it.
- **The barrier line.** Under the neutron-capture line the Inspector shows the kernel's barrier for the selected atom and its ratio to the bath's kT: "Coulomb barrier for a proton: 10.55 MeV ≈ 4.1×10⁸ kT" for ¹²⁷I at 298 K, with the proton captures that changed the atom (task 3.24).

### What Phase B adds

- **Ionization_Table** (task 3.17, built): real energies for electron ops, described above.
- **Unbound_Breakup** (task 3.19): an unbound nucleus sheds its excess nucleons instead of being refused.
- **Nucleon particles** (task 3.21), with free-neutron decay at t½ = 609.8 s.
- **The Capture_Table** (task 3.22), parsed from the NCNR table.
- **Neutron capture** (task 3.23). The cross section falls as 1/v, σ(E) = σ_th·√(0.0253 eV/E), and the capture is followed by a γ cascade with exact two-body recoil.
- **Proton capture** (task 3.24, built), over the sharp Coulomb barrier with an illustrative radiative share f_γ = 10⁻²: σ_pγ = f_γ·πR²·(1 − V_C/E_cm) above the barrier and 0 at or below it, so no thermal proton is ever captured at any Cross_Section_Scale.
- **The Neutron_Source** (task 3.32).
- **The `neutron_activation` scene** (task 3.33). Eight I₂ molecules are hit by moderated neutrons, flash γ rays, are kicked out of their molecules, turn radioactive and then turn into xenon. A Decay_Clock factor shortens ¹²⁸I's apparent half-life to about 5 s, and a Cross_Section_Scale makes captures happen within seconds. Both factors are shown as illustrative.
- **Documentation.** Task 3.16 documents decay in [physics-subatomic-decay.md](physics-subatomic-decay.md). Task 3.34 documents capture, the Coulomb barrier, the Szilard–Chalmers recoil, slowing-down, the tracks and the photon colours in [physics-subatomic-capture.md](physics-subatomic-capture.md).

---

## Using It in the Sandbox

### Turning it on

- **The demo scene.** Open the Lab_Gallery, choose "Atoms & nuclei", then "Build atoms from protons and neutrons". That loads `atom_builder` with the layer on: an H₂ molecule, a lone H, a deuterium, a tritium and a Na⁺–Cl⁻ pair, at 298 K in a 2000 × 1200 × 400 pm box.
- **Any other scene.** Open the Developer drawer, then "Quark & nucleon view", and tick "Subatomic layer (this scene)". The switch is a frame-stamped Command and lasts until the next scene load.

### The Inspector's Composition section

Select an atom. The section shows a stability badge, the nuclide with its net charge, and three cells, p⁺, n⁰ and e⁻, each with its count and − / + buttons (44 × 44 px, keyboard accessible).

- **A press.** Each press sends one `tickle` Command; the page changes nothing itself, and the next Snapshot shows the result. While paused the status line says "Queued: it applies at the next step".
- **A refusal.** The status line shows the reason from the tables above.
- **Layer off.** The buttons stay focusable but are disabled, and explain "Composition changes need the subatomic layer (Developer drawer → Subatomic layer)".
- **The ionization line.** Under the buttons, what − e and + e book: "next ionization 13.60 eV · electron affinity 0.7542 eV" for H. A long press on touch shows its tooltip.
- **The card.** It shows the mass number, the element name ("Xenon-128"), q, the electron configuration (tagged when illustrative) and the kernel mass.

### Things to try in atom_builder (clouds on)

1. Select the lone H and press − e: a bare proton, with no cloud and "H +1" on its marker.
2. Press + p: "²He → ¹H + p…", and the proton flies off. Press + n, then + p: ³He²⁺, "He +2", still no cloud.
3. Press + e twice: He⁺ with a 1s cloud, then neutral He with its closed 1s² shell.
4. Arm iodine in the Place tool's palette, tap to place it, select it and press + p: ¹²⁸Xe, stable, drawn in xenon's colour, named Xe and tagged Unsupported. Press − p, then + n: ¹²⁸I, "radioactive · β⁻ / β⁺+EC · t½ 24.99 min".
5. Select the tritium and press + n: "⁴H → ³H + n. ⁴H is unbound: beyond the neutron drip line it sheds a neutron at once". The atom is tritium again, and a 1.2 MeV neutron leaves the box.

### From the CLI

Build the CLI with `cargo build --release --features cli --bin qas_sim` in `wasm-kernel/`, then run, for example:

```
./target/release/qas_sim atom_builder 2 --tickle 0:3:+p --tickle 0:2:+n --tickle 0:4:+n --comp --no-timing
```

`--tickle <frame>:<slot>:<op>` queues an op by kernel slot, and `--subatomic` turns the layer on for any scene. `--comp` prints the final composition as tab-separated `COMP slot z n ne net flags` lines on stderr, and `--events` prints the `CE` Composition_Event lines. While the layer is on, `--atoms` appends `z n ne q nuclide unsupported` to each atom line. The run above prints (tabs shown as spaces):

```
COMP 2 1 1 1 0 0
COMP 3 2 1 1 1 0
COMP 4 1 2 1 0 4
```

The lone H (slot 2) became ²H and the deuterium (slot 3) became ³He⁺. The tritium (slot 4) became ⁴H, which shed its neutron at the same boundary, so it is ³H again, flagged radioactive (4) and no longer natural. With `--events` the breakup prints as `DE 0 0 4 1 3 1 2 … n 1.5999992699753561e3 …`: Q = 1.6 MeV, of which the neutron takes 1.2 MeV and the capped recoil leaves 0.4 MeV in the medium.

---

## Where the Data Lives, and How to Rebuild and Check It

| Data | Committed files | Built by | Checked by |
| --- | --- | --- | --- |
| Detailed_Tier | `reference/nuclides.subatomic.v1.json`, `wasm-kernel/src/tables/nuclides.inc`, `src/data/nuclides.js` | `scripts/tables/subatomic/build.js` | `scripts/tables/subatomic/check.js` |
| Full_Tier | `reference/nuclides.full.v1.json`, `wasm-kernel/src/tables/nuclides_full.bin`, `nuclides_full.inc`, `src/data/nuclidesFull.json` | the same | the same |
| Ionization_Table | `reference/ionization.subatomic.v1.json`, `wasm-kernel/src/tables/ionization.inc`, `src/data/ionization.js` and its halves, from the NIST ASD CSV and the committed `scripts/tables/subatomic/data/ea-ning-lu-2022.csv` | the same | the same |
| Element_Display_Records | `src/data/elementsAll.js` and its two halves, from `scripts/tables/elements/pyykko2009.csv`, `iupacNames.csv` and Jmol's `PAL.java` | `scripts/tables/elements/build.js` | `scripts/tables/elements/check.js` |
| He–Ne page records | `src/data/elementsDisplay.js` | by hand | `src/sim/atomDraw.test.js` |
| Kernel element rows | `wasm-kernel/src/layout.rs`, `scenes.rs` (`EL_SYMS`, `EL_TABLE`) | by hand, with sources | `wasm-kernel/tests/element_set.rs` |
| Extension cloud fits | `src/sim/splat/orbitalShapes{3_7d,4d,4_2,4_2h,4_2d}.js`, `orbitalDensityExt.js`, `orbitalFitsExt.js` | `scripts/orbitals/fitOrbitalsExt.js` | `fitOrbitalsExt.js --check` |

The downloaded sources are cached, not committed, in `.check/tables/subatomic/sources/` and `.check/tables/elements/sources/` (git-ignored), each with a `manifest.json` of URL, retrieval date and SHA-256. The committed JSON repeats that metadata.

```
node scripts/tables/subatomic/build.js --offline   # rebuild both tiers and the Ionization_Table from the cache
node scripts/tables/subatomic/check.js             # regenerate in memory; fail on any byte difference
node scripts/tables/elements/build.js --offline    # rebuild the Element_Display_Records
node scripts/tables/elements/check.js
node scripts/spec.js tables                        # both checks, as the Check_Command spec stage runs them
node scripts/orbitals/fitOrbitalsExt.js --check    # the extension fits (about 160 s on one core)
node scripts/orbitals/fitOrbitals.js --check       # the committed fits stay byte-identical (about 170 s)
```

- **The builds.** Without `--offline`, `build.js` downloads a missing source with `/usr/bin/curl`, and `--refresh` downloads every source again.
- **The checks.** They never use the network. Without the cache, the subatomic check validates the committed files and skips the rebuild from source, and says so. The elements check falls back to the committed CSVs and the colours already in `elementsAll.js`.
- **Order of checks.** `check.js` validates the sources, uncertainties, conservation of Z and A by every mode, the Q-values, the N ranges and the unbound list. It then compares the blob, the include and the page data byte for byte with their regeneration from the JSON.
- **The Ionization_Table check.** It also checks the electron-affinity sanity rules: a bound EA is positive and below the first ionization energy, its cm⁻¹ and eV columns agree to their printed rounding, an unbound element has no value, and the noble gases and N are unbound. Without the NIST cache it still rebuilds the electron affinities from the committed CSV.
- **After a table change.** The kernel includes the blob and `ionization.inc`, so a table change needs a Wasm rebuild (`node scripts/build-wasm.js`). Record the new sizes as in "Files and sizes"; only a gzip size above its Size_Ceiling is a flag.

---

## Exact and Illustrative, at a Glance

| Quantity | Status | Why |
| --- | --- | --- |
| Z, N, e, net charge Z − e | exact | integers kept by the kernel |
| Nuclide masses, half-lives, branches, Q-values | exact, with uncertainties | AME2020 and NUBASE2020 |
| Values AME2020 or NUBASE2020 mark `#` | illustrative, marked | estimated from systematics |
| Nucleon-op dE (separation energy) | exact | mass differences from AME2020 |
| Electron-op dE, a stage NIST ASD lists | exact, with uncertainties; NIST's [ ] and ( ) marks tagged | NIST ASD ver. 5.12, Ning and Lu 2022 |
| Electron-op dE, a stage NIST does not list | illustrative, "≈" and tagged | Slater's rules |
| Shell filling, neutral ground state of the 21 kernel elements | exact | none of them breaks the Madelung order |
| Shell filling, d- and f-block ions and Madelung exceptions | illustrative, tagged | real ions lose ns first |
| Composition_Cloud shapes and sizes | illustrative | Slater-type orbitals, Slater's rules, Gaussian fits |
| f subshells, Z ≥ 87, d/f ions in the cloud | illustrative, "≈" | spherical average; relativity |
| β spectra (Detailed_Tier) | illustrative for forbidden transitions | allowed shape only |
| Unsupported_Fallback | illustrative, tagged | inert LJ with neon's parameters |
| Element colours | a convention | Jmol CPK |
| Mass of an untabulated (Z, N) | illustrative, marked | Z + N u |
| Coulomb barrier | a standard estimate | sharp-cutoff radius R = 1.2·(A₁^⅓ + A₂^⅓) fm |
| Nucleus_View Z, N, A and proton/neutron counts | exact | Snapshot composition |
| Nucleus radius and packed marker positions | empirical estimate and illustrative layout, marked | R = 1.2·A^(1/3) fm; teaching picture |
| Proton uud, neutron udd and zero-net-flavour sea pairs | exact teaching content | canonical valence content |
| Quark positions, Gluon_Flux, sea motion and transition sketches | illustrative, marked | Nucleus_View Illustrative_Marker |

---

## Sources

- AME2020: M. Wang et al., Chin. Phys. C 45, 030003 (2021), doi:10.1088/1674-1137/abddaf. Files `mass_1.mas20.txt`, `rct1.mas20.txt` and `rct2_1.mas20.txt` from <https://www-nds.iaea.org/amdc/ame2020/>.
- NUBASE2020: F. G. Kondev et al., Chin. Phys. C 45, 030001 (2021), doi:10.1088/1674-1137/abddae. File `nubase_4.mas20.txt`, same site.
- ENSDF decay radiations through the IAEA LiveChart API, <https://nds.iaea.org/relnsd/v1/data>.
- CODATA 2018: u·c² = 931494.10242 keV, m_e = 5.48579909065×10⁻⁴ u.
- Thermal neutron cross sections: V. F. Sears, Neutron News 3(3), 26–37 (1992), as tabulated by NIST NCNR, <https://www.ncnr.nist.gov/resources/n-lengths/list.html> (iodine σ_abs = 6.15 b, checked 2026-12-11).
- L. Szilard and T. A. Chalmers, "Chemical Separation of the Radioactive Element from its Bombarded Isotope in the Fermi Effect", Nature 134, 462 (1934), doi:10.1038/134462b0.
- Jmol CPK colours: `src/org/jmol/c/PAL.java`, Jmol-SwingJS commit 709fd54f917c3707f550cc6fd3a27c4d39d280fa.
- P. Pyykkö and M. Atsumi, "Molecular Single-Bond Covalent Radii for Elements 1–118", Chem. Eur. J. 15, 186–197 (2009), doi:10.1002/chem.200800987.
- IUPAC Periodic Table of the Elements, 4 May 2022.
- J. C. Slater, "Atomic Shielding Constants", Phys. Rev. 36, 57 (1930), doi:10.1103/PhysRev.36.57.
- NIST ASD: A. Kramida, Yu. Ralchenko, J. Reader and NIST ASD Team, NIST Atomic Spectra Database (ver. 5.12), 2024, doi:10.18434/T4W30F. Ionization energies of H–Og as CSV from <https://physics.nist.gov/cgi-bin/ASD/ie.pl> (retrieved 2026-12-12).
- C. Ning and Y. Lu, "Electron Affinities of Atoms and Structures of Atomic Negative Ions", J. Phys. Chem. Ref. Data 51, 021502 (2022), doi:10.1063/5.0080243, Tables 2 and 3 and Sec. 7, transcribed from the authors' copy.
