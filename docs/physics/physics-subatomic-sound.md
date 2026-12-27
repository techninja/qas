# Radiation Sound: Particles, Decay Motifs and Transmutations

This page describes the radiation sound of the subatomic-expansion spec as built in the Phase B follow-ups: the Radiation_Channel and the particle voices (task 13.10), the Radiation_Budget, the Radiation_Texture and the gates (task 13.12), the Decay_Motifs and the transmutation sounds (task 13.13), and the review clips (task 13.16). Each particle the kernel makes sounds by its kind and energy, each decay at its atom by its mode, and each change of element or isotope as a short glide.

Related pages: [physics-subatomic-decay.md](physics-subatomic-decay.md) covers the Decay_Engine, the particles and the Geiger_Counter's tick. [physics-subatomic-analysis.md](physics-subatomic-analysis.md) covers the Radiation_Delivery these sounds read, the Decay_Speed_Control and the superheavy chain. The design and the full as-built record are in `.kiro/specs/subatomic-expansion/design.md`, Components 11, 21 and 22.

The sound plays only while audio is on and the scene has the Subatomic_Layer on. It reads the Radiation_Deliveries and the mirrored Snapshots and sends no Command, so it never changes the run.

"Exact" here means the sound follows a number the simulation computed, without approximation. Everything else on this page is a mapping chosen to be heard: the bands, timbres, levels and budgets are conventions, not measurements, as the CPK colours are. The sound shows no number on screen, so it carries no Illustrative_Marker; the Audio_Mixer's tooltip says what the channel plays.

---

## The Radiation_Channel

`src/utils/audioChannels.js` has `radiation: channel('events', 0.5)`, after `geiger` and before `tool`, so the user's own tool sounds stay last.

- **Mixer row.** "Radiation", with its fader, its mute ("Mute radiation") and its meter. The tooltip reads "Radiation: a sound for each particle by kind and energy, each decay and each change of element".
- **Levels.** Default 0.5, Calm_Preset cap 0.3, fader top 1.0 (+6 dB). `CHANNEL_NAMES`, `MIX_DEFAULTS`, `CALM_CAPS`, Reset mix and the stored-mix migration follow from the channel table, so a stored mix without the channel gets 0.5.
- **Routing.** Every radiation and transmutation voice starts straight into the channel gain (`bus.input('radiation', 'events')`). The voices sit outside the engine's Voice_Budget and the Geiger_Channel's budget, and add nothing to the events submix's √N count.
- **The Geiger_Channel** keeps its tick, its budget and its default level (task 3.14). A Geiger tick and a radiation voice never share a budget.

---

## What Sounds

**Particle_Births.** Each Radiation_Delivery's births, in order (`audioRadiation.js`, `audioRadiationCandidates.js`). A birth is placed at its birth point by `audioPan`, which gives the pan, the focus gain and the locality mute that the event voices use. The Selection never boosts a birth. With no drawn view every voice plays centred. A delivery's voices all start at its audio time.

**The Bell_Pair.** A positron that annihilates gives two photons of m_ec² = 510.99895 keV. Two consecutive births form one Bell_Pair, in place of two pings, when:

