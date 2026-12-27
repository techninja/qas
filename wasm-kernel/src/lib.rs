/*!
 * QAS Wasm API — thin wasm_bindgen wrappers over physics.rs.
 * All physics state and logic lives in physics.rs.
 * The wasm_bindgen API is only compiled for wasm32 targets.
 */

pub mod layout;
pub mod physics;
pub mod scenes;

#[cfg(target_arch = "wasm32")]
mod wasm_api {
    use super::physics::*;
    use std::cell::RefCell;
    use wasm_bindgen::prelude::*;

    thread_local! {
        static STATE: RefCell<State> = RefCell::new(State::new());
    }

    /// Reset the simulation state, including every Trap and External_Work
    /// (a fresh `State`). The active KernelConfig_Preset is kept.
    #[wasm_bindgen]
    pub fn wasm_init() {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let (cfg, align) = (st.cfg, st.align);
            *st = State::new();
            st.cfg = cfg;
            st.align = align;
            st.subatomic = cfg.subatomic;
        });
    }
    /// Turn the Subatomic_Layer on or off for the loaded scene
    /// (subatomic-expansion D1, the CLI `--subatomic`). The next scene load
    /// or `wasm_init` sets it again from the scene and the preset. Turning it
    /// off drops the queued Composition ops and this frame's
    /// Composition_Events (`composition_api::set_layer`).
    #[wasm_bindgen]
    pub fn wasm_set_subatomic(on: bool) {
        STATE.with(|s| composition_api::set_layer(&mut s.borrow_mut(), on));
    }
    /// Queue a Composition_API op on atom `slot` for the next frame boundary
    /// (subatomic task 1.9, Req 3.1, 3.6; the CLI `--tickle`). `op`: 0 = add
    /// electron, 1 = remove electron, 2 = add proton, 3 = remove proton,
    /// 4 = add neutron, 5 = remove neutron (`composition_api::Op`). Returns 0
    /// when queued, else the `CompError` code with nothing queued: 1 bad slot,
    /// 2 bad op, 3 Z < 1, 4 Z above 118, 5 N < 0, 6 e < 0, 7 e > 255,
    /// 9 Subatomic_Layer off, 10 queue full, 12 an Unbound_Anion (task 3.17:
    /// N⁻, a noble-gas anion, any charge −2). Codes 8 and 11 (a (Z, N)
    /// outside the listed range, a listed resonance; task 11.4) are no longer
    /// returned: from task 3.19 such an op is queued, and Unbound_Breakup
    /// takes the nucleus apart at the boundary that applies it. The next
    /// `step_frame` applies the queued ops in order at its frame boundary.
    #[wasm_bindgen]
    pub fn wasm_tickle(slot: u32, op: u8) -> u8 {
        STATE.with(|s| composition_api::tickle_code(&mut s.borrow_mut(), slot as usize, op))
    }
    /// What the Inspector explains when nucleon op `op` on `slot` lands on a
    /// Particle_Unbound_Nuclide (task 3.19; task 11.4 gave it for the
    /// rejection), read before `wasm_tickle` queues it:
    /// `[z, n, listedMin, listedMax, boundMin, boundMax, nearest, sheds]`,
    /// the target (Z, N) after the slot's queued ops, the listed and bound
    /// ground-state N ranges of Z, the nearest bound N, and +k neutrons or −k
    /// protons shed (`composition_api::unbound_hint`), as f64 like
    /// `wasm_comp_events`. Empty for any other op. Reads the tables only.
    #[wasm_bindgen]
    pub fn wasm_tickle_hint(slot: u32, op: u8) -> Vec<f64> {
        let hint = |st: &State| {
            let op = composition_api::Op::from_code(op)?;
            let (z, n, h) = composition_api::unbound_hint(st, slot as usize, op)?;
            let (l, b) = (h.listed, h.bound);
            Some(vec![
                z as f64,
                n as f64,
                l.0 as f64,
                l.1 as f64,
                b.0 as f64,
                b.1 as f64,
                h.nearest as f64,
                h.sheds as f64,
            ])
        };
        STATE.with(|s| hint(&s.borrow()).unwrap_or_default())
    }
    /// The last frame's Composition_Events, `COMP_EVENT_STRIDE` (10) f64 each:
    /// `[frame, slot, z0, n0, ne0, z1, n1, ne1, cause, dE_kj]` (N resolved,
    /// cause 0 = user; an electron op's dE is ∓ its Ionization_Table energy,
    /// task 3.17). Empty while the layer is off.
    #[wasm_bindgen]
    pub fn wasm_comp_events() -> Vec<f64> {
        STATE.with(|s| composition_api::events(&s.borrow()).to_vec())
    }
    /// The energy ledger's last row (subatomic task 3.1, `ledger::LEDGER_LEN`
    /// = 18 f64, the `qas_sim --ledger` `LG` line): `[atom_ke, pe,
    /// particle_ke, rest_mass, ionization, escaped, medium, thermostat,
    /// external, ledger_sum, ledger_drift_max, comp_overflow, queue_full,
    /// stale, decay_overflow, particle_overflow, track_overflow,
    /// ray_overflow]`, energies in kJ/mol. Empty while the layer is off or
    /// before its first frame. Not in the Snapshot: the worker's `ledger`
    /// read returns it.
    #[wasm_bindgen]
    pub fn wasm_ledger() -> Vec<f64> {
        STATE.with(|s| ledger::row(&s.borrow()).map_or_else(Vec::new, |r| r.to_vec()))
    }
    /// Set the Decay_Clock factor s (subatomic task 3.2, D11, the CLI
    /// `--decay-scale`): every decay constant is multiplied by s, nothing
    /// else changes; 0 turns decays off. Returns false, changing nothing, for
    /// a negative or non-finite s. The next scene load or `wasm_init` sets it
    /// back to 1 (real half-lives).
    #[wasm_bindgen]
    pub fn wasm_set_decay_scale(s: f64) -> bool {
        STATE.with(|st| decay::set_scale(&mut st.borrow_mut(), s))
    }
    /// The Decay_Clock factor.
    #[wasm_bindgen]
    pub fn wasm_get_decay_scale() -> f64 {
        STATE.with(|s| s.borrow().decay_scale)
    }
    /// The last frame's Decay_Events (subatomic task 3.2, Req 8.3, 8.9),
    /// `decay::DECAY_EVENT_STRIDE` (19) f64 each: `[frame, sub, slot, z0, n0,
    /// z1, n1, parent, daughter, mode, q_kev, level_kev, flags, n_particles,
    /// first_particle, nu_kev, recoil_kev, medium_kev, parent_particle]`
    /// (task 3.21: a free neutron's decay has slot −1 and its particle id in
    /// parent_particle, an atom's −1 there; parent and daughter
    /// Full_Tier rows; mode 0 α, 1 β⁻, 2 β⁺, 3 EC, 4 γ, 5–8 1–4 n, 9–11 1–3 p,
    /// 12 d, 13 t, 14 ³He, 15 p + α; flags `decay::DF_*`; the step's particles
    /// have the consecutive ids from first_particle, −1 for none; task 3.6
    /// added the neutrino, recoil and medium energies in keV), the `qas_sim
    /// --events` DE lines. Empty while the layer is off or when nothing decayed.
    #[wasm_bindgen]
    pub fn wasm_decay_log() -> Vec<f64> {
        STATE.with(|s| decay::events(&s.borrow()).to_vec())
    }
    /// The shortest-lived Decaying_Nuclide present (subatomic task 13.5, Req
    /// 42.6; `decay::shortest`): `[t_half_s, row, count, z, n, isomer]`, its
    /// half-life in s, its Full_Tier row, the atoms that hold it and its (Z,
    /// N, isomer); `[0, −1, 0]` when no atom holds one or the layer is off. A
    /// radioactive Nuclide with no modelled mode (²⁸²Cn) does not count. The
    /// page's Auto_Clock reads it through the worker `decayInfo`. Writes
    /// nothing.
    #[wasm_bindgen]
    pub fn wasm_decay_shortest() -> Vec<f64> {
        STATE.with(|s| {
            decay::shortest(&s.borrow())
                .map_or_else(|| vec![0.0, -1.0, 0.0], |x| x.record().to_vec())
        })
    }
    /// The last frame's Interaction_Events (subatomic task 3.9, Req 12.5,
    /// 12.6, 13.4, 13.5), `interact::IX_STRIDE` (15) f64 each: `[frame, type,
    /// particle, kind, slot, z, q0, b_pm, deposit_kev, bind_kev, secondary,
    /// secondary_kev, recoil_kev, medium_kev, flags]` with type 1 ionization,
    /// 2 capture, 3 detachment (an Unbound_Anion's electron), 4 guard;
    /// particle and secondary are per-run particle ids (−1 for none), kind a
    /// particle kind code (−1 for a detachment), q0 the atom's charge before;
    /// flags 1 capped (the excess to `medium`), 2 unspawned, 4 non-finite.
    /// The `qas_sim --events` IX lines. Empty while the layer is off.
    #[wasm_bindgen]
    pub fn wasm_interact_log() -> Vec<f64> {
        STATE.with(|s| interact::events(&s.borrow()).to_vec())
    }
    /// Set the Cross_Section_Scale k (subatomic task 3.23, Req 31.4, 31.7;
    /// the CLI `--cross-section-scale`): every capture cross section is
    /// multiplied by k, nothing else changes; 0 turns capture off. Returns
    /// false, changing nothing, for a negative or non-finite k. The next
    /// scene load or `wasm_init` sets it back to 1 (the tabulated values).
    #[wasm_bindgen]
    pub fn wasm_set_cross_section_scale(k: f64) -> bool {
        STATE.with(|st| capture::set_scale(&mut st.borrow_mut(), k))
    }
    /// The Cross_Section_Scale.
    #[wasm_bindgen]
    pub fn wasm_get_cross_section_scale() -> f64 {
        STATE.with(|s| s.borrow().xs_scale)
    }
    /// The last frame's Capture_Events (subatomic task 3.23, Req 31.5),
    /// `capture::CX_STRIDE` (22) f64 each: `[frame, particle, kind, slot, z0,
    /// n0, z1, n1, b_pm, e_rel_ev, sigma_b, p, s_kev, e_star_kev, n_gamma,
    /// first_photon, e1_kev, e2_kev, e3_kev, recoil_kev, medium_kev, flags]`
    /// (particle and first_photon per-run ids, −1 for none; for a proton,
    /// kind 5, e_rel_ev is its centre-of-mass energy and sigma_b σ_pγ, task
    /// 3.24; flags 1 capped, 2 unspawned, 4 breakup, 8 split, 16 scaled, 32
    /// element row). The
    /// `qas_sim --events` NC lines. Empty while the layer is off.
    #[wasm_bindgen]
    pub fn wasm_capture_log() -> Vec<f64> {
        STATE.with(|s| capture::events(&s.borrow()).to_vec())
    }
    /// The capture counters since the load (task 3.23, the capture part of
    /// the Observables, outside `st.obs`): `[xs_scale, captured, encounters,
    /// other_channel, limit, breakups, capped, unspawned, log_overflow,
    /// protons, below_barrier]` (`captured` counts both kinds, `protons` the
    /// proton captures and `below_barrier` the proton encounters at or below
    /// the Coulomb_Barrier, task 3.24), then the last Capture_Event
    /// (`wasm_capture_log` layout; zeros before the first capture). The
    /// `qas_sim` `[capture]` line.
    #[wasm_bindgen]
    pub fn wasm_capture_stats() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let c = st.capture.stats;
            let mut v = vec![
                st.xs_scale,
                c.captured as f64,
                c.encounters as f64,
                c.other_channel as f64,
                c.limit as f64,
                c.breakups as f64,
                c.capped as f64,
                c.unspawned as f64,
                c.overflow as f64,
                c.protons as f64,
                c.below_barrier as f64,
            ];
            v.extend_from_slice(&st.capture.last);
            v
        })
    }
    /// The Coulomb_Barrier (keV) of a proton on the nucleus of charge `z` and
    /// mass number `a` (task 3.24, Req 32.1): V_C = 1.44 MeV·fm·Z/R with
    /// R = 1.2·(1 + A^⅓) fm, 10 553 keV for ¹²⁷I. A proton is captured only
    /// above it. Reads nothing; the Inspector's barrier line.
    #[wasm_bindgen]
    pub fn wasm_coulomb_barrier_kev(z: u8, a: u32) -> f64 {
        capture::proton_barrier_kev(z, a)
    }
    /// The Capture_Table row of (Z, N) (task 3.22, Sears 1992): `[sigma_b,
    /// channel, flags]` with channel 0 (n,γ), 1 (n,p), 2 (n,α), 3 fission and
    /// flags 1 upper limit, 2 no uncertainty stated, 4 a mono-isotopic
    /// element row; empty for a nuclide with no row. Reads the table only.
    #[wasm_bindgen]
    pub fn wasm_capture_row(z: u8, n: u16) -> Vec<f64> {
        capture::row(z, n).map_or_else(Vec::new, |r| vec![r.2, r.3 as f64, r.4 as f64])
    }
    /// The live Radiation_Particles (subatomic task 3.5, Req 11.1, 34.1),
    /// `particles::PARTICLE_STRIDE` (6) f64 each, in ascending id: `[id, kind,
    /// x, y, z, ke_kev]` with kind 0 photon, 1 electron, 2 positron, 3 alpha,
    /// 4 neutron, 5 proton, positions in pm and the kinetic energy in keV.
    /// The Snapshot particle block and the `qas_sim --particles` P lines.
    /// Empty while the layer is off.
    #[wasm_bindgen]
    pub fn get_particles() -> Vec<f64> {
        STATE.with(|s| particles::snapshot_rows(&s.borrow()))
    }
    /// Spawn one Radiation_Particle of `kind` (codes as `get_particles`) at
    /// (x, y, z) pm, moving along (dx, dy, dz) (normalised here) with kinetic
    /// energy `ke_kev` (subatomic task 3.5; the CLI `--particle`, the worker
    /// `particle` command). The outside supplies its rest and kinetic energy
    /// to the ledger. It moves from the next frame boundary on. Returns its
    /// per-run id, or −code: 1 bad kind, 2 non-finite position, 3 zero or
    /// non-finite direction, 4 energy not finite and > 0, 5 layer off,
    /// 6 buffer full (dropped and counted in the ledger's `particle_overflow`).
    #[wasm_bindgen]
    #[allow(clippy::too_many_arguments)]
    pub fn wasm_spawn_particle(
        kind: u8,
        x: f64,
        y: f64,
        z: f64,
        dx: f64,
        dy: f64,
        dz: f64,
        ke_kev: f64,
    ) -> f64 {
        STATE.with(|s| {
            particles::inject_code(&mut s.borrow_mut(), kind, [x, y, z], [dx, dy, dz], ke_kev)
        })
    }
    /// Emit one Photon_Source photon at (x, y, z) pm with the chosen vacuum
    /// wavelength in nm (task 5.6, Req 17.2). A zero direction is a lamp:
    /// the kernel chooses a deterministic keyed isotropic direction. A
    /// non-zero direction is a laser aim. Returns the particle id or the
    /// same negative refusal code as `wasm_spawn_particle`.
    #[wasm_bindgen]
    #[allow(clippy::too_many_arguments)]
    pub fn wasm_emit_photon(
        x: f64,
        y: f64,
        z: f64,
        dx: f64,
        dy: f64,
        dz: f64,
        wavelength_nm: f64,
    ) -> f64 {
        let e = particles::PhotonEmission {
            pos: [x, y, z],
            dir: [dx, dy, dz],
            wavelength_nm,
        };
        STATE.with(|s| particles::emit_photon_code(&mut s.borrow_mut(), &e))
    }
    /// Emit one Electron_Gun electron at (x, y, z) pm along the chosen beam
    /// direction with kinetic energy `ke_kev` (task 7.3, Req 17.3). The
    /// Particle_System normalises the direction and applies its existing
    /// capacity, deposition, stopping and track rules. Returns the particle
    /// id or the same negative refusal code as `wasm_spawn_particle`.
    #[wasm_bindgen]
    #[allow(clippy::too_many_arguments)]
    pub fn wasm_emit_electron(
        x: f64,
        y: f64,
        z: f64,
        dx: f64,
        dy: f64,
        dz: f64,
        ke_kev: f64,
    ) -> f64 {
        let e = particles::ElectronEmission {
            pos: [x, y, z],
            dir: [dx, dy, dz],
            ke_kev,
        };
        STATE.with(|s| particles::emit_electron_code(&mut s.borrow_mut(), &e))
    }
    /// Emit a burst of `count` neutrons (kind 4) or protons (5) at (x, y, z)
    /// pm (subatomic task 3.32, Req 33.1–33.3; the CLI `--beam`, the worker
    /// and Commands_File `emitNucleon`, the Neutron_Source): along (dx, dy,
    /// dz), or each in its own isotropic direction when it is zero, with
    /// energies from `spectrum` (0 mono at `ke_kev`, 1 the thermal
    /// Maxwellian at the bath temperature, 2 the illustrative Am-Be shape),
    /// drawn by the kernel on the `Particle` stream (`physics::beam`). Each
    /// is booked like a `wasm_spawn_particle` spawn and moves from the next
    /// frame boundary on. Returns the number spawned (a full buffer drops the
    /// rest and counts them), or −code: 1 a kind other than neutron or proton,
    /// 2 non-finite position, 3 non-finite direction, 4 an unknown spectrum or
    /// a mono energy not finite and > 0, 5 layer off.
    #[wasm_bindgen]
    #[allow(clippy::too_many_arguments)]
    pub fn wasm_emit_nucleon(
        kind: u8,
        x: f64,
        y: f64,
        z: f64,
        dx: f64,
        dy: f64,
        dz: f64,
        spectrum: u8,
        ke_kev: f64,
        count: u32,
    ) -> f64 {
        STATE.with(|s| {
            beam::emit_code(
                &mut s.borrow_mut(),
                kind,
                [x, y, z],
                [dx, dy, dz],
                spectrum,
                ke_kev,
                count,
            )
        })
    }
    /// The Scene_Beam_Switch (subatomic task 15.5, Req 52.1–52.3;
    /// `beam::set_scene_beam`, the worker and Commands_File `sceneBeam`):
    /// the loaded scene's `Ignition::Beam` emits from the next frame boundary
    /// on, or (`on` false) not at all; nothing else changes, and the Spark
    /// still fires its burst. Every load and `wasm_init` turn it on. Returns
    /// whether the loaded scene has a beam. Not in `state_hash`.
    #[wasm_bindgen]
    pub fn wasm_scene_beam(on: bool) -> bool {
        STATE.with(|s| beam::set_scene_beam(&mut s.borrow_mut(), on))
    }
    /// The last frame's track vertices (subatomic task 3.27, Req 34.1),
    /// `tracks::TRACK_STRIDE` (6) f64 each: `[id, x, y, z, ke_kev, flags]`,
    /// per charged Radiation_Particle in walk order, box coordinates in pm,
    /// flags 1 start, 2 end, 4 break (a periodic face: not joined to the
    /// vertex before), 8 annihilation, 16 capture, plus the particle's kind
    /// code times 256 (`tracks::TV_KIND_SHIFT`, task 3.28); at most 1024 a frame
    /// (more counted in the ledger's `track_overflow`). The Snapshot track
    /// block (through the Sim_Worker) and the `qas_sim --tracks` TV lines.
    /// Empty while the layer is off.
    #[wasm_bindgen]
    pub fn get_track_verts() -> Vec<f64> {
        STATE.with(|s| tracks::verts(&s.borrow()).to_vec())
    }
    /// The last frame's Photon_Rays (task 3.27, Req 35.1),
    /// `tracks::RAY_STRIDE` (8) f64 each: `[x0, y0, z0, x1, y1, z1, e_ev,
    /// flags]`, the emission point, where the photon left the box, its
    /// energy in eV and flags 1 escaped, 2 absorbed, 4 scattered, 8 one of an
    /// annihilation's two photons; at most 256 a frame (more counted in
    /// `ray_overflow`). The Snapshot ray block and the `--tracks` PR lines.
    #[wasm_bindgen]
    pub fn get_photon_rays() -> Vec<f64> {
        STATE.with(|s| tracks::rays(&s.borrow()).to_vec())
    }
    /// Track vertices plus Photon_Rays of the last frame (task 3.27): the
    /// Sim_Worker reads the two blocks only when this is not 0.
    #[wasm_bindgen]
    pub fn wasm_track_len() -> u32 {
        STATE.with(|s| {
            let t = &s.borrow().tracks;
            (t.n_verts + t.n_rays) as u32
        })
    }
    /// The last frame's Particle_Births (subatomic task 13.1, Req 44.3),
    /// `tracks::BIRTH_STRIDE` (6) f64 each: `[id, kind, ke_kev, x, y, z]`,
    /// one per Radiation_Particle spawned in the step or between it and the
    /// frame before (a `wasm_spawn_particle` or `wasm_emit_nucleon` spawn),
    /// in spawn order, with the kind codes of `get_particles`, the kinetic
    /// energy at birth in keV and the birth point in box coordinates (pm); at
    /// most 1024 a frame (more counted in `birth_overflow`). The Sim_Worker's
    /// Radiation_Delivery and the `qas_sim --births` PB lines. Empty while
    /// the layer is off.
    #[wasm_bindgen]
    pub fn get_particle_births() -> Vec<f64> {
        STATE.with(|s| tracks::births(&s.borrow()).to_vec())
    }
    /// Particle_Births of the last frame (task 13.1): the Sim_Worker reads
    /// `get_particle_births` only when this is not 0.
    #[wasm_bindgen]
    pub fn wasm_birth_len() -> u32 {
        STATE.with(|s| s.borrow().tracks.n_births as u32)
    }
    /// The last frame's Photolysis_Record (subatomic task 15.8, Req 56.1),
    /// `tracks::PHOTOLYSIS_STRIDE` (5) f64 each: `[i, j, e_kj, source,
    /// frame]`, one per pair `bonds::kick_pair` kicked between the frame
    /// before and the end of the step (a photolysis ignition, a photon-mode
    /// Spark, `wasm_inject_energy` mode 0), in kick order: the two kernel
    /// slots (the kick is along i → j), the photon energy in kJ/mol, the
    /// source (1 photolysis, 2 photon-mode ignition) and the frame count at
    /// the kick (the firing frame); at most 1024 a frame (more counted). Kept
    /// with the Subatomic_Layer on or off. The Sim_Worker's Radiation_Delivery
    /// and the `qas_sim --photolysis` PH lines. Not in `state_hash`.
    #[wasm_bindgen]
    pub fn get_photolysis_hits() -> Vec<f64> {
        STATE.with(|s| tracks::photolysis(&s.borrow()).to_vec())
    }
    /// Photolysis hits of the last frame (task 15.8): the Sim_Worker reads
    /// `get_photolysis_hits` only when this is not 0, which it is on every
    /// frame but a firing one.
    #[wasm_bindgen]
    pub fn wasm_photolysis_len() -> u32 {
        STATE.with(|s| s.borrow().tracks.n_photolysis as u32)
    }
    /// The track counters since the load (task 3.27): `[range_scale, verts,
    /// rays, vert_overflow, ray_overflow, thermalised, annihilated, births,
    /// birth_overflow, photolysis_hits, photolysis_overflow]` (the stopped
    /// electrons that joined the medium, the stopped positrons that
    /// annihilated; the Particle_Births recorded and dropped, task 13.1; the
    /// photolysis hits recorded and dropped, task 15.8); the `qas_sim
    /// --tracks --births` `[tracks]` line and the `--photolysis`
    /// `[photolysis]` line.
    #[wasm_bindgen]
    pub fn wasm_track_stats() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let (t, p, ph) = (
                st.tracks.stats,
                st.particles.stats,
                st.tracks.photolysis_stats,
            );
            vec![
                st.range_scale,
                t.verts as f64,
                t.rays as f64,
                t.vert_overflow as f64,
                t.ray_overflow as f64,
                p.thermalised as f64,
                p.annihilated as f64,
                t.births as f64,
                t.birth_overflow as f64,
                ph.hits as f64,
                ph.overflow as f64,
            ]
        })
    }
    /// Set the Range_Scale R_s (task 3.27, Req 34.2; the CLI
    /// `--range-scale`): the chamber gas is dry air of density ρ·R_s, so
    /// every charged-particle range is divided by R_s; 0 turns the slowing
    /// and the scattering off. Returns false, changing nothing, for a
    /// negative or non-finite r. The next scene load or `wasm_init` sets it
    /// back to 7.25·10⁷ (a 5 MeV α stops in 500 pm).
    #[wasm_bindgen]
    pub fn wasm_set_range_scale(r: f64) -> bool {
        STATE.with(|st| stopping::set_range_scale(&mut st.borrow_mut(), r))
    }
    /// The Range_Scale.
    #[wasm_bindgen]
    pub fn wasm_get_range_scale() -> f64 {
        STATE.with(|s| s.borrow().range_scale)
    }
    /// Atoms the kernel made from stopped protons and α particles since the
    /// load (subatomic task 3.21, `particle_stop::settle`): a counter the
    /// Sim_Worker reads after each step, and reads `get_born_atoms` only
    /// when it changes.
    #[wasm_bindgen]
    pub fn wasm_atoms_born() -> f64 {
        STATE.with(|s| s.borrow().particles.stats.settled as f64)
    }
    /// `[slot, particle_id]` of every live atom the kernel made from a
    /// Radiation_Particle, in slot order (subatomic task 3.21; the
    /// `qas_sim --particles` BORN lines). The Sim_Worker gives such an atom
    /// the page id `BORN_ID_BASE + particle_id` (`simCoreState.js`).
    #[wasm_bindgen]
    pub fn get_born_atoms() -> Vec<f64> {
        STATE.with(|s| atom_add::born_rows(&s.borrow()))
    }
    /// Whether the Subatomic_Layer is on.
    #[wasm_bindgen]
    pub fn wasm_get_subatomic() -> bool {
        STATE.with(|s| s.borrow().subatomic)
    }
    /// Enable or disable Plane_Alignment (Req 15.5). Kept across scene loads
    /// and `wasm_init`; `wasm_set_config` resets it to the preset's value.
    #[wasm_bindgen]
    pub fn wasm_set_align(on: bool) {
        STATE.with(|s| s.borrow_mut().align = on);
    }
    /// Whether Plane_Alignment is enabled.
    #[wasm_bindgen]
    pub fn wasm_get_align() -> bool {
        STATE.with(|s| s.borrow().align)
    }

    /// Select a KernelConfig_Preset by name (e.g. `baseline`, `legacy-40a8639`).
    /// Throws an error listing the valid names when `name` is unknown; the
    /// active config is then unchanged.
    #[wasm_bindgen]
    pub fn wasm_set_config(name: &str) -> Result<(), JsValue> {
        STATE
            .with(|s| s.borrow_mut().set_config(name))
            .map_err(|m| JsValue::from_str(&m))
    }

    /// Name of the active KernelConfig_Preset.
    #[wasm_bindgen]
    pub fn wasm_get_config() -> String {
        STATE.with(|s| s.borrow().cfg.name.to_string())
    }
    /// Names of every KernelConfig_Preset in `PRESETS` order, as a JSON array
    /// of strings (`PRESETS[0]` is the default). Feeds the UI preset selector.
    #[wasm_bindgen]
    pub fn wasm_list_configs() -> String {
        let names: Vec<String> = PRESETS.iter().map(|c| format!("\"{}\"", c.name)).collect();
        format!("[{}]", names.join(","))
    }
    /// Bond_Reporter thresholds of the active preset as `[report_off, report_on]`.
    #[wasm_bindgen]
    pub fn wasm_get_report_thresholds() -> Vec<f64> {
        STATE.with(|s| {
            let c = s.borrow().cfg;
            vec![c.report_off, c.report_on]
        })
    }

    /// Load a built-in scene by id. Returns true on success; false for an
    /// unknown id or when the active preset rejects the box (an Ewald box
    /// that needs more than the preset's kmax), which leaves the state empty.
    #[wasm_bindgen]
    pub fn wasm_load_scene(id: &str) -> bool {
        STATE
            .with(|s| crate::scenes::load_scene_checked(&mut s.borrow_mut(), id, None))
            .is_ok()
    }

    /// Load a built-in scene by id with the layout seed `seed` instead of
    /// the catalog seed (the CLI `--seed`). Returns true on success (see
    /// `wasm_load_scene`).
    #[wasm_bindgen]
    pub fn wasm_load_scene_seeded(id: &str, seed: u64) -> bool {
        STATE
            .with(|s| crate::scenes::load_scene_checked(&mut s.borrow_mut(), id, Some(seed)))
            .is_ok()
    }

    /// Return scene metadata JSON string (bath_temp, gamma, domain, ignition, n_atoms).
    #[wasm_bindgen]
    pub fn wasm_get_scene_meta(id: &str) -> String {
        crate::scenes::scene_meta_json(id)
    }

    #[wasm_bindgen]
    /// Set the element table: `EL_STRIDE` (8) values per element in
    /// `EL_TABLE` order: lj_eps, lj_sig, reaxV, reaxKover, reaxCsat, maxBonds,
    /// uffX1 (pm), uffD1 (kJ/mol). A pre-G1 stride-6 table is widened with the
    /// built-in UFF columns.
    pub fn wasm_set_element_table(data: &[f64]) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            crate::scenes::copy_el_table(&mut st.el_table, data);
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_pair_table(data: &[f64]) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            st.load_pair_table(data);
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_angles(data: &[f64]) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let n = (data.len() / ANGLE_STRIDE).min(MAX_ANGLES);
            for k in 0..(n * ANGLE_STRIDE) {
                st.angles[k] = data[k];
            }
            st.n_angles = n;
        });
    }

    #[wasm_bindgen]
    pub fn wasm_add_atom(
        x: f64,
        y: f64,
        z: f64,
        vx: f64,
        vy: f64,
        vz: f64,
        mass: f64,
        charge: f64,
        el_idx: usize,
        t_eff: f64,
    ) -> usize {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            // The lowest free slot (slot 0 when every slot is taken, as
            // before); `atom_add::place` is the body this export has always
            // run, shared with the atoms the kernel makes from stopped
            // particles (subatomic task 3.21).
            let slot = atom_add::free_slot(&st).unwrap_or(0);
            let a = atom_add::NewAtom {
                pos: [x, y, z],
                vel: [vx, vy, vz],
                mass,
                charge,
                el: el_idx,
                t_eff,
            };
            atom_add::place(&mut st, slot, &a);
            slot
        })
    }

    /// Z_Placement (subatomic task 13.3, Req 41; design Component 23): add
    /// one atom from its proton count `protons`, neutron count `neutrons`
    /// (−1: Natural_Mode, the natural nuclide of Z) and net integer charge
    /// `charge`, at the lowest free slot, with its element, force-field
    /// columns, mass and Atom_Composition derived now, layer on or off
    /// (`atom_add::place_z`). Returns the slot, or −code with nothing
    /// changed: 14 a non-finite position, velocity or `t_eff` or a neutron
    /// count below −1, 3 Z < 1, 4 Z above 118, 8 an N outside the listed
    /// ground states of Z, 11 a listed Particle_Unbound_Nuclide, 6 a charge
    /// above Z, 7 more than 255 electrons, 12 an Unbound_Anion, 13 no free
    /// slot. `wasm_add_atom` is unchanged.
    #[wasm_bindgen]
    pub fn wasm_add_atom_z(
        x: f64,
        y: f64,
        z: f64,
        vx: f64,
        vy: f64,
        vz: f64,
        protons: u32,
        neutrons: i32,
        charge: i32,
        t_eff: f64,
    ) -> f64 {
        let a = atom_add::NewAtomZ {
            pos: [x, y, z],
            vel: [vx, vy, vz],
            z: protons,
            n: neutrons,
            q: charge,
            t_eff,
        };
        STATE.with(|s| {
            atom_add::place_z(&mut s.borrow_mut(), &a)
                .map_or_else(|e| -(e.code() as f64), |slot| slot as f64)
        })
    }

    #[wasm_bindgen]
    pub fn wasm_remove_atom(slot: usize) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            if slot >= MAX_ATOMS {
                return;
            }
            st.active[slot] = false;
            report::forget_atom(&mut st, slot);
            // A reused slot must not inherit the removed atom's Trap,
            // queued Composition ops, or electronic excitation.
            traps::forget_atom(&mut st, slot);
            composition_api::forget_slot(&mut st, slot);
            excitation::quench_slot(&mut st, slot);
            xray::quench_slot(&mut st, slot);
            st.born[slot] = atom_add::NOT_BORN;
            st.rebuild_slots();
            st.formal_dirty = true;
            st.angles_dirty = true;
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_charge(slot: usize, charge: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            if slot < MAX_ATOMS && st.active[slot] {
                st.atoms[slot * ATOM_STRIDE + 10] = charge;
                st.formal_dirty = true;
            }
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_drag(drag_slot: i32, x: f64, y: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            if drag_slot < 0 {
                st.drag_slot = None;
            } else {
                let slot = drag_slot as usize;
                st.drag_slot = Some(slot);
                st.drag_x = x;
                st.drag_y = y;
                if slot < MAX_ATOMS && st.active[slot] {
                    st.atoms[slot * ATOM_STRIDE] = x;
                    st.atoms[slot * ATOM_STRIDE + 1] = y;
                    st.atoms[slot * ATOM_STRIDE + 3] = 0.0;
                    st.atoms[slot * ATOM_STRIDE + 4] = 0.0;
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn wasm_set_bounds(width_pm: f64, height_pm: f64, pad_pm: f64, depth_pm: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            st.width_pm = width_pm;
            st.height_pm = height_pm;
            st.pad_pm = pad_pm;
            st.depth_pm = depth_pm;
        });
    }

    /// Rescale the periodic domain and every atom position by (sx, sy, sz)
    /// (Req 14.3). Fractional coordinates are kept; velocities are not
    /// scaled. Factors are relative to the current box. Returns false and
    /// leaves the state unchanged when a factor is non-finite or ≤ 0, or the
    /// new box would exceed the preallocated cell-list capacity.
    #[wasm_bindgen]
    pub fn wasm_set_volume_scale(sx: f64, sy: f64, sz: f64) -> bool {
        STATE.with(|s| set_volume_scale(&mut s.borrow_mut(), sx, sy, sz).is_ok())
    }

    #[wasm_bindgen]
    pub fn wasm_set_bath(bath_temp: f64, morse_scale: f64) {
        // Shared with the CLI `--commands` bath event (`set_bath`).
        STATE.with(|s| set_bath(&mut s.borrow_mut(), bath_temp, morse_scale));
    }

    /// The Bath_Read (subatomic-expansion Req 63.1; design Component 33):
    /// the Bath_Target `State.bath_temp` in K, as the scene load, a `bath`
    /// Command or a Thermal_Pulse left it. Borrows immutably and writes
    /// nothing, so no state hash moves (Req 63.11).
    #[wasm_bindgen]
    pub fn wasm_get_bath_temp() -> f64 {
        STATE.with(|s| s.borrow().bath_temp)
    }

    #[wasm_bindgen]
    pub fn wasm_set_gamma(gamma: f64) {
        STATE.with(|s| set_gamma(&mut s.borrow_mut(), gamma));
    }

    /// Isotropic confinement stiffness (kJ/mol/pm²). 0 = pure PBC.
    #[wasm_bindgen]
    pub fn wasm_set_k_iso(k_iso: f64) {
        STATE.with(|s| set_k_iso(&mut s.borrow_mut(), k_iso));
    }

    /// Add a velocity impulse to a single atom by slot (pm/fs).
    #[wasm_bindgen]
    pub fn wasm_add_impulse(slot: usize, dvx: f64, dvy: f64) {
        STATE.with(|s| add_impulse(&mut s.borrow_mut(), slot, dvx, dvy));
    }

    /// Set or update single Trap `trap_id` (0..MAX_TRAPS) on atom `slot`
    /// (canvas-first-ui Req 12.1): spring constant `k` (kJ/mol/pm²),
    /// Force_Cap `cap` (kJ/mol/pm), target (tx, ty) in pm. A negative
    /// `slot` clears the trap, like `wasm_clear_trap`. Returns true when the
    /// trap was set; false after a clear, or when `traps::set_trap` rejects
    /// the arguments (trap id out of range, inactive slot, non-finite or
    /// negative k, cap, or target), which changes nothing. `wasm_init`,
    /// scene load, and the worker `clear` (`wasm_init`) drop every trap.
    ///
    /// The trailing damping coefficient `c` (u/fs, ≥ 0) and target velocity
    /// (`vtx`, `vty`) in pm/fs are optional (Req 12.7, 27.4): a JS call that
    /// omits them (or passes `undefined`/`null`) gets 0, the undamped trap
    /// exactly as before. A negative or non-finite damping value is rejected.
    #[wasm_bindgen]
    #[allow(clippy::too_many_arguments)]
    pub fn wasm_set_trap(
        trap_id: u32,
        slot: i32,
        k: f64,
        cap: f64,
        tx: f64,
        ty: f64,
        c: Option<f64>,
        vtx: Option<f64>,
        vty: Option<f64>,
    ) -> bool {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            if slot < 0 {
                clear_trap(&mut st, trap_id as usize);
                return false;
            }
            set_trap_damped(
                &mut st,
                trap_id as usize,
                slot as usize,
                k,
                cap,
                tx,
                ty,
                damping(c, vtx, vty),
            )
        })
    }

    /// The optional damping arguments of the trap exports, absent ones 0.
    fn damping(c: Option<f64>, vtx: Option<f64>, vty: Option<f64>) -> Damping {
        Damping {
            c: c.unwrap_or(0.0),
            vtx: vtx.unwrap_or(0.0),
            vty: vty.unwrap_or(0.0),
        }
    }

    /// Set or update group Trap `trap_id` on the atoms `member_slots` (a
    /// whole molecule, from a JS `Uint32Array`): the capped spring acts on
    /// their centre of mass and is shared in proportion to mass (Req 6.7,
    /// 12.1). Out-of-range, inactive, and repeated slots are dropped and at
    /// most `MAX_TRAP_MEMBERS` are kept. Returns true when the trap was set;
    /// false, with nothing changed, when no member is left or
    /// `traps::set_group_trap` rejects the arguments. The optional `c`,
    /// `vtx`, `vty` damp the centre-of-mass velocity, as for `wasm_set_trap`.
    #[wasm_bindgen]
    #[allow(clippy::too_many_arguments)]
    pub fn wasm_set_group_trap(
        trap_id: u32,
        member_slots: &[u32],
        k: f64,
        cap: f64,
        tx: f64,
        ty: f64,
        c: Option<f64>,
        vtx: Option<f64>,
        vty: Option<f64>,
    ) -> bool {
        STATE.with(|s| {
            set_group_trap_damped(
                &mut s.borrow_mut(),
                trap_id as usize,
                member_slots,
                k,
                cap,
                tx,
                ty,
                damping(c, vtx, vty),
            )
        })
    }

    /// Clear Trap `trap_id` (single or group). The atoms keep their position
    /// and velocity. An out-of-range or inactive id does nothing.
    #[wasm_bindgen]
    pub fn wasm_clear_trap(trap_id: u32) {
        STATE.with(|s| clear_trap(&mut s.borrow_mut(), trap_id as usize));
    }

    /// Spark ignition — stretches all bonds past Morse inflection, kicks free atoms.
    /// cx_pm/cy_pm: canvas center in pm (free atoms kicked toward this point).
    #[wasm_bindgen]
    pub fn wasm_spark(cx_pm: f64, cy_pm: f64) {
        STATE.with(|s| spark(&mut s.borrow_mut(), cx_pm, cy_pm));
    }

    /// Targeted energy injection.
    /// mode: 0=photon (bond-selective), 1=discharge (old spark), 2=collision (uniform kick)
    /// el_a/el_b: element indices to target (255=any). energy_kj: kJ/mol per bond/atom.
    #[wasm_bindgen]
    pub fn wasm_inject_energy(mode: u8, el_a: usize, el_b: usize, energy_kj: f64) {
        STATE.with(|s| inject_energy(&mut s.borrow_mut(), mode, el_a, el_b, energy_kj));
    }

    /// Fire the loaded built-in scene's own ignition through
    /// `SceneDef::fire_ignition`, the same call as the CLI `--spark`/
    /// `--spark-at` (Spark, Photolysis, or ThermalPulse). Returns false
    /// when the state was not loaded by `wasm_load_scene`.
    #[wasm_bindgen]
    pub fn wasm_fire_ignition() -> bool {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let def = match st.scene_id.and_then(crate::scenes::find_scene) {
                Some(d) => d,
                None => return false,
            };
            def.fire_ignition(&mut st, None);
            true
        })
    }
    #[wasm_bindgen]
    pub fn step_frame() -> u32 {
        STATE.with(|s| step_frame_inner(&mut s.borrow_mut()))
    }

    #[wasm_bindgen]
    pub fn get_positions() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            st.positions[..st.n_atoms * 3].to_vec()
        })
    }

    #[wasm_bindgen]
    pub fn get_bond_events() -> Vec<i32> {
        STATE.with(|s| {
            let st = s.borrow();
            st.events[..st.n_events * EVENT_STRIDE].to_vec()
        })
    }

    /// Pointer to the Transition_Pair buffer `[i, j, bo]` (f64, stride 3) in
    /// wasm memory. Read `transitions_len()` pairs after each `step_frame`.
    /// The pointer changes after `wasm_init` / scene load (new State).
    #[wasm_bindgen]
    pub fn transitions_ptr() -> *const f64 {
        STATE.with(|s| s.borrow().transitions.as_ptr())
    }
    /// Pointer to the Observables `[f64; OBS_LEN]` in wasm memory:
    /// `[frame, T_K, P_bar, KE, PE, E_tot, n_trans, n_bonds, overflow, qeq_fail,
    /// frag_changes, ext_work]` (the browser snapshot carries all of them)
    /// (energies in kJ/mol, P NaN when depth is 0). Updated by `step_frame`.
    #[wasm_bindgen]
    pub fn obs_ptr() -> *const f64 {
        STATE.with(|s| s.borrow().obs.as_ptr())
    }
    /// Number of Transition_Pairs (not f64s) written by the last frame.
    #[wasm_bindgen]
    pub fn transitions_len() -> u32 {
        STATE.with(|s| s.borrow().n_transitions as u32)
    }
    #[wasm_bindgen]
    pub fn get_atom_kinematics() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let mut out = vec![0.0f64; st.n_atoms * 6];
            for (si, &i) in st.slots.iter().enumerate() {
                let b = i * ATOM_STRIDE;
                out[si * 6] = st.atoms[b];
                out[si * 6 + 1] = st.atoms[b + 1];
                out[si * 6 + 2] = st.atoms[b + 2];
                out[si * 6 + 3] = st.atoms[b + 3];
                out[si * 6 + 4] = st.atoms[b + 4];
                out[si * 6 + 5] = st.atoms[b + 5];
            }
            out
        })
    }

    #[wasm_bindgen]
    pub fn get_active_slots() -> Vec<u32> {
        STATE.with(|s| s.borrow().slots.iter().map(|&i| i as u32).collect())
    }

    #[wasm_bindgen]
    pub fn get_bonds() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let mut out = Vec::new();
            for b in 0..st.n_bonds {
                if st.bonds[b * BOND_STRIDE + 6] < 0.5 {
                    continue;
                }
                if st.bonds[b * BOND_STRIDE + 5] < 0.5 {
                    continue;
                }
                out.push(st.bonds[b * BOND_STRIDE]);
                out.push(st.bonds[b * BOND_STRIDE + 1]);
                out.push(st.bonds[b * BOND_STRIDE + 2]);
                out.push(st.bonds[b * BOND_STRIDE + 3]);
                out.push(st.bonds[b * BOND_STRIDE + 4]);
            }
            out
        })
    }

    #[wasm_bindgen]
    pub fn wasm_seed_bond(slot_i: usize, slot_j: usize, de: f64, r0: f64, alpha: f64) {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let ei = st.el_idx[slot_i];
            let ej = st.el_idx[slot_j];
            let (de, r0, alpha) = st.effective_bond(ei, ej, de, r0, alpha);
            report::seed_bond(&mut st, slot_i, slot_j, de, r0, alpha);
            // Write Morse override if params differ from pair_table defaults
            let (de_pt, r0_pt, al_pt, _, _, _, _) = pair_params(&st, ei, ej);
            if (de - de_pt).abs() > 0.5 || (r0 - r0_pt).abs() > 0.5 || (alpha - al_pt).abs() > 0.001
            {
                let k = st.n_morse_seed;
                if k < MAX_BONDS {
                    let (a, bb) = if slot_i < slot_j {
                        (slot_i, slot_j)
                    } else {
                        (slot_j, slot_i)
                    };
                    st.morse_seed[k * MORSE_SEED_STRIDE] = a as f64;
                    st.morse_seed[k * MORSE_SEED_STRIDE + 1] = bb as f64;
                    st.morse_seed[k * MORSE_SEED_STRIDE + 2] = de;
                    st.morse_seed[k * MORSE_SEED_STRIDE + 3] = r0;
                    st.morse_seed[k * MORSE_SEED_STRIDE + 4] = alpha;
                    st.n_morse_seed += 1;
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn get_n_atoms() -> u32 {
        STATE.with(|s| s.borrow().n_atoms as u32)
    }

    /// Returns [mass, charge, el_idx] per active slot in slot order.
    #[wasm_bindgen]
    pub fn get_atom_props() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let mut out = vec![0.0f64; st.n_atoms * 3];
            for (si, &i) in st.slots.iter().enumerate() {
                out[si * 3] = st.atoms[i * ATOM_STRIDE + 9]; // mass
                out[si * 3 + 1] = st.atoms[i * ATOM_STRIDE + 10]; // charge
                out[si * 3 + 2] = st.el_idx[i] as f64; // el_idx
            }
            out
        })
    }

    /// Atom_Composition per active slot in slot order (the order of
    /// `get_atom_props`), `composition::SNAP_COMP_STRIDE` (5) f64 each:
    /// `[z, n, ne, net, flags]` (subatomic task 1.11, Req 2.7, 5.1). `n` is
    /// resolved (a Natural_Mode atom's nuclide N), `net` = Z − e, `flags` the
    /// `composition::SNAP_*` bits: 1 unsupported, 2 Natural_Mode,
    /// 4 radioactive, 8 isomer, 16 in neither tier of the Nuclide_Table,
    /// 32 estimated mass or half-life. Read-only, with the layer on or off;
    /// feeds the Snapshot v2 composition block.
    #[wasm_bindgen]
    pub fn get_composition() -> Vec<f64> {
        STATE.with(|s| composition::snapshot_rows(&s.borrow()))
    }

    /// Formal_Charge (design D9) per active slot in slot order, as f64.
    /// Every value is NaN while `formal_dirty` is set: an atom edit since
    /// the last `qeq::assign_formal`, recomputed at the next Charge_Model
    /// solve. Read-only; feeds the snapshot and the Inspector (Req 9.3).
    #[wasm_bindgen]
    pub fn get_atom_formal() -> Vec<f64> {
        STATE.with(|s| {
            let st = s.borrow();
            let dirty = st.formal_dirty;
            st.slots
                .iter()
                .map(|&i| if dirty { f64::NAN } else { st.formal[i] as f64 })
                .collect()
        })
    }
}
