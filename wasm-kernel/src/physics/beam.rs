// QAS physics — nucleon beams: the Neutron_Source's emissions, the worker
// and Commands_File `emitNucleon`, the CLI `--beam`, and a scene's
// `Ignition::Beam` (subatomic-expansion task 3.32; design Components 9 and
// 18; Req 33.1–33.3). The X-ray-tube scene extends only the scene path with
// a monoenergetic electron; the public nucleon command remains restricted.
//
// A `Beam` emits `count` neutrons or protons at once, at a frame boundary,
// from one point, each through `particles::inject` (the booking of every user
// spawn: the outside supplies the rest and kinetic energy, so the ledger sum
// is unchanged). The kernel draws each nucleon's energy and, for an
// isotropic source, its direction, so one Command gives the same particles
// on the CLI, the Wasm_Build and the Sim_Worker, and a scene's beam needs no
// Command at all.
//
// Spectra (`Spectrum`; Illustrative_Marker quantities but the mono energy):
//   * Mono: every nucleon at `ke_kev` (the proton beam; the page offers
//     0.1–20 MeV, any finite energy > 0 is accepted here).
//   * Thermal: the moderated spectrum, the Maxwellian flux of a moderator at
//     the bath temperature T, f(E) ∝ E·exp(−E/kT) (most probable kT, mean
//     2kT), sampled exactly as E = −kT·ln(u₁u₂). T is the thermostat target
//     `st.bath_temp`, or the 2200 m/s convention's 293.6 K (kT = 25.30 meV)
//     while the bath is at 0 K. At 298 K, kT = 25.68 meV.
//   * AmBe: fast neutrons of a ²⁴¹Am-Be (α,n) source after ISO 8529-1:2001,
//     as a coarse illustrative histogram, not the standard's tabulated
//     groups: eleven 1 MeV bins from 0 to 11 MeV (the end point), uniform
//     within a bin, weighted to the standard's fluence-average energy of
//     4.16 MeV with the bulk between 2 and 6 MeV (`AMBE_WEIGHTS`).
//
// Direction: a non-zero (dx, dy, dz) is the beam axis (normalised by
// `spawn`), every nucleon along it; a zero one gives each nucleon its own
// isotropic direction: the unit sphere in a box with depth, the x–y circle in
// one without (as the page's Radioactive_Source).
//
// Keys: the `Particle` stream at (seed, Particle, frame, sub 0, id, k), with
// id the nucleon's per-run id (the next id when it is drawn) and k 4–5 its
// energy, 6–7 its direction: the k range rng.rs reserved at sub 0. Ids never
// repeat, so no key repeats and none meets another Particle-stream use (k 0–3
// at sub 0, the scattering at sub ≥ 1).
//
// Refusals, checked before anything spawns: the layer off, a kind other
// than neutron or proton, a non-finite position or direction, an unknown
// spectrum or a mono energy that is not finite and > 0. A full buffer drops
// the rest of the burst and counts each in `ParticleStats::dropped` (the
// ledger's `particle_overflow`); the burst then reports the nucleons spawned.
// At most `MAX_PARTICLES` are tried per burst.
//
// Scene beam (`SceneBeam`, `Ignition::Beam`): copied into `st.scene_beam` at
// the load. `scene_step`, the first stage of `subatomic_frame`, emits it at
// every boundary whose frame count is a multiple of `every` (frame 0
// included; `every` 0: never), so a scene starts with its beam. The Spark
// button (`SceneDef::fire_ignition`) emits one burst more. Both go through
// `scene_burst`.
//
// Beam width (subatomic-expansion task 15.14, the Beam_Target scene): a
// directed scene beam with `radius_pm` > 0 is collimated but not a pencil.
// Each nucleon starts at its own point, drawn uniformly over the disc of
// that radius about `pos`, perpendicular to `dir` (in a box with no depth,
// over the segment across `dir` in the x–y plane), and flies along `dir`.
// The draws are (Particle, sub 0, the nucleon's id, k 8–9; `K_OFFSET`). A
// radius of 0 (every beam before this task) or an isotropic beam draws
// nothing and emits the burst through `emit` as before.
//
// Scene_Beam_Switch (subatomic-expansion task 15.5, Req 52.1–52.3; design
// Component 28, D30): `set_scene_beam` sets `st.scene_beam_on`, the worker
// and Commands_File `sceneBeam { on }`. While it is off, `scene_step` returns
// at once, so no beam burst is emitted and nothing else changes: the run is
// the one of the same scene with no beam from that boundary on. The flag is
// true after every load; it is not in `state_hash`. The Spark button still
// fires its one burst while the beam is off (a decision: the switch stops the
// scene's own emission, not the user's Spark). Nothing here allocates.
use super::decay::KJ_PER_KEV;
use super::particles::{self, Kind, Spawn, SpawnError, MAX_PARTICLES};
use super::rng::{self, Stream};
use super::types::{State, R_GAS};