- both are photons within 10⁻⁶ keV of 510.99895 keV (the kernel's `M_E_U × U_C2_KEV` is 510.99895000014743);
- their ids are n and n + 1;
- they share the birth point exactly.

A birth carries no parent, so these three rules stand in for the design's "no parent event". Each bell's pan is the birth point's pan plus `BELL_LEAN` = 0.35 times the x component of its photon's direction, clamped to ±0.8. The directions come from the first two `PR_ANNIHILATION` Photon_Rays that start within 10⁻⁶ pm of the point, which arrive in the same delivery. With no ray both bells take the birth pan.

**A free neutron's decay** has no atom, so it plays no Decay_Motif. Its proton and electron sound as Radiation_Voices.

---

## Radiation_Timbres

The reference is a Bond_Note at D_e = 400 kJ/mol: peak 0.10 on the events submix at 0.7, so 0.07 at the channel. A tone's peak is `RAD_REF_PEAK` 0.14 × 10^(dB/20), since 0.14 on the 0.5 channel matches that 0.07 (`audioRadiationVoice.js`).

| Kind                                           | Timbre                                                                                                                                                                      | Envelope                                           | Peak        | vs Bond_Note |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------- | ------------ |
| α                                              | bowed tone: two triangles, at f (1/1.35) and 2f (0.35/1.35), through one low-pass from 500 Hz at 2 MeV to 1500 Hz at 20 MeV (500·3^u Hz, u the decade fraction in the band) | 15 ms attack, 160 ms decay                         | 0.0702      | −6 dB        |
| electron (β⁻, δ, photo- and Compton electrons) | chirp: a sine gliding exponentially up two scale degrees over 30 ms                                                                                                         | 2 ms attack, 50 ms decay                           | 0.0443      | −10 dB       |
| positron (β⁺)                                  | the electron's chirp; its annihilation later gives the Bell_Pair                                                                                                            | as the electron                                    | 0.0443      | −10 dB       |
| photon (γ, X)                                  | ping: a pure sine                                                                                                                                                           | 3 ms attack, exponential decay to −60 dB at 300 ms | 0.0557      | −8 dB        |
| neutron                                        | soft sine through a low-pass at 800 Hz                                                                                                                                      | 25 ms linear attack, 150 ms linear release         | 0.0088      | −24 dB       |
| proton                                         | mid pluck: a triangle through a low-pass at 1200 Hz                                                                                                                         | 4 ms attack, 120 ms decay                          | 0.0497      | −9 dB        |
| Bell_Pair                                      | two FM bells: a sine carrier, a sine modulator at 3.5f, index 1.2; the second 70 ms after the first                                                                         | 3 ms attack, 400 ms exponential decay each         | 0.0352 each | −12 dB each  |

The envelopes not marked exponential fall linearly to 0, and every envelope ends with a 5 ms release. The voices use oscillators, biquad filters, gains and panners only: no noise source and no buffer source. A Bell_Pair is one voice, so one fade stops both bells.

---

## The Energy_Pitch_Map

Pitch is heard on a logarithmic frequency scale, and the energies span many decades. Each particle kind maps log₁₀ E onto MIDI notes, clamps outside its band, and keeps its own timbre (`audioRadiationMap.js`). The photon map is piecewise so that an optical emission line follows its wavelength while the X/γ anchors stay unchanged.

| Kind               | Energy or wavelength band                  | Pitch band (MIDI)                 | Mapping                 |
| ------------------ | ------------------------------------------ | --------------------------------- | ----------------------- |
| α                  | 2 MeV … 20 MeV                             | A2 … A3, 45–57                    | 12 semitones per decade |
| electron, positron | 1 keV … 10 MeV                             | C4 … C7, 60–96                    | 9 per decade            |
| photon             | 750 … 380 nm; 380 … 10 nm; 1 keV … 10 MeV | C2 … C3; C3 … C4; C4 … C7, 36–96 | log-linear per segment  |
| neutron            | 10 meV … 10 MeV                            | C3 … C4, 48–60                    | 1.33 per decade         |
| proton             | 10 keV … 100 MeV                           | C3 … C5, 48–72                    | 6 per decade            |

A non-positive energy takes its kind's low edge. For photons, 750–380 nm spans one octave from C2 to C3, ultraviolet 380–10 nm spans C3 to C4, 10 nm–1 keV holds at C4, and the previous X/γ map continues from 1 keV. Thus H-alpha at 656.281 nm, the sodium D line at 588.995 nm and Lyman-alpha at 121.568449 nm sound D2, E2 and E3 in the default C major pentatonic scale. Infrared below 750 nm clamps to C2 so Property 30 stays non-decreasing across the optical boundary.

**Quantising.** The note then snaps to the nearest degree of the Consonance_Scale in the mixer's key (`nearestDegree`, which keeps the order). A degree that falls outside the band moves to the highest degree at or below the top, or the lowest at or above the bottom. In C minor pentatonic, for example, the α's A3 top becomes G3 and its A2 bottom B♭2. So every pitch is a scale degree inside its kind's band, and the pitch never falls as the energy rises within a kind (Req 36.9).

**Anchors** in the default C major pentatonic:

| Energy                | Source                 | Unquantised note | Heard |
| --------------------- | ---------------------- | ---------------- | ----- |
| 510.999 keV           | annihilation           | 84.38            | C6    |
| 661.657 keV           | ¹³⁷Cs γ (the γ source) | 85.39            | D6    |
| 1274.537 keV          | ²²Na γ                 | 87.95            | E6    |
| 2224.6 keV            | n + ¹H → ²H γ          | 90.13            | G6    |
| 5.7 keV               | the mean ³H β          |                  | G4    |
| 196 keV               | the mean ⁹⁰Sr β        |                  | A5    |
| 5485.56 keV           | the α source (²⁴¹Am)   |                  | D3    |
| 11 706 and 10 845 keV | ²⁹⁴Og and ²⁹⁰Lv α      |                  | G3    |
| 10 209 keV            | ²⁸⁶Fl α                | 53.496           | E3    |

²⁸⁶Fl's α sits 0.004 semitone under the E3–G3 midpoint, which is 10 237.8 keV. A pentatonic degree is about 2.4 semitones, so lines closer than about 15 % in energy can share a pitch, as the three superheavy α lines or 511 and 662 keV nearly do. The ear hears the scale of the energy; the [Energy_Histogram](physics-subatomic-analysis.md#energy-mode) resolves the lines. The key moves every pitch: 511 keV is B5 in D.

A β source's continuum is heard as scattered chirp pitches, and an α or γ line as one repeated pitch.

---

## The Radiation_Budget

`audioRadiationBudget.js` holds `RAD_VOICES` = 6 slots. A slot is a single voice, a Bell_Pair or a Radiation_Texture, with its priority, its id and its end.

- **Priority.** log₁₀(max(E, 10⁻⁶ keV) / 1 keV) / 5, plus the Spot's proximity from `audioPan` (0 with no drawn view). A tie goes to the lower id. A texture takes its kind's best priority and lowest id in the delivery.
- **Choice.** The sounding slots and the delivery's candidates are ranked together, and the top six sound. A candidate outside them is dropped and counted. A sounding slot outside them is stolen and faded over the engine's `STEAL_FADE`, 12 ms (the design said 10 ms). A delivery's candidates are chosen together and started in birth order.
- **Ends.** A single voice counts until its envelope's end, a texture until its scheduled end.
- **Rank.** A NaN priority is the lowest. An infinite one is kept as the highest, which the transmutation strum needs (below).

`createRadiationAudio(…).stats()` counts births, voices, Bell_Pairs, muted and dropped candidates, textures, absorbed births, stolen voices and the most sounding at once.

---

## The Radiation_Texture

A strong source would otherwise be a wall of sound. Above a birth rate of 12 per second a kind's births become one Radiation_Texture voice, which takes one of the six slots (`audioRadiationTexture.js`, `audioRadiationTextureVoice.js`, `audioRadiationModes.js`).

- **Rate.** Per kind and delivery, r ← r·e^(−Δt/τ) + n/τ over the audible births, with τ = 0.5 s of audio time. A steady λ per second averages λ. A muted birth does not count.
- **Hysteresis.** The kind enters texture mode at r ≥ 12 per second and leaves below 8. The births of the delivery that crosses go with the new mode, so a burst starts as a texture. A Bell_Pair counts as two 511 keV photons, and a photon texture absorbs it.
- **Partials.** The kind's births of the last 0.5 s, counted by quantised note. The three most frequent notes sound (a tie to the lower note), each weighted √(n / the three's sum), so the weights' squares sum to 1. Each strikes at its newest energy, in the kind's timbre.
- **Level.** 10^(dB/20) times the births' mean focus gain, with dB = clamp(1.5·log₂(r/12), 0, 6): +1.1 dB at 20 per second, +6 dB from 192 per second.
- **Strikes.** On a grid of the audio clock: slot m at m/(P·s), partial m mod P, with P partials and s = min(r, 16) strikes per second. So the partials interleave instead of striking together. Each delivery schedules strikes up to 0.4 s ahead and glides the level (50 ms) and the pan to the delivery's mean.
- **Release.** The texture holds 0.4 s after a delivery and ramps to 0 by 0.7 s, so it fades by itself when the deliveries stop, for example while paused. Leaving texture mode releases it over 300 ms. A steal or a reset fades it over 12 ms. A texture whose pitch window empties is released; a later birth starts a new one.
- **Pan.** Through a StereoPanner only when placed in a drawn view, as a single voice is: a centred panner would cost 3 dB on a mono source.

