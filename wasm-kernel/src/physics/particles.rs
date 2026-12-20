// QAS physics — the Particle_System: Radiation_Particles and their transport
// (subatomic-expansion task 3.5; design Component 5, D6, OD2; Req 11.1–11.6,
// 31.1, 34.1).
//
// Store (D6, Req 11.1, 31.1). `Particles` is a structure-of-arrays of at
// most `MAX_PARTICLES` = 512 Radiation_Particles, separate from the atoms and
// preallocated by `State::new`, never resized: a per-run id, the kind, the
// position (pm, in the box), the unit direction, the kinetic energy (keV) and
// the path length since birth (pm). Records 0..n are the live particles in
// ascending id: a removal compacts the records in order, so the Snapshot,
// `get_particles` and the CLI `P` lines list them in a stable order.
//
// Kinds (`Kind`, codes 0–5): photon, electron, positron, alpha (a bare ⁴He
// nucleus), neutron, proton. Rest masses come from the tables the
// composition masses use, so a decay (task 3.6) books the same numbers:
// m_e (CODATA 2018), M(¹H) − m_e, M(⁴He) − 2·m_e and M(n) (AME2020); a photon
// has none.
//
// Ids (Req 34.1). `next_id` counts the accepted spawns since `State::new` (a
// scene load or `wasm_init`); a dropped particle takes no id, and a layer
// switch keeps the counter, so an id never repeats within a run and the
// Track_Renderer can join a particle's vertices across frames.
//
// Spawn (Req 11.3). `spawn` validates, wraps the position into the box on
// its periodic axes, normalises the direction, appends the particle and
// records its Particle_Birth (`tracks::birth`, task 13.1, Req 44.3); at
// capacity it drops the particle and counts it (`ParticleStats::dropped`, the
// ledger row's `particle_overflow`), and the run goes on. It books nothing:
// the caller books where the energy came from (a decay, task 3.6). `inject`
// is the user and test path (the CLI `--particle` and Commands_File
// `particle` entry, `wasm_spawn_particle`, the worker `particle` command; the
// sources of tasks 3.13 and 3.32 reuse it): it needs the Subatomic_Layer on
// and has the outside supply the particle's rest energy to `rest_mass` and
// its kinetic energy to `particle_ke`, so the ledger sum is unchanged.
//
// Transport (pipeline step 8, after `decay::step`; Req 11.2, 11.4, 11.5).
// Once per frame, in record order, each particle moves in a straight line
// along its direction, with no field (OD2, `FIELD_COUPLING`), by
//
//   reach = β·c·Δt_frame,  Δt_frame = N_SUB·DT = 1.5 fs,
//   β = √( T/(T + E₀) · (T + 2E₀)/(T + E₀) )   (T the KE, E₀ the rest energy),
//
// walked in `SEGMENT_PM` = 25 pm segments, capped by the path it has left.
// The rule within a frame and at the box edges:
//
//   * Every kind but the photon wraps through the periodic faces, as the
//     atoms do (`integrator::apply_boundary`): x and y always, z when the box
//     has a depth.
//   * A particle travels at most `Bounds::max_path`, one box diagonal
//     √(w² + h² + d²), since its birth. The frame in which its path is spent
//     ends its walk there and it escapes. So a particle walks at most
//     ceil(max_path / 25 pm) segments in a frame, and an MeV particle (an α
//     goes 23 nm in a frame, a 100 keV electron 246 nm) walks its whole
//     track in the frame it is born, as the cloud-chamber tracks of task 3.27
//     need. A thermal neutron (3.3 pm per frame) drifts for hundreds of frames.
//   * A photon does not wrap: it leaves at the first box face its ray meets
//     (the Photon_Ray of Req 35.1 ends where the photon "leaves the box"), so
//     a photon is resolved within the frame it is born (Component 5).
//   * A box with no depth (a 2-D domain) has no periodic z: a particle that
//     leaves the slab |z| < `SLAB_HALF_PM` escapes there.
//
// An escaped particle is removed, and its kinetic energy and rest energy move
// from `particle_ke` and `rest_mass` to `escaped` (`Ledger::transfer`, and
// `Ledger::rest_leaves` for the rest energy since task 3.6, which the sum
// never adds), so the ledger sum is unchanged to the rounding of `particle_ke`.
//
// Interactions (task 3.9, `interact`). A charged particle tests, per
// segment, the atoms whose closest approach falls in it: it ionises one
// when Bohr's energy transfer exceeds the atom's ionization energy (it loses
// that energy and spawns a δ electron, which is appended and walks in the
// same pass), and an electron below q Hartree energies is captured by a
// cation (the walk ends, `Fate::Absorbed`). An energy loss shortens the rest
// of the frame's reach. A neutron or a proton tests the atoms near each
// segment for capture (tasks 3.23 and 3.24, `capture`, while the
// Cross_Section_Scale is > 0; a proton only above the Coulomb_Barrier): a
// capture ends its walk and the record is removed (`Fate::Absorbed`). A
// proton's capture test comes first in each segment, then its ionisation
// encounters.
//
// Slowing and scattering (task 3.27, `stopping`; Req 34.2). While the
// Range_Scale R_s is > 0, a charged particle then loses each segment's energy
// to the implicit chamber gas, dry air of density ρ·R_s, by the CSDA range
// of the Stopping_Table, booked from `particle_ke` to `medium`; it stops
// where its residual range above its threshold ends; and at each segment end
// but the frame's last it turns by a Highland multiple-scattering angle
// drawn from the `Particle` stream (sub 1 + the segment index, k 8–9), so
// the walk follows a polyline: each segment end is taken from the start of
// the current straight piece (`anchor`). A stopped proton or α becomes an
// atom (below), a stopped electron is captured by the nearest cation or
// joins the medium, and a stopped positron annihilates into two 511 keV
// photons (`particle_stop::at_rest`). With R_s = 0 a particle keeps its
// kinetic energy in flight and the walk is the task 3.5 one. The transport
// records the track vertices of every charged particle and the Photon_Ray
// of every photon (`tracks`). Its draws are keyed (an electron capture's
// photon and an annihilation's pair on the `Particle` stream, a nucleon
// capture's decision and γ rays on the `Capture` stream, the scattering on
// the `Particle` stream), so CLI, Wasm and Worker agree bit for bit.
//
// Nearby-atom deposition (task 7.2; Req 12.5, 13.4). An externally injected
// electron or positron (the command/test path and task 7.3's Electron_Gun)
// opts in through `TAG_CHARGED_DEPOSIT`; existing kernel-born decay particles
// keep their task 3.27 dry-air starts. Each opted-in segment deterministically
// selects its nearest candidate atom. H/O select the liquid-water ESTAR rows,
// Ar the argon rows, and other atoms the dry-air rows; the material-to-air
// total-stopping ratio adjusts that segment's continuous loss. If the loss exceeds the atom's current
// ionisation energy, `interact::deposit_ionisation` uses the existing exact
// momentum/energy solve and spawns a delta electron. It is appended to the
// same capped particle pass and therefore leaves its own capped
// Ionisation_Track. A sub-threshold remainder stays in `medium`. The
// material assignment and one-atom deposit are illustrative; no new random
// draw or allocation is added.
//
// Nucleons (task 3.21; Component 5 "Nucleons", Req 31.1). A neutron is
// neutral: it takes no slowing-down, no scattering and no ionisation, here
// or in the tasks that add them for charged kinds, so it goes straight with
// constant kinetic energy until it escapes, decays (`free_decay`, from
// `decay::step`) or, from task 3.23, is captured. A proton is a charged
// particle of z = 1 that tasks 3.9 and 3.27 slow and scatter like an α. A
// proton or α at or below its stop threshold (`particle_stop::stop_kev`:
// thermal, 3/2·k_B·T_bath) stops before it moves, or where the slowing
// brings it there (`Fate::Stopped`), and becomes an H⁺ or He²⁺ atom at this boundary
// through the add-atom path (`particle_stop::settle`); its record is then
// removed like an escaped one, and the atom's kinetic energy takes the
// particle's.
//
// With the Subatomic_Layer off nothing here runs: `subatomic_frame` is not
// called, `inject` refuses, and a switch-off (`composition_api::set_layer`)
// drops every live particle (`clear`). Nothing in `spawn`, `inject` or
// `transport` allocates.
use super::composition::M_E_U;
use super::composition_api::U_C2_KJ_MOL;
use super::decay::KJ_PER_KEV;
use super::interact::Hit;
use super::ledger::Col;
use super::nuclides;
use super::tracks::{
    self, PR_ABSORBED, PR_ANNIHILATION, PR_ESCAPED, PR_SCATTERED, TV_ANNIHILATION, TV_CAPTURE,
    TV_END, TV_START,
};
use super::types::{State, DT, N_SUB, R_CUT};

