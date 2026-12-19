# Radioactive Decay, Particles and the Energy Ledger

This page describes Phase B of the subatomic-expansion spec as built: how a nucleus decays, how its products move, how they act on atoms, and how the energy ledger keeps account of every step. It covers the Decay_Engine and its kinematics (tasks 3.2 and 3.6), the Decay_Clock and the decay scenes (task 3.11), Unbound_Breakup (task 3.19), the Particle_System and its transport (tasks 3.5, 3.21 and 3.27), the interactions with atoms (task 3.9), the energy ledger (task 3.1), the Radioactive_Source and the Geiger_Counter (tasks 3.13, 3.14 and 3.16), and the validation (task 3.15).

Related pages: [physics-subatomic-composition.md](physics-subatomic-composition.md) covers Z, N and e, the two tiers of the Nuclide_Table and the Inspector's composition buttons. [physics-subatomic-capture.md](physics-subatomic-capture.md) covers neutron and proton capture, the Coulomb barrier, the slowing-down and scattering models, the Track_Renderer and the photon palette. The design and the full as-built record are in `.kiro/specs/subatomic-expansion/design.md`, Components 4, 5, 6, 10–14 and 18.

The Phase B follow-ups have pages of their own. [physics-subatomic-analysis.md](physics-subatomic-analysis.md) covers placing an atom by its proton count, the Placement_Defaults, the Decay_Speed_Control and its Auto_Clock, the superheavy_chain scene, the Radiation_Delivery and the Radiation_Analysis panel. [physics-subatomic-sound.md](physics-subatomic-sound.md) covers the radiation, decay and transmutation sounds and their review clips. [physics-subatomic-views.md](physics-subatomic-views.md) covers source markers, visible neutrons, light-source rays, the Beam_Target scene and the Nucleus_View.

"Exact" here means the number comes from a cited evaluation or follows from a stated rule without approximation. "Illustrative" means it is a simplification, and the UI marks it with an Illustrative_Marker where it is shown. The table near the end collects both.

Everything on this page runs only while the scene has the Subatomic_Layer on. With the layer off the kernel calls none of it, and every existing scene keeps its start-of-feature hashes.

---

## The Decay_Engine

### When an atom decays

`decay::step` runs once per frame, at the frame boundary after the queued composition ops (`wasm-kernel/src/physics/decay.rs`). A frame is N_SUB·DT = 1.5 fs of simulated time.