**Loudness against rate (Req 37.4).** The capped strike rate holds the power while the level law adds at most 6 dB, so a strong source sounds denser and slightly louder. A browser test (`audio-mixer-radiation-rates.test.js`, on an OfflineAudioContext) sends seeded Poisson births at 20 and at 2000 per second for 8 s and measures the channel's RMS from 1 s to 8 s. The rises are γ 4.57, e⁻ 5.40, e⁺ 5.27, α 4.85, n 4.46 and p 4.95 dB, each a single texture at 2000 per second. Over 12 seeds they span 4.37–5.52 dB. With 2 s windows the counting spread of a 20 per second source gives 4.0–7.0 dB, which is why the test measures 7 s.

---

## The Gates

- **Audio off** (`SimState.audioEnabled`): no engine, no AudioContext and no voice is made, and the readers fade what sounds and forget their state.
- **Layer off** (`subatomicOn`): nothing plays.
- **The first delivery** after an enable, after audio was seen off, or after a Reset mix (`mixResets` in `audioMixer.js`) plays nothing. It fades the radiation voices and forgets the rates, as the Soft_Start rule does with the first Snapshot, and its decays and the changes they cause are absorbed.
- **A scene load or reset** (a new worker epoch) with audio already on sounds its first delivery (task 15.3). The old scene's voices fade and its rates are forgotten first, and the Radiation_Budget and the Radiation_Texture bound a burst as they bound any delivery. So in atom_builder at ×1 with the ³H removed, the first α of a placed ²⁹⁴Og is no longer lost when it is the load's first delivery (checkpoint 14 heard two gestures of three).
- **The first Snapshot** after an enable, a Reset mix or the layer seen off fades the transmutation voices and is only stored, to compare the next one with. On a new epoch the transmutation reader forgets the old scene and fades its voices once, at the delivery or the Snapshot that comes first. The new scene's first Snapshot is then only stored, so a load does not read the new scene's atoms as transmuted, while the load's first decays wait for their change: a glide when a later Snapshot shows it, else the motif alone.
- **The mixer.** The master fader, the channel fader and mute, the Calm_Preset (0.3), Reset mix (0.5) and the Soft_Start fade act on the channel gain, and the limiter on the mix, as for any other source.

