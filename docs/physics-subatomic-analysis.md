# Placing Any Element, the Decay Speed, the Superheavy Chain and the Radiation Analysis

This page describes the Phase B follow-ups of the subatomic-expansion spec as built: placing an atom by its proton count (Z_Placement, task 13.3), the nuclide a placed element gets (the Placement_Defaults, task 13.7), the Decay_Speed_Control and its Auto_Clock (task 13.5), the superheavy_chain scene (task 13.7), the Particle_Births and the Radiation_Delivery (task 13.1), and the Radiation_Analysis panel with its Energy, Detector and Tracks views (tasks 13.17, 13.18, 13.20 and 13.22) and the Detector's counts-from choice (task 15.6).

Related pages: [physics-subatomic-decay.md](physics-subatomic-decay.md) covers the Decay_Engine, the Decay_Clock, the particle transport and the Geiger_Counter. [physics-subatomic-capture.md](physics-subatomic-capture.md) covers capture, the slowing-down and the Track_Renderer. [physics-subatomic-sound.md](physics-subatomic-sound.md) covers the sounds that read the same deliveries. [physics-subatomic-composition.md](physics-subatomic-composition.md) covers the Nuclide_Table and the Element_Display_Records. The design and the full as-built record are in `.kiro/specs/subatomic-expansion/design.md`, Components 23–28.

"Exact" here means the number comes from a cited evaluation or follows from a stated rule without approximation. "Illustrative" means it is a simplification, and the UI marks it with an Illustrative_Marker where it is shown. The table near the end collects both, and "Known Limitations" lists what the built scenes do not show.

Decay, the deliveries and the panel's data need the Subatomic_Layer on. Z_Placement works with the layer on or off.

---

## Z_Placement: an Atom by Its Proton Count

`wasm_add_atom_z` places one atom from a proton count Z, an optional neutron count N, a net charge q, a position, a velocity and a local temperature (`wasm-kernel/src/physics/atom_add.rs`, `place_z`). It returns the new slot, or −code when it refuses. N = −1 asks for Natural_Mode, the natural nuclide of Z.

### Validation first

`check_z` reads only, and `place_z` writes nothing until it passes. The first failing check names the code:

1. 14 `badInput`: a non-finite position, velocity or local temperature, or N below −1.
2. 3 `zBelowOne`, 4 `zAboveMax`: Z outside 1–118.
3. 8 `noNuclide`: an explicit N with no Full_Tier ground state of Z (N above 255 included). 11 `unbound`: that ground state is a Particle_Unbound_Nuclide. An unbound placement is refused in both layer states, because with the layer off it could not break up.
4. 6 `neNegative`: q > Z. 7 `neOverflow`: Z − q > 255.
5. 12 `unboundAnion`: q = −1 on an element whose anion is unbound, or any q ≤ −2.
6. 13 `noFreeSlot`: every slot is taken. (`wasm_add_atom` overwrites slot 0 in that case; this channel refuses.)

The export takes Z, N and q as 32-bit integers and keeps them unnarrowed, so Z = 300 is refused rather than wrapped.

### What it writes

It takes the lowest free slot and places the atom with the mass `composition::derive` gives: the Element_Table weight for a kernel element with N omitted, `standard_mass(Z)` for Natural_Mode without a kernel row, or the ground state's neutral-atom mass plus (e − Z)·m_e for an explicit N. A kernel element with N omitted gets the same composition `wasm_add_atom` gives (`init_natural`), so the two calls make the same atom. Every other placement runs the labelled-SMILES path (`apply_label` with `Label { z, a: Z + N or 0, charge: q }`, then `derive`). An atom whose Z has no kernel row uses the Unsupported_Fallback. Only the new slot's columns are written, and the result is the same whether the layer is on or off.

### The interface

| Call                                                                     | Arguments                                                                                               | Returns                                                        |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `wasm_add_atom_z(x, y, z, vx, vy, vz, protons, neutrons, charge, t_eff)` | pm, pm/fs, K; `neutrons` −1 for Natural_Mode                                                            | the slot ≥ 0, or −code                                         |
| worker `addAtomZ` (`src/sim/simCoreAddAtomZ.js`)                         | `{ id, x, y, z = 0, vx = 0, vy = 0, vz = 0, protons, neutrons = −1, charge = 0, tEff = 298, atFrame? }` | `{ slot, code }`, with `id` mapped to the slot on success      |
| `simClient.addAtomZ(cmd, { atFrame }?)`                                  | the worker command without `type`                                                                       | `{ seq, reply }`                                               |
| `wasmBridgeCommands.js::wasmAddAtomZ(cmd)`                               | as the worker; `tEff` defaults to the bath                                                              | a Promise of `{ slot, code }`                                  |
| `Z_PLACEMENT_RESULTS[code]`                                              | 0–14                                                                                                    | the code's name                                                |
| `zPlacementEntries(eventLog)`                                            | the worker's event log                                                                                  | the Commands_File entries that replay the session's placements |

- **Worker.** Sent without a stamp, `addAtomZ` applies on arrival, between two steps. With `atFrame: f` it waits for the boundary before frame f + 1. A count that is not an integer is refused as 14 without a kernel call. The event log keeps each placement in the Commands_File spelling with the defaults filled in, so a session replays on the CLI.
- **CLI.** A Commands_File entry `{"atFrame": 12, "type": "addAtom", "protons": 118, "neutrons": 176, "x": 900, "y": 600, "z": 0}`, with `neutrons`, the velocity, `charge` and `tEff` optional (−1, 0, 0, 298). `"z"` is the coordinate, so the counts are spelled `protons` and `neutrons`. Each entry prints `[add] frame=f slot=s z=Z n=N q=q code=c` on stderr.
- **Parity.** The Property 6 cases draw up to two placements each (Z 1–118, N natural or a bound ground state, q −1 to +2), and the CLI, the Wasm_Build, the Sim_Worker and the repeat agree bit for bit. Two fixed cases place ²⁹⁴Og in atom_builder with the layer on (it α-decays twice) and in knallgas with the layer off (it stays).
- **Display.** A placed atom with no kernel row is drawn and named by its Element_Display_Record, with the tag "Unsupported element (shown as inert)". A placed ²⁹⁴Og reads "Og · Oganesson-294" in the Inspector, drawn in the "no standard colour" grey `#94a3b8`.
- **Unchanged.** `wasm_add_atom`, the worker's `addAtom`, every loader, the golden files and the Start_Hash_Manifest. No existing scene issues a Z_Placement.