/// Radiation_Particle capacity (D6, OD1).
pub const MAX_PARTICLES: usize = 512;
/// Transport segment length (pm), Component 5.
pub const SEGMENT_PM: f64 = 25.0;
/// f64 per Snapshot record, `get_particles` row and CLI `P` line:
/// `[id, kind, x, y, z, ke_kev]` (Req 34.1).
pub const PARTICLE_STRIDE: usize = 6;
/// Speed of light in pm/fs (exact).
pub const C_PM_PER_FS: f64 = 299_792.458;
/// Δt_frame in fs (N_SUB·DT).
pub const FRAME_FS: f64 = N_SUB as f64 * DT;
/// u·c² in keV (CODATA 2018), for the speeds; the ledger books u·c² in kJ/mol.
pub const U_C2_KEV: f64 = 931_494.102_42;
/// Half-thickness (pm) of a 2-D domain (depth 0) in z: the one cell of R_CUT
/// the cell list gives such a domain.
pub const SLAB_HALF_PM: f64 = 0.5 * R_CUT;
/// Charged-particle field coupling (Req 11.5, OD2): off in v1. No scene can
/// turn it on and `transport` moves every particle ballistically; a later
/// per-scene flag and its field model would be read where `advance` moves.
pub const FIELD_COUPLING: bool = false;

/// Radiation_Particle kinds (Req 11.1, 31.1); the discriminant is the code.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Photon = 0,
    Electron = 1,
    Positron = 2,
    Alpha = 3,
    Neutron = 4,
    Proton = 5,
}

impl Kind {
    pub const ALL: [Kind; 6] = [
        Kind::Photon,
        Kind::Electron,
        Kind::Positron,
        Kind::Alpha,
        Kind::Neutron,
        Kind::Proton,
    ];
    pub fn from_code(c: u8) -> Option<Kind> {
        Kind::ALL.get(c as usize).copied()
    }
    /// The name the CLI, the Commands_File and the worker use.
    pub fn name(self) -> &'static str {
        [
            "photon", "electron", "positron", "alpha", "neutron", "proton",
        ][self as usize]
    }
    pub fn parse(s: &str) -> Option<Kind> {
        Kind::ALL.into_iter().find(|k| k.name() == s)
    }
    /// Charge in e.
    pub fn charge(self) -> i8 {
        [0, -1, 1, 2, 0, 1][self as usize]
    }
    /// Rest mass in u (see the module comment).
    pub fn rest_u(self) -> f64 {
        let atom = |z: u8, n: u16| nuclides::find(z, n).map_or(f64::NAN, nuclides::mass_u);
        match self {
            Kind::Photon => 0.0,
            Kind::Electron | Kind::Positron => M_E_U,
            Kind::Alpha => atom(2, 2) - 2.0 * M_E_U,
            Kind::Neutron => atom(0, 1),
            Kind::Proton => atom(1, 0) - M_E_U,
        }
    }
    /// Rest energy in keV.
    pub fn rest_kev(self) -> f64 {
        self.rest_u() * U_C2_KEV
    }
    /// Rest energy in kJ/mol, as the ledger books a composition mass.
    pub fn rest_kj(self) -> f64 {
        self.rest_u() * U_C2_KJ_MOL
    }
    /// A photon leaves at the box faces instead of wrapping.
    pub fn exits_at_faces(self) -> bool {
        self == Kind::Photon
    }
}