The page wiring is `src/pages/sandbox/sandboxAudioRadiation.js` (`bindRadiationAudio`), bound beside the Geiger audio in `sandboxEventsControls.js`.

---

## Decay_Motifs

A Decay_Event of an atom plays its mode's motif at that atom, through `audioPan` with the atom's id, so the Selection boost and the locality mute apply. The motif is the onset of the atom's transmutation gesture, in one voice (`audioDecayMotif.js`). Every onset sits on the old note f₀.

| Kernel code | Mode                | Onset                                                                                                              | Ending                      |
| ----------- | ------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| 0, 12–15    | α; d, t, ³He, p + α | heavy: a sine an octave below, 20 ms attack to half the level, gone at 60 ms; the glide's own attack becomes 20 ms | Settle                      |
| 1           | β⁻                  | upward flick: 15 ms one scale degree below f₀                                                                      | Lift                        |
| 2           | β⁺                  | downward flick: 15 ms one degree above f₀                                                                          | Settle                      |
| 3           | EC                  | swell: the glide's attack becomes a 60 ms rise at −3 dB                                                            | Settle                      |
| 4           | IT (γ)              | two strikes of f₀ 80 ms apart, each 3 ms attack and 120 ms long, −12 dB; they sound at once from the delivery      | none: Z and N are unchanged |
| 5–8         | n, 2n, 3n, 4n       | one Isotope_Grace_Note per neutron, 40 ms apart                                                                    | none                        |
| 9–11        | p, 2p, 3p           | one downward flick per proton                                                                                      | Settle                      |