---

## Placement_Defaults: Which Nuclide a Placed Element Gets

`scripts/tables/elements/placement.js` gives each Z a Placement_Default from the committed Full_Tier (`reference/nuclides.full.v1.json`). The rules, in order:

1. **`abundant`**: Z has a primordial isotope. Take the most abundant, as the kernel's `natural_index` does.
2. **`measured`**: among the bound ground states of Z with a measured half-life (no `#`, no limit), take the longest-lived one whose dominant mode has a measured Q-value or is spontaneous fission. The dominant mode is the largest listed branch, reading `~x` as x, `?` as 0 and a limit as half its bound.
3. **`natural`**: otherwise `natural_index(Z)`.

Ties go to the lower N. On the committed table 84 elements are `abundant` (Z 1–83 except Tc and Pm, plus Th, Pa and U), 34 are `measured` (Tc, Pm, Z 84–89 and 93–118) and none is `natural`, which stays as the fallback. Some defaults: ¹H, ¹²C, ⁷⁹Br, ¹³⁰Te and ²³⁸U (abundant); ⁹⁷Tc, ¹⁴⁵Pm, ²⁰⁹Po, ²²²Rn, ²²⁶Ra, ²⁴⁴Pu and ²⁹⁴Og (measured).

- **Where it lives.** Each Element_Display_Record row is `[Z, symbol, name, colour, radiusPm, placeN, placeReason]` plus the note where there is one (`COL.PLACE_N` 5, `COL.PLACE_REASON` 6, `COL.NOTE` 7). `src/data/elementsAll.js` serves the records as `PLACE` and `placeOf(z)`. `check.js` re-derives them, so a default that differs from its rule fails `node scripts/spec.js tables`.
- **What a placement sends.** `src/data/elementPlacement.js::placementNeutrons(z)` gives −1 (Natural_Mode) for an `abundant` default and the record's N otherwise. Natural_Mode lands on the record's nuclide for all 84 `abundant` elements and keeps a kernel element's standard atomic weight, as `addAtom` does. For a `measured` element N must be sent: Natural_Mode differs for 10 of them, ²⁵⁹No, ²⁶⁷Rf, ²⁷⁰Hs, ²⁷⁷Mt, ²⁸¹Ds, ²⁸¹Rg, ²⁸¹Cn, ²⁸⁶Nh, ²⁹⁰Mc and ²⁹⁴Og (Natural_Mode gives ²⁹⁵Og, whose half-life is longer but whose decay energy is an estimate). canvas-first-ui's 118-element palette (its task 41, not built yet) is to read `placementNeutrons` and send nothing else.
- **Why, in the Inspector.** The nuclide's tooltip for a default reads, for example, "²⁹⁴Og: the longest-lived oganesson isotope with a measured half-life and decay energy, the isotope placed by default; 118 protons and 176 neutrons". An `abundant` default reads "the most abundant hydrogen isotope in nature".

The rule is a choice; the nuclides it picks and their data are NUBASE2020's and AME2020's.

---

## Nuclides That Will Not Decay Here

A radioactive nuclide is not a Decaying_Nuclide when the Decay_Engine models none of its channels. The page data (`src/data/nuclidesFull.json`) marks these rows with a page-only bit, `NO_CHANNEL` (128), which `scripts/tables/subatomic/fullChannels.js` computes with the kernel's channel rule. It marks 63 rows, the kernel's count of `decay::lambda(k) > 0 && !decay::is_decaying(k)`, which `tests/superheavy_chain.rs` checks row by row. 25 of them list only unmodelled modes (fission, double β, cluster emission). The other 38 list their modelled modes only as `?` or 0 %, which weigh nothing beside a measured branch (²⁸²Cn's `α ?` beside its fission ≈ 100 %), or the modelled mode has no positive Q or no tabulated daughter (³⁶Na, ¹⁴²Er, ²⁷⁶Bh, ²⁷⁷Bh, ²⁷⁹Hs and ²⁸⁰Hs). The bit made the file 125 B larger (183,885 B).

The Inspector's stability line names the listed modes with their branches and the real half-life, says why the atom stays, and shows the Illustrative_Marker:

| Nuclide               | Stability line                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| ²⁸²Cn                 | radioactive · spontaneous fission ≈ 100 % · t½ 1.1 ms · fission is not modelled, so this atom will not decay here   |
| ¹²⁸Te (Detailed_Tier) | radioactive · double β⁻ decay 100 % · t½ 2.25 Yy · double β decay is not modelled, so this atom will not decay here |
| ²⁷⁶Bh                 | radioactive · α ? / spontaneous fission ? · t½ 60 s (est.) · fission is not modelled, …                             |
| ⁴¹Mg                  | NUBASE2020 gives no half-life, so this atom will not decay here                                                     |

The line adds no "shown ≈ …" for the Decay_Clock. An unbound nuclide gets no such note, because its Unbound_Breakup acts.

**With the layer off**, a radioactive nuclide the layer would decay keeps its composition, and its line adds " · decay is off: the subatomic layer is off" (`inspectorCompLayer.js`; `#inspStability` carries `data-decay="off"`). The tooltip says that decay runs only with the layer on, that placing a radioactive atom does not turn it on, and where the switch is. Nothing on the page turns the layer on by itself.

---

## The Decay_Speed_Control and the Auto_Clock

### The kernel read

`decay::shortest(&State)` scans the active slots and returns the shortest half-life among the Decaying_Nuclides present, its Full_Tier row and the number of atoms holding it; two rows with the same half-life go to the lower row. A slot counts when `lambda(k) > 0` and `decay_modes::modelled_weight(k) > 0`, which sums the channel weights without building a β CDF, so the read writes nothing. With the layer off it returns none. `wasm_decay_shortest()` gives `[t_half_s, row, count, z, n, isomer]`, or `[0, −1, 0]` with none. The worker's `decayInfo` read returns `{ scale, shortest }`.

### The control

`src/sim/decaySpeedControl.js` is a 44 px menu button. It mounts at the foot of the Inspector's composition section and in the Radiation_Analysis header, and both mounts draw the one shared state (`decaySpeedStore.js`; the choices, the Auto loop and the placement clock are `decaySpeedState.js`, its two worker requests `decaySpeedCmds.js`, and the placed nuclide's lookup `decaySpeedPlace.js`).