/// β = v/c of a particle of `kind` with kinetic energy `ke_kev` > 0. The two
/// ratios stay in (0, 2] for any finite energy, so nothing overflows, and a
/// thermal neutron keeps its precision.
pub fn beta(kind: Kind, ke_kev: f64) -> f64 {
    if kind == Kind::Photon {
        return 1.0;
    }
    let (t, e0) = (ke_kev, kind.rest_kev());
    libm::sqrt((t / (t + e0)) * ((t + 2.0 * e0) / (t + e0)))
}

/// Distance (pm) a free particle covers in one frame.
pub fn frame_reach_pm(kind: Kind, ke_kev: f64) -> f64 {
    beta(kind, ke_kev) * C_PM_PER_FS * FRAME_FS
}

/// Why a spawn was refused (`inject`, `wasm_spawn_particle` returns −code).
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SpawnError {
    BadKind = 1,
    BadPosition = 2,
    BadDirection = 3,
    BadEnergy = 4,
    LayerOff = 5,
    Full = 6,
}

impl SpawnError {
    /// The reason name of the CLI `[particle]` line and the worker reply.
    pub fn name(self) -> &'static str {
        [
            "",
            "badKind",
            "badPosition",
            "badDirection",
            "badEnergy",
            "layerOff",
            "full",
        ][self as usize]
    }
}

/// One particle to spawn: the CLI `--particle`, the Commands_File `particle`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spawn {
    pub kind: Kind,
    pub pos: [f64; 3],
    pub dir: [f64; 3],
    pub ke_kev: f64,
}

/// One Photon_Source emission. A zero direction is a lamp emission: the
/// kernel draws its isotropic direction from a keyed Particle stream. A
/// non-zero direction is a laser emission and is normalized by `spawn`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PhotonEmission {
    pub pos: [f64; 3],
    pub dir: [f64; 3],
    pub wavelength_nm: f64,
}

/// One Electron_Gun emission. Its non-zero direction is normalized by
/// `spawn`; `ke_kev` is the kinetic energy chosen by the gun.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ElectronEmission {
    pub pos: [f64; 3],
    pub dir: [f64; 3],
    pub ke_kev: f64,
}

/// Emit a Photon_Source photon and book it as an injected particle.
pub fn emit_photon(st: &mut State, e: &PhotonEmission) -> Result<u32, SpawnError> {
    if !st.subatomic {
        return Err(SpawnError::LayerOff);
    }
    if !(e.wavelength_nm > 0.0 && e.wavelength_nm.is_finite()) {
        return Err(SpawnError::BadEnergy);
    }
    let zero = e.dir == [0.0; 3];
    let dir = if zero {
        super::rng::isotropic(
            st.rng_seed,
            super::rng::Stream::Particle,
            st.frame_count,
            255,
            st.particles.next_id,
            0,
        )
    } else {
        e.dir
    };
    let ke_kev = super::excitation::HC_EV_NM / e.wavelength_nm * 1e-3;
    inject(
        st,
        &Spawn {
            kind: Kind::Photon,
            pos: e.pos,
            dir,
            ke_kev,
        },
    )
}

/// Wasm/worker code form of `emit_photon`: id or negative `SpawnError` code.
pub fn emit_photon_code(st: &mut State, e: &PhotonEmission) -> f64 {
    emit_photon(st, e).map_or_else(|x| -(x as u8 as f64), |id| id as f64)
}

/// Emit one Electron_Gun electron through the external charged-particle
/// path, which opts into nearby-atom deposition, stopping and tracks.
pub fn emit_electron(st: &mut State, e: &ElectronEmission) -> Result<u32, SpawnError> {
    inject(
        st,
        &Spawn {
            kind: Kind::Electron,
            pos: e.pos,
            dir: e.dir,
            ke_kev: e.ke_kev,
        },
    )
}

/// Wasm/worker code form of `emit_electron`: id or negative refusal code.
pub fn emit_electron_code(st: &mut State, e: &ElectronEmission) -> f64 {
    emit_electron(st, e).map_or_else(|x| -(x as u8 as f64), |id| id as f64)
}

/// Counters since the load.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ParticleStats {
    /// Particles accepted.
    pub spawned: u64,
    /// Particles dropped at `MAX_PARTICLES` (Req 11.3).
    pub dropped: u64,
    /// Particles removed by escape (Req 11.4).
    pub escaped: u64,
    /// Transport segments walked.
    pub segments: u64,
    /// Periodic-face crossings.
    pub wraps: u64,
    /// Stopped protons and α particles that became atoms (task 3.21,
    /// `particle_stop::settle`).
    pub settled: u64,
    /// Boundaries at which a stopped particle found no free atom slot and
    /// stayed a particle (task 3.21).
    pub no_slot: u64,
    /// Stopped electrons that no cation took, deposited in the medium (task
    /// 3.27, `particle_stop::at_rest`).
    pub thermalised: u64,
    /// Stopped positrons that annihilated (task 3.27).
    pub annihilated: u64,
}