A β-delayed decay or an Unbound_Breakup is one Decay_Event per step, so the steps' onsets chain, at most 3 events, and one glide follows over the net change. An onset that is not the last is spaced before the next: heavy 60 ms, flick 40 ms, swell 80 ms, grace 40 ms. A grace onset inside a Z gesture (⁹Li β⁻n) sits one degree below f₀ at the grace level.

**Pairing (Req 38.3).** A Decay_Event and a (Z, N) change of the same atom within `PAIR_FRAMES` = 6 frames sound as one gesture, motif first. A decay waits until its change shows, until a Snapshot more than 6 frames later, or `DECAY_HOLD_S` = 250 ms of audio time. Then it sounds its motif alone on f₀ at the atom's last known position, as for an erased atom. A decay's frame is its delivery's, so a fast run still pairs. The decays of a change are those in the window that chain from its old (Z, N), or else the last that ends at its new one, so ¹²⁷I + n followed by a ¹²⁸I β⁻ is a grace and then a β⁻ glide, in either arrival order.

---

## Transmutation Sounds

**Detection.** `audioTransmute.js` compares each mirrored Snapshot's per-atom (id, Z, N) with the previous one's. An id in only one of them (a born He²⁺, an erased atom) plays nothing. A Snapshot the page skipped merges its steps, so ²⁹⁴Og → ²⁸⁶Fl in one skipped Snapshot is one glide. Decays, captures, breakups, interactions and Composition_API operations all reach this one path. A change waits (`CHANGE_HOLD_S` = 50 ms of audio time) for a delivery of its frame or later, so its decay can join it.

**Notes.** f = `foldNote(elementMidi(symbol of Z, Z + N))`: the element's Element_Note with its Isotope_Step, quantised, then raised by octaves to at least C3 (MIDI 48) and lowered while above C6 (84). An octave keeps the pitch class, so a folded note stays on the scale.

**The glide** (Z changed; `audioTransmuteVoice.js`, `audioTransmutePlan.js`). Peak −6 dB under a Bond_Note (0.0702).

1. From f₀ the envelope rises over 5 ms (20 ms after a heavy onset; 60 ms to 0.708 after a swell) and holds for max(20 ms, attack).
2. The pitch approaches f₁ by `setTargetAtTime` with τ = glide/5, 0.7 % of the distance left at the end of the 120 ms glide (|ΔZ| = 1) or the 180 ms glide (|ΔZ| ≥ 2).
3. The tail: a **Lift** when Z rose, 60 ms one scale degree above f₁ at 0.5 of the peak, with the low-pass opening from 600 to 2400 Hz; a **Settle** when Z fell, 80 ms one degree below f₁ at 0.4, the low-pass closing from 2400 to 600 Hz.

Two `startTimbre` sources in the old and the new element's block timbre crossfade linearly over the glide. A plain glide lasts 205 ms (|ΔZ| = 1, Lift) to 285 ms (|ΔZ| ≥ 2, Settle).