/// Energy spectra of a beam; the discriminant is the code.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Spectrum { Mono = 0, Thermal = 1, AmBe = 2 }

impl Spectrum {
    pub const ALL: [Spectrum; 3] = [Spectrum::Mono, Spectrum::Thermal, Spectrum::AmBe];
    pub fn from_code(c: u8) -> Option<Spectrum> { Spectrum::ALL.get(c as usize).copied() }
    /// The name the CLI, the Commands_File and the worker use.
    pub fn name(self) -> &'static str { ["mono", "thermal", "ambe"][self as usize] }
    pub fn parse(s: &str) -> Option<Spectrum> { Spectrum::ALL.into_iter().find(|k| k.name() == s) }
}

/// A kind by its particle name or the short `n` / `p` (the design's
/// `emitNucleon` spelling); the kernel refuses every kind but the nucleons.
pub fn parse_kind(s: &str) -> Option<Kind> {
    match s { "n" => Some(Kind::Neutron), "p" => Some(Kind::Proton), _ => Kind::parse(s) }
}

/// One burst: `count` nucleons of `kind` at `pos` (pm) along `dir` (zero:
/// isotropic) with energies from `spectrum` (`ke_kev` for `Mono`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Beam {
    pub kind: Kind,
    pub pos: [f64; 3],
    pub dir: [f64; 3],
    pub spectrum: Spectrum,
    pub ke_kev: f64,
    pub count: u32,
}

/// A scene's beam: `beam` at every `every`-th frame boundary from frame 0.
/// A directed beam starts each particle within `radius_pm` of `beam.pos`
/// across it (0: from `beam.pos`). Scene beams may also carry monoenergetic
/// electrons for the X-ray tube; the public `emitNucleon` path remains
/// restricted to neutrons and protons.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SceneBeam { pub beam: Beam, pub every: u64, pub radius_pm: f64 }

/// Draw indices on (Particle, sub 0, the nucleon's id).
pub const K_ENERGY: u32 = 4;
pub const K_DIRECTION: u32 = 6;
/// A scene beam nucleon's start point across the beam (task 15.14), k 8–9.
pub const K_OFFSET: u32 = 8;
/// The moderator temperature (K) while the bath is at 0 K: the 2200 m/s
/// convention (kT = 25.30 meV).
pub const THERMAL_REF_K: f64 = 293.6;
/// Am-Be bin width (MeV) and weights, 0–1 MeV first (see the module comment):
/// mean 4.16 MeV, end point 11 MeV.
pub const AMBE_BIN_MEV: f64 = 1.0;
pub const AMBE_WEIGHTS: [f64; 11] = [0.151, 0.10, 0.12, 0.14, 0.13, 0.10, 0.08, 0.08, 0.06, 0.03, 0.009];

/// kT (keV) of the moderator: the bath, or `THERMAL_REF_K` at 0 K.
pub fn thermal_kt_kev(st: &State) -> f64 {
    let t = if st.bath_temp > 0.0 && st.bath_temp.is_finite() { st.bath_temp } else { THERMAL_REF_K };
    R_GAS * t / KJ_PER_KEV
}