/// `Particles::tag` bit of the two photons of a positron's annihilation
/// (task 3.27): their Photon_Rays carry `tracks::PR_ANNIHILATION`.
pub const TAG_ANNIHILATION: u8 = 1;
/// A photon injected by a user, test, CLI command or Photon_Source may take
/// the Phase C absorption, photoelectric and Compton paths. Kernel-born
/// photons keep the Phase B ballistic path, preserving existing scene starts.
pub const TAG_PHOTON_INTERACT: u8 = 2;
/// An electron or positron injected by a user, test, CLI command or the
/// Electron_Gun may take task 7.2's nearby-atom deposition path. Existing
/// decay and kernel-born particles retain their dry-air start hashes.
pub const TAG_CHARGED_DEPOSIT: u8 = 4;

/// The Radiation_Particle store (`State::particles`), see the module comment.
#[derive(Clone, Debug, PartialEq)]
pub struct Particles {
    pub id: Vec<u32>,
    pub kind: Vec<u8>,
    /// x, y, z (pm) per record.
    pub pos: Vec<f64>,
    /// Unit direction per record.
    pub dir: Vec<f64>,
    /// Kinetic energy (keV).
    pub ke: Vec<f64>,
    /// Path length since birth (pm).
    pub len: Vec<f64>,
    /// Origin bits (`TAG_ANNIHILATION`, `TAG_PHOTON_INTERACT`,
    /// `TAG_CHARGED_DEPOSIT`). Not in the Snapshot record.
    pub tag: Vec<u8>,
    /// Live records.
    pub n: usize,
    /// The id of the next accepted particle.
    pub next_id: u32,
    pub stats: ParticleStats,
}

impl Default for Particles {
    fn default() -> Self {
        Self::new()
    }
}

impl Particles {
    pub fn new() -> Self {
        Particles {
            id: vec![0; MAX_PARTICLES],
            kind: vec![0; MAX_PARTICLES],
            pos: vec![0.0; 3 * MAX_PARTICLES],
            dir: vec![0.0; 3 * MAX_PARTICLES],
            ke: vec![0.0; MAX_PARTICLES],
            len: vec![0.0; MAX_PARTICLES],
            tag: vec![0; MAX_PARTICLES],
            n: 0,
            next_id: 0,
            stats: ParticleStats::default(),
        }
    }
    /// The Snapshot record of live record `i`: `[id, kind, x, y, z, ke_kev]`.
    pub fn record(&self, i: usize) -> [f64; PARTICLE_STRIDE] {
        let p = &self.pos[3 * i..3 * i + 3];
        [
            self.id[i] as f64,
            self.kind[i] as f64,
            p[0],
            p[1],
            p[2],
            self.ke[i],
        ]
    }
    /// Remove live record `i`, keeping the others in ascending id (task 3.21:
    /// a free neutron's decay). Books nothing.
    pub fn remove(&mut self, i: usize) {
        if i >= self.n {
            return;
        }
        for k in i + 1..self.n {
            self.move_record(k, k - 1);
        }
        self.n -= 1;
    }
    fn move_record(&mut self, from: usize, to: usize) {
        (self.id[to], self.kind[to], self.ke[to], self.len[to]) = (
            self.id[from],
            self.kind[from],
            self.ke[from],
            self.len[from],
        );
        self.tag[to] = self.tag[from];
        for a in 0..3 {
            self.pos[3 * to + a] = self.pos[3 * from + a];
            self.dir[3 * to + a] = self.dir[3 * from + a];
        }
    }
}

/// The box as the transport sees it (see the module comment).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bounds {
    pub lo: [f64; 3],
    pub ext: [f64; 3],
    pub periodic: [bool; 3],
    /// One box diagonal (pm): the longest path a particle travels.
    pub max_path: f64,
}

impl Bounds {
    pub fn of(st: &State) -> Bounds {
        let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
        let ez = if d > 0.0 { d } else { 2.0 * SLAB_HALF_PM };
        Bounds {
            lo: [0.0, 0.0, -0.5 * ez],
            ext: [w, h, ez],
            periodic: [true, true, d > 0.0],
            max_path: libm::sqrt(w * w + h * h + ez * ez),
        }
    }
    /// Coordinate `x` of axis `a` wrapped into the box, by the atoms' rule.
    pub fn wrap(&self, a: usize, x: f64) -> f64 {
        if !self.periodic[a] {
            return x;
        }
        let e = self.ext[a];
        if a == 2 {
            (x + e * 0.5).rem_euclid(e) - e * 0.5
        } else {
            x.rem_euclid(e)
        }
    }
    /// Distance along unit `u` from `p` to the first exit face: every face
    /// when `all`, else the non-periodic ones; ∞ when none is ahead.
    pub fn exit_distance(&self, p: &[f64; 3], u: &[f64; 3], all: bool) -> f64 {
        let mut t = f64::INFINITY;
        for a in 0..3 {
            if !all && self.periodic[a] {
                continue;
            }
            let (lo, hi) = (self.lo[a], self.lo[a] + self.ext[a]);
            let ta = if u[a] > 0.0 {
                (hi - p[a]) / u[a]
            } else if u[a] < 0.0 {
                (lo - p[a]) / u[a]
            } else {
                continue;
            };
            t = t.min(ta.max(0.0));
        }
        t
    }
}