**The Isotope_Grace_Note** (only N changed). Peak −12 dB (0.0351). A 40 ms grace one degree above f₁ when N rose, or below when N fell, one per emitted neutron, then 120 ms on f₁ in the new block timbre. So a heavier isotope falls into its note and a lighter one rises into it, even where the page knows no isotope list (¹²⁷I and ¹²⁸I share a note). A change of both Z and N plays the glide.

**Direction is not the cue.** The Element_Note drops a fourth at each new period, and the fold can turn a glide around (²⁸⁶Fl → ²⁸²Cn rises). The Lift and the Settle tell a gained proton from a lost one.

| Change                | Cause | Folded notes | Sound                                 |
| --------------------- | ----- | ------------ | ------------------------------------- |
| ¹²⁷I → ¹²⁸Xe          | +p    | D3 → E3      | glide up, Lift on G3                  |
| ²¹⁰Po → ²⁰⁶Pb         | α     | G3 → E3      | heavy onset, glide down, Settle on D3 |
| ²⁹⁴Og → ²⁹⁰Lv → ²⁸⁶Fl | α, α  | G3 → D3 → C3 | two heavy onsets, Settles             |
| ²⁸⁶Fl → ²⁸²Cn         | α     | C3 → A3      | heavy onset, glide up, Settle on G3   |
| ¹²⁷I → ¹²⁸I           | +n    | D3           | grace from E3 down into D3            |
| Ne → Na               | +p    | G4 → E3      | glide down, Lift                      |
| ³H → ³He              | β⁻    | G3 → C5      | upward flick, glide up, Lift on D5    |

³H is G3, not the design's C4, because hydrogen's isotope list ranks mass 3 two degrees under ¹H.

**Budget and strum (Req 39.5).** `TRANSMUTE_VOICES` = 4 gestures at once, a motif and its glide being one, in a budget of their own (`audioTransmuteAudio.js`).

- A gesture's priority is 2 for a Z change, 1 for an N-only change and 0 for an IT or a motif alone, plus its proximity; ties go to the lower atom id.
- When the sounding and the arriving gestures exceed four, the top three sound, and every other arriving gesture joins one strum of their new notes: the most frequent first, at most 5, filled with octaves in the band to 3, rolled up unless Settles are the majority, peak 0.06.
- The strum takes the fourth voice at the joiners' centroid, with an infinite priority that steals any lower voice. For 0.3 s after, every arriving gesture joins it.
- A burst of 12 is three glides and one strum of nine.

While a change or a decay waits, a 50 ms timer releases it, so a Composition_API operation on a paused scene still sounds.

---

## The Review Clips

Five WAV clips let the maintainer hear the kinds, energies, rates, motifs and transmutations:

```
node scripts/diag/audioClips.js --clips=radiation-kinds,radiation-rates,decay-motifs,transmutations,superheavy-chain [--calm] [--out=<dir>]
```

- No dev server is needed: Playwright serves `src/` itself and renders on an OfflineAudioContext in headless Chromium.
- Each clip writes `<name>.wav`, with `--calm` also `<name>-calm.wav`, and `clips.json` to `.check/audio-clips-radiation/` (git-ignored); `--out` overrides the folder.
- A radiation clip renders only when named, has no checkpoint 18 baseline, and ignores `--soft-start`.