- **Button.** "Decay ×10¹²", "Decay · Auto ×7.8×10⁹" or "Decay · Scene ×4.3×10²⁰".
- **Menu.** 44 px `menuitemradio` buttons: ×1, ×10⁶, ×10¹², ×10¹⁸, ×10²⁴, Auto, and "Scene ×…" for a scene with its own clock. Escape, the arrow keys and a press outside close it.
- **Note.** "shortest: ²⁹⁴Og, t½ 0.7 ms · shown ≈ 1 s (clock ×7.8×10⁹)". The half-life is NUBASE2020's text from the page data. "(n atoms)" follows the nuclide when more than one atom holds it, " · real half-life" ends the note at ×1, " · Auto clamped at ×10³⁰" follows a clamp, and with none present it reads "no decaying nuclide here".
- **Marker.** While the factor is not 1, the note carries the Illustrative_Marker: decays run that many times faster than in nature, and the shown time is illustrative while the half-life is NUBASE2020's.
- **Commands.** Each choice sends one `decayScale` Command, which the worker applies between two steps and logs with its frame, so a session replays on the CLI. The control shows only while the layer is on.

### Auto

At 1× the worker steps 60 frames of 1.5 fs a second, 90 fs of simulated time, so a half-life t½ shows as t½ / (s · 90 fs) seconds. The Auto_Clock is the factor at which the shortest half-life present shows as 1 s:

Auto_Clock = clamp(t½ / (1 s × 90 fs), 1, 10³⁰), sent rounded to two significant digits.

- **When it reads.** Each mirrored Snapshot runs the Auto loop while the layer is on. It asks `decayInfo` once a second, or 250 ms after the last read when the Snapshot's set of (Z, N, flags) changed. One read is in flight at a time. A reply to a request made before a load or a reset is dropped.
- **When it sends.** Only when the factor in use lies outside a factor of 2 of the unrounded Auto_Clock. So after Auto has acted, the shortest half-life shows between 0.5 s and 2 s unless the clock is clamped. With no Decaying_Nuclide present it keeps the factor.
- **A placement (task 15.1).** In Auto, a page placement of a Decaying_Nuclide sends that nuclide's Auto_Clock as a `decayScale` Command first, unless a shorter-lived one is already present. This covers `wasmAddAtomZ` and `createAtomPm` (the Place_Tool, Centre_Place, the drawer's molecule spawn and Edit_Undo's re-add). The worker logs the Command before the placement, so a ²⁹⁴Og placed into atom_builder after the ³H has decayed runs at 7.8·10⁹ from its first frame. The half-life comes from the page data, which Auto fetches. Before the data arrives, the placement goes out alone and the next read sets Auto.
- **Where it runs.** `bindDecaySpeed()` is bound at sandbox boot, so Auto runs whether or not the Inspector or the panel is open. The kernel and the CLI still start every load at the scene's own clock or at ×1; the page sends any other factor.

| Shortest present | t½           | Auto_Clock     | Shown at 1×                  |
| ---------------- | ------------ | -------------- | ---------------------------- |
| ²⁹⁴Og            | 0.7 ms       | 7.8·10⁹        | 1.0 s                        |
| ²⁹⁰Lv            | 9 ms         | 1.0·10¹¹       | 1.0 s                        |
| ²⁸⁶Fl            | 130 ms       | 1.4·10¹²       | 1.0 s                        |
| ¹²⁸I             | 24.99 min    | 1.7·10¹⁶       | 1.0 s                        |
| ³H               | 12.32 y      | 4.3·10²¹       | 1.0 s                        |
| ²³⁸U             | 4.463 Gy     | 10³⁰ (clamped) | 1.6 s                        |
| ⁸Be              | 8.19·10⁻¹⁷ s | 1 (clamped)    | decays at its first boundary |

A chain retargets at each step. After the ²⁹⁴Og is gone ²⁹⁰Lv is the shortest, and so on. ²⁸²Cn is not a Decaying_Nuclide, so the last clock stays.

**At a load** a new client epoch selects the mode from the scene's catalog entry. The mode is not persisted.

| Scene                                                            | Mode  | Factor                                                              |
| ---------------------------------------------------------------- | ----- | ------------------------------------------------------------------- |
| tritium_decay, decay_chain, neutron_activation, superheavy_chain | Scene | the scene's own clock, nothing sent                                 |
| atom_builder                                                     | Auto  | 4.3·10²¹ (³H) at the first read                                     |
| a chemistry scene                                                | Auto  | nothing read while the layer is off; Auto acts once it is turned on |

---

## The Superheavy Chain

`superheavy_chain` (`wasm-kernel/src/scenes.rs`) holds 12 ²⁹⁴Og atoms in a 1600 pm periodic cube (Fill, pad 100 pm, at least 300 pm apart) at 298 K, γ 0.05, catalog seed 313, with the layer on. Its `SCENE_LAYERS` row sets the Decay_Clock to 1.44·10¹¹ and the Range_Scale to 10⁷.