- **Rate.** Each radioactive nuclide has λ = ln 2 / t½. The half-life comes from the Detailed_Tier row when there is one (³H 12.32 y, ²²Na 2.6019 y, ²¹⁰Po 138.376 d, ¹²⁸I 24.99 min) and from the Full_Tier otherwise. A NUBASE2020 estimate (`#`) or limit is taken at its value. A stable row, or one with no half-life, never decays.
- **Decision.** Each slot draws u = uniform(seed, `Decay`, frame, 0, slot, 0) and decays when u < p = −expm1(−λ·s·Δt_frame), where s is the Decay_Clock factor. The draw is taken whether or not the slot decays, so no other draw depends on the outcome. A slot is decided once per frame; a radioactive daughter waits for the next boundary.
- **Order.** Free neutrons are decided first, then the atoms in slot order, each slot's Unbound_Breakup running just before its decision.
- **Log.** Each step writes a Decay_Event of 19 f64 (`DE_*`: frame, sub, slot, parent and daughter (Z, N) and rows, mode, Q, the fed level, flags, the particle count and first id, the neutrino, recoil and medium energies, and the parent particle's id for a free neutron). At most `MAX_DECAY_LOG` = 256 are kept per frame; past that the decay still happens and is counted.

### Which mode

`decay_modes::channels` builds at most 16 weighted channels per nuclide (the largest Full_Tier entry needs 12). Draw k = 1 picks a channel by weight; for a Detailed_Tier mode, draw k = 2 picks the fed level.

- **Detailed_Tier nuclides** take every mode, branch, Q-value, daughter and level from the table (ENSDF through the IAEA LiveChart API).
- **Full_Tier-only nuclides** go ground state to ground state with Q from the AME2020 masses, flagged `DF_ILLUSTRATIVE`. A β-delayed item (β⁻n, β⁺p, …) is a two-step channel: the β step, then the emission, with the item's Q split in equal halves (illustrative).
- **β⁺ and EC.** NUBASE2020's `B+` counts both. Where it does not split them, the engine uses the allowed-approximation ratio f_K/f_β⁺ (`DF_SPLIT`). For ²²Na's 1274.53 keV branch that gives EC/β⁺ = 0.1122 against ENSDF's 0.104; for ¹²⁸I's B+ 6.9 % it gives capture 0.99967 of the branch.
- **Unknown branches.** A branch NUBASE2020 lists as `?` gets weight 0 when the entry has a measured one. When every branch is `?`, they share equal weights (`DF_EQUAL_WEIGHTS`, illustrative). 438 bound radioactive Full_Tier entries are of this kind.
- **Unmodelled modes.** Spontaneous fission, cluster emission and double β decay are dropped and the rest renormalised, while λ keeps the full half-life (`DF_RENORMALISED`, OD9). ²⁵²Cf decays α only (its 3.1 % fission dropped). 25 entries keep no modelled mode and never decay: 9 that decay only by 2β⁻ (⁷⁶Ge, ⁸²Se, ⁹⁶Zr, ¹⁰⁰Mo, ¹¹⁶Cd, ¹²⁸Te, ¹³⁰Te, ¹³⁶Xe, ¹⁵⁰Nd) and 16 that decay only by fission.
- **No capture without an electron.** An EC channel is void on a bare atom, so a bare ⁷Be never decays and a neutral one gives ⁷Li.

### The daughter atom

A step changes the atom to (Z + ΔZ, N + ΔN, e + Δe) and runs `composition::derive`, which sets the element, the force-field columns, the mass and the charge. The velocity is rescaled by m_old/m_new before the recoil is added. An emitted nucleus leaves bare, and the atom keeps its electrons except the one EC takes, so ³H β⁻ gives ³He⁺ and ¹²⁸I β⁻ gives ¹²⁸Xe⁺.

An anion the Ionization_Table says cannot hold its extra electron sheds it at the same boundary (`detach.rs`, cause `detachment`): ²²Na β⁺ ends as neutral ²²Ne, and ²¹⁰Po α ends as ²⁰⁶Pb⁻, because Pb⁻ is bound. A decay that changes (Z, N) clears the composition's Natural_Mode origin; an isomeric transition keeps it.

| Mode | What leaves the atom | Shown as |
| --- | --- | --- |
| α | a bare ⁴He nucleus | an α particle |
| β⁻ | an electron and an antineutrino | an electron; the antineutrino is escaped energy (OD5) |
| β⁺ | a positron and a neutrino | a positron |
| EC | a neutrino; the atom loses one electron | nothing; the vacancy is flagged `DF_VACANCY` for Phase D |
| γ (IT) | photons | Photon_Rays |
| n … 4n, p … 3p, p + α | neutrons, protons, an α | nucleon and α particles |
| d, t, ³He | the cluster | no particle kind: escaped energy, `DF_UNSPAWNED` |

---

## Decay Kinematics

`decay_products::emit` solves every step with exact momentum balance (`wasm-kernel/src/physics/decay_products.rs`). Particles are relativistic (E² = (pc)² + (mc²)²); atoms are Newtonian with their MD mass, because that is the kinetic energy the integrator and the ledger read. Momenta are in u·pm/fs and energies in kJ/mol (1 u·pm²/fs² = 1 kJ/mol). The solve is in the lab frame from the parent's own momentum, so the parent's thermal motion is part of it.

### The energy a step releases

T = (M_before − M_after − Σ m_products)·c² of the composition masses (the Nuclide_Table mass plus (e − Z)·m_e), summed in u before the conversion. For ²¹⁰Po the α's 4 u cancel inside the sum, so its 3.6·10¹⁴ kJ/mol of rest energy never reaches a column. When the step feeds a Detailed_Tier level, the level takes E_level for its γ cascade and the primary emission takes T − E_level, so a β endpoint is the table's Q − E_level.

### Two-body emission: α and nucleons

The products leave along keyed isotropic directions with one common momentum s, found from Σ T(s) + |P − s·Σd|²/2M_d = T + KE_parent by Newton's method. The left side is convex, so the iterates fall to the one root in 3–6 steps. One product is the textbook two-body decay, back to back in the parent's frame. Several nucleons share the momentum equally (illustrative).

*Deviation from "exact relativistic two-body kinematics":* a relativistic daughter would take T_r²/2M_dc² less energy. The difference is 2.8·10⁻⁵ keV for ²¹⁰Po and 2.8·10⁻⁴ keV for ⁸Be → 2α, below the Q uncertainties (0.071 and 0.035 keV).

### Three-body β decay

The lepton's kinetic endpoint along its keyed direction is the two-body solution with the lepton alone (Q less a recoil of at most 3.4 eV for ³H). Its energy is x times that endpoint, with x drawn from the β CDF: the Detailed_Tier level's 65-point allowed-shape spectrum, or a cached row computed at load for a Full_Tier nuclide. The neutrino, along its own keyed direction, takes the remainder from a quadratic that has a root for every x ≤ 1, and the daughter takes the rest of the momentum.

Over 1920 ³H decays the mean electron energy is 5.760 keV against the CDF's 5.696 keV (0.74 standard errors).

### Electron capture, γ rays and cascades

EC and γ use the same massless quadratic with no lepton. In a cascade every photon but the last takes its tabulated energy plus its recoil E²/2Mc², the last takes the rest of the level, and a level with no listed γ sheds one photon; at most `MAX_GAMMAS` = 8. A ²⁴Na decay gives its two lines within 0.26 keV, the spread being the Doppler shift of the β recoil.

### β-delayed emission

The first step keeps its Q-value and leaves the intermediate excited to E\* = S_x + Q/2. The emission step takes all of E\*. ⁹Li gives β⁻ 49.5 % and β⁻n 50.5 %; ⁸B, whose β⁺ is always followed by α, has two-step channels only.

### Free-neutron decay

A neutron particle decays with t½ = 609.8 s (NUBASE2020) times the Decay_Clock factor, divided by its Lorentz factor (a 2.1 % dilation at 20 MeV). It becomes a proton and an electron at its position, and the antineutrino is booked as escaped. Q = (m_n − m_p − m_e)c² = 782.347 keV and the electron's endpoint is 781.596 keV. The rest-frame kinematics are solved in closed form and boosted to the lab, so no Newtonian step enters. The Decay_Event has slot −1 and the neutron's id.

### Draw keys

All on the `Decay` stream, (seed, `Decay`, frame, sub, slot, k):

| k | Draw |
| --- | --- |
| 0, 1, 2 | the decision, the channel, the level |
| 3, 4 | the first emitted nucleus's direction |
| 5 | the β energy |
| 6, 7 | the electron or positron direction |
| 8, 9 | the (anti)neutrino direction |
| 10 … 15 | the second to fourth nucleons |
| 16 + 2j, 17 + 2j | the j-th γ photon |
| 32 + 2·step | Unbound_Breakup step `step` |

A free neutron's draws use sub = 1 and its particle id in the slot key, so no particle key equals an atom key.

### How well it conserves

`tests/decay_products.rs` decays 384 channels each of ³H, ¹⁴C, ²⁴Na, ²⁴ᵐNa, ²²Na, ⁴⁰K, ²¹⁰Po, ⁸Be, ¹²⁸I, ⁷Be, ⁹Li, ²⁵²Cf, ⁸B and four direct nucleon emitters, half of the parents moving at 2 pm/fs. Baryons and charge balance exactly. The largest relative errors are 1.9·10⁻¹⁵ for energy and 3.6·10⁻¹⁵ for momentum, and the ledger sum is unchanged to 10⁻¹² of each round's release.

---

## The Recoil Cap

A ²¹⁰Po α gives its ²⁰⁶Pb daughter about 103 keV, 310 pm/fs, above the integrator's speed limit. A diagnostic scan (`tests/diag_recoil.rs`) found that the force field loses energy once a kicked atom carries more than about 2000 kJ/mol (20.7 eV). So the change in an atom's velocity at one boundary is capped at

recoil_cap(M) = min(15 pm/fs, √(2 · 2000 kJ/mol / M)).

Above it the atom keeps the capped recoil along the same direction. The rest of the kinetic energy, with its momentum, goes to the ledger's `medium` column: the recoiling nucleus slows in the implicit chamber gas (`DF_RECOIL_MEDIUM`). The same cap applies to the Impulse_Channel of every particle interaction and capture.

- Every ³H recoil (at most 3.4 eV, 14.84 pm/fs) and an isomeric transition's few eV stay in full.
- An α recoil keeps 20.7 eV, far above any bond energy, so the atom is still flung out of its molecule. In atom_builder a ²¹⁰Po α takes 5304.4 keV, the Pb keeps 0.02073 keV and 102.99 keV goes to `medium`.
- In the decay tests the cap acts on every α and nucleon emitter, on 380 of 384 ²⁴Na and 340 of 384 ²²Na, and on no ³H, ¹⁴C or ²⁴ᵐNa.

The cap is illustrative: it is a limit of the force field, not of the physics. The UI does not show the capped share; the Decay_Event carries it as `medium_kev`.

---

## The Decay_Clock

### The rule

The Decay_Clock factor s multiplies every λ in `frame_probability` and is read nowhere else, so it changes when atoms decay and nothing about how they move (Req 9.3). It is 1 after every load. Any finite s ≥ 0 is accepted; 0 stops every decay (a deviation from Req 9.1's s ≥ 1). The setters are the CLI `--decay-scale <s>`, the Commands_File `decayScale` entry, `wasm_set_decay_scale` and the worker's `decayScale` command. A scene can carry its own default in `scenes.rs::SCENE_LAYERS`, and every setter overrides it. On the page the Decay_Speed_Control (task 13.5) sends the factor: the scene's own, a preset, or the Auto_Clock, which holds the shortest half-life present near 1 s ([physics-subatomic-analysis.md](physics-subatomic-analysis.md)).

At 1× the worker steps 60 frames a second, 90 fs of simulated time, so a half-life t½ shows as t½ / (s · 90 fs) seconds.

| Scene | s | Nuclide | Real t½ | Shown at 1× |
| --- | --- | --- | --- | --- |
| tritium_decay | 4.32·10²⁰ | ³H | 12.32 y | 10 s (600 frames) |
| decay_chain | 1.33·10¹⁹ | ²¹⁰Bi | 5.012 d | 0.36 s |
| decay_chain | 1.33·10¹⁹ | ²¹⁰Po | 138.376 d | 10 s |
| decay_chain | 1.33·10¹⁹ | ²²Na | 2.6019 y | 69 s |
| neutron_activation | 3.33·10¹⁵ | ¹²⁸I | 24.99 min | 5 s |
| neutron_activation | 3.33·10¹⁵ | free neutron | 609.8 s | 2 s |
| superheavy_chain | 1.44·10¹¹ | ²⁹⁴Og | 0.7 ms | 0.054 s |
| superheavy_chain | 1.44·10¹¹ | ²⁹⁰Lv | 9 ms | 0.69 s |
| superheavy_chain | 1.44·10¹¹ | ²⁸⁶Fl | 130 ms | 10 s |

One clock serves a scene (OD3). That is why decay_chain uses ²¹⁰Bi → ²¹⁰Po → ²⁰⁶Pb with ²²Na rather than ¹⁴C: ¹⁴C's 5.70 ky is 15,000 times ²¹⁰Po's half-life, so a factor that shows ²¹⁰Po in seconds would show ¹⁴C in 42 hours.

### Where the factor shows

Wherever a half-life or a decay count is shown and s is not 1 (Req 9.4, 23.3), with an Illustrative_Marker:

- **Inspector.** The stability badge reads "radioactive · β⁻ · t½ 12.32 y · shown ≈ 10 s (clock ×4.3×10²⁰)". Its tooltip and the marker's tooltip say that decays run that many times faster than in nature and that the shown time is illustrative while the half-life is NUBASE2020's. A long press shows both tooltips on a touch screen. The factor comes from the worker's `decayInfo` read, asked at most once a second and again after a scene load (`src/sim/decayClock.js`). At s = 0 the badge reads "decays stopped (clock 0)".
- **Geiger_Counter.** Under the reading "2.5 /s · 46" a second line reads "ideal counter · decay clock ×4.3×10²⁰ · illustrative".
- **Lab_Gallery card.** The description quotes the factor and the shown half-life, and a marker line reads "illustrative decay clock ×4.3×10²⁰" (neutron_activation: "decay clock ×3.3×10¹⁵ · cross sections ×10⁸"; superheavy_chain: "decay clock ×1.4×10¹¹").
- **Decay_Speed_Control** (task 13.5), in the Inspector's composition section and the Radiation_Analysis header: the factor and the shortest-lived decaying nuclide's shown half-life, "shortest: ²⁹⁴Og, t½ 0.7 ms · shown ≈ 1 s (clock ×7.8×10⁹)".
- **Detector_Plot** (task 13.20): the Expected_Curve's label gives the factor and the shown half-life.
- **CLI.** `qas_sim` ends a run with `[decay] decay_scale=4.32e20 decays=28 log_overflow=0 void_ec=0` when the scene has its own clock or `--decay-scale` is given.

### Validation

Two Target_Tests in `scripts/validate/tests/subB.js` fit the half-life from the decays. Each atom-boundary is one Bernoulli trial, so the maximum-likelihood rate is p̂ = decays / atom-boundaries at risk, and the band is the 3σ binomial band around the table's p₀.

- `sub.halflife` runs 2016 atoms of each of ³H, ²²Na, ²¹⁰Po, ¹²⁸I and the Full_Tier-only ²¹¹Po at a clock that shows each half-life as 50 frames. The fitted half-lives are within 0.966–1.009 of the table's, every one inside its band (about ±7 %).
- `sub.i128` runs neutron_activation as the page does, 96 seeds of 7200 frames. 1242 ¹²⁸I atoms made by capture gave 1215 decays and a fitted 1467 s against 1499.4 s (ratio 0.979, z +0.75), with a β⁻ share of 0.9342 against 0.931.

Run them with `node scripts/validate.js sub.halflife sub.i128`.

---

## Unbound_Breakup

A nucleus beyond a drip line lives about 10⁻²² s, which no clock stretches, so it falls apart at the boundary that made it, at any Decay_Clock factor (`breakup.rs`). Each step sheds one neutron or proton with the two-body kinematics above, writes a Decay_Event flagged `DF_BREAKUP`, and draws its direction at k = 32 + 2·step. The loop runs again after a decay whose daughter is unbound, so ⁹C β⁺ → ⁹B → ⁸Be + p happens at one boundary.

- **Masses.** A listed (Z, N) uses the AME2020 mass. An unlisted one uses the Bethe–Weizsäcker liquid-drop formula with Rohlf's coefficients (a_V 15.75, a_S 17.8, a_C 0.711, a_A 23.7, a_P 11.18 MeV), anchored on the listed ground state at the near end of the element's range: M(Z, N) = M(Z, N_e) + (N − N_e)·m_n − ΔB/c². Unanchored, the formula would give ⁸H → ⁷H + n a 62 MeV neutron; anchored it releases 16.3 MeV. These masses are illustrative and the Inspector says so.
- **Q floor.** A step with less than 1 keV to give is raised to 1 keV, because a release of exactly 0 has no two-body root for a moving parent. The energy borrowed is repaid from the next steps of the same breakup first; only the rest comes from `external`. ⁶Be's first proton borrows 0.593 MeV and the second repays it, so nothing is supplied.
- **Cap.** At most 64 steps per slot per frame; a breakup still unbound continues at the next boundary.
- **Examples.** ⁴H → ³H + n releases 1599.999 keV (the neutron takes 1199.08 keV). ⁵He → ⁴He + n releases 734.999 keV. ¹H + 10 n sheds 8 neutrons to ³H. The Inspector shows the chain: "⁴H → ³H + n. ⁴H is unbound: beyond the neutron drip line it sheds a neutron at once".
- **Finding.** At A = 2 the formula fails: anchored on ³He it gives ²He a Q of 31.0 MeV, where the measured pp system is unbound by well under 1 MeV. A table of light-nucleus resonances would fix it; none is planned.

---

## The Particle_System and Its Transport

### The buffer

`particles.rs` holds at most `MAX_PARTICLES` = 512 Radiation_Particles in a preallocated structure of arrays: id, kind, position (pm), direction, kinetic energy (keV) and path length. The kinds are photon, electron, positron, α (a bare ⁴He), neutron and proton, with charges 0, −1, +1, +2, 0 and +1. Ids count up from each scene load and never repeat within a run. A spawn into a full buffer is dropped and counted (`particle_overflow`), and its energy is booked as escaped, so the run goes on and the ledger stays closed.

The rest masses come from the same tables as the composition masses: m_e, M(¹H) − m_e, M(⁴He) − 2m_e and M(n). So the proton and the α sit 13.6 eV and 79.0 eV below CODATA, the electron binding of the atom, and a decay books against the same masses the atoms use.

### Moving a particle

Once per frame, after the Decay_Engine, each particle moves by βc·Δt_frame along its direction, walked in 25 pm segments. Interactions, captures and the slowing-down act per segment.

- **Edges.** Every kind but the photon wraps through the periodic faces as the atoms do. A photon is resolved within its birth frame: it leaves at the first face its ray meets and is drawn as a Photon_Ray from its origin to that point. In a box with no depth a particle that leaves the |z| < 400 pm slab escapes.
- **Path cap.** A particle travels at most one box diagonal (2366.4 pm on atom_builder), then escapes. In a periodic box an MeV particle would otherwise cross the same atoms' images hundreds of times a frame. With the cap every MeV track is complete within its birth frame.
- **Escape.** An escaped particle's kinetic and rest energy move to the ledger's `escaped` column.
- **Field.** Charged particles move with no field (OD2).

On atom_builder a 5 MeV α, a 100 keV electron and a 661.657 keV photon leave within their birth frame with the medium off, while a 1 eV proton moves 20.76 pm a frame and a thermal neutron (25.3 meV) 3.300 pm a frame.

### The medium, stopping and the Range_Scale

Charged particles lose energy to an implicit chamber gas of dry air: each segment walks the NIST ESTAR, PSTAR or ASTAR range table, and the loss goes to the ledger's `medium` column. The Range_Scale R_s multiplies the gas density so that a track fits in a nanometre box. Its default 7.25·10⁷ makes a 5 MeV α stop in 500 pm, a quarter of a 2000 pm box (3.625 cm of real air). A ³H β stops within 98.5 pm. A 100 keV electron runs 1858 pm, and every β above about 170 keV reaches the path cap. R_s is the same for every kind, so the ratios of ranges stay physical; decay_chain sets 10⁷ and neutron_activation 0 (no medium). The models, the scattering and the stop rules are in [physics-subatomic-capture.md](physics-subatomic-capture.md), "Slowing Down and Scattering". The Range_Scale is illustrative: the Cloud_Chamber_View's legend reads "ranges ÷ 7.25×10⁷ · illustrative" and the source palette's note says the ranges are shortened.

A particle whose energy falls to E_stop = 3/2·k_B·T_bath (3.85·10⁻⁵ keV at 298 K) stops:

- an α or a proton becomes a bare He²⁺ or H⁺ atom in the lowest free slot, with the particle's position, kinetic energy and a kernel-born id (`atom_add.rs`);
- an electron is captured by the nearest cation within 100 pm, or else joins the gas;
- a positron annihilates with an electron of the gas into two photons of 510.99895 keV, back to back along a keyed direction.

A neutron never slows; only capture, free decay or the path cap end it.

---

## Interactions with Atoms

A charged particle tests, per segment, the atoms whose closest approach to its track falls within the segment at impact parameter b < 100 pm (`interact.rs`). The candidates come from the cell list, so a particle far from every atom costs nothing per atom.

### Ionisation: Bohr's impulse transfer

A particle of charge z and speed βc gives a free electron at impact parameter b the energy W(b) = 2z²(e²/4πε₀)² / (m_ec²β²b²) (Bohr 1913), capped at the kinematic maximum 2m_ec²β²γ²/(1 + 2γm_e/M + (m_e/M)²), or T/2 for an electron or a positron. Integrated over b this is Thomson's classical ionisation cross section. When W exceeds the atom's current ionization energy from the Ionization_Table, the op `RemoveE` (cause `ionization`) frees one electron and a δ-electron particle carries W − IE; below it nothing happens. The δ electron leaves at the binary-encounter angle, and its momentum is solved so that momentum closes exactly. A 5 MeV α ionises H out to b = 29.8 pm; a 100 keV electron only inside 1.4 pm. The cross section is illustrative (one outer electron per atom, no excitation below IE).

### Electron capture

An electron is captured by a cation of charge q when its kinetic energy is below q·e²/(4πε₀·max(b, a₀)), the classical criterion floored at the Bohr radius, so only an electron below q·27.2 eV can be slow enough. The op `AddE` (cause `capture`) adds it, and its binding IE plus its kinetic energy leaves as a recombination photon with the ion's exact recoil. A 1 eV electron past Na⁺ at 20 pm gives Na and a 6.139 eV photon. A neutral atom captures nothing. Stopped α particles and protons gather their electrons this way, one slow electron at a time.

### Momentum, the cap and the guard

The ion's velocity is set from its solved momentum through the Impulse_Channel, under the recoil cap above. An interaction whose results are not finite is skipped and logged (`Guard`), and the run continues; the guard has never fired outside its own test. Each interaction writes an Interaction_Event (`IX` lines under `--events`).

---

## Neutron and Proton Capture

A neutron is captured by an atom it passes with p = 1 − exp(−σ(E)·k/(π r_int²)), σ ∝ 1/v from the Sears 1992 thermal cross sections and k the Cross_Section_Scale. A proton is captured only above the sharp Coulomb barrier. The compound nucleus sheds its excitation as 1–3 γ rays with the same exact two-body recoil and the same cap as a decay. A radioactive product (¹²⁷I + n → ¹²⁸I) then decays through the Decay_Engine. The models, the numbers and the neutron_activation scene are in [physics-subatomic-capture.md](physics-subatomic-capture.md).

---

## The Energy Ledger

### The columns

`ledger.rs` keeps nine columns in kJ/mol, cumulative from the first layer-on frame after a load. A row is 18 f64: the columns, `ledger_sum`, `ledger_drift_max` and seven overflow counters (composition events, the op queue, stale ops, the Decay_Log, particles, track vertices and Photon_Rays).

| Column | What it holds |
| --- | --- |
| `atom_ke` | the atoms' kinetic energy at the frame end |
| `pe` | the potential energy of the last substep |
| `particle_ke` | the live particles' kinetic energy |
| `rest_mass` | Σ composition masses·c² relative to the start, plus live particles' rest energy |
| `ionization` | electron binding energies moved by ops and interactions |
| `escaped` | what left the box: escaped particles, neutrinos, unspawned products |
| `medium` | what the implicit gas absorbed: slowing-down, stopped electrons, capped recoils |
| `thermostat` | the energy the BAOAB O step added (0 exactly at γ = 0) |
| `external` | what was supplied from outside the system (below) |

One nucleon's rest energy is 9.06·10¹⁰ kJ/mol, so a single f64 for `external` would round every later booking to about 10⁻⁵ kJ/mol. The ledger therefore keeps, for each booked column, the part of `external` that supplied it, and takes the sum pairwise. Rest energy that leaves with an escaped particle (an α carries 3.6·10¹⁴ kJ/mol) goes through a display-only part that the sum never adds, so it cancels exactly.

### What a decay books

A step moves its release from `rest_mass` into `particle_ke` (the spawned products), `escaped` (the neutrino and unspawned products), `medium` (the capped recoil) and the atom's kinetic energy, so the sum is unchanged. The transport later books a product's escape, slowing or stop.

### What `external` covers

- External_Work: Traps, Impulses and the momentum-keeping kinetic-energy change of a user op's mass change;
- the user ops' supplies to `rest_mass` (a nucleon op books (M_after − M_before)·c²) and to `ionization` (an electron op books its Ionization_Table energy);
- an injected particle's rest and kinetic energy (the Radioactive_Source, the Neutron_Source, `--particle` and `--beam`);
- the gas electron a positron annihilates with;
- the 1 keV floor an Unbound_Breakup borrows and the deficit an unbound capture product borrows;
- the potential-energy jump a user op causes at fixed positions (below).

### The potential-energy jump at a boundary

An op, a decay or an interaction changes an atom's element or charge between two force calls, so the next frame's PE differs at the same positions. The kernel measures that jump with the next frame's first force call, which gates only the energy sums, so the trajectory is bit-identical (`pe_jump.rs`). A user op's jump goes to `external`, a decay's or breakup's to `rest_mass`, and the jump of an ionisation, electron capture, detachment, nucleon capture or newly made atom to `ionization`. The column falls by the jump, so the sum is unchanged. Na⁺ − e on atom_builder books −820.37 kJ/mol to `external`, and the sum stays within 2·10⁻⁵ kJ/mol.

### How well it closes

Every booking is exact to rounding (10⁻¹² relative). What remains is the integrator's truncation error and the force field's losses in close encounters, which the ledger shows as drift rather than calling them a physical flow.

| Run | Frames | Drift (kJ/mol) |
| --- | --- | --- |
| atom_builder, γ 0, no event | 3000 | 9.2·10⁻³ |
| argon_liquid, `g15-lj`, γ 0 | 1500 | 0.126 |
| atom_builder, γ 0, the parity ops and spawns, s = 10²², medium on | 300 | 735 |
| tritium_decay at its clock | 1800 | 577 (39 decays) |
| no atoms: e⁻, e⁺ and photons, the slowing alone | 120 | 2.4·10⁻⁶ |

Per event the sum moves by less than 5·10⁻³ kJ/mol in a calm scene. The large drifts come from capped recoils and bare ions meeting in the fixed-charge force field (the ³He⁺ made inside a T₂ costs about 15 kJ/mol a decay), not from the bookings.

The ledger is read with the CLI's `--ledger` flag (`LG` lines) or the worker's `ledger` read; it is not in the Snapshot.

---

## The Radioactive_Source and the Geiger_Counter

The Radiation context's Source Tool places a point emitter: a tap gives an isotropic source, a drag a beam (`src/sim/radiationSources.js`). It is an emitter of a nuclide's radiation, not a radioactive atom. Each particle goes to the worker as a frame-stamped `particle` Command (a nucleon kind as one `emitNucleon` burst), so a session replays bit for bit on the CLI.

| Kind | Particle | Energy | Like | Mean rate at 1× |
| --- | --- | --- | --- | --- |
| α | α | 5485.56 keV | ²⁴¹Am (84.8 % line) | 1 /s |
| β⁻ | electron | allowed shape to 545.9 keV | ⁹⁰Sr | 4 /s |
| β⁺ | positron | allowed shape to 545.7 keV | ²²Na (no 1274.5 keV γ) | 2 /s |
| γ | photon | 661.657 keV | ¹³⁷Cs | 4 /s |
| n thermal, n Am-Be | neutron | Maxwellian flux at the bath; ISO 8529-1 fit, mean 4.16 MeV | a moderated or Am-Be source | 4 /s |
| p | proton | 0.1, 1, 5, 10 or 20 MeV | an accelerator | 2 /s |

**Random timing (task 3.16).** A real source decays at random, so each source's emission times are a Poisson process (`src/sim/radiationSchedule.js`). The first emission goes when the source is placed, so it shows at once. Each later gap is exponential with the kind's mean, g = −ln(u)·60/rate frames, with u drawn from a 32-bit hash of the source's seed, the emission index and a gap key. The seed is the source's number in the scene and an FNV-1a hash of the scene id, so the same steps in the same scene give the same schedule. Over 5000 gaps of an α source the mean is 59.93 frames against 60, and over 5000 of a β⁻ source 14.69 against 15 (1.5 standard errors). The coefficients of variation are 1.011 and 0.985, where an exponential has 1 and the former fixed schedule had 0. The Kolmogorov–Smirnov distances to the exponential are 0.0125 and 0.0126, against a 1 % critical value of 0.023. At most 4 emissions go per Snapshot; a larger backlog after a hidden tab is skipped.

**The Geiger_Counter** is a 100 pm disc through the box depth that counts each particle once, the first time its track vertices or Photon_Ray cross it. Neutrons leave no track and are not counted. The reading is the hits of the last 2 s of simulated time per second at 1×, and the total since it was placed. It is an ideal counter, which is illustrative: a real tube sees nearly every charged particle but about 1 % of γ rays. Each hit plays one Geiger tick (task 3.14), so a source now crackles instead of ticking evenly.

The energies are the named nuclides' main lines (NNDC NuDat 3, ENSDF); the rates, the β shape without the Fermi function and the Am-Be histogram are illustrative, and the source palette's note says so.

---

## Exact and Illustrative, at a Glance

| Quantity | Status | Why, or where it is marked |
| --- | --- | --- |
| Half-lives, branches, Q-values, level energies, γ lines | exact, with uncertainties | NUBASE2020, AME2020, ENSDF |
| The per-frame decay decision p = −expm1(−λ·s·Δt) | exact | the exponential law per frame |
| Baryon number, charge, momentum and energy of each event | exact to 10⁻¹⁵ | the kinematics above |
| Decay_Clock factor and every shown time or count it scales | illustrative, marked | Inspector badge, Geiger reading, Lab_Gallery card |
| β spectrum | allowed shape, illustrative for forbidden transitions | Fermi function non-relativistic |
| Full_Tier-only decays | ground state to ground state, illustrative | `DF_ILLUSTRATIVE` |
| β-delayed Q split, equal `?` weights, renormalised modes | illustrative | OD9, `DF_*` flags |
| β⁺/EC split where NUBASE2020 gives a total | allowed approximation | ²²Na: 0.1122 against 0.104 |
| Recoil above 2000 kJ/mol or 15 pm/fs | illustrative, to `medium` | the force field's limit |
| Unlisted nucleus masses, the 1 keV breakup floor | illustrative, marked | liquid-drop formula |
| Free-neutron decay | exact kinematics, allowed spectrum | NUBASE2020 609.8 s, AME2020 masses |
| Stopping powers of dry air | exact data | NIST ESTAR, PSTAR, ASTAR |
| Range_Scale | illustrative, marked | chamber legend, source palette note |
| Multiple scattering | illustrative | Highland per 25 pm segment |
| Ionisation by a charged particle | illustrative | Bohr transfer, one outer electron |
| Electron capture | illustrative | classical criterion with the a₀ floor |
| Ionization energies of the ops | exact, with uncertainties | NIST ASD |
| Annihilation photons | exact | 2 × 510.99895 keV, back to back |
| Source energies | exact lines | the named nuclides |
| Source mean rates, β shape, Am-Be shape | illustrative, marked | source palette notes |
| Source timing | random, as in nature | Poisson process, mean rate illustrative |
| Geiger_Counter efficiency | illustrative, marked | ideal counter |
| Cross_Section_Scale, capture γ split | illustrative, marked | [physics-subatomic-capture.md](physics-subatomic-capture.md) |
| Photon colours outside the visible band | stand-in, marked | [physics-subatomic-capture.md](physics-subatomic-capture.md) |
| Decay_Speed_Control factor, Auto_Clock and the shown half-life | illustrative, marked | the control's note; [physics-subatomic-analysis.md](physics-subatomic-analysis.md) |
| A radioactive nuclide with no modelled mode (²⁸²Cn) | the real mode and half-life; it stays, marked | Inspector stability line |
| Superheavy α energies and dropped fission branches | illustrative, marked | Energy_Histogram "≈", track details, Lab_Gallery card |
| Energy_Histogram lines and endpoints | exact where the parent is; marked where it is illustrative | [physics-subatomic-analysis.md](physics-subatomic-analysis.md) |
| Detector_Plot and its Expected_Curve | ideal counter and scaled clock, marked | the curve label |
| A track's path as air at the Range_Scale; its CSDA range | illustrative, marked; exact data | the track details card |
| Radiation, decay and transmutation sounds | a convention chosen to be heard; no number shown | [physics-subatomic-sound.md](physics-subatomic-sound.md) |

---

## Trying It

### In the sandbox

1. Open the Lab_Gallery's "Atoms & nuclei" category and pick "Watch tritium decay". Half the 48 ³H atoms become ³He⁺ in about 10 s at 1×.
2. Tap a ³He⁺ or a ³H: the Inspector's badge reads "radioactive · β⁻ · t½ 12.32 y · shown ≈ 10 s (clock ×4.3×10²⁰)" with its illustrative tag. Long-press the badge on a tablet to read why.
3. In the Radiation context pick the Source Tool, keep α, and drag to aim a beam; tap the Geiger tool on the beam. The reading counts the α at random intervals, and with audio on the counter crackles.
4. "A radioactive decay chain" shows β⁻, α and β⁺ with its own clock; "Make iodine radioactive with neutrons" shows capture, the γ flash and ¹²⁸I decaying in about 5 s. The HUD badges them "Radioactive · decays on its own" and "Neutron activation".

### From the CLI

Build the CLI with `cargo build --release --features cli --bin qas_sim` in `wasm-kernel/`, then run, for example:

```
./target/release/qas_sim tritium_decay 600 --events --ledger --no-timing
./target/release/qas_sim atom_builder 300 --decay-scale 1e22 --events --no-timing
./target/release/qas_sim atom_builder 60 --particle 0:alpha:300,600,0:1,0,0:5000 --tracks --particles --no-timing
```

- The first prints a `DE` line per decay, an `LG` ledger row per frame and `[decay] decay_scale=4.32e20 decays=28 …` (28 of the 48 ³H in 600 frames, one shown half-life). Its first `DE` line reads (tabs as spaces) `DE 23 0 26 1 2 2 1 3 8 beta- 1.859202e1 0e0 0 1 0 1.52e1 9.44e-4 0e0 -1`: frame, sub, slot, parent and daughter (Z, N), their Full_Tier rows, the mode, Q in keV, the fed level, the flags, the particle count and first id, the antineutrino energy, the recoil and the medium share in keV, and the parent particle (−1: an atom).
- The second decays atom_builder's ³H at the boundary of frame 59.
- The third sends a 5 MeV α along +x. With the default Range_Scale it stops after 21 segments, leaves 11 track vertices (`TV` lines) and becomes a He²⁺ atom (`settled=1` on the `[particles]` line).

---

## Sources

- NUBASE2020: F. G. Kondev et al., Chin. Phys. C 45, 030001 (2021), doi:10.1088/1674-1137/abddae.
- AME2020: M. Wang et al., Chin. Phys. C 45, 030003 (2021), doi:10.1088/1674-1137/abddaf.
- ENSDF decay data through the IAEA LiveChart API, <https://nds.iaea.org/relnsd/v1/data>; NNDC NuDat 3 for the source lines.
- CODATA 2018: u·c² = 931494.10242 keV, m_ec² = 510.99895 keV.
- N. Bohr, "On the theory of the decrease of velocity of moving electrified particles on passing through matter", Phil. Mag. 25, 10 (1913).
- J. J. Thomson, "Ionization by moving electrified particles", Phil. Mag. 23, 449 (1912).
- M. J. Berger, J. S. Coursey, M. A. Zucker and J. Chang, ESTAR, PSTAR and ASTAR, NIST Standard Reference Database 124 (2017), doi:10.18434/T4NC7P.
- J. W. Rohlf, *Modern Physics from α to Z⁰* (Wiley, 1994), the liquid-drop coefficients.
- ISO 8529-1:2021, reference neutron radiations, the ²⁴¹Am-Be spectrum.
- A. Kramida, Yu. Ralchenko, J. Reader and NIST ASD Team, NIST Atomic Spectra Database (ver. 5.12), 2024, doi:10.18434/T4W30F.