| Clip             | Length  | Contents                                                                                                                                                                    |
| ---------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| radiation-kinds  | 17.55 s | α, e⁻, e⁺, γ, n and p, each at five energies across its band 0.4 s apart and 1 s between kinds, then a 195.1 keV positron and 0.4 s later its Bell_Pair                     |
| radiation-rates  | 66.75 s | per kind, Poisson births at 1, 20, 100, 400 and 2000 per second for 2 s each; α 5485.56 keV, the ⁹⁰Sr β⁻ and ²²Na β⁺ shapes, γ 661.657 keV, n 4 MeV, p 2 MeV; 30 040 births |
| decay-motifs     | 8.75 s  | ²¹⁰Po α, ³H β⁻, ²²Na β⁺, ¹²⁸I EC, ²⁴ᵐNa IT, ⁵He n by breakup, ⁹Li β⁻n and ⁵Li p by breakup, 1 s apart, without the particles' births                                        |
| transmutations   | 8.25 s  | ¹²⁷I + p → ¹²⁸Xe, ²¹⁰Po α → ²⁰⁶Pb, ¹²⁷I + n → ¹²⁸I, Ne + p → Na, the ²⁹⁴Og chain to ²⁸²Cn on one atom, then a burst of twelve +p in one Snapshot                            |
| superheavy-chain | 20.5 s  | the scene recorded for 20 s at 1× with the vendored Wasm: 27 deliveries, 32 α decays, 32 α and 57 e⁻ births                                                                 |

**How they are made.** The synthetic clips drive `createRadiationAudio` and `createTransmuteAudio` with hand-built deliveries and Snapshots (`audioTransmuteKit.js`), each scheduled at its own audio time before the render, in C major pentatonic with no drawn view, so every voice is centred. Births follow `radiationSchedule.js`'s seeded Poisson schedule. superheavy-chain is sounded as the page sounds it, with the Snapshot reader's pad too, and as a load with audio already on, so its first delivery sounds.

**Determinism (Req 40.6).** Chromium sums the connections into one node input in a hash-set order, and floating-point addition is not associative, so two renders differed by about −132 dBFS where three or more sources met. `scripts/diag/audioClipsSum.js` patches `AudioNode.prototype.connect` during a render so that no input sums more than two connections, and x + y = y + x exactly. All ten WAVs were byte-identical over two runs, and the clip test renders transmutations twice and compares the bytes.

**Levels** as built, peak and RMS in dBFS, default (Calm):

| Clip             | Peak          | RMS           | Counts                                                                      |
| ---------------- | ------------- | ------------- | --------------------------------------------------------------------------- |
| radiation-kinds  | −11.3 (−16.9) | −30.8 (−36.4) | 31 voices and the Bell_Pair, one at a time                                  |
| radiation-rates  | −3.7 (−8.7)   | −18.1 (−23.7) | 62 voices, 6 textures absorbing 29 978 births, 1 dropped, 6 at once         |
| decay-motifs     | −5.9 (−11.4)  | −23.9 (−29.5) | 6 glides (2 Lifts, 4 Settles), 1 grace, 1 IT strike pair                    |
| transmutations   | −3.5 (−7.4)   | −22.5 (−27.8) | 9 glides, 1 grace, one strum of nine, 4 at once                             |
| superheavy-chain | −3.5 (−12.0)  | −23.7 (−33.2) | 29 voices, 3 textures, 23 glides and two strums; the channel's share 75.5 % |

The report (`clips.json` and the printed summary) adds the channel's share, the radiation reader's and the transmutation reader's counters, and a per-second timeline. Two things to listen for: superheavy-chain's first half second peaks at +0.9 dBFS on the channel before the limiter (+1.5 before task 15.3 sounded its first delivery), and the recorded scene heats from 258 K to 64 654 K, so its pad sounds throughout.

The clips found one fault: the budget's rank mapped the strum's infinite priority to −∞, so a strum that arrived while four gestures sounded was dropped with its joiners. It now keeps +∞.

---

## Exact and Illustrative, at a Glance