/// Append a particle (see the module comment). Books nothing; counts a drop
/// at capacity. Err for a non-finite position, a zero or non-finite
/// direction, a kinetic energy that is not finite and > 0, or a full buffer.
pub fn spawn(
    st: &mut State,
    kind: Kind,
    pos: [f64; 3],
    dir: [f64; 3],
    ke_kev: f64,
) -> Result<u32, SpawnError> {
    if !pos.iter().all(|x| x.is_finite()) {
        return Err(SpawnError::BadPosition);
    }
    let norm = libm::sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]);
    if !(norm > 0.0 && norm.is_finite()) {
        return Err(SpawnError::BadDirection);
    }
    if !(ke_kev > 0.0 && ke_kev.is_finite()) {
        return Err(SpawnError::BadEnergy);
    }
    let b = Bounds::of(st);
    let p = &mut st.particles;
    if p.n >= MAX_PARTICLES {
        p.stats.dropped += 1;
        return Err(SpawnError::Full);
    }
    let (i, id) = (p.n, p.next_id);
    (p.id[i], p.kind[i], p.ke[i], p.len[i], p.tag[i]) = (id, kind as u8, ke_kev, 0.0, 0);
    for a in 0..3 {
        p.pos[3 * i + a] = b.wrap(a, pos[a]);
        p.dir[3 * i + a] = dir[a] / norm;
    }
    p.n += 1;
    p.next_id = id.wrapping_add(1);
    p.stats.spawned += 1;
    let at = [p.pos[3 * i], p.pos[3 * i + 1], p.pos[3 * i + 2]];
    tracks::birth(st, id, kind, ke_kev, at); // the Particle_Birth (task 13.1)
    Ok(id)
}

/// The user and test path (see the module comment): `spawn` while the
/// Subatomic_Layer is on, with the rest energy and the kinetic energy
/// supplied from outside. Returns the new particle's id.
pub fn inject(st: &mut State, s: &Spawn) -> Result<u32, SpawnError> {
    if !st.subatomic {
        return Err(SpawnError::LayerOff);
    }
    let id = spawn(st, s.kind, s.pos, s.dir, s.ke_kev)?;
    // New Phase C photon interactions are opt-in through the external photon
    // path. Decay, capture, annihilation and recombination photons existed in
    // Phase B and must retain their ballistic start-manifest behaviour.
    if s.kind == Kind::Photon {
        st.particles.tag[st.particles.n - 1] |= TAG_PHOTON_INTERACT;
    } else if matches!(s.kind, Kind::Electron | Kind::Positron) {
        st.particles.tag[st.particles.n - 1] |= TAG_CHARGED_DEPOSIT;
    }
    // The rest energy through the display-only part (task 3.9, the task 3.6
    // `rest_out` rule): it never rounds a column the sum reads.
    st.ledger.rest_supplied(s.kind.rest_kj());
    st.ledger.supply(Col::ParticleKe, s.ke_kev * KJ_PER_KEV);
    Ok(id)
}

/// `inject` with a kind code (`wasm_spawn_particle`): the id, or −code.
pub fn inject_code(st: &mut State, kind: u8, pos: [f64; 3], dir: [f64; 3], ke_kev: f64) -> f64 {
    let Some(kind) = Kind::from_code(kind) else {
        return -(SpawnError::BadKind as u8 as f64);
    };
    inject(
        st,
        &Spawn {
            kind,
            pos,
            dir,
            ke_kev,
        },
    )
    .map_or_else(|e| -(e as u8 as f64), |id| id as f64)
}

/// Drop every live particle and this frame's track vertices, Photon_Rays
/// and Particle_Births (the switch-off; tasks 3.27 and 13.1). Books
/// nothing: the ledger freezes with the layer and resets at the next switch-on.
pub fn clear(st: &mut State) {
    st.particles.n = 0;
    tracks::clear(st);
}

/// The live particles' Snapshot records, `PARTICLE_STRIDE` f64 each, in
/// ascending id (`get_particles`). For the exports, not the step loop.
pub fn snapshot_rows(st: &State) -> Vec<f64> {
    let p = &st.particles;
    (0..p.n).flat_map(|i| p.record(i)).collect()
}

/// What one frame's walk did to a particle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fate {
    /// Still in flight.
    Flying,
    /// Left the domain or spent its path (Req 11.4).
    Escaped,
    /// At or below its stop threshold (`particle_stop::stop_kev`, task 3.21).
    Stopped,
    /// Taken by an atom or converted into secondaries.
    Absorbed,
    /// A photon Compton-scattered. Its ray ends here and the live photon
    /// continues in its new direction on the next frame boundary.
    Scattered,
}