| Step          | Mode                                      | Real t½ | Shown at 1×                                | α energy here |
| ------------- | ----------------------------------------- | ------- | ------------------------------------------ | ------------- |
| ²⁹⁴Og → ²⁹⁰Lv | α                                         | 0.7 ms  | 0.054 s (a decay chance of 0.19 per frame) | 11 706 keV    |
| ²⁹⁰Lv → ²⁸⁶Fl | α                                         | 9 ms    | 0.69 s                                     | 10 845 keV    |
| ²⁸⁶Fl → ²⁸²Cn | α                                         | 130 ms  | 10.0 s                                     | 10 210 keV    |
| ²⁸²Cn         | spontaneous fission ≈ 100 %, not modelled | 1.1 ms  | stays                                      | —             |

- **Catalog.** "Watch the heaviest element decay", "Superheavy α chain ²⁹⁴Og → ²⁹⁰Lv → ²⁸⁶Fl → ²⁸²Cn", with the equation ²⁹⁴Og → ²⁹⁰Lv + α → ²⁸⁶Fl + 2α → ²⁸²Cn + 3α and ΔH −3 205 200 000 kJ/mol (−Q of the three steps, 33 219.2 keV).
- **Card.** "About five ²⁹⁴Og atoms have ever been observed, so these twelve are a thought experiment. In nature the chain ends when ²⁸⁶Fl or ²⁸²Cn splits by fission. Fission is not modelled here, so ²⁸²Cn stays." It also gives each shown half-life, with the marker line "decay clock ×1.4×10¹¹".
- **Display.** All four elements are past the kernel rows, so they use the Unsupported_Fallback, draw in the "no standard colour" grey and carry the Unsupported_Element tag. The Decay_Speed_Control loads on "Decay · Scene ×1.4×10¹¹".
- **Observed** (`tests/superheavy_chain.rs`, 1800 frames). Seed 313 gave 35 α steps with 11 of the 12 atoms at ²⁸²Cn, and seed 314 gave 36 with all 12. Every event is α, ground state to ground state, with the Full_Tier Q of its parent. Each slot runs 118 → 116 → 114 → 112 in order. No ²⁸²Cn decays, and no He atom is born, because at the Range_Scale 10⁷ the α particles leave the box. From a parent at rest the α takes the two-body share of Q to 10⁻⁹. In the scene it is within 10⁻⁴ of that share, because the parent moves. The live page took 78.5 s at 1× under load for all twelve to reach ²⁸²Cn.
- **Heating.** Each daughter keeps the capped recoil of 20.7 eV ([physics-subatomic-decay.md](physics-subatomic-decay.md), "The Recoil Cap"), and twelve atoms hold little heat, so the gas heats: the 20 s audio clip's recording went from 258 K to 64 654 K.

### What is exact and what is illustrative in it

- **Exact:** the half-lives and branches (NUBASE2020), the α Q-values (AME2020: ²⁹⁴Og 11 867 ± 31 keV, ²⁹⁰Lv 10 997 ± 58 keV, ²⁸⁶Fl 10 355 ± 41 keV), and the momentum and energy balance of each step.
- **Illustrative, marked:** all four nuclides are Full_Tier-only, so each step goes ground state to ground state (`DF_ILLUSTRATIVE`), and AME2020 marks the four masses as estimates (`#`). The Energy_Histogram draws the three α lines with the "≈" marker, and the track details mark their energy and their parent.
- **Illustrative, renormalised:** NUBASE2020 gives ²⁸⁶Fl α 59 % and fission 41 %, and lists fission as `?` for ²⁹⁴Og and ²⁹⁰Lv. Fission is dropped and α takes the full rate (OD9), so every step carries `DF_RENORMALISED` and every ²⁸⁶Fl here α-decays. The card says fission is not modelled.
- **Illustrative, marked:** the Decay_Clock factor and every shown half-life, and the Range_Scale.

---

## The Radiation_Delivery

### Particle_Births in the kernel

`physics/tracks.rs` records every Radiation_Particle the kernel spawns: up to `MAX_BIRTHS` = 1024 a frame of `BIRTH_STRIDE` = 6 f64, `[id, kind, ke_kev, x, y, z]`, with the wrapped box position. So a charged birth's point is its `TV_START` vertex. Past the cap a birth is counted in `birth_overflow`. `particles::spawn` records it after a successful spawn.

A spawn between two frames (the Radioactive_Source and Neutron_Source emissions, the CLI `--particle` and `--beam`, the Commands_File `particle` and `emitNucleon`) happens after the last frame was read. So `tracks::end_frame`, the boundary's last call, seals the record, and the next spawn or frame opens a new one. The record read after a step holds the spawns since the previous frame ended, the between-frames ones first. The births change no atom and are not in `state_hash`; with the layer off nothing is recorded.

- **Exports.** `get_particle_births()`, `wasm_birth_len()`, and `wasm_track_stats` ends with `births` and `birth_overflow`.
- **CLI.** `--births` prints `PB\tframe\tid\tkind\tke\tx\ty\tz` on stderr and ends the `[tracks]` line with `births=… birth_overflow=…`. Without the flag nothing changes.

### The delivery

After every step, `src/sim/simCoreEvents.js` (`collectRadiation`) appends the births and the frame's Decay, Capture and Interaction_Event rows to the epoch's track record. Each row's atom slot becomes the page atom id in the copy (−1 for none, as a free neutron's decay; a kernel-born atom gets its `BORN_ID_BASE` id). With the layer off it returns after one call.

`radiationDelivery` posts the record as the `tracks` message after each Snapshot whose frames made anything, with `births`, `nBirths`, `decayEvents`, `nDecay`, `captureEvents`, `nCapture`, `interactEvents` and `nInteract` beside the track vertices and Photon_Rays. So an electron capture, which emits only a neutrino, still arrives. Per Snapshot it carries at most 2048 births and 1024 rows of each log; anything past that is dropped and counted in `trackInfo.snapshotDropped` (`[verts, rays, births, decays, captures, interactions]`). The delivery is display data: no reply, no log entry and no kernel call, and the Snapshot is unchanged.

- **Parity.** The births join the parity parts, so the CLI's PB lines, the raw Wasm_Build, the Sim_Worker and the repeat agree bit for bit (Property 6), and the binary's PB lines equal the in-process replay (Property 7).
- **Cost.** `collectRadiation` takes a median 0.33 µs a step with the layer off and 0.67–1.67 µs with it on, at most 0.45 % of the cheapest layer-on step.