| Quantity                                  | Status         | Note                                                          |
| ----------------------------------------- | -------------- | ------------------------------------------------------------- |
| Which kind sounds, and its energy         | exact          | the Particle_Birth's kind and kinetic energy                  |
| The 511 keV Bell_Pair                     | exact trigger  | two photons of m_ec² with consecutive ids at one point        |
| The Element_Notes' Z and N                | exact          | the Snapshot's composition                                    |
| Which mode a motif names                  | exact          | the Decay_Event's mode                                        |
| Energy bands, slopes and the scale snap   | a convention   | chosen to be heard; lines within about 15 % can share a pitch |
| Timbres, envelopes and levels             | a convention   | the Bond_Note reference                                       |
| Texture threshold, partials and level law | a convention   | rises 4.46–5.40 dB from 20 to 2000 births per second          |
| The 6 and 4 voice budgets, the strum      | a convention   | dropped and stolen voices are counted, not heard              |
| Pan and attenuation                       | the event rule | `audioPan`, the same as the event voices                      |

---

## Files

| Part                      | Files                                                                                                                                                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Channel                   | `src/utils/audioChannels.js`, `audioPrefs.js`, `src/components/organisms/audio-mixer/audioMixerLabels.js`                                                                                                              |
| Particle voices           | `audioRadiationMap.js`, `audioRadiationTone.js`, `audioRadiationVoice.js`, `audioRadiationCandidates.js`, `audioRadiation.js`                                                                                          |
| Budget and texture        | `audioRadiationBudget.js`, `audioRadiationTexture.js`, `audioRadiationTextureVoice.js`, `audioRadiationModes.js`                                                                                                       |
| Motifs and transmutations | `audioDecayMotif.js`, `audioTransmute.js`, `audioTransmuteNotes.js`, `audioTransmutePlan.js`, `audioTransmutePair.js`, `audioTransmuteVoice.js`, `audioTransmuteAudio.js`, `audioTransmuteKit.js`                      |
| Page wiring               | `src/pages/sandbox/sandboxAudioRadiation.js`                                                                                                                                                                           |
| Clips                     | `scripts/diag/audioClipsRadiation.js`, `audioClipsRadiationDecays.js`, `audioClipsRadiationRender.js`, `audioClipsRadiationPage.js`, `audioClipsRadiationTally.js`, `audioClipsRadiationReport.js`, `audioClipsSum.js` |

The `src/utils/` files are in the first rows. The tests sit beside them: `audioRadiationVoice.test.js`, `audioRadiation.test.js`, `audioRadiationTexture.test.js`, `audioRadiationAdmit.test.js`, `audioDecayMotif.test.js`, `audioTransmuteAudio.test.js`, `sandboxAudioRadiation.test.js`, the browser tests `audio-mixer-radiation.test.js` and `audio-mixer-radiation-rates.test.js`, and `scripts/diag/audioClipsRadiation.test.js`.

---

## Trying It

1. Turn audio on from the Toolbar and open "A radioactive decay chain" in the Lab_Gallery. The ²¹⁰Po α particles sound as low bowed tones, the β⁻ and β⁺ as chirps, and the ²²Na γ rays as pings on E6. Each decay sounds at its atom: a heavy onset and a Settle for α, a flick and a Lift for β⁻.
2. Open the Audio_Mixer: the Radiation row has its own fader, mute and meter. Calm caps it at 0.3.
3. In the Radiation context place one γ source: each photon pings D6. Place three more: at about 12 photons a second (4 per source) the pings merge into one texture. The Geiger_Counter keeps its own tick.
4. In atom_builder, place an iodine with the Place_Tool, select it and press +p in the Inspector: a glide from D3 up to E3 ending in a Lift, as ¹²⁷I becomes ¹²⁸Xe.
5. Render the clips with the command above and listen to `.check/audio-clips-radiation/`.

---

## Sources

- CODATA 2018: m_ec² = 510.99895 keV, the annihilation photon and the Bell_Pair's pitch.
- The line energies (¹³⁷Cs, ²²Na, ²⁴¹Am, the capture on ¹H) are those of [physics-subatomic-decay.md](physics-subatomic-decay.md) and [physics-subatomic-capture.md](physics-subatomic-capture.md): NUBASE2020, AME2020 and ENSDF.
- The Element_Notes, the Consonance_Scale, `audioPan` and the Audio_Mixer are canvas-first-ui's, documented in its design.