/// Move record `i` for one frame (see the module comment); `stop` the stop
/// threshold (keV) of each kind. With `excites`, a photon tests nearby atoms
/// for a matching electronic level (`excitation::segment`, task 5.2), and an
/// absorption ends its walk. With `couple` (a charged particle lives,
/// `interact::begin`), a charged particle meets the atoms near each segment
/// (`interact::segment`, task 3.9): an energy loss shortens the rest of the
/// frame's reach (the time already spent at the old speed, the rest at the
/// new), and a capture ends the walk. With `catches` (a neutron or a proton
/// lives and the Cross_Section_Scale is > 0, `capture::begin`), a neutron or
/// a proton tests the atoms near each segment for capture
/// (`capture::segment`, tasks 3.23 and 3.24) before the segment's ionisation
/// encounters; a capture ends the walk. While the Range_Scale is > 0 (task
/// 3.27, `stopping`), a charged particle then loses the segment's energy to
/// the medium, stops where its residual range above its threshold ends, and
/// turns by its multiple-scattering angle at each segment end but the
/// frame's last, so the segment ends follow the current line
/// `anchor + u·(s − s_anchor)`. The walk records a charged particle's track
/// vertices and a photon's Photon_Ray (`tracks`). With the Range_Scale 0 and
/// no encounter the walk is the task 3.5 one, bit for bit.
fn advance(
    st: &mut State,
    i: usize,
    b: &Bounds,
    stop: &[f64; 6],
    couple: bool,
    catches: bool,
    excites: bool,
) -> Fate {
    let p = &st.particles;
    let kind = Kind::from_code(p.kind[i]).unwrap_or(Kind::Photon);
    let photon_interacts = kind == Kind::Photon && p.tag[i] & TAG_PHOTON_INTERACT != 0;
    let charged_deposits =
        matches!(kind, Kind::Electron | Kind::Positron) && p.tag[i] & TAG_CHARGED_DEPOSIT != 0;
    let (id, ke0, first) = (p.id[i], p.ke[i], p.len[i] == 0.0);
    let p0 = [p.pos[3 * i], p.pos[3 * i + 1], p.pos[3 * i + 2]];
    let u0 = [p.dir[3 * i], p.dir[3 * i + 1], p.dir[3 * i + 2]];
    let e_stop = stop[kind as usize];
    // At or below its threshold a particle stops where it is, before it
    // moves (task 3.21); an electron or a positron comes to rest (task 3.27).
    if ke0 <= e_stop {
        if !matches!(kind, Kind::Electron | Kind::Positron) {
            return Fate::Stopped;
        }
        let how = super::particle_stop::at_rest(st, i, kind, p0, first.then_some(p0));
        if how & TV_ANNIHILATION != 0 {
            let flags = how | TV_END | (if first { TV_START } else { 0 }) | tracks::kind_bits(kind);
            tracks::vertex(st, id, p0, ke0, flags);
        }
        return Fate::Absorbed;
    }
    let charged = kind.charge() != 0;
    let rs = st.range_scale;
    let slows = charged && rs > 0.0;
    let faces = kind.exits_at_faces();
    let wraps_on = |a: usize| b.periodic[a] && !faces;
    let left = (b.max_path - p.len[i]).max(0.0);
    // The line of the walk; a turn starts a new one at the segment end.
    let (mut anchor, mut s_anchor, mut u) = (p0, 0.0f64, u0);
    let at = |q: [f64; 3], s0: f64, d: [f64; 3], s: f64| [0, 1, 2].map(|a| q[a] + d[a] * (s - s0));
    let mut exit = b.exit_distance(&p0, &u, faces);
    let reach = frame_reach_pm(kind, ke0);
    let mut r = reach;
    let mut step = r.min(left).min(exit);
    let mut escaped = left <= r || exit <= r;
    let meets = (couple && charged) || (excites && photon_interacts);
    let deposits = couple && slows && charged_deposits;
    let captures = catches && super::capture::captures(kind);
    // Time accounting after an energy loss: the distance at the last speed
    // change, the frame time left then, and the speed (pm/fs).
    let (mut s_mark, mut t_left, mut speed) = (0.0, FRAME_FS, reach / FRAME_FS);
    // The 25 pm segments, each end taken from the line's start point so the
    // walk adds no rounding; a periodic face crossed between two ends is a wrap.
    let mut image = [0.0f64; 3];
    let mut k = 0u64;
    let mut ended: Option<Fate> = None;
    // The capture candidates of this frame's walk (task 3.23, the draw keys).
    let mut cand = 0u32;
    let mut walk = tracks::Walk::new(id, kind, ke0, u0);
    if charged && first {
        walk.mark(st, p0, ke0, u0, TV_START);
    }
    loop {
        let s_a = (k as f64 * SEGMENT_PM).min(step);
        if !(s_a < step) {
            break;
        }
        k += 1;
        let mut s = (k as f64 * SEGMENT_PM).min(step);
        let ke_in = st.particles.ke[i];
        // Task 7.2: an electron or positron takes the nearest atom in this
        // segment as the illustrative material and possible energy deposit.
        // The cell walk and tie break are deterministic and allocate nothing.
        let mut deposit = if deposits {
            super::interact::deposition_target(st, anchor, u, s_a - s_anchor, s - s_anchor, first)
        } else {
            None
        };
        let material = deposit.map_or(super::stopping::Material::DryAir, |(slot, _, _)| {
            super::stopping::material_for_z(st.comp.z[slot])
        });
        // The residual range above the threshold ends in this segment.
        let mut runs_out = false;
        if slows {
            let rr = super::stopping::residual_pm_material(kind, ke_in, rs, e_stop, material);
            if s_a + rr < s {
                (s, runs_out) = (s_a + rr, true);
                if deposits {
                    deposit = super::interact::deposition_target(
                        st,
                        anchor,
                        u,
                        s_a - s_anchor,
                        s - s_anchor,
                        first,
                    );
                }
            }
        }
        for a in (0..3).filter(|&a| wraps_on(a)) {
            let m = ((anchor[a] + u[a] * (s - s_anchor) - b.lo[a]) / b.ext[a]).floor();
            if m != image[a] {
                st.particles.stats.wraps += (m - image[a]).abs() as u64;
                if charged {
                    walk.wrap(st, b, anchor, u, a, image[a], m, ke_in);
                }
                image[a] = m;
            }
        }
        // A matching photon is absorbed into an electronic level before the
        // other kind-specific encounters (task 5.2). It uses the same
        // cell-list candidate walk as capture and charged interactions.
        let (la, lb) = (s_a - s_anchor, s - s_anchor);
        if excites
            && photon_interacts
            && super::excitation::segment(st, i, anchor, u, la, lb, first)
        {
            ended = Some(Fate::Absorbed);
            step = s;
            break;
        }
        // A segment's capture test comes before its ionisation encounters
        // (task 3.24): a proton is tested on the energy it brings in.
        if captures && super::capture::segment(st, i, anchor, u, la, lb, first, &mut cand) {
            ended = Some(Fate::Absorbed);
            step = s;
            break;
        }
        let mut slowed = false;
        if meets {
            match super::interact::segment(st, i, anchor, u, la, lb, first) {
                Hit::None => {}
                Hit::Absorbed => {
                    ended = Some(Fate::Absorbed);
                    step = s;
                    break;
                }
                Hit::Scattered => {
                    ended = Some(Fate::Scattered);
                    step = s;
                    break;
                }
                Hit::Slowed => {
                    if st.particles.ke[i] <= e_stop {
                        ended = Some(Fate::Stopped);
                        step = s;
                        break;
                    }
                    slowed = true;
                }
            }
        }
        // Continuous loss over the segment. For task 7.2 an e-/e+ can
        // hand the ionising share to the nearest atom through the exact
        // interaction path; any sub-threshold or kinematically unavailable
        // remainder stays in the implicit medium.
        if slows {
            let ke = st.particles.ke[i];
            let (walked, ke2, stopped) = if runs_out && ke == ke_in {
                (s - s_a, e_stop, true)
            } else {
                super::stopping::slow_material(kind, ke, s - s_a, rs, e_stop, material)
            };
            if let Some((slot, bp, bv)) = deposit {
                let loss = (ke - ke2).max(0.0);
                let max_delta = super::interact::transfer_kev(kind, ke, 0.0);
                let delta = loss.min(max_delta);
                if delta > 0.0 {
                    super::interact::deposit_ionisation(st, i, kind, slot, bp, bv, u, delta);
                }
            }
            let medium = (st.particles.ke[i] - ke2).max(0.0);
            if kind == Kind::Electron {
                if let Some((slot, _, _)) = deposit {
                    super::xray::note_deceleration(st, i, slot, medium);
                }
            }
            st.ledger
                .transfer(Col::ParticleKe, Col::Medium, medium * KJ_PER_KEV);
            st.particles.ke[i] = ke2;
            if stopped {
                ended = Some(Fate::Stopped);
                step = s_a + walked;
                break;
            }
            slowed = true;
        }
        if slowed {
            t_left -= (s - s_mark) / speed;
            s_mark = s;
            speed = frame_reach_pm(kind, st.particles.ke[i]) / FRAME_FS;
            r = s + speed * t_left.max(0.0);
            step = r.min(left).min(exit);
            escaped = left <= r || exit <= r;
        }
        if s >= step {
            break;
        }
        // Multiple scattering at the segment end, when the walk goes on (task 3.27).
        if slows {
            let ke = st.particles.ke[i];
            let th = super::stopping::highland_theta0(kind, 0.5 * (ke_in + ke), s - s_a, rs);
            let (u1, u2) = super::stopping::scatter_draws(st, id, k - 1);
            (anchor, s_anchor) = (at(anchor, s_anchor, u, s), s);
            u = super::stopping::deflect(u, th, u1, u2);
            exit = s + b.exit_distance(&anchor, &u, faces);
            step = r.min(left).min(exit);
            escaped = left <= r || exit <= r;
        }
        if charged {
            let q = at(anchor, s_anchor, u, s);
            let boxed = [0, 1, 2].map(|a| if wraps_on(a) { b.wrap(a, q[a]) } else { q[a] });
            let ke = st.particles.ke[i];
            walk.segment(st, boxed, ke, u);
        }
    }
    let end = at(anchor, s_anchor, u, step);
    let scattered = ended == Some(Fate::Scattered);
    let p = &mut st.particles;
    p.stats.segments += k;
    p.len[i] += step;
    // A photon ends on the face it leaves by; the others are wrapped into the box.
    for a in 0..3 {
        p.pos[3 * i + a] = if wraps_on(a) {
            b.wrap(a, end[a])
        } else {
            end[a]
        };
        if !scattered {
        p.dir[3 * i + a] = u[a];
    }
    }
    let fate = match ended {
        Some(f) => f,
        None if escaped => Fate::Escaped,
        None => Fate::Flying,
    };
    let (here, ke, tag) = (
        [p.pos[3 * i], p.pos[3 * i + 1], p.pos[3 * i + 2]],
        p.ke[i],
        p.tag[i],
    );
    if kind == Kind::Photon {
        let how = match fate {
            Fate::Escaped => PR_ESCAPED,
            Fate::Absorbed => PR_ABSORBED,
            Fate::Scattered => PR_SCATTERED,
            _ => 0,
        };
        let pair = if tag & TAG_ANNIHILATION != 0 {
            PR_ANNIHILATION
        } else {
            0
        };
        tracks::ray(st, p0, end, ke * 1e3, how | pair);
        return fate;
    }
    if !charged {
        return fate;
    }
    // An electron or a positron at its stop threshold comes to rest (task 3.27).
    let (fate, how) = match fate {
        Fate::Stopped if matches!(kind, Kind::Electron | Kind::Positron) => (
            Fate::Absorbed,
            super::particle_stop::at_rest(st, i, kind, here, first.then_some(p0)),
        ),
        Fate::Absorbed => (fate, TV_CAPTURE),
        Fate::Scattered => (Fate::Flying, 0),
        _ => (fate, 0),
    };
    if step > 0.0 || fate != Fate::Flying {
        walk.mark(
            st,
            here,
            ke,
            u,
            how | if fate == Fate::Flying { 0 } else { TV_END },
        );
    }
    fate
}