/// The Am-Be energy (keV) of uniforms `u0` (the bin) and `u1` (within it),
/// in (bin, bin + 1] MeV, so never 0.
pub fn ambe_kev(u0: f64, u1: f64) -> f64 {
    let (mut c, mut i) = (0.0, 0);
    while i + 1 < AMBE_WEIGHTS.len() {
        c += AMBE_WEIGHTS[i];
        if u0 < c { break; }
        i += 1;
    }
    (i as f64 + 1.0 - u1) * AMBE_BIN_MEV * 1e3
}

/// The energy (keV) of the nucleon that takes id `id` now.
pub fn energy_kev(st: &State, spectrum: Spectrum, ke_kev: f64, id: u32) -> f64 {
    let u = |k: u32| rng::uniform(st.rng_seed, Stream::Particle, st.frame_count, 0, id, k);
    match spectrum {
        Spectrum::Mono => ke_kev,
        Spectrum::AmBe => ambe_kev(u(K_ENERGY), u(K_ENERGY + 1)),
        Spectrum::Thermal => {
            let kt = thermal_kt_kev(st);
            // u in (0, 1]: the log is finite; E = 0 only at u₁ = u₂ = 1 (2⁻¹⁰⁶).
            let e = -kt * (libm::log(1.0 - u(K_ENERGY)) + libm::log(1.0 - u(K_ENERGY + 1)));
            e.max(kt * 1e-12)
        }
    }
}

/// The direction of the nucleon that takes id `id` now: `dir`, or an
/// isotropic one when `dir` is zero.
pub fn direction(st: &State, dir: [f64; 3], id: u32) -> [f64; 3] {
    if dir != [0.0; 3] { return dir; }
    if st.depth_pm > 0.0 { return rng::isotropic(st.rng_seed, Stream::Particle, st.frame_count, 0, id, K_DIRECTION); }
    let phi = 2.0 * core::f64::consts::PI * rng::uniform(st.rng_seed, Stream::Particle, st.frame_count, 0, id, K_DIRECTION + 1);
    [libm::cos(phi), libm::sin(phi), 0.0]
}

/// Emit burst `b` now (see the module comment): the number spawned, or why
/// nothing was.
pub fn emit(st: &mut State, b: &Beam) -> Result<u32, SpawnError> {
    if !st.subatomic { return Err(SpawnError::LayerOff); }
    if !matches!(b.kind, Kind::Neutron | Kind::Proton) { return Err(SpawnError::BadKind); }
    if !b.pos.iter().all(|x| x.is_finite()) { return Err(SpawnError::BadPosition); }
    if !b.dir.iter().all(|x| x.is_finite()) { return Err(SpawnError::BadDirection); }
    if b.spectrum == Spectrum::Mono && !(b.ke_kev > 0.0 && b.ke_kev.is_finite()) { return Err(SpawnError::BadEnergy); }
    let n = (b.count as usize).min(MAX_PARTICLES);
    let mut made = 0usize;
    for _ in 0..n {
        let id = st.particles.next_id;
        let s = Spawn { kind: b.kind, pos: b.pos, dir: direction(st, b.dir, id), ke_kev: energy_kev(st, b.spectrum, b.ke_kev, id) };
        match particles::inject(st, &s) {
            Ok(_) => made += 1,
            Err(SpawnError::Full) => {
                st.particles.stats.dropped += (n - made - 1) as u64; // `spawn` counted this one
                break;
            }
            Err(e) if made == 0 => return Err(e),
            Err(_) => break,
        }
    }
    Ok(made as u32)
}

/// `emit` with codes (`wasm_emit_nucleon`): the number spawned, or −code
/// (`SpawnError`; an unknown kind code is `BadKind`, an unknown spectrum
/// code `BadEnergy`).
#[allow(clippy::too_many_arguments)]
pub fn emit_code(st: &mut State, kind: u8, pos: [f64; 3], dir: [f64; 3], spectrum: u8, ke_kev: f64, count: u32) -> f64 {
    let Some(kind) = Kind::from_code(kind) else { return -(SpawnError::BadKind as u8 as f64) };
    let Some(spectrum) = Spectrum::from_code(spectrum) else { return -(SpawnError::BadEnergy as u8 as f64) };
    emit(st, &Beam { kind, pos, dir, spectrum, ke_kev, count }).map_or_else(|e| -(e as u8 as f64), |n| n as f64)
}