---

## The Radiation_Analysis Panel

The **Analysis** toggle in the Radiation group (Lucide `chart-column`, named "Radiation analysis panel: energy, detector and tracks") opens a Floating_Panel, "Radiation analysis", at (8, 66) and 23 rem wide. It starts closed on every load, keeps its place, and returns focus to the toggle when closed from the keyboard. The toggle stays enabled with the layer off.

- **Header.** The mode tabs (Energy, Detector, Tracks, and Spectrum, disabled with "Spectra arrive in Phase C"), with one roving tab stop; the Decay_Speed_Control; Freeze; and the Analysis_Window: 10 s, 60 s or since open, in simulated time at 1×. Every control is a native 44 × 44 px button.
- **Layer off.** It reads "This scene has the subatomic layer off, so there is no radiation to analyse. Turn it on in the Developer drawer (Subatomic layer)." and shows no data.
- **Redraw.** At most 10 times a second, on a delivery or a control change; a quiet window still slides on the Snapshot tick. Nothing of the panel runs while it is closed.
- **Commands.** It sends none but the Decay_Speed_Control's `decayScale`.

### The store

`src/sim/radiationStore.js` subscribes to the deliveries only while the panel is open or the Cloud_Chamber_View toggle is on. Its arrays are made on first use, and the last release drops them, so the next open starts empty. It keeps:

- the **birth ring**, 65 536 births of `[frame, kind, keV, parent]`. A birth's frame is its delivery's, up to one Snapshot late;
- **`links`**, particle id → the event that emitted it (a decay's particles, a capture's photons, an interaction's secondary), 8192 ids. A birth with none is "a source or a beam";
- the **Parent_Table**, one entry per kind of parent with its flags and count (1024), so a line keeps its label after its events have left `links`;
- the **event list**, the 50 newest births, decays and captures;
- the **Track_Index**, 4096 charged tracks with up to 256 vertices each, the path length and the end. An `END` vertex at or below 0.01 keV counts as stopped and above it as escaped, because the page does not know the bath temperature the kernel's stop threshold uses.

### Energy mode

The Energy_Histogram counts births by kind in 1/100-decade bins (`src/sim/radiationHistogram.js` and its siblings).

- **Bins.** k = ⌊100·log₁₀(E / 1 meV)⌋ from 1 meV to 100 MeV, bins 0–1099, with underflow and overflow. Every birth lies exactly inside its bin's edges. A bin is 2.3 % wide, which separates ²⁸⁶Fl's 10.21 MeV α from ²⁹⁰Lv's 10.85 MeV. The 0.03–0.5 meV electrons that anions shed by detachment land in underflow, and the note counts them.
- **Window.** The newest delivery's frame minus 600 or 3600 frames, or the frame the panel opened at. The counts are kept incrementally over the ring and rebuilt on a new store, epoch or window choice. When births beyond 65 536 have been overwritten the note says "the window holds only the newest 65 536 births". A pause holds both the counts and the window.
- **Freeze** keeps the counts while the simulation runs; the kind and axis toggles still repaint.
- **Lines.** A line is a local maximum of a kind with at least 5 counts and at least 3 times the median of each side band (bins 3–8 away), with at least half of the births in it and its two neighbours from one parent. A β peak is never a line. Its label is the parent and the mean energy: "²¹⁰Po α 5.30 MeV", "²²Na γ 1274.5 keV", "e⁺e⁻ annihilation 511.0 keV" (a parentless photon line within 0.05 keV of m_ec²), "n + ¹H → ²H γ 2223.2 keV", or "α 5.49 MeV (source or beam)". The capture photon is 1.32 keV under the 2224.6 keV capture energy: the deuteron's recoil.
- **Endpoint ticks.** One dashed tick per β⁻ or β⁺ parent in the window, at Q minus the fed level: "³H endpoint 18.59 keV", three for ¹²⁸I (2122.5, 1679.6 and 1153.0 keV), "¹n endpoint 782.3 keV". The kernel's ²²Na β⁺ endpoint is 546.8 keV against ENSDF's 545.7 keV; both are bin 873.
- **Illustrative.** A line, tick or series whose parent carries `DF_ILLUSTRATIVE` (a Full_Tier-only nuclide, a liquid-drop breakup, a free neutron's decay) or `CXF_SPLIT` (a capture's γ split by illustrative draws) is drawn with an amber "≈" on the canvas and an Illustrative_Marker in the list, and its series is tagged in the note ("α illustrative").
- **Drawing.** Log energy over the whole decades that hold counts (at least three). Steps at least 2 px wide. α amber solid, e⁻ sky dashed, e⁺ pink dotted, p red dash-dot, n grey long-dash, photons gold as a double line. A linear or log count axis. Labels in up to 3 rows; the list names every line. The canvas comes first in the mode, because the header takes about 300 px of the panel at the tablet sizes.

**Reference spectra** (`radiationHistogramSpectra.test.js`, through the worker core on the vendored Wasm). Every line and tick lies in its reference bin:

| Case                                                                      | Line or tick                                                     | Measured                                              |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------- |
| tritium_decay, 1200 frames                                                | ³H endpoint tick, no electron above it                           | 18.592 keV, bin 726                                   |
| decay_chain, 3600 frames                                                  | ²²Na γ; ²¹⁰Po α; ²¹⁰Bi endpoint (illustrative); ²²Na β⁺ endpoint | 1274.487 keV; 5304.422 keV; 1161.155 keV; 546.796 keV |
| neutron_activation, 3600 frames                                           | ¹²⁸I endpoints; free neutron endpoint (illustrative)             | 2122.504, 1679.603, 1153.039 keV; 782.347 keV         |
| water_cluster, layer on, thermal Neutron_Source, Cross_Section_Scale 10¹⁰ | n + ¹H → ²H γ, 25 counts                                         | 2223.249 keV, bin 934                                 |
| superheavy_chain, 7200 frames                                             | ²⁹⁴Og, ²⁹⁰Lv, ²⁸⁶Fl α, 12 counts each, illustrative              | 11 706.252, 10 845.166, 10 209.330 keV                |
| atom_builder with the α, β⁻, β⁺ and γ sources                             | α line; γ line; annihilation line                                | 5485.560 keV; 661.657 keV; 510.999 keV                |

In superheavy_chain with every kind shown, the detachment electrons stretch the axis to 10 meV–100 MeV and the three α lines fall in neighbouring steps. Hiding e⁻ fits 100 keV–100 MeV and separates them.

### Detector mode

The Detector_Plot draws the Geiger_Counter's rate over the last 120 s against an Expected_Curve (`src/sim/radiationDetector.js` and its siblings).

- **Bins.** The `onGeigerHit` frames in bins of 60 frames on the absolute frame grid, so a count is a rate per second at 1×. A ring of 121 slots holds the current bin and the 120 whole bins before it, which are drawn. A pause holds the plot.
- **Anchor t₀.** The next bin edge after the latest of: the plot opening, the source list going from some sources to none, the scene beam stopping (task 15.5), a Decay_Clock change, a new epoch, a Re-anchor press, and placing or moving the detector (without the last, a detector placed later would measure empty seconds). The note says when and why: "44 counts in the last 120 s; t₀ 36 s ago (the last source stopped)."
- **Waiting for the free neutrons.** After a stop of something that emits neutrons (a neutron scene beam, or the last source when a Neutron_Source was among them), t₀ waits until no free neutron is left in the box, because neutrons still in flight keep making new ¹²⁸I and the Expected_Curve is a pure decay (`src/sim/radiationDetectorWait.js`). A free neutron is a record of kind neutron in the newest Snapshot's particle block, read from the page's copy of it; the kernel removes one it captures, lets escape or decays. The plot then anchors at the first Snapshot with none left, "(the scene beam stopped and the free neutrons cleared)". With none in flight at the stop it anchors at once, and a stop of Radioactive_Sources alone never waits. After 1800 frames (30 s at 1×) it anchors anyway, "(… free neutrons were still in flight 30 s later)". Re-anchor, a clock change, a detector placed or moved and a new epoch still anchor at once and end a wait.
- **While waiting.** The note reads "Waiting for the free neutrons to clear (25 left)… Neutrons in flight keep making new ¹²⁸I, so the decay curve starts once they are gone (at most 30 s after the stop). 0 counts from ¹²⁸I decays in the last 120 s." The canvas draws the rate and the line "Waiting for the free neutrons to clear (25 left)…", with no t₀, curve or curve legend, and the label says R₀ is measured over the 5 s after the neutrons clear. In neutron_activation the wait after stopping 16 thermal Neutron_Sources and the beam took 5–23 s (median 8.5 s) in 80 live runs.
- **R₀.** The measured mean R̄ over the 5 s after t₀ gives R₀ = R̄·(W ln 2 / T)/(1 − 2^(−W/T)), with W = 5 s and T = T_shown: the rate at t₀ of a decay whose 5 s mean is R̄. A curve through R̄ itself would start low, by 28 % for ¹²⁸I's 5 s. The label shows both.
- **Expected_Curve.** R(t) = R₀·2^(−(t − t₀)/T_shown), with T_shown = t½ / (s · 90 fs), drawn from t₀ + 5 s to now. There is none while R₀ is being measured, at factor 0, or for a nuclide with no half-life.
- **Clock changes.** A change of the Decay_Speed_Control's factor, Auto's included, is marked on the time axis with an amber triangle and its factor, and anchors. An epoch's first factor is not a change.
- **Nuclide.** By default the parent with the most Decay_Events since t₀, then the one with the most atoms present that decay here. ¹²⁸Te (2β⁻ only) and the `NO_CHANNEL` rows are left out. A native picker of at least 44 px offers the others, and a pick is kept after its nuclide leaves.
- **Counts from (task 15.6).** A second native select, "Counts", sets what the plot counts: the decays of the curve's nuclide ("¹²⁸I decays", the default) or "All hits". While no nuclide is here, the plot counts every hit. R₀ and the Expected_Curve use the counts shown.
- **Attribution.** A charged hit carries its particle's id. The store's `links` take the id to the event that emitted it (`src/sim/radiationDetectorFrom.js`), and the hit counts under a nuclide when that event is a Decay_Event of the nuclide; a free neutron's decay counts as ¹n's. A link evicted from `links` is read from the particle's Track_Index record, which keeps its event from the birth. A γ ray has no track id, so it counts only under All hits.
- **Late links.** The Geiger_Counter counts a delivery before the store takes it, so a hit waits for its link. It counts in its own second when the link arrives, and under no nuclide once the store has taken a delivery 60 frames (1 s at 1×) past it with still no link.
- **By source.** Each source has its own bins (`radiationDetectorCounts.js`), which share t₀ and the clock marks and keep their own R₀. Changing the choice or the curve's nuclide redraws at once.
- **Label and marker.** "Expected curve: ¹²⁸I · t½ 24.99 min (NUBASE2020) · decay clock ×3.3×10¹⁵ · shown half-life 5.0 s · R₀ 3.88 /s at t₀ (5 s mean 2.80 /s). Counting ¹²⁸I decays only: a hit counts when its particle came from a ¹²⁸I decay; γ rays have no track and count only under All hits." Under All hits it ends "Counting every hit." The note reads "12 counts from ¹²⁸I decays in the last 120 s; …", and the legend "¹²⁸I counts /s". The Illustrative_Marker always shows, because the counter is ideal; its reasons add the clock when s ≠ 1 and the Full_Tier note for a Full_Tier-only nuclide.
- **No detector.** "Place a Geiger counter (Radiation → Geiger) to plot its rate".
- **Freeze** holds a copy of every source's bins, t₀, the marks and a wait in progress while the counting goes on. The Analysis_Window does not apply.

### Tracks mode

Track inspection picks a track on the canvas, shows what made it, and lists the newest events (`src/sim/trackPick.js`, `trackDetails.js`, `trackText.js`, `rendererTracksPick.js`).

- **When.** A tap picks a track while the panel shows its Tracks mode or the Cloud_Chamber_View is on. The router asks last in its tap handling, so a Tool's own tap wins; drags, long presses and two-finger Camera gestures never reach it.
- **Rules.** An atom within the pick radius at pointer-down (32 px at zoom 1) wins, and the tap selects it. In the chamber view no atom is drawn, so a track wins there. Otherwise the tap takes the nearest drawn track segment within 24 CSS px, projected through the Track_Renderer's own view, whose last vertex is younger than the 2 s fade (or the held pick). The Range_Scale needs no term: the vertices lie where the track is drawn. The fade clock holds while paused, so a paused track stays pickable while it shows.
- **Highlight.** A 1 px white core over a halo in the kind's colour, drawn after the tracks at full opacity, held past the fade until another pick, Close, closing the panel or a new scene.
- **Details card.** The title is the kind and the birth energy ("α particle · 5.30 MeV"). The rows: the particle and its id; the energy at birth (the Particle_Birth's); the path, "2770 pm, about 2.8 cm of air at the Range_Scale 10⁷", with the Illustrative_Marker ("its true length" at 1, "nothing slowed it" at 0); the real CSDA range in dry air from NIST ESTAR, PSTAR or ASTAR, "4 cm, CSDA (NIST ASTAR)", or a bound below the table's first energy; the end (stopped and became He²⁺ or H⁺, joined the gas, captured by an ion, annihilated into two 511 keV photons, escaped after one box diagonal with its energy left, or still in flight); the parent, "²¹⁰Po α decay → ²⁰⁶Pb, Q 5407.5 keV, frame 297", a capture with its E*, an interaction, or "a source or a beam"; and the birth frame. A photon or a neutron has "Track: none". A decay row gives Q, the fed level, its particles and its atom; a capture row E* and its γ count.
- **Markers in the card.** The path at a Range_Scale other than 0 or 1, and the energy at birth, the parent, a decay's Q and a capture's E* when the parent carries `DF_ILLUSTRATIVE` or `CXF_SPLIT`.
- **Birth frame.** A birth with a parent shows the event's frame, which is exact; one without shows its delivery's.
- **List.** A listbox of the 50 newest births, decays and captures, newest first, as 44 px option buttons ("α 5.30 MeV", "²¹⁰Po α decay · frame 297"), with an Illustrative_Marker on an entry whose parent is illustrative. One roving tab stop: the arrow keys, Home, End, PageUp and PageDown move it; Enter, Space or a tap picks. The list holds still while frozen and for 350 ms after a finger lifts from it. A list pick lights its track only while that track is visible; a faded one shows its details and says so.
- **Chamber view.** With the panel closed, a pick opens it in its Tracks mode.

---

## Known Limitations

- **No 511 keV line in decay_chain.** At its Range_Scale 10⁷ nearly every ²²Na positron leaves the box before it stops (none of 13 annihilated in 60 s at task 13.18; 1 of 19 in about 40 s at speed 4 at checkpoint 14), so the 511 keV bin stays under the five counts a line needs. The β⁺ source at the default Range_Scale gives the line. A scene change in the kernel would be needed.
- **No 2224.6 keV line in neutron_activation.** The scene holds 8 I₂ and no ¹H. The n + ¹H line is checked in water_cluster instead.
- **Little ¹²⁸I in neutron_activation.** The scene beam stops from the source palette (task 15.5), and the Detector_Plot can count ¹²⁸I's decays alone (task 15.6), but the scene holds 16 iodine atoms. The beam alone keeps about one ¹²⁸I present: 30 s of beam gave 8 captures and 1 ¹²⁸I decay after the stop. Sixteen placed thermal Neutron_Sources for 4 s give about 8.5 ¹²⁸I decays after the stop, and a detector counts about 1 of them, so one run cannot show the curve.
- **¹²⁸I is still made after the stop, so t₀ waits.** The free neutrons still in flight keep activating iodine for a few seconds, and about 45 % of the ¹²⁸I decays after the stop came from atoms made after it. With t₀ at the stop the pure-decay curve ran low: pooled over 80 live runs with their own seeds, the ¹²⁸I counts from t₀ + 5 s to t₀ + 30 s were 55 against the curve's 29. The plot now waits for the free neutrons to clear, and the later windows no longer run above the curve. The wait costs counts, though: ¹²⁸I falls from 4.85 atoms a run at the source stop to 2.89 at the new t₀. Rerun on the same seeds, the 80 runs gave 36 counts in the 30 s after t₀ (25 in the R₀ windows), short of the 40 the test asks for, and 11 counts from t₀ + 5 s against the curve's 24.2, below its 95 % band (15–34). 600 worker-core runs with the Geiger_Counter's rule gave 257 counts and 135 against 118.2 (band 97–140), so the live shortfall is most likely chance at low counts. About 90 runs would reach 40 counts. A longer activation gives fewer, because the iodine burns to ¹²⁸Xe. With 120 ¹²⁸I placed by Z_Placement, the rate follows the ¹²⁸I curve over its first 10 s.
- **Pooled runs need their own seeds.** The Decay stream is keyed by (seed, frame, slot), so every load of a scene on its catalog seed draws the same decay chance for a slot in each frame. Two runs that activate the same iodine at different times still see it decay at the same frame. Runs pooled for statistics must load with their own seeds (`loadClassicExperiment(id, { seed })`, `qas_sim --seed`).
- **The Geiger_Counter sees about 20 % of straight β tracks** in neutron_activation (a 100 pm disc, Range_Scale 0).
- **Auto keeps a factor after its nuclide is gone.** In atom_builder Auto holds ³H's 4.3·10²¹, the ³H decays within a second or two, and with nothing left decaying the factor stays (Req 42.5). Before task 15.1 a ²⁹⁴Og placed afterwards raced Auto's next read: in 14 checkpoint 14 runs Auto caught ²⁹⁴Og itself once, ²⁹⁰Lv 8 times and ²⁸⁶Fl 5 times. A placement now sends its Auto_Clock first. In 10 live runs ²⁹⁴Og lived 122–130 frames under 7.8·10⁹, and Auto then sent 1.0·10¹¹ and 1.4·10¹². Only a placement made before the page data has loaded still waits for Auto's next read. A decay product that is shorter-lived than its parent also waits for that read.
- **Two α tracks can run within half a pixel** of each other in decay_chain; a tap then picks the nearer.

---

## Exact and Illustrative, at a Glance

| Quantity                                            | Status                                                       | Why, or where it is marked                                 |
| --------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- |
| Z_Placement's composition, mass and refusals        | exact                                                        | the labelled-atom rules, the Full_Tier                     |
| Placement_Default nuclide                           | a stated rule over exact data                                | the Inspector's nuclide tooltip                            |
| A nuclide that will not decay here (²⁸²Cn, 63 rows) | the real mode and half-life; the stop is the model's         | Inspector stability line, marked                           |
| Decay_Speed_Control factor and the shown half-life  | illustrative, marked                                         | the control's note in the Inspector and the panel header   |
| Auto_Clock and its clamp                            | illustrative, marked                                         | the same note, "Auto clamped at ×10³⁰"                     |
| Superheavy α energies                               | ground state to ground state, estimated masses, illustrative | "≈" and the marker in the Energy_Histogram; the track card |
| Superheavy branches (²⁸⁶Fl's 41 % fission dropped)  | renormalised, illustrative                                   | OD9; the Lab_Gallery card says fission is not modelled     |
| superheavy_chain clock ×1.44·10¹¹                   | illustrative, marked                                         | Lab_Gallery marker line, the control                       |
| Particle_Births and the delivered events            | exact                                                        | bit for bit on every leg                                   |
| Energy_Histogram bins and counts                    | exact                                                        | one count per birth, in its bin                            |
| Line and endpoint energies                          | exact where the parent is                                    | marked "≈" where the parent is illustrative                |
| Detector_Plot counts                                | from an ideal counter, illustrative                          | the curve label's marker                                   |
| A hit's nuclide (counts from)                       | exact: the hit's particle linked to its Decay_Event          | γ rays count only under All hits                           |
| Expected_Curve and T_shown                          | the decay law at the scaled clock, illustrative              | the curve label's marker, always                           |
| Track path as air at the Range_Scale                | illustrative, marked                                         | the details card's Path row                                |
| CSDA range in dry air                               | exact data                                                   | NIST ESTAR, PSTAR, ASTAR                                   |
| Stopped or escaped split at 0.01 keV                | a page rule                                                  | the details card's End row                                 |
| A birth's frame without a parent                    | up to one Snapshot late                                      | the details card's Born row                                |

---

## Trying It

1. Open "Watch the heaviest element decay" in the Lab_Gallery's "Atoms & nuclei". The twelve ²⁹⁴Og become ²⁹⁰Lv within a second, ²⁸⁶Fl within a few, and ²⁸²Cn over the next minute. Tap a ²⁸²Cn: the Inspector says fission is not modelled and the atom will not decay here.
2. Open the Radiation context's **Analysis**. The Energy mode shows the three α lines with their "≈"; hide e⁻ to separate them.
3. Until canvas-first-ui's 118-element palette lands, a page Z_Placement goes through `wasmAddAtomZ`, as the live checks did. In atom_builder, let the ³H decay under Auto, then place ²⁹⁴Og with `wasmAddAtomZ({ id, x, y, protons: 118, neutrons: placementNeutrons(118) })`. The factor steps 7.8·10⁹ (sent ahead of the placement), 1.0·10¹¹ and 1.4·10¹² along the chain.
4. Load "A radioactive decay chain", open the Analysis in its Tracks mode, pause and tap an α track: the card gives its path at the Range_Scale 10⁷ and its real 4 cm range in air.
5. In "Make iodine radioactive with neutrons", place a Geiger_Counter and open the Detector mode to see the rate against the Expected_Curve. Stop the scene beam from the source palette and pick ¹²⁸I as the curve's nuclide: the plot waits for the free neutrons to clear, then counts ¹²⁸I's decays alone against the curve. "All hits" adds every other hit, the free neutrons' β among them while they last.

From the CLI, in `wasm-kernel/` after `cargo build --release --features cli --bin qas_sim`:

```
./target/release/qas_sim superheavy_chain 600 --events --births --no-timing
./target/release/qas_sim atom_builder 300 --commands place.json --decay-scale 1e12 --events --no-timing
```

- The first prints a `DE` line per α step and a `PB` line per birth, the first reading (tabs as spaces) `PB 1 0 alpha 1.1706283159403376e4 1.0707…e3 4.7357…e2 1.0873…e1`: frame, id, kind, kinetic energy in keV and the birth point in pm. It ends with `[decay] decay_scale=1.44e11 decays=28 …` and `[tracks] range_scale=1e7 … births=81 birth_overflow=0`.
- With `place.json` holding `[{"atFrame": 0, "type": "addAtom", "protons": 118, "neutrons": 176, "x": 900, "y": 600, "z": 0}]`, the second prints `[add] frame=0 slot=7 z=118 n=176 q=0 code=0`, then the chain's three α steps (frames 0, 5 and 116) to ²⁸²Cn and `[decay] decay_scale=1e12 decays=3 …`.

---

## Sources

- NUBASE2020: F. G. Kondev et al., Chin. Phys. C 45, 030001 (2021), doi:10.1088/1674-1137/abddae.
- AME2020: M. Wang et al., Chin. Phys. C 45, 030003 (2021), doi:10.1088/1674-1137/abddaf.
- M. J. Berger, J. S. Coursey, M. A. Zucker and J. Chang, ESTAR, PSTAR and ASTAR, NIST Standard Reference Database 124 (2017), doi:10.18434/T4NC7P.
- ENSDF decay data through the IAEA LiveChart API, <https://nds.iaea.org/relnsd/v1/data>.