/// Frame-pipeline step 8, after the Decay_Engine: move every live particle
/// one frame, with the Particle_Interactions of its charged ones (task 3.9,
/// `interact`), remove the escaped ones and book their energy as escaped,
/// and make the stopped protons and α particles atoms
/// (`particle_stop::settle`, task 3.21; see the module comment). A particle
/// an interaction spawns (a δ electron, a recombination photon) is appended
/// and walks in the same pass. Allocates nothing.
pub fn transport(st: &mut State) {
    if st.particles.n == 0 {
        return;
    }
    let b = Bounds::of(st);
    let stop = Kind::ALL.map(|k| super::particle_stop::stop_kev(st, k));
    let couple = super::interact::begin(st);
    let catches = super::capture::begin(st, couple);
    let excites = super::excitation::begin(st, couple || catches);
    let mut keep = 0;
    let mut i = 0;
    while i < st.particles.n {
        let gone = match advance(st, i, &b, &stop, couple, catches, excites) {
            Fate::Flying | Fate::Scattered => false,
            Fate::Escaped => {
                let p = &mut st.particles;
                let kind = Kind::from_code(p.kind[i]).unwrap_or(Kind::Photon);
                st.ledger
                    .transfer(Col::ParticleKe, Col::Escaped, p.ke[i] * KJ_PER_KEV);
                st.ledger.rest_leaves(kind.rest_kj());
                p.stats.escaped += 1;
                true
            }
            Fate::Stopped => {
                let settled = super::particle_stop::settle(st, i);
                // The new atom can meet the particles still to walk.
                if settled && couple {
                    super::interact::rebuild_cells(st);
                }
                settled
            }
            Fate::Absorbed => true,
        };
        if !gone {
            if keep != i {
                st.particles.move_record(i, keep);
            }
            keep += 1;
        }
        i += 1;
    }
    st.particles.n = keep;
    if couple || catches || excites {
        super::interact::guard(st);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kinds_codes_and_rest_masses_are_fixed() {
        assert_eq!(Kind::ALL.map(|k| k as u8), [0, 1, 2, 3, 4, 5]);
        for k in Kind::ALL {
            assert_eq!(
                (Kind::from_code(k as u8), Kind::parse(k.name())),
                (Some(k), Some(k))
            );
        }
        assert_eq!((Kind::from_code(6), Kind::parse("muon")), (None, None));
        assert_eq!(Kind::ALL.map(Kind::charge), [0, -1, 1, 2, 0, 1]);
        // CODATA 2018 rest energies (keV). The proton and the α are atom
        // masses less their electrons, so they sit below CODATA by the atom's
        // electron binding energy: 13.6 eV for ¹H, 79.0 eV for ⁴He.
        for (k, want, binding) in [
            (Kind::Electron, 510.998_950, 0.0),
            (Kind::Proton, 938_272.088_16, 0.013_6),
            (Kind::Neutron, 939_565.420_52, 0.0),
            (Kind::Alpha, 3_727_379.4066, 0.079_0),
        ] {
            assert!(
                (k.rest_kev() + binding - want).abs() < 2e-3,
                "{k:?}: {}",
                k.rest_kev()
            );
        }
        assert_eq!(
            (Kind::Photon.rest_kev(), Kind::Photon.rest_kj()),
            (0.0, 0.0)
        );
        assert!(Kind::ALL
            .iter()
            .all(|k| k.exits_at_faces() == (*k == Kind::Photon)));
        assert_eq!(SpawnError::Full.name(), "full");
        assert!(!FIELD_COUPLING);
    }

    #[test]
    fn speeds_follow_special_relativity() {
        // The frame-time finding: an α of 5 MeV goes 23 nm a frame, an
        // electron of 100 keV 246 nm, a thermal neutron 3.3 pm, a photon 450 nm.
        let close = |x: f64, want: f64, tol: f64| (x - want).abs() <= tol * want;
        assert!(close(frame_reach_pm(Kind::Alpha, 5000.0), 23_268.0, 1e-3));
        assert!(close(
            frame_reach_pm(Kind::Electron, 100.0),
            246_534.0,
            1e-3
        ));
        assert!(close(frame_reach_pm(Kind::Neutron, 2.53e-5), 3.30, 2e-3));
        assert_eq!(frame_reach_pm(Kind::Photon, 1.0), C_PM_PER_FS * 1.5);
        for k in Kind::ALL {
            for t in [1e-9, 1e-3, 1.0, 1e3, 1e9, 1e300] {
                let b = beta(k, t);
                assert!(b > 0.0 && b <= 1.0, "{k:?} {t}: {b}");
                // β = √(1 − 1/γ²) with γ = 1 + T/E₀, where it does not cancel.
                let g = 1.0 + t / k.rest_kev();
                if k != Kind::Photon && t < 1e6 && g > 1.001 {
                    assert!(close(b, (1.0 - 1.0 / (g * g)).sqrt(), 1e-12));
                }
            }
        }
    }

    #[test]
    fn bounds_wrap_like_the_atoms_and_find_the_exit_face() {
        let mut st = State::new();
        (st.width_pm, st.height_pm, st.depth_pm) = (2000.0, 1200.0, 400.0);
        let b = Bounds::of(&st);
        assert_eq!(
            b.max_path,
            (2000.0f64 * 2000.0 + 1200.0 * 1200.0 + 400.0 * 400.0).sqrt()
        );
        assert_eq!(
            [
                b.wrap(0, -1.0),
                b.wrap(1, 1300.0),
                b.wrap(2, 250.0),
                b.wrap(2, -200.0)
            ],
            [1999.0, 100.0, -150.0, -200.0]
        );
        let p = [100.0, 600.0, 0.0];
        assert_eq!(b.exit_distance(&p, &[-1.0, 0.0, 0.0], true), 100.0);
        assert_eq!(b.exit_distance(&p, &[0.0, 0.6, 0.8], true), 250.0);
        assert_eq!(b.exit_distance(&p, &[0.0, 0.6, 0.8], false), f64::INFINITY);
        st.depth_pm = 0.0;
        let b = Bounds::of(&st);
        assert_eq!(
            (b.periodic, b.lo[2], b.wrap(2, 900.0)),
            ([true, true, false], -SLAB_HALF_PM, 900.0)
        );
        assert_eq!(b.exit_distance(&p, &[0.0, 0.0, -1.0], false), SLAB_HALF_PM);
    }
}