/// The Scene_Beam_Switch (see the module comment): the loaded scene's beam
/// on or off from the next boundary on. It writes only `st.scene_beam_on`
/// and returns whether the loaded scene has a beam.
pub fn set_scene_beam(st: &mut State, on: bool) -> bool {
    st.scene_beam_on = on;
    st.scene_beam.is_some()
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn unit(v: [f64; 3]) -> Option<[f64; 3]> {
    let n = libm::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    (n > 0.0).then(|| v.map(|x| x / n))
}

/// The start point (pm) of the nucleon of scene beam `sb` that takes id `id`
/// now: `sb.beam.pos`, or for a directed beam with a radius a point drawn
/// uniformly over the disc of `radius_pm` about it, perpendicular to the
/// beam (the segment across it in a box with no depth; see the module comment).
pub fn start_point(st: &State, sb: &SceneBeam, id: u32) -> [f64; 3] {
    let (p, r) = (sb.beam.pos, sb.radius_pm);
    let Some(u) = unit(sb.beam.dir).filter(|_| r > 0.0) else { return p };
    let draw = |k: u32| rng::uniform(st.rng_seed, Stream::Particle, st.frame_count, 0, id, k);
    let off = if st.depth_pm > 0.0 {
        // e1 across the beam (from the axis least along it), e2 = u × e1.
        let a = if libm::fabs(u[2]) < 0.9 { [0.0, 0.0, 1.0] } else { [1.0, 0.0, 0.0] };
        let Some(e1) = unit(cross(a, u)) else { return p };
        let e2 = cross(u, e1);
        let (rho, phi) = (r * libm::sqrt(draw(K_OFFSET)), 2.0 * core::f64::consts::PI * draw(K_OFFSET + 1));
        let (c, s) = (rho * libm::cos(phi), rho * libm::sin(phi));
        [c * e1[0] + s * e2[0], c * e1[1] + s * e2[1], c * e1[2] + s * e2[2]]
    } else {
        let Some(n) = unit([-u[1], u[0], 0.0]) else { return p };
        n.map(|x| x * r * (2.0 * draw(K_OFFSET) - 1.0))
    };
    [p[0] + off[0], p[1] + off[1], p[2] + off[2]]
}

/// Emit one particle of a scene beam at `pos`. The X-ray-tube scene uses
/// an externally supplied electron so it takes the same deposition and
/// Xray_Engine path as the Electron_Gun. Other scene beams retain the
/// nucleon-only `emit` path.
fn scene_particle(st: &mut State, sb: &SceneBeam, pos: [f64; 3]) -> Result<u32, SpawnError> {
    if sb.beam.kind == Kind::Electron {
        if sb.beam.spectrum != Spectrum::Mono {
            return Err(SpawnError::BadEnergy);
        }
        return particles::emit_electron(
            st,
            &particles::ElectronEmission {
                pos,
                dir: sb.beam.dir,
                ke_kev: sb.beam.ke_kev,
            },
        );
    }
    emit(
        st,
        &Beam {
            pos,
            count: 1,
            ..sb.beam
        },
    )
}

/// One burst of scene beam `sb` now (`scene_step` and the Spark,
/// `SceneDef::fire_ignition`). A directed beam with width starts each
/// particle at its own `start_point`.
pub fn scene_burst(st: &mut State, sb: &SceneBeam) -> Result<u32, SpawnError> {
    if sb.radius_pm <= 0.0 || sb.beam.dir == [0.0; 3] {
        if sb.beam.kind != Kind::Electron {
            return emit(st, &sb.beam);
        }
    }
    let mut made = 0;
    for k in 0..(sb.beam.count as usize).min(MAX_PARTICLES) {
        let pos = start_point(st, sb, st.particles.next_id);
        match scene_particle(st, sb, pos) {
            Ok(_) => made += 1,
            Err(e) if k == 0 => return Err(e),
            Err(_) => break,
        }
    }
    Ok(made)
}

/// The scene beam's emission at this boundary (see the module comment).
#[inline]
pub fn scene_step(st: &mut State) {
    if !st.scene_beam_on { return; }
    let Some(sb) = st.scene_beam else { return };
    if sb.every == 0 || st.frame_count % sb.every != 0 { return; }
    let _ = scene_burst(st, &sb);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ambe_weights_give_the_iso_mean_and_end_point() {
        let sum: f64 = AMBE_WEIGHTS.iter().sum();
        let mean: f64 = AMBE_WEIGHTS.iter().enumerate().map(|(i, w)| w * (i as f64 + 0.5)).sum();
        assert!((sum - 1.0).abs() < 1e-12, "{sum}");
        assert!((mean - 4.16).abs() < 1e-9, "{mean}");
        assert_eq!(ambe_kev(0.0, 0.0), 1000.0);
        assert_eq!(ambe_kev(0.0, 0.999), 1000.0 * (1.0 - 0.999));
        assert_eq!(ambe_kev(0.151, 0.5), 1500.0);
        assert_eq!(ambe_kev(0.9999999, 0.0), 11_000.0);
    }

    #[test]
    fn a_wide_beam_starts_each_nucleon_on_its_disc() {
        let mut st = Box::new(State::new());
        st.depth_pm = 400.0;
        let b = Beam { kind: Kind::Neutron, pos: [60.0, 600.0, 0.0], dir: [2.0, 0.0, 0.0], spectrum: Spectrum::Thermal, ke_kev: 0.0, count: 1 };
        let sb = SceneBeam { beam: b, every: 15, radius_pm: 100.0 };
        // No radius, or no direction: the point itself, with no draw.
        assert_eq!(start_point(&st, &SceneBeam { radius_pm: 0.0, ..sb }, 7), b.pos);
        assert_eq!(start_point(&st, &SceneBeam { beam: Beam { dir: [0.0; 3], ..b }, ..sb }, 7), b.pos);
        let (n, mut inner, mut sum) = (4000, 0, [0.0; 2]);
        for id in 0..n {
            let p = start_point(&st, &sb, id);
            let (dy, dz) = (p[1] - 600.0, p[2]);
            assert_eq!(p[0], 60.0, "across the beam only");
            assert!(dy * dy + dz * dz <= 1e4 + 1e-9, "id {id}: inside the 100 pm disc");
            if dy * dy + dz * dz < 0.25e4 { inner += 1; }
            sum = [sum[0] + dy, sum[1] + dz];
        }
        // Uniform over the disc: a quarter within half the radius, centred.
        assert!((inner as f64 / n as f64 - 0.25).abs() < 0.03, "{inner} of {n} within 50 pm");
        assert!(sum.iter().all(|s| (s / n as f64).abs() < 4.0), "{sum:?}");
        // No depth: across the beam in the x–y plane.
        st.depth_pm = 0.0;
        for id in 0..100 {
            let p = start_point(&st, &sb, id);
            assert!(p[0] == 60.0 && p[2] == 0.0 && (p[1] - 600.0).abs() <= 100.0, "{p:?}");
        }
    }

    #[test]
    fn names_and_codes_round_trip() {
        for s in Spectrum::ALL { assert_eq!((Spectrum::parse(s.name()), Spectrum::from_code(s as u8)), (Some(s), Some(s))); }
        assert_eq!((Spectrum::parse("fast"), Spectrum::from_code(3)), (None, None));
        assert_eq!((parse_kind("n"), parse_kind("p"), parse_kind("proton")), (Some(Kind::Neutron), Some(Kind::Proton), Some(Kind::Proton)));
        assert_eq!((parse_kind("alpha"), parse_kind("x")), (Some(Kind::Alpha), None));
    }
}
